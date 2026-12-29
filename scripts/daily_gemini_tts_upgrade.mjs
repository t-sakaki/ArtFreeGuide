#!/usr/bin/env node
/**
 * Daily Gemini Free-Tier TTS Upgrade Runner.
 *
 * Fetches prioritized low-quality / missing / stale narration candidates from
 * `/api/admin/narration?status=needs_upgrade` and upgrades as many as fit inside
 * the daily Gemini free-tier quota (`GEMINI_API_KEY_FREE`, `--key-tier=free`).
 *
 * Paid keys (`GEMINI_API_KEY` / `GOOGLE_AI_API_KEY`) are explicitly stripped from
 * the child process environment so a scheduled cron run can never incur paid TTS billing.
 *
 * Usage:
 *   BASE_URL=https://art-free-guide.taira-sakakibara.workers.dev \
 *   ADMIN_TOKEN=... \
 *   GEMINI_API_KEY_FREE=... \
 *   CLOUDFLARE_API_TOKEN=... \
 *   CLOUDFLARE_ACCOUNT_ID=... \
 *   node scripts/daily_gemini_tts_upgrade.mjs --env=production --locales=ja,en --mode=standard
 *
 * GitHub Actions secret names must match these env var names exactly
 * (see .github/workflows/daily-gemini-tts-upgrade.yml and docs/tts-spec.md §7.3).
 */

import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { dailyCandidateItems, validateCandidateSlots, verifyCompletedCandidates, requiresPromotionReview } from './daily_tts_selection.mjs';

function parseArgs(argv) {
  const opts = {
    env: 'production',
    locales: ['ja', 'en'],
    mode: 'standard',
    maxWorks: 5,
    dryRun: false,
    baseUrl: process.env.BASE_URL || 'https://art-free-guide.taira-sakakibara.workers.dev',
    summaryOut: process.env.GITHUB_STEP_SUMMARY || '',
  };

  for (const raw of argv) {
    if (raw === '--dry-run') opts.dryRun = true;
    else if (raw.startsWith('--env=')) opts.env = raw.slice('--env='.length).trim();
    else if (raw.startsWith('--locales=')) {
      opts.locales = raw
        .slice('--locales='.length)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
    } else if (raw.startsWith('--mode=')) opts.mode = raw.slice('--mode='.length).trim();
    else if (raw.startsWith('--max-works=')) {
      opts.maxWorks = Math.max(1, Math.min(20, Number.parseInt(raw.slice('--max-works='.length), 10) || 5));
    } else if (raw.startsWith('--base-url=')) {
      opts.baseUrl = raw.slice('--base-url='.length).trim().replace(/\/+$/, '');
    } else if (raw.startsWith('--summary-out=')) {
      opts.summaryOut = raw.slice('--summary-out='.length).trim();
    }
  }
  return opts;
}

async function fetchUpgradeCandidates({ baseUrl, token, env, locale, mode, limit, status = 'needs_upgrade', artworkIds = [] }) {
  const qs = new URLSearchParams({
    env,
    locale,
    mode,
    status,
    strict_r2: '1',
    limit: String(limit),
    token,
  });
  if (artworkIds.length) qs.set('artwork_ids', artworkIds.join(','));
  const url = `${baseUrl.replace(/\/+$/, '')}/api/admin/narration?${qs.toString()}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GET /api/admin/narration failed (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }
  return res.json();
}

function appendSummary(filePath, markdown) {
  if (!filePath) return;
  try {
    fs.appendFileSync(filePath, `${markdown}\n`, 'utf8');
  } catch (err) {
    console.warn(`Could not write summary to ${filePath}:`, err?.message || err);
  }
}

export function summarizeBatch(titles, runReport) {
  const completed = runReport?.report.filter(item => item.status === 'ok') ?? [];
  const errors = runReport?.report.filter(item => item.status !== 'ok' && !item.deferred) ?? [];
  const treated = new Set([...completed, ...errors].map(item => item.title));
  const remaining = titles.filter(title => !treated.has(title));
  return [
    `- Upgraded: **${completed.length}**${completed.length ? ` — ${completed.map(item => item.title).join(', ')}` : ''}`,
    `- Unprocessed: **${remaining.length}**${remaining.length ? ` — ${remaining.join(', ')}` : ''}`,
    `- Errors: **${errors.length}**`,
    ...errors.map(item => `  - ${item.title}: ${item.error || item.status}`),
  ];
}

export function dailyExitCode({ dryRun, completed, failed, allCaughtUp = false }) {
  return failed || (!dryRun && completed === 0 && !allCaughtUp) ? 1 : 0;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const adminToken = (process.env.ADMIN_TOKEN || '').trim();
  const freeKey = (process.env.GEMINI_API_KEY_FREE || '').trim();
  const cfToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();

  const missing = [];
  if (!adminToken) missing.push('ADMIN_TOKEN');
  if (!cfToken) missing.push('CLOUDFLARE_API_TOKEN');
  if (!cfAccount) missing.push('CLOUDFLARE_ACCOUNT_ID');
  if (!opts.dryRun && !freeKey) missing.push('GEMINI_API_KEY_FREE');
  if (missing.length > 0) {
    console.error(
      `Missing required env vars: ${missing.join(', ')}.\n` +
        'Register them as GitHub Actions repository secrets with these exact names.\n' +
        'ADMIN_TOKEN must also be set as a production Worker secret ' +
        '(denyAdmin reads process.env.ADMIN_TOKEN; ADMIN_TASK_TOKEN is not accepted).\n' +
        'See docs/tts-spec.md §7.3 for value sources.',
    );
    process.exit(1);
  }

  const lines = [
    `## Daily Gemini Free-Tier TTS Upgrade (${opts.env} / ${opts.mode})`,
    '',
    `- Mode: \`${opts.dryRun ? 'dry-run' : 'live (free tier only)'}\``,
    `- Locales: \`${opts.locales.join(', ')}\``,
    `- Max works per locale: \`${opts.maxWorks}\``,
    '',
  ];

  // Strip paid Gemini keys so the child process can only ever use GEMINI_API_KEY_FREE.
  const childEnv = { ...process.env };
  delete childEnv.GEMINI_API_KEY;
  delete childEnv.GOOGLE_AI_API_KEY;

  let budgetStopped = false;
  let completed = 0;
  let failed = false;
  let allCaughtUp = true;
  childEnv.NARRATION_GEMINI_FREE_REQUESTS = '0';
  childEnv.NARRATION_GEMINI_LAST_REQUEST_AT = '0';

  try {
    for (const locale of opts.locales) {
      if (budgetStopped) {
        lines.push(`### Locale \`${locale}\``);
        lines.push('- Skipped: daily free-tier budget already reached in an earlier locale.');
        lines.push('');
        continue;
      }

      console.log(`\n=== Checking upgrade candidates for ${opts.env}/${locale}/${opts.mode} ===`);
      const data = await fetchUpgradeCandidates({
        baseUrl: opts.baseUrl,
        token: adminToken,
        env: opts.env,
        locale,
        mode: opts.mode,
        // Older Worker versions may still return Tier 2 feedback items.
        // Read enough to filter those before applying the requested limit.
        limit: 500,
      });

      const summary = data.summary || {};
      const rawCandidates = data.items;
      const eligible = dailyCandidateItems(rawCandidates);
      const promotionReview = eligible.filter(requiresPromotionReview);
      const candidates = eligible.filter(item => !requiresPromotionReview(item)).slice(0, opts.maxWorks);
      if (rawCandidates.length < Number(data.count || 0) && candidates.length < opts.maxWorks) {
        throw new Error('Candidate response was truncated before the requested Tier 0/1 works could be found.');
      }
      lines.push(`### Locale \`${locale}\``);
      lines.push(
        `- Total works: **${summary.totalWorks ?? 0}** | Needs upgrade: **${summary.needsUpgradeCount ?? candidates.length}** (missing: ${summary.missingCount ?? 0}, stale: ${summary.staleCount ?? 0}, low-tier: ${summary.lowTierCount ?? 0})`,
      );

      if (promotionReview.length) {
        allCaughtUp = false;
        const names = promotionReview.map(item => item.canonicalTitle || item.title).join(', ');
        lines.push(`- Promotion review required: **${promotionReview.length}** — ${names}`);
        console.warn(`[${locale}] Existing inactive Gemini tracks require promotion review; not regenerating: ${names}`);
      }
      if (candidates.length === 0) {
        if (!promotionReview.length) {
          console.log(`[${locale}] No works need TTS upgrade. All caught up!`);
          lines.push('- Status: All works are already Tier 2+ and up to date.');
        }
        lines.push('');
        continue;
      }

      allCaughtUp = false;
      const slots = validateCandidateSlots(candidates, { requirePointerETag: true });
      const titles = candidates.map(c => c.canonicalTitle || c.title).filter(Boolean);
      console.log(`[${locale}] Top ${titles.length} upgrade candidates:`);
      lines.push(`- Candidates: **${titles.length}**`);
      for (const c of candidates) {
        console.log(
          `  - ${c.canonicalTitle} (tier=${c.activeTier}, score=${c.priorityScore}, reasons=${(c.upgradeReasons || []).join(',')})`,
        );
        lines.push(
          `  - **${c.canonicalTitle}** (Tier ${c.activeTier} -> Gemini Tier 2, score=${c.priorityScore}, reasons: \`${(c.upgradeReasons || []).join(', ') || 'upgrade'}\`)`,
        );
      }

      const scriptArgs = [
        'scripts/pregenerate_narration.mjs',
        `--env=${opts.env}`,
        '--provider=gemini',
        '--key-tier=free',
        '--check-remote-r2',
        '--generated-by=daily-cron',
        `--locales=${locale}`,
        `--modes=${opts.mode}`,
        `--candidate-slots=${JSON.stringify(slots)}`,
        `--limit=${opts.maxWorks}`,
      ];
      if (opts.dryRun) scriptArgs.push('--dry-run');

      console.log(`[${locale}] Running: node ${scriptArgs.join(' ')}`);
      const result = spawnSync(process.execPath, scriptArgs, {
        env: childEnv,
        encoding: 'utf8',
        stdio: 'pipe',
      });

      const prefix = 'NARRATION_RUN_REPORT ';
      const outputLines = (result.stdout || '').trimEnd().split(/\r?\n/);
      const reportLine = outputLines.findLast(line => line.startsWith(prefix));
      const runReport = reportLine ? JSON.parse(reportLine.slice(prefix.length)) : null;
      console.log(outputLines.filter(line => !line.startsWith(prefix)).join('\n'));
      if (result.stderr) process.stderr.write(result.stderr);

      let verifiedReport = runReport;
      if (!opts.dryRun && runReport?.completed > 0) {
        const current = await fetchUpgradeCandidates({
          baseUrl: opts.baseUrl, token: adminToken, env: opts.env, locale,
          mode: opts.mode, limit: 500, status: 'all',
          artworkIds: slots.map(slot => slot.artworkId),
        });
        const { verified, unverified } = verifyCompletedCandidates(runReport.report, current.items || []);
        const failedSlots = new Set(unverified);
        verifiedReport = {
          ...runReport,
          completed: verified.length,
          report: runReport.report.map(item => failedSlots.has(item)
            ? { ...item, status: 'error', error: 'Uploaded but not active for the current guide; inspect R2 pointer/content hash.' }
            : item),
        };
        if (unverified.length || verified.length !== runReport.completed) {
          failed = true;
          console.error('Uploaded but not verified active:', unverified.map(item => item.title).join(', '));
        }
      }
      lines.push(...summarizeBatch(titles, verifiedReport));
      completed += verifiedReport?.completed ?? 0;
      if (runReport) {
        childEnv.NARRATION_GEMINI_FREE_REQUESTS = String(runReport.freeRequests);
        childEnv.NARRATION_GEMINI_LAST_REQUEST_AT = String(runReport.lastRequestAt);
      }
      if (runReport?.budgetStopped) {
        budgetStopped = true;
        lines.push('- Result: Reached daily Gemini free-tier quota and stopped safely (remaining items continue tomorrow).');
      }

      if (result.status !== 0 || (!opts.dryRun && !runReport)) {
        lines.push(`- Result: Batch failed (exit code: ${result.status ?? 'unavailable'}).`);
        failed = true;
        break;
      }

      lines.push('');
      if (failed) break;
    }
  } catch (err) {
    failed = true;
    allCaughtUp = false;
    lines.push('- Result: Could not finish the upgrade run. See the job log.');
    console.error('Daily Gemini TTS upgrade error:', err?.message || err);
  }

  lines.push(`\n**Total upgraded: ${completed}**`);
  if (!opts.dryRun && completed === 0 && !allCaughtUp) {
    lines.push('**Failed: No upgrades completed.**');
    console.error('Daily Gemini free-tier TTS upgrade: no upgrades completed.');
  }
  appendSummary(opts.summaryOut, lines.join('\n'));
  process.exitCode = dailyExitCode({ dryRun: opts.dryRun, completed, failed, allCaughtUp });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

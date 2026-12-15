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

async function fetchUpgradeCandidates({ baseUrl, token, env, locale, mode, limit }) {
  const qs = new URLSearchParams({
    env,
    locale,
    mode,
    status: 'needs_upgrade',
    limit: String(limit),
    token,
  });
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
      limit: opts.maxWorks,
    });

    const summary = data.summary || {};
    const candidates = Array.isArray(data.items) ? data.items : [];
    lines.push(`### Locale \`${locale}\``);
    lines.push(
      `- Total works: **${summary.totalWorks ?? 0}** | Needs upgrade: **${summary.needsUpgradeCount ?? candidates.length}** (missing: ${summary.missingCount ?? 0}, stale: ${summary.staleCount ?? 0}, low-tier: ${summary.lowTierCount ?? 0})`,
    );

    if (candidates.length === 0) {
      console.log(`[${locale}] No works need TTS upgrade. All caught up!`);
      lines.push('- Status: All works are already Tier 2+ and up to date.');
      lines.push('');
      continue;
    }

    const titles = candidates.map(c => c.canonicalTitle || c.title).filter(Boolean);
    console.log(`[${locale}] Top ${titles.length} upgrade candidates:`);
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
      '--generated-by=daily-cron',
      `--locales=${locale}`,
      `--modes=${opts.mode}`,
      '--dedupe-artwork',
      `--titles=${titles.join(',')}`,
      `--limit=${opts.maxWorks}`,
    ];
    if (opts.dryRun) scriptArgs.push('--dry-run');

    console.log(`[${locale}] Running: node ${scriptArgs.join(' ')}`);
    const result = spawnSync(process.execPath, scriptArgs, {
      env: childEnv,
      encoding: 'utf8',
      stdio: 'pipe',
    });

    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);

    const combined = `${result.stdout || ''}\n${result.stderr || ''}`;
    const hitFreeBudget =
      combined.includes('Free key budget reached') ||
      combined.includes('Quota exhausted on free key');

    if (hitFreeBudget) {
      budgetStopped = true;
      lines.push('- Result: Reached daily Gemini free-tier quota and stopped safely (remaining items continue tomorrow).');
      lines.push('');
      continue;
    }

    if (result.status !== 0) {
      lines.push(`- Result: Exited with code ${result.status}`);
      appendSummary(opts.summaryOut, lines.join('\n'));
      process.exit(result.status || 1);
    }

    lines.push(`- Result: Completed batch for \`${locale}\` (${opts.dryRun ? 'dry-run' : 'uploaded to R2'}).`);
    lines.push('');
  }

  appendSummary(opts.summaryOut, lines.join('\n'));
  console.log('\nDaily Gemini free-tier TTS upgrade finished safely.');
}

main().catch(err => {
  console.error('Daily Gemini TTS upgrade error:', err?.message || err);
  process.exit(1);
});

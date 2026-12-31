#!/usr/bin/env node
/**
 * Pre-generates ElevenLabs Ogg/Opus narration + character-aligned segment timings,
 * archives them locally under tmp/narration-archive/, and uploads them to
 * Cloudflare R2 (artfreeguide-audio) under narration/{staging|production}/...
 *
 * Usage examples:
 *   node scripts/pregenerate_narration.mjs --dry-run --locales=ja,en
 *   node scripts/pregenerate_narration.mjs --env=staging --voice-id=oRjJxMXs2RKFFbRt3qwK --format=opus_48000_64 --max-chars=50000 --confirm-budget
 *   node scripts/pregenerate_narration.mjs --copy-to-prod --from-env=staging --to-env=production
 */

import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import { getTtsAdapter, listTtsProviders, resolveJobTtsConfig } from './tts-adapters/registry.mjs';
import { validateCandidateSlots, selectCurrentCandidateJobs } from './daily_tts_selection.mjs';
import { listR2SlotObjects, assertNewR2Target, assertR2PointerUnchanged } from './daily_r2_guard.mjs';

// Avoid Node Happy Eyeballs / NAT64 IPv6 timeouts in WSL2 environments
dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const execFileAsync = promisify(execFile);

const REPO_ROOT = process.cwd();
const ARCHIVE_ROOT = path.resolve(REPO_ROOT, 'tmp/narration-archive');
const R2_BUCKET = 'artfreeguide-audio';
const D1_DB_NAME = 'artfreeguide_db_trial';
const DEFAULT_DEADLINE = '';

// Known curated works (matches src/lib/dailyArtwork.ts + playlists order)
const PRIORITY_TITLES = [
  '富嶽三十六景 神奈川沖浪裏',
  '神奈川沖浪裏',
  '真珠の耳飾りの少女',
  '星月夜',
  '睡蓮',
  '印象・日の出',
  'モナ・リザ',
  '叫び',
  'ひまわり',
  '最後の晩餐',
  'ゲルニカ',
  '記憶の固執',
  '風神雷神図屏風',
  'ヴィーナスの誕生',
  '夜警',
  '接吻',
  'アテナイの学堂',
  'アビニヨンの娘たち',
];

function parseArgs(argv) {
  const opts = {
    env: 'staging',
    dryRun: false,
    locales: ['ja', 'en'],
    modes: ['standard', 'short', 'deep'],
    provider: 'elevenlabs',
    providerOverrides: {},
    voiceId: '',
    voiceOverrides: {},
    modelId: '',
    modelOverrides: {},
    format: '',
    formatOverrides: {},
    voiceSettingsOverrides: {},
    maxChars: 0,
    deadline: DEFAULT_DEADLINE,
    limit: 0,
    titles: [],
    concurrency: 1,
    skipR2: false,
    checkRemoteR2: false,
    confirmBudget: false,
    copyToProd: false,
    fromEnv: 'staging',
    toEnv: 'production',
    filterVoices: [],
    filterModel: '',
    filterProvider: '',
    requireArtist: false,
    playlistOnly: false,
    dedupeArtwork: false,
    skipExistingLatest: false,
    checkEnv: '',
    geminiKeyTier: 'free',
    generatedBy: process.env.NARRATION_GENERATED_BY || 'manual',
    localD1Json: '',
    candidateSlots: null,
  };

  for (const raw of argv) {
    if (raw === '--dry-run') opts.dryRun = true;
    else if (raw === '--skip-r2') opts.skipR2 = true;
    else if (raw === '--check-remote-r2') opts.checkRemoteR2 = true;
    else if (raw === '--confirm-budget') opts.confirmBudget = true;
    else if (raw === '--copy-to-prod') opts.copyToProd = true;
    else if (raw === '--require-artist') opts.requireArtist = true;
    else if (raw === '--playlist-only') opts.playlistOnly = true;
    else if (raw === '--dedupe-artwork') opts.dedupeArtwork = true;
    else if (raw === '--skip-existing-latest') opts.skipExistingLatest = true;
    else if (raw.startsWith('--key-tier=')) opts.geminiKeyTier = raw.slice('--key-tier='.length).trim().toLowerCase();
    else if (raw.startsWith('--gemini-tier=')) opts.geminiKeyTier = raw.slice('--gemini-tier='.length).trim().toLowerCase();
    else if (raw.startsWith('--generated-by=')) opts.generatedBy = raw.slice('--generated-by='.length).trim() || 'manual';
    else if (raw.startsWith('--env=')) opts.env = raw.slice('--env='.length);
    else if (raw.startsWith('--check-env=')) opts.checkEnv = raw.slice('--check-env='.length);
    else if (raw.startsWith('--from-env=')) opts.fromEnv = raw.slice('--from-env='.length);
    else if (raw.startsWith('--to-env=')) opts.toEnv = raw.slice('--to-env='.length);
    else if (raw.startsWith('--filter-voices=')) {
      opts.filterVoices = raw.slice('--filter-voices='.length).split(',').map(s => s.trim()).filter(Boolean);
    } else if (raw.startsWith('--filter-model=')) {
      opts.filterModel = raw.slice('--filter-model='.length).trim();
    } else if (raw.startsWith('--filter-provider=')) {
      opts.filterProvider = raw.slice('--filter-provider='.length).trim().toLowerCase();
    } else if (raw.startsWith('--locales=')) {
      opts.locales = raw.slice('--locales='.length).split(',').map(s => s.trim()).filter(Boolean);
    } else if (raw.startsWith('--modes=')) {
      opts.modes = raw.slice('--modes='.length).split(',').map(s => s.trim()).filter(Boolean);
    } else if (raw.startsWith('--provider=')) {
      opts.provider = raw.slice('--provider='.length).trim().toLowerCase();
    } else if (raw.startsWith('--provider-')) {
      const m = /^--provider-([a-z]{2})=(.+)$/.exec(raw);
      if (m) opts.providerOverrides[m[1]] = m[2].trim().toLowerCase();
    } else if (raw.startsWith('--voice-id=')) {
      opts.voiceId = raw.slice('--voice-id='.length).trim();
    } else if (raw.startsWith('--voice-settings=')) {
      try {
        opts.voiceSettingsOverrides = JSON.parse(raw.slice('--voice-settings='.length));
      } catch (err) {
        console.error(`Invalid JSON for --voice-settings: ${err?.message || err}`);
        process.exit(1);
      }
    } else if (raw.startsWith('--voice-')) {
      const m = /^--voice-([a-z]{2})=(.+)$/.exec(raw);
      if (m) opts.voiceOverrides[m[1]] = m[2].trim();
    } else if (raw.startsWith('--model-id=')) {
      opts.modelId = raw.slice('--model-id='.length).trim();
    } else if (raw.startsWith('--model-')) {
      const m = /^--model-([a-z]{2})=(.+)$/.exec(raw);
      if (m) opts.modelOverrides[m[1]] = m[2].trim();
    } else if (raw.startsWith('--format=')) {
      opts.format = raw.slice('--format='.length).trim();
    } else if (raw.startsWith('--format-')) {
      const m = /^--format-([a-z]{2})=(.+)$/.exec(raw);
      if (m) opts.formatOverrides[m[1]] = m[2].trim();
    } else if (raw.startsWith('--max-chars=')) {
      opts.maxChars = Math.max(0, Number.parseInt(raw.slice('--max-chars='.length), 10) || 0);
    } else if (raw.startsWith('--deadline=')) {
      opts.deadline = raw.slice('--deadline='.length).trim();
    } else if (raw.startsWith('--limit=')) {
      opts.limit = Math.max(0, Number.parseInt(raw.slice('--limit='.length), 10) || 0);
    } else if (raw.startsWith('--titles=')) {
      opts.titles = raw.slice('--titles='.length).split(',').map(s => s.trim()).filter(Boolean);
    } else if (raw.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Math.min(4, Number.parseInt(raw.slice('--concurrency='.length), 10) || 1));
    } else if (raw.startsWith('--candidate-slots=')) {
      opts.candidateSlots = validateCandidateSlots(JSON.parse(raw.slice('--candidate-slots='.length)));
    } else if (raw.startsWith('--local-d1-json=')) {
      opts.localD1Json = raw.slice('--local-d1-json='.length).trim();
    } else if (raw === '--help' || raw === '-h') {
      printUsage();
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${raw}`);
      process.exit(1);
    }
  }
  if (!['free', 'primary'].includes(opts.geminiKeyTier)) {
    throw new Error('Invalid --key-tier: use free or primary.');
  }
  if (opts.generatedBy === 'daily-cron' && !opts.candidateSlots) {
    throw new Error('Daily cron requires exact --candidate-slots from the admin API.');
  }
  if (opts.generatedBy === 'daily-cron' && !opts.skipR2) {
    if (!opts.checkRemoteR2) throw new Error('Daily cron requires --check-remote-r2.');
    opts.candidateSlots = validateCandidateSlots(opts.candidateSlots, { requirePointerETag: true });
  }
  return opts;
}

function printUsage() {
  console.log(`Usage: node scripts/pregenerate_narration.mjs [options]
  --dry-run                Inspect D1 guides and estimate chars/jobs without calling TTS APIs
  --env=staging|production Target R2 environment prefix (default: staging)
  --locales=ja,en          Comma-separated locales in priority order (default: ja,en)
  --modes=standard,short,deep Comma-separated modes (default: standard,short,deep)
  --provider=<name>        TTS adapter (${listTtsProviders().join('|')}, default: elevenlabs)
  --provider-<loc>=<name>  Per-locale TTS adapter override (e.g. --provider-ja=azure --provider-en=elevenlabs)
  --voice-id=<id>          Default voice_id (or comma-separated pool for per-artwork rotation)
  --voice-<loc>=<id>       Per-locale voice_id or pool (e.g. --voice-ja=id1,id2)
  --model-id=<id>          Model override for the active provider
  --model-<loc>=<id>       Per-locale model override
  --format=<fmt>           Output format override for the active provider
  --voice-settings=<json>  JSON object merged into provider default voiceSettings
  --max-chars=<N>          Hard cap on cumulative input characters synthesized in this run
  --deadline=<ISO>         Optional hard UTC stop timestamp (e.g. 2026-12-01T00:00:00Z)
  --limit=<N>              Max number of synthesis jobs to run
  --titles=a,b             Filter to matching titles (manual runs only)
  --candidate-slots=<json> Exact artwork/locale/mode/contentHash from daily admin API
  --concurrency=1..4       Parallelism (default: 1; capped at 2 for live synthesis)
  --check-remote-r2        Daily: verify exact slot and pointer before synth/upload; manual: check cached audio
  --skip-r2                Keep generated files locally without uploading to R2
  --confirm-budget         Required for live ElevenLabs synthesis if subscription lacks user_read
  --copy-to-prod           Upload local/staging archive artifacts under production prefix (no TTS calls)
  --filter-voices=id1,id2  Only copy artifacts/pointers whose manifest.voiceId is in this list
  --filter-model=<id>      Only copy artifacts/pointers whose manifest.modelId matches
  --filter-provider=<name> Only copy artifacts/pointers whose manifest.provider matches
  --require-artist         Skip D1 rows without an artist (avoids legacy empty-artist duplicates)
  --playlist-only          Only include curated/playlist artworks
  --dedupe-artwork         Keep at most one D1 row per (artworkId, locale, mode), skipping works already cached
  --skip-existing-latest   Treat any valid latest.json (regardless of provider/voice) as already cached
  --check-env=<env>        Environment to inspect when checking --skip-existing-latest (default: --env)
  --key-tier=free|primary  Initial Gemini API key tier (default: free = daily gradual runs capped at
                           10 free API requests/run; primary = Tier 1 key for bulk runs, falls back
                           to free on quota errors)
`);
}

async function loadAppModules() {
  const virtualEntry = `
    export * from './src/lib/narration.ts';
    export * from './src/lib/narrationText.ts';
    export * from './src/lib/guideText.ts';
    export * from './src/lib/names.ts';
    export * from './src/lib/playlists.ts';
    export * from './src/lib/i18n.ts';
  `;
  const result = esbuild.buildSync({
    stdin: {
      contents: virtualEntry,
      resolveDir: REPO_ROOT,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent',
  });
  const tmpBundle = path.join(ARCHIVE_ROOT, '.bundle-helpers.mjs');
  fs.mkdirSync(ARCHIVE_ROOT, { recursive: true });
  fs.writeFileSync(tmpBundle, result.outputFiles[0].text, 'utf8');
  return await import(`${pathToFileURL(tmpBundle).href}?t=${Date.now()}`);
}

function parseLocaleFromCacheKey(cacheKey, isLocale) {
  const parts = String(cacheKey || '').split('::');
  if (parts.length >= 3) {
    const tail = parts[parts.length - 1];
    if (isLocale(tail)) return tail;
  }
  return 'ja';
}

function parseGuidePayload(payload, sanitizeGuideText, locale, strict = false) {
  const raw = String(payload || '').trim();
  if (!raw) return null;
  let short = '';
  let standard = '';
  let deep = '';
  try {
    let jsonString = raw;
    const firstBrace = jsonString.indexOf('{');
    const lastBrace = jsonString.lastIndexOf('}');
    if (!strict && firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      jsonString = jsonString.substring(firstBrace, lastBrace + 1);
    }
    const parsed = JSON.parse(jsonString);
    short = typeof parsed.short === 'string' ? parsed.short : '';
    standard = typeof parsed.standard === 'string' ? parsed.standard : '';
    deep = typeof parsed.deep === 'string' ? parsed.deep : '';
  } catch {
    return null;
  }
  return {
    short: sanitizeGuideText(short, locale),
    standard: sanitizeGuideText(standard, locale),
    deep: sanitizeGuideText(deep, locale),
  };
}

function fetchD1Guides(localJsonPath) {
  if (localJsonPath) {
    const parsed = JSON.parse(fs.readFileSync(localJsonPath, 'utf8'));
    return Array.isArray(parsed) ? parsed : parsed.results || [];
  }
  const sql = 'SELECT cache_key, title, artist, payload, updated_at FROM artwork_guides ORDER BY updated_at DESC';
  const stdout = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', D1_DB_NAME, '--remote', '--env', 'staging', '--json', '--command', sql],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, cwd: REPO_ROOT },
  );
  const parsed = JSON.parse(stdout);
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  const rows = first?.results ?? [];
  fs.mkdirSync(ARCHIVE_ROOT, { recursive: true });
  fs.writeFileSync(path.join(ARCHIVE_ROOT, 'd1-snapshot.json'), JSON.stringify(rows, null, 2), 'utf8');
  return rows;
}

function localFileForKey(key) {
  return path.join(ARCHIVE_ROOT, key);
}

function remoteR2Exists(key) {
  try {
    execFileSync(
      'npx',
      ['wrangler', 'r2', 'object', 'get', `${R2_BUCKET}/${key}`, '--remote', '--pipe'],
      { stdio: ['ignore', 'pipe', 'ignore'], cwd: REPO_ROOT },
    );
    return true;
  } catch {
    return false;
  }
}

async function uploadR2FileAsync(key, localPath, contentType, cacheControl, { maxAttempts = 3 } = {}) {
  const existingNodeOpts = process.env.NODE_OPTIONS || '';
  const nodeOpts = existingNodeOpts.includes('--dns-result-order')
    ? existingNodeOpts
    : `${existingNodeOpts} --dns-result-order=ipv4first`.trim();
  const env = { ...process.env, NODE_OPTIONS: nodeOpts };
  const args = [
    'wrangler',
    'r2',
    'object',
    'put',
    `${R2_BUCKET}/${key}`,
    '--file',
    localPath,
    '--content-type',
    contentType,
    '--cache-control',
    cacheControl,
    '--remote',
  ];
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await execFileAsync('npx', args, { cwd: REPO_ROOT, env });
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise(r => setTimeout(r, 1500 * attempt));
      }
    }
  }
  throw lastErr;
}

function geminiCheckpoint(job, opts) {
  const keyFor = (tier, index, text) => {
    const hash = createHash('sha256')
      .update(JSON.stringify([job.contentHash, job.voiceConfigHash, index, text]))
      .digest('hex');
    return `narration-checkpoints/${opts.env}/gemini/v1/${tier}/${hash}.opus`;
  };

  return {
    async load(tier, index, text) {
      const key = keyFor(tier, index, text);
      if (opts.skipR2) {
        try {
          return fs.readFileSync(localFileForKey(key));
        } catch (err) {
          if (err.code === 'ENOENT') return null;
          throw err;
        }
      }
      try {
        const { stdout } = await execFileAsync(
          'npx', ['wrangler', 'r2', 'object', 'get', `${R2_BUCKET}/${key}`, '--remote', '--pipe'],
          { cwd: REPO_ROOT, encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 },
        );
        return stdout;
      } catch (err) {
        if (String(err.stderr).includes('The specified key does not exist.')) return null;
        throw new Error('Could not read Gemini paragraph checkpoint from R2.');
      }
    },
    async save(tier, index, text, audio) {
      const key = keyFor(tier, index, text);
      const destination = localFileForKey(key);
      const temporary = path.join(opts.skipR2 ? path.dirname(destination) : os.tmpdir(), `${randomUUID()}.opus`);
      if (opts.skipR2) fs.mkdirSync(path.dirname(temporary), { recursive: true });
      try {
        fs.writeFileSync(temporary, audio);
        if (opts.skipR2) {
          fs.renameSync(temporary, destination);
        } else {
          await uploadR2FileAsync(key, temporary, 'audio/ogg; codecs=opus', 'private, no-store');
        }
      } finally {
        fs.rmSync(temporary, { force: true });
      }
    },
  };
}

function uploadR2File(key, localPath, contentType, cacheControl) {
  execFileSync(
    'npx',
    [
      'wrangler',
      'r2',
      'object',
      'put',
      `${R2_BUCKET}/${key}`,
      '--file',
      localPath,
      '--content-type',
      contentType,
      '--cache-control',
      cacheControl,
      '--remote',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'], cwd: REPO_ROOT },
  );
}

function buildPriorityScore(job, opts, playlistTitleSet, canonicalName) {
  const localeIdx = opts.locales.indexOf(job.locale);
  const modeIdx = opts.modes.indexOf(job.mode);
  const canon = canonicalName(job.title);
  const curatedIdx = PRIORITY_TITLES.indexOf(canon);
  const isPlaylist = playlistTitleSet.has(canon);
  const isPriorityWork = curatedIdx !== -1 || isPlaylist;

  // Prefer canonical Japanese title + non-empty artist rows before alias/empty-artist duplicates.
  const isExactCanonicalRow = job.title.trim() === canon && job.artist.trim().length > 0;
  const rowQualityPenalty = isExactCanonicalRow ? 0 : job.artist.trim().length > 0 ? 1 : 2;

  let tier = 100 + localeIdx * 10 + modeIdx;
  if (job.mode === 'standard') {
    tier = localeIdx * 4 + (isPriorityWork ? 0 : 2) + (rowQualityPenalty > 0 ? 1 : 0);
  } else {
    tier = 20 + localeIdx * 10 + modeIdx * 3 + (isPriorityWork ? 0 : 1) + (rowQualityPenalty > 0 ? 1 : 0);
  }
  const workOrder = curatedIdx !== -1 ? curatedIdx : isPlaylist ? 500 : 1000;
  return tier * 100000 + rowQualityPenalty * 10000 + workOrder;
}

async function copyArchiveEnvironment(opts, helpers) {
  const { resolveNarrationEnvironment } = helpers;
  const fromEnv = resolveNarrationEnvironment(opts.fromEnv);
  const toEnv = resolveNarrationEnvironment(opts.toEnv);
  const fromRoot = path.join(ARCHIVE_ROOT, 'narration', fromEnv);
  if (!fs.existsSync(fromRoot)) {
    console.error(`Local archive for ${fromEnv} not found at ${fromRoot}`);
    process.exit(1);
  }

  const hasFilters =
    opts.filterVoices.length > 0 || Boolean(opts.filterModel) || Boolean(opts.filterProvider);

  function matchesManifestFilter(manifestPath) {
    if (!hasFilters) return true;
    if (!fs.existsSync(manifestPath)) return false;
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (opts.filterVoices.length > 0 && !opts.filterVoices.includes(m.voiceId)) return false;
      if (opts.filterModel && m.modelId !== opts.filterModel) return false;
      if (opts.filterProvider && String(m.provider || '').toLowerCase() !== opts.filterProvider) return false;
      return true;
    } catch {
      return false;
    }
  }

  const artifacts = [];
  const pointers = [];
  let skipped = 0;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!['audio.opus', 'manifest.json', 'latest.json'].includes(entry.name)) continue;

      if (hasFilters) {
        if (entry.name === 'latest.json') {
          let pointedHash = '';
          try {
            pointedHash = JSON.parse(fs.readFileSync(full, 'utf8')).voiceConfigHash || '';
          } catch {
            pointedHash = '';
          }
          const manifestPath = pointedHash ? path.join(path.dirname(full), pointedHash, 'manifest.json') : '';
          if (!matchesManifestFilter(manifestPath)) {
            skipped++;
            continue;
          }
        } else {
          const manifestPath = path.join(path.dirname(full), 'manifest.json');
          if (!matchesManifestFilter(manifestPath)) {
            skipped++;
            continue;
          }
        }
      }

      const rel = path.relative(path.join(ARCHIVE_ROOT, 'narration', fromEnv), full);
      const destKey = `narration/${toEnv}/${rel.split(path.sep).join('/')}`;
      const destLocal = localFileForKey(destKey);
      fs.mkdirSync(path.dirname(destLocal), { recursive: true });
      fs.copyFileSync(full, destLocal);

      const item = {
        destKey,
        destLocal,
        ct: entry.name === 'audio.opus' ? 'audio/ogg; codecs=opus' : 'application/json',
        cc: entry.name === 'latest.json' ? 'public, max-age=300' : 'public, max-age=31536000, immutable',
      };
      if (entry.name === 'latest.json') pointers.push(item);
      else artifacts.push(item);
    }
  }

  walk(fromRoot);

  if (!opts.skipR2) {
    const uploadBatch = async items => {
      let idx = 0;
      const workers = Array.from({ length: Math.min(opts.concurrency, items.length || 1) }, async () => {
        while (idx < items.length) {
          const item = items[idx++];
          await uploadR2FileAsync(item.destKey, item.destLocal, item.ct, item.cc);
        }
      });
      await Promise.all(workers);
    };
    await uploadBatch(artifacts);
    await uploadBatch(pointers);
  }

  const copied = artifacts.length + pointers.length;
  console.log(
    `Copied ${copied} narration objects (${artifacts.length} artifacts, ${pointers.length} pointers, ${skipped} filtered out) from ${fromEnv} -> ${toEnv} (skipR2=${opts.skipR2}).`,
  );
}

async function checkDailyR2Target(job, opts, helpers, { beforePromotion = false } = {}) {
  if (opts.generatedBy !== 'daily-cron' || opts.skipR2) return;
  const latestKey = helpers.narrationLatestKey(opts.env, job.artworkId, job.locale, job.mode, job.contentHash);
  const versionPrefix = helpers.narrationAudioKey(opts.env, job.artworkId, job.locale, job.mode,
    job.contentHash, job.voiceConfigHash).replace(/audio\.opus$/, '');
  const slotPrefix = latestKey.replace(/latest\.json$/, '');
  const objects = await listR2SlotObjects({
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    token: process.env.CLOUDFLARE_API_TOKEN,
    bucket: R2_BUCKET,
    prefix: slotPrefix,
  });
  if (beforePromotion) {
    assertR2PointerUnchanged(objects, { latestKey, expectedPointerETag: job.latestPointerETag });
    if (!objects.has(versionPrefix + 'audio.opus') || !objects.has(versionPrefix + 'manifest.json')) {
      throw new Error('Uploaded R2 artifacts could not be verified before promotion.');
    }
    return;
  }
  assertNewR2Target(objects, { latestKey, versionPrefix, expectedPointerETag: job.latestPointerETag });
}

async function synthesizeAndPersist(job, opts, helpers, extraAdapterOpts = {}) {
  const {
    narrationAudioKey,
    narrationManifestKey,
    narrationLatestKey,
  } = helpers;

  // Verify the real R2 slot immediately before any synthesis request.
  await checkDailyR2Target(job, opts, helpers);
  const adapter = getTtsAdapter(job.provider);
  const synth = await adapter.synthesize(job, {
    helpers,
    repoRoot: REPO_ROOT,
    checkpoint: job.provider === 'gemini' ? geminiCheckpoint(job, opts) : undefined,
    ...extraAdapterOpts,
  });
  if (synth.status !== 'ok') {
    return synth;
  }

  const KNOWN_VOICE_NAMES = {
    GR4dBIFsYe57TxyrHKXz: 'EIKO',
    ok4ERsdqy0XfV8XdOi3U: 'Takashi',
    JBFqnCBsd6RMkjVDRZzb: 'George',
    d4Vuj6wQOxvRyQ320L3k: 'Ren',
    oRjJxMXs2RKFFbRt3qwK: 'Hana',
  };

  const { audioBuf, opusCheck, segments, alignment, charCost, inputChars } = synth;
  const createdAt = new Date().toISOString();
  const voiceName = KNOWN_VOICE_NAMES[job.voiceId] || job.voiceId;
  const keyTier = synth.keyTier || (job.provider === 'gemini' ? opts.geminiKeyTier : undefined);
  const hasVoiceSettings =
    job.voiceSettings && typeof job.voiceSettings === 'object' && Object.keys(job.voiceSettings).length > 0;

  const manifest = {
    version: 1,
    artworkId: job.artworkId,
    canonicalTitle: job.canonicalTitle,
    canonicalArtist: job.canonicalArtist,
    locale: job.locale,
    mode: job.mode,
    contentHash: job.contentHash,
    voiceConfigHash: job.voiceConfigHash,
    provider: job.provider,
    modelId: job.modelId,
    voiceId: job.voiceId,
    voiceName,
    ...(keyTier ? { keyTier } : {}),
    generatedBy: opts.generatedBy || 'manual',
    ...(hasVoiceSettings ? { voiceSettings: job.voiceSettings } : {}),
    outputFormat: job.outputFormat,
    durationMs: opusCheck.durationMs,
    byteLength: audioBuf.length,
    segments,
    createdAt,
  };

  const audioKey = narrationAudioKey(opts.env, job.artworkId, job.locale, job.mode, job.contentHash, job.voiceConfigHash);
  const manifestKey = narrationManifestKey(opts.env, job.artworkId, job.locale, job.mode, job.contentHash, job.voiceConfigHash);
  const latestKey = narrationLatestKey(opts.env, job.artworkId, job.locale, job.mode, job.contentHash);
  const alignmentKey = manifestKey.replace(/manifest\.json$/, 'alignment.json');

  const audioLocal = localFileForKey(audioKey);
  const manifestLocal = localFileForKey(manifestKey);
  const latestLocal = localFileForKey(latestKey);
  const alignmentLocal = localFileForKey(alignmentKey);

  let prevHistory = [];
  if (fs.existsSync(latestLocal)) {
    try {
      const existingLatest = JSON.parse(fs.readFileSync(latestLocal, 'utf8'));
      if (Array.isArray(existingLatest?.history)) {
        prevHistory = [...existingLatest.history];
      } else if (
        existingLatest?.voiceConfigHash &&
        existingLatest.voiceConfigHash !== job.voiceConfigHash
      ) {
        prevHistory = [
          {
            voiceConfigHash: existingLatest.voiceConfigHash,
            promotedAt: existingLatest.updatedAt || '',
            by: 'legacy',
          },
        ];
      }
    } catch {
      prevHistory = [];
    }
  }

  const latest = {
    voiceConfigHash: job.voiceConfigHash,
    updatedAt: createdAt,
    history: [
      {
        voiceConfigHash: job.voiceConfigHash,
        provider: job.provider,
        modelId: job.modelId,
        voiceId: job.voiceId,
        voiceName,
        promotedAt: createdAt,
        by: opts.generatedBy || 'manual',
      },
      ...prevHistory,
    ].slice(0, 20),
  };

  fs.mkdirSync(path.dirname(audioLocal), { recursive: true });
  fs.writeFileSync(audioLocal, audioBuf);
  fs.writeFileSync(manifestLocal, JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(latestLocal, JSON.stringify(latest, null, 2), 'utf8');
  if (alignment) {
    fs.writeFileSync(alignmentLocal, JSON.stringify(alignment, null, 2), 'utf8');
  }

  if (!opts.skipR2) {
    try {
      // Repeat after synthesis; an existing version or changed pointer must not
      // be overwritten. This is not an atomic conditional PUT.
      await checkDailyR2Target(job, opts, helpers);
      // An unsuccessful daily PUT may actually have committed; retry on a
      // later run only after the exact R2 slot has been inspected again.
      const putOptions = { maxAttempts: opts.generatedBy === 'daily-cron' ? 1 : 3 };
      await uploadR2FileAsync(audioKey, audioLocal, 'audio/ogg; codecs=opus', 'public, max-age=31536000, immutable', putOptions);
      await uploadR2FileAsync(manifestKey, manifestLocal, 'application/json', 'public, max-age=31536000, immutable', putOptions);
      await checkDailyR2Target(job, opts, helpers, { beforePromotion: true });
      await uploadR2FileAsync(latestKey, latestLocal, 'application/json', 'public, max-age=300', putOptions);
    } catch (err) {
      return {
        status: 'error',
        httpStatus: 0,
        fatal: opts.generatedBy === 'daily-cron',
        error: `R2 upload failed or deferred (saved locally): ${err?.message || err}`,
        charCost: charCost || job.charCount,
        inputChars: inputChars || job.charCount,
        audioKey,
      };
    }
  }

  return {
    status: 'ok',
    bytes: audioBuf.length,
    durationMs: opusCheck.durationMs,
    segmentCount: segments.length,
    charCost: charCost || job.charCount,
    inputChars: inputChars || job.charCount,
    audioKey,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const helpers = await loadAppModules();
  opts.env = helpers.resolveNarrationEnvironment(opts.env);

  if (opts.copyToProd) {
    await copyArchiveEnvironment(opts, helpers);
    return;
  }

  const deadlineMs = opts.deadline ? Date.parse(opts.deadline) : Number.POSITIVE_INFINITY;
  if (opts.deadline && !Number.isFinite(deadlineMs)) {
    console.error(`Invalid --deadline timestamp: ${opts.deadline}`);
    process.exit(1);
  }

  const rows = fetchD1Guides(opts.localD1Json);
  console.log(`Loaded ${rows.length} rows from D1 artwork_guides.`);

  const playlistTitleSet = new Set();
  for (const pl of helpers.PLAYLISTS) {
    for (const item of pl.items) {
      playlistTitleSet.add(helpers.canonicalName(item.title));
    }
  }

  const titleFilters = opts.titles.map(t => t.toLowerCase());
  const jobs = [];
  const localeTotals = {};

  for (const row of rows) {
    const locale = parseLocaleFromCacheKey(row.cache_key, helpers.isLocale);
    localeTotals[locale] = (localeTotals[locale] || 0) + 1;
    if (!opts.locales.includes(locale)) continue;
    if (opts.requireArtist && !(row.artist || '').trim()) continue;

    const canonicalTitle = helpers.canonicalName(helpers.catalogueTitle(row.title));
    const canonicalArtist = row.artist ? helpers.canonicalName(row.artist) : '';
    if (
      opts.playlistOnly &&
      !playlistTitleSet.has(canonicalTitle) &&
      !PRIORITY_TITLES.includes(canonicalTitle)
    ) {
      continue;
    }
    if (
      titleFilters.length > 0 &&
      !titleFilters.some(
        f =>
          row.title.toLowerCase().includes(f) ||
          canonicalTitle.toLowerCase().includes(f),
      )
    ) {
      continue;
    }

    const parts = parseGuidePayload(row.payload, helpers.sanitizeGuideText, locale, Boolean(opts.candidateSlots));
    if (!parts || (!opts.candidateSlots && !parts.short)) continue;

    const artworkId = helpers.resolveNarrationArtworkId(row.title, row.artist || '');
    const ttsConfig = resolveJobTtsConfig(opts, locale, artworkId);
    const voiceConfigHash = helpers.computeVoiceConfigHash({
      provider: ttsConfig.provider,
      modelId: ttsConfig.modelId,
      voiceId: ttsConfig.voiceId,
      outputFormat: ttsConfig.outputFormat,
      voiceSettings: ttsConfig.voiceSettings,
    });

    for (const mode of opts.modes) {
      if (!helpers.isExplanationMode(mode)) continue;
      const guideText = helpers.composeGuideModeText(parts, mode);
      if (!guideText) continue;
      const synthInput = helpers.buildNarrationSynthesisInput(guideText, locale);
      const charCount = synthInput.synthesisText.length;
      if (charCount === 0) continue;

      const contentHash = helpers.computeContentHash(guideText);
      const manifestKey = helpers.narrationManifestKey(
        opts.env,
        artworkId,
        locale,
        mode,
        contentHash,
        voiceConfigHash,
      );
      const audioKey = helpers.narrationAudioKey(
        opts.env,
        artworkId,
        locale,
        mode,
        contentHash,
        voiceConfigHash,
      );

      // Daily candidates come from the remote latest pointer, even when an earlier
      // attempt left local output after failing to publish that pointer.
      let alreadyCached =
        (opts.generatedBy !== 'daily-cron' || opts.skipR2) &&
        fs.existsSync(localFileForKey(audioKey)) &&
        fs.existsSync(localFileForKey(manifestKey));

      if (!alreadyCached && opts.skipExistingLatest) {
        const inspectEnv = opts.checkEnv ? helpers.resolveNarrationEnvironment(opts.checkEnv) : opts.env;
        const existingLatestKey = helpers.narrationLatestKey(
          inspectEnv,
          artworkId,
          locale,
          mode,
          contentHash,
        );
        const existingLatestPath = localFileForKey(existingLatestKey);
        if (fs.existsSync(existingLatestPath)) {
          try {
            const latestJson = JSON.parse(fs.readFileSync(existingLatestPath, 'utf8'));
            const pointedHash = latestJson?.voiceConfigHash;
            if (pointedHash) {
              const pointedManifest = localFileForKey(
                helpers.narrationManifestKey(inspectEnv, artworkId, locale, mode, contentHash, pointedHash),
              );
              const pointedAudio = localFileForKey(
                helpers.narrationAudioKey(inspectEnv, artworkId, locale, mode, contentHash, pointedHash),
              );
              alreadyCached = fs.existsSync(pointedManifest) && fs.existsSync(pointedAudio);
            }
          } catch {
            alreadyCached = false;
          }
        }
      }

      if (!alreadyCached && opts.checkRemoteR2 && opts.generatedBy !== 'daily-cron') {
        alreadyCached = remoteR2Exists(manifestKey) && remoteR2Exists(audioKey);
      }

      jobs.push({
        title: row.title,
        artist: row.artist || '',
        canonicalTitle,
        canonicalArtist,
        artworkId,
        locale,
        mode,
        guideText,
        contentHash,
        provider: ttsConfig.provider,
        modelId: ttsConfig.modelId,
        voiceId: ttsConfig.voiceId,
        outputFormat: ttsConfig.outputFormat,
        voiceSettings: ttsConfig.voiceSettings,
        voiceConfigHash,
        charCount,
        alreadyCached,
      });
    }
  }

  const currentCandidateJobs = opts.candidateSlots
    ? selectCurrentCandidateJobs(jobs, opts.candidateSlots)
    : null;

  jobs.sort(
    (a, b) =>
      buildPriorityScore(a, opts, playlistTitleSet, helpers.canonicalName) -
      buildPriorityScore(b, opts, playlistTitleSet, helpers.canonicalName),
  );

  let effectiveJobs = jobs;
  if (opts.candidateSlots) {
    // Selection occurs before manual priority sorting below, using the newest
    // D1 row and the exact content hash chosen by the admin endpoint.
    effectiveJobs = currentCandidateJobs;
  } else if (opts.dedupeArtwork) {
    const cachedArtworkKeys = new Set();
    for (const j of jobs) {
      if (j.alreadyCached) cachedArtworkKeys.add(`${j.artworkId}:${j.locale}:${j.mode}`);
    }
    const seenArtworkKeys = new Set();
    effectiveJobs = [];
    for (const j of jobs) {
      const k = `${j.artworkId}:${j.locale}:${j.mode}`;
      if (seenArtworkKeys.has(k)) continue;
      seenArtworkKeys.add(k);
      if (cachedArtworkKeys.has(k) && !j.alreadyCached) {
        effectiveJobs.push({ ...j, alreadyCached: true });
      } else {
        effectiveJobs.push(j);
      }
    }
  }

  const pendingJobs = effectiveJobs.filter(j => !j.alreadyCached);
  const limitedJobs = opts.limit > 0 ? pendingJobs.slice(0, opts.limit) : pendingJobs;

  const summaryByLocaleMode = {};
  let totalInputChars = 0;
  for (const j of limitedJobs) {
    const k = `${j.locale}/${j.mode} (${j.provider}:${j.voiceId})`;
    if (!summaryByLocaleMode[k]) summaryByLocaleMode[k] = { count: 0, chars: 0 };
    summaryByLocaleMode[k].count += 1;
    summaryByLocaleMode[k].chars += j.charCount;
    totalInputChars += j.charCount;
  }

  console.log('D1 rows by locale:', JSON.stringify(localeTotals));
  console.log(
    `Total matching jobs: ${effectiveJobs.length} | Already cached: ${effectiveJobs.length - pendingJobs.length} | Pending: ${pendingJobs.length} | Selected: ${limitedJobs.length}`,
  );
  console.log('Selected breakdown:', JSON.stringify(summaryByLocaleMode, null, 2));
  console.log(`Estimated total input chars: ${totalInputChars}`);

  if (opts.dryRun) {
    if (opts.generatedBy === 'daily-cron' && !opts.skipR2) {
      // Exercise the same read-only preflight as the live cron. This branch
      // returns before provider preflight, synthesis, or uploading any files.
      for (const job of limitedJobs) await checkDailyR2Target(job, opts, helpers);
      console.log(`Dry-run R2 slot guard passed for ${limitedJobs.length} selected job(s).`);
    }
    console.log('\nFirst 15 priority jobs (dry-run):');
    for (const j of limitedJobs.slice(0, 15)) {
      console.log(
        `  - [${j.locale}/${j.mode}] (${j.provider}/${j.modelId}/${j.voiceId}) ${j.canonicalTitle} (${j.artworkId}) | chars=${j.charCount} | hash=${j.contentHash}`,
      );
    }
    return;
  }

  const activeProviders = [...new Set(limitedJobs.map(j => j.provider))];
  const geminiKeyContext = activeProviders.includes('gemini')
    ? {
        activeTier: opts.geminiKeyTier === 'primary' || opts.geminiKeyTier === 'paid' ? 'primary' : 'free',
        lastRequestAt: Number(process.env.NARRATION_GEMINI_LAST_REQUEST_AT) || 0,
        requestCounts: { free: Number(process.env.NARRATION_GEMINI_FREE_REQUESTS) || 0, primary: 0 },
        maxFreeRequests: 10, // GEMINI_API_KEY_FREE is ~10 requests/day (RPD); cap per run
        pendingRateLimit: Promise.resolve(),
        async waitForRateLimit(tier, minIntervalMs) {
          const run = this.pendingRateLimit.then(async () => {
            if (tier === 'free' && this.requestCounts.free >= this.maxFreeRequests) {
              throw new Error('GEMINI_FREE_BUDGET_EXHAUSTED');
            }
            const now = Date.now();
            const elapsed = now - this.lastRequestAt;
            if (elapsed < minIntervalMs) {
              await new Promise(r => setTimeout(r, minIntervalMs - elapsed));
            }
            this.lastRequestAt = Date.now();
            this.requestCounts[tier] = (this.requestCounts[tier] || 0) + 1;
          });
          this.pendingRateLimit = run.catch(() => {});
          return run;
        },
      }
    : null;

  for (const providerName of activeProviders) {
    const adapter = getTtsAdapter(providerName);
    const preflight = await adapter.checkPreflight({ repoRoot: REPO_ROOT, keyTier: opts.geminiKeyTier });
    if (preflight.missingKey) {
      console.error(preflight.message);
      process.exit(1);
    }
    if (providerName === 'elevenlabs') {
      if (preflight.ok) {
        console.log('ElevenLabs subscription:', JSON.stringify({ ...preflight, apiKey: undefined }));
        if (preflight.allowedToExtend) {
          console.error('ABORT: allowed_to_extend_character_limit is true (overage billing enabled). Disable overage first.');
          process.exit(1);
        }
        if (opts.maxChars === 0) {
          opts.maxChars = preflight.remainingChars;
        }
      } else {
        console.warn(`Could not read /v1/user/subscription (status=${preflight.status}).`);
        if (!opts.confirmBudget || opts.maxChars <= 0) {
          console.error(
            'ABORT: Pass both --confirm-budget and --max-chars=<N> when subscription credit cannot be verified via API.',
          );
          process.exit(1);
        }
      }
    } else if (!preflight.ok) {
      console.error(`Preflight failed for ${providerName}: ${preflight.message}`);
      process.exit(1);
    } else {
      console.log(`Provider ${providerName} preflight:`, JSON.stringify(preflight));
    }
  }

  const synthConcurrency = Math.min(2, Math.max(1, opts.concurrency));
  let usedInputChars = 0;
  let reportedCharCost = 0;
  let completed = 0;
  let errors = 0;
  let budgetStopped = false;
  const report = [];

  for (let i = 0; i < limitedJobs.length; i += synthConcurrency) {
    if (Date.now() >= deadlineMs) {
      console.log(`Reached deadline (${opts.deadline}). Stopping cleanly.`);
      break;
    }

    const batch = [];
    let provisionalChars = 0;
    for (let k = 0; k < synthConcurrency && i + k < limitedJobs.length; k++) {
      const job = limitedJobs[i + k];
      if (opts.maxChars > 0 && usedInputChars + provisionalChars + job.charCount > opts.maxChars) {
        console.log(
          `Credit/char cap reached (${usedInputChars + provisionalChars} + ${job.charCount} > --max-chars=${opts.maxChars}). Stopping cleanly.`,
        );
        i = limitedJobs.length;
        break;
      }
      provisionalChars += job.charCount;
      batch.push(job);
    }
    if (batch.length === 0) break;

    const results = await Promise.all(
      batch.map(async job => {
        const isGemini = job.provider === 'gemini';
        const minRequestIntervalMs = isGemini
          ? (geminiKeyContext?.activeTier === 'free' ? 20_000 : 6_000)
          : 0;
        try {
          const res = await synthesizeAndPersist(job, opts, helpers, {
            geminiKeyContext, minRequestIntervalMs,
          });
          return { job, res };
        } catch (err) {
          return { job, res: { status: 'error', fatal: true, error: err.message } };
        }
      }),
    );

    let fatalStop = false;
    for (const { job, res } of results) {
      reportedCharCost += res.charCost || 0;
      if (res.status === 'ok' || (res.httpStatus && res.httpStatus > 0) || (res.charCost && res.charCost > 0)) {
        usedInputChars += job.charCount;
      }
      if (res.status === 'ok') {
        completed++;
        const keyTierTag = res.keyTier ? ` [key:${res.keyTier}]` : '';
        console.log(
          `[OK ${completed}/${limitedJobs.length}] [${job.locale}/${job.mode}] (${job.provider}${keyTierTag}) ${job.canonicalTitle} | ${(res.durationMs / 1000).toFixed(1)}s | ${(res.bytes / 1024).toFixed(1)} KB | input=${res.inputChars} cost=${res.charCost}`,
        );
      } else {
        errors++;
        const keyTierTag = res.keyTier ? ` [key:${res.keyTier}]` : '';
        console.error(
          `[ERR] [${job.locale}/${job.mode}] (${job.provider}${keyTierTag}) ${job.canonicalTitle}: ${res.error || res.status}`,
        );
        if (res.fatal) fatalStop = true;
        if (job.provider === 'gemini' && res.freeBudgetExhausted) {
          budgetStopped = true;
          console.warn(
            `[gemini-tts] Free key budget reached (${geminiKeyContext?.maxFreeRequests} API requests/run). Stopping remaining items safely; primary key was not used.`,
          );
          fatalStop = true;
        } else if (job.provider === 'gemini' && res.quotaExhausted && res.keyTier === 'free') {
          budgetStopped = true;
          console.warn(
            `[gemini-tts] Quota exhausted on free key. Stopping remaining items safely; primary key was not used.`,
          );
          fatalStop = true;
        }
      }
      report.push({
        artworkId: job.artworkId,
        title: job.canonicalTitle,
        locale: job.locale,
        mode: job.mode,
        provider: job.provider,
        keyTier: res.keyTier || null,
        modelId: job.modelId,
        voiceId: job.voiceId,
        contentHash: job.contentHash,
        voiceConfigHash: job.voiceConfigHash,
        status: res.status,
        bytes: res.bytes,
        durationMs: res.durationMs,
        segmentCount: res.segmentCount,
        charCost: res.charCost,
        inputChars: res.inputChars,
        audioKey: res.audioKey,
        httpStatus: res.httpStatus,
        fatal: res.fatal,
        deferred: res.freeBudgetExhausted || (res.quotaExhausted && res.keyTier === 'free'),
        error: res.error,
      });
    }

    if (fatalStop) {
      const remainingJobs = limitedJobs.slice(i + batch.length);
      if (remainingJobs.length > 0) {
        console.log(
          `\nUnprocessed items remaining due to quota/stop condition: ${remainingJobs.length} item(s)`,
        );
        for (const rem of remainingJobs.slice(0, 10)) {
          console.log(`  - [${rem.locale}/${rem.mode}] ${rem.canonicalTitle} (${rem.artworkId})`);
        }
        if (remainingJobs.length > 10) {
          console.log(`  ... and ${remainingJobs.length - 10} more`);
        }
      }
      console.log('Stopping batch run safely.');
      break;
    }
  }

  fs.mkdirSync(ARCHIVE_ROOT, { recursive: true });
  const reportPath = path.join(ARCHIVE_ROOT, `run-report-${Date.now()}.json`);
  const runReport = {
    completed, errors, usedInputChars, reportedCharCost, report, budgetStopped,
    freeRequests: geminiKeyContext?.requestCounts.free ?? (Number(process.env.NARRATION_GEMINI_FREE_REQUESTS) || 0),
    lastRequestAt: geminiKeyContext?.lastRequestAt ?? (Number(process.env.NARRATION_GEMINI_LAST_REQUEST_AT) || 0),
  };
  fs.writeFileSync(
    reportPath,
    JSON.stringify(runReport, null, 2),
    'utf8',
  );
  if (opts.generatedBy === 'daily-cron') {
    console.log(`NARRATION_RUN_REPORT ${JSON.stringify(runReport)}`);
  }
  console.log(
    `Done. completed=${completed}, errors=${errors}, inputChars=${usedInputChars}, reportedCharCost=${reportedCharCost}. Report: ${reportPath}`,
  );
  if (opts.generatedBy === 'daily-cron' && report.some(item => item.fatal)) process.exitCode = 1;
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

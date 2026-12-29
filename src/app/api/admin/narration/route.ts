import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { denyAdmin } from '@/lib/adminAuth';
import { sanitizeGuideText } from '@/lib/guideText';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n';
import { canonicalName, catalogueTitle } from '@/lib/names';
import {
  buildNarrationAudioUrl,
  computeContentHash,
  isExplanationMode,
  isValidArtworkId,
  isValidHash,
  narrationAudioKey,
  narrationLatestKey,
  narrationManifestKey,
  resolveNarrationArtworkId,
  resolveNarrationEnvironment,
  type NarrationEnvironment,
  type NarrationLatestPointer,
  type NarrationManifest,
  type NarrationPromotionRecord,
} from '@/lib/narration';
import {
  appendPromotionHistory,
  getTtsTier,
  parseGoodFeedbackWeight,
  parseNarrationR2Key,
  resolveVoiceDisplayName,
  scoreNarrationUpgradePriority,
  summarizeNarrationItems,
  type NarrationAdminItem,
  type NarrationVersionSummary,
} from '@/lib/narrationAdmin';
import { composeGuideModeText, type ExplanationMode, type GuideParts } from '@/lib/narrationText';
import { PLAYLISTS } from '@/lib/playlists';
import { createServiceClient } from '@/lib/supabase';

interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
}

interface D1Database {
  prepare(sql: string): D1Prepared;
}

interface R2ObjectBody {
  etag?: string;
  text(): Promise<string>;
}

interface R2ListResult {
  objects: { key: string; size?: number }[];
  truncated: boolean;
  cursor?: string;
}

interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>;
  head?(key: string): Promise<{ size?: number } | null>;
  put(key: string, value: string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<R2ListResult>;
}

interface GuideRow {
  cache_key: string;
  title: string;
  artist: string;
  payload: string;
  updated_at?: string;
}

interface FeedbackRow {
  title: string;
  cnt: number;
}

interface GoodFeedbackRow {
  title: string;
  comment?: string;
}

const HISTORY_SAMPLE_LIMIT = 5000;

/**
 * Counts total plays per canonical title from Supabase `viewing_history`.
 * Fails open to an empty map if Supabase is unconfigured or unavailable so D1/R2 admin stays usable.
 */
async function loadPlayCountsByTitle(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('viewing_history')
      .select('artworks(title)')
      .limit(HISTORY_SAMPLE_LIMIT);
    if (error || !Array.isArray(data)) return counts;

    for (const row of data as Array<{ artworks?: { title?: string } | { title?: string }[] | null }>) {
      const artwork = Array.isArray(row.artworks) ? row.artworks[0] : row.artworks;
      const rawTitle = artwork?.title?.trim();
      if (!rawTitle) continue;
      const key = canonicalName(catalogueTitle(rawTitle));
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  } catch {
    // Graceful fallback when Supabase is unavailable
  }
  return counts;
}

async function getBindings() {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const e = env as unknown as {
      DB?: D1Database;
      AUDIO?: R2Bucket;
      NARRATION_ENV?: string;
    };
    return {
      db: e.DB ?? null,
      audio: e.AUDIO ?? null,
      defaultEnv: resolveNarrationEnvironment(e.NARRATION_ENV ?? process.env.NARRATION_ENV),
    };
  } catch {
    return {
      db: null,
      audio: null,
      defaultEnv: resolveNarrationEnvironment(process.env.NARRATION_ENV),
    };
  }
}

function parseLocaleFromCacheKey(cacheKey: string): Locale {
  const parts = String(cacheKey || '').split('::');
  if (parts.length >= 3) {
    const tail = parts[parts.length - 1];
    if (isLocale(tail)) return tail;
  }
  return DEFAULT_LOCALE;
}

function parseGuideParts(payload: string, locale: Locale): GuideParts | null {
  try {
    const parsed = JSON.parse(payload) as Record<string, unknown>;
    const short = typeof parsed?.short === 'string' ? sanitizeGuideText(parsed.short, locale) : '';
    const standard = typeof parsed?.standard === 'string' ? sanitizeGuideText(parsed.standard, locale) : '';
    const deep = typeof parsed?.deep === 'string' ? sanitizeGuideText(parsed.deep, locale) : '';
    if (!short && !standard && !deep) return null;
    return { short, standard, deep };
  } catch {
    return null;
  }
}

async function listAllR2Keys(bucket: R2Bucket, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  const seenKeys = new Set<string>();
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const res = await bucket.list({ prefix, cursor, limit: 1000 });
    if (!Array.isArray(res?.objects) || typeof res.truncated !== 'boolean') {
      throw new Error('R2 listing incomplete or malformed.');
    }
    for (const obj of res.objects) {
      if (typeof obj.key !== 'string' || !obj.key.startsWith(prefix) || seenKeys.has(obj.key)) {
        throw new Error('R2 listing contained invalid or duplicate keys.');
      }
      seenKeys.add(obj.key);
      keys.push(obj.key);
    }
    if (!res.truncated) return keys;
    if (!res.cursor || seenCursors.has(res.cursor)) {
      throw new Error('R2 listing truncated without a fresh cursor.');
    }
    seenCursors.add(res.cursor);
    cursor = res.cursor;
  }
  throw new Error('R2 listing exceeded 20-page limit.');
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

const TOUR_TITLES = new Set<string>(
  PLAYLISTS.flatMap(playlist => playlist.items.map(item => canonicalName(catalogueTitle(item.title))))
);

/**
 * GET /api/admin/narration
 * Lists narration coverage across D1 artwork guides and R2 audio tracks,
 * including coexisting TTS versions and upgrade priority for daily Gemini cron.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const denied = await denyAdmin(req, url.searchParams.get('token'));
    if (denied) return denied;

    const { db, audio, defaultEnv } = await getBindings();
    if (!db || !audio) {
      return NextResponse.json(
        { error: 'D1 (DB) and R2 (AUDIO) bindings are required' },
        { status: 503 }
      );
    }

    const rawEnv = url.searchParams.get('env')?.trim();
    const narrationEnv: NarrationEnvironment = rawEnv
      ? resolveNarrationEnvironment(rawEnv)
      : defaultEnv;
    const rawLocale = url.searchParams.get('locale')?.trim() || DEFAULT_LOCALE;
    const locale: Locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
    const rawMode = url.searchParams.get('mode')?.trim() || 'standard';
    if (!isExplanationMode(rawMode)) {
      return NextResponse.json({ error: 'invalid_mode' }, { status: 400 });
    }
    const mode: ExplanationMode = rawMode;
    const statusFilter = (url.searchParams.get('status') || 'all').trim();
    const strictR2 = url.searchParams.get('strict_r2') === '1';
    const query = (url.searchParams.get('q') || '').trim().toLowerCase();
    const artworkIds = new Set((url.searchParams.get('artwork_ids') || '').split(',').filter(Boolean));
    if ([...artworkIds].some(id => !isValidArtworkId(id)) || artworkIds.size > 20) {
      return NextResponse.json({ error: 'invalid_artwork_ids' }, { status: 400 });
    }
    const limitParam = Number.parseInt(url.searchParams.get('limit') || '200', 10);
    const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(500, limitParam)) : 200;

    // 1. Load guides, negative/positive feedback from D1, play counts from Supabase, and R2 keys
    const [guidesRes, feedbackRes, goodFeedbackRes, playCountsByTitle, r2Keys] = await Promise.all([
      db
        .prepare('SELECT cache_key, title, artist, payload, updated_at FROM artwork_guides ORDER BY updated_at DESC')
        .all<GuideRow>(),
      db
        .prepare("SELECT title, COUNT(*) AS cnt FROM guide_feedback WHERE kind IN ('bad', 'bug') GROUP BY title")
        .all<FeedbackRow>()
        .catch(() => ({ results: [] as FeedbackRow[] })),
      db
        .prepare("SELECT title, comment FROM guide_feedback WHERE kind = 'good'")
        .all<GoodFeedbackRow>()
        .catch(() => ({ results: [] as GoodFeedbackRow[] })),
      loadPlayCountsByTitle(),
      listAllR2Keys(audio, `narration/${narrationEnv}/`),
    ]);

    const feedbackByTitle = new Map<string, number>();
    for (const row of feedbackRes.results ?? []) {
      const key = canonicalName(catalogueTitle(row.title));
      feedbackByTitle.set(key, (feedbackByTitle.get(key) ?? 0) + Number(row.cnt || 0));
    }

    const likesByTitle = new Map<string, number>();
    for (const row of goodFeedbackRes.results ?? []) {
      const key = canonicalName(catalogueTitle(row.title));
      likesByTitle.set(key, (likesByTitle.get(key) ?? 0) + parseGoodFeedbackWeight(row.comment));
    }

    // 2. Index R2 keys by artworkId + contentHash for the requested locale/mode
    const latestKeyBySlot = new Map<string, string>();
    const manifestKeysBySlot = new Map<string, { voiceConfigHash: string; key: string }[]>();
    const contentHashesByArtwork = new Map<string, Set<string>>();

    for (const key of r2Keys) {
      const parsed = parseNarrationR2Key(key);
      if (!parsed || parsed.locale !== locale || parsed.mode !== mode) continue;

      const slot = `${parsed.artworkId}::${parsed.contentHash}`;
      if (!contentHashesByArtwork.has(parsed.artworkId)) {
        contentHashesByArtwork.set(parsed.artworkId, new Set());
      }
      contentHashesByArtwork.get(parsed.artworkId)!.add(parsed.contentHash);

      if (parsed.kind === 'latest') {
        latestKeyBySlot.set(slot, key);
      } else {
        const list = manifestKeysBySlot.get(slot) ?? [];
        list.push({ voiceConfigHash: parsed.voiceConfigHash, key });
        manifestKeysBySlot.set(slot, list);
      }
    }

    // 3. Deduplicate guides per artworkId for the target locale
    const seenArtwork = new Set<string>();
    const availableR2Keys = new Set(r2Keys);
    const workEntries: {
      artworkId: string;
      title: string;
      artist: string;
      canonicalTitle: string;
      canonicalArtist: string;
      contentHash: string;
      inTour: boolean;
      feedbackCount: number;
      playCount: number;
      likeCount: number;
    }[] = [];

    for (const row of guidesRes.results ?? []) {
      if (parseLocaleFromCacheKey(row.cache_key) !== locale) continue;
      const parts = parseGuideParts(row.payload, locale);
      if (!parts) continue;
      const guideText = composeGuideModeText(parts, mode);
      if (!guideText.trim()) continue;

      const canonicalTitle = canonicalName(catalogueTitle(row.title));
      const canonicalArtist = row.artist ? canonicalName(row.artist) : '';
      const artworkId = resolveNarrationArtworkId(row.title, row.artist || '');
      if ((artworkIds.size > 0 && !artworkIds.has(artworkId)) || seenArtwork.has(artworkId)) continue;
      seenArtwork.add(artworkId);

      const contentHash = computeContentHash(guideText);
      workEntries.push({
        artworkId,
        title: row.title,
        artist: row.artist || '',
        canonicalTitle,
        canonicalArtist,
        contentHash,
        inTour: TOUR_TITLES.has(canonicalTitle),
        feedbackCount: feedbackByTitle.get(canonicalTitle) ?? 0,
        playCount: playCountsByTitle.get(canonicalTitle) ?? 0,
        likeCount: likesByTitle.get(canonicalTitle) ?? 0,
      });
    }

    // 4. Read latest.json & manifest.json for matched works
    const items = await mapWithConcurrency(workEntries, 8, async entry => {
      const slot = `${entry.artworkId}::${entry.contentHash}`;
      const latestKey = latestKeyBySlot.get(slot);
      let activeHash = '';
      let latestPointerETag: string | null | undefined = latestKey ? undefined : null;
      let promotionHistory: NarrationPromotionRecord[] = [];
      if (latestKey) {
        try {
          const obj = await audio.get(latestKey);
          if (!obj) throw new Error('Listed R2 pointer could not be read.');
          if (obj) {
            const parsed = JSON.parse(await obj.text()) as NarrationLatestPointer;
            if (parsed?.voiceConfigHash && isValidHash(parsed.voiceConfigHash)) {
              activeHash = parsed.voiceConfigHash;
            } else {
              throw new Error('Listed R2 pointer has invalid voiceConfigHash.');
            }
            if (typeof obj.etag === 'string' && obj.etag.trim()) {
              latestPointerETag = obj.etag;
            } else if (strictR2) {
              throw new Error('Listed R2 pointer ETag unavailable.');
            }
            if (Array.isArray(parsed?.history)) {
              promotionHistory = parsed.history;
            }
          }
        } catch {
          if (strictR2) throw new Error('R2 latest pointer read/validation failed; cannot derive upgrade candidates.');
          activeHash = '';
          latestPointerETag = undefined;
          promotionHistory = [];
        }
      }

      const manifestEntries = manifestKeysBySlot.get(slot) ?? [];
      const versions: NarrationVersionSummary[] = [];
      for (const m of manifestEntries) {
        try {
          const obj = await audio.get(m.key);
          if (!obj) throw new Error('Listed R2 manifest could not be read.');
          const manifest = JSON.parse(await obj.text()) as NarrationManifest;
          if (manifest?.version !== 1 || manifest.artworkId !== entry.artworkId ||
              manifest.locale !== locale || manifest.mode !== mode ||
              manifest.contentHash !== entry.contentHash || manifest.voiceConfigHash !== m.voiceConfigHash) {
            throw new Error('Listed R2 manifest has invalid identity.');
          }
          if (!availableR2Keys.has(narrationAudioKey(narrationEnv, entry.artworkId, locale, mode,
            entry.contentHash, m.voiceConfigHash))) continue;
          const tier = getTtsTier(manifest.provider, manifest.modelId);
          versions.push({
            voiceConfigHash: manifest.voiceConfigHash,
            provider: manifest.provider,
            modelId: manifest.modelId,
            voiceId: manifest.voiceId,
            voiceName: resolveVoiceDisplayName(manifest.voiceId, manifest.voiceName),
            keyTier: typeof manifest.keyTier === 'string' ? manifest.keyTier : undefined,
            generatedBy: typeof manifest.generatedBy === 'string' ? manifest.generatedBy : undefined,
            voiceSettings:
              manifest.voiceSettings && typeof manifest.voiceSettings === 'object'
                ? manifest.voiceSettings
                : undefined,
            outputFormat: manifest.outputFormat,
            tier,
            durationMs: manifest.durationMs || 0,
            byteLength: manifest.byteLength || 0,
            segmentCount: Array.isArray(manifest.segments) ? manifest.segments.length : 0,
            createdAt: manifest.createdAt || '',
            audioUrl: buildNarrationAudioUrl({
              artworkId: entry.artworkId,
              locale,
              mode,
              contentHash: entry.contentHash,
              voiceConfigHash: manifest.voiceConfigHash,
            }),
            isActive: manifest.voiceConfigHash === activeHash,
          });
        } catch {
          if (strictR2) throw new Error('R2 manifest read/validation failed; cannot derive upgrade candidates.');
          // The interactive admin view may still display known healthy versions.
        }
      }

      versions.sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        if (b.tier !== a.tier) return b.tier - a.tier;
        return b.createdAt.localeCompare(a.createdAt);
      });

      const activeVersion = versions.find(v => v.isActive) ?? null;
      const activeTier = activeVersion ? activeVersion.tier : 0;

      const allHashes = contentHashesByArtwork.get(entry.artworkId);
      let staleVersionCount = 0;
      if (allHashes) {
        for (const h of allHashes) {
          if (h !== entry.contentHash) staleVersionCount += 1;
        }
      }
      const isStale = !activeVersion && staleVersionCount > 0;

      const scored = scoreNarrationUpgradePriority({
        activeTier,
        isStale,
        inTour: entry.inTour,
        feedbackCount: entry.feedbackCount,
        playCount: entry.playCount,
        likeCount: entry.likeCount,
      });

      const item: NarrationAdminItem = {
        artworkId: entry.artworkId,
        title: entry.title,
        artist: entry.artist,
        canonicalTitle: entry.canonicalTitle,
        canonicalArtist: entry.canonicalArtist,
        locale,
        mode,
        contentHash: entry.contentHash,
        status: scored.status,
        activeTier,
        latestPointerETag,
        activeVersion,
        versions,
        promotionHistory,
        staleVersionCount,
        inTour: entry.inTour,
        feedbackCount: entry.feedbackCount,
        playCount: entry.playCount,
        likeCount: entry.likeCount,
        priorityScore: scored.priorityScore,
        upgradeReasons: scored.upgradeReasons,
        needsGeminiUpgrade: scored.needsGeminiUpgrade,
      };
      return item;
    });

    items.sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return a.canonicalTitle.localeCompare(b.canonicalTitle, 'ja');
    });

    const summary = summarizeNarrationItems(items);

    const filtered = items.filter(item => {
      if (statusFilter === 'needs_upgrade' && !item.needsGeminiUpgrade) return false;
      if (statusFilter === 'engaged' && item.playCount === 0 && item.likeCount === 0 && item.feedbackCount === 0)
        return false;
      if (statusFilter === 'missing' && item.status !== 'missing') return false;
      if (statusFilter === 'stale' && item.status !== 'stale') return false;
      if (statusFilter === 'low-tier' && item.status !== 'low-tier') return false;
      if (statusFilter === 'ready' && item.status !== 'ready') return false;
      if (statusFilter === 'multi' && item.versions.length < 2) return false;
      if (statusFilter === 'feedback' && item.feedbackCount === 0) return false;
      if (query) {
        const hay = `${item.title} ${item.canonicalTitle} ${item.artist} ${item.canonicalArtist} ${item.artworkId}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    return NextResponse.json({
      env: narrationEnv,
      locale,
      mode,
      summary,
      count: filtered.length,
      items: filtered.slice(0, limit),
    });
  } catch (error: any) {
    console.error('Admin narration GET Error:', error);
    return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/admin/narration
 * - action: 'promote' — points latest.json to a verified coexisting voiceConfigHash
 * - action: 'delete_version' — removes a non-active voiceConfigHash from R2
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const denied = await denyAdmin(req, body?.token);
    if (denied) return denied;

    const { audio, defaultEnv } = await getBindings();
    if (!audio) {
      return NextResponse.json({ error: 'R2 (AUDIO) binding is required' }, { status: 503 });
    }

    const action = typeof body.action === 'string' ? body.action.trim() : '';
    const narrationEnv =
      typeof body.env === 'string' && body.env.trim()
        ? resolveNarrationEnvironment(body.env.trim())
        : defaultEnv;
    const artworkId = typeof body.artworkId === 'string' ? body.artworkId.trim().toLowerCase() : '';
    const rawLocale = typeof body.locale === 'string' ? body.locale.trim() : '';
    const rawMode = typeof body.mode === 'string' ? body.mode.trim() : '';
    const contentHash = typeof body.contentHash === 'string' ? body.contentHash.trim().toLowerCase() : '';
    const voiceConfigHash =
      typeof body.voiceConfigHash === 'string' ? body.voiceConfigHash.trim().toLowerCase() : '';

    if (!isValidArtworkId(artworkId)) {
      return NextResponse.json({ error: 'invalid_artwork_id' }, { status: 400 });
    }
    if (!isLocale(rawLocale)) {
      return NextResponse.json({ error: 'invalid_locale' }, { status: 400 });
    }
    if (!isExplanationMode(rawMode)) {
      return NextResponse.json({ error: 'invalid_mode' }, { status: 400 });
    }
    if (!isValidHash(contentHash) || !isValidHash(voiceConfigHash)) {
      return NextResponse.json({ error: 'invalid_hash' }, { status: 400 });
    }

    const latestKey = narrationLatestKey(narrationEnv, artworkId, rawLocale, rawMode, contentHash);
    const manifestKey = narrationManifestKey(
      narrationEnv,
      artworkId,
      rawLocale,
      rawMode,
      contentHash,
      voiceConfigHash
    );
    const audioKey = narrationAudioKey(
      narrationEnv,
      artworkId,
      rawLocale,
      rawMode,
      contentHash,
      voiceConfigHash
    );

    if (action === 'promote') {
      const manifestObj = await audio.get(manifestKey);
      if (!manifestObj) {
        return NextResponse.json({ error: 'manifest_not_found' }, { status: 404 });
      }
      const audioExists = audio.head ? Boolean(await audio.head(audioKey)) : Boolean(await audio.get(audioKey));
      if (!audioExists) {
        return NextResponse.json({ error: 'audio_not_found' }, { status: 404 });
      }

      let targetManifest: Partial<NarrationManifest> = {};
      try {
        targetManifest = JSON.parse(await manifestObj.text()) as Partial<NarrationManifest>;
      } catch {
        targetManifest = {};
      }

      let existingLatest: NarrationLatestPointer | null = null;
      const existingObj = await audio.get(latestKey);
      if (existingObj) {
        try {
          existingLatest = JSON.parse(await existingObj.text()) as NarrationLatestPointer;
        } catch {
          existingLatest = null;
        }
      }

      const now = new Date().toISOString();
      const history = appendPromotionHistory(existingLatest, {
        voiceConfigHash,
        provider: targetManifest.provider,
        modelId: targetManifest.modelId,
        voiceId: targetManifest.voiceId,
        voiceName: targetManifest.voiceId
          ? resolveVoiceDisplayName(targetManifest.voiceId, targetManifest.voiceName)
          : targetManifest.voiceName,
        promotedAt: now,
        by: 'admin',
      });

      const pointer: NarrationLatestPointer = {
        voiceConfigHash,
        updatedAt: now,
        history,
      };
      await audio.put(latestKey, JSON.stringify(pointer, null, 2), {
        httpMetadata: { contentType: 'application/json; charset=utf-8' },
      });

      return NextResponse.json({ ok: true, action: 'promote', env: narrationEnv, pointer });
    }

    if (action === 'delete_version') {
      const latestObj = await audio.get(latestKey);
      if (latestObj) {
        try {
          const latest = JSON.parse(await latestObj.text()) as NarrationLatestPointer;
          if (latest?.voiceConfigHash === voiceConfigHash) {
            return NextResponse.json(
              { error: 'cannot_delete_active_version' },
              { status: 409 }
            );
          }
        } catch {
          // Proceed if latest.json is corrupted
        }
      }

      await audio.delete([manifestKey, audioKey]);
      return NextResponse.json({ ok: true, action: 'delete_version', env: narrationEnv, voiceConfigHash });
    }

    return NextResponse.json({ error: 'unsupported_action' }, { status: 400 });
  } catch (error: any) {
    console.error('Admin narration POST Error:', error);
    return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}

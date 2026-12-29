import type { Locale } from './i18n';
import type {
  NarrationEnvironment,
  NarrationLatestPointer,
  NarrationPromotionRecord,
  NarrationProvider,
} from './narration';
import type { ExplanationMode } from './narrationText';

export type NarrationTier = 0 | 1 | 2 | 3;

export type NarrationUpgradeReason =
  | 'feedback'
  | 'tour'
  | 'stale'
  | 'missing'
  | 'low-tier'
  | 'popular'
  | 'liked';

export type NarrationCoverageStatus = 'missing' | 'stale' | 'low-tier' | 'ready';

/** Parses a `guide_feedback` row with `kind = 'good'` (supports batched `hearts:N` comments). */
export function parseGoodFeedbackWeight(comment?: string | null): number {
  const match = /^hearts:(\d+)/.exec((comment || '').trim());
  if (!match) return 1;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/** Known voice IDs mapped to human-friendly names for display in admin UI and history. */
export const KNOWN_VOICE_NAMES: Record<string, string> = {
  GR4dBIFsYe57TxyrHKXz: 'EIKO',
  ok4ERsdqy0XfV8XdOi3U: 'Takashi',
  JBFqnCBsd6RMkjVDRZzb: 'George',
  d4Vuj6wQOxvRyQ320L3k: 'Ren',
  oRjJxMXs2RKFFbRt3qwK: 'Hana',
};

export function resolveVoiceDisplayName(voiceId: string, explicitName?: string | null): string {
  const trimmedExplicit = (explicitName || '').trim();
  if (trimmedExplicit) return trimmedExplicit;
  const trimmedId = (voiceId || '').trim();
  if (!trimmedId) return '';
  return KNOWN_VOICE_NAMES[trimmedId] ?? trimmedId;
}

/**
 * Prepends a promotion record to an existing `latest.json` history list, preserving
 * legacy pointers that lacked a `history` array and capping total entries.
 */
export function appendPromotionHistory(
  existing: NarrationLatestPointer | null | undefined,
  entry: NarrationPromotionRecord,
  maxEntries = 20
): NarrationPromotionRecord[] {
  const prevHistory = Array.isArray(existing?.history) ? [...existing.history] : [];
  if (
    prevHistory.length === 0 &&
    existing?.voiceConfigHash &&
    existing.voiceConfigHash !== entry.voiceConfigHash
  ) {
    prevHistory.push({
      voiceConfigHash: existing.voiceConfigHash,
      promotedAt: existing.updatedAt || '',
      by: 'legacy',
    });
  }
  return [entry, ...prevHistory].slice(0, Math.max(1, maxEntries));
}

export interface NarrationVersionSummary {
  voiceConfigHash: string;
  provider: NarrationProvider;
  modelId: string;
  voiceId: string;
  voiceName: string;
  keyTier?: string;
  generatedBy?: string;
  voiceSettings?: Record<string, unknown>;
  outputFormat: string;
  tier: NarrationTier;
  durationMs: number;
  byteLength: number;
  segmentCount: number;
  createdAt: string;
  audioUrl: string;
  isActive: boolean;
}

export interface NarrationAdminItem {
  artworkId: string;
  title: string;
  artist: string;
  canonicalTitle: string;
  canonicalArtist: string;
  locale: Locale;
  mode: ExplanationMode;
  contentHash: string;
  status: NarrationCoverageStatus;
  activeTier: NarrationTier;
  /** Raw R2 ETag of the latest pointer; null only if absent, omitted if unknown. */
  latestPointerETag?: string | null;
  activeVersion: NarrationVersionSummary | null;
  versions: NarrationVersionSummary[];
  promotionHistory: NarrationPromotionRecord[];
  staleVersionCount: number;
  inTour: boolean;
  feedbackCount: number;
  playCount: number;
  likeCount: number;
  priorityScore: number;
  upgradeReasons: NarrationUpgradeReason[];
  needsGeminiUpgrade: boolean;
}

export interface NarrationAdminSummary {
  totalWorks: number;
  readyCount: number;
  missingCount: number;
  staleCount: number;
  lowTierCount: number;
  needsUpgradeCount: number;
  multiVersionCount: number;
  tierCounts: Record<NarrationTier, number>;
}

/**
 * Classifies a TTS provider/model into a quality tier:
 * - Tier 0: Client-side Web Speech API fallback (no R2 track)
 * - Tier 1: Free / lightweight baseline (edge-tts, cloudflare-ai, nim, etc.)
 * - Tier 2: Gemini Flash TTS / Azure Neural TTS
 * - Tier 3: Premium studio voices (ElevenLabs v4+, etc.)
 */
export function getTtsTier(provider?: string | null, modelId?: string | null): NarrationTier {
  const p = (provider || '').trim().toLowerCase();
  if (!p || p === 'web-speech') return 0;
  if (p === 'elevenlabs') {
    const m = (modelId || '').trim().toLowerCase();
    if (m.includes('multilingual_v1') || m.includes('monolingual')) return 2;
    return 3;
  }
  if (p === 'gemini' || p === 'azure') return 2;
  return 1;
}

export function scoreNarrationUpgradePriority(input: {
  activeTier: NarrationTier;
  isStale: boolean;
  inTour: boolean;
  feedbackCount: number;
  playCount?: number;
  likeCount?: number;
}): {
  priorityScore: number;
  upgradeReasons: NarrationUpgradeReason[];
  needsGeminiUpgrade: boolean;
  status: NarrationCoverageStatus;
} {
  let score = 0;
  const reasons: NarrationUpgradeReason[] = [];
  const playCount = Math.max(0, input.playCount ?? 0);
  const likeCount = Math.max(0, input.likeCount ?? 0);

  if (input.feedbackCount > 0) {
    score += 50 + Math.min(20, (input.feedbackCount - 1) * 5);
    reasons.push('feedback');
  }
  if (input.inTour) {
    score += 35;
    reasons.push('tour');
  }
  if (input.isStale) {
    score += 30;
    reasons.push('stale');
  }
  if (playCount > 0) {
    score += Math.min(30, Math.round(Math.log2(playCount + 1) * 8));
    reasons.push('popular');
  }
  if (likeCount > 0) {
    score += Math.min(25, Math.round(Math.log2(likeCount + 1) * 7));
    reasons.push('liked');
  }

  let status: NarrationCoverageStatus;
  if (input.activeTier === 0) {
    status = input.isStale ? 'stale' : 'missing';
    score += 25;
    if (!input.isStale) reasons.push('missing');
  } else if (input.activeTier === 1) {
    status = 'low-tier';
    score += 20;
    reasons.push('low-tier');
  } else {
    status = 'ready';
  }

  // Feedback affects priority, but a current Tier 2 guide is already the target
  // of the daily Gemini upgrade. Replacing it with the same tier would loop.
  const needsGeminiUpgrade = input.activeTier < 2;

  return {
    priorityScore: score,
    upgradeReasons: reasons,
    needsGeminiUpgrade,
    status,
  };
}

export type ParsedNarrationR2Key =
  | {
      kind: 'latest';
      env: NarrationEnvironment;
      artworkId: string;
      locale: string;
      mode: string;
      contentHash: string;
    }
  | {
      kind: 'manifest';
      env: NarrationEnvironment;
      artworkId: string;
      locale: string;
      mode: string;
      contentHash: string;
      voiceConfigHash: string;
    };

/**
 * Parses an R2 key under `narration/{env}/...` into structured metadata.
 * Ignores `audio.opus` and any unrecognized keys.
 */
export function parseNarrationR2Key(key: string): ParsedNarrationR2Key | null {
  const parts = key.split('/');
  if (parts[0] !== 'narration') return null;
  const env = parts[1];
  if (env !== 'staging' && env !== 'production') return null;

  if (parts.length === 7 && parts[6] === 'latest.json') {
    return {
      kind: 'latest',
      env,
      artworkId: parts[2],
      locale: parts[3],
      mode: parts[4],
      contentHash: parts[5],
    };
  }

  if (parts.length === 8 && parts[7] === 'manifest.json') {
    return {
      kind: 'manifest',
      env,
      artworkId: parts[2],
      locale: parts[3],
      mode: parts[4],
      contentHash: parts[5],
      voiceConfigHash: parts[6],
    };
  }

  return null;
}

export function summarizeNarrationItems(items: NarrationAdminItem[]): NarrationAdminSummary {
  const tierCounts: Record<NarrationTier, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  let readyCount = 0;
  let missingCount = 0;
  let staleCount = 0;
  let lowTierCount = 0;
  let needsUpgradeCount = 0;
  let multiVersionCount = 0;

  for (const item of items) {
    tierCounts[item.activeTier] = (tierCounts[item.activeTier] ?? 0) + 1;
    if (item.status === 'ready') readyCount += 1;
    else if (item.status === 'missing') missingCount += 1;
    else if (item.status === 'stale') staleCount += 1;
    else if (item.status === 'low-tier') lowTierCount += 1;
    if (item.needsGeminiUpgrade) needsUpgradeCount += 1;
    if (item.versions.length > 1) multiVersionCount += 1;
  }

  return {
    totalWorks: items.length,
    readyCount,
    missingCount,
    staleCount,
    lowTierCount,
    needsUpgradeCount,
    multiVersionCount,
    tierCounts,
  };
}

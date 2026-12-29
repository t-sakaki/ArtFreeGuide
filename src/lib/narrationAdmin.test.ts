import { describe, expect, it } from 'vitest';
import {
  appendPromotionHistory,
  getTtsTier,
  parseGoodFeedbackWeight,
  parseNarrationR2Key,
  resolveVoiceDisplayName,
  scoreNarrationUpgradePriority,
  summarizeNarrationItems,
  type NarrationAdminItem,
} from './narrationAdmin';

describe('parseGoodFeedbackWeight', () => {
  it('parses hearts:N bursts and defaults plain good rows to 1', () => {
    expect(parseGoodFeedbackWeight('hearts:5')).toBe(5);
    expect(parseGoodFeedbackWeight('')).toBe(1);
    expect(parseGoodFeedbackWeight(null)).toBe(1);
  });
});

describe('resolveVoiceDisplayName', () => {
  it('prefers explicit voiceName, falls back to known map, then raw voiceId', () => {
    expect(resolveVoiceDisplayName('GR4dBIFsYe57TxyrHKXz', 'Custom EIKO')).toBe('Custom EIKO');
    expect(resolveVoiceDisplayName('GR4dBIFsYe57TxyrHKXz')).toBe('EIKO');
    expect(resolveVoiceDisplayName('Kore')).toBe('Kore');
  });
});

describe('appendPromotionHistory', () => {
  it('preserves legacy pointer when history is absent and prepends new promotion', () => {
    const history = appendPromotionHistory(
      { voiceConfigHash: '1111111111111111', updatedAt: '2026-11-01T00:00:00.000Z' },
      {
        voiceConfigHash: '2222222222222222',
        provider: 'gemini',
        voiceId: 'Kore',
        voiceName: 'Kore',
        promotedAt: '2026-12-08T00:00:00.000Z',
        by: 'admin',
      }
    );
    expect(history).toHaveLength(2);
    expect(history[0].voiceConfigHash).toBe('2222222222222222');
    expect(history[0].by).toBe('admin');
    expect(history[1].voiceConfigHash).toBe('1111111111111111');
    expect(history[1].by).toBe('legacy');
  });
});

describe('getTtsTier', () => {
  it('classifies providers into quality tiers', () => {
    expect(getTtsTier(null)).toBe(0);
    expect(getTtsTier('web-speech')).toBe(0);
    expect(getTtsTier('edge-tts')).toBe(1);
    expect(getTtsTier('cloudflare-ai')).toBe(1);
    expect(getTtsTier('gemini', 'gemini-3.8-flash-lite-tts')).toBe(2);
    expect(getTtsTier('azure')).toBe(2);
    expect(getTtsTier('elevenlabs', 'eleven_v4')).toBe(3);
  });
});

describe('scoreNarrationUpgradePriority', () => {
  it('ranks feedback + tour + stale highest', () => {
    const high = scoreNarrationUpgradePriority({
      activeTier: 0,
      isStale: true,
      inTour: true,
      feedbackCount: 2,
    });
    const low = scoreNarrationUpgradePriority({
      activeTier: 2,
      isStale: false,
      inTour: false,
      feedbackCount: 0,
    });

    expect(high.priorityScore).toBeGreaterThan(low.priorityScore);
    expect(high.needsGeminiUpgrade).toBe(true);
    expect(high.status).toBe('stale');
    expect(high.upgradeReasons).toEqual(['feedback', 'tour', 'stale']);

    expect(low.needsGeminiUpgrade).toBe(false);
    expect(low.status).toBe('ready');
  });

  it('boosts Web Speech works that have plays and likes over unplayed works', () => {
    const played = scoreNarrationUpgradePriority({
      activeTier: 0,
      isStale: false,
      inTour: false,
      feedbackCount: 0,
      playCount: 10,
      likeCount: 4,
    });
    const unplayed = scoreNarrationUpgradePriority({
      activeTier: 0,
      isStale: false,
      inTour: false,
      feedbackCount: 0,
      playCount: 0,
      likeCount: 0,
    });
    expect(played.priorityScore).toBeGreaterThan(unplayed.priorityScore);
    expect(played.upgradeReasons).toEqual(['popular', 'liked', 'missing']);
    expect(played.needsGeminiUpgrade).toBe(true);
  });

  it('keeps current tier 2 and 3 tracks out of free-tier upgrades even with feedback', () => {
    for (const activeTier of [2, 3] as const) {
      const result = scoreNarrationUpgradePriority({
        activeTier, isStale: false, inTour: true, feedbackCount: 5,
      });
      expect(result.needsGeminiUpgrade).toBe(false);
      expect(result.upgradeReasons).toContain('feedback');
    }
  });

  it('marks tier 1 tracks as low-tier needing upgrade', () => {
    const res = scoreNarrationUpgradePriority({
      activeTier: 1,
      isStale: false,
      inTour: false,
      feedbackCount: 0,
    });
    expect(res.status).toBe('low-tier');
    expect(res.needsGeminiUpgrade).toBe(true);
    expect(res.upgradeReasons).toContain('low-tier');
  });
});

describe('parseNarrationR2Key', () => {
  it('parses latest.json and manifest.json keys and ignores audio.opus', () => {
    expect(
      parseNarrationR2Key('narration/production/sunflowers/ja/standard/abcdef0123456789/latest.json')
    ).toEqual({
      kind: 'latest',
      env: 'production',
      artworkId: 'sunflowers',
      locale: 'ja',
      mode: 'standard',
      contentHash: 'abcdef0123456789',
    });

    expect(
      parseNarrationR2Key(
        'narration/staging/sunflowers/ja/standard/abcdef0123456789/1122334455667788/manifest.json'
      )
    ).toEqual({
      kind: 'manifest',
      env: 'staging',
      artworkId: 'sunflowers',
      locale: 'ja',
      mode: 'standard',
      contentHash: 'abcdef0123456789',
      voiceConfigHash: '1122334455667788',
    });

    expect(
      parseNarrationR2Key(
        'narration/production/sunflowers/ja/standard/abcdef0123456789/1122334455667788/audio.opus'
      )
    ).toBeNull();
  });
});

describe('summarizeNarrationItems', () => {
  it('aggregates tier and status counts', () => {
    const base: NarrationAdminItem = {
      artworkId: 'sunflowers',
      title: 'ひまわり',
      artist: 'ゴッホ',
      canonicalTitle: 'ひまわり',
      canonicalArtist: 'フィンセント・ファン・ゴッホ',
      locale: 'ja',
      mode: 'standard',
      contentHash: 'abcdef0123456789',
      status: 'ready',
      activeTier: 3,
      activeVersion: null,
      versions: [],
      promotionHistory: [],
      staleVersionCount: 0,
      inTour: true,
      feedbackCount: 0,
      playCount: 5,
      likeCount: 2,
      priorityScore: 35,
      upgradeReasons: ['tour'],
      needsGeminiUpgrade: false,
    };

    const summary = summarizeNarrationItems([
      base,
      { ...base, artworkId: 'mona-lisa', status: 'missing', activeTier: 0, needsGeminiUpgrade: true },
      { ...base, artworkId: 'scream', status: 'low-tier', activeTier: 1, needsGeminiUpgrade: true },
    ]);

    expect(summary.totalWorks).toBe(3);
    expect(summary.readyCount).toBe(1);
    expect(summary.missingCount).toBe(1);
    expect(summary.lowTierCount).toBe(1);
    expect(summary.needsUpgradeCount).toBe(2);
    expect(summary.tierCounts).toEqual({ 0: 1, 1: 1, 2: 0, 3: 1 });
  });
});

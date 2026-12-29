import { describe, expect, it } from 'vitest';
import { slotKey, validateCandidateSlots, selectCurrentCandidateJobs, dailyCandidateItems, verifyCompletedCandidates, requiresPromotionReview } from './daily_tts_selection.mjs';

const latest = { artworkId: 'water-lilies', locale: 'ja', mode: 'standard', contentHash: 'abcdef0123456789' };
const old = { ...latest, contentHash: '1234567890abcdef' };
const similarTitle = { ...latest, artworkId: 'water-lilies-series' };
const otherLocale = { ...latest, locale: 'en' };

describe('daily candidate selection', () => {
  it('selects the exact latest content, preserves admin order and ignores title aliases', () => {
    const jobs = [{ ...similarTitle, title: '睡蓮' }, { ...latest, title: 'Water Lilies' }, { ...old, title: '睡蓮' }, otherLocale];
    expect(selectCurrentCandidateJobs(jobs, validateCandidateSlots([otherLocale, latest])).map(slotKey))
      .toEqual([slotKey(otherLocale), slotKey(latest)]);
  });

  it('requires and preserves a verified pointer ETag for live candidates', () => {
    expect(() => validateCandidateSlots([latest], { requirePointerETag: true })).toThrow(/pointer state/);
    const verified = validateCandidateSlots([{ ...latest, latestPointerETag: null }], { requirePointerETag: true });
    expect(selectCurrentCandidateJobs([latest], verified)[0].latestPointerETag).toBeNull();
    const existing = validateCandidateSlots([{ ...latest, latestPointerETag: 'etag-1' }], { requirePointerETag: true });
    expect(selectCurrentCandidateJobs([latest], existing)[0].latestPointerETag).toBe('etag-1');
  });

  it('fails before synthesis when a guide changes after selection', () => {
    expect(() => selectCurrentCandidateJobs([latest, old], [old])).toThrow(/changed or missing/);
    expect(() => selectCurrentCandidateJobs([latest], [similarTitle])).toThrow(/changed or missing/);
    expect(() => validateCandidateSlots([latest, old])).toThrow(/duplicate/);
  });

  it('never regenerates a Tier 2 work for historical feedback', () => {
    expect(dailyCandidateItems([{ activeTier: 2, feedbackCount: 9 }, { activeTier: 3 }, { activeTier: 0 }, { activeTier: 1 }]))
      .toEqual([{ activeTier: 0 }, { activeTier: 1 }]);
    expect(() => dailyCandidateItems([{ activeTier: '2' }])).toThrow(/Invalid/);
  });

  it('defers a current inactive Gemini version for promotion review rather than overwriting it', () => {
    expect(requiresPromotionReview({ versions: [{ provider: 'gemini', tier: 2, isActive: false }] })).toBe(true);
    expect(requiresPromotionReview({ versions: [{ provider: 'azure', tier: 2, isActive: false }] })).toBe(false);
  });

  it('counts only an uploaded generation that is active at the same current slot and voice hash', () => {
    const job = { ...latest, status: 'ok', voiceConfigHash: '1111111111111111' };
    const active = { ...latest, activeTier: 2, activeVersion: { provider: 'gemini', voiceConfigHash: job.voiceConfigHash } };
    expect(verifyCompletedCandidates([job], [active])).toEqual({ verified: [job], unverified: [] });
    expect(verifyCompletedCandidates([job], [{ ...active, ...old }])).toEqual({ verified: [], unverified: [job] });
    expect(verifyCompletedCandidates([job], [{ ...active, activeVersion: { ...active.activeVersion, voiceConfigHash: '2222222222222222' } }]))
      .toEqual({ verified: [], unverified: [job] });
    expect(verifyCompletedCandidates([job], [])).toEqual({ verified: [], unverified: [job] });
  });
});

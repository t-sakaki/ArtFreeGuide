/**
 * Stable identity shared by the scheduler and the synthesizer. A title alone
 * is not a cache key; the current content hash is essential.
 */
export function slotKey({ artworkId, locale, mode, contentHash }) {
  return JSON.stringify([artworkId, locale, mode, contentHash]);
}

function artworkSlotKey({ artworkId, locale, mode }) {
  return JSON.stringify([artworkId, locale, mode]);
}

export function validateCandidateSlots(slots, { requirePointerETag = false } = {}) {
  if (!Array.isArray(slots) || slots.length === 0 || slots.length > 20) {
    throw new Error('Candidate slots must contain 1–20 items.');
  }
  const seen = new Set();
  return slots.map(({ artworkId, locale, mode, contentHash, latestPointerETag }) => {
    const slot = { artworkId, locale, mode, contentHash };
    if (requirePointerETag || latestPointerETag !== undefined) {
      if (latestPointerETag !== null && (typeof latestPointerETag !== 'string' || !latestPointerETag.trim())) {
        throw new Error('Candidate has no verified latest pointer state.');
      }
      slot.latestPointerETag = latestPointerETag;
    }
    if (!/^[a-z0-9][a-z0-9-]{0,127}$/.test(artworkId || '') ||
        !/^[a-z]{2}$/.test(locale || '') ||
        !['short', 'standard', 'deep'].includes(mode) ||
        !/^[a-f0-9]{16}$/.test(contentHash || '') ||
        seen.has(artworkSlotKey(slot))) {
      throw new Error('Invalid or duplicate candidate slot.');
    }
    seen.add(artworkSlotKey(slot));
    return slot;
  });
}

/** Jobs must still be in newest-D1-row order (before manual priority sorting). */
export function selectCurrentCandidateJobs(jobs, slots) {
  const latest = new Map();
  for (const job of jobs) {
    const key = artworkSlotKey(job);
    if (!latest.has(key)) latest.set(key, job);
  }
  return slots.map(slot => {
    const job = latest.get(artworkSlotKey(slot));
    if (!job || slotKey(job) !== slotKey(slot)) {
      throw new Error(`Candidate changed or missing: ${slot.artworkId}/${slot.locale}/${slot.mode}. No audio generated; retry with fresh candidates.`);
    }
    return { ...job, latestPointerETag: slot.latestPointerETag };
  });
}

/** Daily free-tier automation is an upgrade to Tier 2, not a Tier 3 repair. */
export function dailyCandidateItems(items) {
  if (!Array.isArray(items) || items.some(item => !Number.isInteger(item?.activeTier) || item.activeTier < 0 || item.activeTier > 3)) {
    throw new Error('Invalid admin candidate response.');
  }
  return items.filter(item => item.activeTier < 2);
}

// A complete inactive Gemini track may represent a failed promotion or a
// deliberate rollback. Avoid overwriting that immutable artifact automatically.
export function requiresPromotionReview(item) {
  return Array.isArray(item.versions) && item.versions.some(version =>
    version.provider === 'gemini' && version.tier >= 2 && !version.isActive);
}

/**
 * Only count uploaded jobs that the same admin endpoint sees as current and
 * active. A guide edit between selection and synthesis is a failed verification.
 */
export function verifyCompletedCandidates(report, currentItems) {
  const current = new Map(currentItems.map(item => [slotKey(item), item]));
  const verified = [];
  const unverified = [];
  for (const job of report.filter(item => item.status === 'ok')) {
    const item = current.get(slotKey(job));
    if (item?.activeTier >= 2 &&
        item.activeVersion?.voiceConfigHash === job.voiceConfigHash &&
        item.activeVersion?.provider === 'gemini') {
      verified.push(job);
    } else {
      unverified.push(job);
    }
  }
  return { verified, unverified };
}

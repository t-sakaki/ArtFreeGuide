import type { Locale } from './i18n';

/** Device profile versus a profile claimed by Supabase Auth. */
export type VisitorScope = 'anonymous' | 'account';

/**
 * What a visitor is allowed to read. An anonymous profile never sees account
 * rows. An account profile also sees interests stored on that same profile
 * before it was claimed; a different device is a different profile id.
 */
export function scopesVisibleTo(scope: VisitorScope): VisitorScope[] {
  return scope === 'account' ? ['account', 'anonymous'] : ['anonymous'];
}

export const MAX_INTEREST_LENGTH = 40;
export const MAX_EXTRACTED_INTERESTS = 3;
export const MAX_STORED_INTERESTS = 12;
export const PREFACE_INTERESTS = 3;

/**
 * Query-time mix. With no interest vector the artwork/preference weights match
 * the recommendation route as it was before this feature (0.6 / 0.4).
 */
export const ARTWORK_ONLY_WEIGHT = 0.6;
export const PREFERENCE_ONLY_WEIGHT = 0.4;
export const INTEREST_WITH_BOTH_WEIGHT = 0.15;
export const PREFERENCE_WITH_INTEREST_WEIGHT = 0.25;
export const INTEREST_WITH_ARTWORK_WEIGHT = 0.15;
export const TASTE_INTEREST_WEIGHT = 0.25;

const PII = /@|https?:\/\/|www\.|(?:\+?\d[\d\s().-]*){7,}/i;

export interface RecommendationBlend {
  vector: number[] | null;
  basis: 'artwork' | 'blend' | 'taste' | 'none';
  memoryApplied: boolean;
}

function usable(vector: number[] | null | undefined, length: number): number[] | null {
  if (!vector || vector.length !== length) return null;
  return vector;
}

/**
 * Blends the catalogue vector, the existing taste vector, and an optional
 * interest vector. A missing or wrong-sized interest leaves the previous
 * blend unchanged.
 */
export function blendRecommendationQuery(
  artwork: number[] | null,
  preference: number[] | null,
  interest: number[] | null
): RecommendationBlend {
  if (artwork && artwork.length > 0) {
    const pref = usable(preference, artwork.length);
    const mem = usable(interest, artwork.length);
    if (!pref && !mem) {
      return { vector: artwork.slice(), basis: 'artwork', memoryApplied: false };
    }

    const prefW = pref && mem ? PREFERENCE_WITH_INTEREST_WEIGHT : pref ? PREFERENCE_ONLY_WEIGHT : 0;
    const memW = mem ? (pref ? INTEREST_WITH_BOTH_WEIGHT : INTEREST_WITH_ARTWORK_WEIGHT) : 0;
    const artW = 1 - prefW - memW;
    const vector = artwork.map(
      (value, index) =>
        value * artW + (pref ? pref[index] * prefW : 0) + (mem ? mem[index] * memW : 0)
    );
    return { vector, basis: 'blend', memoryApplied: memW > 0 };
  }

  if (preference && preference.length > 0) {
    const mem = usable(interest, preference.length);
    if (!mem) {
      return { vector: preference.slice(), basis: 'taste', memoryApplied: false };
    }
    const vector = preference.map(
      (value, index) => value * (1 - TASTE_INTEREST_WEIGHT) + mem[index] * TASTE_INTEREST_WEIGHT
    );
    return { vector, basis: 'taste', memoryApplied: true };
  }

  if (interest && interest.length > 0) {
    return { vector: interest.slice(), basis: 'taste', memoryApplied: true };
  }

  return { vector: null, basis: 'none', memoryApplied: false };
}

/**
 * Pulls a short JSON list out of an extractor reply. Drops the work's own
 * name, duplicates, anything that looks like contact data, and phrases that
 * are too long to be an interest.
 */
export function parseExtractedInterests(
  raw: string,
  subject: { title?: string; artist?: string }
): string[] {
  const match = raw.match(/\[[\s\S]*\]/);
  if (!match) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const banned = new Set(
    [subject.title, subject.artist]
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      .map(value => value.trim().toLowerCase())
  );

  const interests: string[] = [];
  for (const item of parsed) {
    if (typeof item !== 'string') continue;
    const text = item.trim().replace(/\s+/g, ' ');
    if (!text || text.length > MAX_INTEREST_LENGTH) continue;
    if (PII.test(text)) continue;
    if (banned.has(text.toLowerCase())) continue;
    if (interests.some(existing => existing.toLowerCase() === text.toLowerCase())) continue;
    interests.push(text);
    if (interests.length >= MAX_EXTRACTED_INTERESTS) break;
  }
  return interests;
}

const PREFACE: Record<string, (list: string) => string> = {
  ja: list => `これまでのご関心（${list}）を踏まえてご案内します。`,
  en: list => `Picking up your earlier interests (${list}).`,
  fr: list => `En repartant de vos intérêts (${list}).`,
  es: list => `Retomando sus intereses (${list}).`,
  zh: list => `结合您此前的兴趣（${list}）来介绍。`,
  it: list => `Ripartendo dai suoi interessi (${list}).`,
  de: list => `Anknüpfend an Ihre Interessen (${list}).`,
  pt: list => `Retomando os seus interesses (${list}).`,
  nl: list => `Verdergaand op uw interesses (${list}).`,
  pl: list => `Nawiązując do Pana/Pani zainteresowań (${list}).`,
  tr: list => `Daha önceki ilgi alanlarınızdan (${list}) devam ederek.`,
  sv: list => `Utifrån era tidigare intressen (${list}).`,
  hu: list => `A korábbi érdeklődéséhez (${list}) kapcsolódva.`
};

const JOIN: Record<string, string> = {
  ja: '、',
  zh: '、',
  en: ', '
};

/** A one-line note for a returning visitor. Not part of the shared guide cache. */
export function formatMemoryPreface(interests: string[], locale: Locale): string | null {
  const unique: string[] = [];
  for (const interest of interests) {
    const text = interest.trim();
    if (!text) continue;
    if (unique.some(existing => existing.toLowerCase() === text.toLowerCase())) continue;
    unique.push(text);
    if (unique.length >= PREFACE_INTERESTS) break;
  }
  if (unique.length === 0) return null;
  const joiner = JOIN[locale] ?? ', ';
  const render = PREFACE[locale] ?? PREFACE.en;
  return render(unique.join(joiner));
}

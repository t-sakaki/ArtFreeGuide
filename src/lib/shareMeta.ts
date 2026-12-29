import { LOCALES, type Locale } from './i18n';
import { AUDIENCE_COPY } from './audienceCopy';

interface ShareMeta {
  siteName: string;
  tagline: string;
  guide: (artwork: string) => string;
}

/** All supported languages use the same visitor-facing invitation as the UI. */
export const SHARE_META = Object.fromEntries(
  LOCALES.map(locale => [locale, {
    siteName: 'ArtFreeGuide',
    tagline: AUDIENCE_COPY[locale].tagline,
    guide: AUDIENCE_COPY[locale].shareCardTitle,
  }]),
) as Record<Locale, ShareMeta>;

/** The opening of the guide, trimmed to what a preview card actually shows. */
export function previewText(text: string, limit = 140): string {
  const flat = text
    .replace(/\\{1,2}[rnt]/g, ' ')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

import type { Locale } from './i18n';
import type { ExplanationMode } from './narrationText';
import { artworkPath } from './site';
import { artworkFromSlug } from './slug';

export interface GuideShareState {
  currentUrl: string;
  title: string;
  artist: string;
  locale: Locale;
  speed: number;
  mode: ExplanationMode;
  tourId?: string | null;
  spotId?: string | null;
}

/** Build a fresh URL rather than forwarding unrelated/private query parameters. */
export function buildGuideShareUrl(state: GuideShareState): string {
  const url = new URL(artworkPath(state.title, state.artist), state.currentUrl);
  // If the catalogued permalink does not already identify this artist, carry
  // the explicit artist so the recipient can recover the exact work.
  const permalinkWork = artworkFromSlug(url.pathname.slice(1));
  if (state.artist && permalinkWork && permalinkWork.artist !== state.artist) {
    url.searchParams.set('artist', state.artist);
  }
  url.searchParams.set('lang', state.locale);
  url.searchParams.set('speed', state.speed.toFixed(1));
  url.searchParams.set('mode', state.mode);
  if (state.tourId) url.searchParams.set('tour', state.tourId);
  if (state.spotId) url.searchParams.set('spot', state.spotId);
  return url.toString();
}

/** An explicit shared artwork or tour takes precedence over local listening history. */
export function hasGuideDeepLink(
  params: URLSearchParams,
  initialArtwork = '',
  initialTour = '',
): boolean {
  return Boolean(
    params.get('artwork')?.trim() || initialArtwork.trim() ||
    params.get('tour')?.trim() || initialTour.trim(),
  );
}

interface ShareBrowser {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
  clipboard?: { writeText: (text: string) => Promise<void> };
}

export type NativeShareResult = 'shared' | 'cancelled' | 'unavailable' | 'failed';

/** Call from the visitor's gesture; cancellation is not a failure or permission to copy. */
export async function shareGuide(browser: ShareBrowser, data: ShareData): Promise<NativeShareResult> {
  try {
    if (typeof browser.share !== 'function' || browser.canShare?.(data) === false) {
      return 'unavailable';
    }
    await browser.share(data);
    return 'shared';
  } catch (error) {
    return (error as { name?: string } | null)?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

/** Clipboard support/permission varies, especially in embedded browsers. */
export async function copyGuideLink(browser: ShareBrowser, url: string): Promise<boolean> {
  try {
    if (typeof browser.clipboard?.writeText !== 'function') return false;
    await browser.clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}

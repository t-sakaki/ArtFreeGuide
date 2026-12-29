import { describe, expect, it, vi } from 'vitest';
import { buildGuideShareUrl, copyGuideLink, hasGuideDeepLink, shareGuide } from './guideShare';
import type { GuideShareState } from './guideShare';

const base: GuideShareState = {
  currentUrl: 'https://guide.example/impressionism?admin=1&unrelated=private#fragment',
  title: '睡蓮',
  artist: 'クロード・モネ',
  locale: 'ja',
  speed: 1.7,
  mode: 'deep',
};

describe('the shared guide URL', () => {
  it('carries the same canonical artwork, playback settings, tour and detail without unrelated parameters', () => {
    const url = new URL(buildGuideShareUrl({ ...base, tourId: 'impressionism', spotId: 'water' }));
    expect(url.origin).toBe('https://guide.example');
    expect(url.pathname).toBe('/water-lilies');
    expect(url.searchParams.get('lang')).toBe('ja');
    expect(url.searchParams.get('speed')).toBe('1.7');
    expect(url.searchParams.get('mode')).toBe('deep');
    expect(url.searchParams.get('tour')).toBe('impressionism');
    expect(url.searchParams.get('spot')).toBe('water');
    expect(url.searchParams.has('admin')).toBe(false);
    expect(url.searchParams.has('unrelated')).toBe(false);
    expect(url.hash).toBe('');
  });

  it('retains unknown artwork and artist via the compatible query-string route', () => {
    const url = new URL(buildGuideShareUrl({
      ...base, title: 'テスト用の未登録作品', artist: 'テスト用の作者', locale: 'hu',
      mode: 'short', speed: 1,
    }));
    expect(url.pathname).toBe('/');
    expect(url.searchParams.get('artwork')).toBe('テスト用の未登録作品');
    expect(url.searchParams.get('artist')).toBe('テスト用の作者');
    expect(url.searchParams.get('locale')).toBeNull();
    expect(url.searchParams.get('lang')).toBe('hu');
    expect(url.searchParams.get('mode')).toBe('short');
    expect(url.searchParams.get('speed')).toBe('1.0');
    expect(url.searchParams.has('tour')).toBe(false);
    expect(url.searchParams.has('spot')).toBe(false);
  });

  it('preserves an explicit artist when it differs from the permalink catalogue entry', () => {
    const url = new URL(buildGuideShareUrl({ ...base, artist: '別の作者' }));
    expect(url.pathname).toBe('/water-lilies');
    expect(url.searchParams.get('artist')).toBe('別の作者');
  });

  it('does not let local history replace the initial artwork or tour', () => {
    expect(hasGuideDeepLink(new URLSearchParams('artwork=work'))).toBe(true);
    expect(hasGuideDeepLink(new URLSearchParams('mode=deep'), '睡蓮')).toBe(true);
    expect(hasGuideDeepLink(new URLSearchParams('lang=ja'), '', 'impressionism')).toBe(true);
    expect(hasGuideDeepLink(new URLSearchParams('tour=impressionism'))).toBe(true);
    expect(hasGuideDeepLink(new URLSearchParams('lang=ja&speed=1.0'))).toBe(false);
  });
});

describe('native sharing and independent copy', () => {
  const payload = { title: 'ArtFreeGuide', text: 'この作品の音声ガイドを聴いてみて！', url: 'https://guide.example/water-lilies' };

  it('starts sharing and does not copy on native success', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    expect(await shareGuide({ share, clipboard: { writeText } }, payload)).toBe('shared');
    expect(share).toHaveBeenCalledWith(payload);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('cancels without silently writing to the clipboard', async () => {
    const share = vi.fn().mockRejectedValue({ name: 'AbortError' });
    const writeText = vi.fn();
    expect(await shareGuide({ share, clipboard: { writeText } }, payload)).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('reports unavailable share instead of copying automatically', async () => {
    const writeText = vi.fn();
    expect(await shareGuide({ clipboard: { writeText } }, payload)).toBe('unavailable');
    expect(writeText).not.toHaveBeenCalled();
    const share = vi.fn();
    expect(await shareGuide({ share, canShare: () => false }, payload)).toBe('unavailable');
    expect(share).not.toHaveBeenCalled();
  });

  it('distinguishes rejected sharing from cancellation', async () => {
    expect(await shareGuide({ share: vi.fn().mockRejectedValue({ name: 'NotAllowedError' }) }, payload)).toBe('failed');
  });

  it('copies the identical URL only when explicitly requested, and reports failure', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await copyGuideLink({ clipboard: { writeText } }, payload.url)).toBe(true);
    expect(writeText).toHaveBeenCalledWith(payload.url);
    expect(await copyGuideLink({}, payload.url)).toBe(false);
    expect(await copyGuideLink({ clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } }, payload.url)).toBe(false);
  });
});

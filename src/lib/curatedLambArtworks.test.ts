import { describe, it, expect, vi, afterEach } from 'vitest';
import { CURATED_LAMB_ARTWORKS, curatedLambGuide, curatedLambImageUrl, curatedLambImageSource, findCuratedLambArtwork } from './curatedLambArtworks';
import { resolveArtworkImage } from './artworkImage';
import { artworkFromSlug, artworkSlug, tourFromSlug } from './slug';
import { localizeName } from './names';

afterEach(() => vi.unstubAllGlobals());

describe('Renaissance lamb tour', () => {
  it('provides a tour and distinct artwork permalinks, with five-language names', () => {
    const tour = tourFromSlug('renaissance-lamb');
    expect(tour?.items).toHaveLength(4);
    const slugs = CURATED_LAMB_ARTWORKS.map(work => {
      const slug = artworkSlug(work.title);
      expect(slug).toBeTruthy();
      expect(artworkFromSlug(slug!)).toMatchObject({ title: work.title, artist: work.artist });
      expect(tour?.items.some(item => item.title === work.title && item.artist === work.artist)).toBe(true);
      for (const locale of ['en', 'fr', 'es', 'zh'] as const) {
        expect(localizeName(work.title, locale)).not.toBe(work.title);
        expect(localizeName(work.artist, locale)).not.toBe(work.artist);
      }
      return slug;
    });
    expect(new Set(slugs).size).toBe(4);
  });

  it.each(CURATED_LAMB_ARTWORKS)('pins a licensed image and three usable Japanese guide lengths for $title', async work => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await resolveArtworkImage({ title: work.title, artist: work.artist, width: 800 })).toEqual({
      url: curatedLambImageUrl(work.title, work.artist, 800),
      source: 'curated',
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(curatedLambImageSource(work)).toContain('commons.wikimedia.org/wiki/File:');
    expect(work.licenseUrl).toContain('creativecommons.org');
    const guide = JSON.parse(curatedLambGuide(work.title, work.artist, 'ja')!);
    expect(guide.short.length).toBeGreaterThan(80);
    expect(guide.standard.length).toBeGreaterThanOrEqual(300);
    expect(guide.deep.length).toBeGreaterThanOrEqual(400);
    expect(guide.hotspots.length).toBeGreaterThan(2);
    expect(curatedLambGuide(work.title, work.artist, 'en')).toBeNull();
  });

  it('does not replace a different artist or another Memling version', () => {
    expect(findCuratedLambArtwork('聖アンナと聖母子', 'ラファエロ・サンティ')).toBeUndefined();
    expect(curatedLambImageUrl('洗礼者聖ヨハネ', 'ハンス・メムリンク')).toBeNull();
    expect(curatedLambImageUrl('洗礼者聖ヨハネ（ドンネ三連祭壇画）', 'ハンス・メムリンク')).toBeNull();
  });
});

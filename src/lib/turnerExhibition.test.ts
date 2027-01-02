import { describe, expect, it } from 'vitest';
import { TURNER_ARTIST, TURNER_EXHIBITION_ARTWORKS, CLAUDE_ARTIST, CLAUDE_COMPARISON_ARTWORKS, findTurnerArtwork, turnerGuide, turnerArtworkImage } from './turnerExhibition';
import { PLAYLISTS } from './playlists';
import { artworkSlug } from './slug';
import { findHotspotSet, matchHotspot } from './hotspots';
describe('Turner exhibition works', () => {
  it('matches exact works with unique IDs and slugs', () => {
    expect(new Set(TURNER_EXHIBITION_ARTWORKS.map(w => w.museumId)).size).toBe(4);
    for (const w of TURNER_EXHIBITION_ARTWORKS) {
      expect(findTurnerArtwork(w.title, TURNER_ARTIST)).toBe(w);
      expect(findTurnerArtwork(w.title, 'ゴッホ')).toBeUndefined();
      expect(artworkSlug(w.title)).toBeTruthy();
      expect(turnerArtworkImage(w.title, TURNER_ARTIST)).toContain(encodeURIComponent(w.imageFile));
      const guide = JSON.parse(turnerGuide(w.title, TURNER_ARTIST, 'ja')!);
      expect(guide.standard.length).toBeGreaterThanOrEqual(300);
      expect(guide.deep.length).toBeGreaterThanOrEqual(400);
      expect(turnerGuide(w.title, TURNER_ARTIST, 'en')).toBeNull();
    }
  });
  it('distinguishes Claude comparison from Tokyo exhibition works', () => {
    for (const w of CLAUDE_COMPARISON_ARTWORKS) {
      expect(w.catalogueNumber).toBeNull();
      expect(findTurnerArtwork(w.title, CLAUDE_ARTIST)).toBe(w);
      expect(findTurnerArtwork(w.title, TURNER_ARTIST)).toBeUndefined();
      expect(artworkSlug(w.title)).toBeTruthy();
      expect(JSON.parse(turnerGuide(w.title, CLAUDE_ARTIST, 'ja')!).deep).toContain('遺言');
    }
  });
  it('pins exact images and provides three valid zoom coordinates per work', () => {
    for (const [artist, works] of [[TURNER_ARTIST, TURNER_EXHIBITION_ARTWORKS], [CLAUDE_ARTIST, CLAUDE_COMPARISON_ARTWORKS]] as const) {
      for (const work of works) {
        const set = findHotspotSet(work.title, artist)!;
        expect(set.file).toBe(work.imageFile);
        expect(set.hotspots).toHaveLength(3);
        for (const spot of set.hotspots) {
          expect(spot.x).toBeGreaterThan(0); expect(spot.x).toBeLessThan(1);
          expect(spot.y).toBeGreaterThan(0); expect(spot.y).toBeLessThan(1);
          expect(spot.zoom).toBeGreaterThan(1);
          expect(matchHotspot(set, spot.keywords[0])?.id).toBeTruthy();
        }
      }
    }
  });
  it('retains existing tour and aligns all cues', () => {
    const tour = PLAYLISTS.find(p => p.id === 'turner-sublime')!;
    expect(tour.items).toHaveLength(9);
    for (const x of Object.values(tour.i18n ?? {})) expect(x.cues).toHaveLength(9);
    expect(tour.items.slice(5).map(w => w.title)).toEqual(TURNER_EXHIBITION_ARTWORKS.map(w => w.title));
  });
});

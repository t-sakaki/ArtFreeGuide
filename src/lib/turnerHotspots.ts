import type { HotspotSet } from './hotspots';
import { TURNER_ARTIST, TURNER_EXHIBITION_ARTWORKS, CLAUDE_ARTIST, CLAUDE_COMPARISON_ARTWORKS } from './turnerExhibition';

// Centres checked against the exact Commons images (unframed composition).
const centres = [
  [[0.39, 0.52, 2.4], [0.38, 0.78, 2.2], [0.12, 0.62, 1.8]],
  [[0.67, 0.24, 1.8], [0.49, 0.12, 1.7], [0.56, 0.42, 1.9]],
  [[0.44, 0.53, 2.3], [0.62, 0.79, 1.8], [0.71, 0.58, 1.8]],
  [[0.68, 0.52, 2.0], [0.75, 0.83, 1.9], [0.26, 0.54, 1.7]],
  [[0.42, 0.51, 2.0], [0.82, 0.71, 2.5], [0.88, 0.30, 2.0]],
  [[0.67, 0.77, 2.5], [0.66, 0.66, 1.8], [0.85, 0.22, 1.8]],
];
const works = [
  ...TURNER_EXHIBITION_ARTWORKS.map(work => ({...work, artist: TURNER_ARTIST})),
  ...CLAUDE_COMPARISON_ARTWORKS.map(work => ({...work, artist: CLAUDE_ARTIST})),
];
export const TURNER_EXHIBITION_HOTSPOTS: HotspotSet[] = works.map((work, index) => ({
  title: work.title, artist: work.artist, aliases: [],
  file: work.imageFile,
  hotspots: work.guide.hotspots.map((point, position) => {
    const [x, y, zoom] = centres[index][position];
    return { id: work.museumId + '-' + position, ...point, x, y, zoom, i18n: {} };
  }),
}));

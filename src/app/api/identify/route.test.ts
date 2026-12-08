import { beforeEach, describe, expect, it, vi } from 'vitest';

const { identifyArtwork } = vi.hoisted(() => ({
  identifyArtwork: vi.fn(),
}));

vi.mock('@/lib/i18n', () => ({
  DEFAULT_LOCALE: 'ja',
  isLocale: (value: string) => ['ja', 'en', 'fr', 'zh', 'es'].includes(value),
}));

vi.mock('@/lib/vision', () => ({
  identifyArtwork,
  isIdentifyMode: (value: unknown) => value === 'auto' || value === 'caption' || value === 'artwork',
  validateImageDataUrl: (value: unknown) =>
    typeof value === 'string' && value.startsWith('data:image/') ? value : null,
}));

import { POST } from './route';

const SAMPLE_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST /api/identify', () => {
  it('returns 400 on invalid image', async () => {
    const res = await POST(
      new Request('http://localhost/api/identify', {
        method: 'POST',
        body: JSON.stringify({ image: 'not-a-data-url', locale: 'ja' }),
      })
    );
    expect(res.status).toBe(400);
    expect(identifyArtwork).not.toHaveBeenCalled();
  });

  it('passes valid mode through to identifyArtwork and defaults invalid mode to auto', async () => {
    identifyArtwork.mockResolvedValue({
      title: 'ひまわり',
      artist: 'フィンセント・ファン・ゴッホ',
      confidence: 0.9,
      source: 'caption',
    });

    const resCaption = await POST(
      new Request('http://localhost/api/identify', {
        method: 'POST',
        body: JSON.stringify({ image: SAMPLE_DATA_URL, locale: 'ja', mode: 'caption' }),
      })
    );
    expect(resCaption.status).toBe(200);
    expect(identifyArtwork).toHaveBeenLastCalledWith(SAMPLE_DATA_URL, 'ja', 'caption');

    const resFallback = await POST(
      new Request('http://localhost/api/identify', {
        method: 'POST',
        body: JSON.stringify({ image: SAMPLE_DATA_URL, locale: 'en', mode: 'invalid' }),
      })
    );
    expect(resFallback.status).toBe(200);
    expect(identifyArtwork).toHaveBeenLastCalledWith(SAMPLE_DATA_URL, 'en', 'auto');
  });
});

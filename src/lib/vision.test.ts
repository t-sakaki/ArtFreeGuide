import { beforeEach, describe, expect, it, vi } from 'vitest';

const { askVisionJson } = vi.hoisted(() => ({
  askVisionJson: vi.fn(),
}));

vi.mock('./visionModel', async () => {
  const actual = await vi.importActual<typeof import('./visionModel')>('./visionModel');
  return {
    ...actual,
    askVisionJson,
  };
});

import { identifyArtwork, isIdentifyMode, validateImageDataUrl } from './vision';
import { extractJson } from './visionModel';

const SAMPLE_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

beforeEach(() => {
  vi.resetAllMocks();
});

describe('validateImageDataUrl', () => {
  it('accepts jpeg, png, webp and optional parameters', () => {
    expect(validateImageDataUrl(SAMPLE_DATA_URL)).toBe(SAMPLE_DATA_URL);
    expect(validateImageDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    );
    expect(validateImageDataUrl('data:image/webp;charset=utf-8;base64,UklGRg==')).toBe(
      'data:image/webp;charset=utf-8;base64,UklGRg=='
    );
  });

  it('rejects unsupported mime types and malformed inputs', () => {
    expect(validateImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(validateImageDataUrl('https://example.com/a.jpg')).toBeNull();
    expect(validateImageDataUrl(null)).toBeNull();
  });
});

describe('isIdentifyMode', () => {
  it('validates supported modes', () => {
    expect(isIdentifyMode('auto')).toBe(true);
    expect(isIdentifyMode('caption')).toBe(true);
    expect(isIdentifyMode('artwork')).toBe(true);
    expect(isIdentifyMode('other')).toBe(false);
    expect(isIdentifyMode(undefined)).toBe(false);
  });
});

describe('extractJson', () => {
  it('parses fenced JSON and tolerates trailing commas', () => {
    expect(extractJson('Here it is:\n```json\n{"title": "Mona Lisa", "confidence": 0.9,}\n```')).toEqual({
      title: 'Mona Lisa',
      confidence: 0.9,
    });
  });

  it('returns null when no valid JSON object exists', () => {
    expect(extractJson('no json here')).toBeNull();
  });
});

describe('identifyArtwork', () => {
  it('returns wall label reading in auto mode and skips artwork pass', async () => {
    askVisionJson.mockResolvedValueOnce({
      label_visible: true,
      title: 'Sunflowers',
      artist: 'Vincent van Gogh',
      confidence: 0.92,
    });

    const result = await identifyArtwork(SAMPLE_DATA_URL, 'ja', 'auto');
    expect(askVisionJson).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      title: 'ひまわり',
      artist: 'フィンセント・ファン・ゴッホ',
      confidence: 0.92,
      source: 'caption',
    });
  });

  it('falls back to artwork pass when label_visible is string "false" or missing', async () => {
    askVisionJson
      .mockResolvedValueOnce({
        label_visible: 'false',
        title: 'Hallucinated Label',
        artist: 'Someone',
        confidence: 0.8,
      })
      .mockResolvedValueOnce({
        title: 'The Starry Night',
        artist: 'Vincent van Gogh',
        confidence: 0.88,
      });

    const result = await identifyArtwork(SAMPLE_DATA_URL, 'ja', 'auto');
    expect(askVisionJson).toHaveBeenCalledTimes(2);
    expect(result.source).toBe('artwork');
    expect(result.title).toBe('星月夜');
    expect(result.artist).toBe('フィンセント・ファン・ゴッホ');
    expect(result.confidence).toBe(0.88);
  });

  it('does not fall back to artwork in caption-only mode', async () => {
    askVisionJson.mockResolvedValueOnce({
      label_visible: false,
      title: null,
      artist: null,
      confidence: 0,
    });

    const result = await identifyArtwork(SAMPLE_DATA_URL, 'ja', 'caption');
    expect(askVisionJson).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      title: null,
      artist: null,
      confidence: 0,
      source: 'caption',
    });
  });

  it('runs only the artwork pass in artwork-only mode', async () => {
    askVisionJson.mockResolvedValueOnce({
      title: 'ひまわり',
      artist: 'フィンセント・ファン・ゴッホ',
      confidence: 0.85,
    });

    const result = await identifyArtwork(SAMPLE_DATA_URL, 'en', 'artwork');
    expect(askVisionJson).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      title: 'Sunflowers',
      artist: 'Vincent van Gogh',
      confidence: 0.85,
      source: 'artwork',
    });
  });
});

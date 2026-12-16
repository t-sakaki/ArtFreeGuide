import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildNarrationSynthesisInput, buildSegmentTimingsFromDurations } from '../../src/lib/narrationText';
import { buildGeminiParagraphs, geminiAdapter } from './gemini.mjs';

vi.mock('./utils.mjs', () => ({
  loadEnvVar: name => name === 'GEMINI_API_KEY_FREE' ? 'test-free-key' : '',
  transcodeToOggOpus: audio => audio,
  concatOggOpusBuffers: buffers => Buffer.concat(buffers),
}));

const guides = Array.from({ length: 18 }, () => `${'あ'.repeat(51)}。`);
const guideText = guides.join('');
const input = buildNarrationSynthesisInput(guideText, 'ja');

afterEach(() => vi.unstubAllGlobals());

describe('Gemini paragraph synthesis', () => {
  it('uses three requests for 936 spoken characters with 18 highlight segments', () => {
    expect(input.segments).toHaveLength(18);
    const paragraphs = buildGeminiParagraphs(input.segments);
    expect(paragraphs.map(paragraph => paragraph.length)).toEqual([312, 312, 312]);
  });

  it('preserves a segment that spans several paragraphs without splitting Unicode code points', () => {
    const spoken = '𠮷'.repeat(801);
    const paragraphs = buildGeminiParagraphs([{ spoken }, { spoken: '' }]);
    expect(paragraphs.map(paragraph => paragraph.length)).toEqual([267, 267, 267]);
    expect(paragraphs.map(paragraph => paragraph.text).join('')).toBe(spoken);
  });

  it('saves paragraphs before the budget runs out and reuses them on the next run', async () => {
    const fetch = vi.fn(async () => Response.json({
      candidates: [{ content: { parts: [{ inlineData: { data: 'YQ==' } }] } }],
    }));
    vi.stubGlobal('fetch', fetch);
    const saved = new Map();
    const job = { guideText, locale: 'ja', voiceId: 'Kore', modelId: 'test', charCount: 936 };
    const run = (budget) => geminiAdapter.synthesize(job, {
      helpers: {
        buildNarrationSynthesisInput, buildSegmentTimingsFromDurations,
        verifyOpusBuffer: audio => ({ valid: true, durationMs: 600 * audio.length }),
      },
      checkpoint: {
        load: (tier, index, text) => saved.get(`${tier}:${index}:${text}`),
        save: (tier, index, text, audio) => saved.set(`${tier}:${index}:${text}`, audio),
      },
      geminiKeyContext: {
        waitForRateLimit: async () => {
          if (budget-- <= 0) throw new Error('GEMINI_FREE_BUDGET_EXHAUSTED');
        },
      },
    });

    expect(await run(2)).toMatchObject({ status: 'error', freeBudgetExhausted: true });
    expect(saved.size).toBe(2);
    expect(fetch).toHaveBeenCalledTimes(2);

    const resumed = await run(1);
    expect(resumed.status).toBe('ok');
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(saved.size).toBe(3);
    expect(resumed.segments).toHaveLength(18);
    expect(resumed.segments[5]).toEqual({ index: 5, startMs: 500, endMs: 600 });
    expect(resumed.segments.at(-1).endMs).toBe(1800);
  });
});

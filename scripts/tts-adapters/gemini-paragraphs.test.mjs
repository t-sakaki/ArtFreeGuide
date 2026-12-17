import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildNarrationSynthesisInput, buildSegmentTimingsFromDurations } from '../../src/lib/narrationText';
import { buildGeminiParagraphs, geminiAdapter } from './gemini.mjs';
import { computeVoiceConfigHash } from '../../src/lib/narration';
import { resolveJobTtsConfig } from './registry.mjs';
import { transcodeToOggOpus } from './utils.mjs';

vi.mock('./utils.mjs', () => ({
  loadEnvVar: name => name === 'GEMINI_API_KEY_FREE' ? 'test-free-key' : '',
  transcodeToOggOpus: vi.fn(audio => audio),
  concatOggOpusBuffers: buffers => Buffer.concat(buffers),
}));

const guides = Array.from({ length: 18 }, () => `${'あ'.repeat(51)}。`);
const guideText = guides.join('');
const input = buildNarrationSynthesisInput(guideText, 'ja');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('Gemini 3.8 TTS configuration and generateContent', () => {
  it('uses one TTS default, respects locale > CLI > environment, and separates checkpoints', () => {
    vi.stubEnv('GEMINI_MODEL', 'unrelated-text-model');
    vi.stubEnv('GEMINI_TTS_MODEL', '   ');
    const opts = { provider: 'gemini' };
    const initial = resolveJobTtsConfig(opts, 'ja');
    expect(initial.modelId).toBe('gemini-3.8-flash-lite-tts');
    vi.stubEnv('GEMINI_TTS_MODEL', '  gemini-3.8-flash-tts  ');
    const alternative = resolveJobTtsConfig(opts, 'ja');
    expect(alternative.modelId).toBe('gemini-3.8-flash-tts');
    expect(computeVoiceConfigHash(alternative)).not.toBe(computeVoiceConfigHash(initial));
    expect(resolveJobTtsConfig({ provider: 'azure' }, 'ja').modelId).toBe('neural');
    const cli = { ...opts, modelId: 'explicit', modelOverrides: { en: 'per-locale' } };
    expect(resolveJobTtsConfig(cli, 'ja').modelId).toBe('explicit');
    expect(resolveJobTtsConfig(cli, 'en').modelId).toBe('per-locale');
  });

  it.each([
    ['audio/wav', { inputExt: 'wav' }],
    ['audio/WAV;codec=pcm;rate=24000', { inputExt: 'wav' }],
    [undefined, { inputExt: 'wav' }],
    ['audio/L16;codec=pcm;rate=24000', {
      inputExt: 'pcm', inputArgs: ['-f', 's16le', '-ar', '24000', '-ac', '1'],
    }],
  ])('sends the pronunciation-normalized paragraph verbatim and decodes %s without wrapping audio', async (mimeType, options) => {
    vi.stubEnv('GEMINI_TTS_MODEL', '');
    const config = resolveJobTtsConfig({ provider: 'gemini' }, 'ja');
    const audio = Buffer.from(mimeType?.includes('L16') ? 'pcm' : 'RIFF....WAVE');
    const fetch = vi.fn(async () => Response.json({
      candidates: [{ content: { parts: [{ inlineData: { data: audio.toString('base64'), mimeType } }] } }],
    }));
    vi.stubGlobal('fetch', fetch);
    const result = await geminiAdapter.synthesize({ ...config, guideText: '睡蓮。', locale: 'ja', charCount: 3 }, {
      helpers: {
        buildNarrationSynthesisInput, buildSegmentTimingsFromDurations,
        verifyOpusBuffer: () => ({ valid: true, durationMs: 600 }),
      },
    });
    expect(result.status).toBe('ok');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent');
    expect(request.headers['x-goog-api-key']).toBe('test-free-key');
    expect(JSON.parse(request.body)).toEqual({
      contents: [{ parts: [{ text: 'スイレン。' }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
      },
    });
    expect(transcodeToOggOpus).toHaveBeenCalledWith(audio, options);
  });
});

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

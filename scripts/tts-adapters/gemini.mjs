import {
  concatOggOpusBuffers,
  loadEnvVar,
  transcodeToOggOpus,
} from './utils.mjs';

// Balance the tail while favoring highlight boundaries near the target.
export function buildGeminiParagraphs(segments) {
  const chars = segments.flatMap((seg, index) =>
    Array.from(seg.spoken, char => ({ char, index })),
  );
  const paragraphs = [];
  for (let start = 0; start < chars.length;) {
    const remaining = chars.length - start;
    const paragraphCount = Math.ceil(remaining / 400);
    const target = Math.ceil(remaining / paragraphCount);
    let end = start + target;
    if (remaining > 400) {
      const earliest = chars.length - (paragraphCount - 1) * 400;
      let wordBoundary;
      let segmentBoundary;
      for (let offset = 0; offset <= 25; offset++) {
        const candidates = [end - offset, end + offset].filter(i =>
          i >= earliest && i <= start + 400,
        );
        segmentBoundary = candidates.find(i => chars[i - 1].index !== chars[i].index);
        wordBoundary ??= candidates.find(i => /\s/.test(chars[i - 1].char));
        if (segmentBoundary !== undefined) break;
      }
      end = segmentBoundary ?? wordBoundary ?? end;
    }
    const parts = [];
    for (const { char, index } of chars.slice(start, end)) {
      if (parts.at(-1)?.index !== index) parts.push({ index, text: '', length: 0 });
      parts.at(-1).text += char;
      parts.at(-1).length++;
    }
    paragraphs.push({ text: parts.map(part => part.text).join('\n'), parts, length: end - start });
    start = end;
  }
  return paragraphs;
}

function parsePcmRate(mimeType) {
  const m = /rate=(\d+)/i.exec(String(mimeType || ''));
  return m ? Number.parseInt(m[1], 10) : 24000;
}

function isGeminiQuotaOrRateError(httpStatus, errorText) {
  if (httpStatus === 429) return true;
  const body = String(errorText || '').toLowerCase();
  return (
    body.includes('resource_exhausted') ||
    body.includes('quota') ||
    body.includes('rate limit') ||
    body.includes('too many requests')
  );
}

function resolveGeminiKeyConfig(repoRoot) {
  const primary = loadEnvVar('GEMINI_API_KEY', repoRoot) || loadEnvVar('GOOGLE_AI_API_KEY', repoRoot);
  const free = loadEnvVar('GEMINI_API_KEY_FREE', repoRoot);
  return {
    primary,
    free,
    hasFree: Boolean(free && free !== primary),
  };
}

async function synthesizeGeminiSegment({ text, voiceId, modelId, apiKey, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceId },
            },
          },
        },
      }),
      signal: signal || AbortSignal.timeout(90_000),
    });
  } catch (err) {
    return {
      ok: false,
      httpStatus: 0,
      fatal: false,
      quotaExhausted: false,
      error: String(err?.message || err).replaceAll(apiKey, '[redacted]'),
    };
  }

  if (!res.ok) {
    const errBody = await res.text();
    const quotaExhausted = isGeminiQuotaOrRateError(res.status, errBody);
    const fatal = res.status === 401 || res.status === 403;
    return {
      ok: false,
      httpStatus: res.status,
      fatal,
      quotaExhausted,
      error: errBody.replaceAll(apiKey, '[redacted]').slice(0, 400),
    };
  }

  const data = await res.json();
  const inline = data?.candidates?.[0]?.content?.parts?.find(p => p.inlineData)?.inlineData;
  if (!inline?.data) {
    return {
      ok: false,
      httpStatus: 200,
      fatal: false,
      quotaExhausted: false,
      error: 'Gemini TTS response did not include inlineData audio.',
    };
  }

  const rawBuf = Buffer.from(inline.data, 'base64');
  // Gemini 3.8 unary generateContent returns a complete WAV, not raw PCM.
  // Let ffmpeg read its RIFF header; only force s16le for explicit PCM.
  const mimeType = String(inline.mimeType || 'audio/wav');
  const mediaType = mimeType.split(';', 1)[0].trim().toLowerCase();
  let opusBuf;
  if (['audio/l16', 'audio/pcm', 'audio/x-pcm'].includes(mediaType)) {
    const rate = parsePcmRate(mimeType);
    opusBuf = transcodeToOggOpus(rawBuf, {
      inputArgs: ['-f', 's16le', '-ar', String(rate), '-ac', '1'],
      inputExt: 'pcm',
    });
  } else {
    opusBuf = transcodeToOggOpus(rawBuf, { inputExt: mediaType === 'audio/wav' ? 'wav' : 'bin' });
  }

  return { ok: true, opusBuf };
}

export const geminiAdapter = {
  id: 'gemini',
  get defaultModelId() {
    return process.env.GEMINI_TTS_MODEL?.trim() || 'gemini-3.8-flash-lite-tts';
  },
  defaultOutputFormat: 'opus_48000_64',
  defaultVoiceSettings: {},
  defaultVoiceByLocale: {
    ja: 'Kore',
    en: 'Puck',
    fr: 'Aoede',
    es: 'Charon',
    zh: 'Kore',
  },

  async checkPreflight({ repoRoot, keyTier = 'free' }) {
    const { primary, free, hasFree } = resolveGeminiKeyConfig(repoRoot);
    if (keyTier === 'free' ? !free : !primary) {
      return {
        ok: false,
        missingKey: true,
        message: keyTier === 'free'
          ? 'Free mode requires GEMINI_API_KEY_FREE from a verified unbilled project; primary key will not be used.'
          : 'Primary mode requires GEMINI_API_KEY (or GOOGLE_AI_API_KEY).',
      };
    }
    return {
      ok: true,
      tier: 'configured',
      hasPrimary: Boolean(primary),
      hasFreeBackup: hasFree,
    };
  },

  async synthesize(job, { helpers, repoRoot, geminiKeyContext, checkpoint, minRequestIntervalMs = 0 }) {
    const keyConfig = resolveGeminiKeyConfig(repoRoot);
    const activeTier = geminiKeyContext?.activeTier || 'free';
    const activeKey = activeTier === 'free' ? keyConfig.free : keyConfig.primary;
    if (!activeKey) {
      return {
        status: 'error', fatal: true, keyTier: activeTier,
        error: activeTier === 'free'
          ? 'Free mode requires GEMINI_API_KEY_FREE; primary key will not be used.'
          : 'Primary mode requires GEMINI_API_KEY (or GOOGLE_AI_API_KEY).',
      };
    }

    const {
      buildNarrationSynthesisInput,
      buildSegmentTimingsFromDurations,
      verifyOpusBuffer,
    } = helpers;

    const synthInput = buildNarrationSynthesisInput(job.guideText, job.locale);
    if (!synthInput.synthesisText) {
      return { status: 'skipped-empty', charCost: 0 };
    }

    const paragraphs = buildGeminiParagraphs(synthInput.segments);

    const runWithKey = async (tierName, activeKey) => {
      const segBufs = [];
      const segDurations = synthInput.segments.map(() => 0);
      for (const [index, paragraph] of paragraphs.entries()) {
        let audio = await checkpoint?.load(tierName, index, paragraph.text);
        let check = audio && verifyOpusBuffer(audio);
        if (!check?.valid) {
          if (geminiKeyContext && typeof geminiKeyContext.waitForRateLimit === 'function') {
            try {
              await geminiKeyContext.waitForRateLimit(tierName, minRequestIntervalMs);
            } catch (err) {
              if (err?.message === 'GEMINI_FREE_BUDGET_EXHAUSTED') {
                return {
                  status: 'error',
                  fatal: false,
                  quotaExhausted: false,
                  freeBudgetExhausted: true,
                  error: 'Free key request budget exhausted for this run.',
                  charCost: job.charCount,
                  keyTier: tierName,
                };
              }
              throw err;
            }
          }

          const res = await synthesizeGeminiSegment({
            text: paragraph.text,
            voiceId: job.voiceId,
            modelId: job.modelId,
            apiKey: activeKey,
          });

          if (!res.ok) {
            return {
              status: 'error',
              httpStatus: res.httpStatus,
              fatal: res.fatal,
              quotaExhausted: res.quotaExhausted,
              error: res.error,
              charCost: job.charCount,
              keyTier: tierName,
            };
          }

          audio = res.opusBuf;
          check = verifyOpusBuffer(audio);
          if (!check.valid) {
            return {
              status: 'error',
              fatal: false,
              quotaExhausted: false,
              error: `Gemini paragraph Opus verification failed: ${check.error}`,
              charCost: job.charCount,
              keyTier: tierName,
            };
          }
          await checkpoint?.save(tierName, index, paragraph.text, audio);
        }
        segBufs.push(audio);
        for (const part of paragraph.parts) {
          segDurations[part.index] += check.durationMs * part.length / paragraph.length;
        }
      }

      const mergedBuf = concatOggOpusBuffers(segBufs);
      const opusCheck = verifyOpusBuffer(mergedBuf);
      if (!opusCheck.valid) {
        return {
          status: 'error',
          fatal: false,
          quotaExhausted: false,
          error: `Gemini merged Opus verification failed: ${opusCheck.error}`,
          charCost: job.charCount,
          keyTier: tierName,
        };
      }

      const measuredDuration = segDurations.reduce((sum, ms) => sum + ms, 0);
      let elapsed = 0;
      let previousEnd = 0;
      const roundedDurations = segDurations.map(ms => {
        elapsed += ms;
        const end = Math.round(elapsed / measuredDuration * opusCheck.durationMs);
        const duration = end - previousEnd;
        previousEnd = end;
        return duration;
      });
      const segments = buildSegmentTimingsFromDurations(
        synthInput.segments,
        roundedDurations,
        0,
        opusCheck.durationMs,
      );

      return {
        status: 'ok',
        audioBuf: mergedBuf,
        opusCheck,
        segments,
        alignment: null,
        charCost: job.charCount,
        inputChars: job.charCount,
        keyTier: tierName,
      };
    };

    let result = await runWithKey(activeTier, activeKey);

    // Fallback trigger (bulk mode): quota/rate error on the primary key switches to the free key.
    // In free-first daily mode the free key is NOT silently upgraded to the paid primary key;
    // quota errors surface to the runner, which stops safely and reports unprocessed items.
    if (
      result.status !== 'ok' &&
      result.quotaExhausted &&
      activeTier === 'primary' &&
      keyConfig.hasFree
    ) {
      console.warn(
        `[gemini-tts] Rate limit / quota error on primary key (${result.error || result.httpStatus}). Switching to fallback free key.`,
      );
      if (geminiKeyContext) {
        geminiKeyContext.activeTier = 'free';
      }
      result = await runWithKey('free', keyConfig.free);
    }

    return result;
  },
};

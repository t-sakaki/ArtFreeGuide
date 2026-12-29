import { describe, expect, it } from 'vitest';
import { AUDIENCE_COPY } from './audienceCopy';
import { LOCALES, UI } from './i18n';
import { SHARE_META } from './shareMeta';
import manifest from '../../public/manifest.json';

describe('visitor-facing copy and transparent guide information', () => {
  it('uses one consistent invitation for the UI and share metadata in all supported languages', () => {
    const marketingTechnologyTerms = /\b(?:AI|IA|KI)\b|AIキュレーター|人工知能|人工智能/u;
    for (const locale of LOCALES) {
      const copy = AUDIENCE_COPY[locale];
      expect(UI[locale].documentTitle).toBe(copy.documentTitle);
      expect(UI[locale].tagline).toBe(copy.tagline);
      expect(UI[locale].header.share).toBe(copy.shareButton);
      expect(UI[locale].share.guide).toBe(copy.shareGuide);
      expect(SHARE_META[locale].tagline).toBe(copy.tagline);
      expect(SHARE_META[locale].guide('Example Work')).toContain('Example Work');
      expect([copy.documentTitle, copy.tagline, copy.shareGuide, SHARE_META[locale].guide('Example Work')].join(' ')).not.toMatch(marketingTechnologyTerms);
      expect(copy.aboutBody).toMatch(marketingTechnologyTerms);
      for (const key of ['copyButton','shareUnavailable','shareFailed','copyFailed','urlLabel','close','about'] as const) {
        expect(copy[key].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the Japanese share wording and manifest consistent', () => {
    expect(UI.ja.share.guide).toBe('この作品の音声ガイドを聴いてみて！');
    expect(manifest.name).toBe(AUDIENCE_COPY.ja.documentTitle);
    expect(manifest.description).not.toContain('AI');
    expect(AUDIENCE_COPY.ja.aboutBody).toContain('AI');
    expect(AUDIENCE_COPY.ja.aboutBody).toContain('公式資料');
  });
});

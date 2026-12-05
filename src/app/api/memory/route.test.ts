import { beforeEach, describe, expect, it, vi } from 'vitest';

const { extractInterests, storeInterests, loadInterestPhrases, createServiceClient } = vi.hoisted(() => ({
  extractInterests: vi.fn(),
  storeInterests: vi.fn(),
  loadInterestPhrases: vi.fn(),
  createServiceClient: vi.fn()
}));

vi.mock('@/lib/visitorMemoryStore', () => ({
  extractInterests,
  storeInterests,
  loadInterestPhrases
}));
vi.mock('@/lib/supabase', () => ({ createServiceClient }));
vi.mock('@/lib/i18n', () => ({
  DEFAULT_LOCALE: 'ja',
  isLocale: (value: string) => value === 'ja' || value === 'en'
}));
vi.mock('@/lib/visitorMemory', async () => {
  const actual = await import('../../../lib/visitorMemory');
  return { formatMemoryPreface: actual.formatMemoryPreface };
});
vi.mock('@/lib/visitorSession', () => ({
  isUuid: (value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}));

import { GET, POST } from './route';

const USER = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
  createServiceClient.mockReturnValue({});
  loadInterestPhrases.mockResolvedValue({ scope: 'anonymous', interests: ['光の表現'] });
  extractInterests.mockResolvedValue(['光の表現']);
  storeInterests.mockResolvedValue(['光の表現']);
});

describe('memory route', () => {
  it('returns a preface without the raw question', async () => {
    const response = await GET(new Request(`http://localhost/api/memory?userId=${USER}&locale=ja`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      scope: 'anonymous',
      interests: ['光の表現'],
      preface: 'これまでのご関心（光の表現）を踏まえてご案内します。'
    });
  });

  it('stores extracted phrases and does not fail the caller when extraction does', async () => {
    const response = await POST(new Request('http://localhost/api/memory', {
      method: 'POST',
      body: JSON.stringify({
        userId: USER,
        title: '星月夜',
        artist: 'ゴッホ',
        question: 'なぜ青い？',
        answer: '夜の光です。',
        locale: 'ja'
      })
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ stored: true, interests: ['光の表現'] });
    expect(storeInterests).toHaveBeenCalledWith({}, USER, ['光の表現']);

    extractInterests.mockRejectedValue(new Error('model down'));
    const failed = await POST(new Request('http://localhost/api/memory', {
      method: 'POST',
      body: JSON.stringify({
        userId: USER,
        title: '星月夜',
        question: 'なぜ青い？',
        answer: '夜の光です。'
      })
    }));
    expect(failed.status).toBe(200);
    expect(await failed.json()).toEqual({ stored: false, interests: [] });
  });
});

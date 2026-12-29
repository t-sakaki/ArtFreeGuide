import { beforeEach, describe, expect, it, vi } from 'vitest';

const { denyAdmin, mockGetCloudflareContext, mockCreateServiceClient } = vi.hoisted(() => ({
  denyAdmin: vi.fn(),
  mockGetCloudflareContext: vi.fn(),
  mockCreateServiceClient: vi.fn(),
}));

vi.mock('@/lib/adminAuth', () => ({ denyAdmin }));
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: mockGetCloudflareContext }));
vi.mock('@/lib/supabase', () => ({ createServiceClient: mockCreateServiceClient }));
vi.mock('@/lib/guideText', () => ({ sanitizeGuideText: (s: string) => s }));
vi.mock('@/lib/i18n', () => ({
  DEFAULT_LOCALE: 'ja',
  isLocale: (v: string) => ['ja', 'en', 'fr', 'zh', 'es'].includes(v),
}));
vi.mock('@/lib/names', () => ({
  canonicalName: (s: string) => s,
  catalogueTitle: (s: string) => s,
}));
vi.mock('@/lib/playlists', () => ({
  PLAYLISTS: [{ id: 'imp', items: [{ title: 'ひまわり', artist: 'ゴッホ', cue: '' }] }],
}));
vi.mock('@/lib/narrationText', () => ({
  composeGuideModeText: (parts: { standard?: string; short?: string }, mode: string) =>
    mode === 'standard' ? parts.standard || '' : parts.short || '',
}));
vi.mock('@/lib/narration', () => ({
  buildNarrationAudioUrl: ({ artworkId, voiceConfigHash }: { artworkId: string; voiceConfigHash: string }) =>
    `/api/narration/audio?artworkId=${artworkId}&voiceConfigHash=${voiceConfigHash}`,
  computeContentHash: () => 'abcdef0123456789',
  isExplanationMode: (m: string) => ['short', 'standard', 'deep'].includes(m),
  isValidArtworkId: (id: string) => /^[a-z0-9-]+$/.test(id),
  isValidHash: (h: string) => /^[a-f0-9]{12,64}$/.test(h),
  narrationAudioKey: (env: string, id: string, loc: string, mode: string, ch: string, vh: string) =>
    `narration/${env}/${id}/${loc}/${mode}/${ch}/${vh}/audio.opus`,
  narrationLatestKey: (env: string, id: string, loc: string, mode: string, ch: string) =>
    `narration/${env}/${id}/${loc}/${mode}/${ch}/latest.json`,
  narrationManifestKey: (env: string, id: string, loc: string, mode: string, ch: string, vh: string) =>
    `narration/${env}/${id}/${loc}/${mode}/${ch}/${vh}/manifest.json`,
  resolveNarrationArtworkId: (title: string) => (title === 'ひまわり' ? 'sunflowers' : 'mona-lisa'),
  resolveNarrationEnvironment: (raw?: string | null) => (raw === 'production' ? 'production' : 'staging'),
}));
vi.mock('@/lib/narrationAdmin', async () => {
  return vi.importActual<typeof import('../../../../lib/narrationAdmin')>('../../../../lib/narrationAdmin');
});

import { GET, POST } from './route';

function createFakeR2(initial: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    get: vi.fn(async (key: string) => {
      const val = store.get(key);
      return val !== undefined ? { etag: 'fixture-etag', text: async () => val } : null;
    }),
    head: vi.fn(async (key: string) => (store.has(key) ? { size: store.get(key)!.length } : null)),
    put: vi.fn(async (key: string, val: string) => {
      store.set(key, val);
    }),
    delete: vi.fn(async (keys: string | string[]) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k);
    }),
    list: vi.fn(async ({ prefix = '' }: { prefix?: string }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }> => ({
      objects: [...store.keys()]
        .filter(k => k.startsWith(prefix))
        .map(key => ({ key })),
      truncated: false,
    })),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  denyAdmin.mockResolvedValue(null);
  mockCreateServiceClient.mockReturnValue({
    from: () => ({
      select: () => ({
        limit: async () => ({
          data: [
            { artworks: { title: 'モナ・リザ' } },
            { artworks: { title: 'モナ・リザ' } },
            { artworks: { title: 'ひまわり' } },
          ],
          error: null,
        }),
      }),
    }),
  });
});

describe('/api/admin/narration', () => {
  it('lists guides with R2 version info, play counts, likes, and upgrade priority', async () => {
    const manifest = JSON.stringify({
      version: 1,
      artworkId: 'sunflowers',
      locale: 'ja',
      mode: 'standard',
      contentHash: 'abcdef0123456789',
      voiceConfigHash: '1111111111111111',
      provider: 'edge-tts',
      modelId: 'edge-neural',
      voiceId: 'ja-JP-KeitaNeural',
      outputFormat: 'ogg_opus_48000',
      durationMs: 120000,
      byteLength: 500000,
      segments: [{ index: 0, startMs: 0, endMs: 1000 }],
      createdAt: '2026-12-01T00:00:00.000Z',
    });

    const audio = createFakeR2({
      'narration/production/sunflowers/ja/standard/abcdef0123456789/latest.json': JSON.stringify({
        voiceConfigHash: '1111111111111111',
        updatedAt: '2026-12-01T00:00:00.000Z',
      }),
      'narration/production/sunflowers/ja/standard/abcdef0123456789/1111111111111111/manifest.json': manifest,
      'narration/production/sunflowers/ja/standard/abcdef0123456789/1111111111111111/audio.opus': 'OggS',
    });

    const db = {
      prepare: vi.fn((sql: string) => ({
        bind: vi.fn(),
        all: vi.fn(async () => {
          if (sql.includes('artwork_guides')) {
            return {
              results: [
                {
                  cache_key: 'ひまわり::ゴッホ',
                  title: 'ひまわり',
                  artist: 'ゴッホ',
                  payload: JSON.stringify({ short: '概要', standard: '標準解説テキスト' }),
                },
                {
                  cache_key: 'モナ・リザ::ダ・ヴィンチ',
                  title: 'モナ・リザ',
                  artist: 'ダ・ヴィンチ',
                  payload: JSON.stringify({ short: '概要', standard: 'モナリザ標準解説' }),
                },
              ],
            };
          }
          if (sql.includes("kind = 'good'")) {
            return {
              results: [{ title: 'モナ・リザ', comment: 'hearts:3' }],
            };
          }
          return { results: [{ title: 'ひまわり', cnt: 1 }] };
        }),
      })),
    };

    mockGetCloudflareContext.mockResolvedValue({
      env: { DB: db, AUDIO: audio, NARRATION_ENV: 'production' },
    });

    const res = await GET(new Request('http://localhost/api/admin/narration?env=production&locale=ja&mode=standard'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.summary.totalWorks).toBe(2);
    expect(data.summary.lowTierCount).toBe(1);
    expect(data.summary.missingCount).toBe(1);
    expect(data.summary.needsUpgradeCount).toBe(2);
    expect(data.items[0].artworkId).toBe('sunflowers');
    expect(data.items[0].playCount).toBe(1);
    expect(data.items[0].activeVersion.provider).toBe('edge-tts');
    expect(data.items[1].artworkId).toBe('mona-lisa');
    expect(data.items[1].status).toBe('missing');
    expect(data.items[1].playCount).toBe(2);
    expect(data.items[1].likeCount).toBe(3);
    expect(data.items[1].upgradeReasons).toEqual(['popular', 'liked', 'missing']);

    const scoped = await GET(new Request('http://localhost/api/admin/narration?env=production&locale=ja&mode=standard&artwork_ids=sunflowers'));
    expect((await scoped.json()).items.map((item: { artworkId: string }) => item.artworkId)).toEqual(['sunflowers']);

    // Existing Tier 2 + historical feedback must not reenter daily selection.
    const prefix = 'narration/production/sunflowers/ja/standard/abcdef0123456789/1111111111111111/';
    audio.store.set(prefix + 'manifest.json', JSON.stringify({ ...JSON.parse(manifest), provider: 'gemini', modelId: 'gemini-tts' }));
    const upgraded = await GET(new Request('http://localhost/api/admin/narration?env=production&locale=ja&mode=standard&status=needs_upgrade'));
    expect((await upgraded.json()).items.map((item: { artworkId: string }) => item.artworkId)).toEqual(['mona-lisa']);

    // A manifest/pointer without its actual audio is not a successful active track.
    audio.store.delete(prefix + 'audio.opus');
    const missingAudio = await GET(new Request('http://localhost/api/admin/narration?env=production&locale=ja&mode=standard&artwork_ids=sunflowers'));
    expect((await missingAudio.json()).items[0]).toMatchObject({ activeTier: 0, activeVersion: null, needsGeminiUpgrade: true });

    const strictUrl = 'http://localhost/api/admin/narration?env=production&locale=ja&mode=standard&strict_r2=1&artwork_ids=sunflowers';
    const validStrict = await GET(new Request(strictUrl));
    expect(validStrict.status).toBe(200);
    expect((await validStrict.json()).items[0].latestPointerETag).toBe('fixture-etag');

    // Listed objects that disappear or fail to read are ambiguous, not missing.
    audio.get.mockRejectedValueOnce(new Error('transient pointer read error'));
    expect((await GET(new Request(strictUrl))).status).toBe(500);
    audio.get.mockResolvedValueOnce(null);
    expect((await GET(new Request(strictUrl))).status).toBe(500);

    const originalGet = audio.get.getMockImplementation()!;
    audio.get.mockImplementation(async key => {
      if (key.endsWith('/manifest.json')) throw new Error('transient manifest read error');
      return originalGet(key);
    });
    expect((await GET(new Request(strictUrl))).status).toBe(500);
    audio.get.mockImplementation(originalGet);
    const originalManifest = audio.store.get(prefix + 'manifest.json')!;
    audio.store.set(prefix + 'manifest.json', 'not JSON');
    expect((await GET(new Request(strictUrl))).status).toBe(500);
    audio.store.set(prefix + 'manifest.json', originalManifest);

    // Incomplete pagination must not yield a false inventory of missing tracks.
    audio.list.mockResolvedValueOnce({ objects: [], truncated: true });
    expect((await GET(new Request(strictUrl))).status).toBe(500);
    let page = 0;
    audio.list.mockImplementation(async () => ({ objects: [], truncated: true, cursor: String(++page) }));
    expect((await GET(new Request(strictUrl))).status).toBe(500);
    expect(page).toBe(20);
  });

  it('promotes a coexisting version, records history, and prevents deleting the active version', async () => {
    const audio = createFakeR2({
      'narration/production/sunflowers/ja/standard/abcdef0123456789/latest.json': JSON.stringify({
        voiceConfigHash: '1111111111111111',
        updatedAt: '2026-12-01T00:00:00.000Z',
      }),
      'narration/production/sunflowers/ja/standard/abcdef0123456789/2222222222222222/manifest.json': JSON.stringify({
        provider: 'elevenlabs',
        modelId: 'eleven_v4',
        voiceId: 'GR4dBIFsYe57TxyrHKXz',
      }),
      'narration/production/sunflowers/ja/standard/abcdef0123456789/2222222222222222/audio.opus': 'OggS',
    });
    mockGetCloudflareContext.mockResolvedValue({ env: { AUDIO: audio, NARRATION_ENV: 'production' } });

    const promoteRes = await POST(
      new Request('http://localhost/api/admin/narration', {
        method: 'POST',
        body: JSON.stringify({
          action: 'promote',
          env: 'production',
          artworkId: 'sunflowers',
          locale: 'ja',
          mode: 'standard',
          contentHash: 'abcdef0123456789',
          voiceConfigHash: '2222222222222222',
        }),
      })
    );
    expect(promoteRes.status).toBe(200);
    const updatedLatest = JSON.parse(
      audio.store.get('narration/production/sunflowers/ja/standard/abcdef0123456789/latest.json')!
    );
    expect(updatedLatest.voiceConfigHash).toBe('2222222222222222');
    expect(updatedLatest.history).toHaveLength(2);
    expect(updatedLatest.history[0]).toMatchObject({
      voiceConfigHash: '2222222222222222',
      provider: 'elevenlabs',
      voiceName: 'EIKO',
      by: 'admin',
    });
    expect(updatedLatest.history[1]).toMatchObject({
      voiceConfigHash: '1111111111111111',
      by: 'legacy',
    });

    // Trying to delete the now-active version must fail with 409
    const delActiveRes = await POST(
      new Request('http://localhost/api/admin/narration', {
        method: 'POST',
        body: JSON.stringify({
          action: 'delete_version',
          env: 'production',
          artworkId: 'sunflowers',
          locale: 'ja',
          mode: 'standard',
          contentHash: 'abcdef0123456789',
          voiceConfigHash: '2222222222222222',
        }),
      })
    );
    expect(delActiveRes.status).toBe(409);
  });
});

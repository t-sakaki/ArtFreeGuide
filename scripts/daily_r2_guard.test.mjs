import { describe, expect, it, vi } from 'vitest';
import { listR2SlotObjects, assertNewR2Target, assertR2PointerUnchanged } from './daily_r2_guard.mjs';

const prefix = 'narration/production/water-lilies/en/standard/abcdef0123456789/';
const latestKey = prefix + 'latest.json';
const versionPrefix = prefix + '1111111111111111/';
const options = { accountId: 'fake-account', token: 'fake-token', bucket: 'fake-bucket', prefix };
const target = { latestKey, versionPrefix, expectedPointerETag: null };
const page = (objects, is_truncated = false, cursor) => ({
  ok: true,
  json: async () => ({ success: true, result: objects, result_info: { is_truncated, cursor } }),
});

describe('read-only daily R2 guard', () => {
  it('requires positive proof of absence from the exact slot prefix', async () => {
    const fetchImpl = vi.fn(async () => page([]));
    const objects = await listR2SlotObjects({ ...options, fetchImpl });
    expect(() => assertNewR2Target(objects, target)).not.toThrow();
    const url = new URL(fetchImpl.mock.calls[0][0]);
    expect(url.searchParams.get('prefix')).toBe(prefix);
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer fake-token');
  });

  it('blocks complete AND partial existing immutable versions', async () => {
    for (const keys of [[versionPrefix + 'audio.opus'], [versionPrefix + 'manifest.json'], [versionPrefix + 'audio.opus', versionPrefix + 'manifest.json']]) {
      const objects = await listR2SlotObjects({ ...options, fetchImpl: async () => page(keys.map(key => ({ key }))) });
      expect(() => assertNewR2Target(objects, target)).toThrow(/promotion\/repair review/);
    }
  });

  it('blocks newly appeared/changed/deleted latest pointers, including at promotion', () => {
    const objects = new Map([[latestKey, { etag: 'same' }]]);
    expect(() => assertNewR2Target(objects, target)).toThrow(/pointer changed/);
    expect(() => assertNewR2Target(objects, { ...target, expectedPointerETag: 'same' })).not.toThrow();
    expect(() => assertR2PointerUnchanged(objects, { ...target, expectedPointerETag: 'old' })).toThrow(/pointer changed/);
    expect(() => assertR2PointerUnchanged(new Map(), { ...target, expectedPointerETag: 'old' })).toThrow(/pointer changed/);
    expect(() => assertNewR2Target(new Map([[latestKey, {}]]), target)).toThrow(/ETag unavailable/);
  });

  it('fails closed on credential, network, API and malformed response failures', async () => {
    for (const fetchImpl of [
      async () => ({ ok: false, status: 403 }),
      async () => ({ ok: false, status: 404 }),
      async () => ({ ok: false, status: 429 }),
      async () => { throw new Error('network timeout'); },
      async () => ({ ok: true, json: async () => ({ success: false, result: [] }) }),
      async () => ({ ok: true, json: async () => ({ success: true, result: [], result_info: { is_truncated: 'false' } }) }),
      async () => ({ ok: true, json: async () => ({ success: true, result: [], errors: [{ code: 1 }] }) }),
      async () => ({ ok: true, json: async () => ({ success: true, result: [], result_info: { delimited: ['other/'] } }) }),
      async () => page([{ key: 'other-slot' }]),
    ]) {
      await expect(listR2SlotObjects({ ...options, fetchImpl })).rejects.toThrow();
    }
  });

  it('supports documented optional pagination fields without weakening the existing target guard', async () => {
    const response = (result, result_info) => ({
      ok: true,
      json: async () => ({ success: true, result, ...(result_info === undefined ? {} : { result_info }) }),
    });
    for (const info of [undefined, {}, { cursor: '' }, { cursor: null, per_page: 1000 }]) {
      const found = await listR2SlotObjects({ ...options, fetchImpl: async () => response([], info) });
      expect(() => assertNewR2Target(found, target)).not.toThrow();
    }
    const paged = vi.fn()
      .mockResolvedValueOnce(response([], { cursor: 'next' }))
      .mockResolvedValueOnce(response([{ key: versionPrefix + 'audio.opus' }], { cursor: '' }));
    const found = await listR2SlotObjects({ ...options, fetchImpl: paged });
    expect(new URL(paged.mock.calls[1][0]).searchParams.get('cursor')).toBe('next');
    expect(() => assertNewR2Target(found, target)).toThrow(/existing immutable/i);
  });

  it('rejects contradictory, malformed or ambiguous pagination evidence', async () => {
    const result = [{ key: versionPrefix + 'audio.opus' }];
    for (const info of [
      { is_truncated: false, cursor: 'next' },
      { per_page: 1 },
      { cursor: 123 },
      { cursor: ' ' },
      null,
    ]) {
      await expect(listR2SlotObjects({ ...options, fetchImpl: async () => ({
        ok: true,
        json: async () => ({ success: true, result, result_info: info }),
      }) })).rejects.toThrow();
    }
  });

  it('fails closed when pagination is missing, repeats, or exceeds the cap', async () => {
    await expect(listR2SlotObjects({ ...options, fetchImpl: async () => page([], true) })).rejects.toThrow(/cursor/);
    await expect(listR2SlotObjects({ ...options, fetchImpl: async () => page([], true, 'same') })).rejects.toThrow(/fresh cursor/);
    let n = 0;
    await expect(listR2SlotObjects({ ...options, maxPages: 20, fetchImpl: async () => page([], true, String(++n)) })).rejects.toThrow(/page limit/);
    expect(n).toBe(20);
    const paged = vi.fn().mockResolvedValueOnce(page([], true, 'second')).mockResolvedValueOnce(page([{ key: versionPrefix + 'audio.opus' }]));
    const found = await listR2SlotObjects({ ...options, fetchImpl: paged });
    expect(() => assertNewR2Target(found, target)).toThrow(/existing immutable/i);
  });
});

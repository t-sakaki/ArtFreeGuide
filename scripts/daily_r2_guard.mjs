/**
 * Read only exact current narration slots. A successful, complete REST list is
 * the positive proof of absence; never equate a transport or access failure
 * with a missing object.
 * https://developers.cloudflare.com/api/r2/objects/methods/list/
 */
export async function listR2SlotObjects({ accountId, token, bucket, prefix, fetchImpl = fetch, maxPages = 20 }) {
  if (!accountId || !token || !bucket || !prefix.endsWith('/')) {
    throw new Error('R2 slot verification requires account, token, bucket and exact slot prefix.');
  }
  const url = new URL(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(bucket)}/objects`);
  url.searchParams.set('prefix', prefix);
  url.searchParams.set('per_page', '1000');
  const objects = new Map();
  const cursors = new Set();
  for (let page = 0; page < maxPages; page++) {
    const response = await fetchImpl(url.toString(), {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`R2 slot list failed (HTTP ${response.status}).`);
    const data = await response.json();
    if (data?.success !== true || !Array.isArray(data.result) ||
        typeof data.result_info?.is_truncated !== 'boolean') {
      throw new Error('R2 slot list did not confirm a complete response.');
    }
    for (const object of data.result) {
      if (typeof object?.key !== 'string' || !object.key.startsWith(prefix) || objects.has(object.key)) {
        throw new Error('R2 slot list contained invalid or duplicate keys.');
      }
      objects.set(object.key, object);
    }
    if (!data.result_info.is_truncated) return objects;
    const cursor = data.result_info.cursor;
    if (typeof cursor !== 'string' || !cursor || cursors.has(cursor)) {
      throw new Error('R2 slot list truncated without a fresh cursor.');
    }
    cursors.add(cursor);
    url.searchParams.set('cursor', cursor);
  }
  throw new Error('R2 slot list exceeded page limit; absence unverified.');
}

/**
 * An existing full OR partial immutable target needs review, not synthesis.
 * The pointer ETag protects against the common handoff race. Wrangler PUT
 * does not expose a documented atomic precondition, so this is a precheck,
 * not a lock; repeat immediately before writes.
 */
export function assertNewR2Target(objects, { latestKey, versionPrefix, expectedPointerETag }) {
  if ([...objects.keys()].some(key => key.startsWith(versionPrefix))) {
    throw new Error('Existing immutable narration target (complete or partial); promotion/repair review required.');
  }
  assertR2PointerUnchanged(objects, { latestKey, expectedPointerETag });
}

export function assertR2PointerUnchanged(objects, { latestKey, expectedPointerETag }) {
  if (expectedPointerETag !== null && (typeof expectedPointerETag !== 'string' || !expectedPointerETag.trim())) {
    throw new Error('R2 latest pointer state was not verified before selection.');
  }
  const pointer = objects.get(latestKey);
  if (pointer && (typeof pointer.etag !== 'string' || !pointer.etag.trim())) {
    throw new Error('R2 latest pointer ETag unavailable.');
  }
  if ((pointer?.etag ?? null) !== expectedPointerETag) {
    throw new Error('R2 latest pointer changed since selection; retry with fresh candidates.');
  }
}

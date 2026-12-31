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
  const pageSize = 1000;
  url.searchParams.set('per_page', String(pageSize));
  const objects = new Map();
  const cursors = new Set();
  for (let page = 0; page < maxPages; page++) {
    const response = await fetchImpl(url.toString(), {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`R2 slot list failed (HTTP ${response.status}).`);
    const data = await response.json();
    // Cloudflare documents result_info/is_truncated as optional. Its official
    // cursor SDK follows a nonempty result_info.cursor, including when the
    // is_truncated flag is omitted. Keep stricter fail-closed checks for
    // malformed types and ambiguous full pages.
    const info = data?.result_info;
    const truncated = info?.is_truncated;
    const cursor = info?.cursor;
    if (data?.success !== true || !Array.isArray(data.result) ||
        (data.errors !== undefined && (!Array.isArray(data.errors) || data.errors.length > 0)) ||
        (info !== undefined && (info === null || typeof info !== 'object' || Array.isArray(info))) ||
        (truncated !== undefined && typeof truncated !== 'boolean') ||
        (cursor !== undefined && cursor !== null && typeof cursor !== 'string') ||
        (typeof cursor === 'string' && cursor !== '' && !cursor.trim()) ||
        (info?.delimited !== undefined && (!Array.isArray(info.delimited) || info.delimited.length > 0)) ||
        (info?.per_page !== undefined && (!Number.isInteger(info.per_page) || info.per_page < 1 || info.per_page > pageSize)) ||
        data.result.length > (info?.per_page ?? pageSize)) {
      // Log only response shape, never object keys, cursor values or secrets.
      throw new Error(`R2 slot list did not confirm a complete response (success=${data?.success === true}, resultArray=${Array.isArray(data?.result)}, resultInfoType=${typeof info}, truncatedType=${typeof truncated}, cursorType=${typeof cursor}).`);
    }
    for (const object of data.result) {
      if (typeof object?.key !== 'string' || !object.key.startsWith(prefix) || objects.has(object.key)) {
        throw new Error('R2 slot list contained invalid or duplicate keys.');
      }
      objects.set(object.key, object);
    }
    if (truncated === false && cursor) {
      throw new Error('R2 slot list returned a cursor with is_truncated=false; absence unverified.');
    }
    if (!cursor) {
      if (truncated === true) throw new Error('R2 slot list truncated without a fresh cursor.');
      if (truncated === undefined && data.result.length >= (info?.per_page ?? pageSize)) {
        throw new Error('R2 slot list returned a full page without pagination evidence; absence unverified.');
      }
      return objects;
    }
    if (cursors.has(cursor)) throw new Error('R2 slot list truncated without a fresh cursor.');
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

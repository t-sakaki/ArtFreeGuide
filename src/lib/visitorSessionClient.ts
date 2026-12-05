const STORAGE_KEY = 'art_free_guide_session_id';

/**
 * One browser tab is one visit. Refresh keeps the id; a new tab asks for a
 * new one. The server still drops the session 24 hours after it was issued.
 */
export async function ensureVisitSession(userId: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  const existing = sessionStorage.getItem(STORAGE_KEY);
  try {
    const res = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, sessionId: existing })
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { sessionId?: string };
    if (!data.sessionId) return null;
    sessionStorage.setItem(STORAGE_KEY, data.sessionId);
    return data.sessionId;
  } catch {
    return null;
  }
}

export function recordSessionView(
  sessionId: string,
  userId: string,
  title: string,
  artist: string
): void {
  fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'view', sessionId, userId, title, artist })
  }).catch(() => {
    /* A missed view must not interrupt the guide. */
  });
}

/** Asks the server to extract interests. The raw turn is not stored in Supabase. */
export function rememberConversation(body: {
  userId: string;
  title: string;
  artist: string;
  question: string;
  answer: string;
  locale: string;
}): void {
  fetch('/api/memory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).catch(() => {
    /* Interest extraction is optional. The answer is already on screen. */
  });
}

import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { VisitorScope } from './visitorMemory';

/** Issued once per visit and ignored after this, measured from creation. */
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_SESSION_VIEWS = 12;
export const MAX_SESSION_TURNS = 8;
export const MAX_SESSION_TEXT = 500;
export const MAX_SESSION_BLOCK = 1500;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export interface SessionView {
  title: string;
  artist: string;
  viewedAt: string;
}

export interface SessionTurn {
  title: string;
  artist: string;
  question: string;
  answer: string;
  askedAt: string;
}

export interface SessionSnapshot {
  id: string;
  profileId: string;
  scope: VisitorScope;
  createdAt: string;
  expiresAt: string;
  views: SessionView[];
  turns: SessionTurn[];
}

export interface OpenedSession {
  sessionId: string;
  scope: VisitorScope;
  expiresAt: string;
  resumed: boolean;
}

interface SessionRow {
  id: string;
  profile_id: string;
  scope: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
}

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
}

export interface SessionDatabase {
  prepare(query: string): D1Statement;
}

function clip(value: string, max = MAX_SESSION_TEXT): string {
  const text = value.trim().replace(/\s+/g, ' ');
  return text.length > max ? text.slice(0, max) : text;
}

export function sessionExpiresAt(createdAt: Date): string {
  return new Date(createdAt.getTime() + SESSION_TTL_MS).toISOString();
}

export function isSessionExpired(expiresAt: string, now: Date): boolean {
  const time = Date.parse(expiresAt);
  return !Number.isFinite(time) || time <= now.getTime();
}

function isScope(value: string): value is VisitorScope {
  return value === 'anonymous' || value === 'account';
}

/**
 * Prompt fragment for a follow-up question. Oldest turns are dropped first
 * so the latest exchange survives the length cap. Empty when this visit has
 * nothing to remember yet.
 */
export function formatSessionBlock(snapshot: Pick<SessionSnapshot, 'views' | 'turns'>): string {
  const views = snapshot.views.map(view => ({ ...view }));
  const turns = snapshot.turns.map(turn => ({ ...turn }));
  if (views.length === 0 && turns.length === 0) return '';

  const render = () => {
    const lines = ['【この訪問の中での文脈】'];
    if (views.length > 0) {
      lines.push('この訪問で見た作品（古い順）:');
      for (const view of views) {
        lines.push(`- ${view.title}${view.artist ? `（${view.artist}）` : ''}`);
      }
    }
    if (turns.length > 0) {
      lines.push('この訪問での質問と回答（古い順）:');
      for (const turn of turns) {
        lines.push(`- 質問: ${turn.question}`);
        if (turn.answer) lines.push(`  回答: ${turn.answer}`);
      }
    }
    lines.push('続きの質問には上のやりとりを踏まえて答えてください。この訪問の外の個人を特定する情報には触れないでください。');
    return lines.join('\n');
  };

  let block = render();
  while (block.length > MAX_SESSION_BLOCK && turns.length > 1) {
    turns.shift();
    block = render();
  }
  while (block.length > MAX_SESSION_BLOCK && views.length > 1) {
    views.shift();
    block = render();
  }
  return block;
}

async function binding(): Promise<SessionDatabase> {
  const { env } = await getCloudflareContext({ async: true });
  const db = (env as unknown as { DB?: SessionDatabase }).DB;
  if (!db) {
    throw new Error('D1 binding "DB" is not available.');
  }
  return db;
}

async function purgeExpired(db: SessionDatabase, now: Date): Promise<void> {
  const cutoff = now.toISOString();
  await db
    .prepare(
      `DELETE FROM session_questions
       WHERE session_id IN (SELECT id FROM visitor_sessions WHERE expires_at <= ?)`
    )
    .bind(cutoff)
    .run();
  await db
    .prepare(
      `DELETE FROM session_views
       WHERE session_id IN (SELECT id FROM visitor_sessions WHERE expires_at <= ?)`
    )
    .bind(cutoff)
    .run();
  await db.prepare('DELETE FROM visitor_sessions WHERE expires_at <= ?').bind(cutoff).run();
}

async function selectSession(db: SessionDatabase, sessionId: string): Promise<SessionRow | null> {
  return db
    .prepare(
      `SELECT id, profile_id, scope, created_at, last_seen_at, expires_at
       FROM visitor_sessions WHERE id = ?`
    )
    .bind(sessionId)
    .first<SessionRow>();
}

function liveRow(row: SessionRow | null, profileId: string, now: Date): SessionRow | null {
  if (!row || row.profile_id !== profileId) return null;
  if (!isScope(row.scope) || isSessionExpired(row.expires_at, now)) return null;
  return row;
}

export async function openVisitSession(
  db: SessionDatabase,
  input: { profileId: string; scope: VisitorScope; sessionId?: string | null; now?: Date }
): Promise<OpenedSession> {
  const now = input.now ?? new Date();
  await purgeExpired(db, now);

  if (input.sessionId && isUuid(input.sessionId)) {
    const existing = liveRow(await selectSession(db, input.sessionId), input.profileId, now);
    if (existing) {
      await db
        .prepare('UPDATE visitor_sessions SET last_seen_at = ?, scope = ? WHERE id = ?')
        .bind(now.toISOString(), input.scope, existing.id)
        .run();
      return {
        sessionId: existing.id,
        scope: input.scope,
        expiresAt: existing.expires_at,
        resumed: true
      };
    }
  }

  const createdAt = now.toISOString();
  const expiresAt = sessionExpiresAt(now);
  const sessionId = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO visitor_sessions
         (id, profile_id, scope, created_at, last_seen_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(sessionId, input.profileId, input.scope, createdAt, createdAt, expiresAt)
    .run();

  return { sessionId, scope: input.scope, expiresAt, resumed: false };
}

export async function recordSessionView(
  db: SessionDatabase,
  input: { sessionId: string; profileId: string; title: string; artist: string; now?: Date }
): Promise<boolean> {
  const now = input.now ?? new Date();
  const title = clip(input.title, 256);
  if (!title || !isUuid(input.sessionId)) return false;
  await purgeExpired(db, now);
  const row = liveRow(await selectSession(db, input.sessionId), input.profileId, now);
  if (!row) return false;

  const artist = clip(input.artist, 128);
  const latest = await db
    .prepare(
      `SELECT title, artist FROM session_views
       WHERE session_id = ? ORDER BY viewed_at DESC, id DESC LIMIT 1`
    )
    .bind(row.id)
    .first<{ title: string; artist: string }>();

  if (latest && latest.title === title && latest.artist === artist) return true;

  await db
    .prepare(
      `INSERT INTO session_views (session_id, title, artist, viewed_at) VALUES (?, ?, ?, ?)`
    )
    .bind(row.id, title, artist, now.toISOString())
    .run();
  return true;
}

export async function appendSessionTurn(
  db: SessionDatabase,
  input: {
    sessionId: string;
    profileId: string;
    title: string;
    artist: string;
    question: string;
    answer: string;
    now?: Date;
  }
): Promise<boolean> {
  const now = input.now ?? new Date();
  const question = clip(input.question);
  const answer = clip(input.answer);
  if (!question || !answer || !isUuid(input.sessionId)) return false;
  await purgeExpired(db, now);
  const row = liveRow(await selectSession(db, input.sessionId), input.profileId, now);
  if (!row) return false;

  await db
    .prepare(
      `INSERT INTO session_questions
         (session_id, title, artist, question, answer, asked_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(row.id, clip(input.title, 256), clip(input.artist, 128), question, answer, now.toISOString())
    .run();
  return true;
}

export async function readSessionSnapshot(
  db: SessionDatabase,
  sessionId: string,
  profileId: string,
  now = new Date()
): Promise<SessionSnapshot | null> {
  if (!isUuid(sessionId)) return null;
  const row = liveRow(await selectSession(db, sessionId), profileId, now);
  if (!row || !isScope(row.scope)) return null;

  const views = await db
    .prepare(
      `SELECT title, artist, viewed_at FROM (
         SELECT title, artist, viewed_at, id FROM session_views
         WHERE session_id = ?
         ORDER BY viewed_at DESC, id DESC
         LIMIT ?
       ) AS recent
       ORDER BY viewed_at ASC, id ASC`
    )
    .bind(row.id, MAX_SESSION_VIEWS)
    .all<{ title: string; artist: string; viewed_at: string }>();

  const turns = await db
    .prepare(
      `SELECT title, artist, question, answer, asked_at FROM (
         SELECT title, artist, question, answer, asked_at, id FROM session_questions
         WHERE session_id = ?
         ORDER BY asked_at DESC, id DESC
         LIMIT ?
       ) AS recent
       ORDER BY asked_at ASC, id ASC`
    )
    .bind(row.id, MAX_SESSION_TURNS)
    .all<{ title: string; artist: string; question: string; answer: string; asked_at: string }>();

  return {
    id: row.id,
    profileId: row.profile_id,
    scope: row.scope,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    views: (views.results ?? []).map(view => ({
      title: view.title,
      artist: view.artist,
      viewedAt: view.viewed_at
    })),
    turns: (turns.results ?? []).map(turn => ({
      title: turn.title,
      artist: turn.artist,
      question: turn.question,
      answer: turn.answer,
      askedAt: turn.asked_at
    }))
  };
}

/** Empty string when D1 is down, the id is stale, or the session belongs to someone else. */
export async function loadSessionPrompt(sessionId: string, profileId: string): Promise<string> {
  if (!isUuid(sessionId) || !isUuid(profileId)) return '';
  try {
    const snapshot = await readSessionSnapshot(await binding(), sessionId, profileId);
    return snapshot ? formatSessionBlock(snapshot) : '';
  } catch {
    console.warn('Visit session unavailable');
    return '';
  }
}

/** Records a turn after an answer. Failure must not fail the answer itself. */
export async function rememberSessionTurn(input: {
  sessionId: string;
  profileId: string;
  title: string;
  artist: string;
  question: string;
  answer: string;
}): Promise<void> {
  if (!isUuid(input.sessionId) || !isUuid(input.profileId)) return;
  try {
    await appendSessionTurn(await binding(), input);
  } catch {
    console.warn('Visit session turn was not stored');
  }
}

export async function database(): Promise<SessionDatabase> {
  return binding();
}

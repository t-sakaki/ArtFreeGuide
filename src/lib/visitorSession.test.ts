import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): {
      get(...params: never[]): unknown;
      all(...params: never[]): unknown[];
      run(...params: never[]): unknown;
    };
  };
};
import {
  MAX_SESSION_BLOCK,
  MAX_SESSION_TURNS,
  SESSION_TTL_MS,
  appendSessionTurn,
  formatSessionBlock,
  isSessionExpired,
  openVisitSession,
  readSessionSnapshot,
  recordSessionView,
  sessionExpiresAt,
  type SessionDatabase
} from './visitorSession';

const PROFILE_A = '11111111-1111-4111-8111-111111111111';
const PROFILE_B = '22222222-2222-4222-8222-222222222222';
const T0 = new Date('2026-12-05T00:00:00.000Z');

function openDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../../d1/migrations/0008_visitor_sessions.sql', import.meta.url), 'utf8'));
  const db: SessionDatabase = {
    prepare(query: string) {
      const statement = sqlite.prepare(query);
      let bound: unknown[] = [];
      const api = {
        bind(...values: unknown[]) {
          bound = values;
          return api;
        },
        async first<T>() {
          return (statement.get(...(bound as never[])) as T | undefined) ?? null;
        },
        async all<T>() {
          return { results: statement.all(...(bound as never[])) as T[] };
        },
        async run() {
          statement.run(...(bound as never[]));
          return {};
        }
      };
      return api;
    }
  };
  return { sqlite, db };
}

describe('visit session expiry', () => {
  it('expires a fixed 24 hours after issue, not after the last action', () => {
    expect(sessionExpiresAt(T0)).toBe(new Date(T0.getTime() + SESSION_TTL_MS).toISOString());
    expect(isSessionExpired(sessionExpiresAt(T0), new Date(T0.getTime() + SESSION_TTL_MS - 1))).toBe(false);
    expect(isSessionExpired(sessionExpiresAt(T0), new Date(T0.getTime() + SESSION_TTL_MS))).toBe(true);
  });

  it('adds tables without altering the guide archive', () => {
    const sql = readFileSync(new URL('../../d1/migrations/0008_visitor_sessions.sql', import.meta.url), 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS visitor_sessions');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS session_views');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS session_questions');
    expect(sql.toLowerCase()).not.toContain('alter table');
  });
});

describe('visit session store', () => {
  it('keeps views and questions inside one visit and hides them from another profile', async () => {
    const { db } = openDatabase();
    const opened = await openVisitSession(db, {
      profileId: PROFILE_A,
      scope: 'anonymous',
      now: T0
    });
    expect(opened.resumed).toBe(false);

    await recordSessionView(db, {
      sessionId: opened.sessionId,
      profileId: PROFILE_A,
      title: '星月夜',
      artist: 'ゴッホ',
      now: T0
    });
    await recordSessionView(db, {
      sessionId: opened.sessionId,
      profileId: PROFILE_A,
      title: '星月夜',
      artist: 'ゴッホ',
      now: new Date(T0.getTime() + 1000)
    });
    await recordSessionView(db, {
      sessionId: opened.sessionId,
      profileId: PROFILE_A,
      title: '睡蓮',
      artist: 'モネ',
      now: new Date(T0.getTime() + 2000)
    });
    expect(
      await recordSessionView(db, {
        sessionId: opened.sessionId,
        profileId: PROFILE_B,
        title: 'ひまわり',
        artist: 'ゴッホ',
        now: T0
      })
    ).toBe(false);

    await appendSessionTurn(db, {
      sessionId: opened.sessionId,
      profileId: PROFILE_A,
      title: '星月夜',
      artist: 'ゴッホ',
      question: 'なぜ青い？',
      answer: '夜の空気を青で描いた、と考えられています。',
      now: new Date(T0.getTime() + 3000)
    });

    const snapshot = await readSessionSnapshot(db, opened.sessionId, PROFILE_A, T0);
    expect(snapshot?.views.map(view => view.title)).toEqual(['星月夜', '睡蓮']);
    expect(snapshot?.turns).toEqual([
      expect.objectContaining({ question: 'なぜ青い？', answer: '夜の空気を青で描いた、と考えられています。' })
    ]);
    expect(await readSessionSnapshot(db, opened.sessionId, PROFILE_B, T0)).toBeNull();

    const resumed = await openVisitSession(db, {
      profileId: PROFILE_A,
      scope: 'account',
      sessionId: opened.sessionId,
      now: new Date(T0.getTime() + 4000)
    });
    expect(resumed).toMatchObject({
      sessionId: opened.sessionId,
      scope: 'account',
      expiresAt: opened.expiresAt,
      resumed: true
    });
  });

  it('stops returning a session once it expires and deletes it on the next write', async () => {
    const { sqlite, db } = openDatabase();
    const opened = await openVisitSession(db, { profileId: PROFILE_A, scope: 'anonymous', now: T0 });
    await appendSessionTurn(db, {
      sessionId: opened.sessionId,
      profileId: PROFILE_A,
      title: '星月夜',
      artist: 'ゴッホ',
      question: 'なぜ青い？',
      answer: '青です。',
      now: T0
    });

    const expiredAt = new Date(T0.getTime() + SESSION_TTL_MS);
    expect(await readSessionSnapshot(db, opened.sessionId, PROFILE_A, expiredAt)).toBeNull();
    expect(
      await appendSessionTurn(db, {
        sessionId: opened.sessionId,
        profileId: PROFILE_A,
        title: '星月夜',
        artist: 'ゴッホ',
        question: '続きは？',
        answer: 'ありません。',
        now: expiredAt
      })
    ).toBe(false);

    const replacement = await openVisitSession(db, {
      profileId: PROFILE_A,
      scope: 'anonymous',
      sessionId: opened.sessionId,
      now: expiredAt
    });
    expect(replacement.resumed).toBe(false);
    expect(replacement.sessionId).not.toBe(opened.sessionId);
    const sessions = sqlite.prepare('SELECT id FROM visitor_sessions').all() as { id: string }[];
    expect(sessions.map(row => row.id)).toEqual([replacement.sessionId]);
    const questions = sqlite.prepare('SELECT COUNT(*) AS n FROM session_questions').get() as { n: number };
    expect(questions.n).toBe(0);
  });

  it('keeps the newest turns, in the order they were asked', async () => {
    const { db } = openDatabase();
    const opened = await openVisitSession(db, { profileId: PROFILE_A, scope: 'anonymous', now: T0 });
    for (let index = 0; index < MAX_SESSION_TURNS + 2; index += 1) {
      await appendSessionTurn(db, {
        sessionId: opened.sessionId,
        profileId: PROFILE_A,
        title: '星月夜',
        artist: 'ゴッホ',
        question: `質問${index}`,
        answer: `回答${index}`,
        now: new Date(T0.getTime() + index * 1000)
      });
    }
    const snapshot = await readSessionSnapshot(
      db,
      opened.sessionId,
      PROFILE_A,
      new Date(T0.getTime() + 60_000)
    );
    expect(snapshot?.turns.map(turn => turn.question)).toEqual(
      Array.from({ length: MAX_SESSION_TURNS }, (_, index) => `質問${index + 2}`)
    );
  });
});

describe('formatSessionBlock', () => {
  it('is empty until the visit has a view or a question', () => {
    expect(formatSessionBlock({ views: [], turns: [] })).toBe('');
  });

  it('puts the visit in front of a follow-up and drops the oldest turn first', () => {
    const block = formatSessionBlock({
      views: [{ title: '星月夜', artist: 'ゴッホ', viewedAt: T0.toISOString() }],
      turns: [
        {
          title: '星月夜',
          artist: 'ゴッホ',
          question: 'なぜ青い？',
          answer: '夜の光です。',
          askedAt: T0.toISOString()
        }
      ]
    });
    expect(block).toContain('この訪問で見た作品');
    expect(block).toContain('星月夜（ゴッホ）');
    expect(block).toContain('質問: なぜ青い？');
    expect(block).toContain('回答: 夜の光です。');

    const huge = formatSessionBlock({
      views: [{ title: '星月夜', artist: 'ゴッホ', viewedAt: T0.toISOString() }],
      turns: [1, 2, 3].map(index => ({
        title: '星月夜',
        artist: 'ゴッホ',
        question: `q${index} ${'あ'.repeat(900)}`,
        answer: `a${index}`,
        askedAt: T0.toISOString()
      }))
    });
    expect(huge.length).toBeLessThanOrEqual(MAX_SESSION_BLOCK);
    expect(huge).toContain('q3');
    expect(huge).not.toContain('q1');
  });
});

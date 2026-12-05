import { beforeEach, describe, expect, it, vi } from 'vitest';

const { database, openVisitSession, recordSessionView, resolveVisitorScope, createServiceClient } = vi.hoisted(() => ({
  database: vi.fn(),
  openVisitSession: vi.fn(),
  recordSessionView: vi.fn(),
  resolveVisitorScope: vi.fn(),
  createServiceClient: vi.fn()
}));

vi.mock('@/lib/visitorSession', () => ({
  isUuid: (value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
  database,
  openVisitSession,
  recordSessionView
}));
vi.mock('@/lib/visitorMemoryStore', () => ({ resolveVisitorScope }));
vi.mock('@/lib/supabase', () => ({ createServiceClient }));

import { POST } from './route';

const USER = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
  database.mockResolvedValue({ prepare: vi.fn() });
  createServiceClient.mockReturnValue({});
  resolveVisitorScope.mockResolvedValue({ scope: 'anonymous', exists: true });
  openVisitSession.mockResolvedValue({
    sessionId: '22222222-2222-4222-8222-222222222222',
    scope: 'anonymous',
    expiresAt: '2026-12-06T00:00:00.000Z',
    resumed: false
  });
  recordSessionView.mockResolvedValue(true);
});

describe('session route', () => {
  it('rejects a profile id that is not a uuid', async () => {
    const response = await POST(new Request('http://localhost/api/session', {
      method: 'POST',
      body: JSON.stringify({ userId: 'browser' })
    }));
    expect(response.status).toBe(400);
    expect(openVisitSession).not.toHaveBeenCalled();
  });

  it('opens a session in the profile scope', async () => {
    resolveVisitorScope.mockResolvedValue({ scope: 'account', exists: true });
    openVisitSession.mockResolvedValue({
      sessionId: '22222222-2222-4222-8222-222222222222',
      scope: 'account',
      expiresAt: '2026-12-06T00:00:00.000Z',
      resumed: false
    });
    const response = await POST(new Request('http://localhost/api/session', {
      method: 'POST',
      body: JSON.stringify({ userId: USER, sessionId: '33333333-3333-4333-8333-333333333333' })
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ scope: 'account', resumed: false });
    expect(openVisitSession).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      profileId: USER,
      scope: 'account'
    }));
  });

  it('records a view only through the session store', async () => {
    const response = await POST(new Request('http://localhost/api/session', {
      method: 'POST',
      body: JSON.stringify({
        action: 'view',
        userId: USER,
        sessionId: '33333333-3333-4333-8333-333333333333',
        title: '星月夜',
        artist: 'ゴッホ'
      })
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(recordSessionView).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      profileId: USER,
      title: '星月夜',
      artist: 'ゴッホ'
    }));
    expect(openVisitSession).not.toHaveBeenCalled();
  });
});

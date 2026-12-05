import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import type { VisitorScope } from '@/lib/visitorMemory';
import { resolveVisitorScope } from '@/lib/visitorMemoryStore';
import {
  database,
  isUuid,
  openVisitSession,
  recordSessionView
} from '@/lib/visitorSession';

async function scopeFor(profileId: string): Promise<VisitorScope> {
  try {
    const resolved = await resolveVisitorScope(createServiceClient(), profileId);
    return resolved.exists ? resolved.scope : 'anonymous';
  } catch {
    return 'anonymous';
  }
}

/**
 * Issues or resumes the visit session, and records a work opened during it.
 * The id is only useful together with the same profile id.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const userId = typeof body?.userId === 'string' ? body.userId : '';
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
    if (!isUuid(userId)) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    const db = await database();
    const scope = await scopeFor(userId);

    if (body?.action === 'view') {
      const title = typeof body.title === 'string' ? body.title : '';
      const artist = typeof body.artist === 'string' ? body.artist : '';
      const ok = await recordSessionView(db, {
        sessionId,
        profileId: userId,
        title,
        artist
      });
      return NextResponse.json({ ok });
    }

    const opened = await openVisitSession(db, {
      profileId: userId,
      scope,
      sessionId
    });
    return NextResponse.json({
      sessionId: opened.sessionId,
      scope: opened.scope,
      expiresAt: opened.expiresAt,
      resumed: opened.resumed
    });
  } catch (error: unknown) {
    console.error('Session API Error:', error instanceof Error ? error.message : 'unavailable');
    return NextResponse.json({ error: 'Session store unavailable' }, { status: 500 });
  }
}

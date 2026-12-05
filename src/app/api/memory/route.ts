import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n';
import { formatMemoryPreface } from '@/lib/visitorMemory';
import { isUuid } from '@/lib/visitorSession';
import {
  extractInterests,
  loadInterestPhrases,
  storeInterests
} from '@/lib/visitorMemoryStore';

function localeOf(value: unknown): Locale {
  return typeof value === 'string' && isLocale(value) ? value : DEFAULT_LOCALE;
}

/** Interests for the preface. Raw questions are not returned. */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const userId = url.searchParams.get('userId') ?? '';
    if (!isUuid(userId)) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    const locale = localeOf(url.searchParams.get('locale'));
    const loaded = await loadInterestPhrases(createServiceClient(), userId);
    const interests = loaded?.interests ?? [];
    return NextResponse.json({
      scope: loaded?.scope ?? null,
      interests,
      preface: formatMemoryPreface(interests, locale)
    });
  } catch (error: unknown) {
    console.error('Memory read error:', error instanceof Error ? error.message : 'unavailable');
    return NextResponse.json({ scope: null, interests: [], preface: null });
  }
}

/**
 * Extracts interests from one answered question and stores the phrases.
 * Called after the answer is already on screen, so a failure is not an error
 * the visitor has to see.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const userId = typeof body?.userId === 'string' ? body.userId : '';
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const artist = typeof body?.artist === 'string' ? body.artist.trim() : '';
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    const answer = typeof body?.answer === 'string' ? body.answer.trim() : '';
    if (!isUuid(userId) || !title || !question || !answer) {
      return NextResponse.json({ error: 'userId, title, question and answer are required' }, { status: 400 });
    }

    const locale = localeOf(body?.locale);
    let interests: string[] = [];
    try {
      interests = await extractInterests({ title, artist, question, answer, locale });
    } catch {
      console.warn('Interest extraction skipped');
      return NextResponse.json({ stored: false, interests: [] });
    }

    if (interests.length === 0) {
      return NextResponse.json({ stored: false, interests: [] });
    }

    try {
      const kept = await storeInterests(createServiceClient(), userId, interests);
      return NextResponse.json({ stored: kept.length > 0, interests: kept });
    } catch {
      console.warn('Interest storage skipped');
      return NextResponse.json({ stored: false, interests: [] });
    }
  } catch (error: unknown) {
    console.error('Memory write error:', error instanceof Error ? error.message : 'unavailable');
    return NextResponse.json({ stored: false, interests: [] });
  }
}

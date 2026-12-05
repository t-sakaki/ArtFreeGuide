import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { recordPastQuestion } from '@/lib/pastQuestions';
import { DEFAULT_LOCALE, Locale, outputLanguageInstruction, isLocale } from '@/lib/i18n';
import { getLLMProvider, Message } from '@/lib/llm';
import { formatGraphConnectionsBlock } from '../../../lib/contextAssembly';
import { findHistoryGraphConnections } from '../../../lib/graph/queries';
import { isUuid, loadSessionPrompt, rememberSessionTurn } from '@/lib/visitorSession';

export async function POST(req: Request) {
  try {
    const {
      title,
      artist,
      question,
      context,
      mode,
      locale: rawLocale,
      recentHistory,
      sessionId: rawSessionId,
      userId: rawUserId
    } = await req.json();
    const deepDive = mode === 'deep_dive';
    const locale: Locale =
      typeof rawLocale === 'string' && isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

    if (typeof question !== 'string' || !question.trim()) {
      return NextResponse.json({ error: '質問が空です' }, { status: 400 });
    }
    if (typeof title !== 'string' || !title.trim()) {
      return NextResponse.json({ error: '作品が指定されていません' }, { status: 400 });
    }

    // GraphRAG: surface connections between this artwork and the visitor's recent history.
    let graphContext = '';
    if (Array.isArray(recentHistory) && recentHistory.length > 0) {
      try {
        const connections = await findHistoryGraphConnections(
          title,
          typeof artist === 'string' ? artist : undefined,
          recentHistory.filter(
            (h: unknown): h is { title: string; artist?: string } =>
              Boolean(h && typeof h === 'object' && typeof (h as { title?: unknown }).title === 'string')
          ),
          locale,
          3
        );
        graphContext = formatGraphConnectionsBlock(connections, locale);
      } catch {
        graphContext = '';
      }
    }

    const sessionId = typeof rawSessionId === 'string' ? rawSessionId : '';
    const userId = typeof rawUserId === 'string' ? rawUserId : '';
    // Same-visit context. Missing D1 or an expired id leaves the prompt as it was.
    const sessionBlock =
      isUuid(sessionId) && isUuid(userId) ? await loadSessionPrompt(sessionId, userId) : '';

    // The answer is spoken aloud straight after the guide, so it must sound like
    // the same curator: plain prose, no markdown, no JSON wrapper.
    const excerpt = typeof context === 'string' ? context.slice(0, 1200) : '';
    const conditions = deepDive
      ? `- 丁寧語の話し言葉で、エピソードを2〜3つ、合わせて300〜500文字程度で語ってください。
- すでに述べた基本情報は繰り返さず、知られざる裏話や美術史的な深掘りに絞ってください。`
      : `- 丁寧語の話し言葉で、3〜5文程度にまとめてください。
- 質問が作品と無関係な場合は、作品鑑賞に話を戻してください。`;

    const prompt = `あなたは美術館の音声ガイドを務めるキュレーターです。
鑑賞者から作品「${title}」${artist ? `（${artist}）` : ''}について質問を受けました。

質問: ${question.trim()}
${excerpt ? `\nこれまでの解説（参考）:\n${excerpt}\n` : ''}${sessionBlock ? `\n${sessionBlock}\n` : ''}${graphContext ? `\n${graphContext}\n※鑑賞者が最近見た作品とのつながりが話題に合う場合は、自然に一文触れてください。\n` : ''}
【回答の条件】
${conditions}
- 見出し・箇条書き・マークダウン記号・絵文字は使わないでください。
- JSON やコードブロックでは絶対に出力せず、考えた過程も書かないでください。
- 確実でないことは断定せず、「〜と考えられています」のように述べてください。
- 説明文そのものだけを出力してください。前置きや後書きは不要です。
- ${outputLanguageInstruction(locale)}`;

    const messages: Message[] = [{ role: 'user', content: prompt }];
    const provider = getLLMProvider('ask');
    const answer = await provider.generateResponse(messages);

    // Automated deep dives are not visitor questions. Store only answered asks.
    if (!deepDive && answer.trim()) {
      try {
        await recordPastQuestion(createServiceClient(), title, typeof artist === 'string' ? artist : '', question);
      } catch {
        // Missing Supabase configuration must not turn a successful answer into 500.
        console.warn('Past question service client unavailable');
      }
      // Same rule as the shared archive: only a real question is kept for this visit.
      if (isUuid(sessionId) && isUuid(userId)) {
        await rememberSessionTurn({
          sessionId,
          profileId: userId,
          title,
          artist: typeof artist === 'string' ? artist : '',
          question: question.trim(),
          answer: answer.trim()
        });
      }
    }

    return NextResponse.json({ answer: answer.trim() });
  } catch (error: any) {
    console.error('Ask API Route Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

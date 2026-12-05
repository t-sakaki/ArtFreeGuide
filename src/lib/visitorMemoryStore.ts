import type { SupabaseClient } from '@supabase/supabase-js';
import { parseEmbedding } from '@/lib/artworks';
import {
  ACTIVE_EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_PROVIDER,
  embedText
} from '@/lib/embeddings';
import { outputLanguageInstruction, type Locale } from '@/lib/i18n';
import { getLLMProvider } from '@/lib/llm';
import {
  MAX_STORED_INTERESTS,
  type VisitorScope,
  parseExtractedInterests,
  scopesVisibleTo
} from '@/lib/visitorMemory';

interface ProfileScopeRow {
  auth_user_id: string | null;
}

export interface ResolvedVisitor {
  scope: VisitorScope;
  exists: boolean;
}

/**
 * Anonymous when the profile has no Auth user, account when it does.
 * Missing profiles stay anonymous and are not written to (no row to attach to).
 */
export async function resolveVisitorScope(
  supabase: SupabaseClient,
  profileId: string
): Promise<ResolvedVisitor> {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('auth_user_id')
    .eq('id', profileId)
    .maybeSingle<ProfileScopeRow>();

  if (error || !data) return { scope: 'anonymous', exists: false };
  return { scope: data.auth_user_id ? 'account' : 'anonymous', exists: true };
}


export async function loadInterestPhrases(
  supabase: SupabaseClient,
  profileId: string
): Promise<{ scope: VisitorScope; interests: string[] } | null> {
  const resolved = await resolveVisitorScope(supabase, profileId);
  if (!resolved.exists) return null;

  const { data, error } = await supabase
    .from('visitor_memories')
    .select('interest, scope, created_at')
    .eq('profile_id', profileId)
    .in('scope', scopesVisibleTo(resolved.scope))
    .order('created_at', { ascending: false })
    .limit(MAX_STORED_INTERESTS);

  if (error || !data) return { scope: resolved.scope, interests: [] };

  const interests: string[] = [];
  for (const row of data) {
    if (typeof row.interest !== 'string') continue;
    const text = row.interest.trim();
    if (!text || interests.some(existing => existing.toLowerCase() === text.toLowerCase())) continue;
    interests.push(text);
  }
  return { scope: resolved.scope, interests };
}

/**
 * The interest vector is blended only when it was embedded by the model that
 * is active now. A provider switch leaves the phrases in place and skips the
 * vector instead of mixing two spaces.
 */
export async function loadInterestEmbedding(
  supabase: SupabaseClient,
  profileId: string
): Promise<number[] | null> {
  try {
    const resolved = await resolveVisitorScope(supabase, profileId);
    if (!resolved.exists) return null;

    const { data, error } = await supabase
      .from('visitor_interest_embeddings')
      .select('scope, embedding, provider, model')
      .eq('profile_id', profileId)
      .in('scope', scopesVisibleTo(resolved.scope));

    if (error || !data?.length) return null;

    const ordered = [...data].sort((a, b) => {
      if (a.scope === resolved.scope) return -1;
      if (b.scope === resolved.scope) return 1;
      return 0;
    });

    for (const row of ordered) {
      if (row.provider !== EMBEDDING_PROVIDER || row.model !== ACTIVE_EMBEDDING_MODEL) continue;
      const vector = parseEmbedding(row.embedding);
      if (vector && vector.length === EMBEDDING_DIMENSIONS) return vector;
    }
    return null;
  } catch {
    return null;
  }
}

async function refreshInterestEmbedding(
  supabase: SupabaseClient,
  profileId: string,
  scope: VisitorScope,
  interests: string[]
): Promise<void> {
  if (interests.length === 0) {
    await supabase
      .from('visitor_interest_embeddings')
      .delete()
      .eq('profile_id', profileId)
      .eq('scope', scope);
    return;
  }

  const embedding = await embedText(interests.join('。'), 'passage');
  const { error } = await supabase.from('visitor_interest_embeddings').upsert(
    {
      profile_id: profileId,
      scope,
      embedding,
      provider: EMBEDDING_PROVIDER,
      model: ACTIVE_EMBEDDING_MODEL,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'profile_id,scope' }
  );
  if (error) throw new Error(error.message);
}

/**
 * Saves phrases for this profile's scope and refreshes that scope's vector
 * with the current embedding model. Returns the phrases kept for that scope.
 */
export async function storeInterests(
  supabase: SupabaseClient,
  profileId: string,
  interests: string[]
): Promise<string[]> {
  const resolved = await resolveVisitorScope(supabase, profileId);
  if (!resolved.exists || interests.length === 0) return [];

  const now = new Date().toISOString();
  for (const interest of interests) {
    const { error } = await supabase.from('visitor_memories').upsert(
      { profile_id: profileId, scope: resolved.scope, interest, created_at: now },
      { onConflict: 'profile_id,scope,interest' }
    );
    if (error) throw new Error(error.message);
  }

  const { data, error } = await supabase
    .from('visitor_memories')
    .select('id, interest')
    .eq('profile_id', profileId)
    .eq('scope', resolved.scope)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  const rows = data ?? [];
  const extra = rows.slice(MAX_STORED_INTERESTS);
  if (extra.length > 0) {
    await supabase
      .from('visitor_memories')
      .delete()
      .in(
        'id',
        extra.map(row => row.id)
      );
  }

  const kept = rows
    .slice(0, MAX_STORED_INTERESTS)
    .map(row => row.interest)
    .filter((interest): interest is string => typeof interest === 'string')
    .reverse();

  try {
    const { data: visibleRows, error: visibleError } = await supabase
      .from('visitor_memories')
      .select('interest')
      .eq('profile_id', profileId)
      .in('scope', scopesVisibleTo(resolved.scope))
      .order('created_at', { ascending: true });
    if (visibleError) throw new Error(visibleError.message);
    const phrases: string[] = [];
    for (const row of visibleRows ?? []) {
      if (typeof row.interest !== 'string') continue;
      const text = row.interest.trim();
      if (!text || phrases.some(existing => existing.toLowerCase() === text.toLowerCase())) continue;
      phrases.push(text);
    }
    await refreshInterestEmbedding(supabase, profileId, resolved.scope, phrases);
  } catch {
    // Phrases still drive the preface. A failed embed must not drop them,
    // and must not leave a vector from a different model in the blend.
    console.warn('Interest embedding was not refreshed');
  }

  return kept;
}

/** Same ask-task provider the question endpoint already uses. */
export async function extractInterests(input: {
  title: string;
  artist: string;
  question: string;
  answer: string;
  locale: Locale;
}): Promise<string[]> {
  const provider = getLLMProvider('ask');
  const raw = await provider.generateResponse([
    {
      role: 'user',
      content: `鑑賞者の発言から、作品鑑賞上の関心を最大3つ抽出してください。
作品名と作者名そのものは関心にしないでください。
氏名、連絡先、住所のような個人を特定する情報は出さないでください。
関心が読み取れなければ空の配列にしてください。
JSON 配列以外は出力しないでください。各要素は40文字以内の名詞句です。
${outputLanguageInstruction(input.locale)}

作品: ${input.title}${input.artist ? `（${input.artist}）` : ''}
質問: ${input.question}
回答: ${input.answer}`
    }
  ]);
  return parseExtractedInterests(raw, { title: input.title, artist: input.artist });
}

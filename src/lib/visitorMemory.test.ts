import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  blendRecommendationQuery,
  formatMemoryPreface,
  parseExtractedInterests,
  scopesVisibleTo
} from './visitorMemory';

describe('interest scope', () => {
  it('lets an account read its own earlier anonymous phrases and keeps anonymous reads private', () => {
    expect(scopesVisibleTo('anonymous')).toEqual(['anonymous']);
    expect(scopesVisibleTo('account')).toEqual(['account', 'anonymous']);
  });

  it('does not alter existing Supabase tables', () => {
    const sql = readFileSync(
      new URL('../../supabase/migrations/010_visitor_memories.sql', import.meta.url),
      'utf8'
    );
    expect(sql).toContain('create table if not exists public.visitor_memories');
    expect(sql).toContain('create table if not exists public.visitor_interest_embeddings');
    expect(sql.toLowerCase()).not.toContain('alter table public.user_profiles');
    expect(sql.toLowerCase()).not.toContain('alter table public.artworks');
    expect(sql.toLowerCase()).not.toContain('alter table public.artwork_questions');
  });
});

describe('parseExtractedInterests', () => {
  it('keeps short phrases and drops the work itself, duplicates, and contact details', () => {
    const raw = `考えました。
["光の表現", "星月夜", "ゴッホ", "光の表現", "メールは a@b.c まで", "https://example.com", "${'あ'.repeat(41)}", "筆触"]`;
    expect(parseExtractedInterests(raw, { title: '星月夜', artist: 'ゴッホ' })).toEqual(['光の表現', '筆触']);
  });

  it('returns nothing when the model does not produce a list', () => {
    expect(parseExtractedInterests('関心は見つかりませんでした。', { title: '星月夜' })).toEqual([]);
    expect(parseExtractedInterests('{"interest":"光"}', {})).toEqual([]);
  });
});

describe('blendRecommendationQuery', () => {
  const artwork = [1, 0];
  const preference = [0, 1];
  const interest = [1, 1];

  it('matches the previous artwork and taste weights when there is no interest vector', () => {
    expect(blendRecommendationQuery(artwork, preference, null)).toEqual({
      vector: [0.6, 0.4],
      basis: 'blend',
      memoryApplied: false
    });
    expect(blendRecommendationQuery(artwork, null, null)).toEqual({
      vector: [1, 0],
      basis: 'artwork',
      memoryApplied: false
    });
    expect(blendRecommendationQuery(null, preference, null)).toEqual({
      vector: [0, 1],
      basis: 'taste',
      memoryApplied: false
    });
  });

  it('mixes a same-sized interest vector and ignores a vector from another space', () => {
    expect(blendRecommendationQuery(artwork, preference, interest)).toEqual({
      vector: [0.75, 0.4],
      basis: 'blend',
      memoryApplied: true
    });
    expect(blendRecommendationQuery(artwork, preference, [1])).toEqual({
      vector: [0.6, 0.4],
      basis: 'blend',
      memoryApplied: false
    });
    expect(blendRecommendationQuery(null, preference, interest).memoryApplied).toBe(true);
    expect(blendRecommendationQuery(null, null, interest)).toMatchObject({
      basis: 'taste',
      memoryApplied: true,
      vector: [1, 1]
    });
  });
});

describe('formatMemoryPreface', () => {
  it('writes a short note in the visitor language and stays quiet without interests', () => {
    expect(formatMemoryPreface([], 'ja')).toBeNull();
    expect(formatMemoryPreface(['光の表現', '光の表現', '宗教的象徴'], 'ja')).toBe(
      'これまでのご関心（光の表現、宗教的象徴）を踏まえてご案内します。'
    );
    expect(formatMemoryPreface(['light', 'symbol'], 'en')).toBe(
      'Picking up your earlier interests (light, symbol).'
    );
  });
});

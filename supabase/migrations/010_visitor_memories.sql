-- Long-term visitor interests extracted from a conversation (issue #191).
-- New tables only. user_profiles, preference embeddings, and artwork_questions
-- are not altered. Interest vectors live in their own table so the existing
-- preference_embedding / preference_embedding_nv columns stay a pure taste
-- vector built from listens.
--
-- scope separates memory:
--   anonymous — the device profile (user_profiles.id with no auth_user_id)
--   account   — the profile claimed by a Supabase Auth user
-- An anonymous read never selects account rows. Service role only.

create table if not exists public.visitor_memories (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.user_profiles (id) on delete cascade,
  scope text not null check (scope in ('anonymous', 'account')),
  interest text not null check (char_length(interest) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (profile_id, scope, interest)
);

create index if not exists visitor_memories_profile_idx
  on public.visitor_memories (profile_id, scope, created_at desc);

-- One vector per profile and scope, produced by the active embedding model
-- (same dimensions and provider as the catalogue). provider + model are stored
-- so a later provider switch cannot blend an incompatible vector.
create table if not exists public.visitor_interest_embeddings (
  profile_id uuid not null references public.user_profiles (id) on delete cascade,
  scope text not null check (scope in ('anonymous', 'account')),
  embedding vector(1024),
  provider text not null,
  model text not null,
  updated_at timestamptz not null default now(),
  primary key (profile_id, scope)
);

alter table public.visitor_memories enable row level security;
alter table public.visitor_interest_embeddings enable row level security;

revoke all on public.visitor_memories from anon, authenticated;
revoke all on public.visitor_interest_embeddings from anon, authenticated;

grant select, insert, update, delete on public.visitor_memories to service_role;
grant select, insert, update, delete on public.visitor_interest_embeddings to service_role;

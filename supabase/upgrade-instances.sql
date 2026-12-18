-- Kør én gang i Supabase → SQL Editor: flere quizzer i samme database (din quiz + chefens).
-- Ufarlig at køre igen. Eksisterende spil hører til din quiz ('main').

-- Several quizzes in one Supabase project: every game belongs to a quiz instance
-- (NEXT_PUBLIC_QUIZ_INSTANCE on the Vercel deployment; the original quiz is 'main').
-- Existing games become 'main'. A new game only ends the running game of its own instance.
alter table public.games add column if not exists instance text not null default 'main';
create index if not exists games_instance_active_idx on public.games (instance, active);

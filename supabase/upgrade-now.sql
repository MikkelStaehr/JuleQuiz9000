-- Kør én gang i Supabase → SQL Editor: ny svartype "choice" (svarmuligheder A–D)

-- New answer type "choice": 2–4 answer options (A–D), optionally with a country flag. Answer value = {choice: index}.
-- Only the allowed answer types in game_state change; answers/scores need nothing new.

do $$
declare c text;
begin
  -- drop the existing answer_type check, whatever it is called
  for c in select conname from pg_constraint
           where conrelid = 'public.game_state'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%answer_type%'
  loop
    execute format('alter table public.game_state drop constraint %I', c);
  end loop;
end $$;
alter table public.game_state add constraint game_state_answer_type_check
  check (answer_type in ('draw', 'geo', 'true-false', 'choice'));

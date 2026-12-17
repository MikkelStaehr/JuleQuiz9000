-- Kør én gang i Supabase → SQL Editor: ny fase "lobby" (venteskærm med QR-kode, før quizzen startes)

-- New phase "lobby": a new game waits on a check-in screen (QR code, teams joining) until the quizmaster starts it.
-- Only the allowed phases in game_state change.

do $$
declare c text;
begin
  -- drop the existing phase check, whatever it is called
  for c in select conname from pg_constraint
           where conrelid = 'public.game_state'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%phase%'
  loop
    execute format('alter table public.game_state drop constraint %I', c);
  end loop;
end $$;
alter table public.game_state add constraint game_state_phase_check
  check (phase in ('lobby', 'idle', 'question', 'countdown', 'locked', 'reveal', 'scoreboard', 'finished'));

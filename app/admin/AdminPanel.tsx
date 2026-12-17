"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RoundLabel, Wordmark } from "@/components/Brand";
import { Flag } from "@/components/Flag";
import { TimerRing } from "@/components/TimerRing";
import { inCountry } from "@/lib/countries";
import { META } from "@/lib/answerTypes/meta";
import { REGISTRY } from "@/lib/answerTypes/registry";
import type { Question, ScoreResult } from "@/lib/answerTypes/types";
import { serverNow, useClockSync } from "@/lib/clock";
import { standings, useActiveGame, useGame } from "@/lib/useGame";
import { multiplierLabel, signed, teamColor, type AnswerValue, type Game, type Phase, type TeamWithCode } from "@/lib/types";
import * as A from "./actions";
import { demoAnswer } from "./demo";

const PHASE_LABEL: Record<Phase, string> = {
  lobby: "Venter på hold",
  idle: "Klar",
  question: "Spørgsmål vises",
  countdown: "Timer kører",
  locked: "Låst",
  reveal: "Svar vises",
  scoreboard: "Scoreboard",
  finished: "Slut",
};

type Act = (fn: () => Promise<{ ok: boolean; error?: string }>) => void;

export function AdminPanel({ quiz, initialGame, teamCodes }: { quiz: Question[]; initialGame: Game | null; teamCodes: TeamWithCode[] }) {
  useClockSync();
  const router = useRouter();
  const { game: liveGame, loaded } = useActiveGame();
  const game = loaded ? liveGame : initialGame;
  const gameId = game?.id ?? null;
  const { state, teams, answers, scores, allScores, totals, scoreFor, connected } = useGame(gameId);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (gameId && teamCodes[0]?.game_id !== gameId) router.refresh();
  }, [gameId, teamCodes, router]);
  const codeById = useMemo(() => new Map(teamCodes.map((t) => [t.id, t.join_code])), [teamCodes]);

  const act: Act = useCallback(
    (fn) =>
      startTransition(async () => {
        setError(null);
        const r = await fn();
        if (!r.ok) setError(r.error ?? "Ukendt fejl");
      }),
    [],
  );

  const qKey = state?.question_key ?? "";
  const q = quiz.find((x) => x.key === qKey) ?? null;
  const qi = q ? quiz.indexOf(q) : -1;
  const phase = state?.phase ?? "idle";
  const joined = teams.filter((t) => t.name);

  // ── live answer values (server-side read; clients can't see them) ──
  const [live, setLive] = useState<{ key: string; rows: AnswerValue[] }>({ key: "", rows: [] });
  const answersSig = answers.map((a) => `${a.team_id}@${a.submitted_at}`).join("|");
  const [liveTick, setLiveTick] = useState(0);
  const loadLive = () => setLiveTick((n) => n + 1);
  useEffect(() => {
    if (!gameId) return;
    let cancelled = false;
    const id = setTimeout(async () => {
      const r = await A.getLiveAnswers(gameId);
      if (!cancelled && r.ok) setLive({ key: qKey, rows: r.data ?? [] });
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [gameId, qKey, answersSig, phase, state?.updated_at, liveTick]);
  const liveRows = live.key === qKey ? live.rows : [];

  // ── auto-lock when the timer runs out ──
  const lockedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!gameId || phase !== "countdown" || !state?.timer_ends_at) return;
    const tag = `${qKey}@${state.timer_ends_at}`;
    const ms = Date.parse(state.timer_ends_at) - serverNow();
    const id = setTimeout(() => {
      if (lockedFor.current === tag) return;
      lockedFor.current = tag;
      A.lockNow(gameId);
    }, Math.max(0, ms + 150));
    return () => clearTimeout(id);
  }, [gameId, phase, state?.timer_ends_at, qKey]);

  // ── flow: autopilot + "spring prøverunder over" (both remembered in this browser) ──
  const [autopilot, setAutopilot] = usePersistedFlag("xmasquiz-autopilot", true);
  const [skipPractice, setSkipPractice] = usePersistedFlag("xmasquiz-skip-practice", false);
  const [startedHere, setStartedHere] = useState(false);
  const step = state?.reveal_step ?? 0;
  const steps = q && phase === "reveal" ? META[q.answerType].revealSteps(state?.reveal_payload ?? null) : 1;
  const followQ = qi >= 0 ? following(quiz, qi, skipPractice) : null;
  const firstReal = quiz.find((x) => !x.practice) ?? null;
  // the game hasn't begun: the lobby (check-in screen with the QR code) – or, for a game created before the lobby
  // existed, still idle on the first question with nothing scored
  const notStarted =
    phase === "lobby" || (!!q && phase === "idle" && !startedHere && allScores.length === 0 && (qi === 0 || q.key === firstReal?.key));
  const joinedCount = teams.filter((t) => t.name).length;
  const allLockedNow =
    phase === "countdown" && joinedCount > 0 && teams.filter((t) => t.name).every((t) => answers.some((a) => a.team_id === t.id && a.locked_at));
  const media = !!q && (q.mediaType === "audio" || q.mediaType === "video");
  // draw/closest: drawings that still need a read value (or "ugyldig") before the ranking is complete
  const unread =
    q?.answerType === "draw" && q.scoring === "closest" && phase === "locked"
      ? liveRows.filter((a) => {
          const j = (a.judgment ?? {}) as { read?: unknown; invalid?: boolean };
          return (a.value as { path?: string } | null)?.path && !j.invalid && typeof j.read !== "number";
        }).length
      : 0;
  const lastOfRound = !!q && !q.practice && (!followQ || followQ.round !== q.round);

  /** Why the autopilot waits for the quizmaster (null = it doesn't). */
  const hold: string | null = !q
    ? "Spørgsmålet findes ikke i quizzen – brug “Hop til”"
    : notStarted
      ? "Tryk start, når holdene er tjekket ind"
      : phase === "question" && media
        ? "Afspil lyden/videoen – tryk så “Start timer”"
        : phase === "locked" && q.answerType === "draw"
          ? "Bedøm tegningerne – tryk så “Vis svar”"
          : phase === "finished"
            ? "Quizzen er slut"
            : null;

  /** How long the autopilot lets the current screen stand before it moves on (null = it waits for something else). */
  const autoDelay = ((): number | null => {
    if (!q || hold) return null;
    switch (phase) {
      case "idle":
        return q.index === 1 ? AUTO_MS.roundIntro : AUTO_MS.intro; // a new round gets its intro screen
      case "question":
        return AUTO_MS.intro;
      case "countdown":
        return allLockedNow ? AUTO_MS.allLocked : null; // otherwise the auto-lock at 0 takes it
      case "locked":
        return AUTO_MS.locked;
      case "reveal": {
        if (step < steps) {
          const drawCount = Number(state?.reveal_payload?.drawCount ?? 0);
          return q.answerType === "draw" && step >= 2 && step <= drawCount + 1 ? AUTO_MS.drawing : AUTO_MS.step;
        }
        // the last step gets extra reading time for an explanation (≈ 55 ms per character)
        return AUTO_MS.last + (q.explanation ? Math.min(14_000, q.explanation.length * 55) : 0);
      }
      case "scoreboard":
        return lastOfRound ? AUTO_MS.roundBoard : AUTO_MS.board;
      default:
        return null;
    }
  })();

  /** The one next thing to do – the big button and the autopilot both call this. */
  const advanceNow = (auto = false) => {
    if (!gameId || !q) return;
    if (phase === "idle" && media) return act(() => A.showQuestion(gameId)); // media: show it, the quizmaster plays it
    if (!auto && phase === "locked" && unread > 0 && !window.confirm(`${unread} tegning(er) er ikke aflæst endnu – ranglisten bliver ufuldstændig. Vis svar alligevel?`))
      return;
    act(() => A.advance(gameId, { key: qKey, phase, step }, skipPractice));
  };
  const advanceRef = useRef(advanceNow);
  useEffect(() => {
    advanceRef.current = advanceNow;
  });
  const autoKey = `${qKey}|${phase}|${step}|${allLockedNow}`;
  useEffect(() => {
    if (!autopilot || autoDelay === null) return;
    const id = setTimeout(() => advanceRef.current(true), autoDelay);
    return () => clearTimeout(id);
    // autoKey: a new screen (question, phase, reveal step, "all locked") restarts the wait
  }, [autopilot, autoKey, autoDelay]);

  const start = (skip: boolean) => {
    if (!gameId) return;
    setSkipPractice(skip);
    setStartedHere(true);
    act(() => A.startQuiz(gameId, skip));
  };

  const demoDone = useRef(new Set<string>());
  const demoCount = teams.filter((t) => t.is_demo).length;
  useEffect(() => {
    if (!demoCount || !gameId || !state || !q) return;
    if (phase !== "countdown" && phase !== "locked") return;
    const demoTeams = teams.filter((t) => t.is_demo);
    const left = state.timer_ends_at ? Math.max(0, Date.parse(state.timer_ends_at) - serverNow()) : 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const send = (teamIdx: number, tag: string) => {
      const t = demoTeams[teamIdx];
      const skill = [0.85, 0.6, 0.4, 0.2][teamIdx % 4];
      const d = demoAnswer(q, skill);
      A.demoSubmit(gameId, t.id, d.value, d.wager, d.png ?? null).then((r) => {
        if (!r.ok) {
          demoDone.current.delete(tag);
          setError(`Demo: ${r.error}`);
        }
      });
    };
    demoTeams.forEach((t, i) => {
      const tag = `${qKey}:${t.id}`;
      if (demoDone.current.has(tag)) return;
      // drawings are uploaded at lock; the others answer during the countdown
      if (REGISTRY[q.answerType].submitOnLock && phase !== "locked") return;
      const delay = phase === "locked" ? 300 + i * 400 : left * rand(0.15, 0.75);
      timers.push(
        setTimeout(() => {
          if (demoDone.current.has(tag)) return;
          demoDone.current.add(tag);
          send(i, tag);
          // one team changes its answer later ("last value wins")
          if (i === 1 && phase === "countdown" && !REGISTRY[q.answerType].submitOnLock)
            timers.push(setTimeout(() => send(i, tag), left * 0.15));
        }, delay),
      );
    });
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoCount, gameId, phase, qKey, teams.length, state?.timer_ends_at]);

  if (!game) return <Setup act={act} pending={pending} error={error} />;

  const answeredIds = new Set(answers.map((a) => a.team_id));
  const lockedIds = new Set(answers.filter((a) => a.locked_at).map((a) => a.team_id));
  const AdminView = q ? REGISTRY[q.answerType].AdminView : null;

  // "Start runde 2: …" / "Næste spørgsmål (3/7)" / "Afslut quizzen"
  const nextLabel = !followQ
    ? "Afslut quizzen"
    : followQ.index === 1 && (followQ.round !== q?.round || followQ.practice !== q?.practice || followQ.roundTitle !== q?.roundTitle)
      ? followQ.practice
        ? `Start prøverunde: ${followQ.roundTitle}`
        : `Start runde ${followQ.round}: ${followQ.roundTitle}`
      : `Næste spørgsmål (${followQ.index}/${followQ.roundSize})`;
  const primaryLabel: Record<Phase, string> = {
    lobby: "▶ Start quizzen",
    idle: media ? "Vis spørgsmål" : "▶ Start spørgsmålet",
    question: "▶ Start timer",
    countdown: "🔒 Lås svarene nu",
    locked: "Vis svar",
    reveal: step < steps ? `Næste trin (${step + 1}/${steps})` : q?.practice ? nextLabel : "Vis stillingen",
    scoreboard: nextLabel,
    finished: "",
  };
  // the blocks of the quiz as they are played: practice rounds and real rounds, in order
  const blocks = roundBlocks(quiz);

  return (
    <main className="mx-auto max-w-[1500px] p-4 sm:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <Wordmark size="sm" />
          <span className="rounded-full border border-gold/30 px-3 py-1 text-xs text-gold-soft">{game.is_demo ? "DEMO-MODE" : demoCount ? `Live · ${demoCount} demo-hold` : "Live"}</span>
          <span className="flex items-center gap-1.5 text-xs text-cream/60">
            <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-400" : "animate-pulse bg-alarm"}`} />
            {connected ? "Realtime forbundet" : "Forbinder…"}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-ghost" href="/admin/quiz">✎ Rediger quiz</a>
          <a className="btn btn-ghost" href="/display" target="_blank" rel="noreferrer">Storskærm ↗</a>
          <a className="btn btn-ghost" href="/play" target="_blank" rel="noreferrer">Hold-skærm ↗</a>
          <button className="btn btn-ghost" onClick={() => A.logout()}>Log ud</button>
        </div>
      </header>

      {error && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-alarm/40 bg-alarm/10 px-4 py-3 text-sm text-[#ffc9ca]">
          {error}
          <button onClick={() => setError(null)} className="text-xs underline">luk</button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
        {/* ───────── left: question + controls ───────── */}
        <section className="space-y-5">
          <div className="card-dark p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              {state && (
                <RoundLabel round={state.current_round} totalRounds={state.total_rounds} index={state.current_index} roundSize={state.round_size} className="text-xs" />
              )}
              <span className="rounded-full bg-gold/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-gold">
                {PHASE_LABEL[phase]}
                {phase === "reveal" && ` · trin ${step}/${steps}`}
              </span>
            </div>
            {phase === "finished" ? (
              <p className="py-8 text-center font-display text-4xl">Quizzen er slut 🎄</p>
            ) : q ? (
              <div className="flex gap-5">
                <div className="min-w-0 flex-1 space-y-3">
                  <p className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-widest text-cream/50">
                    {q.roundTitle} · {META[q.answerType].label}
                    {q.scoring && ` (${q.scoring})`}
                    {q.pointMultiplier > 1 && (
                      <span className="rounded-full bg-gold px-2 py-0.5 font-bold text-ink">{multiplierLabel(q.pointMultiplier)}</span>
                    )}
                  </p>
                  {q.country && (
                    <p className="flex items-center gap-2 text-sm font-semibold text-gold-soft">
                      <Flag code={q.country} className="h-5" /> {inCountry(q.country)}
                    </p>
                  )}
                  <p className="font-display text-3xl leading-tight">{q.text}</p>
                  <div className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-gold">Facit · kun quizmaster</p>
                    <p className="mt-1 text-xl font-semibold text-gold-soft">{META[q.answerType].answerText(q)}</p>
                    {q.explanation && <p className="mt-2 text-sm leading-snug text-cream/80">{q.explanation}</p>}
                    {q.source && <p className="mt-1 text-xs text-cream/50">Kilde: {q.source}</p>}
                  </div>
                  <p className="text-xs text-cream/50">
                    Timer {q.timerSeconds} s · {pointsRule(q)}
                  </p>
                </div>
                {phase === "countdown" || phase === "locked" ? (
                  <TimerRing endsAt={state!.timer_ends_at} totalSeconds={state!.timer_seconds} size="130px" />
                ) : (
                  q.mediaType === "image" &&
                  q.mediaUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={q.mediaUrl} alt="" className="h-32 w-44 rounded-lg object-contain ring-1 ring-gold/20" />
                  )
                )}
              </div>
            ) : (
              <p className="text-cream/60">Spørgsmål “{qKey}” findes ikke i quiz.json</p>
            )}
          </div>

          {notStarted ? (
            <div className="card-dark space-y-4 p-5">
              <div>
                <h2 className="font-display text-2xl">Klar til at starte?</h2>
                <p className="text-sm text-cream/60">
                  {joinedCount} hold er tjekket ind. Storskærmen viser velkomst og QR-kode, indtil du starter quizzen. Herefter kører den af sig selv – du kan altid
                  holde pause eller springe videre.
                </p>
              </div>
              <div className={`grid gap-3 ${quiz[0]?.practice ? "sm:grid-cols-2" : ""}`}>
                {quiz[0]?.practice && (
                  <button className="btn btn-gold h-auto flex-col py-4 text-lg" disabled={pending} onClick={() => start(false)}>
                    ▶ Start med prøverunde
                    <span className="text-xs font-normal opacity-70">{quiz[0].roundTitle} – og de andre prøverunder undervejs</span>
                  </button>
                )}
                <button
                  className={`btn h-auto flex-col py-4 text-lg ${quiz[0]?.practice ? "btn-ghost" : "btn-gold"}`}
                  disabled={pending || !firstReal}
                  onClick={() => start(true)}
                >
                  ▶ Start runde 1
                  <span className="text-xs font-normal opacity-70">
                    {firstReal?.roundTitle}
                    {quiz.some((x) => x.practice) && " – uden prøverunder"}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            phase !== "finished" && (
              <div className="card-dark space-y-4 p-5">
                <button className="btn btn-gold h-16 w-full text-lg" disabled={pending || !q} onClick={() => advanceNow()}>
                  {primaryLabel[phase]}
                </button>

                {/* what happens next */}
                <div className="flex items-center gap-3 text-sm">
                  {autopilot ? (
                    hold ? (
                      <span className="rounded-full bg-gold/15 px-3 py-1 text-gold">⏸ {hold}</span>
                    ) : autoDelay !== null ? (
                      <span className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="shrink-0 text-cream/70">Autopilot → {primaryLabel[phase]}</span>
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-pine-950">
                          <span key={autoKey} className="autopilot-bar block h-full bg-gold" style={{ animationDuration: `${autoDelay}ms` }} />
                        </span>
                      </span>
                    ) : (
                      <span className="text-cream/70">Autopilot: låser, når tiden er gået eller alle hold har låst</span>
                    )
                  ) : (
                    <span className="text-cream/50">Autopilot er sat på pause – du trykker selv videre</span>
                  )}
                  <button className="btn btn-ghost ml-auto shrink-0 px-3 py-1.5 text-xs" onClick={() => setAutopilot(!autopilot)}>
                    {autopilot ? "⏸ Pause" : "▶ Slå autopilot til"}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-gold/15 pt-4">
                  <button
                    className="btn btn-ghost"
                    disabled={pending}
                    onClick={() => {
                      if (phase === "countdown" && !window.confirm("Timeren kører – spring spørgsmålet over alligevel?")) return;
                      act(() => A.next(game.id, skipPractice));
                    }}
                  >
                    ⏭ Spring til næste spørgsmål
                  </button>
                  {phase === "countdown" && (
                    <button className="btn btn-ghost" disabled={pending} onClick={() => act(() => A.lockNow(game.id))}>
                      🔒 Lås nu
                    </button>
                  )}
                  {(phase === "idle" || phase === "question") && !media && (
                    <button className="btn btn-ghost" disabled={pending || phase === "question"} onClick={() => act(() => A.showQuestion(game.id))}>
                      Vis spørgsmålet uden timer
                    </button>
                  )}
                  <button className="btn btn-ghost" disabled={pending || phase === "countdown" || phase === "scoreboard"} onClick={() => act(() => A.showScoreboard(game.id))}>
                    Vis stillingen
                  </button>
                </div>
                {state && (state.media_type === "audio" || state.media_type === "video") && <MediaControls gameId={game.id} state={state} act={act} />}
              </div>
            )
          )}

          {followQ && !notStarted && phase !== "finished" && (
            <div className="card-dark p-5 text-sm">
              <p className="mb-1 text-xs uppercase tracking-widest text-cream/50">
                Derefter · {roundTag(followQ)} S{followQ.index} {(followQ.round !== q?.round || followQ.roundTitle !== q?.roundTitle) && `· ${followQ.roundTitle}`}
              </p>
              <p className="text-cream/90">
                {followQ.country && <Flag code={followQ.country} className="mr-2 h-4 align-[-2px]" />}
                {followQ.text}
              </p>
              <p className="mt-1 text-gold/80">Facit: {META[followQ.answerType].answerText(followQ)}</p>
            </div>
          )}

          <div className="card-dark space-y-3 p-5 text-sm">
            <p className="text-xs uppercase tracking-widest text-cream/50">Hop til runde</p>
            <div className="flex flex-wrap gap-2">
              {blocks.map((b) => {
                const here = !!q && b.questions.some((x) => x.key === q.key);
                const skipped = b.practice && skipPractice;
                return (
                  <button
                    key={b.questions[0].key}
                    className={`rounded-full border px-3 py-1.5 text-xs transition ${
                      here ? "border-gold bg-gold font-semibold text-ink" : "border-gold/25 text-cream/80 hover:border-gold/60"
                    } ${skipped && !here ? "opacity-40" : ""}`}
                    disabled={pending}
                    title={skipped ? "Prøverunder springes over i dette spil" : undefined}
                    onClick={() => {
                      if (phase === "countdown" && !window.confirm("Timeren kører – hop alligevel?")) return;
                      act(() => A.gotoQuestion(game.id, b.questions[0].key));
                    }}
                  >
                    {b.practice ? "Prøve" : `R${b.round}`} · {b.title}
                  </button>
                );
              })}
            </div>
            <details className="group">
              <summary className="cursor-pointer select-none text-xs text-cream/50 hover:text-cream/80">Mere: hop til et bestemt spørgsmål, prøverunder, ryd svar, afslut</summary>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <select
                  className="field w-auto max-w-full py-2"
                  value={qKey}
                  onChange={(e) => act(() => A.gotoQuestion(game.id, e.target.value))}
                  disabled={pending || phase === "countdown"}
                >
                  {blocks.map((b) => (
                    <optgroup key={b.questions[0].key} label={`${b.practice ? "Prøverunde" : `Runde ${b.round}`} · ${b.title}`}>
                      {b.questions.map((x) => (
                        <option key={x.key} value={x.key}>
                          S{x.index} – {x.text.slice(0, 60)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" className="h-4 w-4 accent-[#d9b97a]" checked={skipPractice} onChange={(e) => setSkipPractice(e.target.checked)} />
                  Spring prøverunder over
                </label>
                <button
                  className="btn btn-ghost"
                  disabled={pending || phase === "countdown"}
                  onClick={() => {
                    if (!window.confirm("Slet alle svar (og beregnede point) for dette spørgsmål?")) return;
                    demoDone.current.clear();
                    act(() => A.clearAnswers(game.id));
                  }}
                >
                  Ryd svar for spørgsmålet
                </button>
                <button
                  className="btn btn-danger ml-auto"
                  disabled={pending}
                  onClick={() => window.confirm("Afslut spillet? Storskærm og hold kobles af.") && act(() => A.endGame(game.id))}
                >
                  Afslut spil
                </button>
              </div>
            </details>
          </div>
        </section>

        {/* ───────── right: teams, live answers, points ───────── */}
        <section className="space-y-5">
          <TeamsPanel
            gameId={game.id}
            teams={teams}
            codeById={codeById}
            answeredIds={answeredIds}
            lockedIds={lockedIds}
            totals={totals}
            act={act}
            pending={pending}
          />

          {q && AdminView && (
            <div className="card-dark p-5">
              <h2 className="mb-3 font-display text-2xl">Svar · live</h2>
              <AdminView
                q={q}
                teams={joined}
                answers={liveRows}
                scoreFor={(id) => scoreFor(id, qKey)}
                pending={false}
                onJudge={async (teamId, j) => {
                  // optimistic: the field already shows the value; save in the background without locking the panel
                  setLive((cur) => ({
                    ...cur,
                    rows: cur.rows.map((r) => (r.team_id === teamId ? { ...r, judgment: { ...(r.judgment ?? {}), ...j } } : r)),
                  }));
                  const r = await A.judgeAnswer(game.id, teamId, j);
                  if (!r.ok) setError(r.error);
                  loadLive();
                }}
              />
            </div>
          )}

          {q && <PointsPanel q={q} gameId={game.id} teams={joined} scoreFor={(id) => scoreFor(id, qKey)} totals={totals} act={act} pending={pending} />}

          <ScoreMatrix
            quiz={quiz}
            upto={qi}
            teams={joined}
            scores={scores}
            totals={totals}
            onSet={(teamId, key, p) => act(() => A.setScore(game.id, teamId, key, p))}
          />

          <div className="card-dark p-5 text-sm">
            <h2 className="mb-2 font-display text-2xl">Stilling</h2>
            <ol className="space-y-1">
              {standings(teams, scores, state?.current_round).map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span className="tabular w-6 font-bold text-gold">{s.rank}</span>
                  <span className="flex-1 truncate">{s.name}</span>
                  <span className="tabular font-semibold">{s.total} p</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>
    </main>
  );
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** "R3" – or "Prøve" for practice questions */
const roundTag = (x: Question) => (x.practice ? "Prøve" : `R${x.round}`);

/**
 * Autopilot timing (ms): intro before a question (a new round's intro stands longer) · all teams locked → lock ·
 * locked → reveal · per drawing shown one at a time · other reveal steps · last step before the standings ·
 * standings after a question / after the last question of a round (the round winner is celebrated).
 */
const AUTO_MS = { intro: 3000, roundIntro: 7000, allLocked: 1500, locked: 2500, drawing: 3500, step: 4500, last: 6000, board: 7000, roundBoard: 14000 };

/** A yes/no setting remembered in this browser (localStorage). */
function usePersistedFlag(key: string, fallback: boolean) {
  const [v, setV] = useState(() => {
    try {
      const s = localStorage.getItem(key);
      return s === null ? fallback : s === "on";
    } catch {
      return fallback;
    }
  });
  const set = (next: boolean) => {
    setV(next);
    try {
      localStorage.setItem(key, next ? "on" : "off");
    } catch {}
  };
  return [v, set] as const;
}

/** The question after quiz[i] – skipping practice rounds when the game is played without them (mirrors the server). */
function following(quiz: Question[], i: number, skipPractice: boolean) {
  for (let k = i + 1; k < quiz.length; k++) if (!(skipPractice && quiz[k].practice)) return quiz[k];
  return null;
}

/** The quiz as it is played: consecutive questions of the same round (practice rounds are their own blocks). */
function roundBlocks(quiz: Question[]) {
  const blocks: { round: number; practice: boolean; title: string; questions: Question[] }[] = [];
  for (const x of quiz) {
    const last = blocks[blocks.length - 1];
    if (last && last.round === x.round && last.practice === x.practice && last.title === x.roundTitle) last.questions.push(x);
    else blocks.push({ round: x.round, practice: x.practice, title: x.roundTitle, questions: [x] });
  }
  return blocks;
}

function pointsRule(q: Question) {
  const m = q.pointMultiplier > 1 ? ` × ${q.pointMultiplier}` : "";
  if (q.answerType === "true-false") return q.wagerEnabled ? `±satsning (1–3)${m}` : `rigtigt = ${q.pointsCorrect}${m}`;
  if (q.answerType === "choice") return `rigtigt = ${q.pointsCorrect}${m}`;
  if (q.answerType === "geo" || q.scoring === "closest") return `tættest: ${q.pointsByRank.join("/")}${m}`;
  if (q.scoring === "manual-parts") return `${q.pointsCorrect} pr. del (${q.parts.join(", ")})${m}`;
  return `manuelt ${q.manualPoints.join("/")}${m}`;
}

/** Teams: join codes, status, add (real or demo) and remove. */
function TeamsPanel({
  gameId,
  teams,
  codeById,
  answeredIds,
  lockedIds,
  totals,
  act,
  pending,
}: {
  gameId: string;
  teams: { id: string; name: string | null; slot: number; is_demo: boolean; joined_at: string | null }[];
  codeById: Map<string, string>;
  answeredIds: Set<string>;
  lockedIds: Set<string>;
  totals: Map<string, number>;
  act: Act;
  pending: boolean;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmId) return;
    const id = setTimeout(() => setConfirmId(null), 4000);
    return () => clearTimeout(id);
  }, [confirmId]);
  const joined = teams.filter((t) => t.name).length;
  const full = teams.length >= 8;

  return (
    <div className="card-dark p-5">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-display text-2xl">Hold</h2>
        <span className="text-xs text-cream/50">
          {joined} tilmeldt · {teams.length}/8 pladser · {answeredIds.size} har svaret
        </span>
      </div>
      <ul className="divide-y divide-gold/10">
        {teams.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: teamColor(t.slot) }} />
            <span className="min-w-0 flex-1 truncate">
              {t.name ? <span className="font-semibold">{t.name}</span> : <span className="text-cream/40">Ledig plads – venter på hold</span>}
              {t.is_demo && <span className="ml-2 rounded bg-gold/15 px-1.5 py-0.5 text-[10px] uppercase text-gold">demo</span>}
            </span>
            {!t.is_demo && (
              <span className="tabular rounded-md bg-pine-950/70 px-2 py-0.5 font-mono text-base font-bold tracking-[0.25em] text-gold" title="Holdets kode til /play">
                {codeById.get(t.id) ?? "····"}
              </span>
            )}
            <span className="tabular w-12 text-right text-xs text-cream/50">{totals.get(t.id) ?? 0} p</span>
            <span className={`w-5 text-center ${answeredIds.has(t.id) ? "text-gold" : "text-transparent"}`} title={lockedIds.has(t.id) ? "Har låst sit svar" : "Har svaret"}>
              {lockedIds.has(t.id) ? "🔒" : "✓"}
            </span>
            {confirmId === t.id ? (
              <button
                className="btn btn-danger bg-alarm/20 px-2.5 py-1 text-xs"
                disabled={pending}
                onClick={() => {
                  setConfirmId(null);
                  act(() => A.removeTeam(gameId, t.id));
                }}
              >
                Bekræft – slet svar og point
              </button>
            ) : (
              <button className="btn btn-ghost px-2.5 py-1 text-xs" disabled={pending} onClick={() => setConfirmId(t.id)}>
                Fjern
              </button>
            )}
          </li>
        ))}
        {teams.length === 0 && <li className="py-2 text-sm text-cream/40">Ingen hold endnu</li>}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-gold" disabled={pending || full} onClick={() => act(() => A.addTeam(gameId, false))}>
          + Tilføj hold
        </button>
        <button className="btn btn-ghost" disabled={pending || full} onClick={() => act(() => A.addTeam(gameId, true))} title="Simuleret hold, der svarer automatisk – til test">
          + Demo-hold
        </button>
        {full && <span className="self-center text-xs text-cream/40">Maks 8 hold</span>}
      </div>
      <p className="mt-2 text-xs text-cream/40">
        Nye hold får en kode, som de bruger på <span className="text-cream/60">/play</span>. Demo-hold svarer automatisk og kan fjernes igen efter testen.
      </p>
    </div>
  );
}

function MediaControls({ gameId, state, act }: { gameId: string; state: { media_command: string; media_type: string }; act: Act }) {
  const [from, setFrom] = useState("30");
  return (
    <div className="col-span-full mt-1 flex flex-wrap items-center gap-2 border-t border-gold/15 pt-4">
      <span className="mr-1 text-xs uppercase tracking-widest text-cream/50">{state.media_type === "audio" ? "Lyd" : "Video"} på storskærm</span>
      <button className="btn btn-ghost" onClick={() => act(() => A.mediaCommand(gameId, "play"))}>▶ Afspil</button>
      <button className="btn btn-ghost" onClick={() => act(() => A.mediaCommand(gameId, "pause"))}>❚❚ Pause</button>
      <button className="btn btn-ghost" onClick={() => act(() => A.mediaCommand(gameId, "play", 0))}>⟲ Genstart</button>
      <button className="btn btn-ghost" onClick={() => act(() => A.mediaCommand(gameId, "stop"))}>■ Stop</button>
      <span className="flex items-center gap-1">
        <input value={from} onChange={(e) => setFrom(e.target.value.replace(/[^\d.,]/g, ""))} className="field w-16 px-2 py-2 text-center" inputMode="decimal" aria-label="Sekund" />
        <button className="btn btn-ghost" onClick={() => act(() => A.mediaCommand(gameId, "play", Number(from.replace(",", ".")) || 0))}>
          Afspil fra sek.
        </button>
      </span>
      <span className="text-xs text-cream/50">Status: {state.media_command === "play" ? "spiller" : state.media_command === "pause" ? "pauset" : "stoppet"}</span>
    </div>
  );
}

function PointsPanel({
  q,
  gameId,
  teams,
  scoreFor,
  totals,
  act,
  pending,
}: {
  q: Question;
  gameId: string;
  teams: { id: string; name: string | null; slot: number }[];
  scoreFor: (id: string) => { points: number; source: string } | undefined;
  totals: Map<string, number>;
  act: Act;
  pending: boolean;
}) {
  const [proposal, setProposal] = useState<{ key: string; rows: ScoreResult[] } | null>(null);
  const rows = proposal?.key === q.key ? proposal.rows : null;
  const quick = q.answerType === "true-false" && q.wagerEnabled ? [-3, -2, -1, 0, 1, 2, 3] : q.answerType === "draw" && q.scoring === "manual" ? q.manualPoints : [0, 1, 2, 3];
  const SRC: Record<string, string> = { auto: "auto", approved: "godkendt", manual: "rettet" };
  return (
    <div className="card-dark p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl">Point · dette spørgsmål</h2>
        <div className="flex gap-2">
          <button
            className="btn btn-ghost"
            disabled={pending}
            onClick={() =>
              act(async () => {
                const r = await A.proposeScores(gameId);
                if (r.ok) setProposal({ key: q.key, rows: r.data ?? [] });
                return r;
              })
            }
          >
            Beregn point
          </button>
          {rows && (
            <button className="btn btn-gold" disabled={pending} onClick={() => act(async () => { const r = await A.approveScores(gameId); if (r.ok) setProposal(null); return r; })}>
              Godkend
            </button>
          )}
        </div>
      </div>
      <ul className="divide-y divide-gold/10 text-sm">
        {teams.map((t) => {
          const s = scoreFor(t.id);
          const prop = rows?.find((r) => r.teamId === t.id);
          return (
            <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: teamColor(t.slot) }} />
              <span className="min-w-24 flex-1 truncate font-semibold">{t.name}</span>
              {prop && (
                <span className={`tabular rounded-md px-2 py-0.5 text-xs ${prop.points !== s?.points ? "bg-gold/20 text-gold" : "text-cream/40"}`}>
                  forslag {signed(prop.points)}
                  {prop.rank ? ` (nr. ${prop.rank})` : ""}
                </span>
              )}
              <span className="tabular w-10 text-right text-base font-bold">{s ? signed(s.points) : "–"}</span>
              <span className="w-14 text-[10px] uppercase text-cream/40">{s ? SRC[s.source] : ""}</span>
              <span className="flex gap-1">
                {quick.map((p) => {
                  const v = p * (q.answerType === "draw" && q.scoring === "manual" ? 1 : q.pointMultiplier);
                  return (
                    <button
                      key={p}
                      disabled={pending}
                      onClick={() => act(() => A.setScore(gameId, t.id, q.key, v))}
                      className={`h-8 min-w-8 rounded-md px-1.5 text-xs font-bold ${s?.points === v ? "bg-gold text-ink" : "border border-gold/25 text-gold-soft hover:border-gold/60"}`}
                    >
                      {signed(v)}
                    </button>
                  );
                })}
              </span>
              <span className="tabular w-12 text-right text-xs text-cream/50">{totals.get(t.id) ?? 0} i alt</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-cream/40">Point beregnes automatisk ved lås og ved “Vis svar”. Knapperne overskriver (“rettet”) og bliver aldrig overskrevet automatisk.</p>
    </div>
  );
}

function Setup({ act, pending, error }: { act: Act; pending: boolean; error: string | null }) {
  const [n, setN] = useState(6);
  const [extra, setExtra] = useState(1);
  return (
    <main className="mx-auto grid min-h-screen max-w-4xl content-center gap-6 p-6">
      <Wordmark />
      <div className="hairline" />
      {error && <p className="rounded-xl border border-alarm/40 bg-alarm/10 px-4 py-3 text-sm">{error}</p>}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card-dark space-y-4 p-6">
          <h2 className="font-display text-3xl">Nyt spil</h2>
          <p className="text-sm text-cream/60">Der genereres en 4-cifret kode pr. hold.</p>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <button key={i} onClick={() => setN(i)} className={`h-11 w-11 rounded-lg font-bold ${n === i ? "bg-gold text-ink" : "border border-gold/30 text-gold-soft"}`}>
                {i}
              </button>
            ))}
          </div>
          <button className="btn btn-gold w-full py-3" disabled={pending} onClick={() => act(() => A.createGame(n, false))}>
            Opret spil med {n} hold
          </button>
        </div>
        <div className="card-dark space-y-4 p-6">
          <h2 className="font-display text-3xl">Demo-mode</h2>
          <p className="text-sm text-cream/60">
            4 simulerede hold svarer automatisk (tegninger, kortnåle og sandt/falsk) – plus valgfrie rigtige pladser, så du også kan teste /play.
          </p>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-cream/60">Ekstra rigtige hold:</span>
            {[0, 1, 2, 3, 4].map((i) => (
              <button key={i} onClick={() => setExtra(i)} className={`h-9 w-9 rounded-lg font-bold ${extra === i ? "bg-gold text-ink" : "border border-gold/30 text-gold-soft"}`}>
                {i}
              </button>
            ))}
          </div>
          <button className="btn btn-ghost w-full py-3" disabled={pending} onClick={() => act(() => A.createGame(extra, true))}>
            Start demo
          </button>
        </div>
      </div>
      <p className="text-center text-xs text-cream/40">Et nyt spil afslutter automatisk det aktive spil.</p>
      <a className="btn btn-ghost mx-auto" href="/admin/quiz">✎ Opret og rediger spørgsmål</a>
    </main>
  );
}

function ScoreMatrix({
  quiz,
  upto,
  teams,
  scores,
  totals,
  onSet,
}: {
  quiz: Question[];
  upto: number;
  teams: { id: string; name: string | null }[];
  scores: { team_id: string; question_key: string; points: number }[];
  totals: Map<string, number>;
  onSet: (teamId: string, key: string, p: number) => void;
}) {
  const cols = quiz.slice(0, Math.max(1, upto + 1)).filter((x) => !x.practice);
  return (
    <details className="card-dark p-5">
      <summary className="cursor-pointer font-display text-2xl">Pointtabel · ret point bagefter</summary>
      <div className="mt-4 overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 bg-pine-900 pr-3 text-left font-semibold text-cream/60">Hold</th>
              {cols.map((x) => (
                <th key={x.key} className={`px-0.5 font-normal ${x.pointMultiplier > 1 ? "text-gold" : "text-cream/50"}`} title={x.text}>
                  {x.round}.{x.index}
                </th>
              ))}
              <th className="pl-3 text-right text-gold">Σ</th>
            </tr>
          </thead>
          <tbody>
            {teams.map((t) => (
              <tr key={t.id}>
                <td className="sticky left-0 max-w-[9rem] truncate bg-pine-900 py-1 pr-3 font-semibold">{t.name}</td>
                {cols.map((x) => {
                  const v = scores.find((s) => s.team_id === t.id && s.question_key === x.key)?.points;
                  return (
                    <td key={x.key} className="px-0.5">
                      <input
                        key={`${t.id}-${x.key}-${v ?? ""}`}
                        defaultValue={v ?? ""}
                        inputMode="numeric"
                        aria-label={`${t.name} ${x.key}`}
                        onBlur={(e) => {
                          const raw = e.target.value.trim();
                          if (raw === "" || raw === String(v ?? "")) return;
                          const n = Number(raw.replace("−", "-"));
                          if (Number.isInteger(n)) onSet(t.id, x.key, n);
                        }}
                        className={`tabular h-7 w-9 rounded text-center ${v ? "bg-gold/25 text-gold-soft" : "bg-pine-950/70 text-cream/50"}`}
                      />
                    </td>
                  );
                })}
                <td className="tabular pl-3 text-right text-sm font-bold text-gold">{totals.get(t.id) ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

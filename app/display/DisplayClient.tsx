"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RoundLabel, Star, Wordmark } from "@/components/Brand";
import { CountryBanner } from "@/components/Flag";
import { isCountryCode } from "@/lib/countries";
import { Confetti, NissePeek, RoundWinner, Sleigh, Snowfall, Stamp, type RoundWinnerTeam } from "@/components/Fun";
import { ReviewCard } from "@/components/ReviewCard";
import { Scoreboard } from "@/components/Scoreboard";
import { TimerRing } from "@/components/TimerRing";
import { REGISTRY } from "@/lib/answerTypes/registry";
import { splitHeadline } from "@/lib/headline";
import { asReview } from "@/lib/review";
import { useClockSync } from "@/lib/clock";
import { fanfare, unlockAudio } from "@/lib/sound";
import { multiplierLabel, publicQuestion, teamColor, type AnswerStatus, type GameState, type Score, type Team } from "@/lib/types";
import { standings, useActiveGame, useGame, useRevealedAnswers } from "@/lib/useGame";

export function DisplayClient() {
  useClockSync();
  const { game, loaded } = useActiveGame();
  const { state, teams, answers, scores, allScores, totals, scoreFor } = useGame(game?.id);
  const [started, setStarted] = useState(false);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.host,
    () => "",
  );
  const audioRef = useRef<HTMLAudioElement>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);

  const start = () => {
    unlockAudio();
    audioRef.current?.play().then(() => audioRef.current?.pause()).catch(() => {});
    document.documentElement.requestFullscreen?.().catch(() => {});
    setStarted(true);
  };

  // ── audio controlled from admin (only ever plays here, never on team devices) ──
  const isAudio = state?.media_type === "audio" && !!state.media_url;
  const mediaCmd = state?.media_command;
  const mediaCmdAt = state?.media_command_at;
  const mediaSeek = state?.media_seek ?? null;
  const mediaUrl = state?.media_url;
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !isAudio) return;
    if (mediaCmd === "play") {
      if (mediaSeek !== null) el.currentTime = mediaSeek;
      el.play()
        .then(() => setAudioBlocked(false))
        .catch(() => setAudioBlocked(true));
    } else {
      el.pause();
      if (mediaCmd === "stop") el.currentTime = 0;
    }
  }, [isAudio, mediaCmd, mediaCmdAt, mediaSeek, mediaUrl]);

  // ── revealed answer values (RPC, only after reveal) ──
  const revealing = state?.phase === "reveal";
  const version = `${state?.updated_at}|${allScores.map((s) => `${s.team_id}${s.question_key}${s.points}`).join(",")}`;
  const revealed = useRevealedAnswers(game?.id, revealing, state?.question_key ?? null, version);

  const joined = teams.filter((t) => t.name);

  let body: React.ReactNode = null;
  if (!loaded) body = null;
  else if (!game || !state) body = <Waiting />;
  else
    switch (state.phase) {
      case "lobby":
        body = <Lobby teams={joined} origin={origin} />;
        break;
      case "idle":
        body = <RoundIntro state={state} />;
        break;
      case "question":
        body = <QuestionView state={state} audioPlaying={audioPlaying} />;
        break;
      case "countdown":
      case "locked":
        body = <CountdownView state={state} teams={joined} answers={answers} audioPlaying={audioPlaying} sound={started} />;
        break;
      case "reveal": {
        const q = publicQuestion(state);
        const Reveal = REGISTRY[q.answerType].Reveal;
        body = (
          <div className="flex min-h-0 w-full flex-1 flex-col px-[3vw] pb-[3vh] pt-[1vh]">
            {countryOf(q.payload) && (
              <div className="mb-[0.5vh] self-center">
                <CountryBanner code={countryOf(q.payload)!} size="md" />
              </div>
            )}
            {asReview(q.payload.review) ? (
              <ReviewCard review={asReview(q.payload.review)!} text={q.text} compact fontSize="min(1.5vw,2.3vh)" className="mb-[1.5vh] self-center" />
            ) : (
              q.answerType !== "geo" && (
                <RevealQuestionText text={q.text} headline={q.payload.headline} />
              )
            )}
            <Reveal
              q={q}
              reveal={state.reveal_payload ?? {}}
              answerText={state.answer_text ?? ""}
              step={state.reveal_step}
              teams={joined}
              answers={revealed}
              scoreFor={(id) => scoreFor(id, state.question_key)}
              totals={totals}
            />
            {state.reveal_step === FACIT_STEP && <Confetti seed={`facit-${state.question_key}`} />}
            {typeof state.reveal_payload?.explanation === "string" && state.reveal_step >= FACIT_STEP && (
              <div
                className="fun-pop-late mt-[1.5vh] max-w-[84vw] self-center rounded-[1.4vmin] border-l-[0.8vmin] border-gold bg-pine-900/90 px-[3vmin] py-[1.6vmin] text-left shadow-[0_2vh_5vh_-2vh_rgba(0,0,0,0.7)]"
                style={{ animationDelay: "900ms" }}
              >
                <p className="text-[min(1.4vw,2vh)] font-semibold uppercase tracking-[0.25em] text-gold">Forklaring</p>
                <p className="mt-[0.6vh] text-[min(2.4vw,3.4vh)] leading-snug text-cream">{state.reveal_payload.explanation}</p>
              </div>
            )}
            {typeof state.reveal_payload?.source === "string" &&
              state.reveal_step >= FACIT_STEP && (
              <p className="animate-fade-up mt-[1vh] self-center text-[1.2vw] text-cream/55">Kilde: {state.reveal_payload.source}</p>
            )}
          </div>
        );
        break;
      }
      case "scoreboard":
        body = <ScoreboardView state={state} teams={teams} scores={scores} sound={started} />;
        break;
      case "finished":
        body = (
          <Centered>
            <div className="mb-[3vh] flex justify-center gap-[1vw] text-gold">
              <Star className="h-[4vh] w-[4vh]" />
              <Star className="h-[6vh] w-[6vh]" />
              <Star className="h-[4vh] w-[4vh]" />
            </div>
            <Scoreboard ranked={standings(teams, scores, state.total_rounds)} title="Glædelig jul – her er vinderne!" />
            <Confetti seed="finale" mode="rain" loop count={120} />
            <Sleigh delay={2} top={4} />
          </Centered>
        );
        break;
    }

  return (
    <main className="relative flex h-screen w-screen cursor-default flex-col overflow-hidden">
      {isAudio && (
        <audio
          ref={audioRef}
          src={state!.media_url!}
          preload="auto"
          onPlay={() => setAudioPlaying(true)}
          onPause={() => setAudioPlaying(false)}
          onEnded={() => setAudioPlaying(false)}
        />
      )}

      {state && state.phase !== "lobby" && state.phase !== "idle" && state.phase !== "finished" && (
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-[2vw] gap-y-[1vh] px-[3vw] pt-[2.4vh]">
          <div className="flex items-center gap-[1.2vw]">
            <Wordmark size="sm" />
            {state.point_multiplier > 1 && <MultiplierBadge m={state.point_multiplier} small />}
          </div>
          <RoundLabel round={state.current_round} totalRounds={state.total_rounds} index={state.current_index} roundSize={state.round_size} className="text-[1.5vw]" />
        </header>
      )}

      <div key={`${state?.phase}-${state?.question_key}`} className="animate-fade-up flex min-h-0 flex-1 flex-col">
        {body}
      </div>

      {/* a nisse pops up now and then – never while the answers are being revealed */}
      <NissePeek enabled={started && !!state && state.phase !== "reveal"} />

      {audioBlocked && started && (
        <p className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-alarm/80 px-4 py-1 text-sm">Browseren blokerede lyden – klik på skærmen</p>
      )}

      {!started && (
        <button onClick={start} className="absolute inset-0 z-[2000] grid place-items-center bg-pine-950/85 backdrop-blur-sm">
          <div className="space-y-[3vh] text-center">
            <Wordmark size="xl" />
            <p className="text-[2vw] text-cream/80">Klik for at starte storskærmen</p>
            <p className="text-[1.2vw] text-cream/40">Aktiverer fuldskærm og lyd</p>
          </div>
        </button>
      )}
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col justify-center px-[4vw] py-[3vh]">{children}</div>;
}

function Waiting() {
  return (
    <Centered>
      <Wordmark size="xl" />
      <p className="mt-[4vh] text-center text-[2vw] text-cream/50">Venter på quizmasteren…</p>
    </Centered>
  );
}

function MultiplierBadge({ m, small = false }: { m: number; small?: boolean }) {
  return (
    <span
      className={`animate-pop fun-wobble inline-flex items-center gap-[0.6em] rounded-full bg-gold font-bold uppercase text-ink shadow-[0_0_4vmin_rgba(217,185,122,0.45)] ${
        small ? "px-[1vw] py-[0.4vh] text-[1vw] tracking-[0.2em]" : "px-[2.4vw] py-[1.2vh] text-[2.6vw] tracking-[0.25em]"
      }`}
      style={small ? undefined : { animationDelay: "350ms" }}
    >
      <Star className={small ? "h-[0.9vw] w-[0.9vw]" : "h-[2vw] w-[2vw]"} />
      {multiplierLabel(m)}
      <Star className={small ? "h-[0.9vw] w-[0.9vw]" : "h-[2vw] w-[2vw]"} />
    </span>
  );
}

function questionSize(text: string, compact: boolean) {
  const n = text.length;
  if (compact) return n < 70 ? "text-[3.2vw]" : n < 130 ? "text-[2.6vw]" : "text-[2.1vw]";
  return n < 60 ? "text-[5vw]" : n < 110 ? "text-[4vw]" : "text-[3.2vw]";
}

/** Question text; with a headline (field or "headline + blank line") the headline is big and the body smaller below it. */
function QuestionText({ text, headline, compact }: { text: string; headline: unknown; compact: boolean }) {
  const t = splitHeadline(text, headline);
  if (!t.headline)
    return <h1 className={`text-center font-display font-semibold leading-[1.08] text-cream ${questionSize(text, compact)}`}>{text}</h1>;
  const n = t.body.length;
  const bodySize = compact
    ? n < 160 ? "text-[min(2.2vw,3.6vh)]" : n < 320 ? "text-[min(1.9vw,3.1vh)]" : "text-[min(1.6vw,2.6vh)]"
    : n < 160 ? "text-[min(2.8vw,4.4vh)]" : n < 320 ? "text-[min(2.4vw,3.8vh)]" : "text-[min(2vw,3.2vh)]";
  return (
    <div className="mx-auto flex max-w-[80vw] flex-col items-center gap-[2vh] text-center">
      <h1 className={`font-display font-bold leading-[1.05] text-cream ${compact ? "text-[min(3.6vw,6vh)]" : "text-[min(5vw,8vh)]"}`}>{t.headline}</h1>
      <div className="hairline w-[22vw]" />
      <p className={`max-w-[68vw] whitespace-pre-line leading-snug text-cream/80 ${bodySize}`}>{t.body}</p>
    </div>
  );
}

/** Small text above the reveal: just the headline when there is one. */
function RevealQuestionText({ text, headline }: { text: string; headline: unknown }) {
  const t = splitHeadline(text, headline);
  return (
    <p className="mb-[1vh] max-w-[88vw] self-center text-center font-display text-[2.4vw] leading-tight text-cream/85">
      {t.headline ? <span className="font-bold">{t.headline}</span> : text}
    </p>
  );
}

/** Font size (em base) of a review card, by text length. */
function reviewSize(text: string, compact: boolean) {
  const n = text.length;
  if (compact) return n < 120 ? "min(2.2vw,3.6vh)" : n < 260 ? "min(1.8vw,3vh)" : "min(1.5vw,2.5vh)";
  return n < 120 ? "min(2.8vw,4.4vh)" : n < 260 ? "min(2.3vw,3.6vh)" : "min(1.8vw,2.9vh)";
}

function RoundIntro({ state }: { state: GameState }) {
  return (
    <Centered>
      <Snowfall seed={`snow-${state.current_round}`} />
      {state.current_index === 1 && <Sleigh delay={1.2} top={6} />}
      <div className="flex flex-col items-center gap-[3vh] text-center">
        <Wordmark size="md" />
        <div className="hairline w-[40vw]" />
        <RoundLabel round={state.current_round} totalRounds={state.total_rounds} className="text-[2vw]" />
        <h1 className="font-display text-[7.5vw] font-semibold leading-none text-cream">{state.round_title}</h1>
        {state.point_multiplier > 1 && <MultiplierBadge m={state.point_multiplier} />}
        {state.current_round === 0 && (
          <p className="animate-pop whitespace-nowrap rounded-full border-2 border-gold/60 px-[2.4vw] py-[1vh] text-[2.2vw] font-semibold text-gold">
            Prøv det af – pointene tæller ikke
          </p>
        )}
        <p className="text-[2.2vw] text-gold-soft/80">
          {state.current_index === 1 ? "Første spørgsmål kommer om lidt" : `Spørgsmål ${state.current_index} / ${state.round_size} kommer om lidt`}
        </p>
      </div>
    </Centered>
  );
}

/** Before the quiz starts: welcome, how to check in, the QR code – and the teams popping in as they join. */
function Lobby({ teams, origin }: { teams: Team[]; origin: string }) {
  const steps = ["Scan QR-koden med en telefon", "Indtast jeres holdkode", "Find på et godt holdnavn"];
  return (
    <Centered>
      <Snowfall seed="snow-lobby" />
      <Sleigh delay={1.5} top={3} />
      <div className="relative z-10 flex flex-col gap-[3.5vh] px-[1vw]">
        <header className="space-y-[1.2vh] text-center">
          <p className="flex items-center justify-center gap-[0.8vw] text-[min(1.3vw,2.3vh)] font-semibold uppercase tracking-[0.35em] text-gold">
            <Star className="h-[1.2vw] w-[1.2vw]" /> Velkommen til <Star className="h-[1.2vw] w-[1.2vw]" />
          </p>
          <h1 className="whitespace-nowrap font-display text-[min(4.6vw,8.4vh)] font-semibold leading-none text-cream">
            Den kæmpe store <span className="text-gold">elite jule quiz</span>
          </h1>
        </header>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-[2.2vw]">
          <div className="flex min-w-0 flex-col gap-[3vh]">
            <ol className="space-y-[1.4vh]">
              {steps.map((s, i) => (
                <li key={s} className="animate-fade-up flex items-center gap-[1vw] text-[min(1.45vw,2.6vh)] text-cream/90" style={{ animationDelay: `${300 + i * 150}ms` }}>
                  <span className="grid h-[min(2.6vw,4.6vh)] w-[min(2.6vw,4.6vh)] shrink-0 place-items-center rounded-full bg-gold font-display font-bold text-ink">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
            <div className="space-y-[1.2vh]">
              <p className="text-[min(1.1vw,2vh)] font-semibold uppercase tracking-[0.3em] text-gold-soft/80">
                {teams.length === 0 ? "Venter på det første hold…" : `Tjekket ind · ${teams.length} hold`}
              </p>
              <div className="flex flex-wrap gap-[0.6vw]">
                {teams.map((t) => (
                  <span
                    key={t.id}
                    className="animate-pop flex max-w-full items-center gap-[0.6vw] rounded-full bg-pine-900/80 px-[1.1vw] py-[0.6vh] text-[min(1.3vw,2.4vh)] font-semibold ring-1 ring-gold/30"
                  >
                    <span className="h-[0.9vw] w-[0.9vw] shrink-0 rounded-full" style={{ background: teamColor(t.slot) }} />
                    <span className="truncate">{t.name}</span>
                  </span>
                ))}
                {teams.length === 0 && <span className="h-[5vh] w-[12vw] animate-pulse rounded-full bg-pine-900/60 ring-1 ring-gold/15" />}
              </div>
            </div>
          </div>

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/media/lobby-santa.webp"
            alt="Julemanden med en sukkerroe og en sæk fra UBS – United Beet Seeds"
            className="lobby-santa h-[min(44vh,24vw)] w-auto self-end drop-shadow-[0_3vh_4vh_rgba(0,0,0,0.55)]"
          />

          <JoinQr origin={origin} />
        </div>
      </div>
      <p className="relative z-10 mt-[3vh] animate-pulse text-center text-[min(1.4vw,2.5vh)] text-cream/60">Quizzen starter om lidt …</p>
    </Centered>
  );
}

/** Check-in: QR code to /play on a white card (the quiet zone a phone camera needs) + the address. */
function JoinQr({ origin }: { origin: string }) {
  return (
    <div className="animate-pop relative z-10 flex shrink-0 flex-col items-center gap-[2vh]">
      <p className="text-[min(1.8vw,3.2vh)] font-semibold text-gold">Scan og tjek ind som hold</p>
      <div className="rounded-[2vmin] bg-white p-[3vmin] shadow-[0_3vh_8vh_-2vh_rgba(0,0,0,0.7)] ring-[0.6vmin] ring-gold">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/join-qr.png" alt="QR-kode til holdenes login" className="h-[min(32vh,18vw)] w-[min(32vh,18vw)] [image-rendering:pixelated]" />
      </div>
      <p className="max-w-[26vw] text-center text-[min(1.25vw,2.2vh)] leading-snug text-cream/80">
        …eller gå til <span className="whitespace-nowrap font-semibold text-gold">{origin}/play</span>
        <br />
        og indtast jeres kode
      </p>
    </div>
  );
}

function Media({ state, audioPlaying, compact }: { state: GameState; audioPlaying: boolean; compact: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!state.media_url || state.media_type === "none" || broken === state.media_url) return null;
  if (state.media_type === "image")
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={state.media_url}
        onError={() => setBroken(state.media_url)}
        alt=""
        className={`mx-auto rounded-[1.2vmin] object-contain shadow-[0_3vh_6vh_-3vh_rgba(0,0,0,0.8)] ring-1 ring-gold/25 ${
          compact ? "max-h-[48vh] max-w-[46vw]" : "max-h-[54vh] max-w-[76vw]"
        }`}
      />
    );
  if (state.media_type === "video") return <VideoPlayer state={state} compact={compact} />;
  return <AudioBadge playing={audioPlaying} compact={compact} />;
}

function AudioBadge({ playing, compact }: { playing: boolean; compact: boolean }) {
  return (
    <div className="flex flex-col items-center gap-[2vh]">
      <div className={`flex items-end gap-[0.6vw] ${compact ? "h-[10vh]" : "h-[16vh]"}`}>
        {Array.from({ length: 7 }).map((_, i) => (
          <span
            key={i}
            className="w-[1.1vw] rounded-full bg-gold"
            style={{
              height: playing ? undefined : "18%",
              animation: playing ? `eq 0.${6 + (i % 4)}s ease-in-out ${i * 0.08}s infinite alternate` : undefined,
            }}
          />
        ))}
      </div>
      <span className="text-[1.6vw] uppercase tracking-[0.3em] text-gold/80">{playing ? "Lyt godt efter" : "♪ Lydklip"}</span>
      <style>{`@keyframes eq { from { height: 15% } to { height: 100% } }`}</style>
    </div>
  );
}

const videoTimes = new Map<string, number>();
function VideoPlayer({ state, compact }: { state: GameState; compact: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const url = state.media_url!;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const saved = videoTimes.get(url);
    if (saved && Math.abs(el.currentTime - saved) > 0.5) el.currentTime = saved;
    if (state.media_command === "play") {
      if (state.media_seek !== null) el.currentTime = state.media_seek;
      el.play().catch(() => {});
    } else {
      el.pause();
      if (state.media_command === "stop") el.currentTime = 0;
    }
    return () => {
      videoTimes.set(url, el.currentTime);
    };
  }, [url, state.media_command, state.media_command_at, state.media_seek]);
  return (
    <video
      ref={ref}
      src={url}
      playsInline
      preload="auto"
      className={`mx-auto rounded-[1.2vmin] bg-black ring-1 ring-gold/25 ${compact ? "max-h-[46vh] max-w-[46vw]" : "max-h-[58vh] max-w-[80vw]"}`}
    />
  );
}

function QuestionView({ state, audioPlaying }: { state: GameState; audioPlaying: boolean }) {
  const q = publicQuestion(state);
  const Extra = REGISTRY[q.answerType].DisplayQuestion;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-[4vh] px-[6vw] pb-[4vh] text-center">
      {countryOf(q.payload) && <CountryBanner code={countryOf(q.payload)!} size="lg" />}
      {asReview(q.payload.review) ? (
        <ReviewCard review={asReview(q.payload.review)!} text={q.text} fontSize={reviewSize(q.text, state.media_type !== "none")} />
      ) : (
        <QuestionText text={q.text} headline={q.payload.headline} compact={state.media_type !== "none"} />
      )}
      <Media state={state} audioPlaying={audioPlaying} compact={false} />
      {Extra && <Extra q={q} compact={false} />}
    </div>
  );
}

function TeamStatus({ teams, answers, drawing, locked }: { teams: Team[]; answers: AnswerStatus[]; drawing: boolean; locked: boolean }) {
  const done = new Set(answers.map((a) => a.team_id));
  const lockedIds = new Set(answers.filter((a) => a.locked_at).map((a) => a.team_id));
  return (
    <div className="flex flex-wrap justify-center gap-[0.8vw] px-[3vw] pb-[3vh]">
      {teams.map((t) => {
        const ok = done.has(t.id);
        return (
          <span
            key={t.id}
            className={`flex items-center gap-[0.6vw] rounded-full px-[1.3vw] py-[0.8vh] text-[1.45vw] font-semibold transition-colors duration-500 ${
              ok ? "bg-gold text-ink" : "border border-gold/30 bg-pine-900/70 text-cream/80"
            }`}
          >
            <span className="max-w-[16vw] truncate">{t.name}</span>
            <span className={ok ? "" : "italic text-cream/50"}>
              {lockedIds.has(t.id) ? "låst 🔒" : ok ? "svaret ✓" : drawing ? (locked ? "afleverer…" : "tegner…") : "…"}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function CountdownView({
  state,
  teams,
  answers,
  audioPlaying,
  sound,
}: {
  state: GameState;
  teams: Team[];
  answers: AnswerStatus[];
  audioPlaying: boolean;
  sound: boolean;
}) {
  const q = publicQuestion(state);
  const ui = REGISTRY[q.answerType];
  const Extra = ui.DisplayQuestion;
  const hasMedia = state.media_type !== "none" && !!state.media_url;
  const review = asReview(q.payload.review);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {countryOf(q.payload) && (
        <div className="pt-[1.5vh]">
          <CountryBanner code={countryOf(q.payload)!} size="md" />
        </div>
      )}
      {review ? null : (
        <div className="px-[6vw] pt-[2vh]">
          <QuestionText text={q.text} headline={q.payload.headline} compact />
        </div>
      )}
      {/* a size container: the timer takes the room that is left, so a long question (e.g. Fake News) never runs under it */}
      <div className={`flex min-h-0 flex-1 items-center justify-center py-[1vh] [container-type:size] ${review ? "gap-[4vw] px-[4vw] pt-[2vh]" : "gap-[6vw]"}`}>
        {review && <ReviewCard review={review} text={q.text} fontSize={reviewSize(q.text, true)} className="max-w-[56vw]" />}
        {hasMedia && <Media state={state} audioPlaying={audioPlaying} compact />}
        <TimerRing endsAt={state.timer_ends_at} totalSeconds={state.timer_seconds} size={`max(14vmin, min(${hasMedia ? 40 : 46}vmin, 100cqh))`} sound={sound} label="sekunder" />
      </div>
      {Extra && <Extra q={q} compact />}
      <div className="h-[2vh]" />
      <TeamStatus teams={teams} answers={answers} drawing={!!ui.submitOnLock?.(q)} locked={state.phase === "locked"} />
      {state.phase === "locked" && <Stamp text="Tiden er gået!" />}
    </div>
  );
}

const countryOf = (p: Record<string, unknown>) => (isCountryCode(p.country) ? p.country : null);

/** Reveal step on which the facit appears (every type: first the teams' answers, then the facit). */
const FACIT_STEP = 2;

/** Standings; after the last question of a round the round winner is celebrated first. */
function ScoreboardView({ state, teams, scores, sound }: { state: GameState; teams: Team[]; scores: Score[]; sound: boolean }) {
  const endOfRound = state.current_round > 0 && state.current_index >= state.round_size;
  const roundPts = new Map<string, number>();
  for (const s of scores) if (s.round === state.current_round) roundPts.set(s.team_id, (roundPts.get(s.team_id) ?? 0) + s.points);
  const best = Math.max(0, ...roundPts.values());
  const winners: RoundWinnerTeam[] =
    endOfRound && best > 0
      ? teams
          .filter((t) => t.name && roundPts.get(t.id) === best)
          .map((t) => ({ id: t.id, name: t.name!, color: teamColor(t.slot), roundPoints: best }))
      : [];
  const [celebrate, setCelebrate] = useState(winners.length > 0);
  const done = useCallback(() => setCelebrate(false), []);
  useEffect(() => {
    if (celebrate && sound) fanfare();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Centered>
      <Scoreboard
        ranked={standings(teams, scores, state.current_round)}
        title="Stilling"
        subtitle={endOfRound ? `Efter runde ${state.current_round} · ${state.round_title}` : undefined}
      />
      {!celebrate && <Sleigh delay={1.5} top={2} />}
      {celebrate && <RoundWinner round={state.current_round} winners={winners} onDone={done} />}
    </Centered>
  );
}

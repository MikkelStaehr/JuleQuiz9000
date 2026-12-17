"use client";

import { useEffect, useRef } from "react";
import { Flag } from "@/components/Flag";
import { chime } from "@/lib/sound";
import { signed, teamColor } from "@/lib/types";
import type { ChoiceOption } from "../types";
import type { AdminViewProps, DisplayQuestionProps, PlayInputProps, RevealProps } from "../ui";
import { choiceIndex, choiceOptions, formatYear, LETTERS, optionLabel } from "./score";

const optionsOf = (p: Record<string, unknown> | null | undefined) => choiceOptions(p?.options);
/** 2 → side by side · 3 → stacked · 4 → 2×2 */
const colsFor = (n: number) => (n === 3 ? 1 : 2);

/** Letter badge + flag + text (+ the year once the facit is out) – the same on every screen, only the size differs. */
function OptionContent({ o, i, size, showYear = false }: { o: ChoiceOption; i: number; size: "play" | "display" | "reveal"; showYear?: boolean }) {
  const s = {
    play: { letter: "h-9 w-9 text-lg", flag: "h-8", text: "text-xl sm:text-2xl", gap: "gap-3" },
    display: { letter: "h-[6vh] w-[6vh] text-[3.4vh]", flag: "h-[6vh]", text: "text-[min(2.8vw,4.6vh)]", gap: "gap-[1.4vw]" },
    reveal: { letter: "h-[4.6vh] w-[4.6vh] text-[2.6vh]", flag: "h-[4.6vh]", text: "text-[min(2.2vw,3.6vh)]", gap: "gap-[1vw]" },
  }[size];
  return (
    <span className={`flex min-w-0 items-center ${showYear && o.year != null ? "w-full" : ""} ${s.gap}`}>
      <span className={`grid shrink-0 place-items-center rounded-full bg-pine-950/70 font-black text-gold ring-1 ring-gold/40 ${s.letter}`}>{LETTERS[i]}</span>
      {o.country && <Flag code={o.country} className={`shrink-0 ${s.flag}`} />}
      <span className={`min-w-0 text-left font-semibold leading-tight ${s.text}`}>{optionLabel(o)}</span>
      {showYear && o.year != null && (
        <span className={`fun-pop-late tabular ml-auto shrink-0 rounded-full bg-pine-950 px-[1vw] py-[0.3vh] font-black text-gold ring-2 ring-gold/60 ${s.text}`}>
          {formatYear(o.year)}
        </span>
      )}
    </span>
  );
}

/** 2–4 big buttons. The team can change its choice until the timer locks. */
export function ChoicePlayInput({ q, value, onChange, disabled }: PlayInputProps) {
  const options = optionsOf(q.payload);
  const current = choiceIndex(value, options.length);
  return (
    <div className="grid flex-1 auto-rows-fr gap-3" style={{ gridTemplateColumns: `repeat(${colsFor(options.length)}, minmax(0, 1fr))` }}>
      {options.map((o, i) => {
        const on = current === i;
        return (
          <button
            key={i}
            disabled={disabled}
            onClick={() => onChange({ choice: i }, null)}
            aria-pressed={on}
            className={`flex min-h-24 items-center justify-center rounded-2xl border-2 px-3 py-3 transition active:scale-[0.98] disabled:opacity-60 ${
              on ? "border-gold bg-gold text-ink shadow-[0_0_2rem_rgba(217,185,122,0.35)]" : "border-gold/30 bg-pine-900/70 text-cream hover:border-gold/70"
            }`}
          >
            <OptionContent o={o} i={i} size="play" />
          </button>
        );
      })}
    </div>
  );
}

/** The options as tiles under the question on the display. */
export function ChoiceDisplayQuestion({ q, compact }: DisplayQuestionProps) {
  const options = optionsOf(q.payload);
  return (
    <div
      className={`mx-auto grid w-[84vw] gap-[1.4vw] ${compact ? "mt-[1vh]" : "mt-[2vh]"}`}
      style={{ gridTemplateColumns: `repeat(${colsFor(options.length)}, minmax(0, 1fr))` }}
    >
      {options.map((o, i) => (
        <div
          key={i}
          className={`animate-pop flex items-center rounded-[1.4vmin] border-2 border-gold/35 bg-pine-900/80 px-[2vw] ${compact ? "py-[1.2vh]" : "py-[2.2vh]"}`}
          style={{ animationDelay: `${i * 120}ms` }}
        >
          <OptionContent o={o} i={i} size={compact ? "reveal" : "display"} />
        </div>
      ))}
    </div>
  );
}

/** Step 1: the teams appear under the option they chose · 2: the facit lights up + points · 3: revealMediaUrl (if set). */
export function ChoiceReveal({ reveal, answerText, step, teams, answers, scoreFor, totals }: RevealProps) {
  const options = optionsOf(reveal);
  const facit = reveal.answer as number;
  const media = reveal.revealMediaUrl as string | null;
  const pick = (teamId: string) => choiceIndex(answers.find((a) => a.team_id === teamId)?.value, options.length);
  const noAnswer = teams.filter((t) => pick(t.id) === null);
  // with years (“Hvad kom først?”) the wrong options stay readable – their year is half the story
  const hasYears = options.some((o) => o.year != null);

  const chimed = useRef(false);
  useEffect(() => {
    if (step >= 2 && !chimed.current) {
      chimed.current = true;
      chime();
    }
  }, [step]);

  if (step >= 3 && media)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-[2vh]">
        <p className="text-[1.6vw] uppercase tracking-[0.3em] text-gold">Facit: {answerText}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={media} alt="" className="animate-pop max-h-[72vh] max-w-[84vw] rounded-[1.2vmin] object-contain ring-1 ring-gold/30" />
      </div>
    );

  return (
    <div className="flex w-full flex-1 flex-col items-center justify-center gap-[2.4vh]">
      <div className="grid w-[88vw] gap-[1.4vw]" style={{ gridTemplateColumns: `repeat(${colsFor(options.length)}, minmax(0, 1fr))` }}>
        {options.map((o, i) => {
          const right = i === facit;
          const chosen = teams.filter((t) => pick(t.id) === i);
          return (
            <div
              key={i}
              className={`flex min-h-[18vh] flex-col gap-[1.2vh] rounded-[1.4vmin] border-2 px-[1.6vw] py-[1.6vh] transition-all duration-700 ${
                step >= 2
                  ? right
                    ? "fun-drop-in border-gold bg-gold/90 text-ink shadow-[0_0_6vmin_rgba(217,185,122,0.5)]"
                    : `border-gold/10 bg-pine-950/60 ${hasYears ? "opacity-75" : "opacity-45"}`
                  : "border-gold/30 bg-pine-900/80"
              }`}
            >
              <OptionContent o={o} i={i} size="reveal" showYear={step >= 2} />
              <div className="flex flex-wrap gap-[0.6vw]">
                {step >= 1 &&
                  chosen.map((t, k) => {
                    const s = scoreFor(t.id);
                    return (
                      <span
                        key={t.id}
                        className={`animate-pop flex items-center gap-[0.5vw] rounded-full px-[1vw] py-[0.5vh] text-[min(1.5vw,2.4vh)] font-semibold ${
                          step >= 2 && right ? "fun-hop bg-pine-950 text-cream" : "bg-cream text-ink"
                        }`}
                        style={{ animationDelay: `${k * 90}ms`, boxShadow: `inset 0.5vw 0 0 ${teamColor(t.slot)}` }}
                      >
                        <span className="max-w-[18vw] truncate pl-[0.4vw]">{t.name}</span>
                        {step >= 2 && (
                          <span className="tabular font-black">
                            {s ? signed(s.points) : "0"} <span className="text-[0.8em] font-semibold opacity-70">({totals.get(t.id) ?? 0} p)</span>
                          </span>
                        )}
                      </span>
                    );
                  })}
              </div>
            </div>
          );
        })}
      </div>
      {step >= 1 && noAnswer.length > 0 && (
        <p className="text-[min(1.4vw,2.2vh)] text-cream/50">Intet svar: {noAnswer.map((t) => t.name).join(", ")}</p>
      )}
    </div>
  );
}

export function ChoiceAdminView({ q, teams, answers }: AdminViewProps) {
  const options = choiceOptions(q.extra.options);
  const pick = (teamId: string) => choiceIndex(answers.find((a) => a.team_id === teamId)?.value, options.length);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-cream/60">
        {options.map((o, i) => (
          <span key={i} className={i === q.answer ? "text-emerald-300" : ""}>
            {LETTERS[i]} {optionLabel(o)}
            {o.year != null && ` (${formatYear(o.year)})`}: <b className="text-cream">{answers.filter((a) => choiceIndex(a.value, options.length) === i).length}</b>
          </span>
        ))}
      </div>
      <ul className="space-y-1">
        {teams.map((t) => {
          const c = pick(t.id);
          return (
            <li key={t.id} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: teamColor(t.slot) }} />
              <span className="flex-1 truncate">{t.name}</span>
              <span className={`font-semibold ${c === null ? "text-cream/40" : c === q.answer ? "text-emerald-300" : "text-[#ffb4b6]"}`}>
                {c === null ? "–" : `${LETTERS[c]}: ${optionLabel(options[c])}`}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { rankByDistance } from "@/lib/ranking";
import { chime } from "@/lib/sound";
import { publicImageUrl } from "@/lib/supabase/browser";
import { signed, teamColor, type AnswerValue, type Team } from "@/lib/types";
import { formatNumber } from "../meta";
import type { ClosestJudgment, PartsJudgment } from "../types";
import type { RevealProps } from "../ui";
import { closestRead, drawPath, drawText } from "./score";

type Entry = { team: Team; answer: AnswerValue | null; text: string | null; path: string | null };

/**
 * Fritekst – one big presentation of every team's answer:
 * 1 all answers at once (no facit yet) · 2 facit on top, each answer marked with its points (· 3 ranking for closest).
 */
export default function DrawReveal({ reveal, answerText, step, teams, answers, scoreFor, totals }: RevealProps) {
  const scoring = reveal.scoring as string;
  const unit = (reveal.unit as string) ?? "";
  const parts = (reveal.parts as string[]) ?? [];
  const facit = Number(reveal.answer);
  const entries: Entry[] = teams.map((t) => {
    const a = answers.find((x) => x.team_id === t.id) ?? null;
    return { team: t, answer: a, text: drawText(a?.value), path: drawPath(a?.value) };
  });
  const showFacit = step >= 2;

  const chimed = useRef(false);
  useEffect(() => {
    if (showFacit && !chimed.current) {
      chimed.current = true;
      const id = setTimeout(chime, 300);
      return () => clearTimeout(id);
    }
  }, [showFacit]);

  const readOf = (e: Entry) => (e.answer ? closestRead(e.answer.value, (e.answer.judgment ?? {}) as ClosestJudgment) : null);

  const facitBar = (
    <div className="fun-drop-in shrink-0 rounded-[1.4vmin] bg-gold px-[3vmin] py-[0.8vmin] text-center text-ink shadow-[0_0_5vmin_rgba(217,185,122,0.5)]">
      <span className="mr-[2vmin] align-middle text-[min(1.6vw,2.3vh)] font-semibold uppercase tracking-[0.25em]">Facit</span>
      <span className="align-middle text-[min(5vw,7vh)] font-black leading-tight">{answerText}</span>
    </div>
  );

  // ── 3: ranking (closest) ──
  if (scoring === "closest" && step >= 3) {
    const ranked = rankByDistance(
      entries.map((e) => {
        const r = readOf(e);
        return { teamId: e.team.id, distance: r === null ? null : Math.abs(r - facit) };
      }),
      [],
      1,
      1e-9,
    );
    return (
      <div className="flex w-full flex-1 flex-col items-center justify-center gap-[2.5vh]">
        {facitBar}
        <ol className="animate-fade-up grid w-[84vw] grid-cols-2 gap-x-[2vw] gap-y-[1.2vh]">
          {ranked.map((r) => {
            const e = entries.find((x) => x.team.id === r.teamId)!;
            const v = readOf(e);
            const s = scoreFor(r.teamId);
            return (
              <li key={r.teamId} className={`flex items-center gap-[1vw] rounded-[1vh] bg-pine-900/85 px-[1.2vw] py-[1.2vh] text-[min(1.8vw,2.6vh)] ring-1 ring-gold/15 ${r.rank === 1 ? "fun-rank-up ring-2 ring-gold" : ""}`}>
                <span className="tabular w-[2.4vw] font-bold text-gold">{r.rank ?? "–"}</span>
                <span className="h-[1vw] w-[1vw] rounded-full" style={{ background: teamColor(e.team.slot) }} />
                <span className="min-w-0 flex-1 truncate font-semibold">{e.team.name}</span>
                <span className="tabular text-cream/70">
                  {v === null ? (e.text || e.path ? "ugyldig" : "intet svar") : `${formatNumber(v, unit)} (±${formatNumber(r.distance!)})`}
                </span>
                <span className="tabular w-[4vw] text-right font-bold text-gold">{s ? signed(s.points) : ""}</span>
                <span className="tabular w-[4vw] text-right text-cream/40">{totals.get(r.teamId) ?? 0} p</span>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  // ── 1 + 2: every answer at once; the facit and the points join on step 2 ──
  const n = entries.length;
  const drawings = reveal.input === "draw";
  const cols = n <= 3 ? Math.max(1, n) : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : n === 9 ? 3 : n <= 12 ? 4 : 5;
  const rows = Math.ceil(Math.max(1, n) / cols);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-[2vh] px-[3vw] pb-[2vh]">
      {showFacit ? (
        facitBar
      ) : (
        <p className="animate-fade-up shrink-0 text-[min(2.2vw,3.2vh)] font-semibold uppercase tracking-[0.3em] text-gold">Holdenes svar</p>
      )}
      {n === 0 && <p className="text-[2vw] text-cream/50">Ingen hold har svaret</p>}
      <div
        className="grid min-h-0 w-full flex-1 content-center gap-[1.4vmin]"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`, maxWidth: "94vw" }}
      >
        {entries.map((e, i) => {
          const s = scoreFor(e.team.id);
          const j = (e.answer?.judgment ?? {}) as ClosestJudgment & PartsJudgment;
          const answered = !!(e.text || e.path);
          const right = showFacit && !!s && s.points > 0;
          const wrong = showFacit && answered && !right;
          const v = scoring === "closest" ? readOf(e) : null;
          return (
            // the pop-in lives on the wrapper so it doesn't hold the card's opacity/ring (fill-mode "both")
            <div key={e.team.id} className="animate-pop flex min-h-0" style={{ animationDelay: `${i * 60}ms` }}>
            <figure
              className={`relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.4vmin] transition-[opacity,box-shadow,background-color] duration-500 ${
                right ? "bg-pine-800 ring-[0.5vmin] ring-emerald-300" : "bg-pine-900/90 ring-1 ring-gold/20"
              } ${wrong ? "opacity-50" : ""} ${showFacit && !answered ? "opacity-30" : ""}`}
            >
              <span className="absolute inset-x-0 top-0 h-[0.6vmin]" style={{ background: teamColor(e.team.slot) }} />
              <figcaption className="flex shrink-0 items-center gap-[0.8vmin] px-[1.4vmin] pt-[1.4vmin] text-[min(1.5vw,2.3vh)] font-semibold text-cream/80">
                <span className="h-[1.4vmin] w-[1.4vmin] shrink-0 rounded-full" style={{ background: teamColor(e.team.slot) }} />
                <span className="truncate">{e.team.name}</span>
              </figcaption>

              {drawings && e.path ? (
                <div className="relative m-[1vmin] min-h-0 flex-1 overflow-hidden rounded-[1vmin] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={publicImageUrl(e.path, e.answer!.submitted_at)} alt={`Tegning fra ${e.team.name}`} className="absolute inset-0 h-full w-full object-contain" />
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 items-center justify-center px-[1.6vmin] pb-[1vmin]">
                  <p
                    className={`line-clamp-5 text-center font-black leading-[1.1] [overflow-wrap:anywhere] ${e.text ? (right ? "text-emerald-100" : "text-cream") : "text-[min(2vw,3vh)] font-semibold italic text-cream/35"}`}
                    style={e.text ? { fontSize: answerFont(e.text, cols, rows) } : undefined}
                  >
                    {e.text ?? (e.path ? "(tegning)" : "intet svar")}
                  </p>
                </div>
              )}

              {showFacit && answered && (scoring === "closest" || scoring === "manual-parts") && (
                <div className="animate-fade-up shrink-0 px-[1.4vmin] pb-[1.2vmin] text-center text-[min(1.6vw,2.4vh)] font-semibold" style={{ animationDelay: `${300 + i * 70}ms` }}>
                  {scoring === "closest" ? (
                    <span className="tabular text-gold-soft">
                      {j.invalid || v === null ? "ugyldig" : `${formatNumber(v, unit)} · ±${formatNumber(Math.abs(v - facit))}`}
                    </span>
                  ) : (
                    <span className="flex flex-wrap justify-center gap-x-[1vmin]">
                      {parts.map((p, pi) => (
                        <span key={p} className={(j.parts ?? [])[pi] ? "text-emerald-300" : "text-[#ff8a8d] line-through"}>
                          {(j.parts ?? [])[pi] ? "✓" : "✗"} {p}
                        </span>
                      ))}
                    </span>
                  )}
                </div>
              )}

              {showFacit && s && answered && (
                <span
                  className={`animate-pop tabular absolute right-[1.2vmin] top-[1.2vmin] rounded-full px-[1.4vmin] py-[0.4vmin] text-[min(2.4vw,3.6vh)] font-black shadow-lg ${
                    s.points > 0 ? "bg-gold text-ink" : "bg-ink/85 text-cream/70"
                  }`}
                  style={{ animationDelay: `${300 + i * 70}ms` }}
                >
                  {signed(s.points)}
                </span>
              )}
            </figure>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** As big as the card allows: short answers huge, long ones wrap onto up to five lines. */
function answerFont(text: string, cols: number, rows: number) {
  const len = text.length;
  const longestWord = Math.max(3, ...text.split(/\s+/).map((w) => w.length));
  const lines = Math.min(5, Math.max(1, Math.ceil(len / 16)));
  const perLine = Math.max(longestWord, Math.ceil(len / lines));
  const w = ((90 / cols) * 0.85) / (0.62 * perLine); // vw
  const h = ((64 / rows) * 0.55) / lines / 1.1; // vh
  return `min(${Math.min(w, 8).toFixed(2)}vw, ${Math.min(h, 14).toFixed(2)}vh)`;
}

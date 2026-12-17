import { rankByDistance } from "../../ranking.ts";
import type { ClosestJudgment, ManualJudgment, PartsJudgment, Question, ScoreAnswer, ScoreResult } from "../types.ts";

// A "draw" answer is either typed text { text } (the default – "fritekst") or an uploaded drawing { path } (round.input = "draw").

export function drawPath(v: unknown): string | null {
  const p = (v as { path?: unknown } | null)?.path;
  return typeof p === "string" && p ? p : null;
}

export function drawText(v: unknown): string | null {
  const t = (v as { text?: unknown } | null)?.text;
  return typeof t === "string" && t.trim() ? t.trim() : null;
}

/** The team handed something in (a drawing or a non-empty text). */
export const drawAnswered = (v: unknown) => !!(drawPath(v) || drawText(v));

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/**
 * The first number in a typed answer, read the Danish way: "10.800" = 10800, "3,5" = 3.5, "1.234,5" = 1234.5,
 * "ca. 300 stk" = 300, "10 800" = 10800. A single dot not followed by exactly three digits is a decimal point ("3.5").
 */
export function readNumber(text: string): number | null {
  const m = text.match(/-?\d(?:[\d.,]|\s(?=\d{3}(?!\d)))*/);
  if (!m) return null;
  let s = m[0].replace(/\s/g, "").replace(/[.,]+$/, "");
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  const dot = s.includes(".");
  const comma = s.includes(",");
  if (dot && comma) {
    const dec = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
    s = s.replace(dec === "." ? /,/g : /\./g, "").replace(dec, ".");
  } else if (dot || comma) {
    const sep = dot ? "." : ",";
    const thousands = new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`);
    // "10.800" / "1.000.000" are thousands; "3,5" is a decimal comma; "1,500" is ambiguous → Danish decimal comma unless several groups
    if (thousands.test(s) && (dot || s.split(",").length > 2)) s = s.split(sep).join("");
    else s = s.split(sep).length > 2 ? s.split(sep).join("") : s.replace(sep, ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** Lower-case letters and digits only – "Det er Chi!" and "det er chi" compare equal, "10.800" equals "10800". */
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLocaleLowerCase("da")
    .replace(/[^\p{L}\p{N}]/gu, "");

/** A typed answer matches the facit (alternatives in the facit can be separated by "/", e.g. "Chi / Kristus"). */
export function matchesFacit(text: string, facit: unknown): boolean {
  const t = normalize(text);
  if (!t) return false;
  return String(facit ?? "")
    .split("/")
    .map(normalize)
    .some((f) => f !== "" && f === t);
}

/** closest: the value used for the ranking – the quizmaster's reading, else the number in the typed text. */
export function closestRead(value: unknown, judgment: ClosestJudgment): number | null {
  if (judgment.invalid || !drawAnswered(value)) return null;
  if (finite(judgment.read)) return judgment.read;
  const t = drawText(value);
  return t ? readNumber(t) : null;
}

/** manual: the quizmaster's points, else (typed answers) full points when the text matches the facit. */
export function manualPoints(q: Question, value: unknown, judgment: ManualJudgment): { points: number; auto: boolean } {
  if (!drawAnswered(value)) return { points: 0, auto: false };
  if (finite(judgment.points) && q.manualPoints.includes(judgment.points)) return { points: judgment.points, auto: false };
  const t = drawText(value);
  return { points: t && matchesFacit(t, q.answer) ? Math.max(0, ...q.manualPoints) : 0, auto: true };
}

/**
 * Draw (fritekst) rounds are scored from the answers + the quizmaster's judgments:
 * - closest      – the number read off the answer (typed numbers are read automatically); ranked by |read − answer| → pointsByRank.
 *                  "ugyldig"/no answer = 0, ranked last.
 * - manual-parts – ✓/✗ per part (e.g. Sang, Kunstner) → pointsCorrect per ✓.
 * - manual       – the quizmaster's 0/1/2 (any value in manualPoints); a typed answer that matches the facit gets full points until judged.
 * Base points – the multiplier is applied centrally.
 */
export function scoreDraw(q: Question, answers: ScoreAnswer[]): ScoreResult[] {
  switch (q.scoring) {
    case "closest": {
      const facit = Number(q.answer);
      const read = new Map(answers.map((a) => [a.teamId, closestRead(a.value, (a.judgment ?? {}) as ClosestJudgment)] as const));
      return rankByDistance(
        answers.map((a) => ({ teamId: a.teamId, distance: read.get(a.teamId) == null ? null : Math.abs(read.get(a.teamId)! - facit) })),
        q.pointsByRank,
        1,
        1e-9,
      ).map((r) => {
        const j = (answers.find((a) => a.teamId === r.teamId)?.judgment ?? {}) as ClosestJudgment;
        return {
          teamId: r.teamId,
          points: r.points,
          rank: r.rank,
          detail: { read: read.get(r.teamId) ?? null, invalid: !!j.invalid, deviation: r.distance },
        };
      });
    }
    case "manual-parts":
      return answers.map((a) => {
        const parts = drawAnswered(a.value) ? ((a.judgment ?? {}) as PartsJudgment).parts ?? [] : [];
        const ok = q.parts.map((_, i) => parts[i] === true);
        return { teamId: a.teamId, points: ok.filter(Boolean).length * q.pointsCorrect, detail: { parts: ok } };
      });
    case "manual":
    default:
      return answers.map((a) => {
        const m = manualPoints(q, a.value, (a.judgment ?? {}) as ManualJudgment);
        return { teamId: a.teamId, points: m.points, detail: { auto: m.auto } };
      });
  }
}

/** closest: this answer still needs the quizmaster to read a value (or mark it "ugyldig"). */
export function needsReading(value: unknown, judgment: ClosestJudgment): boolean {
  return drawAnswered(value) && !judgment.invalid && closestRead(value, judgment) === null;
}

/** closest: every answer has a value (read or typed) or is marked "ugyldig" (then the ranking can be computed). */
export function drawJudgingComplete(q: Question, answers: ScoreAnswer[]): boolean {
  if (q.scoring !== "closest") return true;
  return answers.every((a) => !needsReading(a.value, (a.judgment ?? {}) as ClosestJudgment));
}

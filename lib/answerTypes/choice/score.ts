import { countryName } from "../../countries.ts";
import type { ChoiceOption, Question, ScoreAnswer, ScoreResult } from "../types.ts";

export const LETTERS = ["A", "B", "C", "D"];
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 4;

const isCode = (c: unknown): c is string => typeof c === "string" && /^[A-Z]{2}$/.test(c);

/** The options from quiz.json / a payload, cleaned (bad entries become empty options). */
export function choiceOptions(v: unknown): ChoiceOption[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, MAX_OPTIONS).map((o) => {
    const x = (o ?? {}) as { text?: unknown; country?: unknown };
    return { text: typeof x.text === "string" ? x.text.trim() : "", country: isCode(x.country) ? x.country : null };
  });
}

/** What to show for an option: its text, or the country name if it only has a flag. */
export const optionLabel = (o: ChoiceOption | undefined) => (!o ? "–" : o.text || (o.country ? countryName(o.country) : "–"));

/** The team's chosen option index (null = no/invalid answer). */
export function choiceIndex(v: unknown, optionCount = MAX_OPTIONS): number | null {
  const c = (v as { choice?: unknown } | null)?.choice;
  return typeof c === "number" && Number.isInteger(c) && c >= 0 && c < optionCount ? c : null;
}

/** Correct option = pointsCorrect, wrong or no answer = 0. */
export function scoreChoice(q: Question, answers: ScoreAnswer[]): ScoreResult[] {
  const count = choiceOptions(q.extra.options).length;
  return answers.map((a) => {
    const choice = choiceIndex(a.value, count);
    const correct = choice === null ? null : choice === q.answer;
    return { teamId: a.teamId, points: correct ? q.pointsCorrect : 0, detail: { choice, correct } };
  });
}

import { countryName, isCountryCode as isCode } from "../../countries.ts";
import type { ChoiceOption, Question, ScoreAnswer, ScoreResult } from "../types.ts";

export const LETTERS = ["A", "B", "C", "D"];
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 4;

const isYear = (y: unknown): y is number => Number.isInteger(y) && Math.abs(y as number) <= 9999;

/** The options from quiz.json / a payload, cleaned (bad entries become empty options). */
export function choiceOptions(v: unknown): ChoiceOption[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, MAX_OPTIONS).map((o) => {
    const x = (o ?? {}) as { text?: unknown; country?: unknown; year?: unknown };
    return { text: typeof x.text === "string" ? x.text.trim() : "", country: isCode(x.country) ? x.country : null, year: isYear(x.year) ? x.year : null };
  });
}

/** The options as the teams may see them while answering – years would give the answer away (“Hvad kom først?”). */
export const publicOptions = (v: unknown): ChoiceOption[] => choiceOptions(v).map((o) => ({ text: o.text, country: o.country }));

/** “1984” / “500 f.Kr.” */
export const formatYear = (y: number) => (y < 0 ? `${-y} f.Kr.` : String(y));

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

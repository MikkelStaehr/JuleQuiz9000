// Per-type metadata shared by server (quiz loader, actions) and client (play/display/admin). Pure.
import { choiceOptions, formatYear, LETTERS, MAX_OPTIONS, MIN_OPTIONS, optionLabel, publicOptions } from "./choice/score.ts";
import type { AnswerTypeId, Question, TrueFalseLabels } from "./types.ts";

export interface TypeMeta {
  label: string;
  defaults: { timerSeconds: number; pointsByRank: number[]; pointsCorrect: number };
  /** Number of reveal steps the quizmaster clicks through (≥ 1). */
  revealSteps(revealPayload: Record<string, unknown> | null): number;
  /** Throws a message if the quiz.json question (with its round settings resolved) is invalid. */
  validate(q: Question): void;
  /** Public, type-specific fields stored in game_state when the question is shown (never the facit). */
  publicPayload(q: Question): Record<string, unknown>;
  /** Facit etc., stored in game_state at reveal. */
  revealPayload(q: Question): Record<string, unknown>;
  /** Human-readable facit. */
  answerText(q: Question): string;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function formatNumber(n: number, unit?: string | null): string {
  const s = n.toLocaleString("da-DK", { maximumFractionDigits: 2 });
  return unit ? `${s} ${unit}` : s;
}

export const DEFAULT_LABELS: TrueFalseLabels = { true: "SANDT", false: "FALSK" };

/** Reveal steps for draw (fritekst): 1 every team's answer, big · 2 facit + points (· 3 ranking for closest). */
export function drawRevealSteps(r: Record<string, unknown> | null) {
  return r?.scoring === "closest" ? 3 : 2;
}

export const META: Record<AnswerTypeId, TypeMeta> = {
  draw: {
    label: "Fritekst",
    defaults: { timerSeconds: 60, pointsByRank: [3, 2, 1], pointsCorrect: 1 },
    revealSteps: drawRevealSteps,
    validate(q) {
      if (!q.scoring) throw new Error('draw-runder skal have scoring: "closest" | "manual-parts" | "manual"');
      if (q.scoring === "closest" && !num(q.answer)) throw new Error("closest: answer skal være et tal");
      if (q.scoring !== "closest" && typeof q.answer !== "string") throw new Error("answer skal være en tekst (facit)");
      if (q.scoring === "manual-parts" && q.parts.length === 0) throw new Error('manual-parts kræver parts, fx ["Sang","Kunstner"]');
    },
    // input: "text" (default – the teams type the answer) or "draw" (round.input = "draw": a canvas)
    publicPayload: (q) => ({ scoring: q.scoring, unit: q.unit, parts: q.parts, input: q.drawing ? "draw" : "text" }),
    revealPayload: (q) => ({ answer: q.answer, scoring: q.scoring, unit: q.unit, parts: q.parts, input: q.drawing ? "draw" : "text" }),
    answerText: (q) => (q.scoring === "closest" ? formatNumber(q.answer as number, q.unit) : String(q.answer)),
  },

  geo: {
    label: "Kort",
    defaults: { timerSeconds: 60, pointsByRank: [3, 2, 1], pointsCorrect: 0 },
    revealSteps: () => 4, // 1 team pins · 2 facit pin · 3 lines + km (fit all) · 4 ranking
    validate(q) {
      const a = q.answer as { lat?: unknown; lng?: unknown; label?: unknown } | null;
      if (!a || !num(a.lat) || !num(a.lng) || typeof a.label !== "string") throw new Error("answer skal være { lat, lng, label }");
      if (Math.abs(a.lat) > 90 || Math.abs(a.lng) > 180) throw new Error("ugyldige koordinater");
      if (!q.mediaUrl) throw new Error("mediaUrl (Street View-screenshot) mangler");
      const m = q.extra.mapStart as { lat?: unknown; lng?: unknown; zoom?: unknown } | undefined;
      if (m && (!num(m.lat) || !num(m.lng) || !num(m.zoom))) throw new Error("mapStart skal være { lat, lng, zoom }");
    },
    publicPayload: (q) => ({ mapStart: q.extra.mapStart ?? null }),
    revealPayload: (q) => ({ answer: q.answer }),
    answerText: (q) => (q.answer as { label: string }).label,
  },

  "true-false": {
    label: "Sandt / falsk",
    defaults: { timerSeconds: 15, pointsByRank: [], pointsCorrect: 1 },
    revealSteps: (r) => (r?.revealMediaUrl ? 3 : 2), // 1 flip all choices · 2 facit + points · (3 revealMediaUrl)
    validate(q) {
      if (typeof q.answer !== "boolean") throw new Error("answer skal være true eller false");
      if (!q.labels.true || !q.labels.false) throw new Error("labels skal være { true, false }");
    },
    publicPayload: (q) => ({ labels: q.labels, wagerEnabled: q.wagerEnabled }),
    revealPayload: (q) => ({ answer: q.answer, labels: q.labels, revealMediaUrl: q.revealMediaUrl }),
    answerText: (q) => (q.answer ? q.labels.true : q.labels.false),
  },

  choice: {
    label: "Svarmuligheder",
    defaults: { timerSeconds: 20, pointsByRank: [], pointsCorrect: 1 },
    revealSteps: (r) => (r?.revealMediaUrl ? 3 : 2), // 1 who chose what · 2 facit + points · (3 revealMediaUrl)
    validate(q) {
      const opts = choiceOptions(q.extra.options);
      if (!Array.isArray(q.extra.options) || opts.length < MIN_OPTIONS || (q.extra.options as unknown[]).length > MAX_OPTIONS)
        throw new Error(`options skal have ${MIN_OPTIONS}–${MAX_OPTIONS} svarmuligheder`);
      opts.forEach((o, i) => {
        if (!o.text && !o.country) throw new Error(`svarmulighed ${LETTERS[i]} mangler tekst eller land`);
        if (o.text.length > 80) throw new Error(`svarmulighed ${LETTERS[i]} er for lang (maks 80 tegn)`);
        const raw = (q.extra.options as { year?: unknown }[])[i]?.year;
        if (raw !== undefined && raw !== null && o.year === null) throw new Error(`svarmulighed ${LETTERS[i]}: årstal skal være et helt tal, fx 1984`);
      });
      if (!Number.isInteger(q.answer) || (q.answer as number) < 0 || (q.answer as number) >= opts.length)
        throw new Error("answer skal pege på en af svarmulighederne (0 = A, 1 = B …)");
    },
    publicPayload: (q) => ({ options: publicOptions(q.extra.options) }),
    revealPayload: (q) => ({ answer: q.answer, options: choiceOptions(q.extra.options), revealMediaUrl: q.revealMediaUrl }),
    answerText: (q) => {
      const o = choiceOptions(q.extra.options)[q.answer as number];
      return `${LETTERS[q.answer as number]}: ${optionLabel(o)}${o?.year != null ? ` (${formatYear(o.year)})` : ""}`;
    },
  },
};

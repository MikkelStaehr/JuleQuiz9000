import { test } from "node:test";
import assert from "node:assert/strict";
import { META } from "../meta.ts";
import { scoreQuestion } from "../scoring.ts";
import { byTeam, makeQuestion } from "../testing.ts";
import { choiceOptions, optionLabel, publicOptions, scoreChoice } from "./score.ts";

const OPTIONS = [{ text: "Japan", country: "JP" }, { text: "USA" }, { text: "", country: "AU" }, { text: "Brasilien" }];

test("choice: correct option = pointsCorrect, wrong/no/invalid answer = 0", () => {
  const q = makeQuestion("choice", 0, { extra: { options: OPTIONS } });
  const r = byTeam(
    scoreChoice(q, [
      { teamId: "right", value: { choice: 0 }, wager: null },
      { teamId: "wrong", value: { choice: 2 }, wager: null },
      { teamId: "none", value: null, wager: null },
      { teamId: "outOfRange", value: { choice: 7 }, wager: null },
      { teamId: "boolean", value: { choice: true }, wager: null },
    ]),
  );
  assert.deepEqual(
    [r.right.points, r.wrong.points, r.none.points, r.outOfRange.points, r.boolean.points],
    [1, 0, 0, 0, 0],
  );
  assert.equal(r.right.detail.correct, true);
  assert.equal(r.outOfRange.detail.choice, null);
});

test("choice: the round multiplier applies", () => {
  const q = makeQuestion("choice", 1, { extra: { options: OPTIONS }, pointsCorrect: 2, pointMultiplier: 2 });
  const [r] = scoreQuestion(q, [{ teamId: "a", value: { choice: 1 }, wager: null }]);
  assert.equal(r.points, 4);
});

test("choice: validation – 2–4 options, each with text or a country, answer must point at one", () => {
  const ok = makeQuestion("choice", 3, { extra: { options: OPTIONS } });
  assert.doesNotThrow(() => META.choice.validate(ok));
  assert.throws(() => META.choice.validate(makeQuestion("choice", 0, { extra: { options: [{ text: "Kun én" }] } })));
  assert.throws(() => META.choice.validate(makeQuestion("choice", 4, { extra: { options: OPTIONS } })));
  assert.throws(() => META.choice.validate(makeQuestion("choice", 0, { extra: { options: [{ text: "A" }, { text: " " }] } })));
});

test("choice: an option with only a flag is named after the country; facit text has the letter", () => {
  const opts = choiceOptions(OPTIONS);
  assert.equal(optionLabel(opts[0]), "Japan");
  assert.equal(optionLabel(opts[2]), "Australien");
  assert.equal(META.choice.answerText(makeQuestion("choice", 2, { extra: { options: OPTIONS } })), "C: Australien");
});

test("choice: the public payload never contains the facit", () => {
  const p = META.choice.publicPayload(makeQuestion("choice", 2, { extra: { options: OPTIONS } }));
  assert.equal("answer" in p, false);
  assert.equal((p.options as unknown[]).length, 4);
});

test("years: parsed, hidden from the teams, shown in the facit", () => {
  const options = [{ text: "Nissebanden", year: 1984 }, { text: "The Julekalender", year: 1991 }];
  assert.deepEqual(choiceOptions(options).map((o) => o.year), [1984, 1991]);
  assert.deepEqual(choiceOptions([{ text: "x", year: "1984" }, { text: "y", year: 19.5 }]).map((o) => o.year), [null, null]);
  assert.ok(publicOptions(options).every((o) => !("year" in o)));

  const q = makeQuestion("choice", 0, { extra: { options } });
  META.choice.validate(q);
  assert.ok((META.choice.publicPayload(q).options as object[]).every((o) => !("year" in o)), "public payload must not leak the years");
  assert.deepEqual((META.choice.revealPayload(q).options as { year: number }[]).map((o) => o.year), [1984, 1991]);
  assert.equal(META.choice.answerText(q), "A: Nissebanden (1984)");
  assert.throws(() => META.choice.validate(makeQuestion("choice", 0, { extra: { options: [{ text: "a", year: "84" }, { text: "b" }] } })), /årstal/);
});

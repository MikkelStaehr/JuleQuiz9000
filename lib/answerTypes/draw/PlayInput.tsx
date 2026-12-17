"use client";

import { DrawingCanvas } from "@/components/DrawingCanvas";
import type { PlayInputProps } from "../ui";

const MAX_TEXT = 200;

/**
 * Fritekst: one big text field (saved as you type, changeable until the timer locks).
 * Rounds with input: "draw" get the canvas instead (pen/eraser/undo/clear) – the container uploads the PNG at lock.
 */
export default function DrawPlayInput({ q, value, onChange, disabled, canvasRef, persistKey }: PlayInputProps) {
  const scoring = q.payload.scoring as string | undefined;
  const parts = (q.payload.parts as string[] | undefined) ?? [];
  const unit = (q.payload.unit as string | undefined) ?? "";
  const drawing = q.payload.input === "draw";

  if (drawing) {
    const hint =
      scoring === "manual-parts" && parts.length
        ? `Tegn eller skriv: ${parts.join(" + ")}`
        : scoring === "closest"
          ? `Skriv/tegn jeres bud${unit ? ` (${unit})` : ""} – tydeligt!`
          : null;
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        {hint && <p className="shrink-0 text-center text-sm font-semibold text-gold">{hint}</p>}
        <div className="min-h-0 flex-1">
          <DrawingCanvas ref={canvasRef} disabled={disabled} persistKey={persistKey} />
        </div>
      </div>
    );
  }

  const text = typeof (value as { text?: unknown } | null)?.text === "string" ? (value as { text: string }).text : "";
  const hint =
    scoring === "manual-parts" && parts.length
      ? `Skriv: ${parts.join(" + ")}`
      : scoring === "closest"
        ? `Skriv jeres bud${unit ? ` (${unit})` : ""} – et tal`
        : "Skriv jeres svar";
  return (
    <div className="flex flex-1 flex-col justify-center gap-3">
      <label htmlFor="fritekst" className="text-center text-sm font-semibold uppercase tracking-[0.2em] text-gold">
        {hint}
      </label>
      <textarea
        id="fritekst"
        value={text}
        onChange={(e) => onChange({ text: e.target.value.slice(0, MAX_TEXT) })}
        disabled={disabled}
        rows={scoring === "manual-parts" ? 3 : 2}
        maxLength={MAX_TEXT}
        inputMode={scoring === "closest" ? "decimal" : "text"}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        onKeyDown={(e) => {
          // Enter closes the keyboard (the answer is already saved) – except for multi-part answers
          if (e.key === "Enter" && scoring !== "manual-parts") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        placeholder={scoring === "closest" ? "fx 1.250" : "Jeres svar …"}
        className="w-full resize-none rounded-2xl border-2 border-gold/40 bg-pine-950/80 px-4 py-4 text-center text-2xl font-bold text-cream shadow-inner outline-none transition placeholder:font-normal placeholder:text-cream/25 focus:border-gold disabled:opacity-70 sm:text-3xl"
      />
    </div>
  );
}

"use client";

import { useEffect, type ReactNode } from "react";
import type { CardioStep } from "../log/[sessionId]/cardio-timer";

// what the page knows about the run: speeds, distance, how to end it
export type RunControls = {
  // null when the machine has no speed to change (bike, hill walk)
  speed: { shown: string; unit: string; stepText: string; planText: string; onSlower: () => void; onFaster: () => void } | null;
  walking: boolean;
  onWalk: (() => void) | null;
  distance: string | null;
  finishText: string;
  onFinish: () => void;
  // the run was thrown away: forget its distance and speed changes too
  onDiscard: () => void;
  saving: boolean;
  error: string | null;
  // small print for the paused screen, like switching machine
  pausedExtra?: ReactNode;
};

type Props = RunControls & {
  running: boolean;
  steps: CardioStep[];
  stepIndex: number;
  stepLeft: string;
  totalLeft: string;
  fractionDone: number;
  flashing: boolean;
  nextLabel: string | null;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onNextStep: () => void;
};

// the whole phone while you're running. nothing scrolls, nothing is small,
// and the two speed buttons fill the lower half so a bouncing thumb can't
// miss. anything that ends or changes the session sits behind pause.
export function RunScreen(p: Props) {
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  const step = p.steps[p.stepIndex];
  const shell = "fixed inset-0 z-50 flex touch-manipulation select-none flex-col gap-3 px-4";
  const pad = { paddingTop: "max(env(safe-area-inset-top), 1rem)", paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" };

  if (!p.running) {
    return (
      <div role="dialog" aria-label="Run paused" className={`${shell} overflow-y-auto bg-(--background)`} style={pad}>
        <div className="flex flex-1 flex-col justify-center gap-2 text-center">
          <h2 className="display text-[40px] leading-none">Paused</h2>
          <p className="text-[17px] text-(--muted)">
            {p.totalLeft} left{p.distance ? `, ${p.distance} so far` : ""}
          </p>
        </div>
        <button type="button" onClick={p.onResume} disabled={p.saving} className="btn btn-primary h-28 w-full text-[28px]">
          Resume
        </button>
        <button type="button" onClick={p.onFinish} disabled={p.saving} className="btn btn-secondary h-28 w-full text-[24px]">
          {p.saving ? "Saving…" : p.finishText}
        </button>
        {p.error && <p className="text-center text-[15px] text-(--danger)">{p.error}</p>}
        <div className="flex min-h-12 flex-wrap items-center justify-center gap-2">
          {p.pausedExtra}
          <button type="button" onClick={p.onReset} disabled={p.saving} className="h-12 px-4 text-[15px] font-semibold text-(--muted)">
            Throw it away
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Run"
      className={`${shell} transition-colors duration-200 ${p.flashing ? "bg-(--accent) text-(--accent-contrast)" : "bg-(--background)"}`}
      style={pad}
    >
      <div className={`h-2 overflow-hidden rounded-full ${p.flashing ? "bg-current/25" : "bg-(--surface-2)"}`}>
        <div className={`h-full rounded-full ${p.flashing ? "bg-current" : "bg-(--accent)"}`} style={{ width: `${p.fractionDone * 100}%` }} />
      </div>
      <div className="flex items-baseline justify-between text-[17px] font-semibold">
        <span>{p.totalLeft} left</span>
        {p.distance && <span>{p.distance}</span>}
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
        <div className="num text-[min(32vw,17vh)] leading-[0.9]">{p.speed ? p.speed.shown : step?.label}</div>
        {p.speed && <div className="text-[19px] font-semibold">{p.speed.unit}{p.walking ? ", walking" : p.speed.planText ? `, ${p.speed.planText}` : ""}</div>}
        {!p.speed && step?.sub && <div className="mt-2 text-[19px] font-semibold leading-snug">{step.sub}</div>}
        <div className="num mt-3 text-[min(18vw,10vh)] leading-none">{p.stepLeft}</div>
        {p.nextLabel && <div className="mt-1 text-[19px] font-semibold">then {p.nextLabel}</div>}
      </div>

      {p.speed && !p.walking && (
        <div className="grid h-[25vh] shrink-0 grid-cols-2 gap-3">
          <SpeedButton label="Slower" sign="−" amount={p.speed.stepText} onTap={p.speed.onSlower} />
          <SpeedButton label="Faster" sign="+" amount={p.speed.stepText} onTap={p.speed.onFaster} />
        </div>
      )}
      <div className={`grid shrink-0 gap-3 ${p.onWalk ? (p.walking ? "h-[25vh] grid-cols-[2fr_1fr]" : "h-20 grid-cols-2") : "h-20 grid-cols-2"}`}>
        {p.onWalk ? (
          <button type="button" onClick={p.onWalk} className={`btn h-full text-[22px] ${p.walking ? "btn-primary" : "btn-secondary"}`} style={{ borderRadius: 24 }}>
            {p.walking ? "Run again" : "Walk"}
          </button>
        ) : (
          <button type="button" onClick={p.onNextStep} className="btn btn-secondary h-full text-[22px]" style={{ borderRadius: 24 }}>
            Next step
          </button>
        )}
        <button type="button" onClick={p.onPause} className="btn btn-secondary h-full text-[22px]" style={{ borderRadius: 24 }}>
          Pause
        </button>
      </div>
    </div>
  );
}

function SpeedButton({ label, sign, amount, onTap }: { label: string; sign: string; amount: string; onTap: () => void }) {
  return (
    <button type="button" onClick={onTap} className="btn btn-secondary flex h-full flex-col items-center justify-center gap-0" style={{ borderRadius: 28 }} aria-label={`${label} by ${amount}`}>
      <span className="text-[72px] font-semibold leading-[0.8]">{sign}</span>
      <span className="mt-3 text-[19px] font-semibold">{amount}</span>
    </button>
  );
}

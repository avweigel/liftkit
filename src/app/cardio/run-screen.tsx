"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { CardioStep } from "../log/[sessionId]/cardio-timer";

// what the page knows about the run: speeds, distance, how to end it
export type RunControls = {
  // null when there's nothing to change (bike, rower). pair is the hill walk,
  // where speed and incline both change and neither can be the small print
  speed: { pair?: Array<{ shown: string; unit: string; fresh: boolean; step: string; names: [string, string]; onDown: () => void; onUp: () => void }>; next?: string | null; shown: string; unit: string; cue: string | null; note: string | null; names: [string, string]; stepText: string; planText: string; onSlower: () => void; onFaster: () => void } | null;
  walking: boolean;
  onWalk: (() => void) | null;
  // something to switch on or off mid-run, without pausing
  toggle: { label: string; on: boolean; onChange: (on: boolean) => void } | null;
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
  // how far into the current step, 0 to 1
  stepFraction: number;
  flashing: boolean;
  nextLabel: string | null;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onNextStep: () => void;
};

// a switch or an extra line takes a row, so the rest gives up a little height for it.
// the whole phone while you're running. nothing scrolls, nothing is small,
// and the two speed buttons fill the lower half so a bouncing thumb can't
// miss. anything that ends or changes the session sits behind pause.
export function RunScreen(p: Props) {
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // safari shows a strip of the page under its own toolbar, so the page
    // behind is hidden, not just covered
    document.body.dataset.running = "1";
    return () => {
      document.body.style.overflow = before;
      delete document.body.dataset.running;
    };
  }, []);

  const step = p.steps[p.stepIndex];
  const compact = !!p.toggle || !!p.speed?.cue || !!p.speed?.note;
  const backToFlat = !!p.speed && /%/.test(step?.label ?? "") && !/%/.test(p.steps[p.stepIndex + 1]?.label ?? "%");
  const shell = "run-screen fixed inset-0 z-50 flex touch-manipulation select-none flex-col gap-3 px-4";
  const pad = { paddingTop: "max(env(safe-area-inset-top), 1rem)", paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" };

  if (!p.running) {
    return (
      <div role="dialog" aria-label="Run paused" className={`${shell} overflow-y-auto bg-(--background)`} style={pad}>
        <RunMap steps={p.steps} stepIndex={p.stepIndex} stepFraction={p.stepFraction} />
        <div className="flex flex-1 flex-col justify-center gap-2 text-center">
          <h2 className="display text-[40px] leading-none">Paused</h2>
          <p className="text-[17px] text-(--muted)">
            {p.totalLeft} left{p.distance ? `, ${p.distance} done` : ""}
          </p>
        </div>
        <button type="button" onClick={p.onResume} disabled={p.saving} className="btn btn-primary h-28 w-full text-[28px]">
          Resume
        </button>
        <button type="button" onClick={p.onFinish} disabled={p.saving} className="btn btn-secondary h-28 w-full text-[24px]">
          {p.saving ? "Saving…" : p.finishText}
        </button>
        {p.error && <p className="text-center text-[15px] text-(--danger)">{p.error}</p>}
        {p.toggle && <LiveToggle {...p.toggle} />}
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
      <RunMap steps={p.steps} stepIndex={p.stepIndex} stepFraction={p.stepFraction} inverted={p.flashing} low={compact} />
      <div className="flex items-baseline justify-between text-[17px] font-semibold">
        <span>{p.totalLeft} left</span>
        {p.distance && <span>{p.distance}</span>}
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
        {p.speed?.pair ? (
          <div className="grid w-full grid-cols-2 gap-2">
            {p.speed.pair.map((n) => (
              <div key={n.names[0]} className={n.fresh && !p.flashing ? "text-(--accent)" : ""}>
                <div className="num text-[min(21vw,13vh)] leading-[0.9]">{n.shown}</div>
                <div className="text-[19px] font-semibold">{n.unit}</div>
              </div>
            ))}
          </div>
        ) : (
        <div className={`num leading-[0.9] ${compact ? "text-[min(32vw,13vh)]" : "text-[min(32vw,17vh)]"}`}>{p.speed ? p.speed.shown : step?.label}</div>
        )}
        {p.speed && !p.speed.pair && <div className="text-[19px] font-semibold">{p.speed.unit}{p.walking ? ", walking" : p.speed.planText ? `, ${p.speed.planText}` : ""}</div>}
        {p.speed?.cue && <div className={`mt-1 text-[22px] font-semibold ${p.flashing ? "" : "text-(--accent)"}`}>{p.speed.cue}</div>}
        {p.speed?.note && <div className="mt-1 max-w-[20rem] text-[16px] leading-snug">{p.speed.note}</div>}
        {!p.speed && step?.sub && <div className="mt-2 text-[19px] font-semibold leading-snug">{step.sub}</div>}
        <div className={`num leading-none ${compact ? "mt-2 text-[min(18vw,8vh)]" : "mt-3 text-[min(18vw,10vh)]"}`}>{p.stepLeft}</div>
        {p.nextLabel && <div className="mt-1 text-[19px] font-semibold">then {p.speed?.next ?? p.nextLabel}{backToFlat ? ", 0%" : ""}</div>}
      </div>

      {p.toggle && <LiveToggle {...p.toggle} />}

      {p.speed?.pair && (
        <div className="grid h-[20vh] shrink-0 grid-cols-2 gap-5">
          {p.speed.pair.map((n) => (
            <div key={n.names[0]} className="grid grid-cols-2 gap-2">
              <SpeedButton label={n.names[0]} sign="−" amount={n.step} onTap={n.onDown} narrow />
              <SpeedButton label={n.names[1]} sign="+" amount={n.step} onTap={n.onUp} narrow />
            </div>
          ))}
        </div>
      )}
      {p.speed && !p.speed.pair && !p.walking && (
        <div className={`grid shrink-0 grid-cols-2 gap-3 ${compact ? "h-[20vh]" : "h-[25vh]"}`}>
          <SpeedButton label={p.speed.names[0]} sign="−" amount={p.speed.stepText} onTap={p.speed.onSlower} />
          <SpeedButton label={p.speed.names[1]} sign="+" amount={p.speed.stepText} onTap={p.speed.onFaster} />
        </div>
      )}
      <div className={`grid shrink-0 gap-3 ${p.onWalk ? (p.walking ? "h-[25vh] grid-cols-[2fr_1fr]" : "h-20 grid-cols-2") : p.speed ? "h-20 grid-cols-1" : "h-20 grid-cols-2"}`}>
        {p.onWalk ? (
          <button type="button" onClick={p.onWalk} className={`btn h-full text-[22px] ${p.walking ? "btn-primary" : "btn-secondary"}`} style={{ borderRadius: 24 }}>
            {p.walking ? "Run" : "Walk"}
          </button>
        ) : p.speed ? null : (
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

// the whole run as a skyline: wide is long, tall is fast. behind you is
// filled, the one you're in fills as you go, the rest is still to come.
function RunMap({ steps, stepIndex, stepFraction, inverted = false, low = false }: { steps: CardioStep[]; stepIndex: number; stepFraction: number; inverted?: boolean; low?: boolean }) {
  if (steps.length === 0) return null;
  // the number on the label is the speed (or the incline on a hill walk).
  // stretched between slowest and fastest so a small climb still shows
  const values = steps.map((st) => parseFloat(st.label) || st.level || 0);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  return (
    <div className={`flex shrink-0 items-end gap-[3px] ${low ? "h-14" : "h-20"}`} aria-hidden>
      {steps.map((st, i) => {
        const now = i === stepIndex;
        const fill = i < stepIndex ? 1 : now ? stepFraction : 0;
        const track = inverted ? "bg-current/25" : now ? "bg-(--accent-line)" : "bg-(--border)";
        return (
          <div key={i} className="flex h-full basis-0 flex-col justify-end gap-1" style={{ flexGrow: st.seconds }}>
            <div className={`relative overflow-hidden rounded-[4px] ${track}`} style={{ height: `${22 + ((values[i] - min) / span) * 66}%` }}>
              <div className={`absolute inset-y-0 left-0 ${inverted ? "bg-current" : "bg-(--accent)"}`} style={{ width: `${fill * 100}%` }} />
            </div>
            <div className={`h-1 rounded-full ${now ? (inverted ? "bg-current" : "bg-(--foreground)") : ""}`} />
          </div>
        );
      })}
    </div>
  );
}

// the whole row is the target, so it can be hit at a run
function LiveToggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="btn btn-secondary flex h-14 w-full shrink-0 items-center justify-between gap-3 px-5 text-[17px]"
      style={{ borderRadius: 24 }}
    >
      <span className="truncate">{label}</span>
      <span aria-hidden className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors ${on ? "justify-end bg-(--accent)" : "justify-start bg-(--border)"}`}>
        <span className="h-6 w-6 rounded-full bg-white" />
      </span>
    </button>
  );
}

// a tap is 0.1, like the treadmill. holding it down keeps going.
function SpeedButton({ label, sign, amount, onTap, narrow = false }: { label: string; sign: string; amount: string; onTap: () => void; narrow?: boolean }) {
  const latest = useRef(onTap);
  useEffect(() => {
    latest.current = onTap;
  }, [onTap]);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const held = useRef(false);
  const stop = () => {
    if (wait.current) clearTimeout(wait.current);
    if (repeat.current) clearInterval(repeat.current);
    wait.current = null;
    repeat.current = null;
  };
  useEffect(() => stop, []);
  const press = () => {
    stop();
    held.current = false;
    wait.current = setTimeout(() => {
      held.current = true;
      latest.current();
      repeat.current = setInterval(() => latest.current(), 180);
    }, 450);
  };
  return (
    <button
      type="button"
      onPointerDown={press}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        // the end of a hold also arrives as a click: it already counted
        if (!held.current) latest.current();
        held.current = false;
      }}
      className={`btn btn-secondary flex h-full flex-col items-center justify-center gap-0 [-webkit-touch-callout:none] ${narrow ? "px-0" : ""}`}
      style={{ borderRadius: 28 }}
      aria-label={`${label} by ${amount}`}
    >
      <span className={`font-semibold leading-[0.8] ${narrow ? "text-[56px]" : "text-[72px]"}`}>{sign}</span>
      <span className="mt-3 text-[19px] font-semibold">{amount}</span>
    </button>
  );
}

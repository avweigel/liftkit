"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CardioStep } from "../log/[sessionId]/cardio-timer";

// what the page knows about the run: speeds, distance, how to end it
export type RunControls = {
  // null when there's nothing to set (bike, rower)
  dials: {
    speed: { shown: string; unit: string; by: string; fresh: boolean; onDown: () => void; onUp: () => void };
    incline: { value: number; by: string; fresh: boolean; onDown: () => void; onUp: () => void };
    note: string | null;
    next: string | null;
  } | null;
  walking: boolean;
  onWalk: (() => void) | null;
  // something to switch on or off mid-run, without pausing
  toggle: { label: string; on: boolean; onChange: (on: boolean) => void } | null;
  // run on past the plan to the next whole distance. now: worth showing
  // while you run, otherwise it waits on the paused screen
  more: { label: string; now: boolean; onTap: () => void } | null;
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

// the whole phone while you're running. nothing scrolls, nothing is small,
// and each half of a row is one big target, so a bouncing thumb can't
// miss. anything that ends or changes the session sits behind pause.
export function RunScreen(p: Props) {
  useEffect(() => {
    // iphones can put the touch areas of a fixed screen somewhere else than
    // where it's drawn when the page behind it is scrolled as it locks
    window.scrollTo(0, 0);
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
        {p.more && <MoreButton label={p.more.label} onTap={p.more.onTap} />}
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
      <RunMap steps={p.steps} stepIndex={p.stepIndex} stepFraction={p.stepFraction} inverted={p.flashing} low={!!p.dials} />
      <div className="flex items-baseline justify-between text-[17px] font-semibold">
        <span>{p.totalLeft} left</span>
        {p.distance && <span>{p.distance}</span>}
      </div>

      {p.dials ? (
        <>
          <div className="flex min-h-0 flex-1 flex-col justify-center">
            <DialRow names={["Slower", "Faster"]} amount="0.1" onDown={p.dials.speed.onDown} onUp={p.dials.speed.onUp} fixed={p.walking}>
              <div className={`num text-[min(23vw,14vh)] leading-[0.85] ${p.dials.speed.fresh && !p.flashing ? "text-(--accent)" : ""}`}>{p.dials.speed.shown}</div>
              <div className="mt-1 text-[16px] font-semibold">{[p.dials.speed.unit, p.dials.speed.by].filter(Boolean).join(", ")}</div>
            </DialRow>
            <DialRow names={["Lower the incline", "Raise the incline"]} amount="0.5%" onDown={p.dials.incline.onDown} onUp={p.dials.incline.onUp} lit={p.dials.incline.fresh && !p.flashing}>
              <div className="flex items-end justify-center gap-2">
                <Wedge incline={p.dials.incline.value} />
                <span className="num text-[min(13vw,8vh)] leading-[0.85]">{p.dials.incline.value}%</span>
              </div>
              <div className="mt-1.5 text-[16px] font-semibold">{p.dials.incline.fresh ? "Set incline now" : ["incline", p.dials.incline.by].filter(Boolean).join(", ")}</div>
            </DialRow>
            <div className="pt-2 text-center">
              <div className="num text-[min(15vw,8vh)] leading-none">{p.stepLeft}</div>
              {p.dials.next && <div className="mt-1 text-[18px] font-semibold">then {p.dials.next}</div>}
              {p.dials.note && <div className="mt-0.5 text-[15px] leading-snug">{p.dials.note}</div>}
            </div>
          </div>
          {p.toggle && p.more?.now ? (
            <div className="grid grid-cols-[1.2fr_1fr] gap-3">
              <LiveToggle {...p.toggle} label={p.toggle.label.split(",")[0]} />
              <MoreButton label={p.more.label.replace("Keep going", "Go on")} onTap={p.more.onTap} />
            </div>
          ) : p.toggle ? (
            <LiveToggle {...p.toggle} />
          ) : p.more?.now ? (
            <MoreButton label={p.more.label} onTap={p.more.onTap} />
          ) : null}
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
          <div className="num text-[min(32vw,17vh)] leading-[0.9]">{step?.label}</div>
          {step?.sub && <div className="mt-2 text-[19px] font-semibold leading-snug">{step.sub}</div>}
          <div className="num mt-3 text-[min(18vw,10vh)] leading-none">{p.stepLeft}</div>
          {p.nextLabel && <div className="mt-1 text-[19px] font-semibold">then {p.nextLabel}</div>}
        </div>
      )}

      <div className={`grid h-20 shrink-0 gap-3 ${p.onWalk && p.walking ? "grid-cols-[2fr_1fr]" : p.dials && !p.onWalk ? "grid-cols-1" : "grid-cols-2"}`}>
        {p.onWalk ? (
          <button type="button" onClick={p.onWalk} className={`btn h-full text-[22px] ${p.walking ? "btn-primary" : "btn-secondary"}`} style={{ borderRadius: 24 }}>
            {p.walking ? "Run" : "Walk"}
          </button>
        ) : p.dials ? null : (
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

// one thing the treadmill can do. the squares show where to aim, but the
// whole left half goes down and the whole right half goes up, number and
// all. fixed leaves the number and takes the buttons away
function DialRow({ names, amount, onDown, onUp, fixed = false, lit = false, children }: { names: [string, string]; amount: string; onDown: () => void; onUp: () => void; fixed?: boolean; lit?: boolean; children: ReactNode }) {
  return (
    <div className="relative flex max-h-[24vh] min-h-0 flex-1 items-center justify-center py-1.5">
      <div className={`absolute inset-x-0 inset-y-1.5 rounded-[28px] ${lit ? "bg-(--accent)" : ""}`} aria-hidden />
      {!fixed && (
        <>
          <HoldButton label={`${names[0]} by ${amount}`} onTap={onDown} className="absolute inset-y-0 left-0 w-1/2 justify-start">
            <Square sign="−" amount={amount} />
          </HoldButton>
          <HoldButton label={`${names[1]} by ${amount}`} onTap={onUp} className="absolute inset-y-0 right-0 w-1/2 justify-end">
            <Square sign="+" amount={amount} />
          </HoldButton>
        </>
      )}
      <div className={`pointer-events-none relative text-center ${lit ? "text-(--accent-contrast)" : ""}`}>{children}</div>
    </div>
  );
}

function Square({ sign, amount }: { sign: string; amount: string }) {
  return (
    <span className="flex aspect-square h-full max-h-[27vw] flex-col items-center justify-center rounded-[28px] bg-(--surface-2) text-(--foreground) group-data-[down]:bg-(--accent) group-data-[down]:text-(--accent-contrast)">
      <span className="text-[52px] font-semibold leading-[0.7]">{sign}</span>
      <span className="mt-2.5 text-[15px] font-semibold">{amount}</span>
    </span>
  );
}

// the hill itself, steeper as the number goes up. flat is a flat line
function Wedge({ incline }: { incline: number }) {
  const rise = Math.min(40, incline * 2.9);
  return (
    <svg viewBox="0 0 60 44" className="h-[min(11vw,7vh)] w-auto" aria-hidden>
      <path d={`M2 42 L58 42 L58 ${42 - rise} Z`} fill="currentColor" opacity="0.35" />
      <path d={`M2 42 L58 ${42 - rise}`} stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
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

function MoreButton({ label, onTap }: { label: string; onTap: () => void }) {
  return (
    <button type="button" onClick={onTap} className="btn btn-secondary h-14 w-full shrink-0 px-2 text-[17px]" style={{ borderRadius: 24 }}>
      {label}
    </button>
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
      className="btn btn-secondary flex h-14 w-full shrink-0 items-center justify-between gap-2 px-4 text-[17px]"
      style={{ borderRadius: 24 }}
    >
      <span className="truncate">{label}</span>
      <span aria-hidden className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors ${on ? "justify-end bg-(--accent)" : "justify-start bg-(--border)"}`}>
        <span className="h-6 w-6 rounded-full bg-white" />
      </span>
    </button>
  );
}

// counts when the finger lands, not when it lifts. a click needs the finger
// to come off where it went down, and at a run it often doesn't. holding
// keeps going. the square lights up so you know it took
const HOLD_MS = 450;
const REPEAT_MS = 180;
function HoldButton({ label, onTap, className, children }: { label: string; onTap: () => void; className: string; children: ReactNode }) {
  const latest = useRef(onTap);
  useEffect(() => {
    latest.current = onTap;
  }, [onTap]);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const landed = useRef(false);
  const [down, setDown] = useState(false);
  const clear = () => {
    if (wait.current) clearTimeout(wait.current);
    if (repeat.current) clearInterval(repeat.current);
    wait.current = null;
    repeat.current = null;
  };
  const lift = () => {
    clear();
    setDown(false);
  };
  useEffect(() => clear, []);
  return (
    <button
      type="button"
      aria-label={label}
      data-down={down || undefined}
      onPointerDown={() => {
        clear();
        landed.current = true;
        setDown(true);
        latest.current();
        wait.current = setTimeout(() => {
          repeat.current = setInterval(() => latest.current(), REPEAT_MS);
        }, HOLD_MS);
      }}
      onPointerUp={lift}
      onPointerCancel={lift}
      onPointerLeave={lift}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        // a keyboard or a screen reader clicks without a finger landing
        if (!landed.current) latest.current();
        landed.current = false;
      }}
      className={`group flex touch-none items-center py-1.5 outline-offset-[-4px] [-webkit-touch-callout:none] ${className}`}
    >
      {children}
    </button>
  );
}

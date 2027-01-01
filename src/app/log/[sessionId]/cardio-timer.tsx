"use client";

import { useEffect, useRef, useState } from "react";
import { chime, chimeDeeper, keepAwake, unlockAudio } from "@/lib/display/chime";
import { useLocalizeDistance } from "@/lib/display/units";
import { RunScreen, type RunControls } from "../../cardio/run-screen";

// level is the treadmill incline. stretch steps have none and show by name.
// push is the end of the step before it, so lists show the two as one.
export type CardioStep = { label: string; seconds: number; level?: number; sub?: string; push?: boolean };
const listed = (st: CardioStep) => st.label !== "Get set" && !st.push;
const wholeSeconds = (steps: CardioStep[], i: number) => steps[i].seconds + (steps[i + 1]?.push ? steps[i + 1].seconds : 0);

// "20 min" in the reps, and optionally "Incline 3, 5, 7 (2 min each)" in
// the notes, turn a cardio exercise into a timer that calls out each change
export function parseCardio(
  reps: string,
  notes: string | null,
  // a Steps: note names each piece of the time instead of inclines
  stepsText: string | null = null,
): { totalSeconds: number; steps: CardioStep[] } | null {
  const m = reps.match(/(\d+)\s*min/i);
  if (!m) return null;
  const totalSeconds = Number(m[1]) * 60;
  const named = parseSteps(stepsText);
  if (named.length > 0) return { totalSeconds: named.reduce((t, s) => t + s.seconds, 0), steps: named };
  const pattern = (notes ?? "").match(/incline\s+([\d.,\s]+?)\s*\(\s*(\d+(?:\.\d+)?)\s*min each\s*\)/i);
  if (!pattern) return { totalSeconds, steps: [] };
  const each = Math.round(Number(pattern[2]) * 60);
  const steps = pattern[1]
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => ({ label: `${v}%`, seconds: each, level: Number(v) }));
  return { totalSeconds: steps.reduce((t, s) => t + s.seconds, 0), steps };
}

// "Open books left 45 s, Open books right 45 s, Cat-cow 1 min" from a
// Steps: note. Each piece is a name and a time. A name ending in a
// parenthesis keeps it as the sub line: "Press (shin into the floor) 10 s".
export function parseSteps(text: string | null): CardioStep[] {
  if (!text) return [];
  return text
    .split(/\s*[,;]\s*/)
    .map((piece) => {
      const m = piece.match(/^(.*?)\s*(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds|min|mins|minutes)\.?$/i);
      if (!m) return null;
      const n = Number(m[2]);
      const seconds = /^m/i.test(m[3]) ? Math.round(n * 60) : Math.round(n);
      const raw = m[1].trim();
      const sub = raw.match(/\(([^)]*)\)\s*$/);
      return {
        label: sub ? raw.slice(0, sub.index).trim() : raw,
        sub: sub ? sub[1] : undefined,
        seconds,
      } as CardioStep;
    })
    .filter((s): s is CardioStep => !!s && s.seconds > 0 && s.label.length > 0);
}

type SavedTimer = { endAt: number | null; leftMs: number };

function saveTimer(key: string | undefined, state: SavedTimer | null) {
  if (!key) return;
  try {
    if (state) window.localStorage.setItem(key, JSON.stringify(state));
    else window.localStorage.removeItem(key);
  } catch {}
}

// "Intervals: 65 s at 11 km/h, 60 s at 6 km/h" in the notes turns a
// sets x distance exercise into a timer: fast, easy, fast, ... The fast
// steps are the sets, so each one can log itself when it ends.
export type IntervalPlan = {
  steps: CardioStep[];
  workIndex: Map<number, number>;
  workSeconds: number;
  fastKmh: number;
};

export function parseIntervals(
  sets: number,
  notes: string | null,
  // the speed you're actually running the fast parts at, when you change it
  fastOverride?: number,
): IntervalPlan | null {
  const m = (notes ?? "").match(
    /intervals?:\s*(\d+)\s*s\s*at\s*([\d.]+)\s*km\/h\s*,\s*(\d+)\s*s\s*at\s*([\d.]+)\s*km\/h/i,
  );
  if (!m || sets < 1) return null;
  const [work, rest, easy] = [Number(m[1]), Number(m[3]), m[4]];
  const fastKmh = fastOverride ?? Number(m[2]);
  const fast = String(fastKmh);
  const steps: CardioStep[] = [];
  // step index of each fast effort -> its set number
  const workIndex = new Map<number, number>();
  for (let r = 1; r <= sets; r++) {
    workIndex.set(steps.length, r);
    steps.push({ label: `${fast} km/h`, sub: `Fast, effort ${r} of ${sets}`, seconds: work, level: 9 });
    if (r < sets) steps.push({ label: `${easy} km/h`, sub: "Easy, walk or jog", seconds: rest, level: 2 });
  }
  return { steps, workIndex, workSeconds: work, fastKmh };
}

export function CardioTimer({
  totalSeconds,
  steps,
  onComplete,
  nowLabel = "Incline now",
  onElapsed,
  onStepEnd,
  persistKey,
  big = false,
  autoStart = false,
  listSteps = false,
  runControls,
}: {
  // a machine session: once started, the run screen takes over the phone
  runControls?: RunControls;
  // the whole sequence under the clock, the current one lit: for the
  // stretches, where knowing what's coming is half the point
  listSteps?: boolean;
  // treadmill mode: controls sized for a jostling thumb
  big?: boolean;
  // the warm-up page: opening it is the signal to start the clock
  autoStart?: boolean;
  onElapsed?: (ms: number) => void;
  // called once for each step as it finishes, in order
  onStepEnd?: (index: number) => void;
  // keeps a running timer through a reload or a locked phone
  persistKey?: string;
  totalSeconds: number;
  steps: CardioStep[];
  onComplete?: () => void;
  nowLabel?: string;
}) {
  const localize = useLocalizeDistance();
  const incline = steps.length > 0 && steps.every((st) => st.level != null);
  // a guided sequence can also be walked through by hand: same steps, no
  // clock. the choice sticks on this phone. machine sessions keep the clock,
  // their steps are minutes at a setting.
  const canOwnPace = steps.length > 1 && !incline;
  const [ownPace, setOwnPace] = useState(false);
  useEffect(() => {
    if (!canOwnPace) return;
    // read after mount so the server and the first client render agree
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOwnPace(readOwnPace());
  }, [canOwnPace]);
  const chooseOwnPace = (v: boolean) => {
    setOwnPace(v);
    try {
      window.localStorage.setItem(OWN_PACE_KEY, v ? "1" : "0");
    } catch {}
  };
  const completeRef = useRef(onComplete);
  const elapsedRef = useRef(onElapsed);
  useEffect(() => {
    elapsedRef.current = onElapsed;
  }, [onElapsed]);
  useEffect(() => {
    completeRef.current = onComplete;
  }, [onComplete]);
  const stepEndRef = useRef(onStepEnd);
  useEffect(() => {
    stepEndRef.current = onStepEnd;
  }, [onStepEnd]);
  const totalMs = totalSeconds * 1000;
  const [endAt, setEndAt] = useState<number | null>(null);
  const [leftMs, setLeftMs] = useState(totalMs);
  const [now, setNow] = useState(() => Date.now());
  const [doneAll, setDoneAll] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const stepRef = useRef(0);
  const [flashUntil, setFlashUntil] = useState(0);

  // a run made longer keeps its place: the time done stays, only what's
  // left grows
  const [forTotal, setForTotal] = useState(totalMs);
  if (forTotal !== totalMs) {
    const more = totalMs - forTotal;
    setForTotal(totalMs);
    if (endAt != null) setEndAt(endAt + more);
    setLeftMs(Math.max(0, leftMs + more));
  }
  const savedTotal = useRef(totalMs);
  useEffect(() => {
    if (savedTotal.current === totalMs) return;
    savedTotal.current = totalMs;
    if (endAt != null || (leftMs > 0 && leftMs < totalMs)) saveTimer(persistKey, { endAt, leftMs });
  }, [totalMs, endAt, leftMs, persistKey]);

  const running = endAt != null;
  const remaining = running ? Math.max(0, endAt - now) : leftMs;
  const elapsed = totalMs - remaining;

  const stepIndex = (() => {
    let acc = 0;
    for (let i = 0; i < steps.length; i++) {
      acc += steps[i].seconds * 1000;
      if (elapsed < acc) return i;
    }
    return Math.max(0, steps.length - 1);
  })();
  const stepEndsIn = (() => {
    let acc = 0;
    for (let i = 0; i <= stepIndex; i++) acc += (steps[i]?.seconds ?? 0) * 1000;
    return Math.max(0, acc - elapsed);
  })();

  useEffect(() => {
    if (endAt == null) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      elapsedRef.current?.(totalMs - Math.max(0, endAt - t));
      if (t >= endAt) {
        clearInterval(id);
        setEndAt(null);
        setLeftMs(0);
        setDoneAll(true);
        chime(audioRef.current, 3);
        for (let i = stepRef.current; i < steps.length; i++) stepEndRef.current?.(i);
        stepRef.current = steps.length;
        saveTimer(persistKey, null);
        completeRef.current?.();
        wakeRef.current?.release().catch(() => {});
        wakeRef.current = null;
      }
    }, 250);
    // coming back from the lock screen: read the clock at once, and take
    // the screen lock again (the browser drops it in the background)
    const back = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      if (!wakeRef.current)
        keepAwake().then((lock) => {
          wakeRef.current = lock;
        });
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [endAt, totalMs, steps.length, persistKey]);

  // one beep when it's time to change the incline
  useEffect(() => {
    if (!running) return;
    if (stepIndex !== stepRef.current) {
      for (let i = stepRef.current; i < stepIndex; i++) stepEndRef.current?.(i);
      stepRef.current = stepIndex;
      // the same stretch, just more of it: its own sound and color
      if (steps[stepIndex]?.push) {
        chimeDeeper(audioRef.current);
        return;
      }
      chime(audioRef.current, 1);
      // a few seconds of colour you can't miss from the corner of your eye
      const until = Date.now() + 5000;
      const id = setTimeout(() => setFlashUntil(until), 0);
      return () => clearTimeout(id);
    }
  }, [running, stepIndex, steps]);

  useEffect(() => {
    return () => {
      wakeRef.current?.release().catch(() => {});
    };
  }, []);

  // pick a saved timer back up. minutes that passed while the page was
  // closed don't fire their step ends again.
  useEffect(() => {
    if (!persistKey) return;
    let saved: SavedTimer | null = null;
    try {
      saved = JSON.parse(window.localStorage.getItem(persistKey) ?? "null");
    } catch {}
    if (!saved) return;
    const t = Date.now();
    const left = saved.endAt != null ? saved.endAt - t : saved.leftMs;
    if (left <= 0 || left > totalMs) {
      saveTimer(persistKey, null);
      return;
    }
    let acc = 0;
    const gone = totalMs - left;
    let idx = steps.length - 1;
    for (let i = 0; i < steps.length; i++) {
      acc += steps[i].seconds * 1000;
      if (gone < acc) {
        idx = i;
        break;
      }
    }
    stepRef.current = idx;
    // restoring from storage can only happen after mount
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(t);
    setLeftMs(left);
    // a paused timer never ticks, so say where it stands
    elapsedRef.current?.(gone);
    if (saved.endAt != null) {
      setEndAt(saved.endAt);
      keepAwake().then((lock) => {
        wakeRef.current = lock;
      });
    }
    // only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = () => {
    audioRef.current = unlockAudio(audioRef.current);
    keepAwake().then((lock) => {
      wakeRef.current = lock;
    });
    const t = Date.now();
    setNow(t);
    setDoneAll(false);
    const left = leftMs > 0 ? leftMs : totalMs;
    if (leftMs <= 0) stepRef.current = 0;
    setLeftMs(left);
    setEndAt(t + left);
    saveTimer(persistKey, { endAt: t + left, leftMs: left });
  };

  // the saved timer is restored in a mount effect first, so this waits a
  // beat and only starts a clock that hasn't been touched today
  const autoRef = useRef(false);
  useEffect(() => {
    if (!autoStart || autoRef.current) return;
    autoRef.current = true;
    const id = setTimeout(() => {
      try {
        if (persistKey && window.localStorage.getItem(persistKey)) return;
      } catch {}
      start();
    }, 150);
    return () => clearTimeout(id);
    // start reads fresh state at fire time; the deps are the trigger only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  const pause = () => {
    setLeftMs(remaining);
    setEndAt(null);
    saveTimer(persistKey, { endAt: null, leftMs: remaining });
    wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
  };

  const restart = () => {
    const t = Date.now();
    stepRef.current = 0;
    setFlashUntil(0);
    setDoneAll(false);
    setLeftMs(totalMs);
    setNow(t);
    setEndAt(t + totalMs);
    saveTimer(persistKey, { endAt: t + totalMs, leftMs: totalMs });
  };

  const reset = () => {
    setEndAt(null);
    setLeftMs(totalMs);
    setDoneAll(false);
    stepRef.current = 0;
    saveTimer(persistKey, null);
  };

  // move to the start of step j. skipping ahead counts the steps you jump
  // over as finished; going back doesn't undo anything you logged.
  const jumpTo = (j: number) => {
    const target = Math.max(0, Math.min(steps.length - 1, j));
    const startMs = steps.slice(0, target).reduce((n, st) => n + st.seconds * 1000, 0);
    const left = totalMs - startMs;
    if (target < stepRef.current) stepRef.current = target;
    setFlashUntil(0);
    setDoneAll(false);
    const t = Date.now();
    setNow(t);
    setLeftMs(left);
    if (running) {
      setEndAt(t + left);
      saveTimer(persistKey, { endAt: t + left, leftMs: left });
    } else {
      // paused: fire the skipped steps now, since the clock isn't ticking
      if (target > stepRef.current) {
        for (let i = stepRef.current; i < target; i++) stepEndRef.current?.(i);
        stepRef.current = target;
      }
      saveTimer(persistKey, { endAt: null, leftMs: left });
    }
  };
  // a tap early in a step goes to the one before, later it restarts this one
  const back = () => jumpTo(stepEndsIn > stepMsNow() - 3000 ? stepIndex - 1 : stepIndex);
  const stepMsNow = () => (steps[stepIndex]?.seconds ?? 0) * 1000;

  const clock = (ms: number) => {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  const started = running || leftMs < totalMs;
  const current = steps[stepIndex];
  const next = steps[stepIndex + 1];
  const pushing = started && !doneAll && !!current?.push;
  const flashing = running && !pushing && now < flashUntil;
  const stepMs = (current?.seconds ?? totalSeconds) * 1000;
  const longCue = (current?.sub?.length ?? 0) > 56;
  const stepFraction = steps.length === 0 ? remaining / totalMs : started ? stepEndsIn / stepMs : 1;

  if (runControls && started && !doneAll) {
    return (
      <RunScreen
        {...runControls}
        running={running}
        steps={steps}
        stepIndex={stepIndex}
        stepLeft={clock(steps.length > 0 ? stepEndsIn : remaining)}
        totalLeft={clock(remaining)}
        stepFraction={1 - stepFraction}
        flashing={flashing}
        nextLabel={next ? localize(next.label) : null}
        onPause={pause}
        onResume={start}
        onReset={() => {
          reset();
          runControls.onDiscard();
        }}
        onNextStep={() => jumpTo(stepIndex + 1)}
      />
    );
  }

  if (ownPace && canOwnPace && !running) {
    return (
      <OwnPace
        steps={steps}
        persistKey={persistKey}
        onStepEnd={(i) => stepEndRef.current?.(i)}
        onComplete={() => completeRef.current?.()}
        onUseTimer={() => chooseOwnPace(false)}
      />
    );
  }

  return (
    <div
      className={`space-y-3 rounded-xl p-3 transition-colors duration-200 ${
        flashing
          ? "timer-flash bg-(--accent) text-(--accent-contrast) [&_.label]:text-current [&_.label]:opacity-75"
          : pushing
            ? "timer-push"
            : "bg-(--surface-2)"
      }`}
    >
      {flashing && current && incline && (
        <p className="display text-center text-[22px]">Change to {localize(current.label)}</p>
      )}
      <div className="flex items-center gap-4">
        <Ring
          fraction={doneAll ? 1 : stepFraction}
          label={doneAll ? "" : steps.length === 0 ? clock(remaining) : clock(started ? stepEndsIn : stepMs)}
          final={running && stepEndsIn <= 3000 && stepEndsIn > 0}
          done={doneAll}
          inverted={flashing}
        />
        <div className="min-w-0 flex-1">
          {steps.length > 0 && (
            <>
              <p className="label">{doneAll ? "Finished" : started ? (incline ? nowLabel : "Now") : incline ? "Starts at" : "First"}</p>
              {incline ? (
                <p
                  className={`num leading-none ${(current?.label.length ?? 0) > 7 ? "text-[26px]" : "text-[40px]"} ${flashing ? "" : "text-(--accent)"}`}
                >
                  {current && localize(current.label)}
                </p>
              ) : (
                <p className={`display text-[22px] leading-tight ${flashing ? "" : "text-(--accent)"}`}>{doneAll ? "Nice work" : current && localize(current.label)}</p>
              )}
              {current?.sub && !doneAll && !longCue && (
                <p className="mt-1 text-[14px] font-semibold">{localize(current.sub)}</p>
              )}
              {next && !doneAll && (
                <p className={`mt-1 text-[13px] ${flashing ? "" : "text-(--muted)"}`}>Then {localize(incline ? next.label : next.label.toLowerCase())}</p>
              )}
            </>
          )}
        </div>
      </div>
      {/* a long cue reads better across the full width than squeezed beside the ring */}
      {current?.sub && !doneAll && longCue && <p className="text-[14px] font-semibold leading-snug">{localize(current.sub)}</p>}

      {steps.length > 1 && (
        <div className="flex h-8 items-end gap-0.5" aria-hidden>
          {steps.map((st, i) => {
            const h = incline ? (st.level ?? 0) : 1;
            const max = incline ? Math.max(...steps.map((x) => x.level ?? 0), 1) : 1;
            const fill = doneAll || i < stepIndex ? 1 : i === stepIndex && started ? 1 - stepFraction : 0;
            return (
              <div
                key={i}
                className={`relative basis-0 overflow-hidden rounded-sm ${flashing ? "bg-current/25" : "bg-(--border)"}`}
                style={{ flexGrow: st.seconds, height: incline ? `${Math.max(18, ((h || 0) / max) * 100)}%` : "45%" }}
              >
                <div
                  className={`absolute inset-y-0 left-0 ${flashing ? "bg-current" : "bg-(--accent)"} transition-[width] duration-300 ease-linear`}
                  style={{ width: `${fill * 100}%` }}
                />
              </div>
            );
          })}
        </div>
      )}

      {steps.length > 1 && started && !doneAll && (
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={back} className={`btn btn-ghost ${big ? "h-12" : "btn-sm"}`} aria-label="Back to the previous step">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 6l-6 6 6 6" />
            </svg>
            Back
          </button>
          <button
            type="button"
            onClick={() => jumpTo(stepIndex + 1)}
            disabled={stepIndex >= steps.length - 1}
            className={`btn btn-ghost ${big ? "h-12" : "btn-sm"}`}
            aria-label="Skip to the next step"
          >
            Next
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      )}

      {listSteps && steps.length > 1 && (
        <ol className="space-y-0.5">
          {steps
            .map((st, i) => ({ st, i }))
            .filter(({ st }) => listed(st))
            .map(({ st, i }) => {
              const state = !started ? "later" : !doneAll && i === (current?.push ? stepIndex - 1 : stepIndex) ? "now" : doneAll || i < stepIndex ? "done" : "later";
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => jumpTo(i)}
                    className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[14px] ${
                      state === "now" ? "bg-(--accent-soft) font-semibold text-(--accent)" : state === "done" ? "text-(--faint) line-through" : "text-(--muted)"
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{localize(st.label)}</span>
                    <span className="num shrink-0 text-[13px]">{fmtShort(wholeSeconds(steps, i))}</span>
                  </button>
                </li>
              );
            })}
        </ol>
      )}

      <div className="flex items-center gap-3">
        {steps.length > 1 && !doneAll && (
          <>
            <span className="num text-[20px] leading-none">{clock(remaining)}</span>
            <span className="label whitespace-nowrap">total left</span>
          </>
        )}
        <div className="ml-auto flex gap-1.5">
          {running ? (
            <>
              {/* a short hold started by mistake: one tap back to the start */}
              {totalSeconds <= 180 && (
                <button type="button" onClick={restart} className="btn btn-ghost btn-sm">
                  Restart
                </button>
              )}
              <button type="button" onClick={pause} className={`btn btn-secondary ${big ? "h-14 min-w-36 text-[17px]" : "btn-sm"}`}>
                Pause
              </button>
            </>
          ) : (
            <>
              {started && (
                <button type="button" onClick={reset} className="btn btn-ghost btn-sm">
                  Reset
                </button>
              )}
              {!started && canOwnPace && (
                <button type="button" onClick={() => chooseOwnPace(true)} className="btn btn-ghost btn-sm">
                  Own pace
                </button>
              )}
              <button type="button" onClick={start} className={`btn btn-primary ${big ? "h-14 min-w-36 text-[17px]" : "btn-sm"}`}>
                {doneAll ? "Again" : started ? "Resume" : "Start timer"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const OWN_PACE_KEY = "liftkit.timer.ownpace";

function fmtShort(seconds: number) {
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  if (seconds > 60) return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return `${seconds} s`;
}

function readOwnPace(): boolean {
  try {
    return window.localStorage.getItem(OWN_PACE_KEY) === "1";
  } catch {
    return false;
  }
}

// the same sequence as a list you step through: name, cue, what's next,
// and a Next button. the get-set gaps between locations are dropped,
// since you're already moving at your own speed. the place is kept per
// session so a locked phone comes back where you were.
function OwnPace({
  steps,
  persistKey,
  onStepEnd,
  onComplete,
  onUseTimer,
}: {
  steps: CardioStep[];
  persistKey?: string;
  onStepEnd: (index: number) => void;
  onComplete: () => void;
  onUseTimer: () => void;
}) {
  const localize = useLocalizeDistance();
  const list = steps
    .map((st, index) => ({ st: { ...st, seconds: wholeSeconds(steps, index), sub: steps[index + 1]?.push ? [st.sub, `Finish deeper: ${steps[index + 1].sub?.toLowerCase()}`].filter(Boolean).join(". ") : st.sub }, index }))
    .filter((x) => listed(x.st));
  const key = persistKey ? `${persistKey}.own` : undefined;
  const [pos, setPos] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!key) return;
    try {
      const saved = Number(window.localStorage.getItem(key) ?? "0");
      // only after mount, like the timer's own restore
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved > 0 && saved < list.length) setPos(saved);
    } catch {}
    // only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = (p: number | null) => {
    if (!key) return;
    try {
      if (p == null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, String(p));
    } catch {}
  };

  const cur = list[pos];
  const next = list[pos + 1];
  const last = pos >= list.length - 1;
  const advance = () => {
    // every original step up to and including this one counts as finished
    const from = pos === 0 ? 0 : list[pos - 1].index + 1;
    for (let i = from; i <= cur.index; i++) onStepEnd(i);
    if (last) {
      for (let i = cur.index + 1; i < steps.length; i++) onStepEnd(i);
      setDone(true);
      save(null);
      onComplete();
    } else {
      setPos(pos + 1);
      save(pos + 1);
    }
  };
  const back = () => {
    const p = Math.max(0, pos - 1);
    setPos(p);
    setDone(false);
    save(p);
  };
  const again = () => {
    setPos(0);
    setDone(false);
    save(null);
  };
  const secs = (n: number) => (n % 60 === 0 ? `${n / 60} min` : n > 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}` : `${n} s`);
  const longCue = (cur?.st.sub?.length ?? 0) > 56;

  return (
    <div className="space-y-3 rounded-xl bg-(--surface-2) p-3">
      <div className="flex items-baseline justify-between">
        <p className="label">{done ? "Finished" : `${pos + 1} of ${list.length}`}</p>
        {cur && !done && <span className="num text-[13px] text-(--muted)">about {secs(cur.st.seconds)}</span>}
      </div>
      <p className="display text-[24px] leading-tight text-(--accent)">{done ? "Nice work" : cur && localize(cur.st.label)}</p>
      {cur?.st.sub && !done && (
        <p className={`text-[14px] font-semibold ${longCue ? "leading-snug" : ""}`}>{localize(cur.st.sub)}</p>
      )}
      {next && !done && <p className="text-[13px] text-(--muted)">Then {localize(next.st.label.toLowerCase())}</p>}

      <div className="flex h-2 gap-0.5" aria-hidden>
        {list.map((x, i) => (
          <div
            key={x.index}
            className={`basis-0 rounded-sm ${done || i < pos ? "bg-(--accent)" : i === pos ? "bg-(--accent-line)" : "bg-(--border)"}`}
            style={{ flexGrow: x.st.seconds }}
          />
        ))}
      </div>

      <ol className="space-y-0.5">
        {list.map((x, i) => (
          <li key={x.index}>
            <button
              type="button"
              onClick={() => {
                setPos(i);
                setDone(false);
                save(i);
              }}
              className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[14px] ${
                !done && i === pos ? "bg-(--accent-soft) font-semibold text-(--accent)" : done || i < pos ? "text-(--faint) line-through" : "text-(--muted)"
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{localize(x.st.label)}</span>
              <span className="num shrink-0 text-[13px]">{secs(x.st.seconds)}</span>
            </button>
          </li>
        ))}
      </ol>

      {done ? (
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={onUseTimer} className="btn btn-ghost btn-sm">
            Use the timer
          </button>
          <button type="button" onClick={again} className="btn btn-secondary btn-sm ml-auto">
            Again
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-[auto_1fr] gap-1.5">
          <button type="button" onClick={back} disabled={pos === 0} className="btn btn-ghost btn-sm" aria-label="Back to the previous step">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 6l-6 6 6 6" />
            </svg>
            Back
          </button>
          <button type="button" onClick={advance} className="btn btn-primary h-12">
            {last ? "Done" : "Next"}
          </button>
        </div>
      )}
      {!done && (
        <button type="button" onClick={onUseTimer} className="text-[13px] font-semibold text-(--muted) underline underline-offset-2">
          Use the timer instead
        </button>
      )}
    </div>
  );
}

// the current step's time drains out of the ring, smoothly between ticks.
// something to watch while a hold burns.
function Ring({
  fraction,
  label,
  final,
  done,
  inverted,
}: {
  fraction: number;
  label: string;
  final: boolean;
  done: boolean;
  inverted: boolean;
}) {
  const size = 112;
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={inverted ? "stroke-current/25" : "stroke-(--border)"} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - f)}
          className={`${inverted ? "stroke-current" : done ? "stroke-(--ok)" : "stroke-(--accent)"} transition-[stroke-dashoffset] duration-300 ease-linear`}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        {done ? (
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="text-(--ok)" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        ) : (
          <span className={`num text-[30px] leading-none ${final ? "timer-final" : ""}`}>{label}</span>
        )}
      </div>
    </div>
  );
}

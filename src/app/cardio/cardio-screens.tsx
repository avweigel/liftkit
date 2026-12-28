"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { logCardio } from "@/lib/actions/cardio";
import { isTreadmill, MACHINE_NAMES, WALK_KMH, type Machine, type Session, type SessionId } from "@/lib/program/running";
import { isRunStep, kmOf, offsetAt, shifted, speedOf, speedsRun, walkingAt, type PaceChange, type SpeedSegment } from "@/lib/program/belt";
import { useContext } from "react";
import { MeasurementContext } from "@/lib/display/units";
import type { RunControls } from "./run-screen";
import { CardioTimer } from "../log/[sessionId]/cardio-timer";

const dayKey = (session: SessionId, machine: Machine, day: string) => `liftkit.cardio.${session}.${machine}.${day}`;

// the new way picks up at the same elapsed time, still running, and the
// old timer is cleared so it can't come back
function carryTimer(fromKey: string, toKey: string, doneMs: number, totalSeconds: number, started: boolean) {
  try {
    const left = totalSeconds * 1000 - doneMs;
    if (started && left > 0) {
      window.localStorage.setItem(toKey, JSON.stringify({ endAt: Date.now() + left, leftMs: left }));
    }
    window.localStorage.removeItem(fromKey);
  } catch {}
}

function useLog(session: SessionId, machine: Machine) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const log = (minutes: number, km?: number | null, speeds?: SpeedSegment[] | null) => {
    setError(null);
    startTransition(async () => {
      try {
        await logCardio({ session, machine, minutes, km: km ?? null, speeds: speeds?.length ? speeds : null });
        // logged means over: opening the run again starts clean
        try {
          const key = dayKey(session, machine, new Date().toISOString().slice(0, 10));
          window.localStorage.removeItem(key);
          window.localStorage.removeItem(`${key}.pace`);
          window.localStorage.removeItem(`${key}.finish`);
        } catch {}
        router.push("/");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
      }
    });
  };
  return { log, pending, error };
}

export function CardioRun({
  session,
  others = [],
}: {
  session: Session;
  // the same session done other ways, so you can switch mid-run and keep
  // the minutes you've already done
  others?: Array<{ machine: Machine; totalSeconds: number }>;
}) {
  const router = useRouter();
  const { log, pending, error } = useLog(session.id, session.machine);
  const [day] = useState(() => new Date().toISOString().slice(0, 10));
  const elapsed = useRef(0);
  const [started, setStarted] = useState(false);
  const total = session.steps.reduce((n, s) => n + s.seconds, 0);
  const bySpeed = isTreadmill(session.machine);
  const metric = useContext(MeasurementContext) !== "imperial";

  // pace changes, each stamped with when in the run it happened, so the
  // distance is right and the plan on screen matches the belt
  const offsetKey = `${dayKey(session.id, session.machine, day)}.pace`;
  const [changes, setChanges] = useState<PaceChange[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(offsetKey) ?? "[]");
      // restoring from storage can only happen after mount
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved) && saved.length) setChanges(saved);
    } catch {}
  }, [offsetKey]);
  const [elapsedS, setElapsedS] = useState(0);
  const offset = offsetAt(changes, elapsedS);
  const walking = walkingAt(changes, elapsedS);
  const change = (kmh: number, walk: boolean) => {
    const at = Math.floor(elapsed.current / 1000);
    const list = [...changes.filter((c) => c.at < at), { at, kmh, walk }];
    setChanges(list);
    // read the new speed back at once, not at the next tick
    setElapsedS(at);
    try {
      window.localStorage.setItem(offsetKey, JSON.stringify(list));
    } catch {}
  };
  const nudge = (d: number) => change(Math.round((offset + d) * 10) / 10, false);
  // the quick finish is a choice for the day. it can be made until the last
  // run starts, because that's when you know what your legs have left
  const finishKey = `${dayKey(session.id, session.machine, day)}.finish`;
  const [quick, setQuick] = useState(false);
  useEffect(() => {
    try {
      // restoring from storage can only happen after mount
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem(finishKey) === "1") setQuick(true);
    } catch {}
  }, [finishKey]);
  const chooseQuick = (on: boolean) => {
    setQuick(on);
    try {
      if (on) window.localStorage.setItem(finishKey, "1");
      else window.localStorage.removeItem(finishKey);
    } catch {}
  };
  const plan = quick && session.finish ? session.finish : session.steps;
  const canChooseFinish = !!session.finish && elapsedS < total - (session.steps.at(-1)?.seconds ?? 0);
  const steps = useMemo(() => shifted(plan, offset), [plan, offset]);
  const hasRunSteps = bySpeed && plan.some(isRunStep);
  const speedsSoFar = speedsRun(plan, elapsedS, changes);
  const kmSoFar = kmOf(speedsSoFar);
  // the rest of the run at the offset that holds now
  const speedsTotal = speedsRun(plan, total, changes);
  const kmTotal = kmOf(speedsTotal);
  // one press of the treadmill's own button. holding it down repeats
  const stepKmh = metric ? 0.1 : 0.16;
  const showKm = (km: number) => (metric ? `${km.toFixed(1)} km` : `${(km * 0.621371).toFixed(1)} mi`);
  const showSpeed = (kmh: number) => (metric ? `${kmh.toFixed(1)} km/h` : `${(kmh * 0.621371).toFixed(1)} mph`);
  const showOffset = `${offset > 0 ? "+" : "−"}${showSpeed(Math.abs(offset))}`;
  // the step you're in and the speed the belt should read right now
  const current = (() => {
    let start = 0;
    for (const st of steps) {
      if (elapsedS < start + st.seconds) return st;
      start += st.seconds;
    }
    return steps[steps.length - 1];
  })();
  // what the belt should read right now
  const belt = walking ? WALK_KMH : current ? speedOf(current.label) : null;

  // carry the clock over: the new way picks up at the same elapsed time,
  // still running, and the old timer is cleared so it can't come back
  const switchTo = (o: { machine: Machine; totalSeconds: number }) => {
    carryTimer(dayKey(session.id, session.machine, day), dayKey(session.id, o.machine, day), elapsed.current, o.totalSeconds, started);
    router.push(`/cardio?session=${session.id}&machine=${o.machine}`);
  };

  const [beltNumber, beltUnit] = belt == null ? ["", ""] : showSpeed(belt).split(" ");
  // the slope matters as much as the speed, so it sits right under it
  const slope = current?.label.match(/(\d+)%/)?.[1];
  const minutesDone = Math.max(1, Math.round(elapsedS / 60));
  const finishRuns = session.finish?.slice(session.steps.length - 1).map((st) => speedOf(st.label) ?? 0) ?? [];
  const finishLine = finishRuns.length ? `${showSpeed(finishRuns[0]).split(" ")[0]} to ${showSpeed(finishRuns.at(-1)!)}` : "";
  const controls: RunControls = {
    speed:
      hasRunSteps && belt != null
        ? {
            shown: beltNumber,
            unit: slope ? `${beltUnit} at ${slope}%` : beltUnit,
            stepText: "0.1",
            planText: offset === 0 ? "" : `${showOffset} from plan`,
            onSlower: () => nudge(-stepKmh),
            onFaster: () => nudge(stepKmh),
          }
        : null,
    walking,
    onWalk: hasRunSteps ? () => change(offset, !walking) : null,
    distance: hasRunSteps ? showKm(kmSoFar) : null,
    finishText: `Finish and log ${minutesDone} min`,
    onFinish: () => log(minutesDone, hasRunSteps ? kmSoFar : null, hasRunSteps ? speedsSoFar : null),
    onDiscard: () => {
      elapsed.current = 0;
      setElapsedS(0);
      setChanges([]);
      setStarted(false);
      setQuick(false);
      try {
        window.localStorage.removeItem(finishKey);
        window.localStorage.removeItem(offsetKey);
      } catch {}
    },
    saving: pending,
    error,
    pausedExtra: (
      <>
      {canChooseFinish && (
        <button type="button" onClick={() => chooseQuick(!quick)} className="btn btn-secondary h-16 w-full text-[18px]">
          {quick ? "Take out the quick finish" : `Add a quick finish, ${finishLine}`}
        </button>
      )}
      {others.length > 0 && (
      <details className="w-full text-center">
        <summary className="inline-flex h-12 cursor-pointer list-none items-center px-4 text-[15px] font-semibold text-(--muted)">Switch machine, keep the time</summary>
        <div className="flex flex-wrap justify-center gap-2 pb-2">
          {others.map((o) => (
            <button key={o.machine} type="button" onClick={() => switchTo(o)} className="chip h-12 px-4 text-[15px]">
              {MACHINE_NAMES[o.machine]}
            </button>
          ))}
        </div>
      </details>
      )}
      </>
    ),
  };

  return (
    <div className="space-y-4">
      {session.finish && (
        <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-xl bg-(--surface-2) px-4 py-3">
          <span>
            <span className="block font-semibold">Quick finish</span>
            <span className="block text-[14px] text-(--muted)">The last run goes {finishLine}, a notch every 30 s. Only if your legs feel good. You can also add it from pause.</span>
          </span>
          <input type="checkbox" checked={quick} disabled={!canChooseFinish} onChange={(e) => chooseQuick(e.target.checked)} className="h-6 w-6 shrink-0 accent-(--accent)" />
        </label>
      )}
      <CardioTimer
        big
        runControls={controls}
        totalSeconds={total}
        steps={steps}
        nowLabel={bySpeed ? "Set to" : "Now"}
        persistKey={dayKey(session.id, session.machine, day)}
        onElapsed={(ms) => {
          elapsed.current = ms;
          if (!started && ms > 0) setStarted(true);
          const sec = Math.floor(ms / 1000);
          setElapsedS((prev) => (prev === sec ? prev : sec));
        }}
        onComplete={() => log(session.minutes, hasRunSteps ? kmTotal : null, hasRunSteps ? speedsTotal : null)}
      />
      <p className="text-[13px] text-(--muted)">
        {hasRunSteps
          ? "Once it starts, big buttons change the speed or drop you to a walk, and the app saves what you ran. Pause to finish early. Heart rate wins: over the range, slow down."
          : "Go by heart rate and feel. Pause to finish early. It logs itself when the timer ends."}
      </p>
      {others.length > 0 && (
        <div className="space-y-1.5">
          <div className="label">Do it as</div>
          <div className="flex flex-wrap gap-1.5">
            {others.map((o) => (
              <button key={o.machine} type="button" onClick={() => switchTo(o)} className="chip h-11 px-4 text-[14px]">
                {MACHINE_NAMES[o.machine]}
              </button>
            ))}
          </div>
        </div>
      )}
      <button type="button" disabled={pending} onClick={() => log(session.minutes, hasRunSteps ? kmTotal : null)} className="btn btn-secondary btn-block">
        {pending ? "Saving…" : `Log ${session.minutes} min without the timer`}
      </button>
      {error && <p className="text-[13px] text-(--danger)">{error}</p>}
    </div>
  );
}

export function OutsideLog({ session }: { session: Session }) {
  const { log, pending, error } = useLog(session.id, "outside");
  const [minutes, setMinutes] = useState(session.minutes);
  return (
    <section className="card space-y-4 p-5">
      <p className="text-[14px] text-(--muted)">Track it on your watch, then log the time here.</p>
      <div className="flex items-center justify-between">
        <span className="font-semibold">Minutes</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setMinutes((v) => Math.max(5, v - 5))} className="btn btn-secondary btn-sm w-11 px-0" aria-label="5 minutes less">
            −
          </button>
          <span className="num w-14 text-center text-[30px]">{minutes}</span>
          <button type="button" onClick={() => setMinutes((v) => Math.min(240, v + 5))} className="btn btn-secondary btn-sm w-11 px-0" aria-label="5 minutes more">
            +
          </button>
        </div>
      </div>
      <button type="button" disabled={pending} onClick={() => log(minutes)} className="btn btn-primary btn-block">
        {pending ? "Saving…" : "Log it"}
      </button>
      {error && <p className="text-[13px] text-(--danger)">{error}</p>}
    </section>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { logCardio } from "@/lib/actions/cardio";
import { isTreadmill, MACHINE_NAMES, PUSH_SECONDS, type Machine, type Session, type SessionId } from "@/lib/program/running";
import { beltAt, hillAt, hillPlan, INCLINE_STEP, inclineOf, isRunStep, kmOf, offsetAt, paceAt, shifted, slopeOf, speedOf, speedsRun, tiltAt, walkingAt, type PaceChange, type SpeedSegment, cutAt, pushAtEnd, secondsTo, withMore } from "@/lib/program/belt";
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
          window.localStorage.removeItem(`${key}.goal`);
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
  const change = (kmh: number, how: Omit<PaceChange, "at" | "kmh"> = {}) => {
    const at = Math.floor(elapsed.current / 1000);
    // speed and incline can both be tapped within a second, so a second tap
    // adds to the first one's record instead of replacing it
    const same = changes.find((c) => c.at === at);
    const list = [...changes.filter((c) => c.at < at), { ...same, walk: undefined, run: undefined, at, kmh, ...(isHill ? {} : { pace }), ...how }];
    setChanges(list);
    // read the new speed back at once, not at the next tick
    setElapsedS(at);
    try {
      window.localStorage.setItem(offsetKey, JSON.stringify(list));
    } catch {}
  };
  // the 3 min push is a choice for the day. it stays open through the
  // first notch of the last run, because that's when you know what your legs
  // have left. after that, switching would jump the belt several notches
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
  // kept going past the plan, to this many km. the length follows the speed,
  // so it ends on the distance whatever you do on the way
  const goalKey = `${dayKey(session.id, session.machine, day)}.goal`;
  // pushes: when each push you've already started began. they stay where they
  // are however far you go on, and the end of the longer run gets its own
  const [goal, setGoal] = useState<{ km: number; pushes: number[] } | null>(null);
  // the clock picks itself back up after a reload, and it has to know how
  // long the run is by then
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const [km, began] = (window.localStorage.getItem(goalKey) ?? "").split("@");
      const saved = Number(km);
      // restoring from storage can only happen after mount
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved > 0) setGoal({ km: saved, pushes: (began ?? "").split(",").map(Number).filter((n) => n > 0) });
    } catch {}
    setRestored(true);
  }, [goalKey]);
  const keepGoing = (km: number) => {
    const began = quick && elapsed.current / 1000 >= pushStart;
    const pushes = [...(goal?.pushes ?? []), ...(began ? [pushStart] : [])];
    setGoal({ km, pushes });
    if (began) chooseQuick(false);
    try {
      window.localStorage.setItem(goalKey, `${km}@${pushes.join(",")}`);
    } catch {}
  };
  const planned = quick && session.finish ? session.finish : session.steps;
  const plannedTotal = planned.reduce((n, s) => n + s.seconds, 0);
  // more of the easy running, also after a push: nobody holds that speed for
  // another kilometer
  const pushSteps = session.finish?.slice(-PUSH_SECONDS / (session.finish.at(-1)?.seconds ?? PUSH_SECONDS)) ?? [];
  const more = withMore(session.steps);
  const longer = goal
    ? goal.pushes.reduce((soFar, began) => [...cutAt(soFar, began), ...pushSteps, ...more.slice(session.steps.length)], more)
    : planned;
  // a walk you tapped is a break, not the plan for the rest of the run, so
  // the estimate has you running again from here
  const tappedWalk = walkingAt(changes, elapsedS);
  const pace = paceAt(longer, elapsedS);
  const offset = offsetAt(changes, elapsedS, pace);
  const expected = tappedWalk ? [...changes, { at: elapsedS + 1, kmh: offset, pace }] : changes;
  const pushLast = quick && pushSteps.length > 0;
  const toGoal = goal && pushLast ? pushAtEnd(goal.km, longer, pushSteps, expected) : longer;
  const pushStart = (goal ? toGoal.reduce((n, st) => n + st.seconds, 0) : plannedTotal) - PUSH_SECONDS;
  const total = goal ? Math.max(plannedTotal, secondsTo(goal.km, toGoal, expected)) : plannedTotal;
  const plan = goal ? cutAt(toGoal, total) : planned;
  const canChooseFinish = !!session.finish && elapsedS < total - PUSH_SECONDS + (session.finish.at(-1)?.seconds ?? 0);
  const isHill = plan.some((st) => st.hill);
  const steps = isHill ? hillPlan(plan, elapsedS, changes) : shifted(plan, changes, elapsedS);
  const hasRunSteps = bySpeed && plan.some(isRunStep);
  const speedsSoFar = speedsRun(plan, elapsedS, changes);
  const kmSoFar = kmOf(speedsSoFar);
  // the rest of the run at the offset that holds now
  const speedsTotal = speedsRun(plan, total, changes);
  const kmTotal = kmOf(speedsTotal);
  const kmExpected = tappedWalk ? kmOf(speedsRun(plan, total, expected)) : kmTotal;
  const { kmh: belt, walking, early, canRun } = beltAt(plan, elapsedS, changes);
  const nudge = (d: number) => change(Math.round((offset + d) * 10) / 10, { run: early });
  // one press of the treadmill's own button. holding it down repeats
  const stepKmh = metric ? 0.1 : 0.16;
  const showKm = (km: number) => (metric ? `${km.toFixed(1)} km` : `${(km * 0.621371).toFixed(1)} mi`);
  const showSpeed = (kmh: number) => (metric ? `${kmh.toFixed(1)} km/h` : `${(kmh * 0.621371).toFixed(1)} mph`);
  // the step you're in and the speed the belt should read right now
  const current = (() => {
    let start = 0;
    for (const st of steps) {
      if (elapsedS < start + st.seconds) return st;
      start += st.seconds;
    }
    return steps[steps.length - 1];
  })();

  // carry the clock over: the new way picks up at the same elapsed time,
  // still running, and the old timer is cleared so it can't come back
  const switchTo = (o: { machine: Machine; totalSeconds: number }) => {
    carryTimer(dayKey(session.id, session.machine, day), dayKey(session.id, o.machine, day), elapsed.current, o.totalSeconds, started);
    router.push(`/cardio?session=${session.id}&machine=${o.machine}`);
  };

  const tappedInRun = tappedWalk && !!current && isRunStep(current);
  const [beltNumber, beltUnit] = belt == null ? ["", ""] : showSpeed(belt).split(" ");
  const at = steps.indexOf(current as (typeof steps)[number]);
  const nextStep = steps[at + 1];
  const lastStep = at > 0 ? steps[at - 1] : undefined;
  const inStep = elapsedS - steps.slice(0, Math.max(0, at)).reduce((n, st) => n + st.seconds, 0);
  const hill = isHill ? current?.hill : undefined;
  const slopeNow = (st?: (typeof steps)[number]) => (st?.hill ? parseFloat(st.label) : inclineOf(st, changes, elapsedS));
  const incline = slopeNow(current);
  // the belt doesn't tilt itself, and it's easy to miss at a run. the whole
  // incline row lights up for as long as it takes to reach over and set it
  const CUE_S = 20;
  const inclineMoved = inStep < CUE_S && (at === 0 ? incline > 0 : slopeNow(lastStep) !== incline);
  const plannedStep = plan[at];
  const hillBy = hill && plannedStep?.hill ? incline - plannedStep.hill.incline : 0;
  const hillSpeedBy = hill && plannedStep?.hill ? Math.round((hill.kmh - plannedStep.hill.kmh) * 100) / 100 : 0;
  // on the hill walk speed and slope are stored together, so changing one
  // keeps the other
  const adjust = (d: { kmh?: number; incline?: number }) => {
    if (!hill || !plannedStep?.hill) return;
    const want = { kind: hill.kind, inc: hillBy + (d.incline ?? 0), by: hillSpeedBy + (d.kmh ?? 0) };
    const got = hillAt(plannedStep, 0, 0, [{ at: 0, kmh: 0, ...want }]);
    change(0, { kind: hill.kind, inc: got.incline - plannedStep.hill.incline, by: got.kmh - plannedStep.hill.kmh });
  };
  const slope = slopeOf(plannedStep);
  const tilt = tiltAt(changes, elapsedS, slope);
  const tip = (d: number) => {
    if (hill) return adjust({ incline: d });
    const to = Math.min(15, Math.max(0, incline + d));
    change(offset, { walk: tappedWalk || undefined, run: early || undefined, slope, tilt: tilt + (to - incline) });
  };
  // offered in the last run, or the last five minutes if that run is a short
  // one, when you know what's left in you.
  // the test has to be the same run every time, so it stays as it is
  const unitKm = metric ? 1 : 1.609344;
  const nextWhole = Math.floor(kmExpected / unitKm + 0.05) + 1;
  const LATE_S = 300;
  const lastRun = steps.findLastIndex(isRunStep);
  const inLastRun = at > steps.findLastIndex((st, i) => i < lastRun && !isRunStep(st));
  const signed = (n: number, text: string) => (n === 0 ? "" : `${n > 0 ? "+" : "−"}${text}`);
  const speedBy = hill ? hillSpeedBy : offset;
  const inclineBy = hill ? hillBy : tilt;
  const speedAt = (st: (typeof steps)[number]) => st.hill?.kmh ?? speedOf(st.label) ?? 0;
  const measured = hasRunSteps || isHill;
  const minutesDone = Math.max(1, Math.round(elapsedS / 60));
  const finishRuns = pushSteps.map((st) => speedOf(st.label) ?? 0);
  const finishLine = finishRuns.length ? `${showSpeed(finishRuns[0]).split(" ")[0]} to ${showSpeed(finishRuns.at(-1)!)}` : "";
  const controls: RunControls = {
    dials:
      hill || (hasRunSteps && belt != null)
        ? {
            speed: {
              shown: hill ? showSpeed(hill.kmh).split(" ")[0] : beltNumber,
              unit: hill ? showSpeed(hill.kmh).split(" ")[1] : beltUnit,
              by: early ? "started early" : walking && !hill ? "walking" : signed(speedBy, showSpeed(Math.abs(speedBy)).split(" ")[0]),
              fresh: !!hill && inStep < CUE_S && lastStep?.hill?.kmh !== hill.kmh,
              onDown: hill ? () => adjust({ kmh: -stepKmh }) : () => nudge(-stepKmh),
              onUp: hill ? () => adjust({ kmh: stepKmh }) : () => nudge(stepKmh),
            },
            incline: { value: incline, by: signed(inclineBy, `${Math.abs(inclineBy)}%`), fresh: inclineMoved, onDown: () => tip(-INCLINE_STEP), onUp: () => tip(INCLINE_STEP) },
            note: hill?.note ?? null,
            next: nextStep ? `${showSpeed(speedAt(nextStep))} at ${slopeNow(nextStep)}%` : null,
          }
        : null,
    walking: !isHill && walking,
    toggle: canChooseFinish ? { label: `3 min push, ${finishLine}`, on: quick, onChange: chooseQuick } : null,
    more: hasRunSteps && session.machine !== "test" ? { label: `Keep going to ${nextWhole} ${metric ? "km" : "mi"}`, now: inLastRun || total - elapsedS <= LATE_S, onTap: () => keepGoing(nextWhole * unitKm) } : null,
    // from a walk this is Run: back to the programmed speed. in a planned
    // walk that means the next run's speed, a little ahead of time
    onWalk: hasRunSteps && canRun ? () => change(offset, walking ? (tappedInRun ? {} : { run: true }) : early ? {} : { walk: true }) : null,
    distance: measured ? `${showKm(kmSoFar).split(" ")[0]} of ${showKm(kmExpected)}` : null,
    finishText: `Finish and log ${minutesDone} min`,
    onFinish: () => log(minutesDone, measured ? kmSoFar : null, measured ? speedsSoFar : null),
    onDiscard: () => {
      elapsed.current = 0;
      setElapsedS(0);
      setChanges([]);
      setStarted(false);
      setQuick(false);
      setGoal(null);
      try {
        window.localStorage.removeItem(goalKey);
        window.localStorage.removeItem(finishKey);
        window.localStorage.removeItem(offsetKey);
      } catch {}
    },
    saving: pending,
    error,
    pausedExtra: (
      <>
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
            <span className="block font-semibold">3 min push at the end</span>
            <span className="block text-[14px] text-(--muted)">The last run goes {finishLine}, a notch every 30 s. Only if your legs feel good. You can switch it on or off while you run.</span>
          </span>
          <input type="checkbox" checked={quick} disabled={!canChooseFinish} onChange={(e) => chooseQuick(e.target.checked)} className="h-6 w-6 shrink-0 accent-(--accent)" />
        </label>
      )}
      <CardioTimer
        key={restored ? "ready" : "first"}
        big
        runControls={controls}
        totalSeconds={total}
        steps={steps}
        nowLabel={bySpeed ? "Set to" : "Now"}
        persistKey={restored ? dayKey(session.id, session.machine, day) : undefined}
        onElapsed={(ms) => {
          elapsed.current = ms;
          if (!started && ms > 0) setStarted(true);
          const sec = Math.floor(ms / 1000);
          setElapsedS((prev) => (prev === sec ? prev : sec));
        }}
        onComplete={() => log(goal ? Math.round(total / 60) : session.minutes, measured ? kmTotal : null, measured ? speedsTotal : null)}
      />
      <p className="text-[13px] text-(--muted)">
        {hasRunSteps
          ? "Once it starts, buttons change the speed and incline or drop you to a walk, and the app saves what you ran. Pause to finish early, or keep going to the next whole km when the last run starts. Heart rate wins: over the range, slow down."
          : isHill
            ? "Once it starts, buttons change the speed and incline, and the app saves what you walked. Pause to finish early. Heart rate wins: over the range, ease off."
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
      <button type="button" disabled={pending} onClick={() => log(session.minutes, measured ? kmTotal : null)} className="btn btn-secondary btn-block">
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

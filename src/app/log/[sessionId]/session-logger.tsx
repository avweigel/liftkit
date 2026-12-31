"use client";

import Link from "next/link";
import { useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  deleteSessionSet,
  finishSession,
  updateSession,
  upsertSessionSet,
} from "@/lib/actions/sessions";
import {
  addSessionExtra,
  removeSessionExtra,
  saveExtrasAsNewPhase,
  saveExtrasToCurrentPhase,
} from "@/lib/actions/session-extras";
import { groupIntoSupersets, parseSetCode, startWeightsKg } from "@/lib/set-code";
import { formatRxReps, formatSetsReps, heavyShape, repTargetForSet, repsFitTarget } from "@/lib/display/reps";
import { weightConvention } from "@/lib/display/weight-convention";
import {
  snapWeight,
  stepWeight,
  weightKind,
  type WeightKind,
} from "@/lib/display/weight-steps";
import { pairSides, splitSide, type Side } from "@/lib/side";
import { logsEachSide, roundOf, sideOf, sideWord, slotLabel } from "@/lib/display/sides";
import type { DayKind } from "@/lib/program/day-profile";
import {
  BaseUnitContext,
  convert,
  formatWeight,
  useEntryUnit,
  type Unit,
} from "@/lib/display/units";

// reads this device's saved warm-up picks, so it renders only in the browser
import { CardioTimer, parseCardio, parseIntervals, parseSteps, type CardioStep } from "./cardio-timer";
import { PainScore } from "@/components/pain-score";
import { swapExercise, undoSwap } from "@/lib/actions/swaps";
import { createContext } from "react";

// any exercise header can ask to be swapped without threading props
// through every card
// the one set you're on right now, as "exerciseId-setNumber". only that row
// gets the highlight, so in a superset you can't log the wrong exercise.
const CurrentSetContext = createContext<string | null>(null);

// in an EMOM block, the minute that just finished: which exercise and round
type EmomTick = { exerciseId: string; round: number; seq: number };
const EmomTickContext = createContext<EmomTick[]>([]);

// exercise ids logged a side at a time in this workout
const SidedContext = createContext<Set<string>>(new Set());

const SwapContext = createContext<{
  open: (ex: Exercise) => void;
  undo: (ex: Exercise) => Promise<void>;
} | null>(null);
const SessionIdContext = createContext<string>("");
import { howTo } from "@/lib/program/how-to";
import { clusterProgress, describeTargets, isCluster, nextClusterTargets, STEP_KG, targetsOf, TOP_REPS } from "@/lib/program/clusters";
import { heavyPlan, parseRange, planSets, type HeavyPlan, type SetPlan } from "@/lib/program/progression";
import { isOptionalRow } from "@/lib/set-code";
import { saveSetup } from "@/lib/actions/setups";


type LastSessionSet = {
  set_number: number;
  weight: number | null;
  reps: number;
  side?: Side | null;
};

type Exercise = {
  id: string;
  order_index: number;
  exercise_id: string;
  name: string;
  equipment: string | null;
  prescribed_sets: number;
  prescribed_reps: string;
  prescribed_weight: number | null;
  rest_seconds: number | null;
  notes: string | null;
  is_extra: boolean;
  extra_id: string | null;
  superset_code_override: string | null;
  plan_day_exercise_id: string | null;
  swapped_from: { id: string; name: string } | null;
  last_swap: {
    name: string;
    logged_at: string;
    sets: LastSessionSet[];
  } | null;
  last_session: {
    logged_at: string;
    sets: LastSessionSet[];
  } | null;
  // seat position, box height, pin height. remembered per exercise
  setup?: string | null;
};

type LibraryItem = {
  id: string;
  name: string;
  primary_muscle: string;
  equipment: string;
  owner_id: string | null;
};

// the clock, read in event handlers only (the render stays pure)
function nowMs() {
  return Date.now();
}

type SessionSet = {
  id: string;
  exercise_id: string;
  set_number: number;
  weight: number | null;
  reps: number;
  rpe: number | null;
  is_warmup: boolean;
  notes: string | null;
  side?: Side | null;
  logged_at?: string;
};

type Props = {
  sessionId: string;
  finished: boolean;
  initialNotes: string;
  exercises: Exercise[];
  initialSets: SessionSet[];
  library: LibraryItem[];
  activeSupersetCodes: string[];
  planName: string | null;
  hasPlanDay: boolean;
  warmup: { kind: DayKind } | null;
  baseUnit: Unit;
};

export function SessionLogger({
  sessionId,
  finished,
  initialNotes,
  exercises,
  initialSets,
  library,
  activeSupersetCodes,
  planName,
  hasPlanDay,
  baseUnit,
}: Props) {
  const [sets, setSets] = useState<SessionSet[]>(initialSets);
  const [swapTarget, setSwapTarget] = useState<Exercise | null>(null);
  const swapApi = useMemo(
    () => ({
      open: (ex: Exercise) => setSwapTarget(ex),
      undo: async (ex: Exercise) => {
        if (!ex.plan_day_exercise_id) return;
        await undoSwap({ sessionId, planDayExerciseId: ex.plan_day_exercise_id });
      },
    }),
    [sessionId],
  );
  const [notes, setNotes] = useState(initialNotes);
  const [restOn, setRestOn] = useState(true);
  // the rest is a point in time, not a count: the phone can lock or the
  // app can go to the background and the clock still reads right when
  // you come back. it survives a reload too.
  const restKey = `liftkit.rest.${sessionId}`;
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);
  const [restNow, setRestNow] = useState(0);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(restKey) ?? "0");
      if (saved > Date.now()) {
        // restore after mount, like the other timers
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setRestEndsAt(saved);
        setRestNow(Date.now());
      } else window.localStorage.removeItem(restKey);
    } catch {}
  }, [restKey]);

  useEffect(() => {
    if (restEndsAt === null) return;
    const tick = () => setRestNow(Date.now());
    tick();
    const id = setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [restEndsAt]);

  const restSecondsLeft = restEndsAt === null ? null : Math.max(0, Math.ceil((restEndsAt - restNow) / 1000));
  useEffect(() => {
    if (restEndsAt !== null && restNow >= restEndsAt) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRestEndsAt(null);
      try {
        window.localStorage.removeItem(restKey);
      } catch {}
    }
  }, [restEndsAt, restNow, restKey]);

  const startRest = (seconds: number) => {
    const t = nowMs();
    const ends = t + seconds * 1000;
    setRestNow(t);
    setRestEndsAt(ends);
    try {
      window.localStorage.setItem(restKey, String(ends));
    } catch {}
  };
  const clearRest = () => {
    setRestEndsAt(null);
    try {
      window.localStorage.removeItem(restKey);
    } catch {}
  };

  // totalSets dedup by exercise_id: plan rows that collapsed to the same
  // exercise (e.g. an old import where "Tricep Kickback - L/R/bilateral"
  // all mapped to one library entry) share the same sets in the logger,
  // so counting 3 × prescribed is misleading. take the max prescribed
  // per exercise_id instead, since that's how many unique sets you can log.
  // one-sided moves get a row per side. a move already logged today keeps
  // the rows it started with, either way, so its sets keep meaning.
  const sided = useMemo(() => {
    const out = new Set<string>();
    for (const ex of exercises) {
      const logged = initialSets.filter((st) => st.exercise_id === ex.exercise_id && !st.is_warmup);
      const each = logged.length
        ? logged.every((st) => st.side) && !splitSide(ex.name).side
        : logsEachSide(ex.name, ex.prescribed_reps, parseSetCode(ex.notes).cleanNotes);
      if (each) out.add(ex.exercise_id);
    }
    return out;
  }, [exercises, initialSets]);

  // the "if you have time" rows stay out of the session until you add
  // them. the choice sticks to this session, and reopening a session
  // where you already logged one of them keeps them in.
  const optionalIds = useMemo(
    () => new Set(exercises.filter((e) => isOptionalRow(e.notes)).map((e) => e.exercise_id)),
    [exercises],
  );
  const extraKey = `liftkit.extra.${sessionId}`;
  const [withExtra, setWithExtra] = useState(false);
  useEffect(() => {
    try {
      const logged = initialSets.some((st) => optionalIds.has(st.exercise_id));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (logged || window.localStorage.getItem(extraKey) === "1") setWithExtra(true);
    } catch {}
  }, [extraKey, initialSets, optionalIds]);
  const toggleExtra = (on: boolean) => {
    setWithExtra(on);
    try {
      if (on) window.localStorage.setItem(extraKey, "1");
      else window.localStorage.removeItem(extraKey);
    } catch {}
  };
  const shownExercises = useMemo(
    () => (withExtra || finished ? exercises : exercises.filter((e) => !optionalIds.has(e.exercise_id))),
    [exercises, optionalIds, withExtra, finished],
  );
  const optionalRows = useMemo(() => exercises.filter((e) => optionalIds.has(e.exercise_id)), [exercises, optionalIds]);
  const extraMinutes = Math.round(optionalRows.reduce((n, e) => n + e.prescribed_sets, 0) * 1.6);

  const countSets = (list: Exercise[]) => {
    const maxByExerciseId = new Map<string, number>();
    for (const ex of list) {
      const cur = maxByExerciseId.get(ex.exercise_id) ?? 0;
      maxByExerciseId.set(
        ex.exercise_id,
        Math.max(cur, ex.prescribed_sets * (sided.has(ex.exercise_id) ? 2 : 1)),
      );
    }
    let total = 0;
    for (const v of maxByExerciseId.values()) total += v;
    return total;
  };
  // the count and the bar are the plan proper. the extra keeps its own
  // small count so a normal morning reads "done" without it
  const totalSets = useMemo(
    () => countSets(exercises.filter((e) => !optionalIds.has(e.exercise_id))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [exercises, optionalIds, sided],
  );
  const extraTotal = useMemo(
    () => (withExtra ? countSets(optionalRows) : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [optionalRows, sided, withExtra],
  );
  const workingSetsLogged = useMemo(
    () => sets.filter((s) => !s.is_warmup && !optionalIds.has(s.exercise_id)).length,
    [sets, optionalIds],
  );
  const extraLogged = useMemo(
    () => sets.filter((s) => !s.is_warmup && optionalIds.has(s.exercise_id)).length,
    [sets, optionalIds],
  );

  const groups = useMemo(
    () =>
      groupIntoSupersets(
        shownExercises.map((e) => ({
          id: e.id,
          order_index: e.order_index,
          // for session extras, synthesize a set-code prefix so the
          // groupIntoSupersets helper treats them as part of the letter
          // even though their real notes don't have the code.
          notes: e.superset_code_override
            ? `[${e.superset_code_override.toUpperCase()}99] ${e.notes ?? ""}`
            : e.notes,
          _ex: e,
        })),
      ),
    [shownExercises],
  );

  // where you are: the set after the one you logged last. inside a superset
  // that means the next exercise in the round, not more of the same one.
  const [openedAt] = useState(nowMs);
  const current = useMemo(
    () => findCurrentSet(groups.map((g) => g.items.map((it) => it._ex)), sets, sided, (ex, mine) => warmupLead(heavyFor(ex, baseUnit, openedAt), mine)),
    [groups, sets, sided, baseUnit, openedAt],
  );

  const currentKey = current ? `${current.exerciseId}-${current.setNumber}` : null;

  // exercises inside an EMOM block. the clock sets the rest there, so the
  // rest timer stays out of the way
  const emomIds = useMemo(() => {
    const out = new Set<string>();
    for (const g of groups) {
      const items = g.items.map((it) => it._ex);
      if (items.length > 1 && emomPlan(items)) items.forEach((e) => out.add(e.exercise_id));
      // interval runs keep their own clock too
      for (const e of items) {
        if (parseIntervals(e.prescribed_sets, parseSetCode(e.notes).cleanNotes)) out.add(e.exercise_id);
      }
    }
    return out;
  }, [groups]);
  // after you log a set, bring the next one to the middle of the screen,
  // even when it's the first exercise of the superset, above
  const followNext = useRef(false);
  useEffect(() => {
    if (!followNext.current || !currentKey) return;
    followNext.current = false;
    const id = window.setTimeout(() => {
      const el = document.getElementById(`set-${currentKey}`);
      if (!el) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(id);
  }, [currentKey]);

  const upsert = async (
    exerciseId: string,
    set: {
      id: string | null;
      set_number: number;
      weight: number | null;
      reps: number;
      rpe: number | null;
      is_warmup: boolean;
      notes: string | null;
      side?: Side | null;
      quiet?: boolean;
    },
  ) => {
    // a set the EMOM clock filled in shouldn't scroll the page under you
    if (!set.id && !set.quiet) followNext.current = true;
    const { id } = await upsertSessionSet(sessionId, set.id, {
      exercise_id: exerciseId,
      set_number: set.set_number,
      weight: set.weight,
      reps: set.reps,
      rpe: set.rpe,
      is_warmup: set.is_warmup,
      notes: set.notes,
      side: set.side ?? null,
    });
    setSets((prev) => {
      const replaced = prev.find((s) => set.id != null && s.id === set.id);
      const filtered = prev.filter(
        (s) =>
          !(set.id && s.id === set.id) &&
          !(s.exercise_id === exerciseId && s.set_number === set.set_number),
      );
      return [
        ...filtered,
        {
          id,
          exercise_id: exerciseId,
          set_number: set.set_number,
          weight: set.weight,
          reps: set.reps,
          rpe: set.rpe,
          is_warmup: set.is_warmup,
          notes: set.notes,
          side: set.side ?? replaced?.side ?? null,
          logged_at: replaced?.logged_at ?? new Date().toISOString(),
        },
      ];
    });
    // no rest between your left side and your right
    if (restOn && !set.is_warmup && set.side !== "L" && !emomIds.has(exerciseId)) {
      const restFor =
        exercises.find((e) => e.exercise_id === exerciseId)?.rest_seconds ??
        60;
      startRest(Math.max(15, restFor));
    }
    return id;
  };

  // left/right pairs, keyed by exercise_id. rows that collapsed onto one
  // exercise_id can't be told apart, so those are skipped.
  const { leaderToFollower, followerToLeader } = useMemo(() => {
    const pairs = pairSides(
      exercises.map((e) => ({ id: e.id, name: e.name, order_index: e.order_index })),
    );
    const rowById = new Map(exercises.map((e) => [e.id, e]));
    const l2f = new Map<string, string>();
    const f2l = new Map<string, string>();
    for (const pair of new Set(pairs.values())) {
      const leader = rowById.get(pair.leaderId)?.exercise_id;
      const follower = rowById.get(pair.followerId)?.exercise_id;
      if (!leader || !follower || leader === follower) continue;
      l2f.set(leader, follower);
      f2l.set(follower, leader);
    }
    return { leaderToFollower: l2f, followerToLeader: f2l };
  }, [exercises]);

  const carryFor = (exerciseId: string): SessionSet[] | null => {
    const leader = followerToLeader.get(exerciseId);
    return leader ? sets.filter((s) => s.exercise_id === leader) : null;
  };

  // changing the first side's weight drags the second side along, as long
  // as the second side was logged at the old weight (i.e. it was carried).
  const upsertSynced = async (exerciseId: string, set: UpsertPayload) => {
    const before =
      sets.find(
        (s) => s.exercise_id === exerciseId && s.set_number === set.set_number,
      )?.weight ?? null;
    const id = await upsert(exerciseId, set);
    const followerId = leaderToFollower.get(exerciseId);
    if (followerId && before !== null && set.weight !== before) {
      const twin = sets.find(
        (s) => s.exercise_id === followerId && s.set_number === set.set_number,
      );
      if (twin && twin.weight === before) {
        await upsert(followerId, {
          id: twin.id,
          set_number: twin.set_number,
          weight: set.weight,
          reps: twin.reps,
          rpe: twin.rpe,
          is_warmup: twin.is_warmup,
          notes: twin.notes,
          side: twin.side ?? null,
        });
      }
    }
    return id;
  };

  const del = async (setId: string) => {
    await deleteSessionSet(sessionId, setId);
    setSets((prev) => prev.filter((s) => s.id !== setId));
  };

  const hasExtras = useMemo(
    () => exercises.some((e) => e.is_extra),
    [exercises],
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [finishPromptOpen, setFinishPromptOpen] = useState(false);

  const finishDirect = () => {
    startTransition(async () => {
      await finishSession(sessionId, notes);
    });
  };

  const onFinishTap = () => {
    if (workingSetsLogged === 0 && !confirm("You haven't logged any sets. Finish anyway?")) {
      return;
    }
    if (hasExtras && hasPlanDay) {
      setFinishPromptOpen(true);
    } else {
      finishDirect();
    }
  };

  const renderGroup = (g: (typeof groups)[number]) => {
          const isSuperset = g.items.length > 1 && !!g.letter;
          if (!isSuperset) {
            const item = g.items[0];
            return (
              <SoloExerciseCard
                key={item._ex.id}
                exercise={item._ex}
                sets={sets
                  .filter((s) => s.exercise_id === item._ex.exercise_id)
                  .sort((a, b) => a.set_number - b.set_number)}
                onUpsert={(set) => upsertSynced(item._ex.exercise_id, set)}
                carrySets={carryFor(item._ex.exercise_id)}
                onDelete={del}
                onRemoveExtra={
                  item._ex.is_extra && item._ex.extra_id
                    ? () => removeSessionExtra(item._ex.extra_id!, sessionId)
                    : undefined
                }
                finished={finished}
              />
            );
          }
          return (
            <SupersetBlock
              key={g.id}
              timerKey={`liftkit.emom.${sessionId}.${g.letter}`}
              letter={g.letter!}
              exercises={g.items.map((it) => it._ex)}
              setsByExercise={Object.fromEntries(
                g.items.map((it) => [
                  it._ex.exercise_id,
                  sets
                    .filter((s) => s.exercise_id === it._ex.exercise_id)
                    .sort((a, b) => a.set_number - b.set_number),
                ]),
              )}
              onUpsert={upsertSynced}
              carryFor={carryFor}
              onDelete={del}
              onRemoveExtra={async (extraId) => {
                await removeSessionExtra(extraId, sessionId);
              }}
              finished={finished}
            />
          );
  };

  return (
    <BaseUnitContext.Provider value={baseUnit}>
    <SessionIdContext.Provider value={sessionId}>
    <SwapContext.Provider value={finished ? null : swapApi}>
    <SidedContext.Provider value={sided}>
    <CurrentSetContext.Provider value={finished ? null : currentKey}>
    <div className="space-y-5">
      <ProgressHeader done={workingSetsLogged} total={totalSets} />
      <BottomBar
        done={workingSetsLogged}
        total={totalSets}
        extra={extraTotal > 0 ? { done: extraLogged, total: extraTotal } : null}
        restOn={restOn}
        onToggleRest={() => setRestOn((v) => !v)}
        // a day with no rest anywhere (mobility) has nothing to toggle
        canRest={!finished && exercises.some((e) => (e.rest_seconds ?? 0) > 0)}
      />

      {exercises.length === 0 && (
        <p className="card p-6 text-center text-[15px] text-(--muted)">
          Nothing planned for this day yet. Add an exercise to start logging.
        </p>
      )}


      <div className="space-y-4">
        {groups.filter((g) => !g.items.every((it) => optionalIds.has(it._ex.exercise_id))).map(renderGroup)}

        {!finished && optionalRows.length > 0 && (
          <ExtraCard rows={optionalRows} minutes={extraMinutes} on={withExtra} onToggle={toggleExtra} />
        )}
        {(withExtra || finished) && groups.some((g) => g.items.every((it) => optionalIds.has(it._ex.exercise_id))) && (
          <div className="space-y-4 rounded-[18px] border border-dashed border-(--border) p-3">
            <p className="px-1 text-[13px] text-(--muted)">
              Extra, only because there was time. Not part of the short day.
            </p>
            {groups.filter((g) => g.items.every((it) => optionalIds.has(it._ex.exercise_id))).map(renderGroup)}
          </div>
        )}

        {!finished && (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="btn btn-secondary btn-block"
          >
            Add an exercise
          </button>
        )}
      </div>


      <label className="card block space-y-2 p-4">
        <span className="label">Notes</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => {
            if (finished) updateSession(sessionId, { notes });
          }}
          rows={2}
          placeholder="How it felt, weights to change next time"
          className="w-full resize-y rounded-xl bg-(--surface-2) px-3 py-2 text-[15px] outline-none placeholder:text-(--faint) focus:ring-2 focus:ring-(--accent-line)"
        />
      </label>

      {/* at the end of the page, not pinned under your thumb mid-workout.
          it only turns into the loud button once every set is logged */}
      {!finished && (
        <button
          type="button"
          onClick={onFinishTap}
          disabled={pending}
          className={`btn btn-block ${workingSetsLogged >= totalSets && totalSets > 0 ? "btn-primary" : "btn-secondary"}`}
        >
          {pending ? "Finishing…" : "Finish workout"}
        </button>
      )}

      {pickerOpen && (
        <AddExercisePicker
          library={library}
          existingExerciseIds={exercises.map((e) => e.exercise_id)}
          activeSupersetCodes={activeSupersetCodes}
          onAdd={async (input) => {
            await addSessionExtra(sessionId, input);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {finishPromptOpen && (
        <FinishWorkoutPrompt
          sessionId={sessionId}
          planName={planName}
          notes={notes}
          onClose={() => setFinishPromptOpen(false)}
        />
      )}

      {!finished && current && (
        <JumpToCurrent
          targetId={`set-${current.exerciseId}-${current.setNumber}`}
          label={
            sided.has(current.exerciseId)
              ? `Set ${roundOf(current.setNumber)} ${sideWord(sideOf(current.setNumber)).toLowerCase()}, ${current.name}`
              : `${current.say}, ${current.name}`
          }
          raised={restOn && restSecondsLeft !== null}
        />
      )}

      {restOn && restSecondsLeft !== null && (
        <button
          type="button"
          onClick={clearRest}
          aria-label="Skip rest"
          className="fixed left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-(--foreground) py-2 pr-4 pl-3 text-(--background) shadow-lg"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 4.5rem)" }}
        >
          <span className="text-[13px] font-semibold opacity-70">Rest</span>
          <span className="num text-[22px] leading-none">{formatRest(restSecondsLeft)}</span>
          <span className="text-[12px] font-semibold opacity-70">Skip</span>
        </button>
      )}
      {swapTarget && swapTarget.plan_day_exercise_id && (
        <SwapSheet
          exercise={swapTarget}
          library={library}
          onClose={() => setSwapTarget(null)}
          onSwap={async (exerciseId, updatePlan) => {
            await swapExercise({
              sessionId,
              planDayExerciseId: swapTarget.plan_day_exercise_id,
              exerciseId,
              updatePlan,
            });
            setSwapTarget(null);
          }}
        />
      )}
    </div>
    </CurrentSetContext.Provider>
    </SidedContext.Provider>
    </SwapContext.Provider>
    </SessionIdContext.Provider>
    </BaseUnitContext.Provider>
  );
}

function findCurrentSet(
  order: Exercise[][],
  sets: SessionSet[],
  sided: Set<string>,
  leadOf: (ex: Exercise, mine: SessionSet[]) => WarmupLead | null,
): { exerciseId: string; setNumber: number; name: string; say: string } | null {
  const nextOpen = (ex: Exercise): number | null => {
    const mine = sets.filter((s) => s.exercise_id === ex.exercise_id);
    const perRound = sided.has(ex.exercise_id) ? 2 : 1;
    const lead = leadOf(ex, mine);
    const goal = ex.prescribed_sets * perRound + (lead ? lead.count + lead.later : mine.filter((s) => s.is_warmup).length);
    const taken = new Set(mine.map((s) => s.set_number));
    for (let n = lead?.closed ? lead.count + 1 : 1; n <= goal; n++) if (!taken.has(n)) return n;
    return null;
  };
  const last = [...sets].sort((a, b) =>
    (b.logged_at ?? "").localeCompare(a.logged_at ?? ""),
  )[0];
  // right after a left side, the right side of the same set is next
  if (last && sided.has(last.exercise_id) && last.set_number % 2 === 1) {
    const ex = order.flat().find((e) => e.exercise_id === last.exercise_id);
    const taken = sets.some(
      (s) => s.exercise_id === last.exercise_id && s.set_number === last.set_number + 1,
    );
    if (ex && !taken) return { exerciseId: ex.exercise_id, setNumber: last.set_number + 1, name: ex.name, say: "" };
  }
  let gi = 0;
  let start = 0;
  if (last) {
    gi = order.findIndex((g) => g.some((e) => e.exercise_id === last.exercise_id));
    if (gi < 0) gi = 0;
    else start = order[gi].findIndex((e) => e.exercise_id === last.exercise_id) + 1;
  }
  for (let k = 0; k < order.length; k++) {
    const g = order[(gi + k) % order.length];
    for (let j = 0; j < g.length; j++) {
      const ex = g[(k === 0 ? start + j : j) % g.length];
      const n = nextOpen(ex);
      if (n == null) continue;
      const lead = leadOf(ex, sets.filter((s) => s.exercise_id === ex.exercise_id));
      const say = !lead ? `Set ${n}` : n <= lead.count ? "Warm-up" : `Set ${n - lead.count - lead.later}`;
      return { exerciseId: ex.exercise_id, setNumber: n, name: ex.name, say };
    }
  }
  return null;
}

// a way home after scrolling ahead to peek at what's next. it only shows
// while your current set is off screen.
function JumpToCurrent({
  targetId,
  label,
  raised,
}: {
  targetId: string;
  label: string;
  raised: boolean;
}) {
  const [away, setAway] = useState<"up" | "down" | null>(null);

  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    // the sticky progress header and the finish bar cover part of the screen
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setAway(null);
        else setAway(entry.boundingClientRect.top < 0 ? "up" : "down");
      },
      { rootMargin: "-120px 0px -60px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [targetId]);

  if (!away) return null;
  return (
    <button
      type="button"
      onClick={() =>
        document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "center" })
      }
      aria-label={`Back to your current set: ${label}`}
      className="fixed left-1/2 z-30 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-(--accent-line) bg-(--surface) py-2.5 pr-4 pl-3 shadow-lg transition-[bottom] duration-200"
      style={{ bottom: `calc(env(safe-area-inset-bottom) + ${raised ? "8rem" : "4.5rem"})` }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-(--accent)" aria-hidden>
        {away === "up" ? <path d="M12 19V5M5 12l7-7 7 7" /> : <path d="M12 5v14M5 12l7 7 7-7" />}
      </svg>
      <span className="truncate text-[14px] font-semibold">{label}</span>
    </button>
  );
}

function ProgressHeader({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.min(100, (done / total) * 100);
  return (
    <div className="sticky top-0 z-10 -mx-4 bg-(--background)/94 px-4 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2 backdrop-blur-md">
      <div className="h-1.5 overflow-hidden rounded-full bg-(--surface-2)">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${pct >= 100 ? "bg-(--ok)" : "bg-(--accent)"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// the set count and the rest toggle live at the bottom, under the thumb,
// where the floating pills also sit. the header is just the line.
function BottomBar({
  done,
  total,
  extra,
  restOn,
  onToggleRest,
  canRest,
}: {
  done: number;
  total: number;
  extra: { done: number; total: number } | null;
  restOn: boolean;
  onToggleRest: () => void;
  canRest: boolean;
}) {
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-20 border-t border-(--border) bg-(--background)/92 backdrop-blur-md"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex h-14 max-w-lg items-center justify-between gap-3 px-4">
        <div className="flex items-baseline gap-1.5">
          <span className="num text-[24px] leading-none">{done}</span>
          <span className="text-[14px] text-(--muted)">
            of <span className="num text-[16px]">{total}</span> sets
          </span>
          {extra && (
            <span className="ml-1 text-[13px] text-(--faint)">
              +<span className="num">{extra.done}</span>/<span className="num">{extra.total}</span> extra
            </span>
          )}
        </div>
        {canRest && (
          <button
            type="button"
            onClick={onToggleRest}
            aria-pressed={restOn}
            className={`flex h-10 items-center gap-2 rounded-full px-3.5 text-[14px] font-semibold ${restOn ? "bg-(--accent-soft) text-(--accent)" : "bg-(--surface-2) text-(--muted)"}`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${restOn ? "bg-(--accent)" : "border border-current"}`} aria-hidden />
            Rest timer {restOn ? "on" : "off"}
          </button>
        )}
      </div>
    </div>
  );
}

// ----- Solo exercise (not in a superset) -----

// the card holding the set you're on gets an accent outline and a faint
// tint, readable at a glance from the bench
function useIsActive(exerciseIds: string[]): boolean {
  const current = useContext(CurrentSetContext);
  return !!current && exerciseIds.some((id) => current.startsWith(`${id}-`));
}

const ACTIVE_CARD =
  "ring-2 ring-(--accent-line) bg-[color-mix(in_oklab,var(--surface)_93%,var(--accent))]";

// expanded by default. a finished exercise folds itself once, and any
// card can be folded or opened by hand. remembered for the session.
function useFold(exercise: Exercise, sets: SessionSet[], finished: boolean) {
  const sessionId = useContext(SessionIdContext);
  const key = `liftkit.fold.${sessionId}.${exercise.exercise_id}`;
  const [state, setState] = useState<"open" | "folded" | "auto">("auto");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      // restoring from storage can only happen after mount
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === "open" || saved === "folded") setState(saved);
    } catch {}
  }, [key]);
  const working = sets.filter((st) => !st.is_warmup).length;
  const sided = useContext(SidedContext).has(exercise.exercise_id);
  const planned = exercise.prescribed_sets * (sided ? 2 : 1);
  const done = planned > 0 && working >= planned;
  const folded = state === "auto" ? done && !finished : state === "folded";
  const toggle = () => {
    const next = folded ? "open" : "folded";
    setState(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {}
  };
  return { folded, toggle, done };
}

function FoldChevron({ folded, onToggle, name }: { folded: boolean; onToggle: () => void; name: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!folded}
      aria-label={folded ? `Open ${name}` : `Fold ${name}`}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-(--muted) hover:text-(--foreground)"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`transition-transform ${folded ? "" : "rotate-180"}`}
        aria-hidden
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>
  );
}

// the one line a folded card shows: name, what got done, a chevron
function FoldedRow({ exercise, sets, badge, onToggle }: { exercise: Exercise; sets: SessionSet[]; badge: string | null; onToggle: () => void }) {
  const working = sets.filter((st) => !st.is_warmup);
  const base = useContext(BaseUnitContext);
  const [unit] = useEntryUnit(exercise.exercise_id);
  const bw = isBodyweight(exercise.name, exercise.equipment);
  const summary = lastTimeParts(
    working.map((st) => ({ set_number: st.set_number, weight: st.weight, reps: st.reps, side: st.side ?? null })),
    (w) => `${formatWeight(convert(w, base, unit))} ${unit}`,
    bw,
  ).join(", ");
  return (
    <button type="button" onClick={onToggle} className="flex min-h-12 w-full items-center gap-2 text-left" aria-expanded={false}>
      {badge && <span className="chip chip-accent shrink-0">{badge}</span>}
      <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{exercise.name}</span>
      {working.length > 0 ? (
        <span className="num shrink-0 truncate text-[13px] text-(--muted)" style={{ maxWidth: "40%" }}>
          {summary}
        </span>
      ) : null}
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-(--ok) text-(--surface)">
        <CheckGlyph />
      </span>
    </button>
  );
}

function SoloExerciseCard({
  exercise,
  sets,
  carrySets,
  onUpsert,
  onDelete,
  onRemoveExtra,
  finished,
}: {
  exercise: Exercise;
  sets: SessionSet[];
  carrySets: SessionSet[] | null;
  onUpsert: (set: UpsertPayload) => Promise<string>;
  onDelete: (setId: string) => Promise<void>;
  onRemoveExtra?: () => Promise<void>;
  finished: boolean;
}) {
  const letter = parseSetCode(exercise.notes).code?.letter ?? null;
  const active = useIsActive([exercise.exercise_id]);
  const fold = useFold(exercise, sets, finished);
  if (fold.folded) {
    return (
      <section className="card px-4 py-1">
        <FoldedRow exercise={exercise} sets={sets} badge={letter} onToggle={fold.toggle} />
      </section>
    );
  }
  return (
    <section className={`card space-y-3 p-4 transition-shadow ${active ? ACTIVE_CARD : ""}`}>
      <ExerciseHeader
        exercise={exercise}
        badge={letter}
        inEmom={!!parseIntervals(exercise.prescribed_sets, parseSetCode(exercise.notes).cleanNotes)}
        onRemoveExtra={onRemoveExtra}
        fold={fold}
        sets={sets}
      />
      <SetList
        exercise={exercise}
        sets={sets}
        carrySets={carrySets}
        onUpsert={onUpsert}
        onDelete={onDelete}
        finished={finished}
      />
    </section>
  );
}

// ----- Superset block: exercises stacked, done back to back -----

function SupersetBlock({
  timerKey,
  letter,
  exercises,
  setsByExercise,
  carryFor,
  onUpsert,
  onDelete,
  onRemoveExtra,
  finished,
}: {
  timerKey: string;
  letter: string;
  exercises: Exercise[];
  setsByExercise: Record<string, SessionSet[]>;
  carryFor: (exerciseId: string) => SessionSet[] | null;
  onUpsert: (exerciseId: string, set: UpsertPayload) => Promise<string>;
  onDelete: (setId: string) => Promise<void>;
  onRemoveExtra?: (extraId: string) => Promise<void>;
  finished: boolean;
}) {
  const active = useIsActive(exercises.map((e) => e.exercise_id));
  const emom = emomPlan(exercises);
  const [ticks, setTicks] = useState<EmomTick[]>([]);
  return (
    <section className={`card overflow-hidden transition-shadow ${active ? ACTIVE_CARD : ""}`}>
      <div className="flex items-center gap-2 px-4 pt-4">
        <span
          className={`display flex h-7 w-7 items-center justify-center rounded-lg text-[16px] ${
            active ? "bg-(--accent) text-(--accent-contrast)" : "bg-(--accent-soft) text-(--accent)"
          }`}
        >
          {letter}
        </span>
        <span className="label">
          {emom
            ? `EMOM, ${emom.rounds} rounds of ${emom.minutesPerRound} minutes`
            : `Superset, ${exercises.length} exercises back to back`}
        </span>
      </div>
      {emom && !finished && (
        <div className="space-y-1.5 px-4 pt-3">
          <p className="text-[13px] text-(--muted)">
            Start each move at the top of its minute. What&rsquo;s left of the minute is rest. Each set fills itself in when its minute ends. Tap it to fix the reps or weight.
          </p>
          <CardioTimer
            totalSeconds={emom.steps.reduce((n, st) => n + st.seconds, 0)}
            steps={emom.steps}
            nowLabel="Now"
            persistKey={timerKey}
            onStepEnd={(i) => {
              const slot = emom.slots[i];
              if (slot) setTicks((prev) => [...prev, { ...slot, seq: prev.length + 1 }]);
            }}
          />
        </div>
      )}
      <EmomTickContext.Provider value={ticks}>
      <div className="divide-y divide-(--border)">
        {exercises.map((ex, i) => (
          <SupersetItem
            key={ex.id}
            exercise={ex}
            badge={`${letter}${i + 1}`}
            inEmom={!!emom}
            sets={setsByExercise[ex.exercise_id] ?? []}
            carrySets={carryFor(ex.exercise_id)}
            onUpsert={(set) => onUpsert(ex.exercise_id, set)}
            onDelete={onDelete}
            onRemoveExtra={ex.is_extra && ex.extra_id && onRemoveExtra ? () => onRemoveExtra(ex.extra_id!) : undefined}
            finished={finished}
          />
        ))}
      </div>
      </EmomTickContext.Provider>
    </section>
  );
}

function SupersetItem({
  exercise,
  badge,
  inEmom,
  sets,
  carrySets,
  onUpsert,
  onDelete,
  onRemoveExtra,
  finished,
}: {
  exercise: Exercise;
  badge: string;
  inEmom: boolean;
  sets: SessionSet[];
  carrySets: SessionSet[] | null;
  onUpsert: (set: UpsertPayload) => Promise<string>;
  onDelete: (setId: string) => Promise<void>;
  onRemoveExtra?: () => Promise<void> | void;
  finished: boolean;
}) {
  const fold = useFold(exercise, sets, finished);
  if (fold.folded) {
    return (
      <div className="px-4 py-1">
        <FoldedRow exercise={exercise} sets={sets} badge={badge} onToggle={fold.toggle} />
      </div>
    );
  }
  return (
    <div className="space-y-3 p-4">
      <ExerciseHeader exercise={exercise} badge={badge} inEmom={inEmom} onRemoveExtra={onRemoveExtra} fold={fold} sets={sets} />
      <SetList exercise={exercise} sets={sets} carrySets={carrySets} onUpsert={onUpsert} onDelete={onDelete} finished={finished} />
    </div>
  );
}

// "EMOM minute 2" in each exercise's notes (and "rest minute 5" on one)
// turns a superset into a minute by minute timer
function emomPlan(
  exercises: Exercise[],
): {
  rounds: number;
  minutesPerRound: number;
  steps: CardioStep[];
  // which exercise and round each step is, null for a rest minute
  slots: Array<{ exerciseId: string; round: number } | null>;
} | null {
  const byMinute = new Map<number, Exercise>();
  let rest: number | null = null;
  for (const ex of exercises) {
    const notes = ex.notes ?? "";
    const m = notes.match(/emom minute (\d+)/i);
    if (!m) return null;
    byMinute.set(Number(m[1]), ex);
    const r = notes.match(/rest minute (\d+)/i);
    if (r) rest = Number(r[1]);
  }
  const minutesPerRound = Math.max(...byMinute.keys(), rest ?? 0);
  const rounds = Math.max(...exercises.map((e) => e.prescribed_sets));
  const name = (ex: Exercise) => `${ex.name}, ${ex.prescribed_reps}`;
  const steps: CardioStep[] = [];
  const slots: Array<{ exerciseId: string; round: number } | null> = [];
  for (let r = 1; r <= rounds; r++) {
    for (let minute = 1; minute <= minutesPerRound; minute++) {
      const ex = byMinute.get(minute);
      slots.push(ex ? { exerciseId: ex.exercise_id, round: r } : null);
      steps.push(
        ex
          ? { label: name(ex), sub: `Round ${r} of ${rounds}`, seconds: 60 }
          : { label: "Rest", sub: r < rounds ? `Round ${r} of ${rounds} done` : "Last round done", seconds: 60 },
      );
    }
  }
  return { rounds, minutesPerRound, steps, slots };
}

function ExerciseHeader({
  exercise,
  badge,
  onRemoveExtra,
  inEmom = false,
  fold,
  sets = [],
}: {
  exercise: Exercise;
  badge: string | null;
  // today's logged sets, for the lifts that read their own progress
  sets?: SessionSet[];
  // the EMOM clock sets the rest, so the plan's rest time would mislead
  inEmom?: boolean;
  onRemoveExtra?: () => Promise<void> | void;
  fold?: { folded: boolean; toggle: () => void };
}) {
  const { cleanNotes } = parseSetCode(exercise.notes);
  const conv = weightConvention(exercise.name, exercise.equipment, planContext(exercise));
  const reps = formatRxReps(exercise.prescribed_reps);
  const base = useContext(BaseUnitContext);
  const [unit] = useEntryUnit(exercise.exercise_id);
  const show = (w: number) => formatWeight(convert(w, base, unit));
  const showWithUnit = (w: number) => `${show(w)} ${unit}`;
  const [openedAt] = useState(nowMs);
  // the plan card carries last time itself, right above today
  const showsPlan = !!setPlanFor(exercise, base, openedAt) || !!heavyFor(exercise, base, openedAt);
  const swap = useContext(SwapContext);
  const [undoing, setUndoing] = useState(false);
  return (
    <header className="space-y-1.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link
            href={`/exercises/${exercise.exercise_id}`}
            className="display block text-[24px] hover:underline"
          >
            {exercise.name}
          </Link>
        </div>
        {exercise.is_extra && <span className="chip shrink-0">Added</span>}
        {swap && exercise.plan_day_exercise_id && !exercise.swapped_from && (
          <button
            type="button"
            onClick={() => swap.open(exercise)}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-(--muted) hover:text-(--foreground)"
            aria-label={`Swap ${exercise.name} for another exercise`}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M7 4L3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8" />
            </svg>
            Swap
          </button>
        )}
        {fold && <FoldChevron folded={fold.folded} onToggle={fold.toggle} name={exercise.name} />}
        {onRemoveExtra && (
          <button
            type="button"
            onClick={() => {
              if (!confirm(`Remove ${exercise.name} from this workout?`)) return;
              void onRemoveExtra();
            }}
            className="btn btn-ghost btn-sm text-(--muted)"
          >
            Remove
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {badge && badge.length > 1 && (
          <span className="chip chip-accent num text-[13px]">{badge}</span>
        )}
        {reps && (
        <span className="chip">
          <span className="num text-[14px] text-(--foreground)">
            {formatSetsReps(exercise.prescribed_sets, exercise.prescribed_reps)}
          </span>
          {exercise.prescribed_weight != null && (
            <span className="num text-[14px] text-(--foreground)">
              @ {show(exercise.prescribed_weight)}
            </span>
          )}
        </span>
        )}
        {!inEmom && exercise.rest_seconds != null && exercise.rest_seconds > 0 && (
          <span className="chip">
            rest <span className="num text-[14px]">{exercise.rest_seconds}</span> s
          </span>
        )}
        {conv && conv.mode === "single" && (
          <span className="text-[12px] text-(--muted)" title={conv.summary}>
            Weight per dumbbell
          </span>
        )}
      </div>
      {exercise.swapped_from && (
        <div className="flex items-center gap-2 rounded-xl bg-(--accent-soft) px-3 py-2 text-[13px]">
          <span className="min-w-0 flex-1">
            Swapped in for <span className="font-semibold">{exercise.swapped_from.name}</span>, this workout only
          </span>
          {swap && (
            <button
              type="button"
              disabled={undoing}
              onClick={async () => {
                setUndoing(true);
                try {
                  await swap.undo(exercise);
                } finally {
                  setUndoing(false);
                }
              }}
              className="shrink-0 font-semibold text-(--accent)"
            >
              {undoing ? "Undoing…" : "Undo"}
            </button>
          )}
        </div>
      )}
      {exercise.last_swap && (
        <p className="text-[13px] text-(--muted)">
          Last time, {relativeDays(exercise.last_swap.logged_at)}, you did{" "}
          <span className="font-semibold text-(--foreground)">{exercise.last_swap.name}</span> instead
          {exercise.last_swap.sets.length > 0 && ": "}
          {exercise.last_swap.sets.map((s, i) => (
            <span key={i} className="num text-[15px] text-(--foreground)">
              {i > 0 ? ", " : ""}
              {s.weight != null ? show(s.weight) : "BW"}×{s.reps}
            </span>
          ))}
        </p>
      )}
      {/* the slot note was written for the planned exercise, so a swap drops it */}
      {cleanNotes && !exercise.swapped_from && <p className="text-[14px] text-(--muted)">{sentence(cleanNotes)}</p>}
      <div className="flex flex-wrap items-center gap-x-4">
        <HowToToggle name={exercise.name} />
        {!isBodyweight(exercise.name, exercise.equipment) && <SetupLine exerciseId={exercise.exercise_id} initial={exercise.setup ?? null} />}
      </div>
      {/palm rule/i.test(cleanNotes) && <PainScore context="handstand" label="Handstand pain this morning" />}
      {isCluster(exercise.notes) && <ClusterLine exercise={exercise} sets={sets} />}
      <TodayPlan exercise={exercise} showWithUnit={showWithUnit} />
      {exercise.last_session && !showsPlan && (
        <p className="text-[13px] text-(--muted)">
          {exercise.last_swap ? `Last time you did ${exercise.name}` : "Last time"}, {relativeDays(exercise.last_session.logged_at)}:{" "}
          {lastTimeParts(exercise.last_session.sets, showWithUnit, isBodyweight(exercise.name, exercise.equipment)).map((part, i) => (
            <span key={i} className="num text-[15px] text-(--foreground)">
              {i > 0 ? ", " : ""}
              {part}
            </span>
          ))}
          {exercise.last_session.sets.some((s) => s.side) && " (left/right)"}
        </p>
      )}
    </header>
  );
}

type UpsertPayload = {
  id: string | null;
  set_number: number;
  weight: number | null;
  reps: number;
  rpe: number | null;
  is_warmup: boolean;
  notes: string | null;
  side?: Side | null;
  // filled in by the EMOM clock, not tapped
  quiet?: boolean;
};

function SetList({
  exercise,
  sets,
  carrySets = null,
  onUpsert,
  onDelete,
  finished,
}: {
  exercise: Exercise;
  sets: SessionSet[];
  carrySets?: SessionSet[] | null;
  onUpsert: (set: UpsertPayload) => Promise<string>;
  onDelete: (setId: string) => Promise<void>;
  finished: boolean;
}) {
  const [expandedSetNumber, setExpandedSetNumber] = useState<number | null>(
    null,
  );
  const currentSet = useContext(CurrentSetContext);
  const emomTicks = useContext(EmomTickContext);
  // the speed you're really running the fast parts at, null = the plan's
  const [fastKmh, setFastKmh] = useState<number | null>(null);
  const sided = useContext(SidedContext).has(exercise.exercise_id);
  const roundFor = (n: number) => (sided ? roundOf(n) : n);
  const sideFor = (n: number): Side | null => (sided ? sideOf(n) : null);
  const weightConv = weightConvention(exercise.name, exercise.equipment, planContext(exercise));
  const kind = weightKind(exercise.name, exercise.equipment, planContext(exercise));
  const base = useContext(BaseUnitContext);
  const [unit, setUnit] = useEntryUnit(exercise.exercise_id);
  const toShown = (w: number | null) => (w == null ? null : convert(w, base, unit));
  const unitLabel = unit !== base ? unit : null;

  // warmups don't count toward the prescribed working-set goal, so
  // reserve an extra row for each warmup already logged.
  const [openedAt] = useState(nowMs);
  const heavy = useMemo(() => heavyFor(exercise, base, openedAt), [exercise, base, openedAt]);
  const lead = warmupLead(heavy, sets);
  const warmupCount = lead ? lead.count + lead.later : sets.filter((s) => s.is_warmup).length;
  const maxSet = Math.max(
    exercise.prescribed_sets * (sided ? 2 : 1) + warmupCount,
    ...sets.map((s) => s.set_number),
    0,
  );

  const rows: Array<{ n: number; logged: SessionSet | null }> = [];
  for (let n = 1; n <= maxSet; n++) {
    const logged = sets.find((s) => s.set_number === n) ?? null;
    // a warm-up you skipped has nothing to say once the heavy set is done
    if (!logged && lead?.closed && n <= lead.count) continue;
    rows.push({ n, logged });
  }
  const buildUpFor = (n: number) => (lead && !lead.closed && n <= lead.count ? heavy?.buildUp[n - 1] ?? null : null);

  // last time was logged per side: same set number. last time had one row
  // for both sides: that round's row, since its reps were per side anyway.
  // and the other way round, the left row stands for the round.
  const lastBySide = (exercise.last_session?.sets ?? []).some((s) => s.side);
  const lastForSet = (n: number): LastSessionSet | null => {
    const want = sided === lastBySide ? n : sided ? roundOf(n) : n * 2 - 1;
    return exercise.last_session?.sets.find((s) => s.set_number === want) ?? null;
  };

  const plan = useMemo(() => setPlanFor(exercise, base, openedAt), [exercise, base, openedAt]);
  const lastInOrder = useMemo(() => [...(exercise.last_session?.sets ?? [])].sort((a, b) => a.set_number - b.set_number), [exercise.last_session]);
  const shape = heavyShape(exercise.prescribed_reps);
  // warm-ups take set numbers, and the heavy set is the first working one,
  // not whatever is numbered 1
  const workingNumber = (n: number) =>
    lead ? n - lead.count - sets.filter((s) => s.is_warmup && s.set_number > lead.count && s.set_number < n).length : n;
  const targetFor = (n: number) => repTargetForSet(exercise.prescribed_reps, lead ? Math.max(1, workingNumber(n)) : roundFor(n));
  const rowLabel = (n: number, warm: boolean) => (lead ? (warm ? "W" : String(workingNumber(n))) : slotLabel(n, sided));

  // what this set was last time, and how today's differs from it. it sits on
  // the row itself because that's where you look when you're half asleep
  const compareTo = (n: number, weight: number | null, reps: number | null): { was: string; change: string | null; moved: "weight" | "reps" | null } | null => {
    if (!plan && !heavy) return null;
    const side = sideFor(n);
    const pool = lastBySide ? lastInOrder.filter((s) => s.side === (side ?? "L")) : lastInOrder;
    const was = pool[(lead ? workingNumber(n) : roundFor(n)) - 1];
    if (!was) return null;
    const w = was.weight == null ? null : toShown(was.weight);
    const text = `Last ${w == null ? "" : `${formatWeight(w)}${unitLabel ? ` ${unitLabel}` : ""} × `}${was.reps}`;
    const scheme = heavy ? (workingNumber(n) === 1 ? heavy.top.why : heavy.back.why) : plan!.kind;
    if (scheme === "start" || scheme === "back" || scheme === "again") return { was: text, change: null, moved: null };
    if (plan?.kind === "pin" && weight == null) return { was: text, change: "Pin up", moved: "weight" };
    if (weight == null || was.weight == null) return { was: text, change: null, moved: null };
    const now = toShown(weight)!;
    if (now > w! + 0.05) return { was: text, change: `+${formatWeight(now - w!)}${unitLabel ? ` ${unitLabel}` : ""}`, moved: "weight" };
    if (Math.abs(now - w!) <= 0.05 && reps != null && reps > was.reps) return { was: text, change: `+${reps - was.reps} ${reps - was.reps === 1 ? "rep" : "reps"}`, moved: "reps" };
    return { was: text, change: null, moved: null };
  };

  const suggestedForSet = (
    n: number,
  ): { weight: number | null; reps: number | null; weightKnown: boolean } => {
    const target = targetFor(n);
    const buildUp = buildUpFor(n);
    if (buildUp) return { weight: convert(buildUp.weight, "kg", base), reps: buildUp.reps, weightKnown: true };
    if (heavy && shape) {
      const working = sets.filter((s) => !s.is_warmup && s.set_number < n).sort((a, b) => a.set_number - b.set_number);
      if (target.text === String(shape.top)) {
        return { weight: convert(heavy.top.weight, "kg", base), reps: shape.top, weightKnown: true };
      }
      const goal = heavy.goals[workingNumber(n) - 2] ?? target.value;
      // today's own lighter sets lead once there is one: a weight you
      // changed stays changed, with the reps back at the bottom if it's more
      const prev = working.slice(1).at(-1);
      const planned = convert(heavy.back.weight, "kg", base);
      if (prev?.weight != null) return { weight: prev.weight, reps: prev.weight > planned + 0.5 ? target.value : goal, weightKnown: true };
      return { weight: planned, reps: goal, weightKnown: true };
    }
    // your right side starts from what your left side just did
    const leftSide =
      sided && n % 2 === 0
        ? sets.find((s) => s.set_number === n - 1 && !s.is_warmup) ?? null
        : null;
    const prevInSession =
      [...sets]
        .filter((s) => !s.is_warmup)
        .sort((a, b) => b.set_number - a.set_number)[0] ?? null;
    const sameSetLast = lastForSet(n);

    // the other side's weight for this set wins over everything: you use
    // the same dumbbell on both sides.
    const carried =
      carrySets?.find((s) => s.set_number === n && !s.is_warmup)?.weight ??
      null;

    const goal = plan?.goals[roundFor(n) - 1];
    if (plan && goal != null && !leftSide) {
      const planned = plan.weight == null ? null : convert(plan.weight, "kg", base);
      const now = carried ?? prevInSession?.weight ?? planned;
      const heavier = planned != null && now != null && now > planned + 0.5;
      // a pin you have to find on the machine: better to ask than to fill in
      // last week's number and have it logged on autopilot
      return { weight: now, reps: heavier ? target.value : goal, weightKnown: now != null };
    }

    // the plan's reps win over history: last time may have been a 20/15/10
    // pyramid, today says 3 x 12. history still sets the load, scaled to the
    // reps you're doing now.
    const fits = (r: number | null) => r != null && repsFitTarget(r, target.text);
    const reps = leftSide
      ? leftSide.reps
      : target.value == null
        ? sameSetLast?.reps ?? prevInSession?.reps ?? null
        : fits(sameSetLast?.reps ?? null)
          ? sameSetLast!.reps
          : fits(prevInSession?.reps ?? null)
            ? prevInSession!.reps
            : target.value;

    const scaleTo = (w: number, from: number, to: number) => {
      const oneRM = w * (1 + from / 30);
      const shown = convert(oneRM / (1 + to / 30), base, unit);
      return convert(snapWeight(kind, shown, unit), unit, base);
    };
    const lastWorking = (exercise.last_session?.sets ?? []).filter(
      (s) => s.weight != null && s.reps != null && s.reps > 0,
    );

    let weight: number | null;
    if (leftSide) {
      weight = leftSide.weight;
    } else if (carried != null) {
      weight = carried;
    } else if (prevInSession?.weight != null && prevInSession.reps === reps) {
      // straight sets: keep today's weight
      weight = prevInSession.weight;
    } else if (sameSetLast?.weight != null && (reps == null || sameSetLast.reps === reps)) {
      // a pyramid you've done before: last time's weight for this step
      weight = sameSetLast.weight;
    } else if (prevInSession?.weight != null && prevInSession.reps != null && reps != null) {
      weight = scaleTo(prevInSession.weight, prevInSession.reps, reps);
    } else if (lastWorking.length > 0 && reps != null) {
      // a typical set from last time (the middle one by estimated max), so
      // one heavy top set doesn't set the load for all of today's sets
      const ranked = lastWorking
        .map((s) => ({ s, e: s.weight! * (1 + s.reps / 30) }))
        .sort((x, y) => x.e - y.e);
      const mid = ranked[Math.floor((ranked.length - 1) / 2)].s;
      weight = scaleTo(mid.weight!, mid.reps, reps);
    } else {
      weight = prevInSession?.weight ?? exercise.prescribed_weight;
    }

    // with no history, no other side and no earlier set, an empty weight
    // would quietly log bodyweight on a barbell. make the lifter pick one.
    // an old bodyweight entry only counts as an answer for moves that
    // aren't obviously loaded (a barbell or dumbbell name or equipment)
    const loaded =
      kind !== "other" ||
      ["barbell", "dumbbell", "kettlebell", "cable"].includes(exercise.equipment ?? "");
    const weightKnown =
      weight != null ||
      isBodyweight(exercise.name, exercise.equipment) ||
      (!loaded && (!!sameSetLast || !!prevInSession));

    return { weight, reps, weightKnown };
  };

  // when this exercise's EMOM minute ends, fill in that round's set with
  // what was planned, unless you already logged it. a set that still needs
  // a weight picked waits for you instead.
  const autoFill = (tick: EmomTick, override?: { reps: number; notes: string }) => {
    if (finished || sided || tick.exerciseId !== exercise.exercise_id) return;
    if (sets.some((st) => st.set_number === tick.round)) return;
    const suggest = suggestedForSet(tick.round);
    if (suggest.reps == null || !suggest.weightKnown) return;
    void onUpsert({
      id: null,
      set_number: tick.round,
      weight: override ? null : suggest.weight,
      reps: override?.reps ?? suggest.reps,
      rpe: null,
      is_warmup: false,
      notes: override?.notes ?? null,
      quiet: true,
    });
  };
  const autoFillRef = useRef(autoFill);
  useEffect(() => {
    autoFillRef.current = autoFill;
  });
  const handledTicks = useRef(0);
  useEffect(() => {
    for (const t of emomTicks) {
      if (t.seq <= handledTicks.current) continue;
      handledTicks.current = t.seq;
      autoFillRef.current(t);
    }
  }, [emomTicks]);

  if (finished) {
    const logged = rows.filter((r) => r.logged);
    if (logged.length === 0) {
      return <p className="text-[14px] text-(--faint)">Not logged</p>;
    }
    return (
      <ul className="space-y-1.5">
        {logged.map((r) => (
          <li key={r.n}>
            <LoggedRow set={r.logged!} metres={metres} suffix={rowSuffix} bodyweight={bodyweightMove} label={slotLabel(r.n, sided)} shownWeight={toShown(r.logged!.weight)} unitLabel={unitLabel} onEdit={() => {}} readOnly />
          </li>
        ))}
      </ul>
    );
  }

  // the first unlogged set is where this exercise is up to
  const nextUp = rows.find((r) => !r.logged)?.n ?? null;

  const parsedNotes = parseSetCode(exercise.notes);
  // a swap for this workout only: the slot's shape (a timed hold, a
  // steps script) belonged to the planned exercise, so a plain lift
  // swapped in logs reps, not seconds
  const swappedToReps = !!exercise.swapped_from && !/\b(hold|plank|lever|hang|l-sit|sit|bridge|support|iso|carry|march)\b/i.test(exercise.name);
  const cardio = swappedToReps ? null : parseCardio(exercise.prescribed_reps, parsedNotes.cleanNotes, parsedNotes.stepsText);
  // "200 m" is a distance, not reps, and needs no weight
  const metres = /^\s*\d+\s*m\s*$/i.test(exercise.prescribed_reps);
  const intervals = cardio
    ? null
    : parseIntervals(exercise.prescribed_sets, parsedNotes.cleanNotes, fastKmh ?? undefined);
  const hold = cardio || intervals || swappedToReps ? null : parseHold(exercise.prescribed_reps);
  const steps = hold ? holdSteps(hold, parseSteps(parsedNotes.stepsText)) : [];
  // what the number on a set row means when it isn't reps
  const rowSuffix = hold ? "s" : cardio ? "min" : null;
  const bodyweightMove = isBodyweight(exercise.name, exercise.equipment);
  return (
    <div className="space-y-2">
    {cardio && (
      <CardioTimer
        totalSeconds={cardio.totalSeconds}
        steps={cardio.steps}
        persistKey={`liftkit.cardio-ex.${exercise.exercise_id}.${new Date().toISOString().slice(0, 10)}`}
        onComplete={
          nextUp != null
            ? () => {
                void onUpsert({
                  id: null,
                  set_number: nextUp,
                  weight: null,
                  reps: Math.max(1, Math.round(cardio.totalSeconds / 60)),
                  rpe: null,
                  is_warmup: false,
                  notes: null,
                });
              }
            : undefined
        }
      />
    )}
    {intervals && (
      <div>
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-(--surface-2) px-3 py-2">
          <span className="min-w-0 flex-1 text-[13px] text-(--muted)">
            Fast speed you&rsquo;re running. Each effort logs its distance from this when it ends.
          </span>
          <button
            type="button"
            onClick={() => setFastKmh(Math.max(4, Math.round((intervals.fastKmh - 0.5) * 2) / 2))}
            className="btn btn-secondary btn-sm w-10 px-0"
            aria-label="Half a km/h slower"
          >
            −
          </button>
          <span className="num w-16 text-center text-[18px]">{intervals.fastKmh} km/h</span>
          <button
            type="button"
            onClick={() => setFastKmh(Math.min(25, Math.round((intervals.fastKmh + 0.5) * 2) / 2))}
            className="btn btn-secondary btn-sm w-10 px-0"
            aria-label="Half a km/h faster"
          >
            +
          </button>
        </div>
        <CardioTimer
          totalSeconds={intervals.steps.reduce((t, st) => t + st.seconds, 0)}
          steps={intervals.steps}
          nowLabel="Set to"
          persistKey={`liftkit.intervals.${exercise.exercise_id}.${new Date().toISOString().slice(0, 10)}`}
          onStepEnd={(i) => {
            const round = intervals.workIndex.get(i);
            if (round != null) {
              const metres = Math.round((intervals.fastKmh / 3.6) * intervals.workSeconds);
              autoFillRef.current(
                { exerciseId: exercise.exercise_id, round, seq: 0 },
                { reps: metres, notes: `${intervals.fastKmh} km/h for ${intervals.workSeconds} s` },
              );
            }
          }}
        />
      </div>
    )}
    {hold && nextUp != null && (
      <div>
        <p className="label pb-1">
          Set <span className="num text-[14px] text-(--foreground)">{nextUp}</span> logs itself when the timer ends
        </p>
        <CardioTimer
          key={`hold-${nextUp}`}
          totalSeconds={steps.reduce((t, st) => t + st.seconds, 0)}
          steps={steps}
          onComplete={() => {
            const suggest = suggestedForSet(nextUp);
            void onUpsert({
              id: null,
              set_number: nextUp,
              weight: suggest.weight,
              reps: hold.seconds,
              rpe: null,
              is_warmup: false,
              notes: null,
            });
          }}
        />
      </div>
    )}
    <ul className="space-y-1.5">
      {rows.map((r) => {
        const isExpanded = expandedSetNumber === r.n;
        const gap = sided && r.n > 1 && r.n % 2 === 1 ? "pt-2" : "";
        if (isExpanded) {
          const suggest = suggestedForSet(r.n);
          return (
            <li key={r.n} id={`set-${exercise.exercise_id}-${r.n}`} className={`scroll-mt-32 ${gap}`}>
              <SetEditor
                setNumber={r.n}
                label={sided ? `Set ${roundOf(r.n)}, ${sideWord(sideOf(r.n)).toLowerCase()} side` : lead ? (buildUpFor(r.n) || r.logged?.is_warmup ? "Warm-up set" : `Set ${workingNumber(r.n)}`) : undefined}
                initialWeight={toShown(r.logged?.weight ?? suggest.weight)}
                unit={unit}
                onUnitChange={setUnit}
                initialReps={r.logged?.reps ?? suggest.reps}
                initialIsWarmup={r.logged?.is_warmup ?? !!buildUpFor(r.n)}
                finished={finished}
                showDelete={!!r.logged}
                weightConv={weightConv}
                weightKind={kind}
                onSave={async (state) => {
                  await onUpsert({
                    id: r.logged?.id ?? null,
                    set_number: r.n,
                    weight: state.weight == null ? null : convert(state.weight, state.unit, base),
                    reps: state.reps,
                    rpe: r.logged?.rpe ?? null,
                    is_warmup: state.is_warmup,
                    notes: r.logged?.notes ?? null,
                    side: r.logged?.side ?? sideFor(r.n),
                  });
                  setExpandedSetNumber(null);
                }}
                onCancel={() => setExpandedSetNumber(null)}
                onDelete={
                  r.logged
                    ? async () => {
                        await onDelete(r.logged!.id);
                        setExpandedSetNumber(null);
                      }
                    : undefined
                }
              />
            </li>
          );
        }
        if (r.logged) {
          return (
            <li key={r.n} id={`set-${exercise.exercise_id}-${r.n}`} className={`scroll-mt-32 ${gap}`}>
              <LoggedRow
                set={r.logged}
                metres={metres}
                suffix={rowSuffix}
                bodyweight={bodyweightMove}
                label={rowLabel(r.n, r.logged.is_warmup)}
                shownWeight={toShown(r.logged.weight)}
                unitLabel={unitLabel}
                onEdit={() => setExpandedSetNumber(r.n)}
              />
            </li>
          );
        }
        const suggest = suggestedForSet(r.n);
        const target = targetFor(r.n);
        const warm = buildUpFor(r.n);
        const heavySet = !!lead && !warm && workingNumber(r.n) === 1;
        const compare = warm ? null : compareTo(r.n, suggest.weight, suggest.reps);
        return (
          <li key={r.n} id={`set-${exercise.exercise_id}-${r.n}`} className={`scroll-mt-32 ${gap}`}>
            <QuickLogRow
              setNumber={r.n}
              metres={metres}
              suffix={rowSuffix}
              bodyweight={bodyweightMove}
              label={rowLabel(r.n, !!warm)}
              sideName={sided ? sideWord(sideOf(r.n)) : warm ? "Warm-up" : heavySet ? "Heavy set" : null}
              weight={toShown(suggest.weight)}
              unitLabel={unitLabel}
              weightKnown={suggest.weightKnown}
              reps={suggest.reps}
              targetText={target.text}
              showTarget={target.perSet && !warm && !heavySet && !compare}
              compare={compare}
              current={currentSet === `${exercise.exercise_id}-${r.n}`}
              onExpand={() => setExpandedSetNumber(r.n)}
              onQuickLog={async () => {
                if (suggest.reps === null || !suggest.weightKnown) {
                  setExpandedSetNumber(r.n);
                  return;
                }
                await onUpsert({
                  id: null,
                  set_number: r.n,
                  weight: suggest.weight,
                  reps: suggest.reps,
                  rpe: null,
                  is_warmup: !!warm,
                  notes: null,
                  side: sideFor(r.n),
                });
              }}
            />
          </li>
        );
      })}
      <li>
        <button
          type="button"
          onClick={() => setExpandedSetNumber(maxSet + 1)}
          className="h-10 w-full rounded-xl text-[14px] font-semibold text-(--muted) hover:bg-(--surface-2) hover:text-(--foreground)"
        >
          Add a set
        </button>
      </li>
    </ul>
    </div>
  );
}

// "seat 4, pin 7", "45 cm box": the one line you'd otherwise have to
// remember. saved per exercise, shown every time after.
function SetupLine({ exerciseId, initial }: { exerciseId: string; initial: string | null }) {
  const sessionId = useContext(SessionIdContext);
  const [value, setValue] = useState(initial ?? "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initial ?? "");
  const [pending, startTransition] = useTransition();

  const commit = () => {
    const next = draft.trim();
    setEditing(false);
    if (next === value) return;
    setValue(next);
    startTransition(async () => {
      try {
        await saveSetup({ exerciseId, setup: next, sessionId });
      } catch {}
    });
  };

  if (editing) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
        className="flex items-center gap-1.5"
      >
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          placeholder="Seat 4, pin 7, 45 cm box…"
          aria-label="Setup for this exercise"
          maxLength={120}
          className="h-10 min-w-0 flex-1 rounded-lg border border-(--border) bg-(--background) px-3 text-[16px] outline-none placeholder:text-(--faint) focus:border-(--accent-line)"
        />
        <button type="submit" className="btn btn-primary btn-sm">
          Save
        </button>
      </form>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
      disabled={pending}
      className={`flex h-8 items-center gap-1.5 text-[13px] font-semibold ${value ? "text-(--foreground)" : "text-(--muted)"}`}
      aria-label={value ? `Setup: ${value}. Tap to change` : "Add a setup note"}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 8h10M4 16h6M18 6v4M16 8h4M14 14v4M12 16h4" />
      </svg>
      {value ? <span>Setup: {value}</span> : <span>Setup</span>}
    </button>
  );
}

function HowToToggle({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const h = howTo("", name);
  if (!h) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex h-8 items-center gap-1 text-[13px] font-semibold text-(--accent)"
      >
        How to
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="space-y-2 rounded-xl bg-(--surface-2) p-3">
          <p className="text-[14px] leading-relaxed">{h.how}</p>
          <ul className="space-y-1">
            {h.cues.map((c) => (
              <li key={c} className="flex gap-2 text-[13px] text-(--muted)">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-(--accent)" aria-hidden />
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// "30 s" or "30 s/side" in the plan: a hold you time, not reps you count
function parseHold(reps: string): { seconds: number; perSide: boolean } | null {
  const m = reps.match(/^\s*(\d+)\s*(s|sec|secs|seconds)\b(\s*\/\s*side)?/i);
  if (!m) return null;
  return { seconds: Number(m[1]), perSide: !!m[3] };
}

// a plain hold is one step. a Steps: note (hold, press, lift...) replaces
// it with the sequence, run once per side when the hold is per side.
function holdSteps(h: { seconds: number; perSide: boolean }, named: CardioStep[] = []): CardioStep[] {
  const getSet = { label: "Get in position", seconds: 5 };
  const one = (side: string | null): CardioStep[] =>
    named.length > 0
      ? named.map((s) => ({ ...s, sub: side ? [side, s.sub].filter(Boolean).join(": ") : s.sub }))
      : [{ label: side ? `${side} side` : "Hold", seconds: h.seconds }];
  if (!h.perSide) return [getSet, ...one(null)];
  return [getSet, ...one("Left"), { label: "Switch sides", seconds: 5 }, ...one("Right")];
}

function planContext(exercise: Exercise): string {
  return `${exercise.notes ?? ""} ${exercise.prescribed_reps ?? ""}`;
}

function CheckGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function LoggedRow({
  set,
  metres = false,
  suffix = null,
  bodyweight = false,
  label,
  shownWeight,
  unitLabel,
  onEdit,
  readOnly = false,
}: {
  set: SessionSet;
  shownWeight: number | null;
  unitLabel: string | null;
  onEdit: () => void;
  readOnly?: boolean;
  label: string;
  metres?: boolean;
  // a timed or distance row: "90 s", "11 min", "200 m". no weight shown
  suffix?: string | null;
  // a bodyweight move logged at 0 reads as BW, not 0 kg
  bodyweight?: boolean;
}) {
  const unitWord = suffix ?? (metres ? "m" : null);
  const bw = shownWeight == null || (bodyweight && shownWeight === 0);
  const body = (
    <>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-(--ok) text-(--surface)">
        <CheckGlyph />
      </span>
      <span className="num min-w-5 text-[15px] text-(--muted)">{label}</span>
      {set.is_warmup && <span className="chip">Warm-up</span>}
      {unitWord ? (
        <span className="ml-auto flex items-baseline gap-1">
          <span className="num text-[24px] leading-none">{set.reps}</span>
          <span className="text-[14px] text-(--muted)">{unitWord}</span>
        </span>
      ) : (
        <span className="ml-auto flex items-baseline gap-1">
          <span className="num text-[24px] leading-none">{bw ? "BW" : formatWeight(shownWeight!)}</span>
          {unitLabel && !bw && <span className="text-[13px] text-(--muted)">{unitLabel}</span>}
          <span className="text-[14px] text-(--muted)">×</span>
          <span className="num text-[24px] leading-none">{set.reps}</span>
        </span>
      )}
    </>
  );
  if (readOnly) {
    return (
      <div className="flex min-h-12 items-center gap-3 rounded-xl bg-(--ok-soft) px-3">
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Set ${label} logged, ${shownWeight != null ? `${formatWeight(shownWeight)} ${unitLabel ?? ""}` : "bodyweight"} by ${set.reps}. Tap to edit.`}
      className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-(--ok-soft) px-3 text-left"
    >
      {body}
    </button>
  );
}

function QuickLogRow({
  metres = false,
  suffix = null,
  bodyweight = false,
  label,
  sideName,
  weight,
  unitLabel,
  weightKnown,
  reps,
  targetText,
  showTarget,
  compare,
  current,
  onExpand,
  onQuickLog,
}: {
  setNumber: number;
  metres?: boolean;
  suffix?: string | null;
  bodyweight?: boolean;
  label: string;
  sideName: string | null;
  weight: number | null;
  unitLabel: string | null;
  weightKnown: boolean;
  reps: number | null;
  targetText: string;
  showTarget: boolean;
  compare: { was: string; change: string | null; moved: "weight" | "reps" | null } | null;
  current: boolean;
  onExpand: () => void;
  onQuickLog: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const unitWord = suffix ?? (metres ? "m" : null);
  const bw = weight == null || (bodyweight && weight === 0);
  const handleQuick = async () => {
    if (reps === null || !weightKnown) return onExpand();
    setPending(true);
    setFailed(false);
    try {
      await onQuickLog();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };
  return (
    <div
      className={`flex min-h-14 items-center gap-3 rounded-xl pl-3 pr-1.5 ${
        current ? "bg-(--surface-2) ring-1 ring-(--accent-line)" : "bg-(--surface-2)/60"
      }`}
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
          current ? "border-(--accent)" : "border-(--border)"
        }`}
      >
        <span className={`num ${label.length > 2 ? "text-[12px]" : "text-[14px]"} ${current ? "text-(--accent)" : "text-(--muted)"}`}>{label}</span>
      </span>
      <button
        type="button"
        onClick={onExpand}
        aria-label={`Edit set ${label}`}
        className="min-w-0 flex-1 py-1.5 text-left"
      >
        {reps === null ? (
          <span className="text-[15px] font-semibold text-(--muted)">Tap to enter</span>
        ) : !weightKnown ? (
          <span className="flex items-baseline gap-1.5">
            <span className="whitespace-nowrap text-[15px] font-semibold text-(--accent)">Set weight</span>
            <span className="text-[14px] text-(--muted)">×</span>
            <span className={`num text-[24px] leading-none ${current ? "" : "text-(--muted)"}`}>{reps}</span>
          </span>
        ) : unitWord ? (
          <span className={`flex items-baseline gap-1 ${current ? "" : "text-(--muted)"}`}>
            <span className="num text-[24px] leading-none">{reps}</span>
            <span className="text-[14px] text-(--muted)">{unitWord}</span>
          </span>
        ) : (
          <span className={`flex items-baseline gap-1 ${current ? "" : "text-(--muted)"}`}>
            <span className={`num text-[24px] leading-none ${compare?.moved === "weight" ? "text-(--ok)" : ""}`}>{bw ? "BW" : formatWeight(weight!)}</span>
            {unitLabel && !bw && <span className="text-[13px] text-(--muted)">{unitLabel}</span>}
            <span className="text-[14px] text-(--muted)">×</span>
            <span className={`num text-[24px] leading-none ${compare?.moved === "reps" ? "text-(--ok)" : ""}`}>{reps}</span>
          </span>
        )}
        {failed ? (
          <span className="block text-[12px] font-semibold text-(--danger)">
            Didn&rsquo;t save. Check your connection and tap again.
          </span>
        ) : sideName || compare || (showTarget && targetText) ? (
          <span className="block text-[12px] text-(--muted)">
            {[sideName, compare?.was, showTarget && targetText ? `Target ${targetText}` : null].filter(Boolean).join(". ")}
          </span>
        ) : null}
      </button>
      {compare?.change && (
        <span className="shrink-0 rounded-full bg-(--ok-soft) px-2.5 py-1 text-[14px] font-semibold text-(--ok)">{compare.change}</span>
      )}
      <button
        type="button"
        onClick={handleQuick}
        disabled={pending}
        aria-label={reps === null || !weightKnown ? `Enter set ${label}` : `Log set ${label} as shown`}
        className={`flex h-11 w-14 shrink-0 items-center justify-center rounded-[12px] transition active:scale-95 disabled:opacity-50 ${
          current ? "bg-(--accent) text-(--accent-contrast)" : "bg-(--surface) text-(--muted)"
        }`}
      >
        {pending ? <span className="text-[13px] font-semibold">…</span> : <CheckGlyph size={20} />}
      </button>
    </div>
  );
}

function SetEditor({
  setNumber,
  label,
  initialWeight,
  initialReps,
  initialIsWarmup,
  finished,
  showDelete = false,
  weightConv = null,
  weightKind: kind = "other",
  unit = "lb",
  onUnitChange,
  onSave,
  onCancel,
  onDelete,
}: {
  setNumber: number;
  label?: string;
  initialWeight: number | null;
  initialReps: number | null;
  initialIsWarmup: boolean;
  finished: boolean;
  showDelete?: boolean;
  weightConv?: ReturnType<typeof weightConvention> | null;
  weightKind?: WeightKind;
  unit?: Unit;
  onUnitChange?: (u: Unit) => void;
  onSave: (state: {
    weight: number | null;
    unit: Unit;
    reps: number;
    is_warmup: boolean;
  }) => Promise<void>;
  onCancel?: () => void;
  onDelete?: () => Promise<void>;
}) {
  const [weight, setWeight] = useState<string>(
    initialWeight === null ? "" : formatWeight(initialWeight),
  );
  const switchUnit = (next: Unit) => {
    if (next === unit) return;
    const n = weight.trim() === "" ? null : Number(weight);
    if (n != null && Number.isFinite(n)) setWeight(formatWeight(convert(n, unit, next)));
    onUnitChange?.(next);
  };
  const [reps, setReps] = useState<string>(
    initialReps === null ? "" : String(initialReps),
  );
  const [isWarmup, setIsWarmup] = useState(initialIsWarmup);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    const weightNum = weight.trim() === "" ? null : Number(weight.replace(/,/g, "."));
    const repsNum = Number(reps);
    if (reps.trim() === "" || !Number.isInteger(repsNum) || repsNum < 0) {
      setError("Enter the reps you did.");
      return;
    }
    if (weightNum !== null && !Number.isFinite(weightNum)) {
      setError("Weight needs to be a number, or leave it empty for bodyweight.");
      return;
    }
    setSaving(true);
    try {
      await onSave({ weight: weightNum, unit, reps: repsNum, is_warmup: isWarmup });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl bg-(--accent-soft) p-3 ring-1 ring-(--accent-line)">
      <div className="flex items-center justify-between">
        <span className="text-[14px] font-semibold">
          {label ?? (
            <>
              Set <span className="num text-[16px]">{setNumber}</span>
            </>
          )}
        </span>
        <button
          type="button"
          onClick={() => setIsWarmup((v) => !v)}
          aria-pressed={isWarmup}
          className={`chip h-8 px-3 text-[13px] ${isWarmup ? "chip-accent" : ""}`}
        >
          Warm-up set
        </button>
      </div>

      <div className="space-y-2">
        <Stepper
          label="Weight"
          value={weight}
          onChange={setWeight}
          step={5}
          nextValue={(cur, dir) => stepWeight(kind, cur, dir, unit)}
          allowEmpty
          disabled={finished}
        />
        <div className="flex items-center gap-2 pl-16">
          <div className="grid grid-cols-2 gap-0.5 rounded-lg bg-(--surface) p-0.5" role="group" aria-label="Weight unit">
            {(["lb", "kg"] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => switchUnit(u)}
                aria-pressed={unit === u}
                className={`h-8 w-12 rounded-md text-[14px] font-semibold transition-colors ${
                  unit === u ? "bg-(--accent) text-(--accent-contrast)" : "text-(--muted)"
                }`}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        <WeightSplitHint value={weight} conv={weightConv} />
        <Stepper
          label="Reps"
          value={reps}
          onChange={setReps}
          step={1}
          integer
          disabled={finished}
        />
      </div>

      {error && <p className="text-[13px] text-(--danger)">{error}</p>}

      <div className="flex gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn btn-secondary flex-1">
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={saving || finished}
          className="btn btn-primary flex-[2]"
        >
          {saving ? "Saving…" : "Log set"}
        </button>
      </div>
      {showDelete && onDelete && (
        <button
          type="button"
          onClick={() => {
            if (!confirmDelete) {
              setConfirmDelete(true);
              setTimeout(() => setConfirmDelete(false), 3000);
              return;
            }
            onDelete().catch(() =>
              setError("Couldn't delete the set. Check your connection and try again."),
            );
          }}
          className={`h-9 w-full rounded-lg text-[13px] font-semibold ${confirmDelete ? "text-(--danger)" : "text-(--muted)"}`}
        >
          {confirmDelete ? "Tap again to delete this set" : "Delete set"}
        </button>
      )}
    </div>
  );
}

function Stepper({
  label,
  value,
  onChange,
  step,
  nextValue,
  integer = false,
  allowEmpty = false,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  step: number;
  nextValue?: (current: number | null, dir: 1 | -1) => number | null;
  integer?: boolean;
  allowEmpty?: boolean;
  disabled?: boolean;
}) {
  const current = Number(value);
  const hasValue = value.trim() !== "" && Number.isFinite(current);

  const bump = (dir: 1 | -1) => {
    if (nextValue) {
      const next = nextValue(hasValue ? current : null, dir);
      if (next === null) {
        if (allowEmpty) onChange("");
        return;
      }
      onChange(String(next));
      return;
    }
    const base = hasValue ? current : 0;
    const next = base + dir * step;
    if (next < 0 && !allowEmpty) return;
    const formatted = integer
      ? String(Math.max(0, Math.trunc(next)))
      : String(next);
    onChange(formatted);
  };

  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-[14px] font-semibold text-(--muted)">
        {label}
      </span>
      <div className="grid min-w-0 flex-1 grid-cols-[3.25rem_1fr_3.25rem] items-stretch overflow-hidden rounded-xl bg-(--surface)">
        <button
          type="button"
          onClick={() => bump(-1)}
          disabled={disabled}
          className="flex h-13 items-center justify-center text-[24px] font-medium text-(--muted) active:bg-(--surface-2) disabled:opacity-40"
          aria-label={`Less ${label.toLowerCase()}`}
        >
          −
        </button>
        <input
          type="text"
          inputMode={integer ? "numeric" : "decimal"}
          value={value}
          // a Swedish keyboard types 32,5 for 32.5
          onChange={(e) => onChange(e.target.value.replace(/,/g, "."))}
          disabled={disabled}
          placeholder={allowEmpty ? "BW" : "0"}
          aria-label={label}
          className="num h-13 w-full bg-transparent text-center outline-none placeholder:text-(--faint) disabled:opacity-60"
          style={{ fontSize: "28px" }}
        />
        <button
          type="button"
          onClick={() => bump(+1)}
          disabled={disabled}
          className="flex h-13 items-center justify-center text-[24px] font-medium text-(--muted) active:bg-(--surface-2) disabled:opacity-40"
          aria-label={`More ${label.toLowerCase()}`}
        >
          +
        </button>
      </div>
    </div>
  );
}

function WeightSplitHint({
  value,
  conv,
}: {
  value: string;
  conv: ReturnType<typeof weightConvention> | null;
}) {
  if (!conv) return null;
  const trimmed = value.trim();
  const num = trimmed === "" ? null : Number(trimmed);
  const hasNum = num !== null && Number.isFinite(num) && num > 0;
  if (!hasNum) return null;

  if (conv.mode === "total" && conv.equipment === "dumbbell") {
    const per = conv.perSide(num!);
    const perLabel = Number.isInteger(per) ? per : per.toFixed(1);
    return (
      <p className="pl-16 text-[13px] text-(--muted)">
        Two dumbbells of <span className="num text-[15px] text-(--foreground)">{perLabel}</span>
      </p>
    );
  }
  return null;
}

// ----- Add exercise picker + finish prompt -----

function SwapSheet({
  exercise,
  library,
  onClose,
  onSwap,
}: {
  exercise: Exercise;
  library: LibraryItem[];
  onClose: () => void;
  onSwap: (exerciseId: string, updatePlan: boolean) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [updatePlan, setUpdatePlan] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const original = library.find((l) => l.id === exercise.exercise_id);
  const q = query.trim().toLowerCase();
  const results = useMemo(() => {
    const pool = library.filter((l) => l.id !== exercise.exercise_id);
    if (!q) {
      // nothing typed: same muscle first, the gym-friendly way to fill a gap
      return pool
        .filter((l) => original && l.primary_muscle === original.primary_muscle)
        .slice(0, 8);
    }
    const words = q.split(/\s+/).filter(Boolean);
    return pool
      .filter((l) => words.every((w) => l.name.toLowerCase().includes(w) || l.equipment.includes(w) || l.primary_muscle.includes(w)))
      .slice(0, 20);
  }, [library, exercise.exercise_id, original, q]);

  const submit = async () => {
    if (!pickedId) {
      setError("Pick an exercise first.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSwap(pickedId, updatePlan);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't swap. Try again.");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="safe-bottom max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-(--surface) p-5 shadow-2xl sm:rounded-[24px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="display text-[26px]">Swap {exercise.name}</h2>
            <p className="text-[14px] text-(--muted)">Same sets, reps and rest. Machine taken, something hurts, whatever the reason.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-(--surface-2) text-xl leading-none text-(--muted)"
          >
            ×
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search, like leg press or cable"
            aria-label="Search exercises"
            enterKeyHint="search"
            autoComplete="off"
            className="h-12 w-full rounded-xl bg-(--surface-2) px-4 text-[16px] outline-none placeholder:text-(--faint) focus:ring-2 focus:ring-(--accent-line)"
          />
          {!q && results.length > 0 && <p className="label">Works the same muscles</p>}
          <div className="space-y-1">
            {results.length === 0 ? (
              <p className="py-3 text-center text-[14px] text-(--muted)">
                {q ? "Nothing matches. Try a shorter word." : "Search for something to swap in."}
              </p>
            ) : (
              results.map((l) => {
                const on = pickedId === l.id;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setPickedId(l.id)}
                    aria-pressed={on}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 text-left transition-colors ${
                      on ? "bg-(--accent-soft) ring-1 ring-(--accent-line)" : "bg-(--surface-2)"
                    }`}
                  >
                    <span className="text-[15px] font-semibold">{l.name}</span>
                    <span className="shrink-0 text-[12px] capitalize text-(--muted)">{l.equipment}</span>
                  </button>
                );
              })
            )}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={updatePlan}
            onClick={() => setUpdatePlan((v) => !v)}
            className="flex w-full items-center gap-3 rounded-xl bg-(--surface-2) p-3 text-left"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">Change it in my plan too</span>
              <span className="block text-[13px] text-(--muted)">
                {updatePlan ? "Future workouts on this day will use it." : "Off: just this workout. Next time is back to normal."}
              </span>
            </span>
            <span className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${updatePlan ? "bg-(--accent)" : "bg-(--border)"}`}>
              <span className={`h-6 w-6 rounded-full bg-(--surface) shadow transition-transform ${updatePlan ? "translate-x-5" : ""}`} />
            </span>
          </button>

          {error && <p className="text-[13px] text-(--danger)">{error}</p>}

          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary flex-1">
              Cancel
            </button>
            <button type="button" onClick={submit} disabled={saving || !pickedId} className="btn btn-primary flex-[2]">
              {saving ? "Swapping…" : "Swap"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddExercisePicker({
  library,
  existingExerciseIds,
  activeSupersetCodes,
  onAdd,
  onClose,
}: {
  library: LibraryItem[];
  existingExerciseIds: string[];
  activeSupersetCodes: string[];
  onAdd: (input: {
    exercise_id: string;
    superset_code: string | null;
    after_code: string | null;
    prescribed_sets: number;
    prescribed_reps: string;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [placement, setPlacement] = useState<string>("solo");
  // where a solo exercise or new superset lands: after a superset, or last
  const [after, setAfter] = useState<string>("end");
  const [prescribedSets, setPrescribedSets] = useState("3");
  const [prescribedReps, setPrescribedReps] = useState("8-12");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const results = useMemo(() => {
    const existing = new Set(existingExerciseIds);
    const q = query.trim().toLowerCase();
    return library
      .filter((l) => !existing.has(l.id))
      .filter((l) =>
        q === "" ? true : l.name.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }, [library, query, existingExerciseIds]);

  const nextLetter = (() => {
    const used = new Set(activeSupersetCodes.map((c) => c.toUpperCase()));
    for (let i = 0; i < 26; i++) {
      const l = String.fromCharCode(65 + i);
      if (!used.has(l)) return l;
    }
    return "Z";
  })();

  const submit = async () => {
    if (!pickedId) {
      setError("Pick an exercise first.");
      return;
    }
    const setsNum = Number(prescribedSets);
    if (!Number.isInteger(setsNum) || setsNum < 1) {
      setError("Sets needs to be a whole number, 1 or more.");
      return;
    }
    const reps = prescribedReps.trim();
    if (!reps) {
      setError("Enter the reps, like 8-12.");
      return;
    }

    let supersetCode: string | null = null;
    if (placement === "new") supersetCode = nextLetter;
    else if (placement !== "solo") supersetCode = placement;

    setSaving(true);
    setError(null);
    try {
      await onAdd({
        exercise_id: pickedId,
        superset_code: supersetCode,
        after_code: supersetCode && placement !== "new" ? null : after === "end" ? null : after,
        prescribed_sets: setsNum,
        prescribed_reps: reps,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add the exercise. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4">
      <div className="safe-bottom max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-(--surface) p-5 shadow-2xl sm:rounded-[24px]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="display text-[26px]">Add an exercise</h2>
            <p className="text-[14px] text-(--muted)">
              It&rsquo;s added to this workout only. When you finish, you can
              choose to keep it in your plan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-(--surface-2) text-xl leading-none text-(--muted) hover:text-(--foreground)"
          >
            ×
          </button>
        </div>

        <div className="mt-3 space-y-3">
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search exercises"
            className="h-12 w-full rounded-xl bg-(--surface-2) px-4 text-[16px] outline-none placeholder:text-(--faint) focus:ring-2 focus:ring-(--accent-line)"
          />

          <div className="max-h-56 divide-y divide-(--border) overflow-y-auto rounded-xl bg-(--surface-2)">
            {results.length === 0 ? (
              <p className="px-3 py-4 text-center text-[14px] text-(--muted)">
                No matches. Try a shorter search.
              </p>
            ) : (
              results.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setPickedId(l.id)}
                  className={`flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-[15px] ${
                    pickedId === l.id
                      ? "bg-(--accent-soft) text-(--accent)"
                      : ""
                  }`}
                >
                  <span className="truncate">{l.name}</span>
                  {l.primary_muscle !== "other" && (
                    <span className="shrink-0 text-[12px] text-(--muted)">
                      {l.primary_muscle.replace("_", " ")}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>

          <div className="space-y-1.5">
            <div className="label">Where it goes</div>
            <div className="flex flex-wrap gap-1.5">
              <PlacementOption
                active={placement === "solo"}
                onClick={() => setPlacement("solo")}
              >
                On its own
              </PlacementOption>
              <PlacementOption
                active={placement === "new"}
                onClick={() => setPlacement("new")}
              >
                New superset {nextLetter}
              </PlacementOption>
              {activeSupersetCodes.map((code) => (
                <PlacementOption
                  key={code}
                  active={placement === code}
                  onClick={() => setPlacement(code)}
                >
                  Add to superset {code}
                </PlacementOption>
              ))}
            </div>
          </div>

          {(placement === "solo" || placement === "new") && activeSupersetCodes.length > 0 && (
            <div className="space-y-1.5">
              <div className="label">In the workout</div>
              <div className="flex flex-wrap gap-1.5">
                <PlacementOption active={after === "end"} onClick={() => setAfter("end")}>
                  At the end
                </PlacementOption>
                {activeSupersetCodes.map((code) => (
                  <PlacementOption key={code} active={after === code} onClick={() => setAfter(code)}>
                    After {code}
                  </PlacementOption>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="label block space-y-1">
              Sets
              <input
                type="text"
                inputMode="numeric"
                value={prescribedSets}
                onChange={(e) => setPrescribedSets(e.target.value)}
                className="num mt-1 h-12 w-full rounded-xl bg-(--surface-2) px-3 text-[22px] text-(--foreground) outline-none focus:ring-2 focus:ring-(--accent-line)"
              />
            </label>
            <label className="label block space-y-1">
              Reps
              <input
                type="text"
                value={prescribedReps}
                onChange={(e) => setPrescribedReps(e.target.value)}
                placeholder="8-12 or 20, 15, 10"
                className="num mt-1 h-12 w-full rounded-xl bg-(--surface-2) px-3 text-[22px] text-(--foreground) outline-none placeholder:text-[15px] placeholder:text-(--faint) focus:ring-2 focus:ring-(--accent-line)"
              />
            </label>
          </div>

          {error && <p className="text-[13px] text-(--danger)">{error}</p>}

          <button
            type="button"
            onClick={submit}
            disabled={saving || !pickedId}
            className="btn btn-primary btn-block"
          >
            {saving ? "Adding…" : "Add to workout"}
          </button>
        </div>
      </div>
    </div>
  );
}

function PlacementOption({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-10 rounded-full px-4 text-[14px] font-semibold ${
        active
          ? "bg-(--accent) text-(--accent-contrast)"
          : "bg-(--surface-2) text-(--muted)"
      }`}
    >
      {children}
    </button>
  );
}

function FinishWorkoutPrompt({
  sessionId,
  planName,
  notes,
  onClose,
}: {
  sessionId: string;
  planName: string | null;
  notes: string;
  onClose: () => void;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const run = async (mode: "keep" | "save" | "fork") => {
    setError(null);
    setPending(mode);
    try {
      if (mode === "save") await saveExtrasToCurrentPhase(sessionId);
      if (mode === "fork") await saveExtrasAsNewPhase(sessionId, newName);
      await finishSession(sessionId, notes);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't finish the workout. Try again.");
      setPending(null);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4">
      <div className="safe-bottom max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-(--surface) p-5 shadow-2xl sm:rounded-[24px]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="display text-[26px]">Finish workout</h2>
            <p className="text-[14px] text-(--muted)">
              You added exercises today. Keep them for next time?
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-(--surface-2) text-xl leading-none text-(--muted) hover:text-(--foreground)"
          >
            ×
          </button>
        </div>

        <div className="mt-3 space-y-2">
          <button
            type="button"
            onClick={() => run("keep")}
            disabled={!!pending}
            className="flex w-full flex-col items-start gap-0.5 rounded-xl bg-(--surface-2) p-4 text-left ring-(--accent-line) hover:ring-1 disabled:opacity-60"
          >
            <span className="text-[16px] font-semibold">
              Just this workout
            </span>
            <span className="text-[13px] text-(--muted)">
              Your sets stay logged. The plan doesn&rsquo;t change.
            </span>
          </button>

          <button
            type="button"
            onClick={() => run("save")}
            disabled={!!pending}
            className="flex w-full flex-col items-start gap-0.5 rounded-xl bg-(--surface-2) p-4 text-left ring-(--accent-line) hover:ring-1 disabled:opacity-60"
          >
            <span className="text-[16px] font-semibold">
              Add to {planName ?? "this plan"}
            </span>
            <span className="text-[13px] text-(--muted)">
              They&rsquo;ll be part of this day from now on.
            </span>
          </button>

          <div className="space-y-2 rounded-xl bg-(--surface-2) p-4">
            <div className="text-[16px] font-semibold">Save as a new plan</div>
            <p className="text-[13px] text-(--muted)">
              Makes a copy of {planName ?? "this plan"} with today&rsquo;s
              changes and switches you to it. The original stays as it was.
            </p>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={
                planName
                  ? `${planName} (modified)`
                  : "Name for the new plan"
              }
              className="h-12 w-full rounded-xl bg-(--surface) px-3 text-[16px] outline-none placeholder:text-(--faint) focus:ring-2 focus:ring-(--accent-line)"
            />
            <button
              type="button"
              onClick={() => run("fork")}
              disabled={!!pending}
              className="btn btn-primary btn-block"
            >
              {pending === "fork" ? "Saving…" : "Save as a new plan"}
            </button>
          </div>

          {error && <p className="text-[13px] text-(--danger)">{error}</p>}
        </div>
      </div>
    </div>
  );
}

// per-side sets read as one pair per set: "25×10/10", or both weights when
// the sides differed
function lastTimeParts(sets: LastSessionSet[], show: (w: number) => string, bodyweight = false): string[] {
  const w = (st: LastSessionSet) => (st.weight == null || (bodyweight && st.weight === 0) ? "BW" : show(st.weight));
  const fmt = (st: LastSessionSet) => `${w(st)}×${st.reps}`;
  if (!sets.some((st) => st.side)) {
    // one weight across the sets reads as "20 kg × 10, 10, 9"
    if (sets.length > 0 && sets.every((st) => w(st) === w(sets[0]))) return [`${w(sets[0])} × ${sets.map((st) => st.reps).join(", ")}`];
    return sets.map(fmt);
  }
  const out: string[] = [];
  for (const st of sets) {
    if (st.side === "R") continue;
    const right = st.side === "L" ? sets.find((x) => x.set_number === st.set_number + 1 && x.side === "R") : null;
    if (!right) out.push(fmt(st));
    else if (right.weight === st.weight) out.push(`${fmt(st)}/${right.reps}`);
    else out.push(`${fmt(st)}/${fmt(right)}`);
  }
  return out;
}

function relativeDays(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const days = Math.floor(ms / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.round(days / 7)}w ago`;
  return `${Math.round(days / 30)}mo ago`;
}

function formatRest(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// ----- Warm-up picker -----

const BODYWEIGHT_NAME =
  /push-?ups?|pull-?ups?|chin-?ups?|\bdips?\b|plank|hold|bridge|frog|pulse|leg raise|crunch|dead ?bug|bear|wall slide|hip lift|copenhagen|v-?ups?|sit-?ups?|burpee|jump|walk|run\b|bike|row(ing)? machine|rower|double unders|mountain climber|air squat|side-lying/i;

function isBodyweight(name: string, equipment: string | null): boolean {
  if (equipment === "bodyweight") return true;
  // free weights and cables always need a number
  if (equipment === "barbell" || equipment === "dumbbell" || equipment === "kettlebell" || equipment === "cable") {
    return false;
  }
  // machines and unknown equipment: bikes, rowers and body-only moves don't
  return BODYWEIGHT_NAME.test(name);
}

// plan notes were written in lowercase ("tempo: controlled"); show them
// as sentences
function sentence(text: string): string {
  return text.replace(/(^|[.!?]\s+)([a-z])/g, (_, p, c: string) => p + c.toUpperCase());
}

// the cluster lifts show the goal and where this session sits on the
// climb: five sets, reps rising from 2 to 6, then weight. the next
// prescription is written to the plan when the workout is finished.
function ClusterLine({ exercise, sets }: { exercise: Exercise; sets: SessionSet[] }) {
  const base = useContext(BaseUnitContext);
  const targets = targetsOf(exercise.prescribed_sets, exercise.prescribed_reps);
  const logged = sets.filter((x) => !x.is_warmup).sort((a, b) => a.set_number - b.set_number).map((x) => x.reps);
  const preview = nextClusterTargets(targets, logged);
  const { reps, of } = clusterProgress(targets);
  const weight = exercise.prescribed_weight ? ` with ${formatWeight(convert(exercise.prescribed_weight, base, "kg"))} kg` : "";
  return (
    <div className="space-y-2 rounded-xl bg-(--surface-2) px-3 py-2.5 text-[13px]">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold">Today: {targets.join(", ")}{weight}</span>
        <span className="num shrink-0 text-(--muted)">
          {reps} of {of} reps
        </span>
      </div>
      <div className="flex h-1.5 gap-0.5" aria-hidden>
        {targets.map((t, i) => (
          <div key={i} className="flex flex-1 gap-px">
            {Array.from({ length: TOP_REPS }, (_, r) => (
              <span key={r} className={`flex-1 rounded-sm ${r < t ? "bg-(--accent)" : "bg-(--border)"}`} />
            ))}
          </div>
        ))}
      </div>
      <p className="text-(--muted)">
        Goal: five sets of {TOP_REPS} clean, then {STEP_KG} kg goes on and the reps start again at 2. Hit every set today and the next two sets go up a rep. Do the number on each set, no more. Log only clean reps.
      </p>
      {logged.length >= Math.min(targets.length, 5) && (
        <p className={`font-semibold ${preview.kind === "hold" ? "text-(--muted)" : "text-(--ok)"}`}>{preview.reason}</p>
      )}
    </div>
  );
}

function setPlanFor(exercise: Exercise, base: Unit, now: number): SetPlan | null {
  const range = parseRange(exercise.prescribed_reps);
  const last = exercise.last_session;
  if (!range || !last || isCluster(exercise.notes)) return null;
  return planSets(
    exercise.name,
    exercise.equipment,
    range,
    exercise.prescribed_sets,
    [...last.sets]
      .sort((a, b) => a.set_number - b.set_number)
      .map((s) => ({ ...s, weight: s.weight == null ? null : convert(s.weight, base, "kg") })),
    planContext(exercise),
    (now - Date.parse(last.logged_at)) / 86_400_000,
  );
}

// last time on top, today under it in big type. green is what's different,
// so a glance says whether it's weight or reps that moves
function TodayPlan({ exercise, showWithUnit }: { exercise: Exercise; showWithUnit: (w: number) => string }) {
  const base = useContext(BaseUnitContext);
  const [openedAt] = useState(nowMs);
  const range = parseRange(exercise.prescribed_reps);
  const plan = setPlanFor(exercise, base, openedAt);
  const heavy = heavyFor(exercise, base, openedAt);
  const kg = (w: number) => showWithUnit(convert(w, "kg", base));
  if (heavy) return <HeavyPlanCard exercise={exercise} plan={heavy} showWithUnit={showWithUnit} />;
  if (!range || (!plan && isBodyweight(exercise.name, exercise.equipment))) return null;
  if (!plan) {
    if (exercise.last_session) return null;
    return (
      <p className="rounded-xl bg-(--surface-2) px-3 py-2.5 text-[15px] font-semibold">
        First time. Find a weight you can do {range.lo} clean reps with.
      </p>
    );
  }
  const last = exercise.last_session!;
  const topped = plan.goals.every((g) => g >= range.hi);
  const up = plan.kind === "up" || plan.kind === "pin";
  const why = {
    up: "Weight goes up. Reps start low again.",
    pin: "One pin heavier. Reps start low again.",
    reps: topped ? `Same weight, every set at ${range.hi}. Then the weight goes up.` : "Same weight, more reps.",
    again: "Same as last time.",
    back: `${plan.weeks} weeks off, so start lighter.`,
  }[plan.kind];
  return (
    <PlanCard
      last={lastTimeParts(last.sets, showWithUnit, false).join(", ")}
      when={relativeDays(last.logged_at)}
      why={why}
      good={up || plan.kind === "reps"}
    >
      <span className={up ? "text-(--ok)" : ""}>{plan.weight == null ? `Over ${kg(plan.from)}` : kg(plan.weight)}</span>
      <span className="text-(--muted)"> × </span>
      <Reps goals={plan.goals} moved={plan.kind === "reps"} last={lastRounds(last.sets)} />
    </PlanCard>
  );
}

// reps per round last time, the weaker side when there are two
function lastRounds(sets: LastSessionSet[]): number[] {
  const inOrder = [...sets].sort((a, b) => a.set_number - b.set_number);
  const left = inOrder.filter((s) => s.side === "L");
  const right = inOrder.filter((s) => s.side === "R");
  if (left.length === 0 || right.length === 0) return inOrder.map((s) => s.reps);
  return left.slice(0, right.length).map((s, i) => Math.min(s.reps, right[i].reps));
}

function Reps({ goals, moved, last }: { goals: number[]; moved: boolean; last: number[] }) {
  return (
    <>
      {goals.map((g, i) => (
        <span key={i}>
          {i > 0 && ", "}
          <span className={moved && g > (last[i] ?? 0) ? "text-(--ok)" : ""}>{g}</span>
        </span>
      ))}
    </>
  );
}

function PlanCard({ last, when, why, good, children }: { last: string; when: string; why: string; good: boolean; children: ReactNode }) {
  return (
    <div className={`space-y-1 rounded-xl px-3 py-2.5 ${good ? "bg-(--ok-soft)" : "bg-(--surface-2)"}`}>
      <div className="grid grid-cols-[52px_1fr] items-baseline gap-x-2">
        <span className="text-[13px] text-(--muted)">Last</span>
        <span className="text-[13px] text-(--muted)">
          <span className="num text-[16px]">{last}</span>, {when}
        </span>
        <span className="text-[15px] font-semibold">Today</span>
        <span className="num text-[26px] font-semibold leading-tight">{children}</span>
      </div>
      <p className={`text-[14px] font-semibold ${good ? "text-(--ok)" : "text-(--muted)"}`}>{why}</p>
    </div>
  );
}

// how many set numbers sit in front of the heavy set. before it's logged
// that's the planned warm-ups, after it's whatever you really did
type WarmupLead = { count: number; later: number; closed: boolean };
function warmupLead(heavy: HeavyPlan | null, sets: SessionSet[]): WarmupLead | null {
  if (!heavy) return null;
  const firstWorking = Math.min(...sets.filter((s) => !s.is_warmup).map((s) => s.set_number));
  const closed = Number.isFinite(firstWorking);
  const warm = sets.filter((s) => s.is_warmup).map((s) => s.set_number);
  const count = closed ? firstWorking - 1 : Math.max(heavy.buildUp.length, 0, ...warm);
  return { count, later: warm.filter((n) => n > count).length, closed };
}

function heavyFor(exercise: Exercise, base: Unit, now: number): HeavyPlan | null {
  const shape = heavyShape(exercise.prescribed_reps);
  if (!shape || exercise.swapped_from) return null;
  const last = exercise.last_session;
  return heavyPlan(
    exercise.name,
    exercise.equipment,
    shape,
    [...(last?.sets ?? [])]
      .sort((a, b) => a.set_number - b.set_number)
      .map((s) => ({ reps: s.reps, weight: s.weight == null ? null : convert(s.weight, base, "kg") })),
    startWeightsKg(exercise.notes),
    last ? (now - Date.parse(last.logged_at)) / 86_400_000 : 0,
    planContext(exercise),
  );
}

// the heavy set and the lighter ones are two jobs, so each gets its line
function HeavyPlanCard({ exercise, plan, showWithUnit }: { exercise: Exercise; plan: HeavyPlan; showWithUnit: (w: number) => string }) {
  const base = useContext(BaseUnitContext);
  const shape = heavyShape(exercise.prescribed_reps)!;
  const kg = (w: number) => showWithUnit(convert(w, "kg", base));
  const last = exercise.last_session;
  const backLast = last ? lastRounds(last.sets).slice(1) : [];
  const moreReps = plan.back.why === "stay" && plan.goals.some((g, i) => g > (backLast[i] ?? 0));
  const topUp = plan.top.why === "up";
  const backUp = plan.back.why === "up";
  const why = [
    plan.top.why === "start" ? "Starting weights." : plan.top.why === "back" ? "Lighter after the break." : topUp ? "Heavier heavy set." : "Heavy set stays.",
    backUp ? "Lighter sets go up too." : moreReps ? "More reps on the lighter ones." : "",
  ].filter(Boolean).join(" ");
  return (
    <PlanCard
      last={last ? lastTimeParts(last.sets, showWithUnit, false).join(", ") : "first time"}
      when={last ? relativeDays(last.logged_at) : "leave a rep or two in you"}
      why={`${why} Skip a warm-up set if you don\u2019t need it.`}
      good={topUp || backUp || moreReps}
    >
      <span className="block">
        <span className={topUp ? "text-(--ok)" : ""}>{kg(plan.top.weight)}</span>
        <span className="text-(--muted)"> × </span>
        {shape.top}
      </span>
      <span className="block">
        <span className={backUp ? "text-(--ok)" : ""}>{kg(plan.back.weight)}</span>
        <span className="text-(--muted)"> × </span>
        <Reps goals={plan.goals} moved={moreReps} last={backLast} />
      </span>
    </PlanCard>
  );
}

// the block that only happens on a morning with time to spare. off by
// default, so a normal day never sees it in the set count. tap it on and
// its rows join the list above; finishing without it is not a skip.
function ExtraCard({ rows, minutes, on, onToggle }: { rows: Exercise[]; minutes: number; on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <section className={`space-y-3 rounded-[18px] border border-dashed border-(--border) p-4 ${on ? "" : "opacity-80"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="display text-[18px]">Extra, if you have time</h3>
        <span className="num text-[14px] text-(--muted)">+{minutes} min</span>
      </div>
      {!on && (
        <ul className="space-y-1">
          {rows.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="truncate">{e.name}</span>
              <span className="num shrink-0 text-[14px] text-(--muted)">
                {e.prescribed_sets} × {e.prescribed_reps}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[13px] text-(--muted)">
        {on ? "Added below. The short day is done without them." : "Not part of the short day. Add when the morning has room."}
      </p>
      <button type="button" onClick={() => onToggle(!on)} className={`btn btn-block ${on ? "btn-secondary" : "btn-primary"}`}>
        {on ? "Take them off" : `Add ${rows.length === 1 ? "it" : "them"} to today`}
      </button>
    </section>
  );
}

"use client";

import { useState, useTransition } from "react";
import { setRunProfile } from "@/lib/actions/run-profile";
import { GOAL_EASY_PACE_S, zonesFor, type RunProfile } from "@/lib/program/running";

const STEP_KMH = 0.1;
const kmhOf = (paceS: number) => Math.round((3600 / paceS) * 10) / 10;

// the app never sees your heart rate, so the step up on easy pace is yours
// to confirm. one step per visit: a run has to earn the next one.
export function EasyStepUp({ profile }: { profile: RunProfile }) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const now = kmhOf(profile.easyPaceS);
  const goal = kmhOf(GOAL_EASY_PACE_S);
  const next = Math.round((now + STEP_KMH) * 10) / 10;
  if (done == null && now >= goal) return null;
  return (
    <section className="card space-y-3 p-4">
      <p className="text-[14px]">
        {done != null
          ? `Easy is now ${done} km/h. Goal: ${goal}.`
          : `Did your last easy or long run stay under ${zonesFor(profile.maxHr).easy[1]} the whole way? Then you've earned ${next} km/h. Goal: ${goal}.`}
      </p>
      {done == null && (
        <button
          type="button"
          disabled={pending}
          className="btn btn-secondary btn-block"
          onClick={() =>
            startTransition(async () => {
              try {
                await setRunProfile({ maxHr: profile.maxHr, easyPaceS: Math.round(3600 / next) });
                setDone(next);
              } catch {
                setError(true);
              }
            })
          }
        >
          {pending ? "Saving…" : `Yes, move easy to ${next} km/h`}
        </button>
      )}
      {error && <p className="text-[13px] text-(--danger)">Couldn&rsquo;t save. Try again.</p>}
    </section>
  );
}

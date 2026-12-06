"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setDayOverride } from "@/lib/actions/overrides";

// the whole of another day, moved to today: its lift, its run, its core.
// the day you took it from stays as it was, so the week shows the repeat
// and offers what you skipped on the next free day.
export function DoThisToday({
  today,
  lift,
  run,
  core,
  label,
}: {
  today: string;
  lift: { planDayId: string } | { rest: true };
  run: string;
  core: { coreDayId: string } | { off: true };
  label: string;
}) {
  const [pending, start] = useTransition();
  const [sure, setSure] = useState(false);
  const router = useRouter();
  if (!sure) {
    return (
      <button type="button" onClick={() => setSure(true)} className="btn btn-secondary btn-block">
        {label}
      </button>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => setSure(false)} className="btn btn-ghost">
        Keep today as is
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await setDayOverride({ date: today, lift, run, core });
            router.push("/");
          })
        }
        className="btn btn-primary"
      >
        {pending ? "Moving…" : "Yes, today"}
      </button>
    </div>
  );
}

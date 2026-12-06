"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setDayOverride } from "@/lib/actions/overrides";
import { startSession } from "@/lib/actions/sessions";
import { SESSION_TITLES, type SessionId } from "@/lib/program/running";

export type SwapOptions = {
  date: string;
  lifts: Array<{ id: string; name: string; weekday: number }>;
  templates: Array<{ id: string; name: string }>;
  cores: Array<{ id: string; name: string }>;
  current: { liftId: string | null; run: SessionId | null; coreId: string | null };
  // a workout already started today can't be swapped away from here
  liftStarted: boolean;
};

type Kind = "workout" | "cardio" | "core";

const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const RUNS: SessionId[] = ["easy", "strides", "intervals", "long", "walk"];

// every piece of the day can be changed where it's shown. the sheet lists
// the real alternatives: another day's lift, one of your templates, a
// workout you build as you go, or nothing.
export function DaySwaps({ kind, options }: { kind: Kind; options: SwapOptions }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (kind === "workout" && options.liftStarted) return null;

  const apply = (patch: Omit<Parameters<typeof setDayOverride>[0], "date">) =>
    start(async () => {
      await setDayOverride({ date: options.date, ...patch });
      setOpen(false);
      router.refresh();
    });

  const title = kind === "workout" ? "Today's lift" : kind === "cardio" ? "Today's run" : "Today's core";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-9 shrink-0 rounded-full px-2.5 text-[13px] font-semibold text-(--muted) hover:text-(--foreground)"
        aria-label={`Change ${title.toLowerCase()}`}
      >
        Swap
      </button>
      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 sm:items-center sm:p-4" onClick={() => setOpen(false)}>
          <div
            className="card max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-b-none p-4 pb-[max(env(safe-area-inset-bottom),1rem)] sm:rounded-b-[18px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="display text-[24px]">{title}</h2>
              <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
                Close
              </button>
            </div>

            {kind === "workout" && (
              <div className="space-y-4">
                <Group label="Another day's lift">
                  {options.lifts
                    .filter((l) => l.id !== options.current.liftId)
                    .map((l) => (
                      <Row key={l.id} name={l.name} sub={DAY[l.weekday]} disabled={pending} onPick={() => apply({ lift: { planDayId: l.id } })} />
                    ))}
                </Group>
                {options.templates.length > 0 && (
                  <Group label="Your templates">
                    {options.templates.map((t) => (
                      <Row key={t.id} name={t.name} disabled={pending} onPick={() => apply({ lift: { planDayId: t.id } })} />
                    ))}
                  </Group>
                )}
                <Group label="Or">
                  <Row
                    name="Build my own"
                    sub="Start empty, add exercises as you go. Save it as a template at the end."
                    disabled={pending}
                    onPick={() => start(async () => void (await startSession(null)))}
                  />
                  <Row name="No lift today" sub="Rest, or just the run and core" disabled={pending} onPick={() => apply({ lift: { rest: true } })} />
                  {options.current.liftId !== null && options.lifts.some((l) => l.id === options.current.liftId) && (
                    <Row name="Back to the plan" disabled={pending} onPick={() => apply({ lift: "plan" })} />
                  )}
                </Group>
              </div>
            )}

            {kind === "cardio" && (
              <div className="space-y-4">
                <Group label="Run instead">
                  {RUNS.filter((r) => r !== options.current.run).map((r) => (
                    <Row key={r} name={SESSION_TITLES[r]} disabled={pending} onPick={() => apply({ run: r })} />
                  ))}
                </Group>
                <Group label="Or">
                  <Row name="No run today" disabled={pending} onPick={() => apply({ run: "none" })} />
                  <Row name="Back to the plan" disabled={pending} onPick={() => apply({ run: "plan" })} />
                </Group>
              </div>
            )}

            {kind === "core" && (
              <div className="space-y-4">
                <Group label="Another core">
                  {options.cores
                    .filter((c) => c.id !== options.current.coreId)
                    .map((c) => (
                      <Row key={c.id} name={c.name} disabled={pending} onPick={() => apply({ core: { coreDayId: c.id } })} />
                    ))}
                </Group>
                <Group label="Or">
                  <Row name="No core today" disabled={pending} onPick={() => apply({ core: { off: true } })} />
                  <Row name="Back to the plan" disabled={pending} onPick={() => apply({ core: "plan" })} />
                </Group>
              </div>
            )}
            <p className="mt-4 text-[12px] text-(--muted)">Only today changes. The rest of the week follows: whatever you skip is offered on the next free day.</p>
          </div>
        </div>
      )}
    </>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="label mb-1">{label}</div>
      <ul className="space-y-1">{children}</ul>
    </div>
  );
}

function Row({ name, sub, disabled, onPick }: { name: string; sub?: string; disabled: boolean; onPick: () => void }) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onPick}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-(--surface-2) px-3 py-2 text-left disabled:opacity-60"
      >
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold">{name}</span>
          {sub && <span className="block text-[13px] text-(--muted)">{sub}</span>}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-(--faint)" aria-hidden>
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </li>
  );
}

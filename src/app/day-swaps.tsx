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

// every piece of the day can be changed where it's shown, and all of it
// from one button by the title. the sheet lists the real alternatives:
// another day's lift, one of your templates, a workout you build as you
// go, another run, another core, or nothing.
export function DaySwaps({ kind, options, compact = false }: { kind: Kind; options: SwapOptions; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  if (kind === "workout" && options.liftStarted) return null;
  const title = kind === "workout" ? "lift" : kind === "cardio" ? "run" : "core";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          compact
            ? "h-8 shrink-0 rounded-full px-2 text-[12px] font-semibold text-(--muted) hover:text-(--foreground)"
            : "flex h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold text-(--accent)"
        }
        aria-label={`Change today's ${title}`}
      >
        {!compact && <SwapIcon />}
        Swap
      </button>
      {open && <SwapSheet kinds={[kind]} options={options} onClose={() => setOpen(false)} />}
    </>
  );
}

export function DayChange({ options, label = "Change" }: { options: SwapOptions; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-secondary btn-sm shrink-0" aria-label="Change today">
        <SwapIcon />
        {label}
      </button>
      {open && <SwapSheet kinds={["workout", "cardio", "core"]} options={options} onClose={() => setOpen(false)} />}
    </>
  );
}

function SwapIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4" />
    </svg>
  );
}

function SwapSheet({ kinds, options, onClose }: { kinds: Kind[]; options: SwapOptions; onClose: () => void }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const apply = (patch: Omit<Parameters<typeof setDayOverride>[0], "date">) =>
    start(async () => {
      await setDayOverride({ date: options.date, ...patch });
      onClose();
      router.refresh();
    });
  const several = kinds.length > 1;
  const currentLift = options.lifts.find((l) => l.id === options.current.liftId) ?? options.templates.find((t) => t.id === options.current.liftId);
  const currentCore = options.cores.find((c) => c.id === options.current.coreId);
  const heading = several ? "Change the day" : kinds[0] === "workout" ? "The lift" : kinds[0] === "cardio" ? "The run" : "The core";

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="card max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-b-none p-4 pb-[max(env(safe-area-inset-bottom),1rem)] sm:rounded-b-[18px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="display text-[26px]">{heading}</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
            Close
          </button>
        </div>

        <div className="space-y-6">
          {kinds.includes("workout") && (
            <section className="space-y-3">
              {several && <Current label="Lift" value={options.liftStarted ? "Already started, finish or delete it in the workout" : (currentLift?.name ?? "None today")} />}
              {!options.liftStarted && (
                <>
                  <Group label="Another day's lift">
                    {options.lifts
                      .filter((l) => l.id !== options.current.liftId)
                      .map((l) => (
                        <Row key={l.id} name={l.name} sub={DAY[l.weekday]} disabled={pending} onPick={() => apply({ lift: { planDayId: l.id } })} />
                      ))}
                  </Group>
                  {options.templates.length > 0 && (
                    <Group label="Your templates">
                      {options.templates
                        .filter((t) => t.id !== options.current.liftId)
                        .map((t) => (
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
                    {options.current.liftId && <Row name="No lift today" sub="Rest, or just the run and core" disabled={pending} onPick={() => apply({ lift: { rest: true } })} />}
                    <Row name="Back to the plan" disabled={pending} onPick={() => apply({ lift: "plan" })} />
                  </Group>
                </>
              )}
            </section>
          )}

          {kinds.includes("cardio") && (
            <section className="space-y-3">
              {several && <Current label="Run" value={options.current.run ? SESSION_TITLES[options.current.run] : "None today"} />}
              <Group label="Run instead">
                {RUNS.filter((r) => r !== options.current.run).map((r) => (
                  <Row key={r} name={SESSION_TITLES[r]} disabled={pending} onPick={() => apply({ run: r })} />
                ))}
              </Group>
              <Group label="Or">
                {options.current.run && <Row name="No run today" disabled={pending} onPick={() => apply({ run: "none" })} />}
                <Row name="Back to the plan" disabled={pending} onPick={() => apply({ run: "plan" })} />
              </Group>
            </section>
          )}

          {kinds.includes("core") && (
            <section className="space-y-3">
              {several && <Current label="Core" value={currentCore?.name ?? "None today"} />}
              <Group label="Another core">
                {options.cores
                  .filter((c) => c.id !== options.current.coreId)
                  .map((c) => (
                    <Row key={c.id} name={c.name} disabled={pending} onPick={() => apply({ core: { coreDayId: c.id } })} />
                  ))}
              </Group>
              <Group label="Or">
                {options.current.coreId && <Row name="No core today" disabled={pending} onPick={() => apply({ core: { off: true } })} />}
                <Row name="Back to the plan" disabled={pending} onPick={() => apply({ core: "plan" })} />
              </Group>
            </section>
          )}
        </div>
        <p className="mt-4 text-[12px] text-(--muted)">Only this day changes. The rest of the week follows: whatever you skip is offered on the next free day.</p>
      </div>
    </div>
  );
}

function Current({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-(--border) pb-2">
      <span className="display text-[20px]">{label}</span>
      <span className="truncate text-[14px] text-(--muted)">Now: {value}</span>
    </div>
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

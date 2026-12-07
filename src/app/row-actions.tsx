"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { markRoutine, unmarkRoutine } from "@/lib/actions/routines";
import { setDayOverride } from "@/lib/actions/overrides";
import { startSession } from "@/lib/actions/sessions";
import { DaySwaps, type SwapOptions } from "./day-swaps";

export type RowAction = {
  // what the main button does
  primary: { label: string; href?: string; startDayId?: string } | null;
  // tick it off without opening it
  done?: { kind: "warmup" | "cooldown" };
  // leave it out today
  skip?: { kind: "warmup" | "cooldown" | "cardio" } | { lift: true } | { core: true };
  // undo a tick or a skip
  undo?: { kind: "warmup" | "cooldown" | "cardio" };
  swap?: "workout" | "cardio" | "core";
};

// every row on the morning card says what you can do with it, right
// there: open it, tick it done, skip it, swap it. no guessing that the
// title is a link.
export function RowActions({ action, state, date, swaps }: { action: RowAction; state: "done" | "now" | "later"; date: string; swaps?: SwapOptions }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      router.refresh();
    });

  if (state === "done") {
    return action.undo ? (
      <button type="button" disabled={pending} onClick={() => run(() => unmarkRoutine(action.undo!.kind))} className="h-8 shrink-0 rounded-full px-2 text-[12px] font-semibold text-(--muted)">
        Undo
      </button>
    ) : null;
  }

  const primary = action.primary;
  const primaryCls = `btn ${state === "now" ? "btn-primary" : "btn-secondary"} h-9 shrink-0 px-3.5 text-[14px]`;

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      {primary &&
        (primary.href ? (
          <Link href={primary.href} className={primaryCls}>
            {primary.label}
          </Link>
        ) : primary.startDayId ? (
          <button type="button" disabled={pending} onClick={() => start(async () => void (await startSession(primary.startDayId!)))} className={primaryCls}>
            {pending ? "…" : primary.label}
          </button>
        ) : null)}
      <div className="flex items-center gap-0.5">
        {action.done && (
          <Small disabled={pending} onClick={() => run(() => markRoutine({ kind: action.done!.kind, status: "done" }))}>
            Done
          </Small>
        )}
        {action.skip && (
          <Small
            disabled={pending}
            onClick={() =>
              run(() =>
                "kind" in action.skip!
                  ? markRoutine({ kind: action.skip.kind, status: "skipped" })
                  : "lift" in action.skip!
                    ? setDayOverride({ date, lift: { rest: true } })
                    : setDayOverride({ date, core: { off: true } }),
              )
            }
          >
            Skip
          </Small>
        )}
        {action.swap && swaps && <DaySwaps kind={action.swap} options={swaps} compact />}
      </div>
    </div>
  );
}

function Small({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="h-8 rounded-full px-2 text-[12px] font-semibold text-(--muted) hover:text-(--foreground) disabled:opacity-50">
      {children}
    </button>
  );
}

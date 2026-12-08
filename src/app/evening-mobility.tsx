"use client";

import dynamic from "next/dynamic";
import { useState, useTransition } from "react";
import { markRoutine, unmarkRoutine } from "@/lib/actions/routines";
import { FLOWS, mobilityFlow, type MobilityFlow } from "@/lib/program/mobility";
import { timerSeconds, withTransitions } from "@/lib/program/warmups";

// the timer keeps its own state in browser storage, so browser only
const CardioTimer = dynamic(() => import("@/app/log/[sessionId]/cardio-timer").then((m) => m.CardioTimer), { ssr: false });

export type MobilityStatus = { status: "done" | "skipped"; flow: string | null } | null;

// the optional evening on the mat. either the night's flow with the timer
// (or at your own pace), or a tick for the one you did your own way.
// a skip just folds it up until tomorrow.
export function EveningMobility({ suggested, status, dateIso }: { suggested: MobilityFlow; status: MobilityStatus; dateIso: string }) {
  const [pickId, setPickId] = useState(suggested.id);
  const [swapping, setSwapping] = useState(false);
  const [pending, start] = useTransition();
  const flow = mobilityFlow(pickId) ?? suggested;

  const save = (next: "done" | "skipped" | null, flowId: string | null = null) =>
    start(async () => {
      if (next) await markRoutine({ kind: "mobility", status: next, details: { flow: flowId } });
      else await unmarkRoutine("mobility");
    });

  if (status) {
    const doneFlow = status.flow ? mobilityFlow(status.flow) : null;
    return (
      <section className={`card flex min-h-14 items-center gap-3 px-4 ${status.status === "done" ? "bg-(--ok-soft)" : ""}`}>
        <span className="min-w-0 flex-1 text-[14px]">
          <span className="font-semibold">Evening mobility</span>
          <span className="text-(--muted)">
            {status.status === "done" ? (doneFlow ? `, ${doneFlow.name} done` : ", done your own way") : ", not tonight"}
          </span>
        </span>
        <button type="button" disabled={pending} onClick={() => save(null)} className="h-9 shrink-0 rounded-lg px-2 text-[13px] font-semibold text-(--accent)">
          Undo
        </button>
      </section>
    );
  }

  return (
    <section className="card space-y-3 p-4" style={{ background: "var(--evening-soft)" }}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="display text-[22px] text-(--evening)">Evening mobility</h2>
        <span className="text-[13px] text-(--muted)">optional, at home</span>
      </div>

      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[17px] font-semibold">{flow.name}</span>
            <span className="num text-[14px] text-(--muted)">{flow.dose}</span>
          </div>
          {flow.detail && <p className="mt-0.5 text-[13px] text-(--muted)">{flow.detail}</p>}
          {flow.bring && (
            <p className="mt-2 text-[13px] text-(--muted)">
              <span className="font-semibold text-(--foreground)">Bring:</span> {flow.bring}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSwapping((v) => !v)}
          aria-expanded={swapping}
          className={`h-10 shrink-0 rounded-lg px-3 text-[13px] font-semibold ${swapping ? "text-(--accent)" : "text-(--muted)"}`}
        >
          {swapping ? "Close" : "Swap"}
        </button>
      </div>

      {swapping ? (
        <ul className="space-y-1">
          {FLOWS.filter((f) => f.id !== flow.id).map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => {
                  setPickId(f.id);
                  setSwapping(false);
                }}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-(--surface-2) px-3 py-2 text-left"
              >
                <span className="text-[14px] font-semibold">{f.name}</span>
                <span className="num shrink-0 text-[14px] text-(--muted)">{f.dose}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <CardioTimer
          key={flow.id}
          persistKey={`liftkit.mobility.timer.${flow.id}.${dateIso}`}
          totalSeconds={timerSeconds(flow.steps)}
          steps={withTransitions(flow.steps)}
          listSteps
          onComplete={() => save("done", flow.id)}
        />
      )}

      <div className="flex items-center gap-2">
        <button type="button" disabled={pending} onClick={() => save("done", null)} className="btn btn-secondary btn-sm">
          Did my own
        </button>
        <button type="button" disabled={pending} onClick={() => save("skipped")} className="btn btn-ghost btn-sm ml-auto">
          Not tonight
        </button>
      </div>
    </section>
  );
}

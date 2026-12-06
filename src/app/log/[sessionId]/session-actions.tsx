"use client";

import { useState, useTransition } from "react";
import { deleteSession, reopenSession } from "@/lib/actions/sessions";
import { saveSessionAsTemplate } from "@/lib/actions/templates";

type Props = {
  sessionId: string;
  finished: boolean;
};

// lives at the bottom of the workout, away from the sets you tap
export function SessionActions({ sessionId, finished }: Props) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="space-y-2 pt-2">
      {finished && !saved && !naming && (
        <button type="button" onClick={() => setNaming(true)} className="btn btn-secondary btn-block">
          Save as a template
        </button>
      )}
      {naming && !saved && (
        <form
          className="card space-y-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            startTransition(async () => {
              try {
                await saveSessionAsTemplate({ sessionId, name });
                setSaved(name);
                setNaming(false);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Couldn't save it.");
              }
            });
          }}
        >
          <label className="label" htmlFor="template-name">
            Name it so you&rsquo;ll know it in the swap list
          </label>
          <input
            id="template-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tired day, upper only, hotel gym"
            autoFocus
            className="h-11 w-full rounded-lg border border-(--border) bg-(--background) px-3 text-[16px] outline-none placeholder:text-(--faint) focus:border-(--accent-line)"
          />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setNaming(false)} className="btn btn-ghost btn-sm">
              Not now
            </button>
            <button type="submit" disabled={pending || name.trim().length === 0} className="btn btn-primary btn-sm">
              {pending ? "Saving…" : "Save"}
            </button>
          </div>
          {error && <p className="text-[13px] text-(--danger)">{error}</p>}
        </form>
      )}
      {saved && <p className="rounded-xl bg-(--ok-soft) px-4 py-3 text-[14px]">Saved as {saved}. It&rsquo;s in the Swap list under Your templates.</p>}
      {finished && (
        <button
          type="button"
          onClick={() =>
            startTransition(async () => {
              await reopenSession(sessionId);
            })
          }
          disabled={pending}
          className="btn btn-secondary btn-block"
        >
          Reopen to keep logging
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          if (!confirming) {
            setConfirming(true);
            setTimeout(() => setConfirming(false), 4000);
            return;
          }
          startTransition(async () => {
            await deleteSession(sessionId);
          });
        }}
        disabled={pending}
        className={`btn btn-block ${confirming ? "" : "btn-danger"}`}
        style={confirming ? { background: "var(--danger)", color: "#fff" } : undefined}
      >
        {pending && confirming
          ? "Deleting…"
          : confirming
            ? "Tap again to delete this workout"
            : "Delete workout"}
      </button>
    </section>
  );
}

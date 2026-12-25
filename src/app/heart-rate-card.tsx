"use client";

import { useState, useTransition } from "react";
import { saveHeartRate } from "@/lib/actions/cardio";

// one number after a run, off the watch. it stays on screen after saving
// so the verdict can be read.
export function HeartRateCard({ logId, title, initial }: { logId: string; title: string; initial: number | null }) {
  const [value, setValue] = useState(initial != null ? String(initial) : "");
  const [result, setResult] = useState<string | null>(null);
  const [saved, setSaved] = useState(initial != null);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const n = Number(value);
  const ok = Number.isInteger(n) && n >= 60 && n <= 230;

  const save = () =>
    startTransition(async () => {
      setError(false);
      try {
        setResult(await saveHeartRate({ id: logId, avgHr: n }));
        setSaved(true);
      } catch {
        setError(true);
      }
    });

  return (
    <section className="card space-y-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="display text-[22px]">{title}</h2>
          <p className="mt-1 text-[14px] text-(--muted)">Average heart rate, from your watch</p>
        </div>
        {saved && (
          <div className="shrink-0 text-right">
            <span className="num text-[34px] leading-none">{value}</span>
            <button type="button" onClick={() => setSaved(false)} className="block h-9 w-full text-right text-[13px] font-semibold text-(--muted)">
              Edit
            </button>
          </div>
        )}
      </div>
      {!saved && (
        <div className="flex gap-2">
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label="Average heart rate"
            placeholder="129"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 3))}
            className="num h-12 min-w-0 flex-1 rounded-xl border border-(--border) bg-(--surface-2) px-4 text-[20px]"
          />
          <button type="button" disabled={!ok || pending} onClick={save} className="btn btn-primary h-12 px-6">
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      )}
      {saved && result && <p className="text-[15px]">{result}</p>}
      {error && <p className="text-[14px] text-(--danger)">Couldn&rsquo;t save. Try again.</p>}
    </section>
  );
}

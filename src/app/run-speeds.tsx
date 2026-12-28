"use client";

import { useContext } from "react";
import { MeasurementContext } from "@/lib/display/units";
import { runsIn, speedsSchema } from "@/lib/program/belt";

// a finished run by its speeds: wide is long, tall is fast, then one
// number per run so two weeks can be compared
export function RunSpeeds({ speeds, bare = false }: { speeds: unknown; bare?: boolean }) {
  const metric = useContext(MeasurementContext) !== "imperial";
  const parsed = speedsSchema.safeParse(speeds);
  if (!parsed.success || parsed.data.length === 0) return null;
  const segs = parsed.data;
  const runs = runsIn(segs);
  if (runs.length === 0) return null;
  const show = (kmh: number) => (metric ? kmh : kmh * 0.621371).toFixed(1);
  const all = segs.map((x) => x.kmh);
  const min = Math.min(...all);
  const span = Math.max(...all) - min || 1;
  const top = Math.max(...runs.flatMap((r) => [r.from, r.to]));
  return (
    <section className={bare ? "space-y-4" : "card space-y-4 p-5"}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="display text-[22px]">Speeds you ran</h2>
        <span className="text-[14px] text-(--muted)">{metric ? "km/h" : "mph"}</span>
      </div>
      <div className="flex h-16 items-end gap-px" aria-hidden>
        {segs.map((x, i) => (
          <span
            key={i}
            className={`rounded-[2px] ${x.kmh > 5.5 ? "bg-(--accent)" : "bg-(--border)"}`}
            style={{ flexGrow: x.s, flexBasis: 0, height: `${18 + ((x.kmh - min) / span) * 82}%` }}
          />
        ))}
      </div>
      <ol className="grid grid-cols-3 gap-x-4 gap-y-1.5">
        {runs.map((r, i) => (
          <li key={i} className={`flex items-baseline gap-2 ${r.from !== r.to ? "col-span-2" : ""}`}>
            <span className="num w-5 text-[13px] text-(--muted)">{i + 1}</span>
            <span className={`num text-[17px] ${r.from === top || r.to === top ? "font-semibold text-(--accent)" : ""}`}>
              {r.from === r.to ? show(r.from) : `${show(r.from)} to ${show(r.to)}`}
              {r.incline > 0 ? ` at ${r.incline}%` : ""}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

"use client";

import { useContext } from "react";
import { MeasurementContext } from "@/lib/display/units";
import { climbsIn, runsIn, speedsSchema } from "@/lib/program/belt";

// a finished run by its speeds: wide is long, tall is fast, then one
// number per run so two weeks can be compared
export function RunSpeeds({ speeds, walk = false, bare = false }: { speeds: unknown; walk?: boolean; bare?: boolean }) {
  const metric = useContext(MeasurementContext) !== "imperial";
  const parsed = speedsSchema.safeParse(speeds);
  if (!parsed.success || parsed.data.length === 0) return null;
  const segs = parsed.data;
  const runs = runsIn(segs);
  const show = (kmh: number) => (metric ? kmh : kmh * 0.621371).toFixed(1);
  if (runs.length === 0 || walk) {
    const climbs = climbsIn(segs);
    if (climbs.length === 0) return null;
    const top = Math.max(...climbs.flatMap((c) => [c.from, c.to]));
    return (
      <Shape
        bare={bare}
        title="Hills you walked"
        unit={`incline at ${metric ? "km/h" : "mph"}`}
        bars={segs.map((x) => ({ s: x.s, value: x.incline ?? 0, strong: (x.incline ?? 0) > 3 }))}
        items={climbs.map((c) => ({ text: `${c.from === c.to ? `${c.from}%` : `${c.from} to ${c.to}%`} at ${show(c.kmh)}`, wide: c.from !== c.to, best: c.from === top || c.to === top }))}
      />
    );
  }
  const top = Math.max(...runs.flatMap((r) => [r.from, r.to]));
  return (
    <Shape
      bare={bare}
      title="Speeds you ran"
      unit={metric ? "km/h" : "mph"}
      bars={segs.map((x) => ({ s: x.s, value: x.kmh, strong: x.kmh > 5.5 }))}
      items={runs.map((r) => ({
        text: `${r.from === r.to ? show(r.from) : `${show(r.from)} to ${show(r.to)}`}${r.incline > 0 ? ` at ${r.incline}%` : ""}`,
        wide: r.from !== r.to,
        best: r.from === top || r.to === top,
      }))}
    />
  );
}

type ShapeProps = {
  bare: boolean;
  title: string;
  unit: string;
  bars: Array<{ s: number; value: number; strong: boolean }>;
  items: Array<{ text: string; wide: boolean; best: boolean }>;
};

function Shape({ bare, title, unit, bars, items }: ShapeProps) {
  const all = bars.map((b) => b.value);
  const min = Math.min(...all);
  const span = Math.max(...all) - min || 1;
  return (
    <section className={bare ? "space-y-4" : "card space-y-4 p-5"}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="display text-[22px]">{title}</h2>
        <span className="text-[14px] text-(--muted)">{unit}</span>
      </div>
      <div className="flex h-16 items-end gap-px" aria-hidden>
        {bars.map((b, i) => (
          <span
            key={i}
            className={`rounded-[2px] ${b.strong ? "bg-(--accent)" : "bg-(--border)"}`}
            style={{ flexGrow: b.s, flexBasis: 0, height: `${18 + ((b.value - min) / span) * 82}%` }}
          />
        ))}
      </div>
      <ol className="grid grid-cols-3 gap-x-4 gap-y-1.5">
        {items.map((it, i) => (
          <li key={i} className={`flex items-baseline gap-2 ${it.wide ? "col-span-2" : ""}`}>
            <span className="num w-5 text-[13px] text-(--muted)">{i + 1}</span>
            <span className={`num text-[17px] ${it.best ? "font-semibold text-(--accent)" : ""}`}>{it.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

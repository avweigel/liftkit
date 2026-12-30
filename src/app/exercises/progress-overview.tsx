"use client";

import Link from "next/link";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import { PainScore } from "@/components/pain-score";
import { nextTestFrom } from "@/lib/program/running";

export type WeekRow = {
  // monday of the week, iso date
  week: string;
  label: string;
  runs: number;
  km: number;
  minutes: number;
  longMinutes: number | null;
  longKm: number | null;
};

export type LiftRow = {
  id: string;
  name: string;
  unit: string;
  // one point per session: the top working set
  points: Array<{ date: string; weight: number | null; reps: number }>;
};

// running and the handstand are the two things in this program worth a
// chart. the lifts get a line each, the library is underneath.
export function RunningProgress({ weeks, goalRuns }: { weeks: WeekRow[]; goalRuns: number }) {
  const latest = weeks[weeks.length - 1];
  const prev = weeks[weeks.length - 2];
  const longs = weeks.filter((w) => w.longMinutes != null);
  const firstLong = longs[0];
  const lastLong = longs[longs.length - 1];

  return (
    <section className="card space-y-4 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="display text-[22px]">Running</h2>
        <span className="text-[13px] text-(--muted)">last {weeks.length} weeks</span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="This week" value={`${latest?.runs ?? 0}`} sub={`of ${goalRuns} runs`} />
        <Stat label="Km this week" value={latest ? latest.km.toFixed(1) : "0"} sub={prev ? `${prev.km.toFixed(1)} last week` : ""} />
        <Stat
          label="Long run"
          value={lastLong?.longMinutes != null ? `${lastLong.longMinutes}` : "—"}
          sub={firstLong && lastLong && firstLong !== lastLong ? `min, from ${firstLong.longMinutes}` : "min"}
        />
      </div>

      <WeekStrips
        title="Long run, minutes"
        note="up to 54, then the runs get longer"
        weeks={weeks}
        value={(w) => w.longMinutes}
        format={(w) => (w.longMinutes == null ? "" : `${w.longMinutes} min`)}
      />

      <WeekStrips
        title="Km per week"
        note="all runs together"
        weeks={weeks}
        value={(w) => (w.runs > 0 ? w.km : null)}
        format={(w) => (w.runs > 0 ? `${w.km.toFixed(1)} km` : "")}
      />
      <p className="text-[12px] text-(--muted)">Runs logged without a distance count their planned kilometres.</p>
    </section>
  );
}

// the same strip as the Today ribbon, one per week: as long as the number,
// the current week in the accent. the number sits at the end of its bar.
function WeekStrips({
  title,
  note,
  weeks,
  value,
  format,
}: {
  title: string;
  note: string;
  weeks: WeekRow[];
  value: (w: WeekRow) => number | null;
  format: (w: WeekRow) => string;
}) {
  const max = Math.max(1, ...weeks.map((w) => value(w) ?? 0));
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-[14px] font-semibold">{title}</span>
        <span className="text-[12px] text-(--muted)">{note}</span>
      </div>
      <ul className="space-y-1.5">
        {weeks.map((w, i) => {
          const v = value(w);
          const last = i === weeks.length - 1;
          return (
            <li key={w.week} className="flex items-center gap-2">
              <span className={`num w-12 shrink-0 text-[12px] ${last ? "text-(--foreground)" : "text-(--muted)"}`}>{w.label}</span>
              <span className="flex h-2.5 flex-1 items-center">
                {v != null && v > 0 ? (
                  <span
                    className={`block h-full rounded-full ${last ? "bg-(--accent)" : "bg-(--accent-soft) ring-1 ring-inset ring-(--accent-line)"}`}
                    style={{ width: `${Math.max(4, (v / max) * 100)}%` }}
                  />
                ) : (
                  <span className="block h-px w-full bg-(--border)" />
                )}
              </span>
              <span className={`num w-20 shrink-0 text-right text-[12px] ${last ? "text-(--foreground)" : "text-(--muted)"}`}>{format(w)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl bg-(--surface-2) px-3 py-2.5">
      <div className="label">{label}</div>
      <div className="num mt-0.5 text-[24px] leading-none">{value}</div>
      <div className="mt-1 text-[12px] text-(--muted)">{sub}</div>
    </div>
  );
}

export type RecoveryRow = { id: string; date: string; title: string; end: number; drop: number };
export type HeartRow = { id: string; date: string; km: number; hr: number; beatsPerKm: number; test: boolean };

const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// is the heart getting stronger? the test answers it every six weeks, and
// beats per km gives a rough answer after every easy run
export function HeartProgress({ rows, recoveries }: { rows: HeartRow[]; recoveries: RecoveryRow[] }) {
  const tests = rows.filter((r) => r.test);
  const first = tests[0];
  const last = tests[tests.length - 1];
  const recent = rows.slice(-8).reverse();
  return (
    <section className="card space-y-4 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="display text-[22px]">Heart and lungs</h2>
        {last && <span className="text-[13px] text-(--muted)">next test {shortDate(nextTestFrom(last.date))}</span>}
      </div>
      {last ? (
        <div className="grid grid-cols-2 gap-2">
          <Stat label="First test" value={`${first.hr}`} sub={shortDate(first.date)} />
          <Stat
            label="Latest test"
            value={tests.length > 1 ? `${last.hr}` : "?"}
            sub={tests.length > 1 ? (last.hr === first.hr ? "same as the first" : `${Math.abs(last.hr - first.hr)} beats ${last.hr < first.hr ? "lower" : "higher"}`) : "same run, lower is better"}
          />
        </div>
      ) : (
        <p className="text-[14px] text-(--muted)">Do a long run as the Repeat test to get a starting number.</p>
      )}
      {recent.length > 0 && (
        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-[14px] font-semibold">Heartbeats per km</span>
            <span className="text-[12px] text-(--muted)">easy runs, lower is fitter</span>
          </div>
          <ul className="divide-y divide-(--border)">
            {recent.map((r) => (
              <li key={r.id} className="flex items-baseline gap-3 py-2 text-[14px]">
                <span className="num w-14 shrink-0 text-(--muted)">{shortDate(r.date)}</span>
                <span className="min-w-0 flex-1 truncate text-(--muted)">
                  {r.km.toFixed(1)} km at {r.hr}
                  {r.test ? ", test" : ""}
                </span>
                <span className="num text-[17px]">{r.beatsPerKm}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {recoveries.length > 0 && (
        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-[14px] font-semibold">Recovery, first minute</span>
            <span className="text-[12px] text-(--muted)">beats down, more is fitter</span>
          </div>
          <ul className="divide-y divide-(--border)">
            {recoveries.map((r) => (
              <li key={r.id} className="flex items-baseline gap-3 py-2 text-[14px]">
                <span className="num w-14 shrink-0 text-(--muted)">{shortDate(r.date)}</span>
                <span className="min-w-0 flex-1 truncate text-(--muted)">
                  {r.title}, ended at {r.end}
                </span>
                <span className="num text-[17px]">{r.drop}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[12px] text-(--muted)">Compare runs that ended about as high. The test run is the fairest one.</p>
        </div>
      )}
    </section>
  );
}

export function LiftProgress({ lifts }: { lifts: LiftRow[] }) {
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="display text-[22px]">Strength</h2>
        <span className="text-[13px] text-(--muted)">top set, each session</span>
      </div>
      <ul className="divide-y divide-(--border)">
        {lifts.map((l) => (
          <LiftLine key={l.id} lift={l} />
        ))}
      </ul>
    </section>
  );
}

function LiftLine({ lift }: { lift: LiftRow }) {
  const pts = lift.points;
  const last = pts[pts.length - 1];
  const first = pts[0];
  // chin-ups and the like: reps are the number that moves
  const byReps = pts.every((p) => p.weight == null || p.weight === 0);
  const value = (p: { weight: number | null; reps: number }) => (byReps ? p.reps : (p.weight ?? 0));
  const data = pts.map((p) => ({ ts: new Date(p.date).getTime(), v: value(p), reps: p.reps, weight: p.weight }));
  const change = last && first ? value(last) - value(first) : 0;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Link href={`/exercises/${lift.id}`} className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{lift.name}</div>
        <div className="text-[13px] text-(--muted)">
          {last ? (
            byReps ? (
              <>
                <span className="num text-(--foreground)">{last.reps}</span> reps
              </>
            ) : (
              <>
                <span className="num text-(--foreground)">{last.weight}</span> {lift.unit} × {last.reps}
              </>
            )
          ) : (
            "Not logged yet"
          )}
          {pts.length > 1 && change !== 0 && (
            <span className={`ml-2 ${change > 0 ? "text-(--ok)" : "text-(--muted)"}`}>
              {change > 0 ? "+" : ""}
              {Math.round(change * 10) / 10} {byReps ? "reps" : lift.unit}
            </span>
          )}
        </div>
      </Link>
      <div className="h-9 w-24 shrink-0">
        {data.length > 1 && (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
              <YAxis hide domain={["dataMin", "dataMax"]} />
              <Line type="monotone" dataKey="v" stroke="var(--accent)" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </li>
  );
}

export function WristSnapshot() {
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="display text-[22px]">Wrist</h2>
        <span className="text-[13px] text-(--muted)">handstand pain, daily</span>
      </div>
      <PainScore context="handstand" label="Today" />
      <p className="text-[13px] text-(--muted)">
        The bars are the last four weeks. Green is a 0, orange a 1, red a 2 or 3. The trend line compares the last seven days with the seven before.
      </p>
    </section>
  );
}

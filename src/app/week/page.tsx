import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { addDays, localToday, weekStart } from "@/lib/local-date";
import { PageHeader } from "@/components/page-header";
import { loadWeek } from "@/lib/week-data";
import { plannedTitle } from "@/lib/program/running";
import { suggestedFlow } from "@/lib/program/mobility";
import { formatDayLabel } from "@/lib/display/format-day";

export const metadata: Metadata = { title: "Week | LiftKit" };

const LONG = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// the week as a list: every day, what it holds, what's done. the place
// to look ahead and the place to see what slipped. tap a day to change it.
export default async function WeekPage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const today = localToday();
  const { w } = await searchParams;
  const offset = w === "next" ? 7 : w === "last" ? -7 : 0;
  const mondayIso = addDays(weekStart(today), offset);
  const week = await loadWeek(supabase, user.id, mondayIso, today.iso);

  const range = `${fmt(mondayIso)} to ${fmt(addDays(mondayIso, 6))}`;

  return (
    <main className="mx-auto w-full max-w-lg flex-1 space-y-6 px-4 pt-4 pb-tabbar">
      <PageHeader
        title={offset === 0 ? "This week" : offset > 0 ? "Next week" : "Last week"}
        subtitle={range}
        action={
          <div className="flex gap-1">
            <Link href={offset === 0 ? "/week?w=last" : "/week"} className="btn btn-ghost btn-sm" aria-label="Earlier">
              {offset > 0 ? "This week" : "Last week"}
            </Link>
            {offset <= 0 && (
              <Link href={offset === 0 ? "/week?w=next" : "/week"} className="btn btn-ghost btn-sm">
                {offset < 0 ? "This week" : "Next week"}
              </Link>
            )}
          </div>
        }
      />

      {!week ? (
        <p className="card p-5 text-[15px] text-(--muted)">Pick a plan to follow first.</p>
      ) : (
        <ul className="space-y-2">
          {week.railDays.map((d) => {
            const eff = week.resolve(d.iso, d.weekday);
            const ran = week.runOn(d.iso);
            const all = [d.lift ? d.liftDone : true, d.run ? d.runDone : true, d.core ? d.coreDone : true].every(Boolean);
            const anything = d.lift || d.run || d.core;
            return (
              <li key={d.iso}>
                <Link
                  href={d.today ? "/" : `/day/${d.iso}`}
                  className={`card flex items-stretch gap-3 p-4 ${d.today ? "ring-1 ring-(--accent-line)" : ""} ${d.past && !d.today ? "opacity-80" : ""}`}
                >
                  <div className="w-14 shrink-0">
                    <div className={`text-[12px] font-semibold ${d.today ? "text-(--accent)" : "text-(--muted)"}`}>{LONG[d.weekday].slice(0, 3)}</div>
                    <div className={`num text-[26px] leading-none ${d.today ? "text-(--accent)" : ""}`}>{Number(d.iso.slice(8, 10))}</div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="display truncate text-[20px]">{eff.lift ? formatDayLabel(eff.lift.day_number, eff.lift.name).name : eff.run ? `${plannedTitle(eff.run, d.iso)} day` : "Rest"}</div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-(--muted)">
                      {eff.lift && <Piece done={d.liftDone} label="Lift" />}
                      {eff.run && <Piece done={d.runDone} label={ran ? `${plannedTitle(eff.run, d.iso)}${ran.km ? `, ${Number(ran.km).toFixed(1)} km` : ""}` : plannedTitle(eff.run, d.iso)} />}
                      {eff.core && <Piece done={d.coreDone} label={(eff.core.name ?? "Core").split(",")[0]} />}
                      <span className="text-(--faint)">Evening: {suggestedFlow(d.weekday).name.toLowerCase()}</span>
                    </div>
                    {d.changed && <span className="chip chip-accent">Changed</span>}
                  </div>
                  <div className="flex shrink-0 items-center">
                    {anything && all && d.past ? (
                      <span className="chip chip-ok">Done</span>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-(--faint)" aria-hidden>
                        <path d="M9 5l7 7-7 7" />
                      </svg>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

function Piece({ done, label }: { done: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`h-1.5 w-1.5 rounded-full ${done ? "bg-(--ok)" : "border border-(--faint)"}`} aria-hidden />
      {label}
    </span>
  );
}

function fmt(iso: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
}

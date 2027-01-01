import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { addDays, localToday, weekStart } from "@/lib/local-date";
import { formatDayLabel } from "@/lib/display/format-day";
import { Horizon } from "@/components/horizon";
import { WeekRail } from "@/app/week-rail";
import { loadWeek } from "@/lib/week-data";
import { loadRunProfile } from "@/lib/running-data";
import { DayChange, DaySwaps, type SwapOptions } from "@/app/day-swaps";
import { DayExerciseList } from "@/app/dashboard";
import { RunHeart } from "@/app/run-heart";
import { RunSpeeds } from "@/app/run-speeds";
import { DoThisToday } from "./do-this-today";
import { classifyDay } from "@/lib/program/day-profile";
import { isOptionalRow } from "@/lib/set-code";
import { buildSession, isLightWeek, plannedMachine, SESSION_TITLES, plannedTitle } from "@/lib/program/running";
import { onFoot, preferredCooldown } from "@/lib/program/cooldowns";
import { defaultWarmup } from "@/lib/program/warmups";
import { suggestedFlow } from "@/lib/program/mobility";
import { sessionOf } from "@/lib/running-data";

export const metadata: Metadata = { title: "Day | LiftKit" };

type Params = { params: Promise<{ date: string }> };

const LONG = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function weekdayOf(iso: string): number {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

// any day of the week, laid out like today: what it holds, piece by
// piece, each one swappable, and one button to do the whole of it today
export default async function DayPage({ params }: Params) {
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const today = localToday();
  if (date === today.iso) redirect("/");
  const weekday = weekdayOf(date);
  const mondayIso = weekStart({ iso: date, weekday });

  const [week, baseRunProfile] = await Promise.all([loadWeek(supabase, user.id, mondayIso, today.iso), loadRunProfile(user.id)]);
  if (!week) redirect("/");
  const runProfile = { ...baseRunProfile, light: isLightWeek(date) };
  const { planDays, coreDays, templates, resolve, liftDoneOn, coreDoneOn, runOn, railDays, longMinutes } = week;

  const eff = resolve(date, weekday);
  const lift = eff.lift;
  const kind = lift ? classifyDay(lift.name, lift.plan_day_exercises.map((e) => e.exercise?.name ?? "")).kind : "other";
  const warm = defaultWarmup(kind).open;
  const stretch = preferredCooldown(kind, onFoot([eff.run ?? undefined]));
  const runSession = eff.run ? buildSession(eff.run, plannedMachine(eff.run, runProfile.lastTest, date), runProfile, { longMinutes, measurement: "metric" }) : null;
  const ran = runOn(date);
  const liftDone = liftDoneOn(date);
  const coreDone = coreDoneOn(date);
  const past = date < today.iso;
  const title = lift ? formatDayLabel(lift.day_number, lift.name).name : eff.run ? `${plannedTitle(eff.run, date)} day` : "Rest day";
  const dateLine = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

  const swaps: SwapOptions = {
    date,
    lifts: planDays.map((d) => ({ id: d.id, name: formatDayLabel(d.day_number, d.name).name, weekday: d.day_number })),
    templates: templates.map((t) => ({ id: t.id, name: t.name ?? "Template" })),
    cores: coreDays.map((d) => ({ id: d.id, name: d.name ?? `Day ${d.day_number}` })),
    current: { liftId: lift?.id ?? null, run: eff.run, coreId: eff.core?.id ?? null },
    liftStarted: liftDone,
  };
  const minutes = (lift ? Math.round(lift.plan_day_exercises.filter((e) => !isOptionalRow(e.notes)).reduce((n, e) => n + e.prescribed_sets, 0) * 1.6 + 5) : 0) + (runSession?.minutes ?? 0) + (eff.core ? 15 : 0) + Math.round((warm.seconds ?? 0) / 60) + Number(stretch.dose?.match(/(\d+)/)?.[1] ?? 0);

  const row = ({
    name,
    line,
    done,
    swap,
    href,
  }: {
    name: string;
    line: string;
    done?: boolean;
    swap?: "workout" | "cardio" | "core";
    href?: string;
  }) => {
    const body = (
      <>
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center ${done ? "rounded-full bg-(--ok) text-(--surface)" : "text-(--faint)"}`} aria-hidden>
          {done ? (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          ) : (
            <span className="h-1.5 w-1.5 rounded-full border border-current" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold leading-tight">{name}</span>
          <span className="block truncate text-[14px] text-(--muted)">{line}</span>
        </span>
      </>
    );
    const cls = "flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2";
    return (
      <li key={name} className="flex items-center gap-1">
        {href ? (
          <Link href={href} className={cls}>
            {body}
          </Link>
        ) : (
          <div className={cls}>{body}</div>
        )}
        {swap && !past && !done && <DaySwaps kind={swap} options={swaps} />}
      </li>
    );
  };

  return (
    <main className="mx-auto w-full max-w-lg flex-1 space-y-8 px-4 pt-4 pb-tabbar">
      <header className="space-y-1 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <Link href="/" className="-ml-1 inline-flex h-9 items-center gap-1 rounded-lg px-1 text-[15px] font-medium text-(--muted) hover:text-(--foreground)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Today
        </Link>
        <div className="label">{dateLine}{past ? "" : date === addDays(today.iso, 1) ? ", tomorrow" : ""}</div>
        <h1 className="display text-[38px]">{LONG[weekday]}</h1>
        <Horizon />
      </header>

      <WeekRail days={railDays} selected={date} />

      <section className="card overflow-hidden">
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="display text-[34px] leading-none">{title}</h2>
              <div className="label mt-1.5">{past ? "What the day held" : `About ${minutes >= 60 ? `${Math.floor(minutes / 60)} h ` : ""}${minutes % 60} min`}{eff.changed ? ", changed from the plan" : ""}</div>
            </div>
            {!past && <DayChange options={swaps} />}
          </div>

          <ul className="divide-y divide-(--border)">
            {(lift || eff.run) && row({ name: "Warm-up", line: (warm.seconds ?? 0) > 200 ? "Sun salutations, then your mobility" : "Sun salutations" })}
            {row({
              name: lift ? "Workout" : "No lift",
              line: lift ? `${formatDayLabel(lift.day_number, lift.name).name}, ${lift.plan_day_exercises.length} exercises` : past ? "" : "Add one with Swap",
              done: liftDone,
              swap: "workout",
            })}
            {row({
              name: eff.run ? "Run" : "No run",
              line: ran ? `${SESSION_TITLES[sessionOf(ran)]} logged${ran.km ? `, ${Number(ran.km).toFixed(1)} km` : ""}` : runSession ? `${runSession.title}, ${runSession.minutes} min` : past ? "" : "Optional hill walk, 25 min",
              done: !!ran,
              swap: "cardio",
              href: eff.run && !ran ? `/cardio?session=${eff.run}&machine=${plannedMachine(eff.run, runProfile.lastTest, date)}` : undefined,
            })}
            {row({ name: eff.core ? "Core" : "No core", line: eff.core ? (eff.core.name ?? "Core") : "", done: coreDone, swap: "core" })}
            {(lift || eff.run) && row({ name: "Stretch", line: stretch.name })}
            {row({ name: "Evening", line: `${suggestedFlow(weekday).name}, optional, at home` })}
          </ul>

          {!past && (
            <DoThisToday
              today={today.iso}
              lift={lift ? { planDayId: lift.id } : { rest: true }}
              run={eff.run ?? "none"}
              core={eff.core ? { coreDayId: eff.core.id } : { off: true }}
              label={`Do ${LONG[weekday]}'s day today`}
            />
          )}
        </div>

        {ran && (ran.avg_hr != null || ran.hr_1min != null) && (
          <div className="border-t border-(--border) p-5">
            <RunHeart log={ran} bare />
          </div>
        )}

        {ran?.speeds != null && (
          <div className="border-t border-(--border) p-5">
            <RunSpeeds speeds={ran.speeds} walk={ran.session === "walk"} bare />
          </div>
        )}

        {lift && (
          <details className="group border-t border-(--border)" open={!past}>
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-5 text-[14px] font-semibold text-(--accent) [&::-webkit-details-marker]:hidden">
              The workout
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-open:rotate-180" aria-hidden>
                <path d="M6 9l6 6 6-6" />
              </svg>
            </summary>
            <div className="px-5 pb-5">
              <DayExerciseList day={lift} />
            </div>
          </details>
        )}
      </section>
    </main>
  );
}


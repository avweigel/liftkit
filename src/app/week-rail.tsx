import Link from "next/link";

export type RailDay = {
  iso: string;
  weekday: number;
  lift: string | null;
  run: string | null;
  core: string | null;
  changed: boolean;
  liftDone: boolean;
  runDone: boolean;
  coreDone: boolean;
  today: boolean;
  past: boolean;
};

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// the week, seven columns, the spine of the app. each day names its lift
// and its run, with a dot per piece that fills in as it's done. tap any
// day to see all of it, or to move it around.
export function WeekRail({ days, selected }: { days: RailDay[]; selected?: string }) {
  return (
    <nav aria-label="This week" className="-mx-4 overflow-x-auto px-4 no-scrollbar">
      <ul className="flex min-w-full gap-1">
        {days.map((d) => {
          const active = selected ? d.iso === selected : d.today;
          const dayNum = Number(d.iso.slice(8, 10));
          return (
            <li key={d.iso} className="min-w-0 flex-1">
              <Link
                href={d.today ? "/" : `/day/${d.iso}`}
                aria-current={active ? "date" : undefined}
                className={`flex h-[84px] flex-col items-stretch rounded-xl px-1.5 pt-1.5 pb-1.5 text-center transition-colors ${
                  active ? "bg-(--surface) ring-1 ring-(--accent-line)" : d.past ? "text-(--muted)" : ""
                }`}
              >
                <span className="flex items-baseline justify-center gap-1">
                  <span className={`text-[11px] font-semibold ${d.today ? "text-(--accent)" : "text-(--muted)"}`}>{DAY[d.weekday]}</span>
                  <span className={`num text-[15px] ${d.today ? "text-(--accent)" : ""}`}>{dayNum}</span>
                </span>
                <span className="mt-1 block truncate text-[12px] font-semibold leading-tight tracking-tight">{d.lift ?? (d.run ? "Run" : "Rest")}</span>
                <span className="block truncate text-[10.5px] leading-tight text-(--muted)">{d.lift && d.run ? d.run : d.lift ? "" : d.run ? "" : ""}</span>
                <span className="mt-auto flex items-center justify-center gap-1" aria-hidden>
                  {d.lift && <Dot done={d.liftDone} />}
                  {d.run && <Dot done={d.runDone} />}
                  {d.core && <Dot done={d.coreDone} />}
                  {d.changed && (
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="ml-0.5 text-(--accent)" aria-label="Changed from the plan">
                      <path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4" />
                    </svg>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Dot({ done }: { done: boolean }) {
  return <span className={`h-1.5 w-1.5 rounded-full ${done ? "bg-(--ok)" : "border border-(--faint)"}`} />;
}

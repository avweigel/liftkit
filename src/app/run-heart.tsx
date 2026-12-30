import { recoveryOf, type CardioLog } from "@/lib/running-data";

// average during the run, then how fast it came down after stopping
export function RunHeart({ log, bare = false }: { log: CardioLog; bare?: boolean }) {
  const drop = recoveryOf(log);
  return (
    <section className={bare ? "space-y-3" : "card space-y-3 p-5"}>
      <h2 className="display text-[22px]">Heart rate</h2>
      <dl className="grid grid-cols-4 gap-2">
        {[
          ["Average", log.avg_hr],
          ["At the end", log.hr_end],
          ["1 min later", log.hr_1min],
          ["2 min later", log.hr_2min],
        ]
          .filter(([, v]) => v != null)
          .map(([label, v]) => (
            <div key={label} className="flex flex-col-reverse justify-end">
              <dt className="text-[13px] text-(--muted)">{label}</dt>
              <dd className="num text-[26px] leading-tight">{v}</dd>
            </div>
          ))}
      </dl>
      {drop != null && drop > 0 && <p className="text-[15px]">Down {drop} beats in the first minute.</p>}
    </section>
  );
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// each part can be set, cleared back to the plan, or left alone
const schema = z.object({
  date: dateSchema,
  lift: z.union([z.object({ planDayId: z.string().uuid() }), z.object({ rest: z.literal(true) }), z.literal("plan")]).optional(),
  run: z.union([z.string().min(1), z.literal("plan")]).optional(),
  core: z.union([z.object({ coreDayId: z.string().uuid() }), z.object({ off: z.literal(true) }), z.literal("plan")]).optional(),
});

export type OverrideInput = z.input<typeof schema>;

// change what a date holds. the row merges with what was already changed
// for that date, and goes away once everything is back on plan.
export async function setDayOverride(input: OverrideInput) {
  const { date, lift, run, core } = schema.parse(input);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("not signed in");

  const { data: existing } = await supabase
    .from("day_overrides")
    .select("plan_day_id, rest, run, core_day_id, core_off")
    .eq("user_id", user.id)
    .eq("on_date", date)
    .maybeSingle();

  const row = {
    plan_day_id: existing?.plan_day_id ?? null,
    rest: existing?.rest ?? false,
    run: existing?.run ?? null,
    core_day_id: existing?.core_day_id ?? null,
    core_off: existing?.core_off ?? false,
  };
  if (lift === "plan") {
    row.plan_day_id = null;
    row.rest = false;
  } else if (lift && "rest" in lift) {
    row.plan_day_id = null;
    row.rest = true;
  } else if (lift) {
    row.plan_day_id = lift.planDayId;
    row.rest = false;
  }
  if (run === "plan") row.run = null;
  else if (run) row.run = run;
  if (core === "plan") {
    row.core_day_id = null;
    row.core_off = false;
  } else if (core && "off" in core) {
    row.core_day_id = null;
    row.core_off = true;
  } else if (core) {
    row.core_day_id = core.coreDayId;
    row.core_off = false;
  }

  const onPlan = !row.plan_day_id && !row.rest && !row.run && !row.core_day_id && !row.core_off;
  const { error } = onPlan
    ? await supabase.from("day_overrides").delete().eq("user_id", user.id).eq("on_date", date)
    : await supabase
        .from("day_overrides")
        .upsert({ user_id: user.id, on_date: date, ...row, updated_at: new Date().toISOString() }, { onConflict: "user_id,on_date" });
  if (error) throw new Error(error.message);
  revalidatePath("/");
  revalidatePath("/week");
  revalidatePath(`/day/${date}`);
}

// "do this day today": the whole of another date moves to today
export async function copyDayToToday(input: { from: string; to: string }) {
  const from = dateSchema.parse(input.from);
  const to = dateSchema.parse(input.to);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("not signed in");
  const { data: src } = await supabase
    .from("day_overrides")
    .select("plan_day_id, rest, run, core_day_id, core_off")
    .eq("user_id", user.id)
    .eq("on_date", from)
    .maybeSingle();
  // the source's effective pieces are resolved by the caller, who passes
  // them explicitly when the source is on plan. here we only copy a row.
  if (!src) throw new Error("nothing to copy");
  const { error } = await supabase
    .from("day_overrides")
    .upsert({ user_id: user.id, on_date: to, ...src, updated_at: new Date().toISOString() }, { onConflict: "user_id,on_date" });
  if (error) throw new Error(error.message);
  revalidatePath("/");
  revalidatePath("/week");
}

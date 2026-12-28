"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { localToday } from "@/lib/local-date";
import { easyEarnsAt, easyPaceEarned, finishedAsPlanned, KIND_FOR, kmhOf } from "@/lib/program/running";
import { speedsSchema } from "@/lib/program/belt";
import { EARNED, loadRunProfile } from "@/lib/running-data";

const logSchema = z.object({
  session: z.enum(["intervals", "long", "strides", "easy", "walk"]),
  machine: z.enum(["run", "runwalk", "creep", "pyramid", "ratio21", "ratio61", "ratio52", "hills", "fartlek", "negsplit", "test", "hillsprint", "bike", "row", "elliptical", "stairs", "walk", "outside"]),
  minutes: z.number().int().min(1).max(600).nullable(),
  // real distance when the pace was changed on the day
  km: z.number().min(0).max(100).nullable().optional(),
  // the belt as it ran, changes included
  speeds: speedsSchema.nullable().optional(),
});

export async function logCardio(input: z.input<typeof logSchema>) {
  const parsed = logSchema.parse(input);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("not signed in");
  const profile = await loadRunProfile(user.id);
  const earned = finishedAsPlanned(parsed.session, parsed.machine, parsed.minutes, parsed.km ?? null, profile);
  const { error } = await supabase.from("cardio_logs").insert({
    user_id: user.id,
    logged_on: localToday().iso,
    kind: KIND_FOR[parsed.session],
    session: parsed.session,
    machine: parsed.machine,
    minutes: parsed.minutes,
    km: parsed.km ?? null,
    speeds: parsed.speeds ?? null,
    notes: earned ? EARNED : null,
    place: parsed.machine === "outside" ? "outside" : "gym",
  });
  if (error) throw new Error(error.message);
  revalidatePath("/");
}

const hrSchema = z.object({ id: z.string().uuid(), avgHr: z.number().int().min(60).max(230) });

// the number off the watch. an easy run that stayed easy moves the easy
// pace up a notch, once per run. returns what to tell her.
export async function saveHeartRate(input: z.input<typeof hrSchema>): Promise<string> {
  const { id, avgHr } = hrSchema.parse(input);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("not signed in");
  const { data: log } = await supabase
    .from("cardio_logs")
    .select("session, machine, notes, logged_on, avg_hr")
    .eq("id", id)
    .eq("user_id", user.id)
    .single<{ session: string | null; machine: string | null; notes: string | null; logged_on: string; avg_hr: number | null }>();
  if (!log) throw new Error("run not found");
  const { error } = await supabase.from("cardio_logs").update({ avg_hr: avgHr }).eq("id", id).eq("user_id", user.id);
  if (error) throw new Error(error.message);

  if (log.machine === "test") {
    const { data: before } = await supabase
      .from("cardio_logs")
      .select("avg_hr")
      .eq("user_id", user.id)
      .eq("machine", "test")
      .lt("logged_on", log.logged_on)
      .not("avg_hr", "is", null)
      .order("logged_on", { ascending: false })
      .limit(1)
      .maybeSingle<{ avg_hr: number }>();
    if (!before) return "Saved. This is your starting number.";
    const d = before.avg_hr - avgHr;
    if (d >= 3) return `${d} beats lower than last time, for the same run. That's a fitter heart.`;
    if (d <= -3) return `${-d} beats higher than last time. One run can be sleep, heat, a cold or your cycle, so try it again next week.`;
    return `About the same as last time (${before.avg_hr}). A few beats either way is normal.`;
  }

  const profile = await loadRunProfile(user.id);
  // only the first number for a run can move the pace, a correction can't
  const next = log.avg_hr == null ? easyPaceEarned({ session: log.session, machine: log.machine, earned: log.notes === EARNED, avgHr }, profile) : null;
  if (next != null) {
    const { error: paceError } = await supabase.from("profiles").update({ easy_pace_s: next }).eq("id", user.id);
    if (paceError) throw new Error(paceError.message);
    return `Easy all the way through, so your easy pace moves up to ${kmhOf(next)} km/h.`;
  }
  if (log.machine === "runwalk" && log.session === "long" && log.avg_hr == null) {
    const line = easyEarnsAt(profile.maxHr);
    return avgHr > line ? `Easy stays at ${kmhOf(profile.easyPaceS)} km/h. It moves up when a full long run averages ${line} or less.` : "Saved.";
  }
  return "Saved.";
}

export async function deleteCardio(id: string) {
  const parsed = z.string().uuid().parse(id);
  const supabase = await createClient();
  const { error } = await supabase.from("cardio_logs").delete().eq("id", parsed);
  if (error) throw new Error(error.message);
  revalidatePath("/");
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  sessionId: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
});

// a workout you did, kept as one of your own days: the exercises in the
// order you did them, sets as many as you logged, reps as you did them.
// templates live in a plan called Templates, one day each, so they start
// and log like any other day.
export async function saveSessionAsTemplate(input: z.input<typeof schema>) {
  const { sessionId, name } = schema.parse(input);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("not signed in");

  const { data: sets } = await supabase
    .from("session_sets")
    .select("exercise_id, set_number, reps, is_warmup, logged_at")
    .eq("session_id", sessionId)
    .order("logged_at", { ascending: true });
  const working = (sets ?? []).filter((s) => !s.is_warmup);
  if (working.length === 0) throw new Error("nothing logged yet");

  // find or make the Templates plan and its one week
  let { data: plan } = await supabase.from("workout_plans").select("id").eq("owner_id", user.id).ilike("name", "templates").maybeSingle();
  if (!plan) {
    const { data: made, error } = await supabase
      .from("workout_plans")
      .insert({ owner_id: user.id, name: "Templates", description: "Your own saved workouts", is_public: false })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    plan = made;
  }
  let { data: week } = await supabase.from("plan_weeks").select("id").eq("plan_id", plan.id).order("week_number").limit(1).maybeSingle();
  if (!week) {
    const { data: made, error } = await supabase.from("plan_weeks").insert({ plan_id: plan.id, week_number: 1, name: "Templates" }).select("id").single();
    if (error) throw new Error(error.message);
    week = made;
  }
  const { data: existing } = await supabase.from("plan_days").select("day_number").eq("week_id", week.id);
  const dayNumber = Math.max(0, ...(existing ?? []).map((d) => d.day_number)) + 1;
  const { data: day, error: dayErr } = await supabase
    .from("plan_days")
    .insert({ week_id: week.id, day_number: dayNumber, name })
    .select("id")
    .single();
  if (dayErr) throw new Error(dayErr.message);

  const order: string[] = [];
  const byExercise = new Map<string, number[]>();
  for (const s of working) {
    if (!byExercise.has(s.exercise_id)) {
      byExercise.set(s.exercise_id, []);
      order.push(s.exercise_id);
    }
    byExercise.get(s.exercise_id)!.push(s.reps);
  }
  const rows = order.map((exerciseId, i) => {
    const reps = byExercise.get(exerciseId)!;
    const lo = Math.min(...reps);
    const hi = Math.max(...reps);
    return {
      day_id: day.id,
      exercise_id: exerciseId,
      order_index: i,
      prescribed_sets: reps.length,
      prescribed_reps: lo === hi ? String(lo) : `${lo}-${hi}`,
      rest_seconds: 60,
      notes: null,
    };
  });
  const { error } = await supabase.from("plan_day_exercises").insert(rows);
  if (error) throw new Error(error.message);
  revalidatePath("/");
  revalidatePath(`/log/${sessionId}`);
  return { dayId: day.id as string };
}

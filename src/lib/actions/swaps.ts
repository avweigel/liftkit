"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const swapSchema = z.object({
  sessionId: z.string().uuid(),
  planDayExerciseId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  updatePlan: z.boolean().default(false),
});

const undoSchema = z.object({
  sessionId: z.string().uuid(),
  planDayExerciseId: z.string().uuid(),
});

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("not signed in");
  return supabase;
}

// a swap is for this workout unless you ask to change the plan. a plan
// change needs no swap record: the plan itself now says the new exercise.
export async function swapExercise(input: unknown) {
  const { sessionId, planDayExerciseId, exerciseId, updatePlan } = swapSchema.parse(input);
  const supabase = await requireUser();

  if (updatePlan) {
    // the old row's shape (a timed hold, a distance, a steps script) was
    // written for the old exercise. a swap to a plain lift keeps the sets
    // and gets a reps number, with the old note dropped
    const { data: old } = await supabase.from("plan_day_exercises").select("prescribed_reps, notes").eq("id", planDayExerciseId).maybeSingle();
    const { data: ex } = await supabase.from("exercises").select("name").eq("id", exerciseId).maybeSingle();
    const patch: { exercise_id: string; prescribed_reps?: string; notes?: string | null } = { exercise_id: exerciseId };
    if (old && !looksLikeHold(ex?.name ?? "") && shapeIsNotReps(old.prescribed_reps)) {
      patch.prescribed_reps = "10";
      const code = (old.notes ?? "").match(/^\s*\[[A-Z]\d+\]/)?.[0] ?? "";
      patch.notes = code ? `${code} Swapped in. Set your own reps` : null;
    }
    const { error } = await supabase.from("plan_day_exercises").update(patch).eq("id", planDayExerciseId);
    if (error) throw new Error(error.message);
    await supabase
      .from("session_swaps")
      .delete()
      .eq("session_id", sessionId)
      .eq("plan_day_exercise_id", planDayExerciseId);
  } else {
    const { error } = await supabase.from("session_swaps").upsert(
      {
        session_id: sessionId,
        plan_day_exercise_id: planDayExerciseId,
        exercise_id: exerciseId,
      },
      { onConflict: "session_id,plan_day_exercise_id" },
    );
    if (error) throw new Error(error.message);
  }
  revalidatePath(`/log/${sessionId}`);
}

export async function undoSwap(input: unknown) {
  const { sessionId, planDayExerciseId } = undoSchema.parse(input);
  const supabase = await requireUser();
  const { error } = await supabase
    .from("session_swaps")
    .delete()
    .eq("session_id", sessionId)
    .eq("plan_day_exercise_id", planDayExerciseId);
  if (error) throw new Error(error.message);
  revalidatePath(`/log/${sessionId}`);
}

function looksLikeHold(name: string): boolean {
  return /\b(hold|plank|lever|hang|l-sit|sit|bridge|support|iso|carry|march|walk)\b/i.test(name);
}

function shapeIsNotReps(reps: string): boolean {
  return /\b(s|sec|secs|seconds|min|mins|minutes|m|km|breaths|steps)\b/i.test(reps);
}

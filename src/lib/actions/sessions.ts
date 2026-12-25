"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isCluster, nextClusterTargets, targetsOf } from "@/lib/program/clusters";
import { convert, type Unit } from "@/lib/display/units-core";
import { setInputSchema } from "@/lib/schemas/session";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("not signed in");
  return { supabase, user };
}

export async function startSession(
  planDayId: string | null,
  startedAtIso?: string,
) {
  const { supabase, user } = await requireUser();
  const started = coerceIso(startedAtIso) ?? new Date().toISOString();
  const { data: session, error } = await supabase
    .from("workout_sessions")
    .insert({
      user_id: user.id,
      plan_day_id: planDayId,
      started_at: started,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  revalidatePath("/");
  redirect(`/log/${session.id}`);
}

export async function finishSession(sessionId: string, notes?: string) {
  const { supabase } = await requireUser();
  const trimmed = (notes ?? "").trim();
  await advanceClusters(supabase, sessionId);
  const { error } = await supabase
    .from("workout_sessions")
    .update({
      finished_at: new Date().toISOString(),
      notes: trimmed.length > 0 ? trimmed : null,
    })
    .eq("id", sessionId);
  if (error) throw new Error(error.message);
  revalidatePath("/");
  revalidatePath(`/log/${sessionId}`);
  redirect("/");
}

export async function updateSession(
  sessionId: string,
  patch: {
    started_at?: string | null;
    finished_at?: string | null;
    notes?: string | null;
  },
) {
  const { supabase } = await requireUser();
  const update: Record<string, string | null> = {};
  if ("started_at" in patch) {
    const iso = coerceIso(patch.started_at ?? undefined);
    if (!iso) throw new Error("invalid start time");
    update.started_at = iso;
  }
  if ("finished_at" in patch) {
    update.finished_at = patch.finished_at
      ? coerceIso(patch.finished_at) ?? null
      : null;
  }
  if ("notes" in patch) {
    const trimmed = (patch.notes ?? "").trim();
    update.notes = trimmed.length > 0 ? trimmed : null;
  }
  if (Object.keys(update).length === 0) return;
  const { error } = await supabase
    .from("workout_sessions")
    .update(update)
    .eq("id", sessionId);
  if (error) throw new Error(error.message);
  revalidatePath(`/log/${sessionId}`);
  revalidatePath("/");
}

export async function upsertSessionSet(
  sessionId: string,
  setId: string | null,
  input: unknown,
) {
  const parsed = setInputSchema.parse(input);
  const { supabase } = await requireUser();

  if (setId) {
    const { error } = await supabase
      .from("session_sets")
      .update({
        weight: parsed.weight ?? null,
        reps: parsed.reps,
        rpe: parsed.rpe ?? null,
        is_warmup: parsed.is_warmup,
        notes: parsed.notes ?? null,
      })
      .eq("id", setId);
    if (error) throw new Error(error.message);
    revalidatePath(`/log/${sessionId}`);
    return { id: setId };
  }

  const { data, error } = await supabase
    .from("session_sets")
    .insert({
      session_id: sessionId,
      exercise_id: parsed.exercise_id,
      set_number: parsed.set_number,
      weight: parsed.weight ?? null,
      reps: parsed.reps,
      rpe: parsed.rpe ?? null,
      is_warmup: parsed.is_warmup,
      notes: parsed.notes ?? null,
      side: parsed.side ?? null,
      logged_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  revalidatePath(`/log/${sessionId}`);
  return { id: data.id };
}

export async function deleteSessionSet(sessionId: string, setId: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("session_sets")
    .delete()
    .eq("id", setId);
  if (error) throw new Error(error.message);
  revalidatePath(`/log/${sessionId}`);
}

export async function deleteSession(sessionId: string) {
  const { supabase } = await requireUser();
  const { error: setsErr } = await supabase
    .from("session_sets")
    .delete()
    .eq("session_id", sessionId);
  if (setsErr) throw new Error(setsErr.message);
  const { error } = await supabase
    .from("workout_sessions")
    .delete()
    .eq("id", sessionId);
  if (error) throw new Error(error.message);
  revalidatePath("/");
  redirect("/");
}

export async function reopenSession(sessionId: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("workout_sessions")
    .update({ finished_at: null })
    .eq("id", sessionId);
  if (error) throw new Error(error.message);
  revalidatePath("/");
  revalidatePath(`/log/${sessionId}`);
}

function coerceIso(v: string | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

// the cluster lifts write their next prescription back to the plan when
// the workout is finished, so the next session asks for what was earned
async function advanceClusters(supabase: Awaited<ReturnType<typeof createClient>>, sessionId: string) {
  const { data: session } = await supabase.from("workout_sessions").select("plan_day_id, user_id").eq("id", sessionId).maybeSingle();
  if (!session?.plan_day_id) return;
  // plan weights are stored in the profile's unit, the step is in kg
  const { data: profile } = await supabase.from("profiles").select("units").eq("id", session.user_id).maybeSingle();
  const base: Unit = profile?.units === "kg" ? "kg" : "lb";
  const { data: rows } = await supabase
    .from("plan_day_exercises")
    .select("id, exercise_id, prescribed_sets, prescribed_reps, prescribed_weight, notes")
    .eq("day_id", session.plan_day_id);
  const clusters = (rows ?? []).filter((r) => isCluster(r.notes));
  if (clusters.length === 0) return;
  const { data: sets } = await supabase
    .from("session_sets")
    .select("exercise_id, reps, is_warmup, logged_at")
    .eq("session_id", sessionId)
    .eq("is_warmup", false)
    .order("logged_at", { ascending: true });
  for (const row of clusters) {
    const logged = (sets ?? []).filter((s) => s.exercise_id === row.exercise_id).map((s) => s.reps);
    if (logged.length === 0) continue;
    const targets = targetsOf(row.prescribed_sets, row.prescribed_reps);
    const out = nextClusterTargets(targets, logged);
    if (out.kind === "hold") continue;
    const weight = out.kind === "load" ? Number(row.prescribed_weight ?? 0) + convert(out.addKg, "kg", base) : row.prescribed_weight;
    await supabase
      .from("plan_day_exercises")
      .update({ prescribed_sets: out.targets.length, prescribed_reps: out.targets.join(", "), prescribed_weight: weight })
      .eq("id", row.id);
  }
}

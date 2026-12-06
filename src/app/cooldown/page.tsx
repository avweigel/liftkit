import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { RoutineScreen } from "@/components/routines/routine-screen";
import { routineStatus, todayKind } from "@/lib/program/today-kind";
import { localToday } from "@/lib/local-date";
import { runToday } from "@/lib/program/today-kind";

export default async function Page() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ kind, dayName }, status, ran] = await Promise.all([
    todayKind(supabase, user.id),
    routineStatus(supabase, user.id, "cooldown"),
    runToday(supabase, user.id),
  ]);

  return (
    <main className="mx-auto w-full max-w-lg flex-1 space-y-6 px-4 pt-4 pb-tabbar">
      <PageHeader
        back={{ href: "/", label: "Today" }}
        eyebrow={dayName ?? undefined}
        title="Cooldown"
        subtitle="The last thing in the morning, if there's time."
      />
      <RoutineScreen routine="cooldown" kind={kind} dayKey={`day-${localToday().iso}`} status={status} runToday={ran} />
    </main>
  );
}

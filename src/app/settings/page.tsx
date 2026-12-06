import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeControls } from "./theme-controls";
import { UnitControls } from "./unit-controls";
import { RunControls } from "./run-controls";
import { loadRunProfile } from "@/lib/running-data";

export const metadata: Metadata = {
  title: "Settings | LiftKit",
};

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const runProfile = user ? await loadRunProfile(user.id) : null;

  return (
    <main className="mx-auto w-full max-w-lg flex-1 space-y-8 px-4 pt-4 pb-tabbar">
      <PageHeader title="Settings" />

      {user && (
        <section className="space-y-3">
          <SectionTitle>Plans</SectionTitle>
          <Link href="/plans" className="card flex items-center justify-between gap-3 p-4">
            <span>
              <span className="block text-[16px] font-semibold">Your plans</span>
              <span className="block text-[13px] text-(--muted)">Import, edit, or switch the plan you follow</span>
            </span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-(--faint)" aria-hidden>
              <path d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </section>
      )}

      {user && <UnitControls />}

      {runProfile && <RunControls profile={runProfile} />}

      <ThemeControls />

      {user && (
        <section className="space-y-3">
          <SectionTitle>Account</SectionTitle>
          <div className="card space-y-4 p-4">
            <div className="min-w-0">
              <div className="label">Signed in as</div>
              <div className="mt-0.5 truncate text-[16px]">{user.email}</div>
            </div>
            <SignOutButton />
          </div>
        </section>
      )}
    </main>
  );
}

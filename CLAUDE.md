# CLAUDE.md — liftkit

Context for Claude Code when working on this repo. Read this first before making changes.

## What this is

liftkit is a personal workout tracker with plan import from Google Sheets. Initial scope: a handful of users (me + friends/family). Designed to scale to public signup without data-model changes.

## Tech stack

- **Next.js 15+** (App Router). Server Components by default. Use Client Components only when interactivity, state, or browser APIs are needed.
- **TypeScript** strict mode. No `any` unless justified.
- **Tailwind v4** utility-first. No custom CSS files beyond `globals.css`.
- **Supabase** — Postgres, Auth (magic link + Google OAuth), RLS everywhere.
- **Zod** — validate all external input (form data, sheet imports, API routes).
- **React Hook Form** — all forms.
- **Recharts** — progression charts.
- **Papaparse** — CSV parsing for plan imports.
- **lucide-react** — icons.

## Auth

- Magic link email (Supabase `signInWithOtp`) and Google OAuth.
- Both are already configured on the Supabase side. Client IDs/secrets live in Supabase, not in app code.
- Session refresh runs in `middleware.ts`.
- Server components get the user via `createClient()` from `src/lib/supabase/server.ts`.
- Client components use `src/lib/supabase/client.ts`.

## Directory conventions

```
src/
├── app/              # routes (server components default)
├── components/       # app components (shared, not page-specific)
├── lib/
│   ├── supabase/
│   │   ├── client.ts  # browser supabase client
│   │   ├── server.ts  # server components / route handlers
│   │   └── middleware.ts
│   ├── actions/      # server actions
│   ├── display/      # units, weight steps, rep targets, dates
│   ├── program/      # training logic, pure functions: running, belt, progression, warm-ups
│   ├── schemas/      # Zod schemas
│   └── sheets.ts     # Google Sheets CSV parser
└── styles/globals.css
```

## Data model (already deployed in Supabase)

Tables (all have RLS enabled):

- `profiles`: extends `auth.users`. Fields: `id` (uuid, FK to auth.users), `display_name`, `role` (user | admin), `units` (lb | kg, the unit weights are stored in), `measurement` (metric | imperial, what is shown), `active_plan_id`, `day_order`, `max_hr`, `easy_pace_s` (seconds per km), `push_kmh`. Auto-created on signup via trigger.
- `allowlist` — optional email gate. If empty, all signups allowed. If populated, only listed emails can sign up.
- `exercises` — library. Fields: `id`, `owner_id` (null = global), `name`, `slug`, `primary_muscle` (enum), `equipment` (enum), `notes`.
- `workout_plans` — imported programs. Fields: `id`, `owner_id`, `name`, `description`, `source_url`, `is_public` (default false).
- `plan_weeks` — fields: `id`, `plan_id`, `week_number`, `name`.
- `plan_days` — fields: `id`, `week_id`, `day_number`, `name`, `notes`.
- `plan_day_exercises` — fields: `id`, `day_id`, `exercise_id`, `order_index`, `prescribed_sets`, `prescribed_reps` (text, e.g. "6-8"), `prescribed_weight`, `rest_seconds`, `notes`.
- `workout_sessions` — fields: `id`, `user_id`, `plan_day_id` (nullable, null = ad hoc), `started_at`, `finished_at`, `notes`.
- `session_sets`: fields: `id`, `session_id`, `exercise_id`, `set_number`, `weight`, `reps`, `rpe` (nullable 1-10), `is_warmup` (bool), `side` (L | R, null = both), `notes`, `logged_at`.
- `session_extra_exercises`: exercises added to one session only.
- `session_swaps`: a planned exercise replaced for one session.
- `exercise_setups`: seat, pin and box heights, one per user and exercise.
- `day_overrides`: what changed on one date (lift, rest, run, core). Null means as planned.
- `cardio_logs`: runs, walks and machines. Fields: `logged_on`, `session`, `machine`, `minutes`, `km`, `avg_hr`, `hr_end`, `hr_1min`, `hr_2min` (after stopping), `notes` ("earned" when finished as planned), `speeds` (jsonb, `[{s, kmh, incline?}]` in order).
- `routine_logs`: warm-ups, stretches and evening mobility, done or skipped.
- `pain_logs`: a 0 to 3 score per day and context.

`ink_items` shares this Supabase project but belongs to another app. Leave it alone.

Views (read-only):

- `v_exercise_last_performed` — last non-warmup set per user per exercise.
- `v_personal_records` — max weight / volume / reps per user per exercise, warmup excluded.

Enums:

- `user_role`: user | admin
- `muscle_group`: chest, back, shoulders, biceps, triceps, forearms, quads, hamstrings, glutes, calves, core, full_body, other
- `equipment_type`: barbell, dumbbell, machine, cable, bodyweight, kettlebell, band, other

Key design rule: ad hoc workouts are sessions with `plan_day_id = NULL`. Same logging UI, same queries.

60 exercises are already seeded as global (`owner_id = null`).

## RLS rules (already enforced)

- Users only see their own sessions, sets, profiles.
- `workout_plans` visible if `owner_id = auth.uid() OR is_public = true`.
- `exercises` visible if `owner_id IS NULL` (global) or `owner_id = auth.uid()`.
- Plan structure (weeks/days/exercises) inherits visibility from parent plan.
- Admin role bypasses some policies for maintenance.

Don't add service-role-key calls to bypass RLS.

## Plan import flow

`src/app/api/plans/import/route.ts` handles both paste-URL and CSV paste:

1. If URL: extract sheet ID + gid, fetch `.../export?format=csv&gid=<gid>`.
2. Parse CSV with Papaparse.
3. Validate rows against `src/lib/schemas/plan-import.ts` Zod schema.
4. Fuzzy-match exercise names against `exercises` table (slug + Levenshtein, threshold 0.8).
5. Return preview JSON with unmatched exercises flagged.
6. On confirm, insert plan + weeks + days + exercises. Create user-owned exercises for unmatched names.

Required sheet columns: `week, day, day_name, exercise, sets, reps, weight, rest_sec, notes`.

The Google Sheet must be shared as "Anyone with the link can view" for the fetch to work.

## Logging flow

- `/log` shows "Today's workout" if on a plan, plus "Start ad hoc" button.
- Session UI: compact rows, one thumb on mobile. Auto-save on every set.
- "Last time" hint queries `v_exercise_last_performed`.
- Warmup sets excluded from PR calculations and default volume stats.
- Plan notes carry codes the app reads (`src/lib/set-code.ts`). `[A1]` groups supersets, `Extra.` marks an optional row, `Steps:` drives a timer, `Start: 75/60 kg` is the first heavy and lighter weight.
- `prescribed_reps` of "3, 4-5, 4-5, 4-5" means one heavy set, then lighter ones. Both climb on their own (`heavyPlan` in `src/lib/program/progression.ts`).
- Core days come in pairs (Core A and Core A2). `plannedCoreDay` in `src/lib/program/effective.ts` picks which one a date gets.
- Weights are stored in the profile's `units`. Progression works in kg, so convert first.

## Running

- `src/lib/program/running.ts` builds every session and holds the ladders, six week blocks, light weeks and the test run.
- `src/lib/program/belt.ts` works out what the treadmill really did: the plan plus every speed, walk and incline change. Distance and saved speeds both come from it.
- `src/app/cardio/run-screen.tsx` is the full-screen view during a run. Check it at 393 x 660, nothing may overlap or scroll.
- The easy run/walk is never under 6 km (`EASY_MIN_KM` in `running.ts`). The last run stretches so it ends on the number.
- "Keep going to 7 km" adds rounds until the distance comes up (`withMore`, `secondsTo`, `cutAt` in `belt.ts`). The length follows the speed. Not offered on the repeat test.
- A run in progress (clock, changes, 3 min push, distance goal) lives in `localStorage` so a reload doesn't lose it. The finished run goes to `cardio_logs`.

## Writing style (READMEs, docs, UI copy, commit messages)

- No em dashes. Use commas, periods, or parentheses. This is non-negotiable.
- No corporate jargon: no "leverage," "empower," "unlock," "seamless," "robust."
- No AI-tell phrases: no "delve into," "in today's fast-paced world," "it's important to note," "let's explore."
- Direct and human. Active voice. Short sentences.
- Prose, not bullet soup, when explaining things.
- Commit messages: lowercase, imperative mood. "add login page" not "Added login page" or "Feat: Added Login Page."

## What NOT to do

- Don't use the service role key anywhere.
- Don't bypass RLS via service role in Server Components for user queries.
- Don't store session data in `localStorage`. Use Supabase session cookies.
- Don't use `any` to silence type errors. Fix the real issue.
- Don't add a password reset flow. Magic link + Google OAuth only.
- Don't add client-side Supabase admin operations.
- Don't add em dashes to anything you write.
- Don't add comments that just describe what the code does. Comments explain why, not what.
- Don't invent features not in the spec. Ask first.

# LiftKit

A workout tracker built for a phone at 5 am. It runs your training plan, logs every set with one thumb, and shows how your lifts move over time.

Live at **[liftkit-av.vercel.app](https://liftkit-av.vercel.app)**.

## What it does

**Today.** The home screen lays out one morning in order: warm-up, lift, run, core and a stretch, with an optional mobility flow for the evening. Any piece can be swapped, skipped or moved. The Week tab shows all seven days, and each day has its own page.

**Logging.** Exercises are grouped by superset, and "last time" hints come from your own history. Every set saves as you go. Weight steps match the equipment: real dumbbell and kettlebell sizes, plate pairs on a bar, pins on a machine. One-sided moves log each side, so a weak side shows up in the numbers. The app says when a weight should go up, stay, or come down after time off. Main lifts can have one heavy set and lighter ones after it, each moving up on its own. Extra work for a morning with more time sits at the end, off by default.

**Running.** A weekly run plan in six week blocks: intervals, hill sprints or strides, a long run, an easy run and optional hill walks. Each run has its own ladder and moves up only when you finish it as planned. During a run the phone becomes one big screen with speed, time left and expected distance. Speed and incline changes are saved with the run. A test run every six weeks and average heart rate show whether you're getting fitter.

**Plans.** Import a program from a Google Sheet (shared as "anyone with the link can view") or paste CSV. Exercise names are matched against your library, and anything new is created for you. Ad hoc workouts use the same logger with no plan attached.

**Progress.** Personal records and history for each exercise, with warm-up sets left out, plus heart rate over time on easy runs.

## Running it locally

You need Node 20 or newer and a Supabase project with the LiftKit schema.

```bash
npm install
npm run dev
```

Create `.env.local` first with:

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
APP_TIME_ZONE=Europe/Stockholm   # optional, used for "today"
```

Sign-in is a magic link or Google, both set up in Supabase. There is no password flow.

## How it's built

Next.js (App Router, server components first), TypeScript, Tailwind v4, and Supabase for Postgres and auth. Row-level security is on for every table, and the app never uses the service role key. Zod checks all input, and Recharts draws the charts.

Workouts that aren't part of a plan are just sessions with no plan day, so one set of queries covers both.

Read `CLAUDE.md` for the data model and conventions, and `DESIGN.md` before touching the UI.

## Deploying

Every push to `main` deploys to Vercel.

# FlagPilot AI: release mission control

An AI agent plans a feature release, a human clears it, Flagsmith executes it, and a risk monitor aborts it when payments fail.
Loop: **Plan, Clear, Verify, Abort**. Nothing touches Flagsmith without a human hold-to-clear.

## Run (3 steps)
1. `npm install`
2. `cp .env.example .env` (keys khali = DRY RUN simulation, chalane ke liye keys zaruri nahi)
3. `npm start` then open http://localhost:4000

`npm run e2e` (server chalte hue, doosre terminal me) backend ke 10 checks chalata hai.

## Go live with Flagsmith
Fill `FLAGSMITH_ADMIN_KEY` (Organisation settings, API keys), `FLAGSMITH_PROJECT_ID`, `FLAGSMITH_ENV_KEY`.
Keep change-request workflows OFF in that environment. If a rollout fails, open `/api/debug/state/new_checkout` and check the raw feature state.
Optional: `GEMINI_API_KEY` (AI planner), Supabase keys plus `schema.sql` (persistent audit log).

## Deploy
Single service on Render: build `npm install`, start `npm start`, add the env vars. The server also serves the UI.

## Demo (2 min)
Create plan, hold to clear, start traffic, inject bug, MAYDAY appears, hold to abort, show the flag OFF in the Flagsmith dashboard.

# Anteroom frontend

Next.js port of the interview console, exported as static HTML/JS and
served by the FastAPI backend (same-origin, no separate deployment).
Same ledger/blueprint visual design as before, plus a Rive-animated
interviewer avatar on the interview screen.

## Structure

```
src/
  app/
    layout.tsx       -- fonts (Fraunces / IBM Plex Sans / IBM Plex Mono via <link>), metadata
    page.tsx          -- screen state machine: auth -> setup -> interview -> report
    globals.css        -- ported design tokens + component styles
  components/
    Topbar.tsx
    AuthScreen.tsx      -- email/password + Google OAuth
    SetupScreen.tsx     -- topic input, difficulty/count chips
    InterviewScreen.tsx -- question card, waveform, Rive avatar, feedback stamp
    ReportScreen.tsx
    RiveAvatar.tsx       -- the interviewer avatar, see below
  lib/
    api.ts             -- typed fetch wrapper for every FastAPI endpoint
    types.ts
    parseReport.ts      -- parses the backend's markdown-ish report string
public/
  nexus_interview.riv  -- YOU ADD THIS (see below) -- not included in the repo
```

## Wiring up the Rive avatar

`src/components/RiveAvatar.tsx` expects an exported `.riv` file at
`public/nexus_interview.riv`. Until your Rive Education Plan is approved
and you export the file, the avatar frame renders empty with a fallback
message -- everything else in the app works fine without it.

Once you have the export:

1. Drop it at `frontend/public/nexus_interview.riv`.
2. Open `RiveAvatar.tsx` and check three constants match your actual Rive
   file:
   - `STATE_MACHINE_NAME` -- must match the state machine name exactly
     (check the Rive editor's State Machine panel).
   - `AVATAR_INPUT` -- the name of the Number/Enum input on that state
     machine that drives the avatar's mood.
   - `STATE_TO_NUMBER` -- maps this app's `AvatarState` ("idle",
     "listening", "thinking", "happy", "concerned") to whatever numeric
     values you assigned those states to in the Rive editor.
3. If you built separate boolean triggers instead of one Number input
   (e.g. `isListening`, `isThinking`), swap the single
   `useStateMachineInput` call for one per trigger, fired from the
   `useEffect` based on the `state` prop.

`InterviewScreen.tsx` already drives `avatarState` through the interview
flow: `idle` while a question is fresh, `listening` while waiting on an
answer, `thinking` while the answer is being scored, and `happy` /
`concerned` once feedback comes back (score >= 6 vs below).

## Local development

```bash
npm install
npm run dev
```

This proxies nothing -- in dev mode, API calls from `src/lib/api.ts` hit
`""` (same-origin), so you'll get `fetch` failures unless the FastAPI
backend is *also* running on the same origin. Easiest local setup:
run `npm run build` once, then run the FastAPI backend (which serves
`app/static`, i.e. this app's build output) and browse to
`http://localhost:8000`. Iterating on frontend-only changes is faster
with `npm run dev` on `http://localhost:3000` plus a temporary CORS
allowance on the backend, if you want that -- not set up by default here
since production doesn't need it (same-origin).

## Building

```bash
npm run build
```

Static export lands in `out/`. The repo's root `Dockerfile` already
handles this as a build stage and copies `out/` into `app/static/` for
you -- you don't need to run this manually before deploying.

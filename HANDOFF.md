# Handoff: Stan CONNECT UI revamp

Read this, then `UI_REVAMP.md` and `docs/ui-revamp/` (before/after screenshots).

## Where things are

- Repo: `github.com/adamhjouj/HackAI-Toronto`. All revamp work is on branch `ui-revamp`. Never push to `main` for this work.
- Two checkouts on Adam's Mac, same repo: `/Users/adam/HackAI-Toronto` and `/Users/adam/stanconnect`. **The phone loads JS from Metro running in `~/stanconnect`** (port 8081), so that checkout must be on `ui-revamp` and pulled for changes to show.
- Adam's Mac has no Xcode and no simulator. The only machine that can see the app is Leon's Mac, paired in Orca as the environment `leons mac for xcode`. Repo there: `/Users/leonsilicon/Developer/github/leonsilicon/stanconnect`; the redesign worktree is `/Users/leonsilicon/orca/workspaces/stanconnect/ui-redesign`. It is low on disk (about 2 GB free).
- `EXPO_PUBLIC_PREVIEW=1` opens the app on made-up data with no sign-in.

## What has been done

1. First pass (blind, from Adam's Mac): colour tokens in `src/ui/theme.ts` and `src/native/global.css`, shared kit (`src/ui/Kit.native.tsx`, `Content.native.tsx`, `Shell.native.tsx`, `nativeMotion.ts`), real Stanley mascot in `src/circle/Stanley.tsx`, sparkle icons removed. Visually almost identical to before.
2. Second pass (agent on Leon's Mac, with the simulator): real redesign of the Groups tab, group sheet, leaderboard, Meet tab, player card, onboarding, circle pages, Meet reveal, globe and sign-in sheet. Pushed to `origin/ui-revamp` (head `d33adad`).

## Open right now

- Adam has not yet seen the second pass on his phone. Metro in `~/stanconnect` reports "No apps connected". He needs to reopen the dev build on the same Wi-Fi, or enter `http://192.168.8.111:8081` in the dev launcher. A red error at `MemberTabs.tsx:344` in the Metro window is stale (from before the pull).
- A duplicate Metro (mprocs, asking to use port 8082) should be closed.
- Nobody has reviewed the second pass against the brief on a real device.

## The brief (Adam's words)

"A clean seamless stan style ios app, with smooth anims, proper colours, engaging ux, a 10/10 experience." "Audit every section against AI slop and make it look UNIQUE, clean like real production apps, stan themed, aesthetic."

Direction: one accent (Stan indigo `#4f56f6`), one ink (`#191635`), quiet neutral surfaces; richness in the globe, holo player card and Meet reveal; Stanley's real face marks his work; PlusJakartaSans 800 for display. iOS conventions: system nav bars, native sheets, hairlines, skeletons not spinners, no sparkle icons, no staggered list entrances, respect Reduce Motion.

## Rules

- JS/TS only: no new native modules or native config, because the phone runs an existing dev build.
- Leave `src/web` alone. Native screens are `.native.tsx` files plus `src/circle`, `src/creator-map`, `src/native`.
- Checks: `bun run typecheck`, `bun run lint`, `bun test src`. Known failures to ignore: Cloudflare import errors under `server/`, and `src/creator-map/globe.test.ts:106`.
- Commit small, push to `ui-revamp`.

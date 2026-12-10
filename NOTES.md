# Little Town notes

**Start here**, then `PLAN.md` (the design) and `docs/CONTRACTS.md` (how the parts fit).

## How the work is run
The user asked (Dec 10, 2026) for a boss-and-helpers way of working: the main session plans,
writes narrow briefs, runs helper agents in parallel and checks every result (renders against
`art/concept/`, tests, phone-size screenshots) before accepting it. Helpers never commit.

## Round 1 (Dec 10, 2026) — in progress
Four jobs in parallel: the game engine (`src/`), the people (`blender/people/`), Baxter
(`blender/baxter/`), the house (`blender/house/`). Results and build commands are added here
when each is accepted.

## Setup in a fresh cloud session
```
bash ../gobble-kitchen/scripts/setup-blender.sh   # Blender 4.2 LTS -> blender42
```

# Little Town notes

**Start here**, then `PLAN.md` (the design) and `docs/CONTRACTS.md` (how the parts fit).

## How the work is run
The user asked (Dec 10, 2026) for a boss-and-helpers way of working: the main session plans,
writes narrow briefs, runs helper agents in parallel and checks every result (renders against
`art/concept/`, tests, phone-size screenshots) before accepting it. Helpers never commit.

## Round 1 (Dec 10, 2026) — in progress
Five jobs in parallel: the game engine (`src/`), **Arianna and Lilah as new models from the
concept sheet, built by a Fable 5.2 helper in explicit passes** (`blender/people/heroes/`,
the user's request: not the tennis game's model, and Fable for the main characters), the
shared skeleton + clips + Mom, Dad, Gumdrop (`blender/people/`, Opus), Baxter
(`blender/baxter/`), the house (`blender/house/`). Results and build commands are added here
when each is accepted.

## Setup in a fresh cloud session
```
bash ../gobble-kitchen/scripts/setup-blender.sh   # Blender 4.2 LTS -> blender42
```

## Build diary (the user's request, Dec 10, 2026)
A standalone page that shows the build as a time-lapse and is where the user reviews and
suggests changes: **https://claude.ai/artifact/WtpEJaR13CuTGzDiYGfN2Y** (private artifact,
slug `f2150f3d-ebe9-4c7a-8b76-ed61e5d7adcd`). The user also wants the screenshots sent in the
chat as each piece completes.
- Source: `diary/` (`diary.json` = entries, status cards, questions; `template.html`;
  `diary.py`; `img/` = snapshots; `models/*.json` = GLBs as base64, because the host serves no
  `.glb`). `index.html` is generated.
- Add an entry: `python3 diary/diary.py add --stream <plan|heroes|family|baxter|house|engine>
  --kind <idea|decision|render|screenshot|check|milestone> --title "..." --text "..."
  --img "path::caption::lapse-subject"`. Pictures with the same lapse subject (arianna, lilah,
  baxter, house, living, ...) form that subject's flipbook. Add a 3D model:
  `python3 diary/diary.py model <name> "Label" "note"`.
- Republish with the artifact tool `publish_files` (slug above, `base_version` from
  `get_artifact`), sending `index.html` plus only the new or changed files.
- Update the status cards and "Questions for you" by editing `diary.json`, then
  `python3 diary/diary.py build`.
- The user can comment on the page and send the comment to Claude; read with `read_comments`.

#!/usr/bin/env bash
# Polish round 2 (the outdoor ground): the four in-game player views, from a real build, named like
# the BEFORE / AFTER ZIP. The pictures come from the game's own screenshot runs (the full-day flow test
# and the home tour), so the moments and cameras are the game's.
#   blender/polish/ground_gameshots.sh <out dir> [TAG]        (TAG: BEFORE or AFTER, default BEFORE)
# About 3 minutes (build, home tour, full-day run).
set -euo pipefail
OUT=$(realpath -m "$1"); TAG=${2:-BEFORE}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=$(mktemp -d)
mkdir -p "$OUT"
cd "$ROOT"
npx vite build --outDir "$WORK/dist" --emptyOutDir > "$WORK/build.log" 2>&1
node tools/optimize-models.mjs --dir "$WORK/dist/models" >> "$WORK/build.log" 2>&1
node tools/shot.mjs "$WORK/home" --dist "$WORK/dist" > "$WORK/home.log" 2>&1
node tools/tests/flow.mjs --dist "$WORK/dist" --shots "$WORK/flow" > "$WORK/flow.log" 2>&1 || echo "flow test reported a failure (see $WORK/flow.log); the pictures are still taken"
cp "$WORK/flow/36-arrived-dojo.png"      "$OUT/Streets_01_Gameplay_DojoBay_$TAG.png"
cp "$WORK/flow/59-arrived-park-tree.png" "$OUT/Streets_02_Gameplay_ParkCrossing_$TAG.png"
cp "$WORK/flow/51-park-fetch.png"        "$OUT/Grass_01_Gameplay_ParkFetch_$TAG.png"
cp "$WORK/home/10-room-yard.png"         "$OUT/Grass_02_Gameplay_HomeYard_$TAG.png"
echo "in-game views in $OUT (logs in $WORK)"

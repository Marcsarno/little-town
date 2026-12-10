#!/bin/bash
# Rebuilds a hero from nothing: meshes, colour + AO, rig, every clip, export to
# public/models/<who>.glb + .json, the review pictures and the validation numbers.
#   blender/people/heroes/rebuild.sh arianna      (about 5 minutes on 2 threads)
#   blender/people/heroes/rebuild.sh both         (every hero module in this folder: arianna, lilah)
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
WHO="${1:-arianna}"
[ "$WHO" = both ] && WHO="arianna lilah"
cd "$REPO"
for w in $WHO; do
  [ -f "$HERE/$w.py" ] || { echo "no $HERE/$w.py: skipped"; continue; }
  nice -n 10 blender42 -b --factory-startup -t 2 -P "$HERE/make_hero.py" -- "$w" | grep -E "REPORT|WARNING|Error|Traceback" || true
  python3 "$HERE/pictures.py" "$w"
  python3 "$HERE/validate_glb.py" "public/models/$w.glb"
done

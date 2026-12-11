#!/bin/bash
# Rebuilds Djadju from nothing: meshes, colour + AO, rig, every clip, export to
# public/models/djadju.glb + .json, then the review pictures and the validation numbers.
#   blender/people/djadju/rebuild.sh            (about 5 minutes on 2 threads)
#   blender/people/djadju/rebuild.sh fast       (reuse the meshes of the last build: colour, rig and clips only)
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
cd "$REPO"
[ "$1" = fast ] && export DJADJU_CACHE=1
nice -n 10 blender42 -b --factory-startup -t 2 -P "$HERE/make.py" | grep -E "REPORT|WARNING|Error|Traceback" || true
[ "$1" = nopics ] || [ "$2" = nopics ] || python3 "$HERE/pictures.py" final
python3 "$HERE/validate_glb.py" public/models/djadju.glb | head -40

"""Build the jiu-jitsu gym headless (spec: docs/places/dojo.md):
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/places/dojo/build.py -- [--no-preview] [--renders plan,overview,...]
Writes public/models/dojo.glb + dojo.json, art/review/places/dojo/{checks.txt, *.png, glb_stats.json}."""
import os
import sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)
from lib import runner  # noqa: E402
import dojo  # noqa: E402
runner.run('dojo', dojo)

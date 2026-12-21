"""Polish round 3, passes 3 and 4: real clothing pieces on top of pass 2 (blender/polish/README.md, round 3 passes 3-4).

    python3 blender/polish/pass3.py [--only mom,dad] [--keep DIR]

Per person: pass 2 (family_polish.py) is made again in a scratch folder, so a graft never lands on a graft;
the person's builder meshes its new pieces (clothes_parts.py, from polish_parts() in the builder's shape file);
graft.py adds them to the pass-2 model and writes public/models/polish/<name>.glb, with the pass-2 sidecar
json. The shipped models in public/models are only read. --keep keeps the scratch files there."""
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.join(ROOT, "blender", "polish")
BLENDER = shutil.which("blender42") or shutil.which("blender")
WHO = {"arianna": "arianna", "mom": "yola", "dad": "marc", "djadju": "djadju",            # game name -> builder (clothes_parts.py BUILDERS)
       "lilah": "lilah", "baxter": "baxter"}                                                 # (pass 4: Lilah's buttons and stitching, Baxter's ruff and toes)


def run(cmd):
    print("$", " ".join(cmd), flush=True)
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    keep = [ln for ln in r.stdout.splitlines() if ln.startswith(("PART", "WROTE", "frame", "flatten", "  ")) or "verts" in ln]
    print("\n".join(keep))
    if r.returncode:
        print(r.stdout[-3000:], r.stderr[-3000:])
        raise SystemExit("failed: %s" % " ".join(cmd))


def main():
    a = sys.argv[1:]
    only = a[a.index("--only") + 1].split(",") if "--only" in a else list(WHO)
    keep = a[a.index("--keep") + 1] if "--keep" in a else None
    tmp = keep or tempfile.mkdtemp(prefix="pass3_")
    os.makedirs(tmp, exist_ok=True)
    base = os.path.join(tmp, "base")
    run([sys.executable, os.path.join(HERE, "family_polish.py"), "--only", ",".join(only), "--out", base])
    out = os.path.join(ROOT, "public", "models", "polish")
    report = {}
    for name in only:
        parts = os.path.join(tmp, name + "_parts.npz")
        run([BLENDER, "-b", "--factory-startup", "-t", "4", "-P", os.path.join(HERE, "clothes_parts.py"), "--",
             WHO[name], parts, "--glb", os.path.join(base, name + ".glb")])
        rep = os.path.join(tmp, name + "_graft.json")
        run([sys.executable, "-I", os.path.join(HERE, "graft.py"), parts, os.path.join(base, name + ".glb"),
             os.path.join(out, name + ".glb"), "--report", rep])
        shutil.copy(os.path.join(base, name + ".json"), os.path.join(out, name + ".json"))
        report[name] = json.load(open(rep))
    path = os.path.join(out, "pass3_report.json")
    old = json.load(open(path)) if os.path.exists(path) else {}
    old.update(report)
    json.dump(old, open(path, "w"), indent=1)
    if not keep:
        shutil.rmtree(tmp)


main()

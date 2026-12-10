#!/usr/bin/env python3
"""Little Town build diary: a standalone page that shows the build as a time-lapse.

  python3 diary/diary.py add --stream baxter --kind render --title "..." --text "..." [--text "..."]
        [--list "a" --list "b"] [--img PATH::caption::lapse-subject ...] [--at 2026-12-10T17:06:00Z]
  python3 diary/diary.py model NAME "Label" "note"    # copy public/models/NAME.glb into the diary
  python3 diary/diary.py build                         # diary.json + template.html -> index.html

Pictures are copied (snapshotted) into diary/img/ at add time, because the review renders
in art/review/ are overwritten by later passes. The whole diary/ folder is the site:
index.html, img/, models/. diary.json is the source of truth; edit it by hand for streams,
asks and wording.
"""
import argparse
import base64
import datetime
import json
import pathlib
import re
import sys

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
DATA = HERE / "diary.json"
MAX_SIDE = 1800


def load():
    return json.loads(DATA.read_text())


def save(d):
    d["updated"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    DATA.write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n")


def build(d=None):
    d = d or load()
    html = (HERE / "template.html").read_text()
    blob = json.dumps(d, ensure_ascii=False).replace("</", "<\\/")
    (HERE / "index.html").write_text(html.replace("/*DATA*/", blob))
    print(f"built index.html: {len(d['entries'])} entries, {sum(len(e.get('images', [])) for e in d['entries'])} pictures")


def add(a):
    d = load()
    n = len(d["entries"]) + 1
    if a.stream not in {s["id"] for s in d["streams"]}:
        sys.exit(f"unknown stream {a.stream}")
    slug = re.sub(r"[^a-z0-9]+", "-", a.title.lower()).strip("-")[:32]
    images = []
    for k, spec in enumerate(a.img or []):
        parts = spec.split("::")
        src = pathlib.Path(parts[0])
        im = Image.open(src).convert("RGB")
        im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
        name = f"{n:03d}-{slug}-{k + 1}.jpg"
        (HERE / "img").mkdir(exist_ok=True)
        im.save(HERE / "img" / name, quality=86, optimize=True)
        entry = {"src": f"img/{name}", "w": im.width, "h": im.height}
        if len(parts) > 1 and parts[1]:
            entry["caption"] = parts[1]
        if len(parts) > 2 and parts[2]:
            entry["lapse"] = parts[2]
        images.append(entry)
    e = {"n": n, "at": a.at or datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
         "stream": a.stream, "kind": a.kind, "title": a.title, "text": a.text or []}
    if a.list:
        e["list"] = a.list
    if images:
        e["images"] = images
    d["entries"].append(e)
    save(d)
    build(d)
    print(f"added #{n}: {a.title}")


def model(a):
    d = load()
    src = HERE.parent / "public" / "models" / f"{a.name}.glb"
    (HERE / "models").mkdir(exist_ok=True)
    # the artifact host serves no .glb files, so the model travels as base64 inside a .json file
    (HERE / "models" / f"{a.name}.json").write_text(json.dumps({"glb": base64.b64encode(src.read_bytes()).decode()}))
    d["models"] = [m for m in d["models"] if m["id"] != a.name] + [
        {"id": a.name, "name": a.label, "note": a.note, "src": f"models/{a.name}.json"}]
    save(d)
    build(d)
    print(f"model {a.name}: {src.stat().st_size // 1024} KB")


p = argparse.ArgumentParser()
sub = p.add_subparsers(dest="cmd", required=True)
pa = sub.add_parser("add")
pa.add_argument("--stream", required=True)
pa.add_argument("--kind", default="render", choices=["idea", "decision", "render", "screenshot", "check", "milestone"])
pa.add_argument("--title", required=True)
pa.add_argument("--text", action="append")
pa.add_argument("--list", action="append")
pa.add_argument("--img", action="append")
pa.add_argument("--at")
pm = sub.add_parser("model")
pm.add_argument("name")
pm.add_argument("label")
pm.add_argument("note")
sub.add_parser("build")
args = p.parse_args()
{"add": add, "model": model, "build": lambda a: build()}[args.cmd](args)

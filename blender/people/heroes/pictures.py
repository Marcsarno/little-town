"""Final review pictures of a hero, all drawn by three.js from the exported GLB with the
game's light, tone mapping and (for the game-camera picture) camera.

    python3 blender/people/heroes/pictures.py arianna [--only vs,head,clips,gamecam,sisters]

Writes into art/review/people/: <who>_vs_concept.png, <who>_head_vs_concept.png,
<who>_clips.png, <who>_gamecam.png, and sisters.png when both girls' GLBs exist."""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import compare as C  # noqa: E402

OUT = os.path.join(REPO, "art", "review", "people")
MODELS = os.path.join(REPO, "public", "models")
TMP = os.path.join(C.SCRATCH, "out")
PPM = {"arianna": 416, "lilah": 477}
HEIGHT = {"arianna": 1.20, "lilah": 0.82}
FONT = ImageFont.truetype(C.FONT, 20)


def shot(out, *args):
    subprocess.run(["node", os.path.join(HERE, "gameshot.mjs"), out] + [str(a) for a in args], check=True, cwd=REPO,
                   stdout=subprocess.DEVNULL)
    return out


def views(who, tag, scale):
    glb = os.path.join(MODELS, who + ".glb")
    for v in ("front", "side", "back"):
        shot(os.path.join(TMP, "%s_%s_%s.png" % (who, tag, v)), "--model", glb, "--cam", v, "--ppm", PPM[who], "--scale", scale)


def py(script, *args):
    subprocess.run(["python3", os.path.join(HERE, script)] + [str(a) for a in args], check=True)


def vs(who):
    views(who, "final", 1.25)
    py("passpic.py", who, "final", os.path.join(OUT, who + "_vs_concept.png"),
       "%s: concept sheet (left) and the game model drawn by three.js with the game's light (right)" % who.capitalize(), "--k", 1.25)


def head(who):
    views(who, "finalhead", 2.6)
    py("passpic.py", who, "finalhead", os.path.join(OUT, who + "_head_vs_concept.png"),
       "%s, head: concept sheet (left) and the game model (right)" % who.capitalize(), "--k", 2.6, "--head")


def clips(who):
    glb = os.path.join(MODELS, who + ".glb")
    d = os.path.join(C.SCRATCH, "clips")
    os.makedirs(d, exist_ok=True)
    shot(os.path.join(d, who + ".png"), "--model", glb, "--cam", "q", "--ppm", int(300 / HEIGHT[who]),
         "--size", "300x380", "--floorpx", 40, "--sheet", "all")
    py("clipsheet.py", os.path.join(d, who), os.path.join(OUT, who + "_clips.png"),
       "%s: every clip in the exported GLB, five moments each (three.js, the game's light)" % who.capitalize(), "--cols", 2, "--cell", 230)


def gamecam(who):
    glb = os.path.join(MODELS, who + ".glb")
    a = Image.open(shot(os.path.join(TMP, who + "_gc.png"), "--model", glb, "--cam", "game", "--size", "844x390", "--scale", 2)).convert("RGB")
    b = Image.open(shot(os.path.join(TMP, who + "_gc1.png"), "--model", glb, "--cam", "game", "--size", "844x390", "--scale", 1)).convert("RGB")
    c = Image.open(shot(os.path.join(TMP, who + "_gcw.png"), "--model", glb, "--cam", "game", "--size", "844x390", "--scale", 1, "--clip", "walk", "--t", 0.3)).convert("RGB")
    e = Image.open(shot(os.path.join(TMP, who + "_close.png"), "--model", glb, "--cam", "close", "--size", "620x780", "--scale", 1)).convert("RGB")
    W = a.width + 20 + e.width + 20
    H = max(a.height + 60 + 390 + 40, e.height + 60) + 20
    im = Image.new("RGB", (W, H), C.BG)
    d = ImageDraw.Draw(im)
    d.text((10, 8), "%s in the game: the follow camera (50 degrees down, 24 degree lens), the game's lights and tone mapping" % who.capitalize(), fill=C.INK, font=FONT)
    im.paste(a, (10, 44))
    d.text((10, 44 + a.height + 8), "above: phone screen 844x390 at 2x.  below: the same at 1x (her real size on a small phone), standing and walking", fill=C.INK, font=ImageFont.truetype(C.FONT, 15))
    im.paste(b, (10, 44 + a.height + 34))
    im.paste(c, (10 + 844 + 10, 44 + a.height + 34))
    im.paste(e, (a.width + 30, 44))
    im.save(os.path.join(OUT, who + "_gamecam.png"))
    print(os.path.join(OUT, who + "_gamecam.png"), im.size)


def sisters():
    a, l = os.path.join(MODELS, "arianna.glb"), os.path.join(MODELS, "lilah.glb")
    if not (os.path.exists(a) and os.path.exists(l)):
        print("sisters.png: needs both arianna.glb and lilah.glb in public/models; skipped")
        return
    shot(os.path.join(OUT, "sisters.png"), "--model", a + "@-0.3,0,18", "--model", l + "@0.42,0.15,-14", "--cam", "close",
         "--size", "1000x900", "--scale", 1)
    print(os.path.join(OUT, "sisters.png"))


def main():
    who = sys.argv[1]
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else ["vs", "head", "clips", "gamecam", "sisters"]
    os.makedirs(TMP, exist_ok=True)
    for k in only:
        {"vs": vs, "head": head, "clips": clips, "gamecam": gamecam, "sisters": lambda _w: sisters()}[k](who)


main()

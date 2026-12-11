"""Review pictures of Djadju drawn by three.js from the exported GLB with the game's light,
tone mapping and camera (gameshot.mjs), beside the concept sheet (compare.py).

    python3 blender/people/djadju/pictures.py views TAG [SCALE]     the sheet's three views -> scratch (for compare.py)
    python3 blender/people/djadju/pictures.py final                 every final picture into art/review/people/"""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import compare as C  # noqa: E402

WHO = "djadju"
OUT = os.path.join(REPO, "art", "review", "people")
MODELS = os.path.join(REPO, "public", "models")
GLB = os.path.join(MODELS, WHO + ".glb")
TMP = os.path.join(C.SCRATCH, "out")
FRONT_YAW = -5.0


def shot(out, *args):
    subprocess.run(["node", os.path.join(HERE, "gameshot.mjs"), out] + [str(a) for a in args], check=True, cwd=REPO,
                   stdout=subprocess.DEVNULL)
    return out


def views(tag, scale=1.0, only=("front", "side", "back"), head=False):
    os.makedirs(TMP, exist_ok=True)
    for v in only:
        model = GLB + ("@0,0,%g" % FRONT_YAW if v == "front" else "")
        size, floor = "%dx%d" % (C.W, C.H), C.FLOOR
        if head:      # the top 36% of the sheet frame
            size, floor = "%dx%d" % (C.W, int(0.36 * C.H)), int(C.FLOOR - 0.64 * C.H)
        shot(os.path.join(TMP, "%s_%s_%s.png" % (WHO, tag, v)), "--model", model, "--cam", v, "--ppm", C.PPM,
             "--size", size, "--floorpx", floor, "--scale", scale)


def py(script, *args):
    subprocess.run(["python3", os.path.join(HERE, script)] + [str(a) for a in args], check=True)


def clips():
    d = os.path.join(C.SCRATCH, "clips")
    os.makedirs(d, exist_ok=True)
    shot(os.path.join(d, WHO + ".png"), "--model", GLB, "--cam", "q", "--ppm", int(300 / 1.58),
         "--size", "300x380", "--floorpx", 40, "--sheet", "all")
    py("clipsheet.py", os.path.join(d, WHO), os.path.join(OUT, WHO + "_clips.png"),
       "Djadju: every clip in the exported GLB, five moments each (three.js, the game's light)", "--cols", 2, "--cell", 230)


def turnaround():
    ims = []
    for i, turn in enumerate((0, 45, 90, 135, 180, 225, 270, 315)):
        f = shot(os.path.join(TMP, "turn_%d.png" % i), "--model", GLB + "@0,0,%d" % turn, "--cam", "front", "--ppm", 330,
                 "--size", "300x580", "--floorpx", 30, "--scale", 1)
        ims.append(Image.open(f).convert("RGBA"))
    im = Image.new("RGBA", (sum(i.width for i in ims), ims[0].height + 40), C.BG + (255,))
    x = 0
    for i in ims:
        im.alpha_composite(i, (x, 40))
        x += i.width
    ImageDraw.Draw(im).text((12, 8), "Djadju: turnaround of the exported GLB (three.js, the game's light)", fill=(60, 40, 40),
                            font=ImageFont.truetype(C.FONT, 20))
    im.convert("RGB").save(os.path.join(OUT, WHO + "_turnaround.png"))


def gamecam():
    """Beside Dad and Arianna from the follow camera (50 degrees down), heads tipped chin-up 15 degrees as in the engine."""
    dad, ari = os.path.join(MODELS, "dad.glb"), os.path.join(MODELS, "arianna.glb")
    group = ["--model", dad + "@-0.95,0,8", "--model", GLB + "@0,0,0", "--model", ari + "@0.85,0,-8"]
    g = ["--cam", "game", "--headpitch", 15]
    a = Image.open(shot(os.path.join(TMP, "gc_group.png"), *group, *g, "--size", "844x390", "--tele", 2.2, "--scale", 2)).convert("RGB")
    b = Image.open(shot(os.path.join(TMP, "gc_1x.png"), *group, *g, "--size", "844x390", "--scale", 1)).convert("RGB")
    c = Image.open(shot(os.path.join(TMP, "gc_walk.png"), "--model", GLB, *g, "--size", "420x390", "--tele", 2.2, "--scale", 1,
                        "--clip", "walk", "--t", 0.3)).convert("RGB")
    d = Image.open(shot(os.path.join(TMP, "gc_face.png"), "--model", GLB, *g, "--size", "390x390", "--tele", 9, "--look", 1.33)).convert("RGB")
    W = max(a.width, b.width + c.width + d.width + 20) + 20
    im = Image.new("RGB", (W, 44 + a.height + 34 + 390 + 14), C.BG)
    dr = ImageDraw.Draw(im)
    f, small = ImageFont.truetype(C.FONT, 20), ImageFont.truetype(C.FONT, 15)
    dr.text((10, 8), "Djadju in the game beside Dad and Arianna: the follow camera (50 degrees down), the game's lights and tone "
            "mapping, heads tipped chin-up 15 degrees", fill=(60, 40, 40), font=f)
    im.paste(a, (10, 44))
    dr.text((10, 44 + a.height + 8), "above: 2.2x lens at 2x.  below: the real phone view (844x390, he is about 100 px tall); walking; his face from that camera",
            fill=(60, 40, 40), font=small)
    y = 44 + a.height + 34
    im.paste(b, (10, y))
    im.paste(c, (10 + b.width + 10, y))
    im.paste(d, (10 + b.width + c.width + 20, y))
    im.save(os.path.join(OUT, WHO + "_gamecam.png"))


def main():
    cmd = sys.argv[1]
    if cmd == "views":
        views(sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 1.0)
    elif cmd == "head":
        views(sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 2.6, head=True)
    elif cmd == "final":
        only = sys.argv[2].split(",") if len(sys.argv) > 2 else ["vs", "head", "clips", "turn", "gamecam"]
        if "vs" in only:
            views("final", 1.25)
            py("compare.py", "pass", "final", os.path.join(OUT, WHO + "_vs_concept.png"),
               "Djadju: concept sheet (left) and the game model drawn by three.js with the game's light (right)", "--k", 1.25)
        if "head" in only:
            views("finalhead", 2.6, head=True)
            py("compare.py", "pass", "finalhead", os.path.join(OUT, WHO + "_head_vs_concept.png"),
               "Djadju, head: concept sheet (left) and the game model (right)", "--k", 2.6, "--head")
        if "clips" in only:
            clips()
        if "turn" in only:
            turnaround()
        if "gamecam" in only:
            gamecam()


main()

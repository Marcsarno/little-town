"""Final review pictures of Harper, all drawn by three.js from the exported GLB with the
game's light, tone mapping and (for the game-camera picture) camera.

    python3 blender/people/harper/pictures.py harper [--only vs,head,turn,clips,gamecam,pass2,...,pass6] [--headpitch 15] [--glb FILE]

Writes into art/review/people/: harper_vs_concept.png, harper_head_vs_concept.png,
harper_turnaround.png, harper_clips.png, harper_gamecam.png (beside lilah.glb and arianna.glb)."""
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
PPM = {"harper": 869.5}
HEIGHT = {"harper": 0.95}
FONT = ImageFont.truetype(C.FONT, 20)


def shot(out, *args):
    subprocess.run(["node", os.path.join(HERE, "gameshot.mjs"), out] + [str(a) for a in args], check=True, cwd=REPO,
                   stdout=subprocess.DEVNULL)
    return out


def glb_of(who):
    return arg("--glb", os.path.join(MODELS, who + ".glb"))


def views(who, tag, scale, which=("front", "side", "back"), more=()):
    glb = glb_of(who)
    for v in which:
        shot(os.path.join(TMP, "%s_%s_%s.png" % (who, tag, v)), "--model", glb, "--cam", v, "--ppm", PPM[who], "--scale", scale,
             "--size", "%dx%d" % (C.W, C.H), "--floorpx", C.FLOOR, *more)


def py(script, *args):
    subprocess.run(["python3", os.path.join(HERE, script)] + [str(a) for a in args], check=True)


def vs(who):
    views(who, "final", 1.0)
    py("passpic.py", who, "final", arg("--out", os.path.join(OUT, who + "_vs_concept.png")),
       arg("--title", "%s: concept sheet (left) and the game model drawn by three.js with the game's light (right)" % who.capitalize()), "--k", 1.0)


def head(who):
    views(who, "finalhead", 2.0)
    py("passpic.py", who, "finalhead", arg("--out", os.path.join(OUT, who + "_head_vs_concept.png")),
       arg("--title", "%s, head: concept sheet (left) and the game model (right; the sheet's front view has the head turned a little)" % who.capitalize()),
       "--k", 2.0, "--head")


def turn(who):
    """Turnaround: front, three-quarter, side, back, drawn by three.js."""
    views(who, "turn", 1.0, ("front", "q", "side", "back"))
    ims = [C.on_bg(Image.open(os.path.join(TMP, "%s_turn_%s.png" % (who, v))).convert("RGBA")) for v in ("front", "q", "side", "back")]
    im = Image.new("RGB", (sum(i.width for i in ims) + 20, ims[0].height + 50), C.BG)
    d = ImageDraw.Draw(im)
    d.text((12, 10), "%s: the exported GLB drawn by three.js with the game's light (front, three-quarter, side, back)" % who.capitalize(), fill=C.INK, font=FONT)
    x = 10
    for i in ims:
        im.paste(i, (x, 44))
        x += i.width
    im.save(os.path.join(OUT, who + "_turnaround.png"))
    print(os.path.join(OUT, who + "_turnaround.png"), im.size)


def clips(who):
    glb = glb_of(who)
    d = os.path.join(C.SCRATCH, "clips")
    os.makedirs(d, exist_ok=True)
    shot(os.path.join(d, who + ".png"), "--model", glb, "--cam", "q", "--ppm", int(300 / HEIGHT[who]),
         "--size", "300x380", "--floorpx", 40, "--sheet", "all")
    py("clipsheet.py", os.path.join(d, who), arg("--out", os.path.join(OUT, who + "_clips.png")),
       "%s: every clip in the exported GLB, five moments each (three.js, the game's light)" % who.capitalize(), "--cols", 2, "--cell", 230)


def arg(k, d=None):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d


def face(glb, tag, pitch, *more):
    """The face as the follow camera sees it: the game view through a 10x longer lens."""
    f = shot(os.path.join(TMP, "gcf_%s.png" % tag), "--model", glb, "--cam", "game", "--size", "300x300", "--tele", 10, "--look", 0.80,
             "--headpitch", pitch, *more)
    return Image.open(f).convert("RGB")


def gamecam(who):
    """Her in the game: the follow camera (50 degrees down), beside Mom and Arianna, head
    bones tipped chin-up as the engine does (--headpitch DEG, default 15)."""
    glb = glb_of(who)
    hp = float(arg("--headpitch", 15))
    mom, ari = os.path.join(MODELS, "lilah.glb"), os.path.join(MODELS, "arianna.glb")
    trio = ["--model", mom + "@-0.40,0,8", "--model", glb + "@0,0,0", "--model", ari + "@0.44,0,-8"]
    g = ("--cam", "game", "--size", "844x390", "--headpitch", hp)
    a = Image.open(shot(os.path.join(TMP, who + "_gc.png"), *trio, *g, "--tele", 2.2, "--scale", 2)).convert("RGB")
    b = Image.open(shot(os.path.join(TMP, who + "_gc1.png"), *trio, *g, "--scale", 1)).convert("RGB")
    c = Image.open(shot(os.path.join(TMP, who + "_gcw.png"), "--model", glb, *g, "--scale", 1, "--clip", "walk", "--t", 0.3)).convert("RGB")
    small = ImageFont.truetype(C.FONT, 15)
    rows = [("head level, and tipped up %g degrees (idle), through a 10x lens" % hp, [face(glb, "a0", 0), face(glb, "a1", hp)]),
            ("walking, tipped up %g degrees: two moments of the step" % hp,
             [face(glb, "w0", hp, "--clip", "walk", "--t", 0.3), face(glb, "w1", hp, "--clip", "walk", "--t", 0.8)])]
    lvl = Image.open(shot(os.path.join(TMP, who + "_gclvl.png"), "--model", glb, "--cam", "front", "--size", "300x300",
                          "--ppm", 700, "--floorpx", -392)).convert("RGBA")
    bg = Image.new("RGBA", lvl.size, (243, 226, 212, 255))
    bg.alpha_composite(lvl)
    close = Image.open(shot(os.path.join(TMP, who + "_close.png"), "--model", glb, "--cam", "close", "--size", "300x300",
                            "--tele", 2.6, "--look", 0.80, "--headpitch", hp)).convert("RGB")
    rows.append(("level front (head level); the 18-degree close camera (tipped)", [bg.convert("RGB"), close]))
    W = a.width + 20 + 610 + 20
    H = max(44 + a.height + 34 + 390, 44 + len(rows) * 326) + 20
    im = Image.new("RGB", (W, H), C.BG)
    d = ImageDraw.Draw(im)
    d.text((10, 8), "Harper in the game, between Lilah and Arianna: the follow camera (50 degrees down), the game's lights and tone mapping; head bones tipped chin-up %g degrees"
           % hp, fill=C.INK, font=FONT)
    im.paste(a, (10, 44))
    d.text((10, 44 + a.height + 8), "above: the game view through a 2.2x lens, at 2x.  below: the real phone screen 844x390 at 1x (the three of them; Harper walking)", fill=C.INK, font=small)
    im.paste(b, (10, 44 + a.height + 34))
    im.paste(c, (10 + 844 + 10, 44 + a.height + 34))
    x0 = a.width + 30
    for j, (label, pics) in enumerate(rows):
        y = 44 + j * 326
        d.text((x0, y), label, fill=C.INK, font=small)
        x = x0
        for pic in pics:
            im.paste(pic, (x, y + 22))
            x += pic.width + 10
    im.save(os.path.join(OUT, who + "_gamecam.png"))
    print(os.path.join(OUT, who + "_gamecam.png"), im.size)


def passes(who, n):
    """The per-pass review rows (three views beside the sheet), drawn from the GLB as it stands."""
    out = os.path.join(OUT, "%s_pass%d.png" % (who, n))
    if n == 2:
        views(who, "p2", 2.0)
        py("passpic.py", who, "p2", out, "Harper - pass 2: head, face, hair (model drawn by three.js with the game's light)", "--k", 2.0, "--head")
    elif n == 3:
        views(who, "p3", 1.4)
        py("passpic.py", who, "p3", out, "Harper - pass 3: clothes and footwear, front, side and back", "--k", 1.4, "--box", "0,0.27,1,1")
    elif n == 4:
        views(who, "p4", 1.0)
        py("passpic.py", who, "p4", out, "Harper - pass 4: colour and surface, calibrated through the game's renderer", "--k", 1.0)
    elif n == 5:
        views(who, "p5", 1.0, more=("--clip", "idle", "--t", 0.4))
        py("passpic.py", who, "p5", out, "Harper - pass 5: rigged and skinned, a moment of the idle clip (clips: harper_clips.png)", "--k", 1.0)
    elif n == 6:
        glb = glb_of(who)
        mom, ari = os.path.join(MODELS, "lilah.glb"), os.path.join(MODELS, "arianna.glb")
        g = Image.open(shot(os.path.join(TMP, who + "_p6.png"), "--model", mom + "@-0.40,0,8", "--model", glb + "@0,0,0", "--model", ari + "@0.44,0,-8",
                            "--cam", "game", "--size", "844x390", "--headpitch", 15, "--tele", 2.2, "--scale", 2)).convert("RGB")
        solo = Image.open(shot(os.path.join(TMP, who + "_p6s.png"), "--model", glb, "--cam", "game", "--size", "844x390", "--headpitch", 15,
                               "--scale", 1)).convert("RGB").crop((322, 95, 522, 295))
        cells = [C.concept_crop(who, v, 1.0) for v in ("front", "side", "back")]
        cells = [c.resize((int(c.width * g.height / c.height), g.height), Image.LANCZOS) for c in cells]
        w = sum(c.width for c in cells) + g.width + solo.width + 60
        im = Image.new("RGB", (w, g.height + 60), C.BG)
        d = ImageDraw.Draw(im)
        d.text((12, 10), "Harper - pass 6: the sheet, and the game camera (50 degrees down; between Lilah and Arianna, 2.2x lens; far right: her real size on a phone, 1x)", fill=C.INK, font=FONT)
        x = 10
        for c in cells + [g, solo]:
            im.paste(c, (x, 48))
            x += c.width + 10
        im.save(out)
        print(out, im.size)


def main():
    who = sys.argv[1]
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else ["vs", "head", "turn", "clips", "gamecam"]
    os.makedirs(TMP, exist_ok=True)
    for k in only:
        if k.startswith("pass"):
            passes(who, int(k[4:]))
        else:
            {"vs": vs, "head": head, "turn": turn, "clips": clips, "gamecam": gamecam}[k](who)


main()

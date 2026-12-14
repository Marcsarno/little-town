"""Review pictures of Arianna in her gi, drawn by three.js from the exported GLB with the game's light.

    python3 blender/people/arianna_gi/pictures.py [--only turn,gamecam,clips,belt] [--glb FILE]

Writes art/review/people/arianna_gi_turnaround.png, arianna_gi_gamecam.png (plain Arianna beside
her), arianna_gi_clips.png, and arianna_gi_belt.png (sit, pickup, cheer, run close up, with the
belt recoloured as the dojo does, to check the belt and jacket skirt)."""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(REPO, "art", "review", "people")
MODELS = os.path.join(REPO, "public", "models")
TMP = os.path.join(os.environ.get("HEROES_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/arianna_gi"), "pics")
FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT = ImageFont.truetype(FONT_PATH, 20)
SMALL = ImageFont.truetype(FONT_PATH, 15)
BG, INK = (254, 229, 220), (110, 40, 60)
WHO = "arianna_gi"


def arg(k, d=None):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d


def shot(out, *args):
    subprocess.run(["node", os.path.join(HERE, "gameshot.mjs"), out] + [str(a) for a in args], check=True, cwd=REPO,
                   stdout=subprocess.DEVNULL)
    return out


def glb():
    return arg("--glb", os.path.join(MODELS, WHO + ".glb"))


def on_bg(path):
    im = Image.open(path).convert("RGBA")
    out = Image.new("RGBA", im.size, BG + (255,))
    out.alpha_composite(im)
    return out.convert("RGB")


def sheet(cells, title, out, labels=None):
    w = sum(c.width for c in cells) + 10 * (len(cells) + 1)
    h = max(c.height for c in cells) + 60 + (24 if labels else 0)
    im = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(im)
    d.text((12, 10), title, fill=INK, font=FONT)
    x = 10
    for i, c in enumerate(cells):
        if labels:
            d.text((x, 44), labels[i], fill=INK, font=SMALL)
        im.paste(c, (x, 44 + (24 if labels else 0)))
        x += c.width + 10
    im.save(out)
    print(out, im.size)


def turn():
    cells = []
    for v in ("front", "q", "side", "back"):
        p = shot(os.path.join(TMP, "turn_%s.png" % v), "--model", glb(), "--cam", v, "--ppm", 640, "--size", "440x860", "--floorpx", 40)
        cells.append(on_bg(p))
    plain = shot(os.path.join(TMP, "turn_plain.png"), "--model", os.path.join(MODELS, "arianna.glb"), "--cam", "front", "--ppm", 640,
                 "--size", "440x860", "--floorpx", 40)
    cells.append(on_bg(plain))
    sheet(cells, "Arianna in her gi: the exported GLB drawn by three.js with the game's light (front, three-quarter, side, back; "
                 "right: plain Arianna, same scale)", os.path.join(OUT, WHO + "_turnaround.png"))


def gamecam():
    pair = ["--model", os.path.join(MODELS, "arianna.glb") + "@-0.36,0,6", "--model", glb() + "@0.36,0,-6"]
    g = ("--cam", "game", "--size", "844x390", "--headpitch", 15)
    a = Image.open(shot(os.path.join(TMP, "gc.png"), *pair, *g, "--tele", 2.2, "--scale", 2)).convert("RGB")
    b = Image.open(shot(os.path.join(TMP, "gc1.png"), *pair, *g, "--scale", 1)).convert("RGB")
    close = Image.open(shot(os.path.join(TMP, "gcf.png"), "--model", glb(), "--cam", "game", "--size", "390x390", "--tele", 7,
                            "--look", 0.80, "--headpitch", 15)).convert("RGB")
    W = a.width + 20
    im = Image.new("RGB", (W, 44 + a.height + 34 + b.height + 10), BG)
    d = ImageDraw.Draw(im)
    d.text((10, 8), "Arianna in her gi (right) beside plain Arianna: the follow camera (50 degrees down), the game's lights and tone mapping",
           fill=INK, font=FONT)
    im.paste(a, (10, 44))
    d.text((10, 44 + a.height + 8), "above: the game view through a 2.2x lens, at 2x.  below: the real phone screen at 1x, and the gi through a 7x lens",
           fill=INK, font=SMALL)
    im.paste(b, (10, 44 + a.height + 34))
    im.paste(close, (10 + b.width + 10, 44 + a.height + 34))
    im.save(os.path.join(OUT, WHO + "_gamecam.png"))
    print(os.path.join(OUT, WHO + "_gamecam.png"), im.size)


def clips():
    d = os.path.join(TMP, "clips")
    os.makedirs(d, exist_ok=True)
    shot(os.path.join(d, WHO + ".png"), "--model", glb(), "--cam", "q", "--ppm", 250, "--size", "300x380", "--floorpx", 40, "--sheet", "all")
    subprocess.run(["python3", os.path.join(HERE, "clipsheet.py"), os.path.join(d, WHO), os.path.join(OUT, WHO + "_clips.png"),
                    "Arianna in her gi: every clip in the exported GLB, five moments each (three.js, the game's light)",
                    "--cols", "2", "--cell", "230"], check=True)


def belt():
    """Close views of the clips that bend the jacket skirt and the belt ends."""
    cells, labels = [], []
    for clip, t, cam in (("sit", 0.5, "q"), ("pickup", 0.45, "q"), ("cheer", 0.5, "front"), ("run", 0.25, "side"), ("run", 0.75, "q")):
        p = shot(os.path.join(TMP, "belt_%s_%s_%s.png" % (clip, t, cam)), "--model", glb(), "--cam", cam, "--ppm", 680,
                 "--size", "380x520", "--floorpx", 10, "--clip", clip, "--t", t)
        cells.append(on_bg(p))
        labels.append("%s t=%.2f (%s)" % (clip, t, cam))
    sheet(cells, "Arianna in her gi: belt ends and jacket skirt in the bending clips", os.path.join(OUT, WHO + "_belt.png"), labels)


def main():
    os.makedirs(TMP, exist_ok=True)
    only = arg("--only", "turn,gamecam,clips,belt").split(",")
    for name in only:
        globals()[name]()


if __name__ == "__main__":
    main()

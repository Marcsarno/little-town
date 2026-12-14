"""Review pictures of the side cast drawn by three.js (gameshot.mjs: the game's lights, tone mapping
and camera) beside the family. Plain python3 + Pillow.

    python3 blender/people/cast/pictures.py lineup WHO [GLB] [OUT] [TITLE]   front / side / back between Mom and Dad
    python3 blender/people/cast/pictures.py face   WHO [GLB] [OUT] [TITLE]   head close-ups beside Mom's and Dad's
    python3 blender/people/cast/pictures.py back   WHO [GLB] [OUT]           clothes front, back and three-quarter, large
    python3 blender/people/cast/pictures.py game   WHO [GLB] [OUT]           the follow camera beside Arianna (and Mom, Dad)
    python3 blender/people/cast/pictures.py clips  WHO                       contact sheet of every clip -> art/review/people/WHO_clips.png
    python3 blender/people/cast/pictures.py turn   WHO                       turnaround -> art/review/people/WHO_turnaround.png
    python3 blender/people/cast/pictures.py final  WHO                       every final picture of WHO
    python3 blender/people/cast/pictures.py all                              all four with Mom, Dad and Arianna (game camera)
    python3 blender/people/cast/pictures.py kfinal WHO                       every final picture of a kid
    python3 blender/people/cast/pictures.py kids                             kids_lineup.png and kids_lineup_gamecam.png

GLB defaults to public/models/WHO.glb; a bare tag (e.g. t3) means $CAST_SCRATCH/out/WHO_t3.glb."""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
SCRATCH = os.environ.get("CAST_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/cast")
TMP = os.path.join(SCRATCH, "pics")
OUT = os.path.join(REPO, "art", "review", "people")
MODELS = os.path.join(REPO, "public", "models")
BG = (252, 238, 229)
INK = (110, 40, 60)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
HEIGHTS = {"mom": 1.55, "dad": 1.65, "arianna": 1.20, "djadju": 1.58, "babcia": 1.52,
           "coach_dojo": 1.68, "teacher": 1.55, "coach_tennis": 1.74, "clerk": 1.52,
           "classmate_maya": 1.18, "classmate_jo": 1.22, "maya_gi": 1.18, "leo_gi": 1.30, "zoe_gi": 1.22, "sam_gi": 1.18}
NAMES = {"mom": "Mom", "dad": "Dad", "arianna": "Arianna", "coach_dojo": "Coach Rafa", "teacher": "Ms. Nora",
         "coach_tennis": "Coach Theo", "clerk": "Pippa", "classmate_maya": "Maya", "classmate_jo": "Jo", "maya_gi": "Maya in her gi",
         "leo_gi": "Leo", "zoe_gi": "Zoe", "sam_gi": "Sam"}
KIDS = ["classmate_maya", "classmate_jo", "maya_gi", "leo_gi", "zoe_gi", "sam_gi"]


def pals(who):
    """Who stands beside WHO in the comparison pictures: the parents for grown-ups, Arianna and Mom for kids."""
    return ("arianna", "mom") if who in KIDS else ("mom", "dad")
CAST = ["coach_dojo", "teacher", "coach_tennis", "clerk"]


def glb_of(who, g=None):
    if g is None:
        return os.path.join(MODELS, who + ".glb")
    if g.endswith(".glb"):
        return os.path.abspath(g)
    return os.path.join(SCRATCH, "out", "%s_%s.glb" % (who, g))


def shot(out, *args):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(["node", os.path.join(HERE, "gameshot.mjs"), out] + [str(a) for a in args], check=True, cwd=REPO,
                   stdout=subprocess.DEVNULL)
    return Image.open(out).convert("RGBA")


def font(n):
    return ImageFont.truetype(FONT, n)


def sheet(rows, title, gap=10, label_h=24):
    """rows: [[(image, label), ...], ...] -> one picture on the sheet colour."""
    W = max(sum(im.width for im, _l in r) + gap * (len(r) + 1) for r in rows)
    H = 40 + sum(max(im.height for im, _l in r) + label_h + gap for r in rows)
    out = Image.new("RGBA", (W, H), BG + (255,))
    d = ImageDraw.Draw(out)
    d.text((gap, 10), title, fill=INK, font=font(20))
    y = 40
    for r in rows:
        x = gap
        for im, lab in r:
            if lab:
                d.text((x + 4, y), lab, fill=INK, font=font(15))
            out.alpha_composite(im, (x, y + label_h))
            x += im.width + gap
        y += max(im.height for im, _l in r) + label_h + gap
    return out.convert("RGB")


def lineup(who, g=None, out=None, title=None):
    ppm, size = 300, "300x600"
    a_, b_ = pals(who)
    trio = [(a_, glb_of(a_)), (who, glb_of(who, g)), (b_, glb_of(b_))]
    rows = []
    for view in ("front", "side", "back"):
        row = []
        for name, path in trio:
            im = shot(os.path.join(TMP, "lu_%s_%s.png" % (name if name != who else who + "_x", view)), "--model", path, "--cam", view,
                      "--ppm", ppm, "--size", size, "--floorpx", 20)
            row.append((im, "%s, %s" % (NAMES.get(name, name), view)))
        rows.append(row)
    # three rows of three would be tall: lay the views side by side instead
    flat = [[x for r in rows for x in r]]
    im = sheet(flat, title or "%s between %s and %s: front, side, back (three.js, the game's light)" % (NAMES.get(who, who), NAMES[a_], NAMES[b_]))
    im.save(out or os.path.join(TMP, "%s_lineup.png" % who))
    return im


def head_frame(h, ppm, span=0.50):
    """size and floorpx that frame the top `span` metres of a figure of height h."""
    H = int(span * ppm)
    return "%dx%d" % (int(0.62 * ppm), H), int(-(h - span + 0.03) * ppm)


def face(who, g=None, out=None, title=None):
    ppm = 900
    rows = []
    for view in ("front", "q", "side"):
        row = []
        a_, b_ = pals(who)
        for name, path in ((a_, glb_of(a_)), (who, glb_of(who, g)), (b_, glb_of(b_))):
            size, floor = head_frame(HEIGHTS[name], ppm)
            im = shot(os.path.join(TMP, "face_%s_%s.png" % (name if name != who else who + "_x", view)), "--model", path, "--cam", view,
                      "--ppm", ppm, "--size", size, "--floorpx", floor)
            row.append((im, "%s, %s" % (NAMES.get(name, name), view)))
        rows.append(row)
    flat = [rows[0], rows[1] + rows[2]] if False else [r for r in rows]
    im = sheet([rows[0] + rows[1]], title or "%s's face beside %s's and %s's (same scale; front and three-quarter)" % (NAMES.get(who, who), NAMES[a_], NAMES[b_]))
    im.save(out or os.path.join(TMP, "%s_face.png" % who))
    return im


def back(who, g=None, out=None, title=None):
    ppm, h = 420, HEIGHTS[who]
    path = glb_of(who, g)
    row = []
    for view, lab in (("front", "front"), ("q", "three-quarter"), ("side", "side"), ("back", "back")):
        im = shot(os.path.join(TMP, "cl_%s_%s.png" % (who, view)), "--model", path, "--cam", view, "--ppm", ppm,
                  "--size", "%dx%d" % (int(0.62 * ppm * 1.15), int((h + 0.08) * ppm)), "--floorpx", 16)
        row.append((im, lab))
    im = sheet([row], title or "%s: clothes front, three-quarter, side and back (three.js, the game's light)" % NAMES.get(who, who))
    im.save(out or os.path.join(TMP, "%s_clothes.png" % who))
    return im


def game(who, g=None, out=None, title=None):
    me = glb_of(who, g)
    if who in KIDS:
        group = ["--model", glb_of("mom") + "@-1.5,0,0", "--model", glb_of("arianna") + "@-0.7,0,0", "--model", me + "@0,0,0"]
        if who != "classmate_maya" and os.path.exists(glb_of("classmate_maya")):
            group += ["--model", glb_of("classmate_maya") + "@0.7,0,0"]
        label = "2x lens, 2x pixels: Mom, Arianna, %s%s" % (NAMES.get(who, who), ", Maya" if len(group) > 6 else "")
    else:
        group = ["--model", glb_of("mom") + "@-1.7,0,10", "--model", glb_of("dad") + "@-0.85,0,5", "--model", me + "@0,0,0",
                 "--model", glb_of("arianna") + "@0.85,0,-8"]
        label = "2x lens, 2x pixels: Mom, Dad, %s, Arianna" % NAMES.get(who, who)
    gargs = ["--cam", "game", "--headpitch", 15]
    a = shot(os.path.join(TMP, "gc_%s_group.png" % who), *group, *gargs, "--size", "844x390", "--tele", 2.0, "--scale", 2)
    # the real phone (portrait 390 x 844), 1x: the person about 100 px tall
    b = shot(os.path.join(TMP, "gc_%s_phone.png" % who), "--model", me + "@0,0,0", "--model", glb_of("arianna") + "@0.75,0,-8",
             *gargs, "--size", "390x844", "--scale", 1)
    b = b.crop((0, 230, 390, 620))
    c = shot(os.path.join(TMP, "gc_%s_walk.png" % who), "--model", me, *gargs, "--size", "390x390", "--tele", 2.2, "--clip", "walk", "--t", 0.3) \
        if g is None else None
    d = shot(os.path.join(TMP, "gc_%s_face.png" % who), "--model", me, *gargs, "--size", "390x390", "--tele", 9,
             "--look", round(HEIGHTS[who] - (0.20 if who in KIDS else 0.24), 2))
    rows = [[(a, label)]]
    r2 = [(b, "real phone size (390 px wide), 1x"), (d, "face from the game camera")]
    if c is not None:
        r2.insert(1, (c, "walking, 2.2x lens"))
    rows.append(r2)
    im = sheet(rows, title or "%s from the game's follow camera (50 degrees down, heads chin-up 15 degrees as in the engine)" % NAMES.get(who, who))
    im.save(out or os.path.join(TMP, "%s_game.png" % who))
    return im


def clips(who):
    d = os.path.join(SCRATCH, "clips")
    os.makedirs(d, exist_ok=True)
    h = HEIGHTS[who]
    subprocess.run(["node", os.path.join(HERE, "gameshot.mjs"), os.path.join(d, who + ".png"), "--model", glb_of(who), "--cam", "q",
                    "--ppm", str(int(300 / h)), "--size", "300x380", "--floorpx", "40", "--sheet", "all"], check=True, cwd=REPO, stdout=subprocess.DEVNULL)
    subprocess.run(["python3", os.path.join(HERE, "clipsheet.py"), os.path.join(d, who), os.path.join(OUT, who + "_clips.png"),
                    "%s: every clip in the exported GLB, five moments each (three.js, the game's light)" % NAMES[who], "--cols", "2", "--cell", "230"],
                   check=True)


def turn(who):
    ims = []
    h = HEIGHTS[who]
    for i, t in enumerate((0, 45, 90, 135, 180, 225, 270, 315)):
        ims.append((shot(os.path.join(TMP, "turn_%s_%d.png" % (who, i)), "--model", glb_of(who) + "@0,0,%d" % t, "--cam", "front",
                         "--ppm", 330, "--size", "300x%d" % int((h + 0.1) * 330), "--floorpx", 20), ""))
    sheet([ims], "%s: turnaround of the exported GLB (three.js, the game's light)" % NAMES[who]).save(os.path.join(OUT, who + "_turnaround.png"))


def all_cast(out=None):
    order = [("mom", -2.55, 6), ("dad", -1.7, 4), ("coach_dojo", -0.85, 2), ("teacher", 0.0, 0), ("coach_tennis", 0.85, -2),
             ("clerk", 1.7, -4), ("arianna", 2.5, -6)]
    group = []
    for name, x, t in order:
        group += ["--model", glb_of(name) + "@%g,0,0" % x]      # a turn here hid legs (gameshot quirk); all face the camera
    gargs = ["--cam", "game", "--headpitch", 15]
    # (a canvas over ~1300 px wide drops the lower bodies of some figures in headless three.js: keep it 1300 wide)
    a = shot(os.path.join(TMP, "all_tele.png"), *group, *gargs, "--size", "1300x520", "--tele", 1.45, "--scale", 1, "--look", 0.6)
    a = a.crop((0, 60, 1300, 400))
    b = shot(os.path.join(TMP, "all_phone.png"), *group, *gargs, "--size", "390x844", "--scale", 1)
    b = b.crop((0, 250, 390, 600))
    im = sheet([[(a, "Mom, Dad, Coach Rafa, Ms. Nora, Coach Theo, Pippa, Arianna (lens 1.45x)")], [(b, "the same at real phone size, 1x")]],
               "The grown-up side cast with the family, from the game's follow camera")
    im.save(out or os.path.join(OUT, "cast_lineup_gamecam.png"))
    lu = []
    for name, _x, _t in order:
        lu.append((shot(os.path.join(TMP, "all_front_%s.png" % name), "--model", glb_of(name), "--cam", "front", "--ppm", 260,
                        "--size", "230x500", "--floorpx", 20), NAMES.get(name, name)))
    sheet([lu], "The side cast with the family, front, same scale (three.js, the game's light)").save(os.path.join(OUT, "cast_lineup.png"))


def all_kids():
    order = [("arianna", -2.4), ("classmate_maya", -1.6), ("classmate_jo", -0.8), ("maya_gi", 0.0), ("leo_gi", 0.8), ("zoe_gi", 1.6),
             ("sam_gi", 2.4)]
    order = [(n, x) for n, x in order if os.path.exists(glb_of(n))]
    group = []
    for name, x in order:
        group += ["--model", glb_of(name) + "@%g,0,0" % x]
    gargs = ["--cam", "game", "--headpitch", 15]
    a = shot(os.path.join(TMP, "kids_tele.png"), *group, *gargs, "--size", "1300x520", "--tele", 1.55, "--scale", 1, "--look", 0.45)
    a = a.crop((0, 60, 1300, 430))
    b = shot(os.path.join(TMP, "kids_phone.png"), *group, *gargs, "--size", "390x844", "--scale", 1)
    b = b.crop((0, 270, 390, 600))
    names = ", ".join(NAMES.get(n, n) for n, _x in order)
    im = sheet([[(a, names + " (lens 1.55x)")], [(b, "the same at real phone size, 1x (the middle of the group)")]],
               "The kid side cast with Arianna, from the game's follow camera")
    im.save(os.path.join(OUT, "kids_lineup_gamecam.png"))
    lu = []
    for name, _x in order + [("coach_dojo", 0)]:
        lu.append((shot(os.path.join(TMP, "kids_front_%s.png" % name), "--model", glb_of(name), "--cam", "front", "--ppm", 300,
                        "--size", "200x540", "--floorpx", 20), NAMES.get(name, name)))
    sheet([lu], "The kid side cast with Arianna (and Coach Rafa for scale), front, same scale").save(os.path.join(OUT, "kids_lineup.png"))


def main():
    a = sys.argv[1:]
    cmd = a[0]
    if cmd == "all":
        all_cast()
        return
    if cmd == "kids":
        all_kids()
        return
    who = a[1]
    g = a[2] if len(a) > 2 and a[2] != "-" else None
    out = a[3] if len(a) > 3 else None
    title = a[4] if len(a) > 4 else None
    if cmd == "lineup":
        lineup(who, g, out, title)
    elif cmd == "face":
        face(who, g, out, title)
    elif cmd == "back":
        back(who, g, out, title)
    elif cmd == "game":
        game(who, g, out, title)
    elif cmd == "clips":
        clips(who)
    elif cmd == "turn":
        turn(who)
    elif cmd == "kfinal":
        lineup(who, None, os.path.join(TMP, who + "_lineup.png"))
        face(who, None, os.path.join(OUT, who + "_face.png"))
        game(who, None, os.path.join(OUT, who + "_gamecam.png"))
        clips(who)
        turn(who)
    elif cmd == "final":
        lineup(who, None, os.path.join(OUT, who + "_lineup.png"))
        face(who, None, os.path.join(OUT, who + "_face.png"))
        back(who, None, os.path.join(OUT, who + "_clothes.png"))
        game(who, None, os.path.join(OUT, who + "_gamecam.png"))
        clips(who)
        turn(who)


main()

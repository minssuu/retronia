"""Generate synthetic animated sheets for the Vite harness, never production assets."""
import json
import shutil
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

from build import ROOT, build_group, inputs

DEST = ROOT / "src/game/harness/fixtures"
INK = "#101632"
WHITE = "#fff8e2"


def paint(draw, actor, action, i, count, x, y, layer):
    unit = 10 if actor == "glitch_cube" else 6

    def rect(l, t, r, b, color):
        draw.rectangle((x+l*unit, y+t*unit, x+r*unit-1, y+b*unit-1), fill=color)

    if actor == "glitch_cube":
        wave = [0, 2, 0, -2, 0, 1][i]
        if action == "death":
            for j in range(6):
                left = -15 + (j % 3)*10 + (j % 3 - 1)*i
                top = -30 + (j // 3)*20 + (j // 3)*i
                rect(left, top, left+9-i, top+9-i, "#ff80bb")
            return
        color = {"attack": "#ff923e", "hit": WHITE}.get(action, "#f24486")
        rect(-15, -28, 15, 0, INK)
        rect(-13, -30, 13, -2, INK)
        rect(-13, -28, 13, -3, color)
        rect(-12, -26, -8, -6, "#ff9fb5")
        rect(-6, -20 + wave, 15, -9 + wave, INK)
        for j in (0, 9):
            rect(j, -18+wave, j+3, -12+wave, WHITE)
        rect(-15, -6+i, -9, -4+i, "#69ffdb")
        return

    lucid = actor == "lucid"
    bob = [0, 1, 2, 1, 0, 1][i]
    stride = [0, 4, 7, 4, 0, -4][i] if action in ("run", "deploy", "return") else 0
    if action == "land":
        bob = 6
    if action in ("jump_up", "jump_down", "jump"):
        stride = 5
    if action == "hit":
        bob = 3 + 3*i
    salute = action in ("command", "command_joint", "attack", "skill1", "skill2", "skill3", "buff")
    arm = 7 + min(i+1, count-i)*3 if salute else 0
    skin = "#ffd8af" if lucid else "#ffb447"
    accent = "#51ede3" if lucid else "#ff633e"

    def head(l, t, r, b, color):
        rect(l, t+bob, r, b+bob, color)

    if layer == "body":
        for side in (-1, 1):
            left = side*(6+stride)-4
            rect(left, -17, left+8, 0, INK)
            rect(left+1, -16, left+7, -5, skin)
            rect(left+1, -5, left+7, -2, accent)
        head(-12, -38, 12, -12, INK)
        head(-10, -37, 10, -14, skin if lucid else "#33507c")
        head(-14, -72, 14, -36, INK)
        head(-19, -67, 19, -40, INK)
        head(-17, -65, 17, -42, skin)
        head(-13, -70, 13, -38, skin)
        head(5, -44, 9, -42, INK)
        head(9, -34-arm, 17+arm, -25-arm, INK)
        head(11, -32-arm, 15+arm, -27-arm, skin)
        head(-15, -33, -8, -17, INK)
        head(-14, -31, -10, -19, skin)
        if not lucid:
            for start in (-17, 8):
                head(start, -75, start+10, -64, INK)
                head(start+2, -73, start+8, -63, "#ff7531")
            head(-18, -60, 19, -47, INK)
            head(-14, -58, 18, -49, "#27325d")
            head(-14, -39, 14, -33, "#f14845")
            head(-26+i, -39, -12, -34, "#ff7640")
            head(-5, -29, 5, -20, "#fab343")
            if salute:
                head(16+arm, -37-arm, 20+arm, -22-arm, "#ffe260")
    if layer == "eyes_black" or (layer == "body" and not lucid):
        for start in (-5, 10):
            head(start, -56, start+4, -54 if i == 2 else -49, INK if lucid else "#7ffff0")
            if i != 2:
                head(start, -56, start+2, -54, WHITE)
    if layer == "hair_bob_black":
        head(-14, -73, 14, -64, INK)
        head(-20, -67, 20, -60, INK)
        head(-21, -62, -10, -36, INK)
        head(15, -63, 20, -39, INK)
        head(-17, -66, 9, -63, "#515684")
        head(-17, -58, -12, -54, accent)
        head(-16, -60, -14, -52, accent)
    if layer == "onepiece_white":
        head(-10, -36, 10, -24, WHITE)
        head(-13, -25, 13, -12, INK)
        head(-11, -24, 11, -14, "#e2ebff")
        head(-10, -28, 10, -25, accent)
        head(-3, -35, 4, -31, "#9863df")


def generate(temp):
    specs = json.loads((ROOT / "docs/05_assets/animations.json").read_text(encoding="utf-8"))
    for actor, data in specs["characters"].items():
        cell = 384 if actor == "glitch_cube" else 512
        folder = temp / "raw" / actor
        folder.mkdir(parents=True)
        layers = ["body", "eyes_black", "onepiece_white", "hair_bob_black"] if data["layered"] else ["body"]
        actions = {clip.get("source", name): clip["frames"] for name, clip in data["actions"].items()}
        for action, count in actions.items():
            for layer in layers:
                image = Image.new("RGB", (cell*count, cell), "#ff00ff")
                draw = ImageDraw.Draw(image)
                for i in range(count):
                    paint(draw, actor, action, i, count, i*cell+cell//2, round(cell*.94), layer)
                key = action + "_sheet" if layer == "body" else layer + "_" + action
                image.save(folder / f"{actor}_{key}_v1.png")
    for actor, action, paths in inputs(temp / "raw"):
        cube = actor == "glitch_cube"
        build_group(actor, action, paths, temp / "game", 384 if cube else 512, 30 if cube else 72, 24)
        group = temp / "game" / actor / action
        dest = DEST / actor / action
        dest.mkdir(parents=True, exist_ok=True)
        for name in ["sheet.json", *(key + ".png" for key in paths)]:
            shutil.copyfile(group / name, dest / name)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        generate(Path(tmp))

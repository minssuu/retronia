"""임시 움직임 시트: 정지 그림 1장으로 animations.json 의 모든 동작 시트를 만든다.

정식 동작 시트(build.py)가 들어오면 같은 폴더를 덮어쓴다. 움직임은 흔들기·기울이기·
눌리기·잔상·빛 정도의 변형만 쓴다.

    python tools/asset-pipeline/single_pose.py
"""
import json
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "assets/raw/single"
OUT = ROOT / "assets/game"
RES = 3  # 화면 내부 1px 당 시트 픽셀 수. 게임은 1/RES 로 줄여 그린다.

# 내부 px 기준 키. 판정 상자(26x60)는 그대로이고 그림만 이 높이로 맞춘다.
CHARACTERS = {"lucid": dict(file="lucid_base_v1.png", height=64),
              "log": dict(file="log_base_v1.png", height=80)}

GOLD = (255, 214, 90)


def load(path: Path, height: int):
    image = Image.open(path).convert("RGBA")
    alpha = image.getchannel("A").point(lambda a: 255 if a > 40 else 0)
    image.putalpha(ImageChops.multiply(image.getchannel("A"), alpha))
    image = image.crop(alpha.getbbox())
    target = height * RES
    width = round(image.width * target / image.height)
    return image.resize((width, target), Image.Resampling.LANCZOS)


def place(src, frame_size, pivot, dx=0, dy=0, sx=1.0, sy=1.0, shear=0.0):
    """발 중앙을 기준으로 늘이고 기울여 프레임에 놓는다. dx, dy, shear 는 내부 px."""
    w, h = frame_size
    tile = Image.new("RGBA", frame_size)
    # 출력 (u,v) → 원본 좌표. 원본 발 중앙 = (src.w/2, src.h)
    fx, fy = src.width / 2, src.height
    ox, oy = pivot[0] + dx * RES, pivot[1] + dy * RES
    # 출력 u = ox + sx*(x-fx) + shear*(oy-v),  v = oy + sy*(y-fy). 기울기는 위로 갈수록 앞으로.
    a, b, c = 1 / sx, shear / sx, fx - (ox + shear * oy) / sx
    d, e, f = 0, 1 / sy, fy - oy / sy
    moved = src.transform(frame_size, Image.Transform.AFFINE, (a, b, c, d, e, f),
                          resample=Image.Resampling.BICUBIC)
    tile.alpha_composite(moved)
    return tile


def tint(tile, color, amount):
    if amount <= 0:
        return tile
    layer = Image.new("RGBA", tile.size, color + (0,))
    layer.putalpha(tile.getchannel("A").point(lambda a: int(a * amount)))
    out = tile.copy()
    out.alpha_composite(layer)
    return out


def glow(tile, color, strength):
    if strength <= 0:
        return tile
    mask = tile.getchannel("A").filter(ImageFilter.MaxFilter(2 * RES + 1)).filter(ImageFilter.GaussianBlur(RES * 2))
    halo = Image.new("RGBA", tile.size, color + (0,))
    halo.putalpha(mask.point(lambda a: int(a * strength)))
    halo.alpha_composite(tile)
    return halo


def ghost(tile, offset, alpha):
    trail = Image.new("RGBA", tile.size)
    faded = tile.copy()
    faded.putalpha(tile.getchannel("A").point(lambda a: int(a * alpha)))
    faded = tint(faded, (160, 230, 255), .6)
    trail.alpha_composite(faded, (int(offset * RES), 0))
    trail.alpha_composite(tile)
    return trail


def slash(tile, pivot, reach, height, progress, color=GOLD, width=3):
    """앞쪽으로 휘두르는 호. progress 0..1"""
    draw = ImageDraw.Draw(tile)
    cx, cy = pivot[0] + reach * RES * .2, pivot[1] - height * RES * .55
    r = reach * RES
    start = -120 + 150 * progress
    draw.arc((cx - r, cy - r, cx + r, cy + r), start - 70, start, fill=color + (230,), width=width * RES)
    draw.arc((cx - r * .8, cy - r * .8, cx + r * .8, cy + r * .8), start - 50, start,
             fill=(255, 255, 255, 200), width=RES)
    return tile


# 동작별 프레임 만들기 -----------------------------------------------------------

def frames(character, action, count, src, size, pivot, height):
    out = []
    for i in range(count):
        t = i / max(1, count)
        wave = math.sin(t * math.tau)
        kw = {}
        fx = []
        if action == "idle":
            kw = dict(sy=1 + .012 * wave, sx=1 - .008 * wave)
        elif action == "run":
            kw = dict(dy=-abs(math.sin(t * math.tau)) * 2, shear=.10, sy=1 - .02 * math.cos(t * math.tau * 2))
        elif action in ("jump_up",):
            kw = dict(sy=1.06, sx=.95)
        elif action in ("jump_down",):
            kw = dict(sy=.98, sx=1.01, shear=-.05)
        elif action == "jump":
            kw = dict(sy=1.05 - .07 * i, sx=.96 + .05 * i, shear=-.04 * i)
        elif action == "land":
            kw = dict(sy=.9, sx=1.07)
        elif action == "dash":
            kw = dict(shear=.22, dx=2 * i)
            fx.append(("ghost", -10 - 4 * i, .45))
        elif action == "command":
            kw = dict(shear=.06 * (1 - abs(1 - i)), dx=i)
            fx.append(("glow", (120, 240, 255), .5 * (1 - abs(1 - i))))
        elif action == "command_joint":
            k = math.sin(t * math.pi)
            kw = dict(sy=1 + .03 * k, shear=.05 * k)
            fx.append(("glow", GOLD, .9 * k))
        elif action == "buff":
            k = math.sin((i + .5) / count * math.pi)
            kw = dict(dy=-2 * k)
            fx.append(("glow", (140, 255, 180), .9 * k))
        elif action == "hit":
            kw = dict(dx=-2 + i, shear=-.08)
            fx.append(("tint", (255, 60, 80), .45 - .25 * i))
        elif action == "deploy":
            kw = dict(shear=.25, dx=3 * i)
            fx.append(("ghost", -12, .5 - .12 * i))
        elif action == "return":
            kw = dict(shear=-.15, dx=-3 * i)
            fx.append(("ghost", 12, .5 - .12 * i))
        elif action in ("attack", "skill2"):
            lunge = [0, 5, 3, 1][i] if count == 4 else 2
            kw = dict(dx=lunge, shear=.12 if i == 1 else .04)
            if i in (1, 2):
                fx.append(("slash", 30 if action == "attack" else 22, (i - 1 + .5) / 2))
            if action == "skill2":
                fx.append(("glow", (120, 220, 255), .6 if i == 2 else .2))
        elif action == "skill1":
            spin = [0, .1, .2, .3, .15, 0][i]
            kw = dict(dy=-3 * math.sin(i / 5 * math.pi), shear=spin)
            if 2 <= i <= 4:
                fx.append(("slash", 40, (i - 2) / 2))
        elif action == "skill3":
            k = math.sin(t * math.pi)
            kw = dict(sy=1 + .04 * k, dx=4 if i >= 4 else 0, shear=.15 if i == 4 else 0)
            fx.append(("glow", GOLD, .8 * k))
            if i == 4:
                fx.append(("slash", 44, .6))
        elif action == "ultimate":
            k = min(1, i / 4)
            kw = dict(dy=-6 * math.sin(i / 7 * math.pi), shear=.18 if i == 5 else 0)
            fx.append(("glow", GOLD, .4 + .6 * k))
            if i in (5, 6):
                fx.append(("slash", 56, (i - 5 + .5) / 2))
        elif action == "climb":
            kw = dict(dy=-2 * i, sx=.97 if i else 1.0, shear=-.03 if i else .03)
        elif action == "move":
            kw = dict(dy=-1 * abs(wave))
        tile = place(src, size, pivot, **kw)
        for effect in fx:
            if effect[0] == "glow":
                tile = glow(tile, effect[1], effect[2])
            elif effect[0] == "tint":
                tile = tint(tile, effect[1], effect[2])
            elif effect[0] == "ghost":
                tile = ghost(tile, effect[1], effect[2])
            elif effect[0] == "slash":
                tile = slash(tile, pivot, effect[1], height, effect[2])
        out.append(tile)
    return out


def main():
    spec = json.loads((ROOT / "docs/05_assets/animations.json").read_text(encoding="utf-8"))["characters"]
    for character, cfg in CHARACTERS.items():
        src = load(RAW / cfg["file"], cfg["height"])
        margin = 40 * RES
        size = (src.width + 2 * margin, src.height + 24 * RES)
        size = (size[0] + size[0] % 2, size[1])
        pivot = (size[0] // 2, size[1] - 6 * RES)
        for action, info in spec[character]["actions"].items():
            if info.get("source"):
                continue
            tiles = frames(character, action, info["frames"], src, size, pivot, cfg["height"])
            sheet = Image.new("RGBA", (size[0] * len(tiles), size[1]))
            for i, tile in enumerate(tiles):
                sheet.paste(tile, (i * size[0], 0))
            folder = (OUT / "lucid" / "lucid_01" / action) if character == "lucid" else (OUT / character / action)
            folder.mkdir(parents=True, exist_ok=True)
            sheet.save(folder / "body.png", optimize=True)
            meta = dict(frameWidth=size[0], frameHeight=size[1], frameCount=len(tiles), pivot=dict(x=pivot[0], y=pivot[1]),
                        resolution=RES, targetHeight=src.height,
                        layers=dict(body=dict(file="body.png")),
                        source=f"assets/raw/single/{cfg['file']} (임시 움직임, single_pose.py)")
            (folder / "sheet.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(character, action, sheet.size)


if __name__ == "__main__":
    main()

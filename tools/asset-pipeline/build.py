"""Build a horizontal sprite sheet per layer. Run with Python 3.10+ and Pillow."""
import argparse
import json
import math
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SLOTS = ("eyes", "bottom", "top", "onepiece", "shoes", "hair", "headAccessory", "handProp")
Point = tuple[int, int]


def inputs(raw: Path):
    """Select the newest numeric version per body or item, never by mtime."""
    for folder in sorted(raw.iterdir()):
        if not folder.is_dir():
            continue
        character = folder.name
        bodies = {}
        parts = {}
        for file in sorted(folder.glob("*.png")):
            match = re.fullmatch(re.escape(character) + r"_(.+)_v(\d+)", file.stem)
            if not match:
                print(f"건너뜀 (시트 이름 확인): {file.name}")
                continue
            name, version = match.groups()
            if name.endswith("_sheet"):
                key = name.removesuffix("_sheet")
                if character == "lucid":
                    key = key.removeprefix("body_")
                target = bodies
            elif character == "lucid" and name.startswith("body_"):
                key, target = name[5:], bodies
            elif character == "lucid" and name.split("_")[0] in SLOTS:
                key, target = name, parts
            else:
                print(f"건너뜀 (시트 이름 확인): {file.name}")
                continue
            if not key:
                raise ValueError(f"{file.name}: 동작 이름이 없습니다")
            if key in target:
                old, path = target[key]
                if old == int(version):
                    raise ValueError(f"같은 버전 중복: {path.name}, {file.name}")
                print(f"이전 버전 제외: {path.name if old < int(version) else file.name}")
                if old > int(version):
                    continue
            target[key] = (int(version), file)

        groups = {action: {"body": file} for action, (_, file) in bodies.items()}
        # Match the longest known action suffix so both item and action can contain "_".
        for key, (_, file) in parts.items():
            action = next((a for a in sorted(bodies, key=len, reverse=True)
                           if key.endswith("_" + a)), None)
            if not action:
                raise ValueError(f"{file.name}: 같은 동작의 몸 시트가 필요합니다")
            layer = key.removesuffix("_" + action)
            if not layer.partition("_")[2]:
                raise ValueError(f"{file.name}: 파츠 이름을 확인하세요")
            groups[action][layer] = file
        for action, layers in groups.items():
            if action in (".", ".."):
                raise ValueError(f"동작 이름 오류: {action}")
            yield character, action, layers


def frames(path: Path, cell: int, tolerance: int) -> list[Image.Image]:
    with Image.open(path, formats=["PNG"]) as png:
        if png.height != cell or png.width % cell:
            raise ValueError(f"{path.name}: {png.width}×{png.height}, {cell}×{cell} 한 줄이어야 합니다")
        image = png.convert("RGBA")
    # A pixel must be within tolerance in ALL three channels. Keep original alpha elsewhere.
    delta = ImageChops.difference(image.convert("RGB"), Image.new("RGB", image.size, "#ff00ff"))
    r, g, b = delta.split()
    key = ImageChops.lighter(r, ImageChops.lighter(g, b)).point(
        lambda distance: 255 if distance <= tolerance else 0)
    image.paste((0, 0, 0, 0), (0, 0, image.width, cell), key)
    return [image.crop((x, 0, x + cell, cell)) for x in range(0, image.width, cell)]


def foot(image: Image.Image) -> Point:
    """Y is the edge immediately below the last visible row, not its pixel index."""
    alpha = image.getchannel("A")
    bounds = alpha.getbbox()
    if not bounds:
        raise ValueError("불투명 픽셀이 없습니다")
    y = bounds[3]
    left, _, right, _ = alpha.crop((0, y - 1, image.width, y)).getbbox()
    return (left + right) // 2, y


def geometry(images, feet, cell, height):
    tallest = max(y - frame.getbbox()[1] for frame, (_, y) in zip(images["body"], feet))
    scale = height / tallest
    # Reserve margin for props, hair and shoes without scaling layers independently.
    half, above, below = cell / 2, cell * .94, cell * .06
    for layer in images.values():
        for frame, (x, y) in zip(layer, feet):
            if bounds := frame.getbbox():
                l, t, r, b = bounds
                half = max(half, x - l, r - x)
                above, below = max(above, y - t), max(below, b - y)
    width = 2 * (math.ceil(half * scale) + 1)
    size_y = math.ceil(max((above * scale + 1) / .94, below * scale / .06))
    return (width, size_y), (width // 2, round(size_y * .94)), scale


def pack(layer, feet, size, pivot, scale):
    width, h = size
    sheet = Image.new("RGBA", (width * len(layer), h))
    step = 1 / scale
    for index, (frame, (x, y)) in enumerate(zip(layer, feet)):
        # Sample the last foot pixel explicitly. Pillow maps output pixel centers (+0.5).
        dx = x + .5 - (pivot[0] + .5) * step
        dy = y - .5 - (pivot[1] - .5) * step
        tile = frame.transform(size, Image.Transform.AFFINE, (step, 0, dx, 0, step, dy),
                               resample=Image.Resampling.NEAREST)
        sheet.paste(tile, (index * width, 0))
    return sheet


def preview(sheet, width, pivot):
    factor = 3
    enlarged = sheet.resize((sheet.width * factor, sheet.height * factor), Image.Resampling.NEAREST)
    result = Image.new("RGBA", enlarged.size, "#172335")
    draw = ImageDraw.Draw(result)
    y = pivot[1] * factor
    for x in range(0, result.width, width * factor):
        draw.line((x, 0, x, result.height), "#40516b")
        mid = x + pivot[0] * factor
        draw.line((mid, 0, mid, result.height), "#48657c")
    result.alpha_composite(enlarged)
    draw.line((0, y, result.width, y), "#51e4c6")
    return result


def difference(a: Point, b: Point):
    return [a[0] - b[0], a[1] - b[1]]


def correct_sampling(sheets, count, size, pivot):
    """If a fine sole vanishes during sampling, translate all layers by the same pixels."""
    width, height = size
    boxes = [(i * width, 0, (i+1) * width, height) for i in range(count)]
    shifts = []
    for i, box in enumerate(boxes):
        tile = sheets["body"].crop(box)
        if not tile.getbbox():
            raise ValueError(f"{i+1}번 칸: 축소 후 빈 프레임")
        shifts.append(difference(pivot, foot(tile)))
    if not any(dx or dy for dx, dy in shifts):
        return sheets, size, pivot, shifts

    # Grow the frame if a correction would crop a layer. Never wrap into a neighbour.
    half = width // 2 + max(abs(dx) for dx, _ in shifts)
    for key, sheet in sheets.items():
        for box, (_, dy) in zip(boxes, shifts):
            bounds = sheet.crop(box).getbbox()
            if bounds and bounds[3] + dy > height:
                height = bounds[3] + dy
    corrected = {}
    for key, sheet in sheets.items():
        result = Image.new("RGBA", (count * 2 * half, height))
        for i, (box, (dx, dy)) in enumerate(zip(boxes, shifts)):
            result.paste(sheet.crop(box), (i * 2 * half + half - pivot[0] + dx, dy))
        corrected[key] = result
    return corrected, (half * 2, height), (half, pivot[1]), shifts


def build_group(character, action, paths, output, cell, height, tolerance):
    images = {key: frames(path, cell, tolerance) for key, path in paths.items()}
    count = len(images["body"])
    for key, layer in images.items():
        if len(layer) != count:
            raise ValueError(f"{paths[key].name}: 몸은 {count}칸, 파츠는 {len(layer)}칸입니다")
    feet = []
    for i, frame in enumerate(images["body"]):
        try:
            feet.append(foot(frame))
        except ValueError as exc:
            raise ValueError(f"{paths['body'].name} {i+1}번 칸: {exc}") from exc
    size, pivot, scale = geometry(images, feet, cell, height)
    sheets = {key: pack(layer, feet, size, pivot, scale) for key, layer in images.items()}
    sheets, size, pivot, shifts = correct_sampling(sheets, count, size, pivot)
    width, h = size
    reference = (cell // 2, round(cell * .94))
    report = []
    for i, source in enumerate(feet):
        tile = sheets["body"].crop((i * width, 0, (i+1) * width, h))
        residual = difference(foot(tile), pivot)
        if any(shifts[i]):
            print(f"검수 필요: {character}/{action} {i+1}번 칸 축소 보정 {shifts[i]}")
        report.append(dict(frame=i+1, sourceFoot=source, beforePx=difference(source, reference),
                           offsetPx=difference(reference, source), samplingShiftPx=shifts[i],
                           afterPx=residual))

    selected = {}
    for key in sorted(paths):
        slot = key.partition("_")[0]
        if slot in SLOTS:
            selected.setdefault(slot, key)
    if "onepiece" in selected:
        selected.pop("bottom", None)
        selected.pop("top", None)
    order = ["body"] + [selected[s] for s in SLOTS if s in selected]
    merged = sheets["body"].copy()
    for key in order[1:]:
        merged.alpha_composite(sheets[key])

    dest = output / character / action
    dest.mkdir(parents=True, exist_ok=True)
    for key, sheet in sheets.items():
        sheet.save(dest / (key + ".png"))
        if key != "body":
            preview(Image.alpha_composite(sheets["body"], sheet), width, pivot).save(
                dest / (key + ".preview.png"))
    merged.save(dest / "composite.png")
    preview(merged, width, pivot).save(dest / "preview.png")
    meta = dict(character=character, action=action, frameCount=count, frameWidth=width,
                frameHeight=h, pivot=dict(x=pivot[0], y=pivot[1]), scale=scale,
                targetHeight=height, cellSize=cell, tolerance=tolerance, previewLayers=order,
                layers={key: dict(file=key + ".png", source=p.name) for key, p in paths.items()})
    for name, content in [("sheet", meta), ("alignment", dict(reference=reference, frames=report))]:
        (dest / (name + ".json")).write_text(json.dumps(content, ensure_ascii=False, indent=2)
                                           + "\n", encoding="utf-8")
    print(f"{character}/{action}: {count}칸, {width}×{h}, 기준점 {pivot}, 레이어 {len(paths)}개")


def main():
    parser = argparse.ArgumentParser(description="레트로니아 캐릭터 PNG 시트 가공")
    parser.add_argument("--raw", type=Path, default=ROOT / "assets/raw")
    parser.add_argument("--out", type=Path, default=ROOT / "assets/game")
    parser.add_argument("--cell", type=int, default=512)
    parser.add_argument("--height", type=int, default=72)
    parser.add_argument("--tolerance", type=int, default=24)
    args = parser.parse_args()
    if args.cell < 1 or args.height < 1 or not 0 <= args.tolerance < 255:
        parser.error("cell, height는 양수, tolerance는 0~254여야 합니다")
    raw, out = args.raw.resolve(), args.out.resolve()
    if raw.is_relative_to(out) or out.is_relative_to(raw) or out.is_relative_to((ROOT / "assets/raw").resolve()):
        parser.error("원본과 결과 폴더를 분리하세요")
    try:
        jobs = list(inputs(raw))
        if not jobs:
            parser.error(f"{raw}에 가공할 캐릭터 시트가 없습니다. 파일 이름을 확인하세요")
        for character, action, layers in jobs:
            build_group(character, action, layers, out, args.cell, args.height, args.tolerance)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()

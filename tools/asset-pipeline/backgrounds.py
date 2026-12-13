"""스테이지 배경: assets/raw/backgrounds/<id>_v<n>.jpg → assets/game/backgrounds/<id>.jpg + backgrounds.json

groundLine 은 원본 그림에서 캐릭터 발이 닿을 높이(px). 게임은 이 줄을 바닥선(groundY)에 맞춘다.
    python tools/asset-pipeline/backgrounds.py
"""
import json
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "assets/raw/backgrounds"
OUT = ROOT / "assets/game/backgrounds"

# 원본 1493x640 기준 눈대중 측정값. 그림이 바뀌면 다시 잰다.
GROUND = {
    "log_snow_cliffs": 556,
    "log_aurora_cliffs": 506,
    "log_forest_edge": 510,
    "log_deep_forest": 522,
    "log_ice_cave": 582,
    "log_castle_approach": 560,
    "log_castle_hall": 598,
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    latest = {}
    for file in sorted(RAW.glob("*.jpg")) + sorted(RAW.glob("*.png")):
        match = re.fullmatch(r"(.+)_v(\d+)", file.stem)
        if not match:
            print("건너뜀 (이름 확인):", file.name)
            continue
        key, version = match[1], int(match[2])
        if key not in latest or latest[key][0] < version:
            latest[key] = (version, file)
    index = {}
    for key, (_, file) in sorted(latest.items()):
        if key not in GROUND:
            raise ValueError(f"{file.name}: GROUND 에 바닥 높이를 적어 주세요")
        image = Image.open(file).convert("RGB")
        image.save(OUT / f"{key}.jpg", quality=86, optimize=True, progressive=True)
        top = image.crop((0, 0, image.width, 4)).resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
        low = image.crop((0, image.height - 4, image.width, image.height)).resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
        index[key] = dict(file=f"{key}.jpg", width=image.width, height=image.height,
                          groundLine=GROUND[key], topColor="#%02x%02x%02x" % top, bottomColor="#%02x%02x%02x" % low)
        print(key, image.size)
    (OUT / "backgrounds.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

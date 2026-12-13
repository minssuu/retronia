"""Synthetic fixtures only. No project raw files are read or written."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

from build import build_group, frames, inputs

HERE = Path(__file__).resolve().parent
SHIFTS = [(-18, 9), (13, -22), (24, 16), (-7, -5)]
MAGENTA = (255, 0, 255)
FRINGE = (241, 15, 239)


def sample(raw):
    folder = raw / "lucid"
    folder.mkdir(parents=True)
    for layer in ("idle_sheet", "eyes_black_idle", "onepiece_white_idle", "hair_bob_black_idle"):
        image = Image.new("RGB", (512 * len(SHIFTS), 512), MAGENTA)
        draw = ImageDraw.Draw(image)
        for i, (dx, dy) in enumerate(SHIFTS):
            x = 512 * i + 256 + dx
            y = 481 + dy

            def rect(left, top, right, bottom, color):
                draw.rectangle((x + left * 6, y + top * 6, x + right * 6 - 1,
                                y + bottom * 6 - 1), fill=color)

            rect(-36, -66, -32, -52, FRINGE)
            if layer == "idle_sheet":
                for box in [(-16, -72, 16, -36), (-20, -68, 20, -40), (-10, -36, 10, -10),
                            (-14, -32, 14, -15), (-10, -10, -2, 0), (2, -10, 10, 0)]:
                    rect(*box, "#ffce99")
            elif layer.startswith("eyes"):
                for start in (-6, 10):
                    rect(start, -55, start + 4, -47, "#151628")
            elif layer.startswith("hair"):
                rect(-17, -74, 17, -61, "#525779")
                rect(-21, -69, -12, -38, "#383c5e")
                rect(-20, -65, 21, -59, "#383c5e")
                rect(16, -66, 21, -42, "#383c5e")
            else:
                rect(-10, -35, 10, -10, "#ffffff")
                rect(-13, -18, 13, -9, "#e6e9ff")
                rect(-10, -25, 10, -22, "#2fb3ba")
        image.save(folder / f"lucid_{layer}_v1.png")


def run(raw, out, *extra):
    return subprocess.run([sys.executable, "-B", str(HERE / "build.py"), "--raw", str(raw),
                           "--out", str(out), *extra], check=True, capture_output=True)


def load(path):
    with Image.open(path) as image:
        return image.convert("RGBA")


class PipelineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.raw = Path(tmp.name) / "원본"
        cls.out = Path(tmp.name) / "결과"
        sample(cls.raw)
        run(cls.raw, cls.out)
        cls.folder = cls.out / "lucid/idle"
        cls.meta = json.loads((cls.folder / "sheet.json").read_text(encoding="utf-8"))

    def tiles(self, layer):
        sheet = load(self.folder / (layer + ".png"))
        w, h = self.meta["frameWidth"], self.meta["frameHeight"]
        self.assertEqual(sheet.size, (4 * w, h))
        return [sheet.crop((i*w, 0, (i+1)*w, h)) for i in range(4)]

    def test_foot_and_size(self):
        report = json.loads((self.folder / "alignment.json").read_text(encoding="utf-8"))
        self.assertEqual([f["beforePx"] for f in report["frames"]], list(map(list, SHIFTS)))
        self.assertEqual([f["afterPx"] for f in report["frames"]], [[0, 0]] * 4)
        self.assertEqual(self.meta["action"], "idle")
        self.assertEqual(self.meta["frameCount"], 4)
        for tile in self.tiles("body"):
            left, top, right, bottom = tile.getbbox()
            self.assertEqual(bottom - top, 72)
            self.assertEqual((left + right) // 2, self.meta["pivot"]["x"])
            self.assertEqual(bottom, self.meta["pivot"]["y"])

    def test_keying(self):
        for name in [*self.meta["layers"], "composite", "preview"]:
            image = load(self.folder / (name + ".png"))
            colors = image.getcolors(image.width * image.height)
            self.assertFalse(any(c[:3] in (MAGENTA, FRINGE) for _, c in colors))
        path = self.raw / "lucid/lucid_idle_sheet_v1.png"
        self.assertEqual(frames(path, 512, 0)[0].getpixel((24, 100)), (*FRINGE, 255))
        self.assertEqual(frames(path, 512, 24)[0].getpixel((24, 100)), (0, 0, 0, 0))

    def test_offsets_and_composite(self):
        x, y = self.meta["pivot"]["x"], self.meta["pivot"]["y"]
        for key in self.meta["layers"]:
            tiles = self.tiles(key)
            self.assertTrue(all(t.tobytes() == tiles[0].tobytes() for t in tiles))
        for eyes, full in zip(self.tiles("eyes_black"), self.tiles("composite")):
            self.assertEqual(eyes.getbbox(), (x-6, y-55, x+14, y-47))
            self.assertEqual(full.getpixel((x-4, y-50)), (21, 22, 40, 255))
            self.assertEqual(full.getpixel((x, y-24)), (47, 179, 186, 255))
            self.assertEqual(full.getpixel((x, y-73)), (82, 87, 121, 255))
        self.assertTrue((self.folder / "eyes_black.preview.png").is_file())

    def test_log_fractional_scale_and_thin_sole(self):
        with tempfile.TemporaryDirectory() as temp:
            raw = Path(temp) / "raw"
            out = Path(temp) / "game"
            (raw / "log").mkdir(parents=True)
            image = Image.new("RGB", (1024, 512), MAGENTA)
            draw = ImageDraw.Draw(image)
            draw.rectangle((180, 46, 331, 480), "orange")
            draw.rectangle((692, 46, 843, 479), "orange")
            # Isolated one-pixel toes can both miss the nearest-neighbour sample grid.
            draw.point((703, 480), "orange")
            draw.point((833, 480), "orange")
            image.save(raw / "log/log_run_sheet_v1.png")
            run(raw, out)
            dest = out / "log/run"
            report = json.loads((dest / "alignment.json").read_text(encoding="utf-8"))
            self.assertEqual(report["frames"][1]["samplingShiftPx"], [0, 1])
            self.assertTrue(all(f["afterPx"] == [0, 0] for f in report["frames"]))
            self.assertEqual(load(dest / "body.png").tobytes(), load(dest / "composite.png").tobytes())

    def test_invalid_inputs(self):
        body = self.raw / "lucid/lucid_idle_sheet_v1.png"
        with self.assertRaisesRegex(ValueError, "한 줄"):
            frames(body, 384, 24)
        with tempfile.TemporaryDirectory() as root:
            part = Path(root) / "part.png"
            Image.new("RGB", (512, 512), MAGENTA).save(part)
            with self.assertRaisesRegex(ValueError, "파츠는 1칸"):
                build_group("lucid", "idle", {"body": body, "eyes_black": part},
                            Path(root), 512, 72, 24)
            with self.assertRaisesRegex(ValueError, "1번 칸"):
                build_group("log", "idle", {"body": part}, Path(root), 512, 72, 24)

    def test_multiword_actions_and_numeric_version(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / "lucid"
            folder.mkdir()
            for name in ("jump_up_sheet_v2", "jump_up_sheet_v10", "up_sheet_v1", "hair_bob_jump_up_v3"):
                (folder / f"lucid_{name}.png").touch()
            groups = {action: paths for _, action, paths in inputs(Path(root))}
            self.assertEqual(groups["jump_up"]["body"].name, "lucid_jump_up_sheet_v10.png")
            self.assertIn("hair_bob", groups["jump_up"])


if __name__ == "__main__":
    if sys.argv[1:] == ["--demo"]:
        with tempfile.TemporaryDirectory() as temp:
            raw = Path(temp) / "raw"
            sample(raw)
            dest = HERE.parents[1] / "docs/08_tests/results/asset-pipeline-demo"
            run(raw, dest)
            print(dest)
    else:
        unittest.main()

"""보스 균열 프레임 시트: 등장 8 + 일렁임 32(반복) + 정화 32 / 핵 24(반복) + 광선 12(반복)."""
import math, random, sys
from pathlib import Path
from PIL import Image, ImageDraw
TAU = math.tau
X0, Y0, CW, CH = 40, 22, 176, 224          # 256칸 좌표에서 잘라 쓰는 창
RC = (128, 152)                            # 정화 고리의 중심

VOID = (20, 6, 16, 205)
FILL = [(52, 12, 30, 215), (84, 18, 40, 205), (118, 28, 50, 200), (150, 44, 62, 200)]
EDGE = (214, 112, 118, 190)
RIM = (240, 208, 184, 205)
CORE = [(214, 58, 78, 235), (240, 98, 108, 245), (255, 176, 170, 255)]
WIRE = (190, 112, 108, 170)
TEAL = [(16, 52, 62, 220), (28, 84, 90, 215), (60, 130, 126, 210), (120, 190, 178, 215)]
TEDGE = (160, 232, 212, 215)
TRIM = (222, 248, 240, 230)

unit = lambda v: max(0., min(1., v))
ease = lambda v: unit(v) ** 2 * (3 - 2 * unit(v))
mix = lambda a, b, u: tuple(round(p + (q - p) * u) for p, q in zip(a, b))
al = lambda col, k: (*col[:3], round(col[3] * unit(k)))


class Cell:
    def __init__(self, w=256, h=256):
        self.im = Image.new('RGBA', (w, h)); self.d = ImageDraw.Draw(self.im)
    def poly(self, pts, col): self.d.polygon([(round(x), round(y)) for x, y in pts], fill=col)
    def line(self, a, b, col, w=1): self.d.line([round(a[0]), round(a[1]), round(b[0]), round(b[1])], fill=col, width=w)
    def sq(self, x, y, s, col, hollow=False):
        x, y = round(x), round(y)
        self.d.rectangle([x, y, x + s - 1, y + s - 1], fill=None if hollow else col, outline=col)


def subdivide(pts, n, seed, amp):
    """굵은 뼈대를 n마디의 들쭉날쭉한 가지로 나눈다."""
    r = random.Random(seed); out = []
    L = [0]
    for a, b in zip(pts, pts[1:]): L.append(L[-1] + math.dist(a, b))
    for i in range(n + 1):
        s = L[-1] * i / n; k = 0
        while k < len(L) - 2 and L[k + 1] < s: k += 1
        u = (s - L[k]) / (L[k + 1] - L[k]); a, b = pts[k], pts[k + 1]
        dx, dy = b[0] - a[0], b[1] - a[1]; m = math.hypot(dx, dy)
        j = 0 if i in (0, n) else amp * r.uniform(.45, 1) * (1 if i % 2 else -1)
        out.append((a[0] + dx * u - dy / m * j, a[1] + dy * u + dx / m * j))
    return out


class Branch:
    def __init__(self, pts, width, sway, phase, seed, stagger=0):
        self.p, self.w, self.sway, self.ph, self.stagger = pts, width, sway, phase, stagger
        r = random.Random(seed)
        self.L = [0]
        for a, b in zip(pts, pts[1:]): self.L.append(self.L[-1] + math.dist(a, b))
        self.f = [(r.uniform(.34, .6), r.uniform(.8, 1.2), r.uniform(.75, 1.2), r.random() * TAU, r.random() * TAU) for _ in pts]

    def pose(self, th, g=1., gain=1.):
        """th: 반복 위상(0..tau). g: 자라난 정도. 파동은 중심에서 끝으로 흐른다."""
        out, n = [], len(self.p); T = self.L[-1]
        for i, (x, y) in enumerate(self.p):
            s = self.L[i] / T
            a = self.p[max(0, i - 1)]; b = self.p[min(n - 1, i + 1)]
            dx, dy = b[0] - a[0], b[1] - a[1]; m = math.hypot(dx, dy) or 1
            k = self.sway * gain * (.12 + s ** 1.25)
            v = k * (math.sin(th - s * 4.2 + self.ph) + .38 * math.sin(2 * th - s * 7.5 + self.ph * 1.7))
            e = .35 * k * math.sin(th - s * 3 + self.ph + 1.9)
            out.append((x - dy / m * v + dx / m * e, y + dx / m * v + dy / m * e))
        if g >= 1: return out
        lim = max(0, g) * T; cut = [out[0]]
        for i in range(1, n):
            if self.L[i] <= lim: cut.append(out[i]); continue
            u = (lim - self.L[i - 1]) / (self.L[i] - self.L[i - 1])
            if u > .02: a, b = out[i - 1], out[i]; cut.append((a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u))
            break
        return cut

    def draw(self, c, th, g=1., gain=1., heat=0., pal=(FILL, EDGE, RIM, CORE)):
        fill, edge, rim, core = pal
        P = self.pose(th, g, gain); n = len(P)
        if n < 2: return P
        tot = len(self.p) - 1; seg = []
        for i in range(n - 1):
            a, b = P[i], P[i + 1]; dx, dy = b[0] - a[0], b[1] - a[1]; m = math.hypot(dx, dy)
            if m < 1.2: continue
            q, wl, wr, h1, h2 = self.f[i]; s = i / tot
            w = self.w(s) * (1 + .42 * math.sin(th - s * 6 + self.ph)) * min(1, m / 9)
            nx, ny = dy / m, -dx / m
            l = (a[0] + dx * q + nx * w * wl, a[1] + dy * q + ny * w * wl)
            r = (a[0] + dx * (q + .1) - nx * w * wr, a[1] + dy * (q + .1) - ny * w * wr)
            mid = (a[0] + dx * q, a[1] + dy * q)
            glow = math.cos(th - s * 5.2 + self.ph)                      # 가지를 타고 흐르는 빛
            lv = lambda h, o: fill[max(0, min(3, round(1.25 + o + .55 * math.sin(th + h) + .8 * glow + heat)))]
            c.poly([a, l, mid], lv(h1, .5)); c.poly([mid, l, b], lv(h1 + 1.4, .1))
            c.poly([a, r, mid], lv(h2, -.3)); c.poly([mid, r, b], lv(h2 + 1.4, -.8))
            seg.append((a, b, l, r, mid, w, glow))
        for a, b, l, r, mid, w, glow in seg:
            if w > 5: c.line(l, mid, al(edge, .7)); c.line(mid, r, al(edge, .55))
            left = l[0] <= r[0]; hi, lo = (l, r) if left else (r, l)
            c.line(a, lo, edge); c.line(lo, b, edge)
            c.line(a, hi, rim if glow > -.35 else edge); c.line(hi, b, edge if glow < .3 else rim)
        for i, (a, b, l, r, mid, w, glow) in enumerate(seg):
            pulse = math.cos(2 * th - i / tot * 7.5 + self.ph)
            c.line(a, b, core[2 if pulse > .72 else 1 if pulse > -.2 else 0], 2 if self.w(i / tot) > 6.5 or pulse > .82 else 1)
        return P


def hook(c, p, d, up, k, pulse, size=4):
    """회로 갈고리: 가지에서 꺾여 나와 작은 네모로 끝난다."""
    if k <= 0: return
    x, y = p; a = (x + d * 5 * k, y); b = (x + d * 11 * k, y - up * 6 * k); e = (b[0], b[1] - up * 6 * k)
    col = RIM if pulse > .55 else WIRE
    c.line(p, a, col); c.line(a, b, col); c.line(b, e, col)
    if k > .7: c.sq(e[0] - size // 2, e[1] - (size if up > 0 else 0), size, col, True)


taper = lambda w0, w1: (lambda s: w0 + (w1 - w0) * s)
HUB = (126, 183)
MAIN = Branch([(126, 184), (124, 164), (122, 140), (132, 115), (115, 91), (148, 66), (146, 38)], lambda s: 9.5 * (1 - .42 * s), 11, 0, 3)
ARMS = [
    Branch(subdivide([(128, 184), (131, 207), (138, 226), (140, 241)], 9, 5, 2.6), taper(5.5, 2.6), 6, 2.2, 5, .1),
    Branch(subdivide([(126, 186), (111, 170), (98, 160), (95, 147)], 8, 8, 2.4), taper(5.5, 2.4), 9, 4.1, 8, .15),
    Branch(subdivide([(128, 187), (144, 166), (148, 156), (149, 141)], 8, 9, 2.4), taper(5.5, 2.4), 9, 1.1, 9, .22),
    Branch(subdivide([(124, 190), (113, 195), (105, 204), (91, 205), (86, 222)], 9, 12, 2.4), taper(5.2, 2.4), 8, 5.3, 12, .18),
]
SHARDS = [Branch(subdivide([(126 + 5 * math.cos(a), 182 + 5 * math.sin(a)), (126 + 24 * math.cos(a), 182 + 21 * math.sin(a))], 3, 40 + i, 1.8), taper(5, 2), 2.4, i * 1.9, 40 + i, .05)
          for i, a in enumerate((-2.75, -.42, .35, 2.45, 1.9))]
HOOKS = [(0, 5, -1, 1), (0, 1, 1, 1), (0, 1, -1, 1), (1, 6, 1, 1), (1, 8, 1, 1), (2, 7, -1, 1), (4, 7, -1, 1), (4, 5, -1, 1), (3, 6, 1, 1)]
rr = random.Random(77)
MOTES = [dict(x=rr.choice((-1, 1)) * rr.uniform(8, 46), y=rr.uniform(-34, 52), up=rr.uniform(26, 58), dx=rr.uniform(-9, 9), ph=rr.random(), n=rr.choice((1, 1, 2)),
              s=rr.choice((2, 2, 3, 4)), hollow=rr.random() < .4, col=rr.choice((EDGE, RIM, CORE[0], (200, 60, 84, 210)))) for _ in range(24)]


def crack(c, u, g=1., gain=1., fade=1., motes=1.):
    """u: 반복 0..1, g: 성장 0..1"""
    th = u * TAU
    if g > .15:      # 갈라진 틈의 어둠이 숨쉬듯 벌어진다
        for i in range(6):
            a = i / 6 * TAU + .4; r = 25 * ease(g * 1.3) * (1 + .22 * math.sin(th + i * 2.1))
            c.poly([(126, 178), (126 + r * math.cos(a - .5), 178 + r * .95 * math.sin(a - .5)), (126 + r * .8 * math.cos(a + .35), 178 + r * .8 * math.sin(a + .35))], al(VOID, .62 * fade))
    drawn = {}
    for i, b in enumerate(ARMS): drawn[i + 1] = b.draw(c, th, unit((g - b.stagger) / (1 - b.stagger)), gain)
    for b in SHARDS: b.draw(c, th, unit(g * 1.6), gain)
    drawn[0] = MAIN.draw(c, th, unit((g - .08) / .92), gain)
    for j, (b, i, d, up) in enumerate(HOOKS):
        P = drawn[b]
        if i < len(P): hook(c, P[i], d, up, ease((g - .45) * 2.4 - j * .05), math.cos(th - j * 1.3))
    for j, m in enumerate(MOTES):
        v = (u * m['n'] + m['ph']) % 1; a = math.sin(math.pi * v) * unit(g * 1.7 - .5) * motes
        if a < .12: continue
        s = max(1, m['s'] - (v > .8)); q = round(a * 4) / 4
        c.sq(HUB[0] + m['x'] + m['dx'] * math.sin(v * 3), HUB[1] + m['y'] * .8 - 4 - m['up'] * v, s, al(m['col'], q), m['hollow'] and s > 2)


def shard(c, x, y, ang, L, W, light, tint):
    """마름모 조각. tint 0=붉음 1=청록"""
    F = [mix(a, b, tint) for a, b in zip(FILL, TEAL)]; E, R = mix(EDGE, TEDGE, tint), mix(RIM, TRIM, tint)
    ca, sa = math.cos(ang), math.sin(ang); pt = lambda f, s: (x + ca * f - sa * s, y + sa * f + ca * s)
    a, b, l, r, m = pt(L, 0), pt(-L, 0), pt(L * .12, W), pt(-L * .06, -W), pt(0, 0)
    k = lambda o: F[max(0, min(3, round(1.4 + o + light)))]
    if L < 3: c.line(a, b, E); return
    c.poly([a, l, m], k(.9)); c.poly([m, l, b], k(0)); c.poly([a, r, m], k(-.2)); c.poly([m, r, b], k(-1))
    c.line(a, b, al(E, .8)); c.line(a, r, E); c.line(r, b, E); c.line(a, l, R); c.line(l, b, R if light > 0 else E)


def star(c, x, y, r, rot=0., halo=TEAL[1], col=(255, 255, 250, 255), minor=.45, soft=(200, 240, 228, 235), thin=1.):
    if r < 1.5: c.sq(x, y, 1, col); return
    for k, (R, w, cc) in enumerate(((r * 1.16, .26, halo), (r, .13, soft), (r * .82, .075, col))):
        if R < 2: continue
        for o, m in ((math.pi / 4, minor), (0, 1)):
            for i in range(4):
                a = rot + o + i * math.pi / 2; h = max(.8, R * m * w * thin)
                c.poly([(x + R * m * math.cos(a), y + R * m * math.sin(a)), (x - h * math.sin(a), y + h * math.cos(a)), (x - h * math.cos(a), y - h * math.sin(a)), (x + h * math.sin(a), y - h * math.cos(a))], cc)
    s = max(1, round(r * .13)); c.poly([(x - s, y), (x, y - s), (x + s, y), (x, y + s)], col)


def purify(c, q, u, with_crack=True):
    """갈라진 가지가 끝부터 거둬지며 조각이 떨어지고, 청록으로 식어 별 하나로 모인다."""
    if with_crack and q < .42: crack(c, u, 1 - ease(q / .42) * .97, 1 + q * 1.4, 1 - q / .42, 1 - q / .42)
    x, y = RC; n = 13
    src = [b.p[-1] for b in ARMS] + MAIN.p[2:]
    for i in range(n):
        d = i / n * .1; v = ease((q - .03 - d) / .3)
        if v <= 0: continue
        inn = ease((q - .36 - d * .6) / .38)
        if inn >= 1: continue
        base = i / n * TAU - math.pi / 2; ang = base + 1.1 * ease(q / .4) + 3.6 * inn ** 1.3
        R = 66 * (1 - inn) + 6 * math.sin(math.pi * v)
        tx, ty = x + R * math.cos(ang), y + R * math.sin(ang)
        s0 = src[i % len(src)]; px, py = s0[0] + (tx - s0[0]) * v, s0[1] + (ty - s0[1]) * v
        L = (3 + 11 * v) * (1 - .55 * inn); tint = ease((q - .2 - d) / .22)
        shard(c, px, py, ang + (1 - v) * 2.4 + inn * 1.45, L, L * .34, .7 * math.sin(q * 16 + i * 1.7), tint)
        if inn > .08 and i % 2:          # 끌려오는 잔상 네모
            for k in (1, 2): a = ang - .2 * k; c.sq(x + (R + 6 * k) * math.cos(a), y + (R + 6 * k) * math.sin(a), 3 - k, al(TEDGE, .75 / k))
    s = ease((q - .5) / .24); f = ease((q - .84) / .16)
    dq = unit((q - .56) / .3)
    if 0 < dq < 1:                       # 봉인 마름모가 돌며 조여 든다
        R = 44 * (1 - ease(dq)) + 9; a0 = (1 - ease(dq)) * .9
        P = [(x + R * math.cos(a0 + k * math.pi / 2), y + R * math.sin(a0 + k * math.pi / 2)) for k in range(4)]
        for k in range(4): c.line(P[k], P[(k + 1) % 4], al(TEDGE, min(1, dq * 5, (1 - dq) * 4)), 2)
    if s > 0:
        r = (30 + 5 * math.sin(q * 22)) * s * (1 - f)
        star(c, x, y, r, 0)
    if q > .7:
        for i in range(10):
            v = unit((q - .7 - i % 3 * .03) / .27)
            if 0 < v < 1: a = i * 2.4; R = 8 + (18 + i % 4 * 7) * ease(v); c.sq(x + R * math.cos(a), y + R * math.sin(a) - 9 * v, 2 if v < .6 else 1, al(TEDGE, 1 - v * .8))


# ---- 핵(5-5) ----
def radial(seed=21, n=11):
    r = random.Random(seed); out = []
    for i in range(n):
        a = i / n * TAU + r.uniform(-.06, .06) - math.pi / 2 + .15; L = r.uniform(98, 114); bend = r.uniform(-.26, .26)
        pts = [(128 + L * s * math.cos(a + bend * s * s), 128 + L * s * math.sin(a + bend * s * s)) for s in (.06, .3, .55, .8, 1)]
        out.append(Branch(subdivide(pts, 8, seed + i, 3.4), taper(6, 3.2), 9, i * TAU * 3 / n, seed + i))
    return out
RAD = radial()


def core(c, u):
    th = u * TAU
    for i in range(9):
        a = i / 9 * TAU + .2; r = 40 * (1 + .2 * math.sin(th + i * 2.3))
        c.poly([(128, 128), (128 + r * math.cos(a - .4), 128 + r * math.sin(a - .4)), (128 + r * .7 * math.cos(a + .3), 128 + r * .7 * math.sin(a + .3))], al(VOID, .75))
    for i, b in enumerate(RAD):
        P = b.draw(c, th)
        for j, k in ((4, 1), (7, 2)):
            if (i + k) % 3: hook(c, P[j], 1 if P[j][0] > 128 else -1, 1 if (i + j) % 2 else -1, 1, math.cos(th - j + i))
    for j in range(26):
        n = 1 + j % 2; v = (u * n + j * .381) % 1; a = j * 2.399; R = 30 + 88 * v; s = (2, 3, 2, 4)[j % 4]
        q = round(math.sin(math.pi * v) * 4) / 4
        if q > 0: c.sq(128 + R * math.cos(a + .25 * v), 128 + R * math.sin(a + .25 * v), s, al((EDGE, RIM, CORE[0])[j % 3], q), j % 4 == 3)
    r = 42 + 9 * math.sin(th) + 4 * math.sin(3 * th + 1)
    star(c, 128, 128, r, 0, halo=(120, 18, 42, 215), minor=.36 + .1 * math.sin(2 * th), thin=.62, soft=(255, 206, 196, 240), col=(255, 250, 240, 255))


# ---- 광선(5-5 방화벽 스캔) : 가로로 이어 붙는 256x96 ----
def beam(c, u, w=1.):
    H = 48; teeth = 20
    hw = 11 * w
    c.d.rectangle([0, round(H - hw), 255, round(H + hw)], fill=(96, 14, 38, 225))
    for side in (-1, 1):
        for layer in (0, 1):
            for i in range(-2, teeth + 2):
                x = (i + u * (1 + layer) + layer * .5) * 256 / teeth  # 톱니 모양은 화면 좌표만 따라가야 이어 붙는다
                s = math.sin((x / 256) * TAU * 3 + layer * 2 + side); hh = (8 + 5 * s + 3 * math.sin((x / 256) * TAU * 7 + u * TAU)) * w * (1 - .25 * layer)
                b = H + side * hw; t = (x + 9, b + side * hh); a0, a1 = (x - 5, b), (x + 10, b)
                c.poly([a0, t, a1], FILL[2 - layer]); c.line(a0, t, RIM if layer == 0 else EDGE); c.line(t, a1, EDGE)
    c.d.line([0, round(H - hw), 255, round(H - hw)], fill=EDGE); c.d.line([0, round(H + hw), 255, round(H + hw)], fill=EDGE)
    for x in range(256):                 # 안쪽을 흐르는 결
        for k, (yy, sp, col) in enumerate(((-8, 2, FILL[3]), (8, 2, FILL[3]), (-5, 3, CORE[0]), (5, 3, CORE[0]))):
            if math.sin((x / 256 - u) * TAU * sp + k * 1.4) > .1: c.sq(x, H + yy * w, 1, col)
        e = 2 + 1.4 * math.sin((x / 256 - u) * TAU * 4); e *= w
        c.d.line([x, round(H - e - 1), x, round(H + e + 1)], fill=CORE[1]); c.d.line([x, round(H - e * .5), x, round(H + e * .5)], fill=(255, 238, 226, 255))
    for j in range(16):
        v = (u + j * .381) % 1; x = (j * 53 + 40 * v) % 256; s = 1 if j % 2 else -1; q = round(math.sin(math.pi * v) * 4) / 4
        if q > 0: c.sq(x, H + s * (hw + 6 + 20 * v), 2 + j % 2, al((EDGE, RIM, CORE[0])[j % 3], q), False)


def sheets():
    N = dict(appear=8, idle=32, close=32)
    cells = []
    for i in range(8): c = Cell(); crack(c, (i - 8) / 32 % 1, ease((i + 1.6) / 9.6), 1.5 - .5 * i / 8); cells.append(c.im)
    for i in range(32): c = Cell(); crack(c, i / 32); cells.append(c.im)
    for i in range(32): c = Cell(); purify(c, (i + .5) / 32, (i / 32) % 1); cells.append(c.im)
    A = Image.new('RGBA', (9 * CW, 8 * CH))
    for i, im in enumerate(cells): A.paste(im.crop((X0, Y0, X0 + CW, Y0 + CH)), (i % 9 * CW, i // 9 * CH))
    B = Image.new('RGBA', (6 * 256, 4 * 256 + 2 * 96))
    for i in range(24): c = Cell(); core(c, i / 24); B.paste(c.im, (i % 6 * 256, i // 6 * 256))
    for i in range(12): c = Cell(256, 96); beam(c, i / 12); B.paste(c.im, (i % 6 * 256, 1024 + i // 6 * 96))
    return A, B


if __name__ == '__main__':
    out = Path(sys.argv[1]); A, B = sheets()
    A.save(out / 'vfx_null_crack_flow.webp', lossless=True, quality=100, method=6)
    B.save(out / 'vfx_null_core_flow.webp', lossless=True, quality=100, method=6)
    print(A.size, B.size, *[(out / f).stat().st_size for f in ('vfx_null_crack_flow.webp', 'vfx_null_core_flow.webp')])

"""기존 기믹 그림을 원화로 삼아 사이 프레임을 채운다: python frames.py <원화 폴더> <출력 폴더>
시트마다 {이름:[x,y,w,h,열,장수,ox,oy,배율]} 표를 함께 내보낸다. ox,oy는 원래 칸(256) 안에서의 위치."""
import json, math, random, sys
from pathlib import Path
import cv2, numpy as np
from PIL import Image
from crack import Cell, star, al, unit, ease, mix, FILL, EDGE, RIM, CORE, TAU
SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
sin, cos, pi = math.sin, math.cos, math.pi
ICE = dict(fill=[(30, 48, 84, 225), (52, 84, 128, 220), (92, 134, 172, 220), (166, 202, 222, 230)], edge=(150, 198, 226, 220), rim=(232, 248, 255, 240), core=(255, 255, 255, 255), halo=(70, 120, 170, 210))
VIO = dict(fill=[(52, 34, 92, 215), (88, 64, 140, 210), (136, 110, 190, 210), (196, 176, 232, 225)], edge=(180, 156, 224, 215), rim=(238, 226, 255, 240), core=(255, 255, 255, 255), halo=(104, 72, 176, 210))
GOLD = dict(fill=[(110, 26, 40, 230), (150, 98, 44, 230), (206, 156, 70, 235), (246, 212, 120, 240)], edge=(214, 120, 74, 225), rim=(255, 236, 170, 245), core=(255, 252, 230, 255), halo=(196, 120, 40, 200))
ROSE = dict(fill=[(92, 20, 40, 230), (146, 48, 62, 230), (206, 92, 92, 230), (246, 164, 130, 235)], edge=(228, 120, 110, 225), rim=(255, 218, 180, 245), core=(255, 248, 226, 255), halo=(190, 60, 60, 200))
EMBER = dict(fill=[(120, 30, 34, 230), (186, 66, 48, 230), (232, 124, 78, 235), (255, 196, 136, 240)], edge=(240, 128, 88, 230), rim=(255, 224, 180, 245), core=(255, 250, 232, 255), halo=(200, 80, 50, 200))
TEALP = dict(fill=[(16, 62, 72, 225), (32, 108, 112, 220), (78, 174, 164, 220), (170, 236, 220, 230)], edge=(120, 216, 200, 220), rim=(220, 255, 246, 245), core=(255, 255, 255, 255), halo=(48, 160, 150, 200))


def cell(name, i, cols=4, w=256, h=256):
    im = Image.open(SRC / (name + '.webp')).convert('RGBA'); x, y = i % cols * w, i // cols * h
    return np.array(im.crop((x, y, x + w, y + h)))
def pm(a): b = a.astype(np.float32); b[..., :3] *= b[..., 3:] / 255; return b
def un(b): a = np.clip(b, 0, 255); k = np.maximum(a[..., 3:], 1e-3) / 255; o = a.copy(); o[..., :3] = np.minimum(a[..., :3] / k, 255); return (o + .5).astype(np.uint8)
def over(d, s): return s + d * (1 - s[..., 3:] / 255)
def A(im): return pm(np.array(im))
def grid(h, w): return np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
def warp(p, dx, dy, near=False):
    """(dx,dy)만큼 그림을 민다."""
    X, Y = grid(*p.shape[:2]); return cv2.remap(p, X - np.float32(dx), Y - np.float32(dy), cv2.INTER_NEAREST if near else cv2.INTER_LINEAR)
def turn(p, cx, cy, ang=0., s=1., tx=0., ty=0., near=False, sy=None):
    sy = s if sy is None else sy; ca, sa = cos(ang), sin(ang)
    M = np.float32([[ca * s, -sa * sy, cx + tx - ca * s * cx + sa * sy * cy], [sa * s, ca * sy, cy + ty - sa * s * cx - ca * sy * cy]])
    return cv2.warpAffine(p, M, (p.shape[1], p.shape[0]), flags=cv2.INTER_NEAREST if near else cv2.INTER_LINEAR)
def lit(p, g):
    """밝기를 g배. 색조를 지키려고 채널을 함께 묶어 올리고, 남는 몫은 반투명한 곳을 진하게 하는 데 쓴다."""
    g = np.broadcast_to(np.asarray(g, np.float32), p.shape[:2]); a = p[..., 3]; top = np.maximum(p[..., :3].max(-1), 1e-3); g1 = np.minimum(g, np.maximum(a / top, 1)); g1 = np.where(g < 1, g, g1)
    k = np.clip(np.minimum(np.where(g < 1, 1, g / np.maximum(g1, 1e-3)), 255 / np.maximum(a, 1e-3)), 1, 2.2); o = p.copy(); o[..., :3] *= (g1 * k)[..., None]; o[..., 3] *= k; return o
def sweep(h, w, u, ang, width):
    X, Y = grid(h, w); s = X * cos(ang) + Y * sin(ang); L = w * cos(ang) + h * sin(ang); m = (-.2 + 1.4 * u) * L
    return np.exp(-((s - m) / width) ** 2) + .5 * np.exp(-((s - m + width * 2.4) / (width * .5)) ** 2)
def glint(p, u, ang=.6, width=10, gain=.9):
    """대각선으로 훑고 지나가는 빛."""
    return lit(p, 1 + sweep(*p.shape[:2], u, ang, width) * gain * .8)


def pieces(p, n, seed, bias=None):
    """그림을 보로노이 조각으로 쪼갠다. [(조각, cx, cy)]"""
    r = random.Random(seed); ys, xs = np.nonzero(p[..., 3] > 20); pts = []
    while len(pts) < n:
        k = r.randrange(len(xs)); q = (xs[k], ys[k])
        if all(math.dist(q, o) > 9 for o in pts) or r.random() < .02: pts.append(q)
    X, Y = grid(*p.shape[:2]); d = np.stack([(X - x) ** 2 + (Y - y) ** 2 for x, y in pts]); own = d.argmin(0); out = []
    for i, (x, y) in enumerate(pts):
        m = (own == i) & (p[..., 3] > 0)
        if m.sum() < 6: continue
        out.append((p * m[..., None], float(X[m].mean()), float(Y[m].mean())))
    return out
def shatter(p, n, N, seed, origin, force, grav, floor=None, spin=5, dur=.5, pad=0, fade=.45, up=0, shrink=.35):
    """조각마다 던져진 돌처럼 날아가고 바닥에서 한 번 튄다. N장."""
    if pad: p = cv2.copyMakeBorder(p, pad, pad, pad, pad, cv2.BORDER_CONSTANT); origin = (origin[0] + pad, origin[1] + pad); floor = floor and floor + pad
    r = random.Random(seed); P = pieces(p, n, seed); mv = []
    for q, x, y in P:
        dx, dy = x - origin[0], y - origin[1]; m = math.hypot(dx, dy) or 1; f = force * r.uniform(.55, 1.25) / (1 + m / 160)
        mv.append((dx / m * f + r.uniform(-20, 20), dy / m * f - up * r.uniform(.4, 1.1), r.uniform(-spin, spin), r.uniform(.7, 1)))
    out = []
    for i in range(N):
        s = (i + .6) / N; tt = s * dur; f = np.zeros_like(p)
        for (q, x, y), (vx, vy, w, life) in zip(P, mv):
            a = unit((life - s) / (life * fade)) if life < 1.01 else 1
            if a <= 0: continue
            drag = (1 - math.exp(-2.2 * tt)) / 2.2; X, Y = vx * drag, vy * drag + .5 * grav * tt * tt; k = 1
            if floor and y + Y > floor: over_ = y + Y - floor; Y = floor - y - min(8, over_ * .22) * abs(sin(over_ * .08)); X *= .9; k = .3
            f = over(f, turn(q, x, y, w * tt * k, 1 - shrink * s, X, Y) * a)
        out.append(f)
    return out


def crystal(c, x, y, ang, L, W, pal, light=0., k=1.):
    F = [al(f, k) for f in pal['fill']]; E, R = al(pal['edge'], k), al(pal['rim'], k)
    ca, sa = cos(ang), sin(ang); P = lambda f, s: (x + ca * f - sa * s, y + sa * f + ca * s)
    if L < 2.5: c.sq(x - 1, y - 1, 2, R); return
    a, b, l, r, m = P(L, 0), P(-L * .7, 0), P(L * .05, W), P(-L * .12, -W), P(0, 0); g = lambda o: F[max(0, min(3, round(1.4 + o + light)))]
    c.poly([a, l, m], g(.9)); c.poly([m, l, b], g(0)); c.poly([a, r, m], g(-.3)); c.poly([m, r, b], g(-1.1))
    c.line(a, m, al(E, .7)); c.line(a, r, E); c.line(r, b, E); c.line(a, l, R); c.line(l, b, E)
def burst(N, pal, seed, size=192, n=26, R=84, star_r=70, half=False, big=1.):
    """별빛이 터지고 결정 조각이 뻗어 나가 식는다."""
    r = random.Random(seed); H = size / 2; cy = H if not half else size * .72; S = []
    for i in range(n):
        a = i / n * TAU + r.uniform(-.1, .1)
        if half: a = -pi * (.04 + .92 * (i + .5) / n) + r.uniform(-.06, .06)
        S.append((a, r.uniform(.45, 1.05), r.uniform(9, 22) * big, r.uniform(.2, .34), r.uniform(-1.6, 1.6), r.uniform(0, .07)))
    Q = [(r.uniform(0, TAU) if not half else -r.uniform(.05, .95) * pi, r.uniform(.4, 1.15), r.choice((2, 2, 3, 4)), r.random() < .3) for _ in range(26)]; out = []
    for i in range(N):
        u = (i + .7) / N; c = Cell(size, size); e = 1 - (1 - u) ** 2.6
        for a, sp, L, W, tw, d in S:
            v = unit((u - d) / (1 - d)); ev = 1 - (1 - v) ** 2.6; rad = (10 * big + R * ev) * sp; l = L * min(1, v * 7) * (1 - ease((v - .35) / .65)) * (1 + 1.1 * (1 - ev))
            if l > 1: crystal(c, H + rad * cos(a), cy + rad * sin(a) + 14 * v * v * (0 if not half else 1), a + tw * v * v, l, max(1.5, l * W), pal, .8 * sin(v * 9 + a * 5), min(1, (1 - v) * 3))
        for a, sp, s, h in Q:
            v = unit(u * 1.1 - .06)
            if 0 < v < 1: rad = (14 + (R + 8) * (1 - (1 - v) ** 2)) * sp; c.sq(H + rad * cos(a), cy + rad * sin(a) + 10 * v * v, max(1, round(s * (1 - v * .6))), al(pal['rim'] if s > 2 else pal['edge'], round((1 - v) * 5) / 5 + .1), h and s > 2)
        k = min(1, u * 5 + .35) * (1 - ease((u - .12) / .5))
        if k > .05: star(c, H, cy, star_r * .62 * k, 0, pal['halo'], pal['core'], .42, pal['rim'], .62)
        out.append(A(c.im))
    return out


# ---------- 시트 묶기 ----------
class Sheet:
    def __init__(self, name, width=2048): self.name, self.W, self.a = name, width, []
    def add(self, key, frames, crop=True, scale=1., near=False, once=False):
        F = [un(f) for f in frames]
        if once:
            m = [int(f[..., 3].astype(np.int64).sum()) for f in F]
            while len(F) > 4 and m[len(F) - 1] < max(m) * .012: F.pop()
        h, w = F[0].shape[:2]; x0, y0, x1, y1 = 0, 0, w, h
        if crop:
            m = np.max([f[..., 3] for f in F], 0) > 5; ys, xs = np.nonzero(m); x0, x1, y0, y1 = max(0, xs.min() - 1), min(w, xs.max() + 2), max(0, ys.min() - 1), min(h, ys.max() + 2)
        F = [f[y0:y1, x0:x1] for f in F]
        if scale != 1:
            s = (max(1, round((x1 - x0) * scale)), max(1, round((y1 - y0) * scale))); F = [un(cv2.resize(pm(f), s, interpolation=cv2.INTER_NEAREST if near else cv2.INTER_AREA)) for f in F]
        self.a.append((key, F, int(x0), int(y0), int(x1 - x0), int(y1 - y0)))
    def save(self):
        y = 0; W = 0; meta = {}; put = []; X = 0; shelf = 0
        for key, F, ox, oy, ow, oh in self.a:
            h, w = F[0].shape[:2]; cols = min(len(F), self.W // w); rows = -(-len(F) // cols)
            if rows == 1 and X + w * cols <= self.W and X and h <= shelf: x, yy = X, y
            else: y += shelf; x, yy = 0, y; shelf = 0
            for i, f in enumerate(F): put.append((f, x + i % cols * w, yy + i // cols * h))
            meta[key] = [x, yy, w, h, cols, len(F), ox, oy, ow, oh]; shelf = max(shelf, rows * h); X = x + cols * w; W = max(W, X)
        im = np.zeros((y + shelf, W, 4), np.uint8)
        for f, x, yy in put: im[yy:yy + f.shape[0], x:x + f.shape[1]] = f
        im[im[..., 3] == 0] = 0
        Image.fromarray(im).save(OUT / (self.name + '.webp'), quality=92, alpha_quality=100, method=4)
        (OUT / (self.name + '.json')).write_text(json.dumps(meta, separators=(',', ':')))
        print(self.name, W, y + shelf, f'{W * (y + shelf) * 4 / 1e6:.1f}MB', (OUT / (self.name + '.webp')).stat().st_size // 1024, 'KB')


# ---------- 경고 띠와 조준점 (보스 5곳 공용) ----------
def warn():
    S = Sheet('vfx_warn_flow'); r = []
    for hot in (0, 1):                    # 가로로 16칸마다 반복되는 갈매기 띠
        c = Cell(256, 32)
        for i in range(-1, 17):
            x = i * 16
            c.poly([(x, 2), (x + 6, 2), (x + 14, 15.5), (x + 6, 29), (x, 29), (x + 8, 15.5)], (190, 48, 66, 150) if hot else (132, 34, 52, 135))
            for w in (0, 1): c.line((x + 6 + w, 2), (x + 14 + w, 15), (255, 178, 158, 255) if hot else (236, 112, 116, 230)); c.line((x + 14 + w, 16), (x + 6 + w, 29), (255, 178, 158, 255) if hot else (236, 112, 116, 230))
        r.append(A(c.im))
    S.add('chev', r, False)
    F = []; N = 24
    for i in range(N):                    # 조각이 돌며 모여들어 잠긴다
        u = i / (N - 1); c = Cell(96, 96); v = ease(u); R = 40 - 12 * v
        for sx in (-1, 1):
            for sy in (-1, 1):
                x, y = 48 + sx * R, 48 + sy * R
                for w in (0, 1): c.line((x - w * sx, y), (x - w * sx, y - sy * 12), (240, 92, 104, 245)); c.line((x, y - w * sy), (x - sx * 12, y - w * sy), (240, 92, 104, 245))
                q = R - 8 + 2 * sin(u * TAU * 2); c.line((48 + sx * q, 48 + sy * q), (48 + sx * q, 48 + sy * (q - 5)), EDGE); c.line((48 + sx * q, 48 + sy * q), (48 + sx * (q - 5), 48 + sy * q), EDGE)
        for k in range(4):
            a = pi / 4 + k * pi / 2 + (1 - v) * 2.6; d = 25 - 13 * v; crystal(c, 48 + d * cos(a), 48 + d * sin(a), a + pi, 8, 3, ROSE, sin(u * 12 + k))
        s = ease((u - .35) / .5)
        if s > .05: star(c, 48, 48, 17 * s + 2 * sin(u * 25) * s, 0, (130, 30, 50, 215), (255, 246, 236, 255), .5, (255, 200, 188, 240), .8)
        F.append(A(c.im))
    S.add('lock', F, False); S.save()


# ---------- 1-6 ----------
def knight():
    S = Sheet('vfx_knight_flow'); base = pm(cell('obj_knight_frost_rune', 0)); N = 16
    floor = base.copy(); floor[:198] = 0; body = base.copy(); body[198:] = 0
    F = []
    for i in range(N):
        th = i / N * TAU; bob = 3.6 * sin(th); f = lit(turn(floor, 128, 219, 0, 1 - .05 * sin(th)), 1 + .22 * sin(th + 2))
        X, Y = grid(256, 256); side = np.clip((abs(X - 128) - 34) / 12, 0, 1)
        f = over(f, glint(warp(body, 0, bob + side * 3.2 * sin(th - 1.3), True), i / N, .5, 8, .75))
        c = Cell(); r = 20 + 4.5 * sin(2 * th); star(c, 128, 108 + bob, r, 0, (54, 92, 140, 225), minor=.42 + .1 * sin(th), soft=(206, 232, 246, 240), thin=.8)
        for j in range(8): v = (i / N + j * .381) % 1; c.sq(128 + 44 * cos(j * 2.4), 206 - 54 * v, 3 if j % 3 else 4, al(ICE['rim'], round(sin(pi * v) * 4) / 4), j % 3 == 0)
        F.append(over(f, A(c.im)))
    S.add('rune', F, scale=.6)
    b = shatter(body, 26, 14, 4, (128, 108), 300, 190, 226, 7, .5, up=40)
    k = burst(14, ICE, 8, 256, 18, 86, 84)
    k = [turn(q, 128, 128, 0, 1, 0, -20) for q in k]
    S.add('runeBreak', [over(over(floor * (1 - ease(i / 9)), p), q) for i, (p, q) in enumerate(zip(b, k))], True, .85, once=True)
    pil, crk, rub = (pm(cell('obj_knight_chandelier_pillar', i)) for i in (4, 5, 7))
    P = shatter(crk, 40, 18, 11, (128, 150), 240, 900, 238, 4, .62, up=50, fade=.22, shrink=.1); bb = burst(18, GOLD, 3, 256, 14, 88, 78); D = []
    for i in range(18): u = i / 17; D.append(over(over(rub * ease((u - .3) / .5), P[i]), bb[i] * .9 if i < 12 else bb[i] * 0))
    S.add('pillarBreak', D, True, .85, once=True)
    ch, rb = pm(cell('obj_knight_chandelier_pillar', 1)), pm(cell('obj_knight_chandelier_pillar', 3)); im = pm(cell('obj_knight_chandelier_pillar', 2))
    P = shatter(im, 34, 14, 21, (128, 224), 190, 560, 240, 5, .5, up=90, fade=.4); bb = burst(14, ICE, 6, 256, 20, 96, 56, True)
    S.add('lampBreak', [over(over(rb * ease((i / 13 - .35) / .5), P[i]), turn(bb[i], 128, 128, 0, 1, 0, 40)) for i in range(14)], True, .85, once=True)
    co = pm(cell('vfx_knight_ice_cocoon', 7)); P = shatter(co, 46, 22, 31, (128, 160), 125, 170, 240, 3, 1.1, up=26, fade=.7); bb = burst(22, ICE, 9, 256, 16, 104, 100)
    S.add('cocoonBreak', [over(P[i], bb[i] * .95) for i in range(22)], True, .85, once=True)
    c3 = pm(cell('vfx_knight_ice_cocoon', 3)); g = []
    for i in range(16):
        a = sweep(256, 256, i / 16, .55, 13)[..., None] * c3[..., 3:] * .5; g.append(np.clip(np.concatenate([a * np.float32([.82, .94, 1]), a], -1), 0, 255))
    S.add('cocoonGlint', g, True, .5); S.save()


# ---------- 2-5 ----------
def bolt(N, w, h, pal, seed, strands=3):
    r = random.Random(seed); K = [[(r.choice((1, 2, 3)), r.uniform(0, TAU), r.choice((-1, 1)) * r.choice((1, 2)), r.uniform(.5, 1)) for _ in range(5)] for _ in range(strands)]; out = []
    n = 12
    for i in range(N):
        th = i / N * TAU; c = Cell(w, h)
        for s, ks in enumerate(K):
            amp = h * (.36 - .07 * s); pts = []
            for j in range(-1, n + 2):
                x = j * w / n; u = (j % n) / n; z = (-1) ** j * .42 + sum(a * sin(TAU * k * u + sp * th + ph) for k, ph, sp, a in ks) * .3
                pts.append((x + 5 * sin(TAU * u * 2 + th + s), h / 2 + amp * max(-1, min(1, z))))
            for a, b in zip(pts, pts[1:]):
                m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); d = math.dist(a, b); nx, ny = (b[1] - a[1]) / d, (a[0] - b[0]) / d; q = 3.6 - s * .7 + 1.4 * sin(th + a[0] * TAU / w * 2 + s * 2)
                lv = max(0, min(3, round(1.5 + 1.4 * sin(a[0] * TAU / w * 2 - th * 2 + s))))
                c.poly([a, (m[0] + nx * q, m[1] + ny * q), b, (m[0] - nx * q, m[1] - ny * q)], pal['fill'][lv]); c.line(a, (m[0] + nx * q, m[1] + ny * q), pal['rim'] if lv > 1 else pal['edge']); c.line((m[0] - nx * q, m[1] - ny * q), b, pal['edge'])
            if s == 0:
                for a, b in zip(pts, pts[1:]): c.line(a, b, pal['core'] if sin(a[0] * TAU / w * 2 - th * 2) > -.3 else pal['rim'], 2)
        for j in range(12): v = (i / N * (1 + j % 2) + j * .381) % 1; c.sq((j * 47) % w, h / 2 + (1 if j % 2 else -1) * (6 + h * .4 * v), 2, al(pal['rim'], round(sin(pi * v) * 4) / 4))
        out.append(A(c.im))
    return out
def steam_blade(c, x, y, ang, L, W, k, lv):
    ca, sa = cos(ang), sin(ang); P = lambda f, s: (x + ca * f - sa * s, y + sa * f + ca * s); g = [(70, 84, 112), (98, 114, 142), (134, 150, 174), (182, 196, 212)]
    c.poly([P(-L, 0), P(-L * .2, W), P(L, W * .35), P(L * .2, -W * .4)], (*g[lv], round(150 * k))); c.poly([P(-L, 0), P(L * .2, -W * .4), P(L, W * .35), P(-L * .1, -W)], (*g[max(0, lv - 1)], round(165 * k))); c.line(P(-L, 0), P(L, W * .35), (206, 218, 232, round(190 * k)))
def golem():
    S = Sheet('vfx_golem_flow'); S.add('bolt', bolt(14, 192, 72, VIO, 4), False)
    from crack import beam
    F = []
    for i in range(12): c = Cell(256, 96); beam(c, i / 12); F.append(A(c.im))
    S.add('beam', F, False)
    b0 = pm(cell('vfx_golem_arc_node', 0)); disc = b0.copy(); disc[:129] = 0; N = 16
    for key in ('node', 'nodeLit'):
        on = key == 'nodeLit'; F = []
        for i in range(N):
            u = i / N; th = u * TAU; X, Y = grid(256, 256); rr = np.hypot((X - 128) / 92, (Y - 159) / 31)
            f = lit(disc, 1 + (.9 if on else .55) * np.exp(-((rr - (u * 1.15)) / .13) ** 2)); c = Cell()
            if not on:
                for j in range(3):
                    v = (u + j / 3) % 1; y = 130 - 78 * v; k = round(min(1, sin(pi * v) * 1.5) * 4) / 4; w = 30 * (1 - .15 * v)
                    if k > 0:
                        for d in (0, 1): c.line((128 - w, y + 10 + d), (128, y - 10 + d), al(TEALP['edge'], k)); c.line((128, y - 10 + d), (128 + w, y + 10 + d), al(TEALP['edge'], k))
            else:
                for j in range(9):
                    x = 60 + j * 17; bob = 7 * sin(th + j * 1.1); crystal(c, x, 100 - 14 * sin(pi * j / 8) + bob, -pi / 2, 27 + 4 * sin(th * 2 + j), 7.5, TEALP, 1.1 * sin(th - j * .7))
                star(c, 128, 150, 38 + 6 * sin(2 * th), 0, TEALP['halo'], minor=.4 + .1 * sin(th), soft=TEALP['rim'], thin=.7)
            for j in range(12): v = (u * (1 + on) + j * .381) % 1; c.sq(128 + (70 - 10 * v) * cos(j * 2.4), 156 + 20 * sin(j * 2.4) - (60 + 50 * on) * v, 2 + (j % 3 == 0) * 2, al(TEALP['rim'], round(sin(pi * v) * 4) / 4), j % 3 == 0)
            F.append(over(f, A(c.im)))
        S.add(key, F, scale=.45)
    S.add('arcBurst', burst(14, VIO, 12, 256, 30, 100, 96), True, .65, once=True)
    F = []; r = random.Random(2); B = [(r.uniform(-.34, .34), r.random(), r.choice((1, 1, 2)), r.uniform(15, 26), r.uniform(4.5, 8), r.randrange(4)) for _ in range(34)]
    for i in range(18):                  # 밸브 위로 계속 뿜는 증기(반복)
        c = Cell(); u = i / 18
        for a, ph, n, L, W, lv in sorted(B, key=lambda q: -((u * q[2] + q[1]) % 1)):
            v = (u * n + ph) % 1; d = 142 * (1 - (1 - v) ** 1.5); s = a * (.35 + 1.1 * v); steam_blade(c, 128 + d * sin(s) + 5 * sin(u * TAU + v * 6), 158 - d * cos(s), -pi / 2 + s * 1.5, L * (.35 + .9 * v), W * (.4 + 1.1 * v), min(1, v * 8) * (1 - v) ** .8, lv)
        F.append(A(c.im))
    S.add('steam', F, scale=.6)
    F = []; B = [(j * 2.4 + r.uniform(-.3, .3), r.uniform(.5, 1), r.uniform(16, 26), r.uniform(6, 10), r.randrange(4)) for j in range(26)]
    for i in range(14):                  # 퍼지고 흩어지는 증기 한 덩이
        c = Cell(192, 192); u = (i + .8) / 14; e = 1 - (1 - u) ** 2
        for a, sp, L, W, lv in B: R = 78 * e * sp; steam_blade(c, 96 + R * cos(a), 100 + R * .7 * sin(a) - 22 * u, a + .8 * u, L * (.5 + .5 * e) * (1 - .3 * u), W * (.6 + .6 * e) * (1 - .5 * u), (1 - u) ** .9, lv)
        F.append(A(c.im))
    S.add('puff', F, once=True); S.save()


# ---------- 3-3, 3-5 ----------
def paper(p, N, col, scan):
    out = []; X, Y = grid(256, 256); r = np.array(p)
    if scan:                             # 원화에 박힌 청록 띠를 지우고 움직이는 띠로 바꾼다
        p = p.copy(); q = p[86:118].copy(); p[114:146, 58:204] = q[:, 58:204]; p[114:146, :46] = 0; p[114:146, 210:] = 0
    core = np.clip(1 - np.maximum(abs(X - 128) / 104, abs(Y - 128) / 106) ** 6, 0, 1)
    for i in range(N):
        th = i / N * TAU; k = ((X - 128) / 80) ; ky = (Y - 128) / 90
        dy = core * (7 * np.sin(th - k * 1.9) * abs(k) + 3 * np.sin(th - ky * 2.2 + 1)); dx = core * (4.5 * np.sin(th - ky * 2.4) * abs(ky))
        f = warp(p, dx, dy); shade = 1 + core * .2 * np.sin(th - k * 2.4 - ky * .7 + .8); f = lit(f, shade); c = Cell()
        if scan:
            y = 128 + 84 * sin(th); b = np.exp(-((Y - y) / 7) ** 2) * (abs(X - 128) < 84) * (f[..., 3] > 0)
            f[..., :3] = np.minimum(f[..., :3] + b[..., None] * np.float32([10, 120, 110]), np.maximum(f[..., 3:], 1)); c.line((42, y), (214, y), (150, 250, 236, 235), 2); star(c, 42 + 172 * (.5 + .5 * sin(th * 1 + .6)), y, 11, 0, TEALP['halo'], thin=.7)
        else:
            f = lit(f, 1 + .3 * np.exp(-((np.hypot(X - 133, Y - 128) - 8 - 60 * (i / N)) / 12) ** 2))
            for j in range(9): v = (i / N + j * .381) % 1; c.sq((40, 206)[j % 2] + 10 * cos(j * 3), 40 + (j * 53) % 170 - 14 * v, 4 + (j % 3) * 3, al(ROSE['edge'], round(sin(pi * v) * 3) / 3)) if j % 3 else c.d.rectangle([40 + 130 * (j % 2), 60 + j * 14, 40 + 130 * (j % 2) + 34 * v, 62 + j * 14], fill=al(ROSE['fill'][2], sin(pi * v)))
        out.append(over(f, A(c.im)))
    return out
def books():
    n = 'vfx_book_chains_pages'; S = Sheet('vfx_book_flow'); N = 16; X, Y = grid(256, 256)
    for key, i in (('seal', 0), ('sealHurt', 1)):
        p = pm(cell(n, i)); F = []
        for k in range(N):
            th = k / N * TAU; side = np.clip((abs(X - 128) - 62) / 40, 0, 1) * np.clip((Y - 120) / 30, 0, 1); hang = side * np.clip((Y - 150) / 80, 0, 1)
            f = warp(p, hang * 9 * np.sin(th - (Y - 150) / 60) + np.sign(X - 128) * side * 1.5 * np.sin(th), side * 4.5 * np.sin(th + (X > 128) * 1.6)); R = np.hypot((X - 128), (Y - 159) * .8)
            f = lit(f, 1 + (abs(X - 128) / 34 + abs(Y - 159) / 43 < 1) * (.22 + .16 * i) * np.sin(th * (1 + i) - R / 9)); c = Cell()
            w = 5 + 2.6 * sin(th); c.poly([(128, 143), (128 + w, 158), (128, 175), (128 - w, 158)], (22, 6, 14, 255)); c.line((128, 145), (128, 172), CORE[1])
            if i:
                for x, y, q in ((128 - 1, 130, 0), (108, 176, 2.2), (146, 160, 4)): star(c, x, y, max(2, 11 + 6 * sin(2 * th + q)), 0, GOLD['halo'], soft=GOLD['rim'], thin=.7)
            F.append(over(f, A(c.im)))
        S.add(key, F, True, .5)
    P = shatter(pm(cell(n, 1)), 34, 16, 5, (128, 160), 235, 240, None, 7, .5, up=30, fade=.65); b = burst(16, GOLD, 17, 256, 20, 100, 90)
    S.add('sealBreak', [over(p, turn(q, 128, 128, 0, 1, 0, 10)) for p, q in zip(P, b)], True, .8, once=True)
    chain = pm(cell(n, 3)); link = chain.copy(); link[182:] = 0; link[:, :100] = 0; link[:, 156:] = 0; link *= ((link[..., :3].max(-1) - link[..., :3].min(-1)) < 34 * link[..., 3] / 255 + 1)[..., None]; link = cv2.morphologyEx(link, cv2.MORPH_CLOSE, np.ones((3, 3)))
    sp = np.zeros_like(link); sp[:] = link; b = burst(18, ROSE, 23, 256, 26, 104, 62, True); F = []
    for i in range(18):                  # 사슬이 내리꽂히고 파편이 솟았다 가라앉는다
        u = i / 17; drop = -90 * (1 - min(1, (i + 1) / 2)) + 5 * math.exp(-i * .5) * cos(i * 1.7); lift = -200 * ease((u - .55) / .45)
        y0 = 198; f = turn(b[i], 128, 128, 0, 1.12, 0, 5); F.append(over(turn(sp, 128, 0, .05 * math.exp(-i * .25) * sin(i * 1.3), 1, 0, drop + lift), f))
    S.add('slam', F, True, .75, once=True)
    S.add('pageBad', paper(pm(cell(n, 4)), N, ROSE, False), True, .42); S.add('pageTrue', paper(pm(cell(n, 5)), N, TEALP, True), True, .42)
    p = pm(cell(n, 6)); F = []
    for i in range(12):
        th = i / 12 * TAU; tail = np.clip((200 - X) / 150, 0, 1); F.append(glint(warp(p, tail * 5 * np.sin(th * 1 - (Y - 128) / 9), tail * 6 * np.sin(th + X / 24) * np.sign(Y - 128 + .1) * np.clip(abs(Y - 128) / 26, 0, 1)), (i / 12), 0, 14, .8))
    S.add('blade', F, True, .42)
    p = pm(cell(n, 7)); F = []
    for i in range(N):
        th = i / N * TAU; f = lit(warp(p, 3 * np.sin(th + Y / 7), 2.4 * np.sin(th - X / 17)), 1.25 + .35 * np.sin(np.hypot((X - 128) / 3.2, (Y - 164)) / 4 - th)); c = Cell()
        for j in range(9):
            v = (i / N + j * .381) % 1; x = 128 + 82 * cos(j * 2.4) * .9; y = 162 + 20 * sin(j * 2.4)
            if v < .8: w = 3 + 9 * v; c.d.ellipse([round(x - w), round(y - w * .32), round(x + w), round(y + w * .32)], outline=al((150, 74, 128, 220), round((1 - v) * 4) / 4))
            else: c.sq(x, y - 60 * (v - .8), 2, (190, 80, 120, 200))
        F.append(over(f, A(c.im)))
    S.save(); S = Sheet('vfx_ink_flow'); S.add('ink', F, True, .75); S.save()
BOOK = [(115, 140, 479, 552, 239.5, 552), (750, 147, 572, 555, 286, 555), (1393, 106, 615, 590, 307.5, 590), (2079, 123, 611, 537, 305.5, 537), (102, 837, 561, 660, 280.5, 660), (724, 821, 581, 634, 290.5, 634), (1412, 845, 562, 560, 281, 560), (2055, 933, 607, 526, 303.5, 526)]
def book_boss():
    src = pm(np.array(Image.open(SRC / 'boss_3_5.webp').convert('RGBA'))); S = Sheet('boss_3_5_flow', 2560); tab = []
    PAD = 16
    for i, (x, y, w, h, ax, ay) in enumerate(BOOK):
        if i == 0: continue
        p = cv2.copyMakeBorder(src[y:y + h, x:x + w], PAD, PAD, PAD, PAD, cv2.BORDER_CONSTANT); p = cv2.resize(p, None, fx=.43, fy=.43, interpolation=cv2.INTER_AREA); H, Wd = p.shape[:2]; X, Y = grid(H, Wd); N = 14 if i == 1 else 9
        kx, ky = (X / Wd - .5) * 2, (Y / H - .5) * 2; R, G, B = p[..., 0], p[..., 1], p[..., 2]; red = cv2.GaussianBlur(np.float32((R > 120) & (R > 2.1 * G) & (R > 1.8 * B)), (0, 0), 3); F = []
        calm = {1: 1., 2: 1.1, 3: .9, 4: .35, 5: .35, 6: .8, 7: .25}[i]
        for k in range(N):
            th = k / N * TAU; edge = np.clip((abs(kx) - .5) / .5, 0, 1) ** 1.3; low = np.clip((ky - .42) / .58, 0, 1) ** 1.2; top = np.clip((-ky - .35) / .65, 0, 1)
            if i in (4, 5, 7): low = low * 0; edge = edge * .4
            dy = calm * (edge * 8 * np.sin(th - abs(kx) * 2 + (kx > 0) * 1.7) + 1.2 * np.sin(th + kx * 2)); dx = calm * (low * 8 * np.sin(th - ky * 3 + (kx > 0) * .9) + top * 5 * np.sin(th - ky * 3 + kx * 4) * (1 if i != 7 else .4))
            f = warp(p, dx, dy); g = warp(red[..., None].repeat(4, 2), dx, dy)[..., 0]; F.append(lit(f, 1 + g * (.12 + .3 * sin(th * (2 if i in (2, 7) else 1)))))
        n = len(S.a); S.add(f'p{i}', F, False); tab.append((i, (ax + PAD) * .43, (ay + PAD) * .43))
    S.save(); m = json.loads((OUT / 'boss_3_5_flow.json').read_text())
    (OUT / 'boss_3_5_flow.json').write_text(json.dumps({k: v[:6] + [a, b] for (k, v), (_, a, b) in zip(m.items(), tab)}, separators=(',', ':')))


# ---------- 4-5 ----------
def arcade():
    n = 'vfx_arcade_gimmicks'; S = Sheet('vfx_arcade_flow'); full = pm(cell(n, 4)); f0 = full[36:232, 40:220]   # 동전 앞면
    face = cv2.resize(f0, (92, 100), interpolation=cv2.INTER_AREA); F = []; H, W = face.shape[:2]
    for i in range(20):                  # 두께가 있는 동전이 실제로 한 바퀴 돈다(앞뒤가 같아 반 바퀴로 반복)
        a = i / 20 * pi; k = cos(a); w = max(1, round(W * abs(k))); t = 16 * abs(sin(a)); C = np.zeros((116, 116, 4), np.float32); d = -1 if k > 0 else 1
        fw = cv2.resize(face, (w, H), interpolation=cv2.INTER_AREA)
        if k < 0: fw = fw[:, ::-1]
        steps = max(1, round(t)); x0 = 58 - w / 2 + d * t / 2 * -1
        sil = fw.copy(); sil[..., :3] = 0
        for s in range(steps + 1):       # 옆면: 결이 있는 테
            q = s / max(1, steps); col = np.float32(((116, 72, 24), (168, 112, 42))[s % 2]) * (1.05 if s < steps else .8); L = fw.copy(); L[..., :3] = col / 255 * fw[..., 3:]; X = int(round(x0 + d * t * (1 - q))); X = max(0, min(116 - w, X)); C[8:8 + H, X:X + w] = over(C[8:8 + H, X:X + w], L)
        X = max(0, min(116 - w, int(round(x0)))); C[8:8 + H, X:X + w] = over(C[8:8 + H, X:X + w], lit(fw, .72 + .5 * abs(cos(a - .5))))
        c = Cell(116, 116); s = max(0, cos(a * 2 - .4))
        if s > .15: star(c, 58 - 26 * k, 30, 13 * s, 0, GOLD['halo'], soft=GOLD['rim'], thin=.7)
        F.append(over(C, A(c.im)))
    S.add('coin', F, False, .5)
    PINK = dict(fill=[(70, 26, 70, 235), (112, 48, 104, 235), (160, 84, 142, 235), (218, 150, 194, 240)], edge=(222, 138, 186, 225), rim=(255, 220, 240, 245), core=(255, 255, 255, 255), halo=(190, 80, 140, 210)); F = []
    for i in range(20):                  # 팔면체 결정이 돌고 회로 테가 맥동한다
        u = i / 20; c = Cell(); q = u * pi / 2; H = 84; R = 68; V = [(128 + R * cos(q + j * pi / 2), 128 + 14 * sin(q + j * pi / 2), sin(q + j * pi / 2)) for j in range(4)]
        for e in (-1, 1):                # 궤도
            pts = [(128 + 92 * cos(z / 24 * TAU), 128 + e * 34 * cos(z / 24 * TAU) + 40 * sin(z / 24 * TAU)) for z in range(25)]
            for a, b in zip(pts, pts[1:]): c.line(a, b, al(PINK['edge'], .7))
            z = (u + .5 * (e > 0)) * TAU; c.sq(128 + 92 * cos(z) - 4, 128 + e * 34 * cos(z) + 40 * sin(z) - 4, 8, PINK['rim'], True)
        for j in sorted(range(4), key=lambda j: V[j][2] + V[(j + 1) % 4][2]):
            a, b = V[j], V[(j + 1) % 4]; li = cos(q + j * pi / 2 + pi / 4 - 2.2)
            for tip, o in ((-H, .7), (H, -.6)):
                T = (128, 128 + tip); lv = PINK['fill'][max(0, min(3, round(1.4 + 1.3 * li + o)))]; c.poly([T, a[:2], b[:2]], lv); c.line(T, a[:2], PINK['edge']); c.line(T, b[:2], PINK['edge']); c.line(a[:2], b[:2], PINK['rim'] if o > 0 and li > 0 else PINK['edge'])
        star(c, 128, 128, 30 + 7 * sin(u * TAU), 0, PINK['halo'], soft=PINK['rim'], minor=.45, thin=.7)
        for j in range(8):
            a = j * pi / 4 + .4; k = 102 + 5 * sin(u * TAU + j * 1.6); x, y = 128 + k * cos(a), 128 + k * sin(a); c.sq(x - 3, y - 3, 6, al(PINK['edge'], .6 + .4 * sin(u * TAU + j)), True); c.line((x, y), (128 + (k - 14) * cos(a), y), al(PINK['edge'], .6))
        F.append(A(c.im))
    S.add('orb', F, True, .36); up, dn = pm(cell(n, 0)), pm(cell(n, 1)); F = []; X, Y = grid(256, 256)
    for i in range(16):                  # 눌러 달라고 숨쉬는 버튼
        th = i / 16 * TAU; cap = np.clip((178 - Y) / 24, 0, 1) * (Y < 178); f = warp(up, 0, cap * (2.5 + 3 * sin(th))); g = (Y < 172) * (.2 + .24 * sin(th)); F.append(glint(lit(f, 1 + g), i / 16, .3, 12, .5))
    S.add('button', F, True, .42); body = dn.copy(); body[:92] = 0; F = []; r = random.Random(6)
    for i in range(18):                  # 눌리는 순간 → 전류가 튀며 잦아든다
        u = i / 17; press = 1 - ease(i / 3); f = over(turn(dn if False else body, 128, 190, 0, 1), up * 0); f = lit(f, 1 + .45 * math.exp(-i * .25) + .12 * sin(i * 1.4)); f = over(f * (1 - (Y < 172) * (press > .3))[..., None], warp(up, 0, 30 * (1 - press)) * min(1, press * 1.6)) if press > 0 else f; c = Cell()
        for j in range(6):
            v = (u * 2 + j * .29) % 1; x = 72 + j * 22; y = 126 - 6 * sin(j); k = sin(pi * v) * (1 - u * .5)
            if k > .1 and i > 1:
                P = [(x, y)]; rr = random.Random(j * 97 + int(u * 2 + j * .29))
                for q in range(5): P.append((P[-1][0] + rr.uniform(-12, 12) + 3 * sin(v * 9 + q), P[-1][1] - 15 * min(1, v * 2.4)))
                for a, b in zip(P, P[1:]): c.line(a, b, al(TEALP['rim'] if v < .5 else TEALP['edge'], k), 2 if v < .4 else 1)
            if i > 2: star(c, x, y + 24, 9 + 6 * sin(i * .9 + j), 0, TEALP['halo'], soft=TEALP['rim'], thin=.7)
        F.append(over(f, A(c.im)))
    S.add('pressed', F, True, .42); S.add('spark', burst(16, GOLD, 31, 256, 30, 100, 86), True, .75, once=True)
    F = []
    import crack as K; keep = (K.FILL[:], K.EDGE, K.RIM, K.CORE[:]); K.FILL[:] = TEALP['fill']; K.EDGE = TEALP['edge']; K.RIM = TEALP['rim']; K.CORE[:] = [(60, 170, 160, 235), (120, 236, 220, 245), (230, 255, 250, 255)]
    for i in range(12): c = Cell(256, 96); K.beam(c, i / 12); a = A(c.im); q = (a[..., 0] > a[..., 1] * 1.6) & (a[..., 0] > 40); a[q] = a[q][:, 3:] / 255 * np.float32([18, 74, 84, 255]); F.append(a)
    K.FILL[:], K.EDGE, K.RIM = keep[:3]; K.CORE[:] = keep[3]
    S.add('beam', F, False, .75); S.save()


# ---------- 캐시 방벽·NULL 우산 ----------
def barrier():
    n = 'vfx_cache_holo_barrier'; S = Sheet('vfx_barrier_flow'); base = np.median([pm(cell(n, i)) for i in range(4, 9)], 0).astype(np.float32); X, Y = grid(256, 256); an = np.arctan2(Y - 128, X - 128); R = np.hypot(X - 128, Y - 128); N = 18; k = .75
    def pose(u, s=1., heat=0.):
        th = u * TAU; seg = np.floor((an + pi) / TAU * 12); d = 2.2 * np.sin(th + seg * 2.1) * (R > 70); f = warp(base, d * np.cos(an), d * np.sin(an)); da = lambda o: np.angle(np.exp(1j * (an - th / 2 - o)))
        g = np.exp(-(da(0) / .3) ** 2) + np.exp(-(da(pi) / .3) ** 2); g += .5 * np.exp(-(da(.75) / .1) ** 2) + .5 * np.exp(-(da(pi + .75) / .1) ** 2); f = lit(f, 1 + g * 1.15 + heat); f[..., 3] = f[..., 3]; f[..., :3] = np.minimum(f[..., :3] + (g * 46 * f[..., 3] / 255 * (R > 70))[..., None], f[..., 3:]); return turn(f, 128, 128, 0, s) if s != 1 else f
    S.add('grow', [pose((i - 9) / 18 % 1, .22 + .78 * (1 - (1 - (i + 1) / 9) ** 3) * (1 + .09 * sin(pi * (i + 1) / 9)), .9 * (1 - i / 8)) for i in range(9)], False, k)
    S.add('hold', [pose(i / N) for i in range(N)], False, k)
    P = shatter(base, 40, 14, 3, (128, 128), 105, 70, None, 6, .5, fade=.8); S.add('crash', [lit(p, 1 + .9 * (1 - i / 13)) for i, p in enumerate(P)], False, k, once=True)
    S.save()
    n = 'vfx_null_umbrella_shield'; S = Sheet('vfx_umbrella_flow'); C = [pm(cell(n, i)) for i in range(8)]; dome = np.median(C[:4], 0).astype(np.float32); m = (np.hypot((X - 128) / 96, (Y - 170) / 96) < 1.06) | (Y > 158); dome *= m[..., None]; F = []; N = 20; sp = [burst(8, EMBER, 40 + j, 96, 10, 24, 30, big=.5) for j in range(5)]
    for i in range(N):
        th = i / N * TAU; a = np.arctan2(170 - Y, X - 128); f = lit(dome, 1 + .3 * np.sin(a * 6 - th) + .5 * np.exp(-((np.hypot(X - 128, Y - 170) - 92 * (i / N)) / 9) ** 2)); c = Cell()
        for j in range(9): v = (i / N + j * .381) % 1; q = .35 + j * .3; L = 150 - 60 * v; x, y = 128 + L * cos(q) * .95, 170 - L * sin(q); c.line((x, y), (x + 1, y - 9), al(ROSE['rim'], round(min(1, v * 3) * 3) / 3)); c.sq(x, y, 2, CORE[1])
        f = over(f, A(c.im))
        for j in range(5):
            v = (i - j * 4) % N
            if v < 8: q = (.5, 2.2, 1.2, 2.75, 1.75)[j]; x, y = round(128 + 90 * cos(q)) - 48, round(170 - 90 * sin(q)) - 48; pad = np.zeros_like(f); y0, x0 = max(0, y), max(0, x); s = sp[j][v][y0 - y:, x0 - x:]; s = s[:256 - y0, :256 - x0]; pad[y0:y0 + s.shape[0], x0:x0 + s.shape[1]] = s; f = over(f, pad)
        F.append(f)
    S.add('dome', F, True, .85); F = []
    for i in range(12): th = i / 12 * TAU; tail = np.clip((190 - X) / 160, 0, 1); f = warp(C[6], tail * 7 * np.sin(th + abs(Y - 128) / 7), tail * 5 * np.sin(th - X / 18) * np.clip((Y - 128) / 20, -1, 1)); F.append(lit(f, 1 + .35 * np.sin(th + X / 20)))
    S.add('missile', F, True, .3); F = []
    for i in range(12):
        u = i / 12; f = warp(C[4], 0, 2.2 * np.sin(u * TAU - X / 256 * TAU * 3) * np.clip(abs(Y - 128) / 12, 0, 1)); F.append(lit(f, 1.18 + .32 * np.sin(X / 256 * TAU * 4 - u * TAU)))
    S.add('beam', F, False, .75); F = []
    S.add('star', [turn(lit(C[5], 1 + .3 * sin(i / 8 * TAU)), 128, 128, i / 8 * pi / 2, .92) for i in range(8)], False, .5); S.save()


JOBS = dict(warn=warn, knight=knight, golem=golem, books=books, book_boss=book_boss, arcade=arcade, barrier=barrier)
if __name__ == '__main__':
    for k in sys.argv[3:] or JOBS: JOBS[k]()

"""Lays the ground under standing and side water level, with a bank beside it.

The relief is a 20 m satellite grid (2.5 m round a hill): it smears woods and banks over the water, and an old arm or
a pond painted by its mask climbed the slope (Rustam, 2026-12-26: "what is this water on the slope?"). The Belaya
itself is carved by src/river/course.ts and keeps its course; this is everything else that is wet. Shade on a cliff
passed for water in the mask: what stands on a slope is no water, it leaves the mask (Yuraktau's north face, 5.6 ha).

Lakes known to the map (lakes.json, made by lakes.py) are water whatever the mask says: under Yuraktau's cliff the
shade and a real old arm were one blot.

Writes cover.bin, strip.bin, surface.bin and hill.bin; run banks.mjs after it (the river's levels are read from the
strip). From the engine's root:
    python land/level.py <folder with the hills' first files: hill.bin and cover.bin, shakhtau/hill.bin, ...>
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

from strip import strip as join

root, raw = Path('public/valley'), Path(sys.argv[1])
STEP, X0, Z0, W, H = 10, -6400, -27200, 1281, 3361  # the mask's lattice in Toratau's metres
hills = [('', 0, 0, 1200), ('shakhtau', -1027.1, -10586.9, 1600), ('kushtau', -929.9, -15329.7, 2200), ('yuraktau', -120.3, -20819.3, 1200)]


def read(path, dtype):
    return np.frombuffer(gzip.decompress(path.read_bytes()), dtype)


def save(path, data):
    path.write_bytes(gzip.compress(data.tobytes(), 7, mtime=0))
    print(path, path.stat().st_size)


def sample(grid, u, v):
    return nd.map_coordinates(grid, [v, u], order=1, mode='nearest')


x, z = np.meshgrid(X0 + STEP * np.arange(W, dtype=float), Z0 + STEP * np.arange(H, dtype=float))
join()  # the strip before any levelling
strip = read(root / 'strip.bin', '<u2').reshape(1681, 641) / 64
fine = {k: read(raw / k / 'hill.bin', '<u2') / 64 for k, *_ in hills}
fine = {k: h.reshape(int(len(h) ** 0.5), -1) for k, h in fine.items()}

# the wet cells: each row from the survey whose middle is nearest, as the page's bands take them
near = np.argmin([abs(z - cz) for _, _, cz, _ in hills], axis=0)
mask = np.zeros_like(x)
for n, (k, cx, cz, _) in enumerate(hills):
    c = read(raw / k / 'cover.bin', 'u1').reshape(1281, 1281, 4)[..., 3] / 255.0
    m = near == n
    mask[m] = sample(c, (x[m] - cx) / STEP + 640, (z[m] - cz) / STEP + 640)
wet = mask > 0.42

# the mapped lakes and small rivers, as a share of each cell
fine_cells = Image.new('L', (W * 4, H * 4))
draw = ImageDraw.Draw(fine_cells)
for k in json.loads(Path(__file__).with_name('lakes.json').read_text()):
    line = [((a - X0) / STEP * 4 + 1.5, (b - Z0) / STEP * 4 + 1.5) for a, b in k['points']]
    if 'width' in k:
        draw.line(line, fill=1, width=round(k['width'] / STEP * 4), joint='curve')
    else:
        draw.polygon(line, fill=1)
# Tugar-Salgan is a photo interpretation in Toratau metres. Replace the
# satellite blot, including its soft fringe, before judging connected bodies.
tugar = json.loads(Path(__file__).with_name('tugar-salgan.json').read_text())
west, north, east, south = tugar['replace']
replace = (x >= west) & (x <= east) & (z >= north) & (z <= south)
wet[replace] = False
for ring, fill in [('shore', 1), ('islet', 0)]:
    draw.polygon([((a - X0) / STEP * 4 + 2, (b - Z0) / STEP * 4 + 2)
                  for a, b in tugar[ring]], fill=fill)
lake = np.asarray(fine_cells, float).reshape(H, 4, W, 4).mean((1, 3))
print('Tugar-Salgan ha', lake[replace].sum() * STEP**2 / 10000)
wet &= lake < 0.42  # judged without them

# metres from the Belaya's edge (below 0: in it) and its level there
course = np.array(json.loads((root / 'course.json').read_text())['points'])
middle = sample(strip, (course[:, 0] + 6400) / 20, (course[:, 1] + 27200) / 20)
middle = np.minimum.accumulate(nd.median_filter(middle, 13, mode='nearest'))
river, level = np.full(x.shape, 1e9), np.zeros(x.shape)
for a, b, ya, yb in zip(course[:-1], course[1:], middle[:-1], middle[1:]):
    r = max(a[2], b[2]) + 60
    i0, i1 = (np.array([min(a[0], b[0]) - r, max(a[0], b[0]) + r]) - X0) // STEP
    j0, j1 = (np.array([min(a[1], b[1]) - r, max(a[1], b[1]) + r]) - Z0) // STEP
    s = np.s_[max(0, int(j0)):int(j1) + 1, max(0, int(i0)):int(i1) + 1]
    d = b[:2] - a[:2]
    t = np.clip(((x[s] - a[0]) * d[0] + (z[s] - a[1]) * d[1]) / (d @ d), 0, 1)
    q = np.hypot(x[s] - a[0] - d[0] * t, z[s] - a[1] - d[1] * t) - a[2] - (b[2] - a[2]) * t
    m = q < river[s]
    river[s] = np.where(m, q, river[s])
    level[s] = np.where(m, ya + (yb - ya) * t, level[s])

# the lowest of the two reliefs
ground = sample(strip, (x + 6400) / 20, (z + 27200) / 20)
for k, cx, cz, half in hills:
    h, m = fine[k], np.maximum(abs(x - cx), abs(z - cz)) < half - 60
    s = (len(h) - 1) / (2 * half)
    ground[m] = np.minimum(ground[m], sample(h, (x[m] - cx + half) * s, (z[m] - cz + half) * s))


def around(wet):
    """The lowest wet ground within 100 m."""
    return nd.minimum_filter(np.where(wet, ground, 1e3), footprint=np.hypot(*np.mgrid[-10:11, -10:11]) <= 10)


def bodies(wet):
    body, count = nd.label(wet, np.ones((3, 3)))
    size = np.bincount(body.ravel())
    size[0] = 0
    return body, count, size < 1500  # under 15 ha: a pond, one level


def part(body, count, share):
    out = np.zeros(count + 1)
    out[1:] = nd.labeled_comprehension(ground, body, np.arange(1, count + 1), lambda v: np.percentile(v, share), float, 0)
    return out


# no water stands on a slope: a pond with a spread of heights, or a cell far over the water beside it, is shade
body, count, pond = bodies(wet)
steep = part(body, count, 85) - part(body, count, 15) > 6
dry = wet & (river > 0) & ((pond & steep)[body] | (ground - around(wet) > 14))
print('shade taken for water:', int(dry.sum()), 'cells')
wet &= ~dry
body, count, pond = bodies(wet)
size = np.bincount(body.ravel())
wet &= size[body] > 3  # a few cells left over
dry |= replace | ((mask > 0.42) & ~wet)
edge = nd.binary_dilation(dry) & ~wet
mask[dry | edge] = 0
mask = np.maximum(mask, lake)
wet |= lake > 0.42
print('mapped lakes:', int((lake > 0.42).sum()), 'cells')
for k, cx, cz, half in hills:
    c = read(raw / k / 'cover.bin', 'u1').reshape(1281, 1281, 4).copy()
    gx, gz = np.meshgrid(-6400 + 10.0 * np.arange(1281) + cx, -6400 + 10.0 * np.arange(1281) + cz)
    u, v = np.rint((gx - X0) / STEP).astype(int), np.rint((gz - Z0) / STEP).astype(int)
    inside = (u >= 0) & (u < W) & (v >= 0) & (v < H)
    gone = np.zeros(u.shape, bool)
    gone[inside] = (dry | edge)[v[inside], u[inside]]
    c[..., 3][gone] = 0
    kind = np.asarray(Image.open(root / k / 'kind.jpg'))
    n = len(kind) - 1
    i, j = (np.clip(np.rint((g - o + half) * n / (2 * half)).astype(int), 0, n) for g, o in ((gx, cx), (gz, cz)))
    near_hill = np.maximum(abs(gx - cx), abs(gz - cz)) < half
    bare = np.where(near_hill & (kind[j, i, 0] > 110), 2, np.where(near_hill & (kind[j, i, 1] > 110), 1, np.where(c[..., 0] > 2, 3, 0)))
    was = gone & (c[..., 1] == 4)
    c[..., 1][was] = bare[was]
    share = np.zeros(u.shape)
    share[inside] = lake[v[inside], u[inside]]
    c[..., 3] = np.maximum(c[..., 3], np.rint(share * 255).astype('u1'))
    c[..., 1][share > 0.42] = 4
    c[..., 0][share > 0.42] = 0
    save(root / k / 'cover.bin', c)
join()  # its picture of the ground from the cleaned masks

# the water's own level: the low ground of its neighbourhood, one height for a pond, the river's where they join
body, count, pond = bodies(wet)
low, flat = around(wet), part(body, count, 12)
own = np.where(pond[body], flat[body], low)
belaya = wet & (river < 0)
own[belaya] = level[belaya]
own[~wet] = 0
free = wet & ~belaya & (~pond[body] | np.isin(body, np.unique(body[belaya])))
weight = nd.uniform_filter(wet.astype(float), 3)
for _ in range(400):
    mean = nd.uniform_filter(own, 3) / np.maximum(weight, 1e-6)
    own[free] = mean[free]

side = wet & (river > 0)
print('wet', int(wet.sum()), 'beside the river', int(side.sum()), 'bodies', count,
      'raised by the grid over 1 m:', int((ground - own > 1)[side].sum()), 'over 3 m:', int((ground - own > 3)[side].sum()))


def lay(h, px, pz, step):
    """The grid `h` at (px, pz) with level water; `step`: its spacing, so that the shelf reaches the next point."""
    u, v = (px - X0) / STEP, (pz - Z0) / STEP
    m = sample(mask, u, v)
    is_wet = m > 0.42
    away, (j, i) = nd.distance_transform_edt(~is_wet, return_indices=True)
    away = away * step
    near_river = sample(np.minimum(river, 1000), u, v)
    y = nd.map_coordinates(own, [np.clip(np.rint(v[j, i]), 0, H - 1), np.clip(np.rint(u[j, i]), 0, W - 1)], order=0)
    # a point of the mask that rounds to dry land has no level: the nearest wet one's
    cells = nd.distance_transform_edt(~wet, return_distances=False, return_indices=True)
    cj, ci = np.clip(np.rint(v[j, i]), 0, H - 1).astype(int), np.clip(np.rint(u[j, i]), 0, W - 1).astype(int)
    y = own[cells[0][cj, ci], cells[1][cj, ci]]
    shelf = 0.7 * step
    e = np.maximum(0, away - shelf)
    top = y + 0.1 + np.minimum(e, 4) * 0.12 + np.clip(e - 4, 0, 10) * 0.5 + np.maximum(0, e - 14) * 1.6
    foot = y + 0.08 - np.maximum(0, away - 12) * 0.12
    out = np.where(is_wet, y, np.where(away < 120, np.clip(h, np.minimum(foot, top), top), h))
    # the river's own bed and banks are carved when the page reads the ground
    keep = np.clip((near_river + 6) / 12, 0, 1)
    return h + (out - h) * keep


px, pz = np.meshgrid(-6400 + 20.0 * np.arange(641), -27200 + 20.0 * np.arange(1681))
done = lay(strip, px, pz, 20)
print('strip: lowered over 1 m', int((strip - done > 1).sum()), 'raised over 1 m', int((done - strip > 1).sum()))
save(root / 'strip.bin', np.rint(done * 64).clip(0, 65535).astype('<u2'))
for k, cx, cz, half in hills:
    h = fine[k]
    step = 2 * half / (len(h) - 1)
    line = -half + step * np.arange(len(h))
    px, pz = np.meshgrid(line + cx, line + cz)
    done = lay(h, px, pz, step)
    print(k or 'toratau', 'step', step, 'lowered over 1 m', int((h - done > 1).sum()), 'raised over 1 m', int((done - h > 1).sum()))
    save(root / k / 'hill.bin', np.rint(done * 64).clip(0, 65535).astype('<u2'))

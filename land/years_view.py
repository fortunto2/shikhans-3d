"""Offline section renderer. First run YEAR_DOTS=1 node --test src/years-plants.test.mjs."""

import json
from PIL import Image, ImageDraw
from years import DATES, OUT, ROOT, X, gzip, map_coordinates, np

look = ROOT / "_look"


def load(name, shape):
    return (
        np.frombuffer(gzip.decompress((OUT / name).read_bytes()), "<u2")
        .reshape(shape)
        .astype("f")
        / 64
    )


wide = load("strip.bin", (1681, 641))
hill = load("shakhtau/hill.bin", (1281, 1281))
raw = gzip.decompress((OUT / "years.bin").read_bytes())
diff = (
    np.frombuffer(raw, "u1", count=14 * X.size, offset=8).reshape(7, 2, -1).astype("i4")
)
lift = (diff[:, 0] + diff[:, 1] * 256).cumsum(1).astype("i2")[::-1].cumsum(0)[
    ::-1
].reshape(7, *X.shape) / 16
atlas = np.frombuffer(raw, "u1", count=8 * 641 * 1681, offset=8 + 14 * X.size).reshape(
    8, 1681, 641
)


def sample(a, x, z):
    return map_coordinates(a, [z, x], order=1, mode="nearest")


def height(x, z):
    h = sample(wide, (x - 1027.1) / 20 + 320, (z - 186.9) / 20 + 840)
    inside = np.maximum(abs(x), abs(z)) <= 1600
    h[inside] = sample(hill, x[inside] / 2.5 + 640, z[inside] / 2.5 + 640)
    if k < 7:
        h += sample(lift[k], (x + 1200) / 4, (z + 1120) / 4)
    return h


def photo(x0, z0, dy, yaw, pitch):
    w, h, f = 640, 360, 344
    y0 = height(np.array([x0]), np.array([z0]))[0] + dy
    a, b = np.radians([yaw, pitch])
    sn, cs = np.sin(a), np.cos(a)
    # Vertical columns projected in cylindrical elevation, with occlusion.
    horizon = h / 2 + f * np.tan(b)
    side = (np.arange(w) - w / 2) / f
    depth = np.r_[
        np.arange(1, 200, 0.5), np.arange(200, 3200, 2), np.arange(3200, 5100, 10)
    ][:, None]
    x = x0 + depth * (cs * side - sn)
    z = z0 + depth * (-sn * side - cs)
    y = height(x, z)
    sy = horizon + (y0 - y) * f / depth
    top = np.minimum.accumulate(sy, 0)
    ix = np.arange(w)
    hits = np.stack([np.searchsorted(-top[:, i], -np.arange(h)) for i in ix], 1)
    sky = hits >= len(depth)
    j = hits.clip(0, len(depth) - 1)

    def grab(v):
        return v[j, ix]

    dz, dx = np.gradient(y, depth[:, 0], 1)
    dx *= f / depth
    dz -= dx * side
    gx, gz = cs * dx - sn * dz, -sn * dx - cs * dz
    light = grab((0.39 + 0.89 * gx - 0.2 * gz) / np.sqrt(1 + gx * gx + gz * gz))
    x, z = grab(x), grab(z)

    def field(i, j):
        return (
            sample(atlas[k, j : j + 256, i : i + 320], (x + 1120) / 8, (z + 1120) / 8)
            / 255
        )

    dig, water, cliff, wood = (
        field(320, 0),
        field(320, 256),
        field(320, 512),
        field(0, 1360),
    )
    rng = np.random.default_rng(17)
    grain = sum(
        a
        * sample(rng.normal(size=(512, 512)), (x / s + 256) % 511, (z / s + 256) % 511)
        for s, a in [(90, 0.6), (24, 0.38), (6, 0.17)]
    )

    def mix(a, b, t):
        return a + (np.array(b) - a) * t[..., None]

    green = mix([141, 148, 80], [52, 85, 48], wood)
    ochre = mix([199, 178, 143], [150, 81, 49], np.clip(grain - 0.33, 0, 1))
    rgb = mix(green, ochre, np.maximum(dig, cliff))
    rgb *= (0.66 + 0.69 * np.maximum(0, light) + 0.08 * grain)[..., None]
    rgb = mix(rgb, [68, 125, 140], water)
    D = depth[j, 0]
    rgb = mix(rgb, [199, 187, 170], 1 - np.exp(-D / 5200))
    rgb[sky] = [237, 207, 169]
    im = Image.fromarray(rgb.clip(0, 255).astype("u1"))
    draw = ImageDraw.Draw(im)
    px, pz, size = plants.T
    d = -sn * (px - x0) - cs * (pz - z0)
    u = w / 2 + f * (cs * (px - x0) - sn * (pz - z0)) / d
    v = horizon + (y0 - height(px, pz) - size * 0.68) * f / d
    visible = (d > 2) & (u >= 0) & (u < w) & (v >= 0) & (v < h)
    indices = np.flatnonzero(visible)
    for t in indices[np.argsort(-d[visible])]:
        if D[int(v[t]), int(u[t])] + 6 < d[t] and not sky[int(v[t]), int(u[t])]:
            continue
        r = max(0.55, min(22, size[t] * 0.26 * f / d[t]))
        draw.ellipse(
            (u[t] - r, v[t] - r, u[t] + r, v[t] + r),
            (51, 75 + int(17 * np.sin(px[t])), 40),
        )
    return im


for k, date in enumerate(DATES):
    plants = np.array(json.loads((look / f"dots-{date}.json").read_text()))
    for title, view in dict(
        air=(-1500, 1300, 350, -50, -16),
        start=(4, 356, 1.7, 1, 0),
        ridge=(-200, 1400, 120, -115, -5),
        cut=(640, 840, 480, 49, -22),
    ).items():
        photo(*view).save(look / f"{date}-{title}.jpg", quality=92)

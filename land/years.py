"""Reproduce the registration with python3 land/years.py --fit."""

from pathlib import Path
import gzip, os, sys, json
import numpy as np
from scipy.ndimage import (
    map_coordinates,
    gaussian_filter as blur,
    distance_transform_edt as distance,
    label,
)
from scipy.optimize import least_squares

ROOT = Path(__file__).resolve().parents[1]
IN = Path(os.environ.get("YEARS_IN", ROOT / "_look/time"))
OUT = ROOT / "public/valley"
DATES = (1949, 1962, 1975, 1984, 2012, 2016, 2022, 2024)


def fit():
    survey = np.frombuffer(
        gzip.decompress((OUT / "shakhtau/hill.bin").read_bytes()), "<u2"
    )
    n = round(np.sqrt(len(survey)))
    survey = survey.reshape(n, n) / 64
    source = np.load(IN / "shakh_2024.npy").astype(float)
    print("ranges", n, survey.min(), survey.max(), source.min(), source.max())
    z, x = np.mgrid[-1440:1441:32, -1440:1441:32]
    y = map_coordinates(
        survey, [(z + 1600) * (n - 1) / 3200, (x + 1600) * (n - 1) / 3200], order=1
    )
    for east, south in [(1, 1), (-1, 1), (1, -1), (-1, -1)]:

        def residual(v):
            dx, dz, dy = v
            h = map_coordinates(
                source,
                [799.5 + (south * z + dz) / 2, 799.5 + (east * x + dx) / 2],
                order=1,
            )
            return (h + dy - y).ravel()

        r = residual([0, 0, 0])
        a = least_squares(
            residual,
            [0, 0, -r.mean()],
            bounds=([-155, -155, -500], [155, 155, 500]),
            loss="soft_l1",
            f_scale=0.1,
            ftol=1e-6,
        )
        print(
            east,
            south,
            "centred",
            round(r.std(), 3),
            "fit",
            a.x.round(3),
            "rms",
            round(a.fun.std(), 3),
            "median p95 max",
            np.percentile(abs(a.fun), [50, 95, 100]).round(2),
        )


if __name__ == "__main__" and "--fit" in sys.argv:
    fit()

# Local coordinates from the centre of Shakhtau. Keep a collar of zero
# change, including enough room for a texel on the 1201-point strip.
Z, X = np.mgrid[-1120:929:4, -1200:1553:4]


def sample(kind, t):
    return map_coordinates(
        np.load(IN / f"{kind}_{t}.npy"), [799.5 + Z / 2, 799.5 + X / 2], order=1
    )


def ramp(t):
    f = np.clip(t, 0, 1)
    return f * f * (3 - 2 * f)


def pond(modern, t):
    # The two surveys disagree at the lip. Only the connected interior
    # over the levelled bed is a candidate. Keep 12 m inside the flat.
    if t < 2016:
        return np.zeros_like(X)
    footprint = blur(sample("lake", t).astype(float), 2) > 128
    clear = distance(modern == 8) * 4
    area, n = label(footprint & (clear >= 16))
    lake = area == np.argmax(np.bincount(area.ravel())[1:]) + 1
    return (distance(lake) - distance(~lake)) * 4


def paint(t, h, dig, wet, wood):
    # The unused alpha of the surface atlas. The bottom right 641 by
    # 1681 is the far RGB picture, outside the rolling 800 m bands.
    atlas = np.zeros((1681, 641), np.uint8)

    def unit(x):
        return np.rint(255 * np.clip(x, 0, 1)).astype("u1")

    def local(x):
        return unit(x[:512:2, 20:660:2])

    atlas[:840, :320] = wood
    atlas[:256, 320:640] = local(dig)
    atlas[256:512, 320:640] = local(wet)
    gz, gx = np.gradient(blur(h, 1), 4)
    slope = np.hypot(gx, gz)
    # Reconstructed steppe and forest share the drainage divides.
    # Lower face values are dust and scree, high values are rock.
    hill = ramp((sample("shakh", 1949) - sample("shakh", 2024) - 1) / 15)
    if t <= 1984:
        def before(kind):
            return map_coordinates(np.load(IN / f"hill_{kind}_1949.npy"),
                                   [799.5 + Z / 2, 799.5 + X / 2], order=1)
        crag = before("rock")
        mature = before("wood")
        # Spare 76 rows above the road map. Only the west apron needs
        # independent scree. Zero edges let the shader clamp outside.
        dust = before("scree") * hill * (1 - dig)
        atlas[769:843, 321:639] = unit(dust[144:366:3, 21:339])
    else:
        crag = ramp((slope - .43) / .5) * ramp((h - 55) / 60) * (1 - .62 * ramp((gz - .05) / .36))
        site = ramp((h - 42) / 47) * ramp((223 - h) / 43) * (1 - ramp((slope - .48) / .44))
        mature = (.45 + .55 * ramp((-Z + 45) / 305)) * ramp((gz + .04) / .24) * site
    atlas[512:768, 320:640] = local(crag * (1 - dig) * hill)
    atlas[1360:1616, :320] = local(mature * (1 - dig) * hill)
    atlas[1360:1616, 320:640] = local(hill)
    # Distance to the haul road centre, saturated at 16 m. The shader
    # keeps the paired tyre lines separate at walking distance.
    from PIL import Image, ImageDraw

    roads = json.loads((IN / f"work_{t}.json").read_text())["roads"]
    if roads:
        im = Image.new("L", (640 * 3, 512 * 3), 0)
        for row in roads:
            ImageDraw.Draw(im).line(
                [(x + 442.1 + 1120, z + 537.3 + 768) for x, _, z in row], 255, 1
            )
        tracks = distance(np.asarray(im) == 0)[::3, ::3]
        atlas[844:1356, :640] = unit(1 - tracks / 16)
    return atlas


def woods():
    j, i = np.mgrid[:840, :320]
    u = 230 + (i * 40 - 6400 + 585) / 30
    v = 444.5 + (j * 40 - 27200 + 10050) / 30

    def grid(year):
        return map_coordinates(
            np.load(IN / f"wood_{year}.npy"), [v, u], order=1, mode="constant"
        ).astype(float)

    old = grid(2024)
    for t in DATES:
        # Positive historical evidence extends modern stands. Quantise
        # probabilities to 16 steps to avoid paying for image noise.
        yield (np.rint(np.clip((grid(t) - old) * 1.7, 0, 255) / 17) * 17).astype("u1")


def survey():
    survey = np.frombuffer(
        gzip.decompress((OUT / "shakhtau/hill.bin").read_bytes()), "<u2"
    )
    return map_coordinates(
        survey.reshape(1281, 1281) / 64, [640 + Z / 2.5, 640 + X / 2.5], order=1
    )


def surfaces():
    modern = survey()
    now = sample("shakh", 2024) - 115
    # In the pit the engine levelled the modern pond. Use the old absolute
    # elevations there. Outside, keep its own hillsides, roads and banks.
    end = sample("dig", 2024) / 255
    margin = np.minimum.reduce([X + 1200, 1552 - X, Z + 1120, 928 - Z])
    taper = ramp((margin - 32) / 80)
    original = sample("shakh", 1949)
    change = np.maximum(end, ramp((abs(original - 115 - now) - 0.25) / 4)) * taper
    for t in DATES:
        h = sample("shakh", t) - 115
        if t >= 2022:
            h = modern
        dig = sample("dig", t) / 255.0
        target = modern + (h - modern) * change
        if t == 2022:
            # The last two inputs share a DEM. Use 12 m cuts on its
            # exposed faces only, tapering into the lower survey.
            rise = np.hypot(*np.gradient(blur(target, 2), 4))
            level = (
                (target - 8) / 12
                + 0.11 * np.sin(Z / 109)
                + 0.055 * np.sin((X + Z) / 51)
            )
            lift = 12 * (np.clip((level % 1 - 0.08) / 0.24, 0, 1) - level % 1)
            target += (
                np.maximum(0, lift)
                * dig
                * ramp((rise - 0.1) / 0.12)
                * ramp((target - 10) / 10)
            )
        if t in (2016, 2022):
            shore = pond(modern, t)
            level = 11 if t == 2016 else 8
            base = target
            target = np.maximum(target, level + 1.25 * ramp((-shore - 8) / 10))
            target = np.where(shore >= -8, level, target)
            target = base + (target - base) * ramp((shore + 42) / 14)
        yield np.rint((target - modern) * 16).astype("<i2")


def homes():
    # Different OSM inventories (3626 vs 4607). Transfer the actual dated
    # blocks of time/build.py, never zip unrelated roofs by record index.
    from collections import Counter

    evidence = Counter(
        y for y, c in json.loads((IN / "houses_year.json").read_text()) if c
    )
    blocks = [
        (1962, 157, 376, 196, 401),
        (1975, 218, 147, 252, 180),
        (1975, 226, 287, 254, 325),
        (1984, 247, 315, 262, 341),
        (1975, 200, 725, 233, 748),
        (2012, 235, 369, 253, 392),
        (2016, 168, 372, 205, 408),
    ]
    raw = (ROOT / "src/village/houses.bin").read_bytes()
    assert raw[:4] == b"VIL1"
    w = np.frombuffer(raw, "<i2")
    dates = bytearray()
    i = 2
    while i < len(w):
        kind, n = w[i : i + 2].tolist()
        i += 2
        if kind < 10:
            a, b, width, d, _, _ = w[i : i + 6].tolist()
            i += 6
            if d > 6:
                x, z = a / 2, b / 2 - 10400
                # Undo the local OSM registration from land/houses.py.
                knots = [-24000, -15330, -10587, -4400, -1200, 2900]
                u = (
                    230
                    + (x + 585 - np.interp(z, knots, [6, -28, -28, -6, -22, -18])) / 30
                )
                v = (
                    444.5
                    + (
                        z
                        + 10049.6
                        - np.interp(z, knots, [-18, -26, -26, -36, -40, -44])
                    )
                    / 30
                )
                # Same unknown-date policy as old/year.py.
                date = next(
                    (
                        y
                        for y, l, t, r, h in blocks
                        if evidence[y] and l <= u <= r and t <= v <= h
                    ),
                    2012,
                )
                # The village already existed in the 1940s. Retain only
                # small cottages from its earliest visible block as a proxy.
                if date == 1962 and kind == 1 and width < 105:
                    date = 1949
                dates.append(date - 1900)
        i += 2 * n
    assert i == len(w)
    print("house dates", Counter(dates))
    return dates


def corridors(atlas, t):
    # Broad permission for the existing fine road shader. Both inventories
    # have the same 1164 records. Keep the full geometry out of this pack.
    from PIL import Image, ImageDraw

    lines = json.loads((ROOT / "land/roads.json").read_text())
    dates = json.loads((IN / "roads_year.json").read_text())
    assert len(lines) == len(dates)
    im = Image.new("L", (128, 320))
    draw = ImageDraw.Draw(im)
    for line, (year, confidence) in zip(lines, dates):
        if (year if confidence else 2012) > t:
            continue
        draw.line(
            [((x + 6400) / 100, (z + 25600) / 100) for x, z in line["points"]], 255, 2
        )
    atlas[1616:1680, :640] = np.array(im).reshape(64, 640)


def pack():
    import struct

    raw = np.stack(list(surfaces()))
    # Digging only goes down and dumping only goes up, and 1949 is the reconstruction itself: a later stage never
    # raises an earlier one. Where 1949 lies under today's ground the difference is fill.
    frames = np.where(
        raw[0] < 0,
        np.maximum(raw[0], np.minimum.accumulate(raw[::-1], axis=0)[::-1]),
        np.minimum(raw[0], np.maximum.accumulate(raw[::-1], axis=0)[::-1]),
    ).astype("<i2")
    # Send changes backwards in time. Split high and low bytes after
    # spatial differencing so gentle grades cost almost nothing.
    data = bytearray(struct.pack("<4sHH", b"SHK3", *X.shape[::-1]))
    for a, b in zip(frames, frames[1:]):
        d = np.diff((a - b).ravel(), prepend=np.int16(0)).astype("<i2")
        data.extend(d.view("u1").reshape(-1, 2).T.tobytes())
    modern = survey()
    excavated = np.zeros_like(modern)
    for t, f, wood in zip(DATES, frames, woods()):
        shore = pond(modern, t)
        wet = ramp((shore + 6) / 12) if t >= 2016 else np.zeros_like(modern)
        dig = sample("dig", t) / 255.0
        # A working is not the entire photographic outline. Leave
        # undisturbed upper slopes green until they are actually cut.
        if t < 2022:
            dig *= ramp(((frames[0] - f) / 16 - 1) / 6)
        # The outlines are independent photo traces. A narrower later
        # outline must not put the original turf back on an earlier cut.
        if t <= 1984:
            excavated = np.maximum(excavated, dig)
            dig = excavated
        atlas = paint(t, modern + f / 16, dig, wet, wood)
        corridors(atlas, t)
        data.extend(atlas.tobytes())
    data.extend(homes())
    packed = gzip.compress(data, compresslevel=7, mtime=0)
    print(len(data), "bytes, packed", len(packed))
    assert len(packed) < 2500000
    (OUT / "years.bin").write_bytes(packed)


if __name__ == "__main__" and "--fit" not in sys.argv:
    pack()

"""Rebuild the hill material masks in place. Run python3 land/toratau.py [hill ...].
Inputs are the local survey files and the supplied aerial mosaics in photos/.
The square spans both end points. Keep the channels of make_land.py.
"""
import gzip
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[1]
HILLS = dict(toratau=('tora', 1200, 1), kushtau=('kush', 2200, 2),
             yuraktau=('yurak', 1200, 2), shakhtau=(None, 1600, 2))


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def read(file, dtype):
    return np.frombuffer(gzip.decompress(file.read_bytes()), dtype)


def survey(path, half, step):
    data = read(path / 'hill.bin', '<u2')
    n = round(np.sqrt(data.size))
    if n < 3 or n * n != data.size:
        raise ValueError(f'Invalid relief grid in {path}')
    size = 2 * half // step + 1
    h = nd.zoom(data.reshape(n, n).astype('f') / 64, size / n, order=1)
    # Ignore artificial metre-scale shelves in detail.bin. Compare a rib
    # with the shoulders on either side at two different drainage scales.
    fine = nd.gaussian_filter(h, 2 / step)
    broad = nd.gaussian_filter(h, 9 / step)
    slope = np.hypot(*np.gradient(fine, step))
    lean = np.hypot(*np.gradient(broad, step))
    rib = np.clip((fine - broad) / 2 + (fine - nd.gaussian_filter(h, 19 / step)) / 7, -1, 1)
    sky = np.clip(1 - sum(np.maximum(nd.gaussian_filter(h, r / step) - h, 0) / r
                          for r in (3, 9, 27)) * .9, .25, 1)
    return h, slope, lean, rib, sky


def toratau(rgb, h, slope, lean, rib, x, z):
    r, g, b = rgb
    # Blue survives in the shadow of white limestone. Straw and grass
    # both lose it. Normalise for the different lighting of the flight strips.
    pale = ramp(78, 142, b) * ramp(24, 1, g - b)
    north = ramp(-50, -210, z) * ramp(-320, -130, x)
    steep = ramp(.51, .90, slope + .10 * rib)
    visible = ramp(.19, .44, lean) * ramp(100, 145, h) * (1 - .78 * north)
    rock = visible * ramp(.30, 1.09, pale + .33 * rib) * (.08 + .92 * steep)
    line = drainage(h, b - nd.gaussian_filter(b, 12), 1)
    fissure = ramp(0, -16, line + rib * 5)
    # Resolve the pale ribs into individual faces. A locally darker,
    # yellowish breakslope can carry turf even on a convex spur.
    split = ramp(3, -8, line) * ramp(-4, 11, g - b)
    face = ramp(115, 160, b) * ramp(15, -1, g - b)
    rock *= (1 - .72 * fissure) * (1 - .64 * split) * (.59 + .41 * face)
    # Sparse light traces in the otherwise dark grass on the N and NW.
    flank = ramp(10, -130, z) * ramp(100, -25, x) * ramp(-360, -210, x)
    scar = ramp(3, 19, line) * ramp(115, 144, b) * ramp(.28, .63, slope)
    rock = np.maximum(rock, flank * scar * ramp(128, 182, h) * .83)
    apron = ramp(-295, -365, x) * ramp(205, 100, np.abs(z + 70))
    scree = visible * ramp(.3, .95, pale + .35 * apron) * (1 - ramp(.36, .84, rock))
    scree *= np.maximum(apron, ramp(-.2, .57, rib) * ramp(.65, .32, lean))
    # A narrow broken margin fed by adjacent outcrops. The broad toe
    # is only fed where pale material is visible on the aerial mosaic.
    scree *= (1 - .45 * fissure) * (1 - .51 * split)
    debris = nd.gaussian_filter(rock, 3)
    scree = np.maximum(scree, ramp(.12, .48, debris) * ramp(.86, .26, rock) * .65)
    # The western apron is smooth even at repose. Its ochre streaks
    # lose blue but remain brighter than the adjacent turf.
    fan = ramp(-293, -351, x) * ramp(170, 95, np.abs(z + 57))
    fan = fan * ramp(99, 128, h) * ramp(.25, .51, lean) * ramp(118, 155, r)
    rock *= 1 - fan
    scree = np.maximum(scree, fan)
    clay = ramp(10, 25, r - b) * ramp(.6, 4.6, r - g) * ramp(.34, .78, fan)
    # Low tails of fine sediment on the west. Retain turf fingers in
    # the darker stripes and let the two ochre deposits stay continuous.
    tongue = ramp(115, 157, b + line * .6) * ramp(.12, .36, lean)
    margin = ramp(-285, -366, x) * ramp(175, 104, np.abs(z + 60)) * ramp(-440, -385, x)
    clay = nd.gaussian_filter(clay, 1.8)
    scree *= 1 - margin * ramp(148, 110, b + line) * .57 * (1 - ramp(.06, .38, clay))
    scree = np.maximum(scree, margin * tongue * .81)
    # Only Toratau reserves the top fifth of green for clay.
    scree = .79 * scree + .21 * clay
    return rock, scree


def northern_hollows(h, sky, x, z):
    # Retain the closed depressions at the northern foot at small mip sizes.
    # The broad term measures shelter in the hollows between the spurs.
    north = ramp(-90, -270, z) * ramp(855, 330, np.abs(x))
    shade = np.maximum(0, nd.gaussian_filter(h, 22) - h)
    broad = np.maximum(0, nd.gaussian_filter(h, 49) - h)
    return sky * (1 - north * (.22 * ramp(.12, 1.94, shade) + .14 * ramp(.8, 5, broad)))


def drainage(h, signal, step):
    # Short line integral along a smoothed fall line, in survey metres.
    # Keep measured streaks that continue downhill, suppress isolated glints.
    z, x = np.ogrid[:len(h), :len(h)]
    dz, dx = np.gradient(nd.gaussian_filter(h, 6 / step))
    scale = 3 / step / np.maximum(.15, np.hypot(dx, dz))
    a, b = dz * scale, dx * scale
    out = signal * .36
    for t, w in ((1, .22), (-1, .22), (2, .10), (-2, .10)):
        out += nd.map_coordinates(signal, (z + t * a, x + t * b), order=1, mode='nearest') * w
    return out


def north_strip(x, z):
    # The overlapping northern flight strip is noticeably greener.
    # Neutralising the cast globally would turn fields into limestone.
    return ramp(-1380, -1840, z) * ramp(-770, -525, x) * ramp(-80, -310, x)


def ridge(rgb, h, slope, lean, rib, key, x, z):
    r, g, b = rgb
    # In the western shadows neutral limestone is dimmer than yellow
    # grass. The blue floor and excess red separate it from dry fields.
    offset = 11 if key == 'yuraktau' else 0
    chalk = ramp(54 + offset, 86 + offset, b) * ramp(-6, 5, r - g)
    if key == 'kushtau':
        bright = ramp(87, 124, r) * ramp(73, 105, b) * ramp(52, 20, g - r)
        chalk = np.maximum(chalk, north_strip(x, z) * bright)
    line = drainage(h, b - nd.gaussian_filter(b, 6), 2)
    exposure = ramp(.14, .34, lean) * ramp(.15, .36, slope + .11 * rib)
    bare = exposure * chalk * (.48 + .52 * ramp(-9, 4, line + 7 * rib))
    hard = ramp(.39, .88, slope + .28 * rib)
    rock = bare * (.21 + .79 * hard)
    loose = bare * (1 - hard * .74) * ramp(-.88, -.09, rib)
    return rock, np.maximum(loose, nd.gaussian_filter(rock, 2) * (1 - rock))


def sandbars(rgb, x, z, h, slope):
    # The pale deposits inside the Belaya bend are lime sand, carried by
    # the loose fraction. Restrict them to the low, level floodplain.
    r, g, b = rgb
    bend = ramp(-460, -690, x) * ramp(-1490, -1270, x) * ramp(50, 310, z) * ramp(1100, 815, z)
    pale = ramp(98, 150, r) * ramp(-7, 6, r - g) * ramp(67, 107, b)
    return bend * pale * ramp(20, 8, h) * ramp(.38, .17, slope)


def woodland(path, h, lean, rgb, rock, scree):
    # Canopy is sampled every 10 m. Leave uncertain stand edges, water,
    # fields and both auxiliary channels intact. Changes are idempotent.
    file = path / 'cover.bin'
    cover = read(file, 'u1').reshape(1281, 1281, 4).copy()
    n = (len(h) - 1) // 10
    patch = cover[640-n:641+n, 640-n:641+n]

    def sample(q):
        return nd.gaussian_filter(q, 1.2)[::5, ::5]

    r, g, b = map(sample, rgb)
    height, kind = patch[..., 0], patch[..., 1]
    hill = (h[::5, ::5] > 26) & (lean[::5, ::5] > .11) & (kind != 4) & (patch[..., 3] == 0)
    trees = hill & (r < 59) & (g - r > 5) & (g < 83) & (b < 44) & (height < 3)
    z, x = np.ogrid[-n*10:n*10+1:10, -n*10:n*10+1:10]
    pale = (r > 88) & (r - g > 2) & (b > 58)
    green_cast = (north_strip(x, z) > .25) & (r > 99) & (g - r < 34) & (b > 85)
    bare = hill & (pale | green_cast) & (height >= 3)
    print('Kushtau canopy cells restored / cleared', trees.sum(), bare.sum())
    height[trees] = np.clip(np.rint(16 - r[trees] * .13), 6, 14)
    kind[trees] = 3
    height[bare] = 0
    kind[bare] = np.where(sample(rock)[bare] > .4, 2, (sample(scree)[bare] > .31).astype('u1'))
    file.write_bytes(gzip.compress(cover.tobytes(), 9, mtime=0))


def south_shoulder(path, out, h, slope, rib, x, z):
    """Kushtau's short turf covers even pale ribs except at convex breaks."""
    # The east face continues behind the summit survey origin.
    east = ramp(-180, 40, x)
    south = ramp(-40 - 300*east, 15 - 210*east, z) * ramp(25, 45, h)
    rock = np.zeros_like(h)
    # Survey metres along the convex lip, then splays down its flanks.
    # Work locally so the fine fracture noise never tiles across the hill.
    box = np.s_[slice(*z[:, 0].searchsorted([560, 940])), slice(*x[0].searchsorted([-350, -80]))]
    u, v = np.broadcast_arrays(x, z)
    u, v = u[box], v[box]
    rng = np.random.default_rng(672)

    def noise(radius):
        field = nd.gaussian_filter(rng.standard_normal(u.shape), radius)
        return field / field.std()

    edge = noise(.55)
    a = u + 1.8*noise(3) + .55*edge
    b = v + 1.6*noise(4) + .6*noise(.6)
    width = .45*noise(2) + .32*edge
    breaks = noise(3) + .52*noise(.7)
    # A broken mass at the bend, tapering into isolated downslope seams.
    lip = ramp(92, 24, np.hypot(a + 207, (b - 710)*1.65))
    for x0, z0, x1, z1, radius in [
        (-267, 592, -252, 680, 1.7), (-252, 680, -216, 708, 2),
        (-216, 708, -156, 724, 1.5), (-156, 724, -119, 750, .85),
        (-274, 622, -264, 677, .9), (-266, 688, -235, 713, 1.3),
        (-242, 676, -201, 705, .95), (-208, 718, -163, 731, 1.1),
        (-200, 706, -174, 711, .7), (-174, 717, -133, 733, .75),
        (-254, 668, -307, 733, .8), (-250, 691, -275, 797, 1.1),
        (-239, 698, -246, 758, .6), (-224, 704, -211, 850, 1),
        (-213, 715, -198, 777, .65), (-191, 722, -152, 828, .85),
        (-175, 731, -158, 764, .55), (-144, 743, -97, 804, .65),
        (-236, 689, -214, 701, 2.3), (-223, 697, -202, 711, 3),
        (-213, 702, -184, 712, 1.6), (-198, 718, -181, 721, 2.2),
        (-244, 692, -265, 748, .85), (-232, 696, -234, 770, .7),
        (-219, 706, -207, 749, .65), (-204, 715, -176, 796, .8),
        (-181, 723, -143, 789, .65), (-163, 729, -131, 775, .85),
        (-236, 679, -194, 699, 1.35), (-191, 704, -152, 717, 1.4),
    ]:
        dx, dz = x1 - x0, z1 - z0
        t = np.clip(((a-x0)*dx + (b-z0)*dz) / (dx*dx + dz*dz), 0, 1)
        distance = np.hypot(a-x0-t*dx, b-z0-t*dz)
        band = ramp(-.85, .65, radius * (1 + 1.5*lip) + width - distance)
        rock[box] = np.maximum(rock[box], band * ramp(-radius, .2, breaks + .65*lip))
    rock[box] *= 1 - lip * (.18 + .82*ramp(1, 1.7, edge))
    rock *= ramp(-.65, .05, rib) * ramp(.13, .35, slope)
    chips = .26 * nd.maximum_filter(rock, 3) * (1 - rock)
    for channel, share in enumerate((rock, chips)):
        out[..., channel] += south * (share - out[..., channel])

    # Crags and planting read the 10 m survey. Keep its classes in
    # register with the fine material and bridge short gaps in wooded cuts.
    file = path / 'cover.bin'
    cover = read(file, 'u1').reshape(1281, 1281, 4).copy()
    patch = cover[420:861, 420:861]
    height, kind = patch[..., 0], patch[..., 1]
    land = (south[::5, ::5] > .5) & (kind != 4) & (patch[..., 3] == 0)
    woods = height >= 5
    gap = nd.binary_closing(woods, iterations=2) & (rib[::5, ::5] < -.22)
    height[land & (z[::5] > 50) & gap & ~woods] = 7
    # A narrow seam crossing a cell does not support a 10 m cluster.
    hard, loose = nd.uniform_filter(out[..., :2], (5, 5, 1))[::5, ::5].transpose(2, 0, 1)
    material = np.where(height >= 3, 3, np.where(hard > .75, 2, loose > .32))
    kind[land] = material[land]
    file.write_bytes(gzip.compress(cover.tobytes(), 9, mtime=0))


def build(key):
    name, half, step = HILLS[key]
    path = ROOT / 'public' / 'valley'
    if key != 'toratau':
        path /= key
    h, slope, lean, rib, sky = survey(path, half, step)
    z, x = np.ogrid[-half:half+1:step, -half:half+1:step]
    if name:
        with Image.open(ROOT / 'photos' / f'photo_{name}.webp') as im:
            if im.width != im.height:
                raise ValueError(f'Expected square mosaic for {key}')
            image = im.convert('RGB').resize(h.shape, Image.Resampling.BOX)
            rgb = np.asarray(image, dtype='f').transpose(2, 0, 1)
    if key == 'toratau':
        rock, scree = toratau(rgb, h, slope, lean, rib, x, z)
        sky = northern_hollows(h, sky, x, z)
    elif key == 'shakhtau':
        # Bare faces of cut benches and the rubble below them.
        cut = ramp(.13, .37, lean) * ramp(.13, .36, slope)
        rock = cut * ramp(.24, .61, slope + .15 * rib)
        scree = cut * (1 - rock)
    else:
        rock, scree = ridge(rgb, h, slope, lean, rib, key, x, z)
        if key == 'kushtau':
            woodland(path, h, lean, rgb, rock, scree)
            scree = np.maximum(scree, sandbars(rgb, x, z, h, slope))
    # A little soil between the chips, including under minification.
    out = np.stack([nd.gaussian_filter(q, 1.45 / step) for q in (rock, scree)] + [sky], axis=2)
    if key == 'kushtau':
        south_shoulder(path, out, h, slope, rib, x, z)
        rock, scree = out[..., 0], out[..., 1]
    Image.fromarray(np.rint(out.clip(0, 1) * 255).astype('uint8')).save(path / 'kind.jpg', quality=93, subsampling=0)
    print(key, h.shape, 'rock and scree m²', *(int((q > .5).sum() * step**2) for q in (rock, scree)))


if __name__ == '__main__':
    for hill in sys.argv[1:] or HILLS:
        build(hill)


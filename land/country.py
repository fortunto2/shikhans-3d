"""Rebuild the outer valley from the supplied Copernicus GLO-30 and Sentinel data.
Run from the engine root. Coordinates are always relative to Toratau.
"""
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from PIL import Image
from strip import read, save, root


def woodland(r, g, b, limit):
    return (r < limit) & (g-r >= 10) & (b < 45)


def calibrate(rgb, dem):
    # Exclude the duplicate rows beyond survey.ts NORTH and SOUTH.
    z, x = np.mgrid[-23380:3261:20, -6400:6401:20]
    rows = slice(191, 1524)
    strip = read(root, 'strip.bin', '<u2').reshape(1681, 641)[rows]/64
    canopy = read(root, 'surface.bin', 'u1').reshape(1681, 641, 7)[rows,:,0]/10
    colors = rgb[((z+40000)*.0256).astype(int), ((x+40000)*.0256).astype(int)]
    forest = canopy >= 6
    def score(t):
        m = woodland(*colors.transpose(2,0,1), t)
        hits = (m & forest).sum()
        return 2*hits/(m.sum()+forest.sum()), (m == forest).mean(), hits/m.sum(), hits/forest.sum()
    limit = max(range(34, 55, 2), key=score)
    edge = (abs(x) >= 5900) | (z < -22900) | (z > 2760)
    offset = nd.map_coordinates(dem, [(z+40000)/30, (x+40000)/30], order=1)-strip
    zero = np.median(offset[edge & (canopy < 1)])
    crown = np.median(canopy[forest])
    print('threshold F1 agreement precision recall', limit, *score(limit), 'datum', zero, 'crown', crown)
    return limit, zero, crown


def waterways(dem, rgb):
    # GLO-30 flattens large water bodies to half-metre stages. Recover the
    # contiguous level beds even where the summer mosaic shows a green bank.
    flat = (dem*2 == np.rint(dem*2)) & (dem < 180)
    flat &= dem <= nd.minimum_filter(dem, 5)+.55
    labels, n = nd.label(flat, np.ones((3,3)))
    areas = np.bincount(labels.ravel())
    z,x = np.mgrid[:2667,:2667]
    r,g,b = rgb[(z*30*.0256).astype(int),(x*30*.0256).astype(int)].transpose(2,0,1)
    dark = (g < 55) & (g-r < 17)
    hits = np.bincount(labels[dark], minlength=n+1)
    keep = (areas > 15) & ((hits > areas*.15) | ((areas > 75)&(hits>4)))
    keep[0] = False
    bed = keep[labels]
    # The Belaya is the valley floor. The channel sometimes narrows below
    # one sample; follow its low thalweg across gaps in the level pixels.
    stage = nd.median_filter(dem.min(axis=1), 21)[:,None]
    low = (dem < stage + .78) | (dark & (dem < stage + 2.2))
    groups, _ = nd.label(low, np.ones((3,3)))
    bed |= low & (np.bincount(groups.ravel())[groups] >= 12)
    wet = nd.binary_closing(bed, np.ones((3,3))) | bed
    z,x = np.mgrid[:2048,:2048]
    return nd.map_coordinates(wet.astype('f'), [(a+.5)/(30*.0256) for a in (z,x)], order=1) > .32


def parcels(rgb, woods, water):
    # Field outlines and harvest state follow the picture. Quantise only the
    # pigment within each cover class. Alpha distinguishes soil, woods and water.
    r,g,b = rgb.transpose(2,0,1)
    palette = []
    def ramp(lo, hi, alpha=128):
        palette.extend([(*c,alpha) for c in np.rint(np.linspace(lo,hi,6))])
    ramp([71,91,47], [150,158,79])    # green
    ramp([103,104,57], [191,168,103]) # stubble
    ramp([81,59,43], [151,112,77])    # earth
    ramp([89,88,76], [149,146,130])   # settlements
    ramp([39,56,35], [84,99,48], 255)
    palette.append((43,65,57,0))
    tone = np.clip((g-49)//10,0,5)
    kind = np.select([(b>62)&(g-b<19), r>g+8, r>=g-6], [3,2,1], default=0)
    data = np.where(water,30,np.where(woods,24+np.clip((g-41)//5,0,5),6*kind+tone))
    # Feather in the offline bake, keeping a steep shoreline even where
    # the underlying picture has a staircase of whole 39 m pixels.
    coverage = nd.gaussian_filter(water.astype('f'), .78)
    coverage = np.maximum(coverage, .48*water)
    bank = np.rint(np.clip(coverage*1.16, 0, 1)*31).astype(int)
    data = np.where((bank > 2) & (bank < 31), 31+bank, data)
    for i in range(32):
        palette.append((73,85,48, round(128*(1-i/31))))
    table = np.zeros((256,4),'u1')
    table[:len(palette)] = palette
    save('countryCover.bin', table.tobytes()+data.astype('u1').tobytes())


def bake():
    rgb = np.asarray(Image.open(root/'farColour.jpg'), dtype=np.int16)
    dem = read(Path('land/in'), 'country_dem.bin', '<u2').reshape(2667,2667).astype('f')/16
    limit, zero, crown = calibrate(rgb, dem)
    r, g, b = rgb.transpose(2,0,1)
    woods = woodland(r, g, b, limit)
    water = waterways(dem, rgb)
    woods &= ~water
    parcels(rgb, woods, water)
    # Continue the level bed beneath the water's filtered edge. No DSM
    # tree subtraction there, even on a narrow channel between stands.
    distance, nearest = nd.distance_transform_edt(~water, return_indices=True)
    stage = nd.map_coordinates(dem, [(a+.5)/.768 for a in nearest], order=1, mode='nearest')
    stage = nd.minimum_filter(stage, 3)
    # Level isolated lakes independently. The Belaya must still fall
    # along its course, so never level a long connected reach.
    labels, _ = nd.label(water, np.ones((3,3)))
    for i, box in enumerate(nd.find_objects(labels), 1):
        if max(b.stop-b.start for b in box) > 75:
            continue
        mask = labels[box] == i
        stage[box][mask] = np.median(stage[box][mask])
    stage = stage[tuple(nearest)]
    shore = np.clip(2-distance, 0, 1).astype('f')
    canopy = nd.gaussian_filter(woods.astype('f'), .7) * crown
    def sample(step, west, north, east, south):
        z, x = np.mgrid[north:south+1:step, west:east+1:step]
        coords = [(a+40000)*.0256-.5 for a in (z,x)]
        h = nd.map_coordinates(dem, [(a+40000)/30 for a in (z,x)], order=1, mode='nearest')
        h -= zero + .6*nd.map_coordinates(canopy, coords, order=1, mode='nearest')
        wet = nd.map_coordinates(shore, coords, order=1, mode='nearest')
        pool = nd.map_coordinates(stage, coords, order=1, mode='nearest')-zero
        h += wet*(pool-h)
        print(step, h.min(), h.max())
        return (np.rint((h+20)*4).clip(0,4095)*16).astype('<u2').tobytes()
    save('far.bin', sample(100,-40000,-40000,40000,40000))
    save('country.bin', sample(40,-22400,-40000,22400,22400))


if __name__ == '__main__':
    bake()

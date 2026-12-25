"""No water on a slope: every wet cell of the four masks against the relief the page draws. From the engine's root:
    python land/check.py [folder of an older valley, to see it fail]"""
import gzip
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage as nd

root, bad = Path(sys.argv[1] if len(sys.argv) > 1 else 'public/valley'), 0
read = lambda f, t: np.frombuffer(gzip.decompress(f.read_bytes()), t)
for k, half in (('', 1200), ('shakhtau', 1600), ('kushtau', 2200), ('yuraktau', 1200)):
    h = read(root / k / 'hill.bin', '<u2') / 64
    h = h.reshape(int(len(h) ** 0.5), -1)
    step = 2 * half / (len(h) - 1)
    c = read(root / k / 'cover.bin', 'u1').reshape(1281, 1281, 4)[..., 3] / 255
    line = -half + 60 + 10.0 * np.arange((2 * half - 120) // 10 + 1)
    x, z = np.meshgrid(line, line)
    wet = c[np.rint(z / 10 + 640).astype(int), np.rint(x / 10 + 640).astype(int)] > 0.9
    y = nd.map_coordinates(h, [(z + half) / step, (x + half) / step], order=1)
    low = nd.minimum_filter(np.where(wet, y, 1e3), 5)
    high = wet & (y - low > 1)
    bad += int(high.sum())
    print(k or 'toratau', 'wet', int(wet.sum()), 'over 1 m above the water beside it:', int(high.sum()))
print('GOOD' if bad < 200 else 'BAD', bad)
sys.exit(bad >= 200)

"""Outlines of the lakes and old arms near the hills and the lines of the small rivers, from OpenStreetMap (ODbL), in Toratau's metres.

    python land/lakes.py <osm.json: Overpass elements with geometry>  ->  land/lakes.json
The aerial picture's mask misses water under trees and takes a cliff's shade for it; the map's outline decides.
The Belaya itself is not here: src/river/course.ts carves it.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

LAT, LON = 53.5548, 56.0987  # the origin; found by laying the map's water over the mask (best overlap, 5 m steps)
EAST, NORTH = math.cos(math.radians(LAT)) * 111320, 111270
SHIFT = [(-5000, 0), (-13000, 30), (-18000, -5), (-1e9, -15)]  # down to this z: metres to the east, picture against map
WIDTH = 24  # m: the Seleuk under the ridge behind Shakhtau, by the aerial picture

river = np.array(json.loads(Path('public/valley/course.json').read_text())['points'])
lakes, rivers = [], []
for e in json.loads(Path(sys.argv[1]).read_text())['elements']:
    tags, line = e.get('tags', {}), e.get('geometry')
    small = tags.get('waterway') == 'river'
    if not line or not small and (tags.get('natural') != 'water' or tags.get('water') in ('river', 'wastewater', 'basin')):
        continue
    p = np.array([((q['lon'] - LON) * EAST, -(q['lat'] - LAT) * NORTH) for q in line])
    p[:, 0] += next(d for z, d in SHIFT if p[:, 1].mean() > z)
    x, z = p.T
    # how much of its outline lies in the river's bed: the Belaya is drawn as polygons and a line too
    d = np.min(np.hypot(x[:, None] - river[:, 0], z[:, None] - river[:, 1]) - river[:, 2], axis=1)
    points = [[round(float(a), 1), round(float(b), 1)] for a, b in p]
    if small:
        if (d < 25).mean() < 0.2:
            rivers.append({'osm': e['id'], 'width': WIDTH, 'points': points})
        continue
    area = abs(np.dot(x, np.roll(z, 1)) - np.dot(z, np.roll(x, 1))) / 2
    if area < 1500 or abs(p[:, 0]).max() > 6300:
        continue
    if (d < 25).mean() > 0.3:
        continue
    lakes.append({'osm': e['id'], 'hectares': round(float(area) / 1e4, 1), 'points': points})
lakes.sort(key=lambda k: -k['hectares'])
Path('land/lakes.json').write_text('[\n' + ',\n'.join(json.dumps(k) for k in lakes + rivers) + '\n]\n')
print(len(rivers), 'small rivers,', len(lakes), 'lakes,', round(sum(k['hectares'] for k in lakes)), 'ha; the largest:', [(k['osm'], k['hectares'], *np.round(np.mean(k['points'], axis=0)).astype(int).tolist()) for k in lakes[:16]])

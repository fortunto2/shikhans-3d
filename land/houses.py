"""Pack the supplied OpenStreetMap extract (© OpenStreetMap contributors, ODbL).
Run python3 land/houses.py from the forest root. No network or GIS dependencies.
Coordinates are half metres about (0,-10400), building dimensions and heights dm.
"""
import json
import math
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
east = 111320 * math.cos(math.radians(53.5548))


def project(p):
    x = (p['lon'] - 56.0987) * east
    z = (53.5548 - p['lat']) * 111270
    # Fit street vertices against road.bin's distance minima. Interpolate so
    # adjoining ways and buildings share the same transform even at a seam.
    knots = [(-24000, 6, -18), (-15330, -28, -26), (-10587, -28, -26),
             (-4400, -6, -36), (-1200, -22, -40), (2900, -18, -44)]
    u, v = knots[0][1:]
    for (a, i, j), (b, k, l) in zip(knots, knots[1:]):
        t = max(0, min(1, (z - a) / (b - a)))
        u += (k - i) * t
        v += (l - j) * t
    return x + u, z + v


def coord(x, z):
    return round(2*x), round(2*(z+10400))


def box(points):
    # Longest wall gives a stable ridge even for a slightly skew survey.
    dx, dz = max(((x-u, z-v) for (x,z),(u,v) in zip(points, points[1:]+points[:1])),
                 key=lambda d: math.hypot(*d))
    angle = math.atan2(dz, dx)
    c, s = math.cos(angle), math.sin(angle)
    a, b = zip(*((x*c+z*s, z*c-x*s) for x,z in points))
    u, v = (max(a)+min(a))/2, (max(b)+min(b))/2
    w, d = max(a)-min(a), max(b)-min(b)
    if d > w:
        angle += math.pi/2
        w, d = d, w
    return (*coord(u*c-v*s, u*s+v*c), round(w*10), round(d*10), round((angle % math.pi)*10000))


def zones(elements):
    result = []
    for way in elements:
        zone = way['tags'].get('landuse')
        if zone not in ('industrial', 'garages', 'residential', 'allotments'):
            continue
        outline = [project(q) for q in way['geometry']]
        x, z = zip(*outline)
        result.append((zone, min(x), max(x), min(z), max(z), outline))
    return result


def inside(x, z, areas):
    # When a building has no use tag, let its parcel decide.
    for use, left, right, top, bottom, poly in areas:
        if left <= x <= right and top <= z <= bottom:
            crosses = sum((a > z) != (b > z) and x < u + (v-u)*(z-a)/(b-a)
                          for (u, a), (v, b) in zip(poly, poly[1:]))
            if crosses % 2:
                return use
    return None


def building(t, p, areas):
    if p[0] == p[-1]:
        p.pop()
    if len(p) < 3:
        return
    rect = box(p)
    name = t['building']
    kind = (2 if name == 'apartments' else 3 if name in ('industrial','warehouse') else
            4 if name in ('garage','ruins') else 5 if name in ('school','commercial','retail') else 1)
    if name == 'yes':
        use = inside(rect[0]/2, rect[1]/2-10400, areas)
        if use == 'industrial':
            kind = 3 if rect[2]*rect[3] > 13500 else 4
        elif use == 'garages' or (use == 'allotments' and rect[2]*rect[3] < 3000):
            kind = 4
        elif use == 'residential' and rect[2]*rect[3] > 53000:
            kind = 5
    levels = int(t.get('building:levels', 0))
    h = t.get('height','').rstrip(' m')
    height = round(float(h)*10) if h.replace('.', '', 1).isdigit() else levels*31
    # Keep the actual outline as well as its frame for non-rectangular roofs.
    outline = p if len(p) != 4 else []
    return [kind, len(outline), *rect, height, *(v for q in outline for v in coord(*q))]


def record(e, areas):
    t = e['tags']
    p = [project(q) for q in e.get('geometry', [e])]
    if 'building' in t:
        return building(t, p, areas)
    if t.get('highway') == 'residential':
        kind = 10 if t.get('surface') in ('asphalt','concrete','paved') else 11
    elif t.get('railway') == 'rail':
        kind = 13 if t.get('electrified','no') != 'no' else 12
    elif t.get('power') in ('tower','pole','line','minor_line'):
        kind = dict(tower=14, pole=15, line=16, minor_line=17)[t['power']]
    elif t.get('landuse') in ('allotments','garages','industrial','residential','cemetery'):
        kind = dict(allotments=18, garages=19, industrial=20, residential=21, cemetery=22)[t['landuse']]
    else:
        return
    return [kind, len(p), *(v for q in p for v in coord(*q))]


def main():
    data = bytearray(b'VIL1')
    elements = json.loads((ROOT/'osm.json').read_text())['elements']
    areas = zones(elements)
    for e in elements:
        r = record(e, areas)
        if r:
            data.extend(struct.pack(f'<{len(r)}h', *r))
    if len(data) >= 400000:
        raise ValueError('village budget exceeded')
    (ROOT/'src/village/houses.bin').write_bytes(data)
    print(len(data), 'bytes')


if __name__ == '__main__':
    main()


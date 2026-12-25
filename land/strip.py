"""Reproject the four surveys to Toratau metres. Run from the worktree root."""
import gzip
from pathlib import Path
import numpy as np
from PIL import Image

root = Path('public/valley')
surveys = [('', 0, 0), ('shakhtau', -1027.1, -10586.9),
           ('kushtau', -929.9, -15329.7), ('yuraktau', -120.3, -20819.3)]

def read(folder, name, dtype):
    return np.frombuffer(gzip.decompress((folder / name).read_bytes()), dtype)

def save(name, data):
    out = gzip.compress(data, 7, mtime=0)
    (root / name).write_bytes(out)
    print(name, len(out))

def strip():
    # Keep Toratau's original lattice. In overlaps favour the nearest survey
    # with a feathered margin so different sample phases cannot produce a step.
    x, z = np.meshgrid(np.arange(-6400, 6401, 20), np.arange(-27200, 6401, 20))
    total = np.zeros_like(x, float)
    grid = np.zeros((*x.shape, 8))
    for key, cx, cz in surveys:
        folder = root / key
        u, v = x-cx, z-cz
        w = np.clip((6400-np.maximum(abs(u), abs(v)))/500, 0, 1)
        w *= np.clip((6400-abs(v))/2400, 0, 1)**3
        w += 1e-7 / (1 + np.maximum(abs(u), abs(v)))
        total += w
        h = read(folder, 'wide.bin', '<u2').reshape(641, 641)
        c = read(folder, 'cover.bin', 'u1').reshape(1281, 1281, 4)
        rgb = np.asarray(Image.open(folder/'colour.jpg').resize((641,641), Image.Resampling.BOX))
        a, b = np.clip(u/20+320, 0, 639.99999), np.clip(v/20+320, 0, 639.99999)
        i, j = a.astype(int), b.astype(int)
        for di in range(2):
            for dj in range(2):
                f = w*(1-abs(a-i-di))*(1-abs(b-j-dj))
                grid[:,:,0] += f*h[j+dj,i+di]
                grid[:,:,5:] += f[:,:,None]*rgb[j+dj,i+di]
        cover = c[np.rint(b*2).astype(int), np.rint(a*2).astype(int)]
        for n, channel in enumerate([cover[:,:,0]*10., (cover[:,:,1]==2)*255, cover[:,:,3], (cover[:,:,1]==1)*255]):
            grid[:,:,n+1] += w*channel
    grid = np.rint(grid/total[:,:,None])
    save('strip.bin', grid[:,:,0].astype('<u2').tobytes())
    save('surface.bin', grid[:,:,1:].clip(0,255).astype('u1').tobytes())

if __name__ == '__main__':
    strip()

def river():
    import json
    course = []
    for key, x, z in surveys:
        part = np.array(json.loads((root/key/'river.json').read_text())['points']) + [x,z,0]
        if len(course):
            distances = np.linalg.norm(part[:,:2]-course[-1,:2], axis=1)
            assert distances.min() < 1
            course = np.vstack([course, part[distances.argmin()+1:]])
        else:
            course = part
    assert np.max(np.linalg.norm(np.diff(course[:,:2], axis=0),axis=1)) < 28
    (root/'course.json').write_text(json.dumps({'points':course.round(1).tolist()}, separators=(',',':')))

if __name__ == '__main__':
    river()

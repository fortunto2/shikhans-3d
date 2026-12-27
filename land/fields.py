"""From engine root: python3 land/fields.py. OSM (ODbL) and local Sentinel-2 mosaic.
Rows run along the longest straight parcel boundary. All coordinates are Toratau metres.

fields.bin is a gzip stream of three consecutive little-endian tables.
* 1024 x 1024 cells at 12.5 m from (-6400,-6400). Four bytes per cell:
  crop (0 wild, 1 wheat, 2 cut, 3 soil, 4 hay, 5 pasture, 129 partly cut),
  parcel id, row direction in pi/256, distance to edge in metres up to 50.
* 512 x 1792 bytes at 16 m from (-7680,-24000), inland shoal margin.
* 256 uint32 combine stations in metres + 10000, indexed by parcel id.
clear.bin stores runs of the planting exclusions in the first two grids.
"""
from pathlib import Path
import gzip
import json
import math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

root = Path('public/valley')
size = 1024
step = 12800 / size
z, x = (np.mgrid[:size, :size] + .5) * step - 6400
rgb = np.asarray(Image.open(root/'colour.jpg').resize((size, size), Image.Resampling.BOX), float)
far = np.asarray(Image.open(root/'farColour.jpg'), float)
wide = far[((z+40000)*.0256).astype(int), ((x+40000)*.0256).astype(int)]
cover = np.frombuffer(gzip.decompress((root/'cover.bin').read_bytes()), 'u1').reshape(1281,1281,4)
canopy, kind, _, wet = cover[np.rint((z+6400)/10).astype(int), np.rint((x+6400)/10).astype(int)].transpose(2,0,1)
east = math.cos(math.radians(53.5548))*111320


def pixel(a,b):
    return (a+6400)/step, (b+6400)/step


def polygons():
    mask = Image.new('I', (size,size))
    draw = ImageDraw.Draw(mask)
    excluded = Image.new('L',mask.size)
    exclusion = ImageDraw.Draw(excluded)
    for item in json.loads(Path('osm.json').read_text())['elements']:
        use = item.get('tags',{}).get('landuse')
        if item['type'] != 'way' or not use or 'geometry' not in item:
            continue
        ring = [pixel((p['lon']-56.0987)*east,(53.5548-p['lat'])*111270) for p in item['geometry']]
        if len(ring)<3:
            continue
        if use == 'farmland':
            draw.polygon(ring,item['id'])
        else:
            exclusion.polygon(ring,1)
    paths = Image.new('L',mask.size)
    pen = ImageDraw.Draw(paths)
    for line in json.loads(Path('land/roads.json').read_text()):
        if line['kind'] != 'footpath':
            pen.line([pixel(*p) for p in line['points']],1,width=2)
    return np.asarray(mask),np.asarray(excluded)>0,np.asarray(paths)>0


def parcels():
    osm,excluded,roads = polygons()
    # Long colour steps survive smoothing, tree-sized holes and plough lines don't.
    colour = nd.gaussian_filter(rgb,(1,1,0))*.8 + nd.gaussian_filter(wide,(1.4,1.4,0))*.2
    gradient = np.sqrt(sum((g*g).sum(axis=2) for g in np.gradient(colour,axis=(0,1))))
    shade = nd.gaussian_filter((canopy>5).astype(float),1)
    open_land = (shade<.23)&(z<3250)&(wet<80)&(~excluded)&(kind!=2)&(kind!=1)
    quiet = (gradient < 5.8)&open_land&(osm==0)&~roads
    # Keep only small gaps in a homogeneous interior. Separate it at tracks.
    inside = nd.binary_opening(quiet,iterations=3)
    labels,n = nd.label(inside)
    areas = np.bincount(labels.ravel())
    solid = (labels>0)&(areas[labels]>=530)
    dist,ij = nd.distance_transform_edt(~solid,return_indices=True)
    fill = (dist<3.4)&open_land&~roads&(osm==0)
    ids = np.where(fill,labels[tuple(ij)],osm)
    # Keep measured margins, rock, water and the grazed foot clear of crops.
    ids[~open_land|roads|(np.hypot(x,z)<550)] = 0
    return ids


def direction(mask):
    # A convex hull suppresses the one-pixel steps on a sloping edge.
    from scipy.spatial import ConvexHull
    points = np.argwhere(mask)[:,::-1]
    hull = points[ConvexHull(points).vertices]
    edges = np.roll(hull,1,axis=0)-hull
    dx,dz = edges[np.argmax((edges**2).sum(axis=1))]
    return int(round(math.atan2(dz,dx)*256/math.pi))%256


def shoals():
    # The Belaya crosses four image squares. Index only its narrow corridor.
    # A positive signed turn and positive cross product mean the inside bank.
    from scipy.spatial import cKDTree
    points = np.array(json.loads((root/'course.json').read_text())['points'])
    path = points[:,:2]
    tree = cKDTree(path)
    v,u = np.mgrid[:1792,:512]
    xy = np.stack((u*16-7680,v*16-24000),axis=-1)
    d,idx = tree.query(xy,distance_upper_bound=220)
    near = np.isfinite(d)
    i = idx[near]
    def shift(k):
        return path[np.clip(i+k,0,len(path)-1)]
    tangent = shift(2)-shift(-2)
    tangent /= np.maximum(1,np.linalg.norm(tangent,axis=1))[:,None]
    normal = np.stack((-tangent[:,1],tangent[:,0]),axis=1)
    side = ((xy[near]-path[i])*normal).sum(axis=1)
    turn = ((shift(6)+shift(-6)-2*path[i])*normal).sum(axis=1)
    inner = np.clip((np.sign(side)*turn-8)/49,0,1)
    bank = path[i]+(points[i,2]+18)[:,None]*np.sign(side[:,None])*normal
    brightness = np.zeros(len(bank))
    for name,cx,cz in [('',0,0),('shakhtau',-1027.1,-10586.9),
                       ('kushtau',-929.9,-15329.7),('yuraktau',-120.3,-20819.3)]:
        a,b = (bank-[cx,cz]).T
        ok = (abs(a)<6340)&(abs(b)<6340)
        image = np.asarray(Image.open(root/name/'colour.jpg').resize((1024,1024),Image.Resampling.BOX))
        colour = image[((b[ok]+6400)/12.5).astype(int),((a[ok]+6400)/12.5).astype(int)]
        brightness[ok] = colour[:,0]
    # Store remaining sand towards the dry edge plus a transition band.
    # Distance to the bank atlas saturates at 31 m, short of a whole bar.
    hint = np.clip((brightness-56)/72,0,1)
    width = np.clip(inner*3,0,1)*(21+23*inner+16*hint)
    raster = np.zeros(d.shape)
    margin = width-np.maximum(0,np.abs(side)-points[i,2])
    raster[near] = np.maximum(0,margin+12)*np.clip(width/18,0,1)
    return np.rint(nd.gaussian_filter(raster,1.25)).astype('u1')


def cutting(out):
    # Several large tracts and the fields on the floodplain are mid-cut.
    # Mark the last full swath in metres across the rows. Keeping the
    # station separate makes the cut much finer than a survey texel.
    stations = np.zeros(256,'<u4')
    cut = 0
    for parcel in np.unique(out[:,:,1][out[:,:,0]==1]):
        m = out[:,:,1]==parcel
        if m.sum()<=9000 and x[m].mean()>=-2000:
            continue
        theta = out[m,2][0]*math.pi/256
        cross = z[m]*math.cos(theta)-x[m]*math.sin(theta)
        station = round(np.quantile(cross,.56)/8)*8
        stations[parcel] = 10000+station
        cut += int(np.count_nonzero(cross>station))
        out[m,0] |= 128
    print('additional cut area', round(cut*step**2/1e6,2),'km² before headlands')
    return stations


def bake():
    ids = parcels()
    out = np.zeros((size,size,4),'u1')
    n = 0
    for key,area in zip(*np.unique(ids,return_counts=True)):
        if not key or area < 300:
            continue
        m = ids==key
        red,green,blue = np.median(rgb[m],axis=0)
        rng = np.random.default_rng(key)
        crop = 4 if green-red>13 else 3 if red<65 and red>green else 1+int(rng.random()<.53)
        if key in (530320942,530320943):
            # July summit photographs resolve these west and south parcels.
            crop = 1 if key == 530320942 else 2
        n += 1
        out[m,:3] = crop,n%255+1,direction(m)
    # 5 grazed ground. Reserve a ring around the rock, plus all wooded hollows.
    radius = np.hypot(x,z)
    # Stay off the rock and its 300 m apron. Grazing is confined to the open
    # foot between the surrounding woods and roads, following the survey.
    apron = nd.distance_transform_edt(~((kind==2)&(radius<900))) * step
    out[apron<300] = 0
    grazing = np.hypot((x+390)/1460,(z+86)/1280)
    forage = np.clip((nd.gaussian_filter(rgb[:,:,1],6)-84)*.005,-.12,.12)
    pasture = ((apron>=300)&(grazing<1+forage)&
               (canopy<4)&(kind==0)&(wet<20)&(out[:,:,0]==0)&~nd.binary_dilation(canopy>5,iterations=2))
    out[pasture,:3] = 5,1,0
    # Keep track cuts inside the crop fringe rather than double-wide
    # gaps from both road rasterisation and the margin below.
    distance, ij = nd.distance_transform_edt(out[:,:,0]==0,return_indices=True)
    fill = (distance<2.1)&(distance>0)&(apron>=300)&(wet<10)&(canopy<4)&(kind==0)
    out[fill] = out[tuple(ij[:,fill])]
    # Uncut strip outside each patch of crowns, including the ragged
    # half-density fringe added by the planting pass.
    for cx,cz,w,h in json.loads(Path('src/fields/copses.json').read_text()):
        out[((x-cx)/(w+4))**2+((z-cz)/(h+4))**2<1] = 0
    # A half-texel correction and low pass remove stairsteps from
    # headlands. Store metres up to 50, after which all passes are straight.
    for key,box in enumerate(nd.find_objects(out[:,:,1]),1):
        if not box:
            continue
        m = np.pad(out[box][:,:,1]==key,4)
        signed = nd.distance_transform_edt(m)-nd.distance_transform_edt(~m)
        smooth = nd.gaussian_filter(signed-.5*np.sign(signed),1.22)*step
        inner = m[4:-4,4:-4]
        out[box][:,:,3][inner] = np.rint(np.clip(smooth[4:-4,4:-4][inner],0,50))
    bare = (out[:,:,0]>0)&(out[:,:,0]<5)&(out[:,:,3]>=12)
    bars = shoals()
    bare = np.r_[bare.ravel(),(bars>=13).ravel()]
    # Run starts fit in 22 bits. A run may cross a raster row.
    bounds = np.flatnonzero(np.diff(np.r_[False,bare.ravel(),False]))
    starts, lengths = bounds[::2], bounds[1::2]-bounds[::2]
    assert lengths.max()<1024
    ((starts<<10)|lengths).astype('<u4').tofile('src/fields/clear.bin')
    stations = cutting(out)
    blob = gzip.compress(out.tobytes()+bars.tobytes()+stations.tobytes(),compresslevel=9,mtime=0)
    print(n,'parcels',np.unique(out[:,:,0],return_counts=True),len(blob),'bytes')
    if len(blob)+Path('src/fields/clear.bin').stat().st_size>250000:
        raise ValueError('Field atlas too large')
    (root/'fields.bin').write_bytes(blob)


if __name__ == '__main__':
    bake()


// Coordinates in whole tiles. Integer frequencies keep the warped grids periodic too.
fn field(p: vec2f, n: vec2i, salt: u32) -> f32 {
  let q = p * vec2f(n); let i = vec2i(floor(q)); let f = fract(q);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(rnd(i, n, salt).x, rnd(i + vec2i(1, 0), n, salt).x, u.x);
  let b = mix(rnd(i + vec2i(0, 1), n, salt).x, rnd(i + vec2i(1), n, salt).x, u.x);
  return (mix(a, b, u.y) - 0.5) * 4.6;
}

// The shear advances by exactly one bed across the tile. Interpolate the
// offsets to the next bed so even beds of different thickness meet at x=0.
fn wall(p: vec2f, a: f32, b: f32, c: f32, d: f32, e: f32, f: f32, g: f32, h: f32) -> vec4f {
  let v = p.y*8.0-p.x + 0.064*a + 0.034*c + 0.016*d + 0.012*e + 0.005*f + 0.002*g + 0.001*h;
  var above = 3.0; var below = 3.0;
  for (var j = -1; j <= 1; j++) {
    let row = i32(floor(v)) + j;
    let start = rnd(vec2i(0,row), vec2i(1,8), 43u).x;
    let end = rnd(vec2i(0,row+1), vec2i(1,8), 43u).x;
    let delta = v - f32(row) - 0.78*mix(start,end,p.x);
    if (delta >= 0.0) { above = min(above,delta); }
    else { below = min(below,-delta); }
  }
  let u = p.x + 0.003*d + 0.001*f + 0.0006*h;
  let joint = sat(1.0-abs(field(vec2f(u,p.y),vec2i(9,4),46u)+0.04*g)*4.0)*sat(0.7+c);
  var facet = 0.0;
  for (var n = 4; n <= 10; n += 6) {
    let i = floor(u*5.0*f32(n)+0.4*e+0.17*h);
    let q = v*f32(n)+0.096*f+0.035*h;
    let j = floor(q) + floor(i/5.0);
    facet -= 0.82*sat(1.0-abs(fract(q+0.5)-0.5)*5.0)*sat(0.6-d);
    facet += rnd(vec2i(vec2f(i,j)), vec2i(5*n,8*n), u32(n)+90u).x - 0.5;
  }
  let film = field(p,vec2i(45,8),47u);
  let pore = sat((h+0.45*g-0.85)*2.0)*sat(f+0.66);
  let lip = sat(1.0-below*18.0);
  let fall = sat(1.0-above*3.8);
  let shade = fall*fall*sat(0.72+0.36*b);
  let t = field(p,vec2i(10,18),44u);
  let z = 0.326 + 0.024*t + 0.125*facet + 0.027*d + 0.022*e + 0.014*(f+g+h)
          - 0.165*shade + 0.085*lip - 0.12*joint - 0.104*pore - 0.017*film;
  return vec4f(vec3f(z)+sat(film+b-1.0)*vec3f(0.057,0.006,-0.048), z*0.55);
}

// Keep the direction and tint constant along each strand. Adjacent roots
// sample the same windrow, with just enough scatter to cross one another.
fn strands(p: vec2f, base: vec4f, tuft: f32) -> vec4f {
  var result = base;
  let grids = array<i32,3>(84,96,112);
  let grass = job.kind == 3u;
  var cover = 0.0;
  for (var l = 0u; l < select(1u,3u,grass); l++) {
    let n = grids[l]; let q = p*f32(n);
    for (var y = -2; y <= 2; y++) {
      for (var x = -2; x <= 2; x++) {
        let i = vec2i(floor(q)) + vec2i(x,y);
        let r = rnd(i,vec2i(n),70u+l);
        let delta = q - vec2f(i) - r.xy;
        if (dot(delta,delta) >= 3.0) { continue; }
        let clump = field((vec2f(i)+0.5)/f32(n),vec2i(20),33u);
        if (r.z >= 0.67+0.26*clump) { continue; }
        let s = rnd(i,vec2i(n),80u+l);
        let v = turned(delta,1.5*clump+1.6*(s.x-0.5))*(1024.0/f32(n));
        let reach = 6.0+(14.0-4.0*f32(l))*s.y*s.y;
        let mask = sat((0.97+0.24*v.x/reach-max(abs(v.y),abs(v.x)-reach))*1.34);
        let green = vec3f(0.05,0.06,0.018)+s.z*vec3f(0.12,0.09,0.025);
        let straw = vec3f(0.17,0.13,0.052)+s.z*vec3f(0.46,0.36,0.22);
        result = mix(result,vec4f(select(green,straw,l==2u),0.14+0.06*f32(l)),mask);
        cover = max(cover,mask);
      }
    }
  }
  if (!grass) { return mix(base,vec4f(0.10,0.12,0.05,base.w+0.08),cover*tuft); }
  return result;
}

// Six cuts in the plate's local plane. Test only plausible neighbours before
// spending six hashes on the corners. Distances stay in 1024-tile texels.
fn stones(p: vec2f, b: f32, c: f32, d: f32, e: f32, f: f32, g: f32, h: f32) -> vec4f {
  var z = clamp(0.073+0.014*c+0.013*e+0.019*f+0.022*g+0.026*h,0.046,0.18);
  var relief = z*0.65;
  var depth = 0.0; var shadow = 0.0;
  let blocks = array<i32,4>(94,42,18,8);
  let rubble = array<i32,4>(110,52,24,12);
  for (var l = 0u; l < 4u; l++) {
    let n = select(rubble[l],blocks[l],job.kind==1u);
    let scale = 1024.0/f32(n); let q = p*f32(n);
    let salt = job.kind*100u+10u*l;
    let span = select(1,2,l==3u);
    for (var y = -span; y <= span; y++) {
      let row = i32(floor(q.y))+y;
      let u = q.x-0.5*f32(row & 1);
      for (var x = -span; x <= span; x++) {
        let i = vec2i(i32(floor(u))+x,row);
        let r = rnd(i,vec2i(n),salt);
        let delta = vec2f(u,q.y)-vec2f(i)-r.xy;
        if (r.z <= 0.333 || dot(delta,delta) >= select(0.98,2.0,l==3u)) { continue; }
        let tone = rnd(i,vec2i(n),salt+2u);
        let high = f32(l)+1.0+tone.x;
        if (high <= depth) { continue; }
        let s = rnd(i,vec2i(n),salt+1u);
        let v = turned(delta,s.x*6.283)*vec2f(1.0,1.0+1.5*s.y);
        let radius = (0.187+0.38*s.z)*select(1.0,1.16,n==8);
        var edge = -3.0;
        for (var side = 0u; side < 6u; side++) {
          let cut = rnd(i,vec2i(n),salt+3u+side);
          let theta = f32(side)*1.0472+0.53*(cut.x-0.5);
          edge = max(edge,dot(v,vec2f(cos(theta),sin(theta)))-radius*(0.8+0.31*cut.y));
        }
        let px = -edge*scale+0.34*h+0.32*g;
        let sideLight = select(0.26, delta.x+delta.y, job.kind==1u);
        if (px <= 0.0) {
          shadow = max(shadow,sat(1.0+px/(1.5+115.0/f32(n)))*sat(0.5+sideLight));
          continue;
        }
        depth = high; shadow = 0.0;
        let split = abs((v.x+0.35*v.y+0.16-tone.z*0.32)*scale+0.28*g+0.13*h);
        let crack = sat(1.12-split)*sat((tone.z-0.69)*9.0)*sat(1.0+d);
        let bevel = sat(1.0-px/1.7);
        let face = 0.29+0.45*tone.y+0.055*b+0.05*e+0.03*(f+g+h)-0.19*sat(f+g-1.8)*sat(d+0.6);
        z = face*(1.0-0.8*crack)*(1.0-0.52*bevel*sat(0.6+sideLight));
        relief = 0.15+0.068*high+0.18*v.x-select(0.19,0.10,job.kind==1u)*bevel-0.08*crack;
      }
    }
  }
  z = max(0.045,z*(1.0-0.69*shadow)-select(0.017,0.038,job.kind==1u));
  let tile = vec4f(z*vec3f(1.09,1.0,0.87)+vec3f(0.023,0.0,-0.010)*sat(1.0-z*3.0),relief);
  if (job.kind == 2u && b+c > 2.35) { return strands(p,tile,sat(b+c-2.35)); }
  return tile;
}

fn surface(p: vec2f) -> vec4f {
  let s = job.kind * 10u;
  let a = field(p, vec2i(5), s+1u); let b = field(p, vec2i(10), s+2u);
  let c = field(p, vec2i(20), s+3u); let d = field(p, vec2i(40), s+4u);
  let e = field(p, vec2i(80), s+5u); let f = field(p, vec2i(160), s+6u);
  let g = field(p, vec2i(320), s+7u); let h = field(p, vec2i(640), s+8u);
  if (job.kind == 0u) { return wall(p,a,b,c,d,e,f,g,h); }
  if (job.kind < 3u) { return stones(p,b,c,d,e,f,g,h); }
  let soil = clamp(0.078+0.018*c+0.013*d+0.015*e+0.017*f+0.016*g+0.045*h+0.115*sat(g+h-2.6),0.018,0.2);
  return strands(p,vec4f(soil*vec3f(1.35,1.0,0.48),soil),0.0);
}

// Normalise only the light above the brown of the deepest contact shadow.
fn minimumColour() -> vec3f {
  return select(vec3f(0.0),vec3f(0.048,0.036,0.030),job.kind==1u || job.kind==2u);
}

@group(0) @binding(1) var raw: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<storage, read_write> sums: array<atomic<u32>, 3>;
var<workgroup> part: array<vec3f, 64>;

// One addition per group per channel. 12 fractional bits still fit a 1024 square in u32.
@compute @workgroup_size(8, 8) fn shape(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) i: u32) {
  let p = id.xy + vec2u(0u, job.row);
  let v = surface((vec2f(p) + 0.5) / f32(job.size));
  let light = max(clamp(v.rgb,vec3f(0.018),vec3f(0.79))-minimumColour(),vec3f(0.0));
  textureStore(raw, p, vec4f(light,v.w));
  part[i] = light;
  for (var stepSize = 32u; stepSize > 0u; stepSize /= 2u) {
    workgroupBarrier();
    if (i < stepSize) { part[i] += part[i + stepSize]; }
  }
  if (i == 0u) {
    let total = vec3u(round(part[0] * 4096.0));
    atomicAdd(&sums[0], total.x);
    atomicAdd(&sums[1], total.y);
    atomicAdd(&sums[2], total.z);
  }
}

@group(0) @binding(3) var shaped: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> totals: vec3u;
@group(0) @binding(5) var tiles: texture_storage_2d_array<rgba8unorm, write>;
fn height(p: vec2i) -> f32 {
  let n = i32(job.size);
  return textureLoad(shaped, (p + vec2i(n)) % vec2i(n), 0).a;
}
fn encode(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0/2.4)) - 0.055, c*12.92, c < vec3f(0.0031308));
}
@compute @workgroup_size(8, 8) fn finish(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let mean = vec3f(totals) / (4096.0 * f32(job.size * job.size));
  let colour = minimumColour() + textureLoad(shaped, p, 0).rgb * (job.k[0].rgb-minimumColour()) / mean;
  let x = vec2i(1, 0); let y = vec2i(0, 1);
  let slope = vec2f(height(p-x) - height(p+x), height(p+y) - height(p-y)) * job.k[0].w;
  let tilt = slope * inverseSqrt(1.0 + dot(slope, slope));
  textureStore(tiles, p, i32(job.kind), vec4f(encode(colour), 1.0));
  textureStore(tiles, p, i32(job.kind) + 4, vec4f(tilt*0.5 + 0.5, 1.0, 1.0));
}

// The page decodes sRGB itself. Filtering the bytes directly would darken the far hill.
@group(0) @binding(6) var finer: texture_2d_array<f32>;
fn sampleAt(p: vec2u, layer: u32) -> vec3f {
  let v = textureLoad(finer, p, layer, 0).rgb;
  if (layer >= 4u) { return v; }
  return select(pow((v + 0.055)/1.055, vec3f(2.4)), v/12.92, v < vec3f(0.04045));
}
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(tiles))) { return; }
  let p = id.xy * 2u; let z = id.z;
  var v = (sampleAt(p,z) + sampleAt(p+vec2u(1,0),z) + sampleAt(p+vec2u(0,1),z) + sampleAt(p+vec2u(1),z))*0.25;
  if (z < 4u) { v = encode(v); }
  textureStore(tiles, id.xy, z, vec4f(v, 1.0));
}

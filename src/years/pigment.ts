// Reuse the alpha channel of the RGB strip photograph. Only the RGB channels
// of this region are read by pictureNode. The other half of the atlas still
// belongs to the ground and the 800 m streaming bands.
import { atan, Fn, If, float, mix, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import type { Texture } from 'three/webgpu';
import type { Float, Vec2, Vec3, Vec4 } from '../types.ts';
import { centre, replanted } from '../survey.ts';
import { hill } from '../hill.ts';
import { noiseAt } from '../noise-map.ts';
import { strength, waterShare } from './skin.ts';
import { touch } from '../crew.ts';
import { yearFrame, yearNow } from './index.ts';

export const historyWeight=uniform(0);
const pond=uniform(1);
const benches = !touch && new URLSearchParams(location.search).get('scree') !== '0';
const excavated = uniform(1);
yearFrame.add(() => { excavated.value = yearNow >= 1975 ? 1 : 0; });
const strip=replanted();
yearFrame.add(()=>{historyWeight.value=strength;pond.value=waterShare;});
const tora=centre('toratau');
const pit=centre('shakhtau');
const relative=(p:Vec2)=>p.sub(vec2(pit.x,pit.z));
const read=(map:Texture,q:Vec2)=>texture(map,q.add(vec2(641.5,1281.5)).div(vec2(1282,2962))).level(float(0)).a;
const masks=(q:Vec2)=>q.add(1120).div(8).clamp(vec2(0),vec2(319,255)).add(vec2(320,0));
const edge=(q:Vec2)=>q.div(vec2(1040,880)).abs();
const border=(p:Vec2)=>smoothstep(.96,1.1,p.x.max(p.y)).oneMinus();

export function datedGround(map:Texture,p:Vec2,base:Vec4):Vec4 {
  return Fn(()=>{
    const g=base.toVar();
    If(historyWeight.greaterThan(0),()=>{
      const q=relative(p).toVar(), amount=border(edge(q)).mul(historyWeight).toVar();
      If(amount.greaterThan(0),()=>{
        const uv=masks(q).toVar(),dig=read(map,uv).toVar();
        const lake=read(map,uv.add(vec2(0,256)));
        const face=read(map,uv.add(vec2(0,512)));
        const shade=read(map,uv.add(vec2(-320,1360)));
        const old=read(map,uv.add(vec2(0,1360)));
        g.x.assign(mix(g.x,shade.mul(.58),amount.mul(old.max(dig))));
        g.y.assign(mix(g.y,dig.max(face),amount));
        // A narrow alluvial apron below the western limestone faces.
        const fan=q.add(vec2(1120,556)).div(vec2(4,12)).clamp(vec2(0),vec2(319,75));
        const dust=read(map,fan.add(vec2(320,768)));
        g.w.assign(mix(g.w,dig.mul(.26).max(face.mul(.47)).max(dust),amount));
        // Today's water gives way only where the old ground stood above it
        // (the pit lake): the Seleuk past the foot keeps its own.
        g.z.assign(mix(g.z,lake.mul(pond),smoothstep(0,.1,old).mul(amount)));
      });
    });
    return g;
  })() as unknown as Vec4;
}

export function moreWood(map:Texture,p:Vec2,cover:Vec4):Vec4 {
  return Fn(()=>{
    const c=cover.toVar();
    If(historyWeight.greaterThan(0),()=>{
      const at=p.add(vec2(hill.at[0]+6400,hill.at[1]+27200)).div(40).clamp(vec2(0),vec2(319,839));
      const z=p.y.add(hill.at[1]);
      const planted=z.sub(strip.north).min(float(strip.south).sub(z)).div(strip.fade).clamp(0,1);
      const extra=read(map,at).mul(historyWeight).mul(planted).toVar();
      c.x.assign(c.x.max(extra));
      const q=relative(p).toVar();
      If(border(edge(q)).greaterThan(0),()=>{
        const uv=masks(q);
        const shade=read(map,uv.add(vec2(-320,1360)));
        const replace=read(map,uv.add(vec2(0,1360))).max(read(map,uv));
        c.x.assign(mix(c.x,shade,replace.mul(historyWeight)));
      });
    });
    return c;
  })() as unknown as Vec4;
}

// The 128 by 320 road mask is folded into the last 64 rows of the atlas.
function corridor(map:Texture,p:Vec2){
  const cell=p.add(vec2(hill.at[0]+6400,hill.at[1]+25600)).div(100).floor().clamp(vec2(0),vec2(127,319));
  const row=cell.y.div(5).floor();
  return read(map,vec2(cell.x.add(cell.y.sub(row.mul(5)).mul(128)),row.add(1616)));
}
export function pastRoad(map:Texture,p:Vec2,d:Float):Float {
  return Fn(()=>{
    const gap=d.toVar();
    If(historyWeight.greaterThan(0).and(gap.lessThan(2)),()=>{
      const q=relative(p),uv=masks(q);
      const lost=read(map,uv).max(read(map,uv.add(vec2(0,1360)))).mul(border(edge(q)));
      const keep=corridor(map,p).mul(lost.oneMinus());
      gap.assign(mix(gap,float(2),keep.oneMinus().mul(historyWeight)));
    });
    return gap;
  })() as unknown as Float;
}

// Stains over tens of metres, with narrow, paired wheel marks only on the
// ramp and the level floor. Explicit LOD in the branch, no derivative reads.
export function quarryColour(map:Texture,p:Vec2,slope:Float,dist:Float,colour:Vec3,paved:Float,
    g:Vec4,lean:Vec3,tone:Vec3) {
  // Today's survey runs without years.bin. Use its ground and road
  // masks directly, blending in the dated cut and haul route during travel.
  const dated = float(0).toVar(), haul = float(0).toVar();
  If(historyWeight.greaterThan(0),()=>{
    const q=relative(p).toVar(), amount=border(edge(q)).mul(historyWeight).toVar();
    If(amount.greaterThan(0),()=>{
      const uv=masks(q).toVar(),cut=read(map,uv).mul(amount).toVar();
      const low=noiseAt(q.mul(.009),0).toVar(), mid=noiseAt(q.mul(.032),0).toVar();
      const grit=noiseAt(q.mul(.32),0).toVar();
      const bare=smoothstep(.27,.7,slope).toVar();
      const old=read(map,uv.add(vec2(0,1360))).mul(amount);
      const wood=read(map,uv.add(vec2(-320,1360)));
      const steppe=mix(vec3(.165,.172,.055),vec3(.038,.069,.021),wood);
      colour.assign(mix(colour,steppe.mul(low.mul(.39).add(grit.mul(.29)).add(1)),
        old.mul(bare.oneMinus()).mul(.57)));
      const wall=mix(colour,vec3(.49,.438,.34),.38);
      const marl=mix(vec3(.35,.289,.212),vec3(.24,.085,.043),smoothstep(.15,.64,low.add(mid.mul(.52))));
      const floor=mix(marl,vec3(.52,.462,.37),smoothstep(-.45,.5,mid.sub(low.mul(.5))).mul(.66)).toVar();
      if (benches) dated.assign(cut);
      If(cut.greaterThan(.02).and(dist.lessThan(benches ? 2600 : 940)),()=>{
        const r=q.add(vec2(1120,768)).div(3).clamp(vec2(0),vec2(639,511));
        const d=read(map,r.add(vec2(0,844))).oneMinus().mul(16).toVar();
        if (benches) haul.assign(smoothstep(2,8,d).oneMinus().mul(smoothstep(2000,2600,dist).oneMinus()));
        const track=d.sub(1.75).abs().add(grit.mul(.13));
        const dust=smoothstep(7,2,d).mul(.13);
        const tyre=smoothstep(.82,.22,track).mul(smoothstep(500,60,dist));
        const marks = dust.add(1).sub(tyre.mul(.4));
        floor.mulAssign(benches ? mix(marks,float(1),smoothstep(720,940,dist)) : marks);
      });
      const stone=mix(floor,wall,bare).mul(low.mul(.22).add(mid.mul(.17)).add(grit.mul(.09)).add(1));
      colour.assign(mix(colour,stone,cut.mul(.88)));
      paved.mulAssign(float(1).sub(old.max(cut)));
    });
    If(paved.greaterThan(0),()=>{
      paved.mulAssign(mix(float(1),corridor(map,p),historyWeight));
    });
    // About 45 former walking paths. Only their number and the broad
    // north-east approach are documented, their traces are illustrative.
    const t=p.sub(vec2(tora.x,tora.z)).toVar(), r=t.length().toVar();
    If(r.lessThan(420).and(r.greaterThan(12)).and(dist.lessThan(530)),()=>{
      const angle=atan(t.y,t.x).add(.7854).toVar();
      const wander=noiseAt(t.mul(.022),0).mul(5).add(noiseAt(t.mul(.006),0).mul(13));
      const u=angle.mul(45/(2*Math.PI)).add(wander.div(r).mul(45/(2*Math.PI)));
      const gap=u.sub(u.round()).abs().mul(r).mul(2*Math.PI/45);
      const wide=smoothstep(.095,.02,angle.abs());
      const wear=smoothstep(1.05,.15,gap.div(wide.mul(2.2).add(1)))
        .mul(smoothstep(18,80,r)).mul(smoothstep(414,276,r)).mul(smoothstep(510,65,dist));
      colour.assign(mix(colour,vec3(.22,.153,.079),wear.mul(historyWeight).mul(.59)));
    });
  });
  if (!benches) return;
  const q = relative(p).toVar();
  const range = border(edge(q)).mul(excavated).mul(smoothstep(230,650,dist)).toVar();
  If(range.greaterThan(0), () => {
    const present = smoothstep(.14,.58,g.y.max(g.w)).mul(historyWeight.oneMinus());
    const bench = dated.add(present).clamp().mul(range).mul(smoothstep(.24,.72,slope).oneMinus()).toVar();
    // Preserve broad differences in dust cover. Kill the grass and
    // rock micro-normals as well as their colour on the level benches.
    const dust = noiseAt(q.mul(.008),0).mul(.13).add(noiseAt(q.mul(.031),0).mul(.11)).add(noiseAt(q.mul(.12),0).mul(.08)).add(1);
    const stone = vec3(.414,.394,.35).mul(dust);
    const road = vec3(.51,.473,.408);
    colour.assign(mix(colour,mix(stone,road,haul),bench));
    tone.assign(mix(tone,road,bench));
    lean.mulAssign(float(1).sub(bench.mul(.72)));
  });
}

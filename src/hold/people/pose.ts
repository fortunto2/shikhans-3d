import {capture} from './retarget.ts';
import { Euler, Matrix4, Quaternion as Q, Vector3 as V } from 'three/webgpu';
import { ease, Gait, type Ground } from '../../people/walk.ts';
const { sin, cos, min, max, sqrt, PI } = Math;
const rot = (x = 0, y = 0, z = 0) => new Q().setFromEuler(new Euler(x, y, z, 'YXZ'));
const down = new V(0, -1, 0);
export type Action =
  | 'stand'
  | 'sit'
  | 'lie'
  | 'kneel'
  | 'wave'
  | 'carry'
  | 'hands'
  | 'embrace'
  | 'mount'
  | 'ride'
  | 'dismount'
  | 'ready' | 'strike' | 'brace' | 'reel' | 'draw' | 'raise' | 'chop'
  | 'staff';
export const looks = ['woman', 'man', 'elder', 'widow', 'smith', 'boy', 'girl'] as const;
export type Look = typeof looks[number];
export const bonesPerPerson=23;
export class Person extends Gait {
  jaw=0;
  id: number;
  time = 0;
  action: Action = 'stand';
  partner?: Person;
  hidden = false;
  riderCut = false;
  private motion=new Float32Array(16);
  get swing(){
    return this.action==='strike'||this.action==='chop' ? ease((this.age-.14)/.21)*(1-ease((this.age-.38)/.34)) : 0;
  }
  place(x:number,z:number,yaw:number) {
    this.x=x;this.z=z;this.yaw=this.facing=yaw;
    this.speed=this.seat=this.mount=this.kneel=this.lean=0;
    this.goal=undefined;this.moving=false;
    this.feet=[this.foot(-1),this.foot(1)];
    this.act('stand');
  }
  age = 0;
  seat = 0;
  lean = 0;
  mount = 0;
  kneel = 0;
  gait = 0;
  width = 1;
  springs = Array.from({ length: 5 }, () => ({ x: 0, v: 0 }));
  matrices = Array.from({ length: bonesPerPerson }, () => new Matrix4());
  constructor(look: Look, x: number, z: number, yaw: number, h: Ground, scale = 1, width = 1) {
    const id = looks.indexOf(look);
    super(x, z, yaw, [1.64, 1.78, 1.69, 1.61, 1.84, 1.37, 1.14][id] / 1.76 * scale, h);
    this.id = id;
    this.width = width;
  }
  go(x: number, z: number, speed = 1.32) {
    this.act('stand');
    this.goal = { x, z, speed: max(.1, speed) };
  }
  act(action: Action, partner?: Person) {
    this.goal = undefined;
    this.action = action;
    this.age = 0;
    this.partner = partner;
  }
  turn(yaw: number) {
    this.facing = yaw;
  }
  update(dt: number) {
    if (
      !this.goal && !this.moving && this.yaw === this.facing && this.action === 'stand' && !this.seat && !this.kneel && !this.mount
    ) {
      this.time += dt;
      this.age += dt;
      dt = 0;
      for (let i = 0; i < 5; i++) this.springs[i].x = .054 * sin(2.4 * this.time + i - .34);
    }
    while (dt > 0) {
      const d = min(dt, 1 / 60);
      dt -= d;
      this.time += d;
      this.age += d;
      this.advance(d);
      const a = this.action;
      const slide = (x: number, target: boolean, rate: number) => max(0, min(1, x + d * rate * (target ? 1 : -1)));
      this.seat = slide(this.seat, a === 'sit' || a === 'lie', .95);
      this.lean = slide(this.lean, a === 'lie' && this.seat > .86, 1);
      this.kneel = slide(this.kneel, a === 'kneel', 1.3);
      this.mount = slide(this.mount, a === 'ride' || a === 'mount', .73);
      if (a === 'mount' && this.mount === 1) this.action = 'ride';
      if (a === 'dismount' && !this.mount) this.action = 'stand';
      this.springs.forEach((p, i) => {
        const target = .055 * sin(2.4 * this.time + i) + .14 * this.speed * sin(this.phase * PI * 2 - i);
        p.v += (75 * (target - p.x) - 10 * p.v) * d;
        p.x += p.v * d;
      });
    }
    this.pose();
  }
  put(b: number, bind: V, p: V, q: Q, stretch = 1) {
    // Fit the padded jacket and shoulder spacing independently from head, feet and hands.
    const jacket = this.riderCut && (b===0||b===1||b===6||b===7||b===11||b===12||b===17);
    const fit = jacket ? (this.id===0?.765:this.id===3?.816:.91) : 1;
    const scale = new V(this.k * this.width*fit, this.k * stretch, this.k*(jacket?.933:1));
    this.matrices[b].compose(p, q, scale).multiply(new Matrix4().makeTranslation(-bind.x, -bind.y, -bind.z));
  }
  pair(b: number, bind: V, a: V, c: V, pole: V, len: number, length = len) {
    const axis = c.clone().sub(a), half = axis.length() / 2;
    axis.normalize();
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    const mid = a.clone().lerp(c, .5).addScaledVector(pole, sqrt(max(0, (this.k * length) ** 2 - half ** 2)));
    const segment = (bone: number, origin: V, start: V, end: V) => {
      const dir = end.clone().sub(start), scale = dir.length() / (this.k * len);
      this.put(bone, origin, start, new Q().setFromUnitVectors(down, dir.normalize()), scale);
    };
    segment(b, bind, a, mid);
    segment(b + 1, bind.clone().addScaledVector(down, len), mid, c);
  }
  pose() {
    const { time: t, k, yaw, action: a } = this, step = 2 * PI * this.phase, walk = min(1, this.speed / k);
    const sit = ease(this.seat), lie = ease(this.lean), ride = ease(this.mount), kneel = ease(this.kneel);
    const m=this.motion;
    const blend=this.riderCut&&!sit&&!ride?capture(a,this.age,this.phase,this.speed/k,m):0;
    const gait = sin(this.gait * PI * 2), turn = rot(0, yaw);
    const local = (x: number, y: number, z: number) => new V(x * k, y * k, z * k).applyQuaternion(turn);
    const base = new V(this.x, this.h(this.x, this.z), this.z);
    // Keep the pelvis closer to the ground in a child's proportions.
    const leg = this.id === 6 ? .393 : this.id === 5 ? .411 : .425;
    const sway = .026 * sin(t * 1.23) * (1 - walk) + .023 * sin(step) * walk;
    const pelvis = base.clone().add(
      local(
        sway + .48 * sin(ride * PI),
        (.075 + 2 * leg) * (1 - sit - kneel - ride) - .018 * cos(2 * step) * walk + .146 * sit + .505 * kneel +
          (1.515 + .043 * gait) * ride,
        -.12 * sit - .18 * kneel,
      ),
    );
    if(blend&&a==='stand')pelvis.y+=k*blend*(.55*m[3]+.012*cos(2*step));
    const legs = this.feet.map(({ s, p, q }) => {
      const ankle = p.clone().lerp(base.clone().add(local(.185 * s, .09, .608)), sit)
        .lerp(base.clone().add(local(.147 * s, .088, -.52)), kneel)
        .lerp(base.clone().add(local(s * .411, .846 + .045 * gait, .117)), ride);
      if (s > 0) ankle.y += sin(PI * ride) * k * .78;
      if (sit || kneel) ankle.y += max(sit, kneel) * (this.h(ankle.x, ankle.z) - base.y);
      const hip = local(.094 * s * this.width, 0, 0);
      const r = ankle.clone().sub(pelvis).sub(hip);
      if (!sit && !ride && !kneel && r.y < 0) {
        pelvis.y = min(pelvis.y, ankle.y + sqrt(max(.16 * k * k, ((leg * 2 + .001) * k) ** 2 - r.x * r.x - r.z * r.z)));
      }
      return { ankle, hip, s, q };
    });
    const root = new V(0, .94, 0);
    this.put(0, root, pelvis, turn.clone().multiply(rot(-1.32 * sit)));
    const hug = a === 'embrace' ? ease(this.age * 1.5) : 0;
    const blow=this.swing, recoil=a==='reel'?sin(PI*min(1,this.age/.61)):0;
    const guard=a==='brace'?1:0,draw=a==='draw'?ease(this.age*2.5):0;
    const back = turn.clone().multiply(
      rot(
        .018 + .19*blow - .32*recoil + .135*guard + .039 * this.speed + .17 * sit - 1.74 * lie + .06 * ride * gait + .037 * hug + (this.id === 2 ? .14 : 0),
        -.115 * cos(step) - .33*blow + .17*recoil + .32*draw * walk + .04 * sin(t),
        sway * .95 + .18 * hug,
      ),
    );
    if(blend){
      const captured=rot(Math.max(-.15,Math.min(.73,m[1])),m[0]*.62,m[2]*.66);
      back.slerp(turn.clone().multiply(captured),blend*.82);
    }
    this.put(1, root, pelvis, back);
    const at = (x: number, y: number, z: number) => new V(x, y, z).applyMatrix4(this.matrices[1]);
    const neck = at(0, 1.51, 0), head = back.clone().multiply(rot(-.045 + .04 * sin(1.65 * t), .175 * sin(.91 * t)));
    this.put(2, new V(0, 1.51, 0), neck, head);
    // Shrink the palpebral aperture for a short blink. Gaze shifts are
    // measured in local metres and remain independent of the neck turn.
    const blink = (t + this.id * .517) % 4.17;
    const open = .04 + .96 * ease(Math.abs(blink - .11) / .103);
    const eye = 1.64 - .012 * (this.id === 6 ? 1.27 : this.id === 5 ? 1.13 : 1);
    const gaze = .0012 * Math.tanh(6 * sin(1.78 * t+.32*sin(t*3.21)));
    this.matrices[20].copy(this.matrices[2]).multiply(new Matrix4().makeTranslation(0, eye * (1 - open), 0))
      .multiply(new Matrix4().makeScale(1, open, 1));
    // A small hinge behind the cheek. Only the moving lip and jaw are weighted to it.
    this.matrices[22].copy(this.matrices[2]);
    if(this.jaw>0)this.matrices[22].multiply(new Matrix4().makeTranslation(0,1.616,.006))
      .multiply(new Matrix4().makeRotationX(.12*min(1,this.jaw)))
      .multiply(new Matrix4().makeTranslation(0,-1.616,-.006));
    this.matrices[21].copy(this.matrices[20]).multiply(new Matrix4().makeTranslation(gaze, 0, 0));
    for (let i = 0; i < 4; i++) {
      const bind = new V(i < 2 ? -.082 : .082, i % 2 ? 1.49 : 1.62, -.092);
      const parent = i % 2 ? 12 + i : 2;
      const q = head.clone().multiply(rot(this.springs[i - i % 2].x + (i % 2 ? this.springs[i].x : 0)));
      this.put(13 + i, bind, bind.clone().applyMatrix4(this.matrices[parent]), q);
    }
    this.put(17, root, pelvis, back.clone().multiply(rot(this.springs[4].x + 1.27 * sit)));
    for (const { ankle, hip, s, q } of legs) {
      const b = s < 0 ? 3 : 8;
      this.pair(b, new V(.094 * s, .94, 0), hip.add(pelvis), ankle, local(s * (.08 + 1.8 * sit + ride), 0, 1), .425, leg);
      this.put(
        b + 2,
        new V(.094 * s, .09, 0),
        ankle,
        q.clone().slerp(turn.clone().multiply(rot(-1.1 * sit + 1.28 * kneel)), max(sit, kneel, ride)),
      );
      const shoulder = at(.223 * s, 1.44, 0);
      const hand = at(.272 * s, .868 + .032 * walk, .095 + .213 * s * cos(step) * walk)
        .lerp(at(.203 * s, 1.14, .386), max(sit, kneel)).lerp(at(.154 * s, 1.19, .39), ride);
      if (this.riderCut&&a==='ride'&&s>0)hand.copy(at(.294+.075*sin(2*t),1.438+.055*sin(6*t),.328));
      if (a==='strike'||a==='ready'||a==='brace'||a==='reel'||a==='chop') {
        if(s>0)hand.copy(at(.31-.16*blow,1.19+.18*blow+.09*guard+.22*recoil,.32+.235*blow-.16*recoil));
        else hand.copy(at(-.265+.17*guard,1.14+.21*guard,.32+.13*guard-.15*blow));
        if(a==='chop')hand.copy(at(.08*s,1.79-.76*blow,.31+.11*blow));
      }
      if (a==='draw')hand.copy(s<0?at(-.25,1.49,.55):at(.12,1.48,.39-.34*draw));
      if (a==='raise')hand.copy(at(.219*s,1.15+.59*ease(this.age),.376));
      if (a === 'wave' && s > 0) hand.lerp(at(.43 + .125 * sin(7 * t), 1.77, .213), ease(this.age * 2));
      if (a === 'staff' && s > 0) hand.copy(at(.325, 1.271, .346));
      if (a === 'carry') hand.copy(at(.235 * s, 1.15, .322));
      if (a === 'embrace' && this.partner) {
        const p = this.partner;
        const target = new V(p.x, p.h(p.x, p.z) + 1.348 * p.k, p.z)
          .add(local(.152 * s, .073 * s, .141));
        hand.lerp(target, hug);
      }
      if(a==='hands'&&!this.partner)hand.copy(at(s*(.068+.016*sin(6*this.age)),1.24+.022*cos(9*this.age),.32));
      if (a === 'hands' && this.partner) {
        const other = this.partner, d = new V(other.x - this.x, 0, other.z - this.z);
        if (d.dot(local(s, 0, 0)) > 0) {
          hand.lerpVectors(base, new V(other.x, other.h(other.x, other.z), other.z), .5);
          hand.y += .518 * (k + other.k);
        }
      }
      const wrist = new V(s * .223, .834, 0);
      const palm = s < 0 ? 18 : 19;
      const elbow=a==='wave'&&s>0?local(.95,-.82,.17):local(s*(.43+1.26*hug),-.51,-1);
      if(blend){
        const j=s<0?4:10;
        // The record shows a free arm. Keep the other hand on the shield.
        const armWeight=a==='strike'&&s<0?0:blend;
        const offset=local(m[j],m[j+1],m[j+2]);
        if(a==='stand'){offset.x+=.028*s*k*cos(yaw);offset.z-=.028*s*k*sin(yaw)}
        hand.lerp(shoulder.clone().add(offset),armWeight);
        elbow.normalize().lerp(local(m[j+3],m[j+4],m[j+5]).normalize(),armWeight);
        const reach=hand.clone().sub(shoulder);
        if(reach.length()>.605*k)hand.copy(shoulder).add(reach.setLength(.605*k));
      }
      const contact = hand.clone();
      // Aim the wrist just short of a contact so the palm reaches it.
      if (a === 'hands' || hug || a === 'carry') {
        const reach = hand.clone().sub(shoulder);
        hand.copy(shoulder).add(reach.setLength(min(.602 * k, max(.02, reach.length() - .085 * k))));
      }
      this.pair(
        b + 3,
        new V(s * .223, 1.44, 0),
        shoulder,
        hand,
        elbow,
        .303,
      );
      const fore = this.matrices[b + 4];
      this.matrices[palm].copy(fore);
      if (hug || a === 'hands' || a === 'carry') {
        const dir = contact.sub(hand).normalize();
        if (hug) dir.lerp(local(-s, 0, .1).normalize(), hug).normalize();
        if (a === 'carry') dir.copy(local(0, .1, 1).normalize());
        this.put(palm, wrist, hand, new Q().setFromUnitVectors(down, dir));
      }
    }
  }
}

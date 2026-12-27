import { curl } from './curl.ts';
import { measures, stride } from './measure.ts';
import { Euler, Matrix4, Quaternion as Q, Vector3 as V } from 'three/webgpu';
import { ease, Gait, type Ground } from './walk.ts';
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
  | 'staff';
export const looks = ['woman', 'man', 'elder', 'widow', 'smith', 'boy', 'girl'] as const;
export type Look = typeof looks[number];
export class Person extends Gait {
  id: number;
  time = 0;
  action: Action = 'stand';
  partner?: Person;
  age = 0;
  private poise = 0;
  seat = 0;
  lean = 0;
  mount = 0;
  kneel = 0;
  gait = 0;
  width = 1;
  springs = Array.from({ length: 6 }, () => ({ x: 0, v: 0 }));
  matrices = Array.from({ length: stride }, () => new Matrix4());
  constructor(look: Look, x: number, z: number, yaw: number, h: Ground, scale = 1, width = 1) {
    const id = looks.indexOf(look);
    super(x, z, yaw, [1.64, 1.78, 1.69, 1.61, 1.84, 1.37, 1.14][id] / 1.76 * scale, h);
    this.id = id;
    this.width = id >= 5 ? width : 1 + .22 * (width - 1);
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
    const standing = this.action === 'stand' && this.id < 5 && !this.goal && !this.moving;
    this.poise = max(0, min(1, this.poise + dt * (standing ? .86 : -2.4)));
    if (
      Math.abs(this.springs[5].x) + Math.abs(this.springs[5].v) < .0005 && !this.goal && !this.moving && this.yaw === this.facing &&
      this.action === 'stand' && !this.seat && !this.kneel && !this.mount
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
        const target = i === 5
          ? .115 * this.speed * (1 + .63 * sin(this.phase * PI * 2))
          : .055 * sin(2.4 * this.time + i) + .14 * this.speed * sin(this.phase * PI * 2 - i);
        p.v += ((i === 5 ? 43 : 75) * (target - p.x) - 10 * p.v) * d;
        p.x += p.v * d;
      });
    }
    this.pose();
  }
  put(b: number, bind: V, p: V, q: Q, stretch = 1) {
    const scale = new V(this.k * this.width, this.k * stretch, this.k);
    this.matrices[b].compose(p, q, scale).multiply(new Matrix4().makeTranslation(-bind.x, -bind.y, -bind.z));
  }
  pair(b: number, bind: V, a: V, c: V, pole: V, len: number, length = len) {
    const axis = c.clone().sub(a), half = axis.length() / 2;
    axis.normalize();
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    const mid = a.clone().lerp(c, .5).addScaledVector(pole, sqrt(max(0, (this.k * length) ** 2 - half ** 2)));
    const segment = (bone: number, origin: V, start: V, end: V) => {
      const dir = end.clone().sub(start), scale = dir.length() / (this.k * len);
      // Solve in body space so a half turn cannot flip the sleeve cap outwards.
      const turn = rot(0, this.yaw);
      dir.applyQuaternion(turn.clone().invert()).normalize();
      this.put(bone, origin, start, turn.multiply(new Q().setFromUnitVectors(down, dir)), scale);
    };
    segment(b, bind, a, mid);
    segment(b + 1, bind.clone().addScaledVector(down, len), mid, c);
  }
  pose() {
    const { time: t, k, yaw, action: a } = this, step = 2 * PI * this.phase, walk = min(1, this.speed / k);
    const sit = ease(this.seat), lie = ease(this.lean), ride = ease(this.mount), kneel = ease(this.kneel);
    const gait = sin(this.gait * PI * 2), turn = rot(0, yaw);
    const local = (x: number, y: number, z: number) => new V(x * k, y * k, z * k).applyQuaternion(turn);
    const base = new V(this.x, this.h(this.x, this.z), this.z);
    // Keep the pelvis closer to the ground in a child's proportions.
    const leg = this.id === 6 ? .393 : this.id === 5 ? .411 : .425;
    // Shift the weight onto one leg. The free arm follows without
    // copying the opposite elbow, and the chin compensates for the lean.
    const rest = ease(this.poise) * (1 - walk);
    const balance = rest * sin(t * .78 + this.id * 2.63);
    const sway = .025 * balance + .026 * sin(t * 1.23) * (1 - walk) + .023 * sin(step) * walk;
    const pelvis = base.clone().add(
      local(
        sway + .48 * sin(ride * PI),
        (.075 + 2 * leg) * (1 - sit - kneel - ride) - .018 * cos(2 * step) * walk + .146 * sit + .505 * kneel +
          (1.515 + .043 * gait) * ride,
        -.12 * sit - .18 * kneel,
      ),
    );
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
    // A separate pendulum lets the hem catch up after the last footfall.
    this.put(22, root, pelvis, turn.clone().multiply(rot(-1.32 * sit + this.springs[5].x, 0, -.32 * this.springs[5].x)));
    const hug = a === 'embrace' ? ease(this.age * 1.5) : 0;
    const back = turn.clone().multiply(
      rot(
        .018 + .039 * this.speed + .17 * sit - 1.74 * lie + .06 * ride * gait + .037 * hug + (this.id === 2 ? .14 : 0),
        -.115 * cos(step) * walk + .04 * sin(t) + .074 * balance,
        sway * .95 + .18 * hug,
      ),
    );
    this.put(1, root, pelvis, back);
    const at = (x: number, y: number, z: number) => new V(x, y, z).applyMatrix4(this.matrices[1]);
    const neck = at(0, 1.51, 0),
      head = back.clone().multiply(
        rot(-.045 + .04 * sin(1.65 * t), .175 * ((1 - rest) * sin(.91 * t) + rest * sin(.91 * t + this.id * 2.26)), -.064 * balance),
      );
    this.put(2, new V(0, 1.51, 0), neck, head);
    this.eyes(t);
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
      const fit = measures(this.id);
      const shoulder = at(fit.shoulder * s, fit.height, 0);
      const hand = at(
        (fit.cuff + (this.id === 4 ? .022 : 0)) * s,
        fit.wrist + .032 * walk,
        (this.id >= 5 ? .095 : .107) + .213 * s * cos(step) * walk,
      )
        .lerp(at(.203 * s, 1.14, .386), max(sit, kneel)).lerp(at(.154 * s, 1.19, .39), ride);
      const belt = s === 1 && this.id === 1 ? rest * ease(.5 + .5 * sin(t * .76 - .92)) : 0;
      if (rest) {
        hand.z += s * .045 * balance * Math.cos(yaw);
        hand.x += s * .045 * balance * Math.sin(yaw);
        hand.y += k * (.011 * rest + s * .012 * balance);
        if (belt) hand.lerp(at(.167, 1.078, .133), belt);
      }
      if (a === 'wave' && s > 0) hand.lerp(at(.43 + .125 * sin(7 * t), 1.77, .213), ease(this.age * 2));
      if (a === 'staff' && s > 0) hand.copy(at(.325, 1.271, .346));
      if (a === 'carry') hand.copy(at(.235 * s, 1.15, .322));
      if (a === 'embrace' && this.partner) {
        const p = this.partner;
        const target = new V(p.x, p.h(p.x, p.z) + 1.348 * p.k, p.z)
          .add(local(.152 * s, .073 * s, .141));
        hand.lerp(target, hug);
      }
      let clasp: Q | undefined;
      if (a === 'hands' && this.partner) {
        const other = this.partner, d = new V(other.x - this.x, 0, other.z - this.z);
        if (d.dot(local(s, 0, 0)) > 0) {
          // Opposed palm planes straddle one shared contact. The wrists
          // lead away from each other, the fingertips wrap the other edge.
          const yaw = Math.atan2(-d.z * s, d.x * s);
          clasp = rot(0, yaw).multiply(rot(0, 0, s * .805 + .083)).multiply(rot(0, -PI / 2 - .083));
          hand.lerpVectors(base, new V(other.x, other.h(other.x, other.z), other.z), .5);
          hand.y += .518 * (k + other.k);
          hand.add(new V(0, .065 - .001 * s, s * .021).applyQuaternion(clasp.clone().multiply(rot(0, PI / 2))).multiplyScalar(k));
        }
      }
      const wrist = new V(s * .223, .834, 0);
      const palm = s < 0 ? 18 : 19;
      const contact = hand.clone();
      // Aim the wrist just short of a contact so the palm reaches it.
      if (hug || a === 'carry') {
        const reach = hand.clone().sub(shoulder);
        hand.copy(shoulder).add(reach.setLength(min(.602 * k, max(.02, reach.length() - .085 * k))));
      }
      this.pair(
        b + 3,
        new V(s * .223, 1.44, 0),
        shoulder,
        hand,
        a === 'wave' && s > 0 ? local(.95, -.82, .17) : local(s * (.43 + 1.26 * hug), -.51, -1),
        .303,
        fit.reach,
      );
      const holding = (a === 'staff' && s > 0) || ride > .8;
      const fore = this.matrices[b + 4];
      this.matrices[palm].copy(fore);
      if (hug || a === 'carry') {
        const dir = contact.sub(hand).normalize();
        if (hug) dir.lerp(local(-s, 0, .1).normalize(), hug).normalize();
        if (a === 'carry') dir.copy(local(0, .1, 1).normalize());
        const orientation = new Q().setFromUnitVectors(down, dir);

        this.put(palm, wrist, hand, orientation);
      }
      if (belt) {
        const pose = new Q().setFromRotationMatrix(new Matrix4().extractRotation(fore));
        const flat = back.clone().multiply(rot(0, 0, -.73)).multiply(rot(0, -1.18));
        this.put(palm, wrist, hand, pose.slerp(flat, belt));
      }
      if (clasp) this.put(palm, wrist, hand, clasp);
      if (holding) this.put(palm, wrist, hand, back.clone().multiply(rot(-PI / 2)));
      curl(this.matrices, s, holding ? 1 : clasp ? .69 : a === 'carry' ? .37 : 0);
    }
  }

  private eyes(t: number) {
    // Shrink the palpebral aperture for a short blink. Gaze shifts are
    // measured in local metres and remain independent of the neck turn.
    const blink = (t + this.id * .517) % 4.17;
    const open = .04 + .96 * ease(Math.abs(blink - .11) / .103);
    const eye = 1.64 - .012 * (this.id === 6 ? 1.27 : this.id === 5 ? 1.13 : 1);
    const gaze = .0018 * Math.tanh(6 * sin(1.78 * t + this.id * 2.26));
    this.matrices[20].copy(this.matrices[2]).multiply(new Matrix4().makeTranslation(0, eye * (1 - open), 0))
      .multiply(new Matrix4().makeScale(1, open, 1));
    this.matrices[21].copy(this.matrices[20]).multiply(new Matrix4().makeTranslation(gaze, 0, 0));
  }
}

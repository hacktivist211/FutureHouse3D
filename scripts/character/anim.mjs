/**
 * Procedural, IK-driven animation clips for the guide (in-place; the tour moves the root).
 *
 * Feet: stance ankles are computed from a ground-contact pivot (heel at strike, sole when flat,
 * ball at push-off) that moves backwards at exactly the clip's nominal travel speed, so feet stay
 * planted when the tour plays the clip at timeScale = actualSpeed / nominalSpeed.
 */
import * as THREE from 'three';
import { L, ARM_ABDUCTION, buildSkeletonSpec } from './spec.mjs';

export const NOMINAL = { walk: 1.15, climbStairs: 0.5 }; // m/s the clips are authored for
export const STAIR = { riser: 0.169, tread: 0.226 };

const D = THREE.MathUtils.degToRad;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

export class Rig {
  constructor() {
    this.spec = buildSkeletonSpec();
    this.bones = new Map();
    for (const j of this.spec) {
      const b = new THREE.Bone();
      b.name = j.name;
      this.bones.set(j.name, b);
    }
    for (const j of this.spec) {
      const b = this.bones.get(j.name);
      const p = j.parent ? this.spec.find((x) => x.name === j.parent).pos : [0, 0, 0];
      b.position.set(j.pos[0] - p[0], j.pos[1] - p[1], j.pos[2] - p[2]);
      if (j.parent) this.bones.get(j.parent).add(b);
    }
    this.root = this.bones.get('Hips');
    this.bindLocal = new Map([...this.bones].map(([n, b]) => [n, b.position.clone()]));
    this.bindWorld = new Map(this.spec.map((j) => [j.name, new THREE.Vector3(...j.pos)]));
    this.root.updateMatrixWorld(true);
  }

  b(n) { return this.bones.get(n); }

  reset() {
    for (const [n, b] of this.bones) { b.quaternion.identity(); b.position.copy(this.bindLocal.get(n)); }
  }

  /** Premultiply a rotation about a BIND-world axis (= parent-local axis, since bind rotations are identity). */
  rot(n, axis, angle) {
    if (!angle) return;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).normalize(), angle);
    this.b(n).quaternion.premultiply(q);
  }

  bindDir(a, b) { return this.bindWorld.get(b).clone().sub(this.bindWorld.get(a)).normalize(); }
  /** Current direction of bone a->b in its PARENT frame (bind dir rotated by the bone's own rotation). */
  curDir(a, b) { return this.bindDir(a, b).applyQuaternion(this.b(a).quaternion); }

  worldQ(n) { const q = new THREE.Quaternion(); this.b(n).getWorldQuaternion(q); return q; }
  worldP(n) { const v = new THREE.Vector3(); this.b(n).getWorldPosition(v); return v; }

  /** Two-bone leg IK to an ankle target with a foot pitch (+ = toes down) and yaw. */
  leg(side, ankle, pitch, yaw = 0) {
    this.root.updateMatrixWorld(true);
    const up = `${side}UpLeg`, lo = `${side}Leg`, ft = `${side}Foot`, toe = `${side}ToeBase`;
    const H = this.worldP(up);
    const k0 = this.bindWorld.get(lo), h0 = this.bindWorld.get(up), a0 = this.bindWorld.get(ft);
    const l1 = k0.distanceTo(h0), l2 = a0.distanceTo(k0);
    const T = ankle.clone();
    let toT = T.clone().sub(H);
    let d = toT.length();
    const maxD = (l1 + l2) * 0.9995;
    if (d > maxD) { toT.multiplyScalar(maxD / d); d = maxD; }
    const dir = toT.clone().normalize();
    const pole = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); // knees point along the facing
    const poleO = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const hgt = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const knee = H.clone().add(dir.clone().multiplyScalar(a)).add(poleO.clone().multiplyScalar(hgt));
    const ankleP = H.clone().add(toT);

    const frameQ = (axis, poleV) => {
      const x = axis.clone().normalize();
      const y = poleV.clone().sub(x.clone().multiplyScalar(poleV.dot(x))).normalize();
      const z = new THREE.Vector3().crossVectors(x, y);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    };
    const fwd = new THREE.Vector3(0, 0, 1);
    const thighBind = frameQ(k0.clone().sub(h0), fwd);
    const shinBind = frameQ(a0.clone().sub(k0), fwd);
    const thighW = frameQ(knee.clone().sub(H), poleO).multiply(thighBind.clone().invert());
    const kneeFwd = poleO.clone(); // keep the shin's forward consistent with the knee plane
    const shinW = frameQ(ankleP.clone().sub(knee), kneeFwd).multiply(shinBind.clone().invert());
    const parentQ = this.worldQ('Hips');
    this.b(up).quaternion.copy(parentQ.clone().invert().multiply(thighW));
    this.b(lo).quaternion.copy(thighW.clone().invert().multiply(shinW));
    const footW = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch));
    this.b(ft).quaternion.copy(shinW.clone().invert().multiply(footW));
    // toes stay flatter than the foot when the heel is up (ball roll)
    const toeBend = pitch > 0 ? -pitch * 0.85 : 0;
    this.b(toe).quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), toeBend);
  }

  // ---- upper-body helpers (side: 'Left' | 'Right') --------------------------------------------
  armDown(side, extraDeg = 0) {
    // from the A-pose to hanging close to the body (≈7° from vertical)
    const s = side === 'Left' ? 1 : -1;
    this.rot(`${side}Arm`, [0, 0, 1], -s * (ARM_ABDUCTION - D(7 + extraDeg)));
  }
  armFlex(side, deg) { // forward raise about the arm's CURRENT lateral axis
    const d = this.curDir(`${side}Arm`, `${side}ForeArm`);
    const axis = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 0, 1));
    this.rot(`${side}Arm`, axis.toArray(), D(deg));
  }
  armAbduct(side, deg) {
    const s = side === 'Left' ? 1 : -1;
    this.rot(`${side}Arm`, [0, 0, 1], s * D(deg));
  }
  armTwist(side, deg) {
    this.rot(`${side}Arm`, this.curDir(`${side}Arm`, `${side}ForeArm`).toArray(), D(deg));
  }
  elbow(side, deg) {
    const d = this.curDir(`${side}ForeArm`, `${side}Hand`);
    const axis = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 0, 1));
    this.rot(`${side}ForeArm`, axis.toArray(), D(deg));
  }
  pronate(side, deg) { // + turns the palm backward/down for the left hand, mirrored for the right
    const s = side === 'Left' ? 1 : -1;
    this.rot(`${side}ForeArm`, this.curDir(`${side}ForeArm`, `${side}Hand`).toArray(), s * D(deg));
  }
  wrist(side, flexDeg, devDeg = 0) {
    const s = side === 'Left' ? 1 : -1;
    const d = this.curDir(`${side}Hand`, `${side}HandMiddle1`);
    const palm = new THREE.Vector3(-Math.cos(ARM_ABDUCTION) * s, -Math.sin(ARM_ABDUCTION), 0).applyQuaternion(this.b(`${side}Hand`).quaternion);
    const flexAxis = new THREE.Vector3().crossVectors(d, palm);
    this.rot(`${side}Hand`, flexAxis.toArray(), D(flexDeg));
    this.rot(`${side}Hand`, palm.toArray(), D(devDeg) * s);
  }
  /** Curl a finger (deg per joint) toward the palm. */
  finger(side, f, mcp, pip, dip) {
    const s = side === 'Left' ? 1 : -1;
    const palm = new THREE.Vector3(-Math.cos(ARM_ABDUCTION) * s, -Math.sin(ARM_ABDUCTION), 0);
    const ang = [mcp, pip, dip];
    for (let i = 1; i <= 3; i++) {
      const d = this.bindDir(`${side}Hand${f}${i}`, `${side}Hand${f}${i + 1}`);
      const axis = new THREE.Vector3().crossVectors(d, palm);
      this.rot(`${side}Hand${f}${i}`, axis.toArray(), D(ang[i - 1]));
    }
  }
  thumb(side, a, b, c) {
    const s = side === 'Left' ? 1 : -1;
    const palm = new THREE.Vector3(-Math.cos(ARM_ABDUCTION) * s, -Math.sin(ARM_ABDUCTION), 0);
    const ang = [a, b, c];
    for (let i = 1; i <= 3; i++) {
      const d = this.bindDir(`${side}HandThumb${i}`, `${side}HandThumb${i + 1}`);
      const axis = new THREE.Vector3().crossVectors(d, palm);
      this.rot(`${side}HandThumb${i}`, axis.toArray(), D(ang[i - 1]));
    }
  }
  relaxedHand(side, k = 1) {
    this.finger(side, 'Index', 8 * k, 12 * k, 6 * k);
    this.finger(side, 'Middle', 10 * k, 15 * k, 8 * k);
    this.finger(side, 'Ring', 12 * k, 17 * k, 9 * k);
    this.finger(side, 'Pinky', 14 * k, 19 * k, 10 * k);
    this.thumb(side, 4 * k, 8 * k, 6 * k);
  }
  spine(pitchDeg = 0, yawDeg = 0, rollDeg = 0, bones = ['Spine', 'Spine1', 'Spine2'], split = [0.3, 0.35, 0.35]) {
    bones.forEach((n, i) => {
      this.rot(n, [1, 0, 0], D(pitchDeg * split[i]));
      this.rot(n, [0, 1, 0], D(yawDeg * split[i]));
      this.rot(n, [0, 0, 1], D(rollDeg * split[i]));
    });
  }
  head(pitchDeg = 0, yawDeg = 0, rollDeg = 0) {
    for (const [n, k] of [['Neck', 0.4], ['Head', 0.6]]) {
      this.rot(n, [1, 0, 0], D(pitchDeg * k));
      this.rot(n, [0, 1, 0], D(yawDeg * k));
      this.rot(n, [0, 0, 1], D(rollDeg * k));
    }
  }
  hips(dx = 0, dy = 0, dz = 0, yawDeg = 0, rollDeg = 0, pitchDeg = 0) {
    const h = this.root;
    h.position.copy(this.bindLocal.get('Hips')).add(new THREE.Vector3(dx, dy, dz));
    h.quaternion.identity();
    this.rot('Hips', [0, 1, 0], D(yawDeg));
    this.rot('Hips', [0, 0, 1], D(rollDeg));
    this.rot('Hips', [1, 0, 0], D(pitchDeg));
  }
  plantFeet(yawL = 0, yawR = 0) {
    for (const [side, s, yaw] of [['Left', 1, yawL], ['Right', -1, yawR]]) {
      this.leg(side, new THREE.Vector3(L.ankle[0] * s, L.ankle[1], L.ankle[2]), 0, yaw);
    }
  }
}

// ----------------------------------------------------------------------------- gait helpers
const O_HEEL = new THREE.Vector3(0, -L.ankle[1], -0.075);
const O_BALL = new THREE.Vector3(0, -L.ankle[1], L.ball[2] - L.ankle[2]);
const rotX = (v, a) => v.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), a);
/** Ankle position for a contact reference point ref (ankle-when-flat) and pitch (+ toes down). */
function ankleFromPivot(ref, pitch) {
  if (Math.abs(pitch) < 1e-6) return ref.clone();
  const o = pitch < 0 ? O_HEEL : O_BALL;
  return ref.clone().add(o).sub(rotX(o, pitch));
}

function gaitFoot(phase, { stance, zHS, zTO, yHS = 0, yTO = 0, liftH, hsPitch, toPitch, x }) {
  // phase 0 = heel strike
  if (phase < stance) {
    const u = phase / stance;
    const ref = new THREE.Vector3(x, L.ankle[1] + lerp(yHS, yTO, u), lerp(zHS, zTO, u));
    let pitch = 0;
    if (u < 0.2) pitch = lerp(hsPitch, 0, smooth(0, 0.2, u));
    else if (u > 0.62) pitch = lerp(0, toPitch, smooth(0.62, 1, u));
    return { ankle: ankleFromPivot(ref, pitch), pitch };
  }
  const u = (phase - stance) / (1 - stance);
  const start = ankleFromPivot(new THREE.Vector3(x, L.ankle[1] + yTO, zTO), toPitch);
  const end = ankleFromPivot(new THREE.Vector3(x, L.ankle[1] + yHS, zHS), hsPitch);
  const zU = smooth(0, 1, u);
  const yU = smooth(0, 0.75, u);
  const ankle = new THREE.Vector3(x, lerp(start.y, end.y, yU) + liftH * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.08)), 1.3), lerp(start.z, end.z, zU));
  const pitch = u < 0.5 ? lerp(toPitch, -0.05, smooth(0, 0.5, u)) : lerp(-0.05, hsPitch, smooth(0.5, 1, u));
  return { ankle, pitch };
}

// ----------------------------------------------------------------------------- clips
export function buildClips(rig) {
  const clips = [];
  const fps = 30;
  const record = (name, duration, poseFn) => {
    const n = Math.round(duration * fps);
    const times = [];
    const tracks = new Map();
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * duration;
      rig.reset();
      poseFn(t / duration, t);
      times.push(t);
      for (const [bn, b] of rig.bones) {
        if (!tracks.has(bn)) tracks.set(bn, { q: [], p: [] });
        const tr = tracks.get(bn);
        tr.q.push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
        if (bn === 'Hips') tr.p.push(b.position.x, b.position.y, b.position.z);
      }
    }
    // exact loop closure
    for (const [, tr] of tracks) {
      const k = tr.q.length - 4;
      for (let c = 0; c < 4; c++) tr.q[k + c] = tr.q[c];
      if (tr.p.length) { const m = tr.p.length - 3; for (let c = 0; c < 3; c++) tr.p[m + c] = tr.p[c]; }
    }
    // keep quaternion sign continuity
    for (const [, tr] of tracks) {
      for (let i = 4; i < tr.q.length; i += 4) {
        const dot = tr.q[i] * tr.q[i - 4] + tr.q[i + 1] * tr.q[i - 3] + tr.q[i + 2] * tr.q[i - 2] + tr.q[i + 3] * tr.q[i - 1];
        if (dot < 0) for (let c = 0; c < 4; c++) tr.q[i + c] = -tr.q[i + c];
      }
    }
    // drop tracks that never move
    const out = [];
    for (const [bn, tr] of tracks) {
      let moving = false;
      for (let i = 0; i < tr.q.length; i += 4) if (Math.abs(tr.q[i + 3] - 1) > 1e-5) { moving = true; break; }
      if (moving || bn === 'Hips') out.push({ bone: bn, q: tr.q });
      if (bn === 'Hips') out.push({ bone: bn, p: tr.p });
    }
    clips.push({ name, duration, times, tracks: out });
  };

  const relaxedArms = (rig, breathe = 0, sway = 0) => {
    for (const side of ['Left', 'Right']) {
      rig.armDown(side, side === 'Left' ? sway : -sway);
      rig.armFlex(side, 3);
      rig.elbow(side, 9 + breathe * 2);
      rig.pronate(side, 8);
      rig.relaxedHand(side, 1.0);
    }
  };

  // IDLE — breathing, weight shift, micro head motion
  record('idle', 6.0, (u) => {
    const w = 2 * Math.PI * u;
    const br = Math.sin(w * 2);
    rig.hips(0.010 * Math.sin(w), -0.008 + 0.0015 * br, 0, 1.5 * Math.sin(w), -1.4 * Math.sin(w), 0);
    rig.spine(-0.8 * br, -1.2 * Math.sin(w), 1.2 * Math.sin(w));
    rig.rot('LeftShoulder', [0, 0, 1], D(0.6 * br));
    rig.rot('RightShoulder', [0, 0, 1], D(-0.6 * br));
    relaxedArms(rig, br, 0.6 * Math.sin(w));
    rig.head(1.5 * Math.sin(w * 3 + 0.4), 4 * Math.sin(w + 0.8), 0.8 * Math.sin(w));
    rig.plantFeet(D(-6), D(6));
  });
  record('stop', 6.0, (u) => {
    const w = 2 * Math.PI * u;
    rig.hips(0, -0.008, 0, 0, 0, 0);
    relaxedArms(rig, Math.sin(w * 2));
    rig.plantFeet(D(-6), D(6));
  });

  // WALK — 1.15 m/s, IK feet, counter-rotating thorax, arm swing
  {
    const stance = 0.62;
    const zHS = 0.27, zTO = -0.40;
    const travel = zHS - zTO;
    const T = (travel / NOMINAL.walk) / stance; // ≈1.01 s
    record('walk', T, (u) => {
      const w = 2 * Math.PI * u;
      rig.hips(0.011 * Math.sin(w), -0.025 - 0.007 * Math.cos(2 * w), 0.0, -4.5 * Math.cos(w), 2.0 * Math.cos(w), 1.5);
      rig.spine(1.5, 7.5 * Math.cos(w), -1.5 * Math.cos(w));
      rig.head(-1.0, -3.0 * Math.cos(w), 0);
      for (const [side, s, ph] of [['Left', 1, 0], ['Right', -1, 0.5]]) {
        const p = (u + ph) % 1;
        const f = gaitFoot(p, { stance, zHS, zTO, liftH: 0.05, hsPitch: D(-16), toPitch: D(36), x: 0.092 * s });
        rig.leg(side, f.ankle, f.pitch, D(-5 * s));
      }
      for (const [side, ph] of [['Left', 0], ['Right', Math.PI]]) {
        const sw = -Math.cos(w + ph); // + = forward
        rig.armDown(side, 0);
        rig.armFlex(side, 2 + 16 * sw);
        rig.elbow(side, 14 + 9 * Math.max(0, sw));
        rig.pronate(side, 10);
        rig.relaxedHand(side, 1.15);
      }
    });
  }

  // CLIMB STAIRS — 2 risers per cycle, nominal 0.5 m/s along the flight
  {
    const { riser, tread } = STAIR;
    const slopeLen = Math.hypot(riser, tread);
    const T = (2 * slopeLen) / NOMINAL.climbStairs; // ≈1.13 s
    const stance = 0.6;
    const half = 0.6;
    record('climbStairs', T, (u) => {
      const w = 2 * Math.PI * u;
      rig.hips(0.008 * Math.sin(w), -0.016 - 0.008 * Math.cos(2 * w), 0.02, -3 * Math.cos(w), 1.5 * Math.cos(w), 4);
      rig.spine(2, 4 * Math.cos(w), 0);
      rig.head(-3, 0, 0);
      for (const [side, s, ph] of [['Left', 1, 0], ['Right', -1, 0.5]]) {
        const p = (u + ph) % 1;
        const f = gaitFoot(p, {
          stance, zHS: half * tread * 1.1, zTO: -half * tread * 1.1, yHS: half * riser * 1.1, yTO: -half * riser * 1.1,
          liftH: 0.085, hsPitch: D(-4), toPitch: D(22), x: 0.095 * s
        });
        rig.leg(side, f.ankle, f.pitch, D(-5 * s));
      }
      for (const [side, ph] of [['Left', 0], ['Right', Math.PI]]) {
        const sw = -Math.cos(w + ph);
        rig.armDown(side, 1);
        rig.armFlex(side, 6 + 10 * sw);
        rig.elbow(side, 20 + 8 * Math.max(0, sw));
        rig.pronate(side, 10);
        rig.relaxedHand(side, 1.2);
      }
    });
  }

  // POINT — right arm presents toward a feature (forward-right), head follows
  record('point', 4.0, (u) => {
    const w = 2 * Math.PI * u;
    rig.hips(0.006, -0.010, 0, -6, 0.8, 0);
    rig.spine(0, -9 + 1.5 * Math.sin(w), 0);
    rig.head(-2 + Math.sin(w) * 1.2, -24 + 2 * Math.sin(w * 0.5), 0);
    rig.armDown('Left', 0);
    rig.armFlex('Left', 4);
    rig.elbow('Left', 12);
    rig.pronate('Left', 8);
    rig.relaxedHand('Left', 1);
    // right arm: raised forward & slightly out, nearly straight
    rig.armDown('Right', -6);
    rig.armFlex('Right', 68 + 2 * Math.sin(w));
    rig.armAbduct('Right', -4);
    rig.elbow('Right', 14);
    rig.pronate('Right', 62);
    rig.wrist('Right', -8, 4);
    rig.finger('Right', 'Index', 2, 4, 2);
    rig.finger('Right', 'Middle', 62, 88, 52);
    rig.finger('Right', 'Ring', 70, 92, 55);
    rig.finger('Right', 'Pinky', 76, 95, 58);
    rig.thumb('Right', 18, 28, 22);
    rig.plantFeet(D(-10), D(2));
  });

  // EXPLAIN — open-palm presentation with beat gestures
  record('explain', 4.0, (u) => {
    const w = 2 * Math.PI * u;
    rig.hips(0.004 * Math.sin(w), -0.010, 0, 2 * Math.sin(w), 0, 0);
    rig.spine(-1, 3 * Math.sin(w), 0);
    rig.head(2 * Math.sin(w * 2), 5 * Math.sin(w), 1.2 * Math.sin(w));
    for (const [side, ph] of [['Left', 0], ['Right', Math.PI * 0.6]]) {
      const beat = Math.sin(w * 2 + ph);
      rig.armDown(side, 4);
      rig.armFlex(side, 26 + 4 * beat);
      rig.elbow(side, 70 + 9 * beat);
      rig.pronate(side, -58);
      rig.wrist(side, -12 + 5 * beat, 6);
      rig.relaxedHand(side, 0.55);
    }
    rig.plantFeet(D(-6), D(6));
  });

  // GREET — friendly wave with the right hand
  record('greet', 2.4, (u) => {
    const w = 2 * Math.PI * u;
    rig.hips(0.006, -0.010, 0, -3, 0.6, 0);
    rig.spine(-1.5, -4, 1.5);
    rig.head(-3, -6, 3.5 + 1.5 * Math.sin(w * 2));
    rig.armDown('Left', 0);
    rig.armFlex('Left', 3);
    rig.elbow('Left', 10);
    rig.pronate('Left', 8);
    rig.relaxedHand('Left', 1);
    // upper arm out to the side and externally rotated so elbow flexion lifts the forearm upright;
    // the wave is an oscillation of that rotation (forearm swings in the coronal plane)
    rig.armAbduct('Right', 40);
    rig.armFlex('Right', 15);
    rig.armTwist('Right', 75 + 14 * Math.sin(w * 2.5));
    rig.elbow('Right', 98);
    rig.pronate('Right', -10);
    rig.wrist('Right', -6, 0);
    rig.relaxedHand('Right', 0.35);
    rig.plantFeet(D(-6), D(6));
  });

  // LOOK AROUND — scanning the room
  record('lookAround', 7.0, (u) => {
    const w = 2 * Math.PI * u;
    const yaw = 34 * Math.sin(w);
    rig.hips(0.006 * Math.sin(w), -0.010, 0, yaw * 0.08, 0, 0);
    rig.spine(-1, yaw * 0.28, 0);
    rig.head(-4 + 5 * Math.sin(w * 2 + 1), yaw * 0.72, 2 * Math.sin(w));
    relaxedArms(rig, Math.sin(w * 3));
    rig.plantFeet(D(-6), D(6));
  });

  // LIFT RIDE — calm stance, hands loosely clasped in front
  record('liftRide', 6.0, (u) => {
    const w = 2 * Math.PI * u;
    rig.hips(0.004 * Math.sin(w), -0.010, 0, 0, 0, 0);
    rig.spine(-0.5 * Math.sin(w * 2), 0, 0);
    rig.head(-3, 6 * Math.sin(w), 0);
    for (const side of ['Left', 'Right']) {
      rig.armDown(side, -3);
      rig.armFlex(side, 16);
      rig.elbow(side, 58);
      rig.pronate(side, 40);
      rig.relaxedHand(side, 1.3);
    }
    rig.plantFeet(D(-6), D(6));
  });

  return clips;
}

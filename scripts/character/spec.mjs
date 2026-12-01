/**
 * MASTER CHARACTER SPECIFICATION — "Rohan", adult male architectural guide.
 *
 * Single source of truth for proportions, landmarks and the skeleton. Every mesh (head, hands,
 * clothing, shoes, hair) and the rig are derived from these numbers, so all regions share one
 * anatomy. Units: metres. Character faces +Z, +Y up, character's LEFT is +X. Feet on y = 0.
 *
 * Proportions follow adult-male anthropometric means (stature 1.76 m, ~7.5 head heights):
 *   head height 0.235 · biacromial breadth 0.40 · upper arm 0.305 · forearm 0.255 · hand 0.19
 *   thigh (hip-knee) 0.42 · shank (knee-ankle) 0.415 · ankle height 0.085 · foot length 0.265
 *   interpupillary distance 0.063 · eyeball Ø 0.024 · neck circumference ≈ 0.38
 *
 * Bind pose: relaxed A-pose — arms abducted ARM_ABDUCTION from vertical in the coronal plane,
 * palms facing the thighs, thumbs forward, fingers lightly flexed.
 */

export const STATURE = 1.76;
export const ARM_ABDUCTION = (24 * Math.PI) / 180;

export const L = {
  vertex: 1.76,
  eyeY: 1.646,
  chinY: 1.525,
  headOrigin: [0, 1.640, 0.002], // midpoint between ear canals (head-local frame origin)
  neckBase: [0, 1.455, -0.028],
  shoulderJoint: [0.178, 1.418, -0.012], // left; mirror for right
  clavicleRoot: [0.022, 1.445, 0.005],
  upperArmLen: 0.305,
  forearmLen: 0.255,
  hipJoint: [0.088, 0.925, 0.0],
  knee: [0.098, 0.505, 0.012],
  ankle: [0.104, 0.085, -0.018],
  ball: [0.110, 0.022, 0.135],
  toeTip: [0.112, 0.012, 0.215],
  waistY: 1.005, // trouser waistband (belt centre)
  hipsY: 0.955
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vec = { sub, add, scale, len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };

/** Rotation of the hanging (straight-down) arm into the bind A-pose for side s (+1 left, -1 right). */
export function armToBind(p, s, shoulder) {
  // canonical arm hangs along -Y from the shoulder joint; rotate about +Z by s*ARM_ABDUCTION
  const a = s * ARM_ABDUCTION;
  const c = Math.cos(a), sn = Math.sin(a);
  const dx = p[0] - shoulder[0], dy = p[1] - shoulder[1];
  return [shoulder[0] + dx * c - dy * sn, shoulder[1] + dx * sn + dy * c, p[2]];
}

/**
 * Canonical (hanging) left arm/hand landmarks, relative to the shoulder joint.
 * Hand frame: -Y distal, -X palmar (palm faces the thigh), +Z radial (thumb side).
 */
export const ARM = {
  elbow: [0.0, -0.305, -0.004],
  wrist: [0.0, -0.560, 0.012],
  // relative to the wrist (canonical hand frame)
  fingers: {
    Index: { mcp: [0.003, -0.094, 0.029], seg: [0.043, 0.025, 0.021], r: [0.0092, 0.0080, 0.0071, 0.0064], splay: 0.06 },
    Middle: { mcp: [0.004, -0.097, 0.009], seg: [0.047, 0.029, 0.023], r: [0.0095, 0.0083, 0.0073, 0.0065], splay: 0.0 },
    Ring: { mcp: [0.003, -0.093, -0.010], seg: [0.044, 0.027, 0.022], r: [0.0089, 0.0078, 0.0069, 0.0062], splay: -0.07 },
    Pinky: { mcp: [0.001, -0.085, -0.027], seg: [0.035, 0.021, 0.019], r: [0.0079, 0.0069, 0.0062, 0.0056], splay: -0.16 }
  },
  thumb: { cmc: [-0.008, -0.028, 0.022], seg: [0.044, 0.033, 0.028], r: [0.0125, 0.0105, 0.0094, 0.0080] },
  // relaxed bind flexion (radians) for MCP, PIP, DIP
  bindFlex: [0.16, 0.26, 0.14]
};

/** Direction of a finger segment chain in the canonical hand frame. */
export function fingerChain(name) {
  const F = ARM.fingers[name];
  const pts = [F.mcp];
  let dir = [0, -1, 0];
  // splay about the palm normal (X axis): rotates distal (-Y) toward +Z (thumb) for positive splay
  const sp = F.splay;
  dir = [0, -Math.cos(sp), Math.sin(sp)];
  let angle = 0;
  for (let i = 0; i < 3; i++) {
    angle += ARM.bindFlex[i];
    // flex toward the palm (-X): rotate the splayed direction about its lateral axis
    const d = [-Math.sin(angle), dir[1] * Math.cos(angle), dir[2] * Math.cos(angle)];
    const prev = pts[pts.length - 1];
    pts.push(add(prev, scale(d, F.seg[i])));
  }
  return pts; // [mcp, pip, dip, tip]
}

export function thumbChain() {
  const T = ARM.thumb;
  // metacarpal points distal-radial-palmar; phalanges continue with gentle flexion toward the index
  const dirs = [
    vec.norm([-0.36, -0.70, 0.62]),
    vec.norm([-0.44, -0.80, 0.42]),
    vec.norm([-0.52, -0.82, 0.24])
  ];
  const pts = [T.cmc];
  for (let i = 0; i < 3; i++) pts.push(add(pts[i], scale(dirs[i], T.seg[i])));
  return pts; // [cmc, mcp, ip, tip]
}

/**
 * Skeleton in world bind space. Each joint: name, parent, head position (world).
 * All bind-pose local rotations are identity; bones are pure translations from their parent.
 */
export function buildSkeletonSpec() {
  const J = [];
  const add_ = (name, parent, pos) => J.push({ name, parent, pos });
  add_('Hips', null, [0, L.hipsY, -0.005]);
  add_('Spine', 'Hips', [0, 1.045, -0.012]);
  add_('Spine1', 'Spine', [0, 1.165, -0.018]);
  add_('Spine2', 'Spine1', [0, 1.290, -0.020]);
  add_('Neck', 'Spine2', L.neckBase);
  add_('Head', 'Neck', [0, 1.578, -0.016]);
  add_('HeadTop_End', 'Head', [0, L.vertex, -0.012]);

  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    const m = (p) => [p[0] * s, p[1], p[2]];
    const sh = m(L.shoulderJoint);
    add_(`${side}Shoulder`, 'Spine2', m(L.clavicleRoot));
    add_(`${side}Arm`, `${side}Shoulder`, sh);
    const toWorld = (rel) => {
      const c = [L.shoulderJoint[0] + rel[0], L.shoulderJoint[1] + rel[1], L.shoulderJoint[2] + rel[2]];
      return m(armToBind(c, 1, L.shoulderJoint));
    };
    const elbow = toWorld(ARM.elbow);
    const wrist = toWorld(ARM.wrist);
    add_(`${side}ForeArm`, `${side}Arm`, elbow);
    add_(`${side}Hand`, `${side}ForeArm`, wrist);
    const handPt = (rel) => toWorld(add(ARM.wrist, rel));
    const th = thumbChain();
    add_(`${side}HandThumb1`, `${side}Hand`, handPt(th[0]));
    add_(`${side}HandThumb2`, `${side}HandThumb1`, handPt(th[1]));
    add_(`${side}HandThumb3`, `${side}HandThumb2`, handPt(th[2]));
    add_(`${side}HandThumb4`, `${side}HandThumb3`, handPt(th[3]));
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const ch = fingerChain(f);
      add_(`${side}Hand${f}1`, `${side}Hand`, handPt(ch[0]));
      add_(`${side}Hand${f}2`, `${side}Hand${f}1`, handPt(ch[1]));
      add_(`${side}Hand${f}3`, `${side}Hand${f}2`, handPt(ch[2]));
      add_(`${side}Hand${f}4`, `${side}Hand${f}3`, handPt(ch[3]));
    }
    add_(`${side}UpLeg`, 'Hips', m(L.hipJoint));
    add_(`${side}Leg`, `${side}UpLeg`, m(L.knee));
    add_(`${side}Foot`, `${side}Leg`, m(L.ankle));
    add_(`${side}ToeBase`, `${side}Foot`, m(L.ball));
    add_(`${side}Toe_End`, `${side}ToeBase`, m(L.toeTip));
  }
  return J;
}

/** World-space hand point for side s from a canonical hand-frame offset relative to the wrist. */
export function handToWorld(rel, s) {
  const c = [L.shoulderJoint[0] + ARM.wrist[0] + rel[0], L.shoulderJoint[1] + ARM.wrist[1] + rel[1], L.shoulderJoint[2] + ARM.wrist[2] + rel[2]];
  const w = armToBind(c, 1, L.shoulderJoint);
  return [w[0] * s, w[1], w[2]];
}
export function armToWorld(rel, s) {
  const c = [L.shoulderJoint[0] + rel[0], L.shoulderJoint[1] + rel[1], L.shoulderJoint[2] + rel[2]];
  const w = armToBind(c, 1, L.shoulderJoint);
  return [w[0] * s, w[1], w[2]];
}

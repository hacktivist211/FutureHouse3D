/**
 * Region-aware skin weights. Distance-only weighting bleeds between neighbouring fingers and between
 * jaw and neck, so each region uses anatomical rules: exclusive finger assignment with blends at the
 * knuckles, wrist/elbow/knee blends along the limb axis, a jaw-line plane for head vs neck, height
 * bands for the spine, and an arm-root blend for the shoulder.
 */
import { L, ARM, fingerChain, thumbChain, armToWorld, vec } from './spec.mjs';
import { smoothstep } from './sdf.mjs';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** Weight accumulator -> top-4 normalised joints/weights. */
class W {
  constructor() { this.m = new Map(); }
  add(name, w) { if (w > 1e-4) this.m.set(name, (this.m.get(name) || 0) + w); return this; }
  finish(jointIndex) {
    const arr = [...this.m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const s = arr.reduce((t, e) => t + e[1], 0) || 1;
    const j = [0, 0, 0, 0], w = [0, 0, 0, 0];
    arr.forEach(([n, v], i) => {
      const id = jointIndex.get(n);
      if (id === undefined) throw new Error('unknown joint ' + n);
      j[i] = id; w[i] = v / s;
    });
    return { j, w };
  }
}

// signed position along a segment, normalised 0..1
function along(p, a, b) {
  const ab = vec.sub(b, a);
  return vec.dot(vec.sub(p, a), ab) / vec.dot(ab, ab);
}
function segDist(p, a, b) {
  const t = clamp01(along(p, a, b));
  const ab = vec.sub(b, a);
  return vec.len(vec.sub(p, vec.add(a, vec.scale(ab, t))));
}

/** Spine bands by height (shared by shirt, collar, buttons). */
function spineWeights(acc, y, scale = 1) {
  const bands = [
    ['Hips', -10, 1.03],
    ['Spine', 1.03, 1.15],
    ['Spine1', 1.15, 1.28],
    ['Spine2', 1.28, 10]
  ];
  const bw = 0.045;
  let tot = 0;
  const ws = bands.map(([n, lo, hi]) => {
    const w = smoothstep(lo - bw, lo + bw, y) * (1 - smoothstep(hi - bw, hi + bw, y));
    tot += w;
    return [n, w];
  });
  for (const [n, w] of ws) acc.add(n, (w / (tot || 1)) * scale);
}

export function headWeights(p, acc) {
  // jaw-line plane: under the chin (front) up to the nape hairline (back)
  const yPlane = 1.505 + (0.06 - p[2]) * 0.4286;
  const wHead = smoothstep(yPlane - 0.012, yPlane + 0.022, p[1]);
  const wSp2 = smoothstep(1.47, 1.415, p[1]) * (1 - wHead);
  acc.add('Head', wHead).add('Spine2', wSp2).add('Neck', Math.max(0, 1 - wHead - wSp2));
}

/** Hand + forearm (canonical-frame point pc for the LEFT side; names prefixed by side). */
export function handWeights(pc, side, acc) {
  const P = (n) => side + n;
  // wrist blend along the hand direction (-Y canonical)
  const sW = -pc[1]; // distance distal of the wrist
  const wHandRegion = smoothstep(-0.016, 0.014, sW);
  acc.add(P('ForeArm'), 1 - wHandRegion);
  if (wHandRegion <= 0) return;

  // nearest digit chain (exclusive), else palm
  const chains = ['Index', 'Middle', 'Ring', 'Pinky'].map((f) => ({ name: f, pts: fingerChain(f), r: ARM.fingers[f].r[0] }));
  chains.push({ name: 'Thumb', pts: thumbChain(), r: ARM.thumb.r[0] });
  let best = null;
  for (const c of chains) {
    let d = Infinity;
    for (let i = 0; i < 3; i++) d = Math.min(d, segDist(pc, c.pts[i], c.pts[i + 1]));
    if (!best || d < best.d) best = { c, d };
  }
  const c = best.c;
  const pts = c.pts;
  const len = [0, 1, 2].map((i) => vec.len(vec.sub(pts[i + 1], pts[i])));
  // arc-length coordinate along the chain (negative before the root joint)
  const t0 = along(pc, pts[0], pts[1]);
  let s;
  if (t0 < 1) s = t0 * len[0];
  else {
    const t1 = along(pc, pts[1], pts[2]);
    if (t1 < 1) s = len[0] + t1 * len[1];
    else s = len[0] + len[1] + along(pc, pts[2], pts[3]) * len[2];
  }
  // how far the point sits from the chain axis relative to the digit radius (palm points are far)
  const onDigit = best.d < c.r * 1.9;
  const rootBlend = c.name === 'Thumb' ? smoothstep(-0.010, 0.012, s) : smoothstep(-0.007, 0.007, s);
  const wDigit = onDigit ? rootBlend : 0;
  acc.add(P('Hand'), wHandRegion * (1 - wDigit));
  if (wDigit <= 0) return;
  const j1 = len[0], j2 = len[0] + len[1];
  const bw = 0.0045;
  const w1 = 1 - smoothstep(j1 - bw, j1 + bw, s);
  const w3 = smoothstep(j2 - bw, j2 + bw, s);
  const w2 = Math.max(0, 1 - w1 - w3);
  const base = wHandRegion * wDigit;
  acc.add(P(`Hand${c.name}1`), base * w1).add(P(`Hand${c.name}2`), base * w2).add(P(`Hand${c.name}3`), base * w3);
}

function armChainWeights(p, s, acc, scale) {
  const side = s > 0 ? 'Left' : 'Right';
  const sh = [L.shoulderJoint[0] * s, L.shoulderJoint[1], L.shoulderJoint[2]];
  const el = armToWorld(ARM.elbow, s);
  const t = along(p, sh, el) * L.upperArmLen; // metres along the upper arm
  const wFore = smoothstep(L.upperArmLen - 0.035, L.upperArmLen + 0.03, t);
  acc.add(`${side}Arm`, scale * (1 - wFore)).add(`${side}ForeArm`, scale * wFore);
}

/** Shirt body/sleeves, collar and buttons. */
export function shirtWeights(p, acc) {
  const s = p[0] >= 0 ? 1 : -1;
  const side = s > 0 ? 'Left' : 'Right';
  const sh = [L.shoulderJoint[0] * s, L.shoulderJoint[1], L.shoulderJoint[2]];
  const el = armToWorld(ARM.elbow, s);
  const dir = vec.norm(vec.sub(el, sh));
  const tArm = vec.dot(vec.sub(p, sh), dir); // >0 toward the elbow
  // radial distance from the arm axis (sleeve vs torso discrimination)
  const radial = vec.len(vec.sub(vec.sub(p, sh), vec.scale(dir, tArm)));
  const wArm = smoothstep(-0.025, 0.085, tArm) * (radial < 0.09 ? 1 : smoothstep(0.18, 0.09, radial));
  if (wArm > 0) armChainWeights(p, s, acc, wArm);
  const rest = 1 - wArm;
  // Smooth clavicle transition without harsh back creases
  const wSh = smoothstep(0.06, 0.16, Math.abs(p[0])) * smoothstep(1.31, 1.42, p[1]) * rest;
  acc.add(`${side}Shoulder`, wSh);
  spineWeights(acc, p[1], rest - wSh);
}

export function collarWeights(p, acc) {
  acc.add('Neck', 0.35).add('Spine2', 0.65);
}

export function trouserWeights(p, acc) {
  const sL = smoothstep(-0.022, 0.022, p[0]);
  let wLegTotal = 0;
  for (const [side, s, sw] of [['Left', 1, sL], ['Right', -1, 1 - sL]]) {
    if (sw <= 0) continue;
    const hip = [L.hipJoint[0] * s, L.hipJoint[1], L.hipJoint[2]];
    const knee = [L.knee[0] * s, L.knee[1], L.knee[2]];
    const tDown = hip[1] - p[1]; // metres below the hip joint
    // pelvis region: above the hip joint at the sides, higher at the back (seat)
    const wLeg = smoothstep(-0.015, 0.085, tDown + 0.02 * smoothstep(0.0, 0.08, Math.abs(p[0])));
    const wShin = smoothstep(hip[1] - knee[1] - 0.035, hip[1] - knee[1] + 0.035, tDown);
    acc.add(`${side}UpLeg`, sw * wLeg * (1 - wShin)).add(`${side}Leg`, sw * wLeg * wShin);
    wLegTotal += sw * wLeg;
  }
  acc.add('Hips', Math.max(0, 1 - wLegTotal));
}

export function shoeWeights(p, side, acc) {
  const s = side === 'Left' ? 1 : -1;
  const wToe = smoothstep(L.ball[2] - 0.022, L.ball[2] + 0.018, p[2]);
  acc.add(`${side}Foot`, 1 - wToe).add(`${side}ToeBase`, wToe);
  void s;
}

export { W };

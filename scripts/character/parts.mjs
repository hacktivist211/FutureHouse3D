/**
 * Anatomical / garment sculpts for the guide. All coordinates derive from spec.mjs.
 * Each function returns an SDF shape in WORLD bind space.
 */
import {
  sphere, ellipsoid, roundCone, capsule, roundBox, plane, union, subtract, intersect,
  offset, shell, displace, transform, smin, smax, noise3, fbm, smoothstep
} from './sdf.mjs';
import { L, ARM, fingerChain, thumbChain, handToWorld, armToWorld, vec } from './spec.mjs';

const H = L.headOrigin;
const h = (p) => [p[0] + H[0], p[1] + H[1], p[2] + H[2]]; // head-local -> world
const mirror = (p) => [-p[0], p[1], p[2]];
const both = (fn) => [fn(1), fn(-1)];

// ======================================================================= HEAD + NECK (skin)
export const EYE = { r: 0.0118, centerL: h([0.0315, 0.0, 0.0655]) };

export function headShape() {
  const cranium = union(0.03,
    ellipsoid(h([0, 0.022, -0.014]), [0.0745, 0.094, 0.097]),
    ellipsoid(h([0, 0.046, 0.036]), [0.061, 0.050, 0.046])
  );
  const faceMass = ellipsoid(h([0, -0.034, 0.038]), [0.060, 0.062, 0.052]);
  const buccal = both((s) => ellipsoid(h([0.043 * s, -0.050, 0.047]), [0.024, 0.030, 0.026]));
  const cheeks = both((s) => ellipsoid(h([0.044 * s, -0.014, 0.048]), [0.016, 0.010, 0.016], [0, 0.32 * s, 0]));
  const jaw = both((s) => union(0.014,
    roundCone(h([0.055 * s, -0.022, -0.020]), h([0.052 * s, -0.070, -0.008]), 0.011, 0.012),
    roundCone(h([0.052 * s, -0.070, -0.008]), h([0.018 * s, -0.102, 0.064]), 0.012, 0.012)
  ));
  const chin = ellipsoid(h([0, -0.103, 0.074]), [0.023, 0.017, 0.016]);
  const muzzle = ellipsoid(h([0, -0.068, 0.072]), [0.034, 0.030, 0.026]);
  const brow = ellipsoid(h([0, 0.0205, 0.0795]), [0.052, 0.0105, 0.0135]);

  const noseBridge = roundCone(h([0, 0.008, 0.0862]), h([0, -0.030, 0.1075]), 0.0058, 0.0078);
  const noseTip = ellipsoid(h([0, -0.0365, 0.1088]), [0.0092, 0.0086, 0.0086]);
  const alae = both((s) => ellipsoid(h([0.0112 * s, -0.0425, 0.0985]), [0.0068, 0.0062, 0.0078]));
  const nose = union(0.0065, noseBridge, noseTip, ...alae);

  const upperLip = ellipsoid(h([0, -0.0703, 0.0942]), [0.0205, 0.0046, 0.0062]);
  const lowerLip = ellipsoid(h([0, -0.0818, 0.0928]), [0.0182, 0.0054, 0.0064]);

  const lids = both((s) => sphere(h([0.0315 * s, 0.0005, 0.0660]), 0.0128));
  const ears = both((s) => subtract(0.002,
    ellipsoid(h([0.0715 * s, -0.004, -0.012]), [0.0095, 0.0300, 0.0180], [0, -0.28 * s, 0.10 * s]),
    ellipsoid(h([0.0790 * s, -0.008, -0.009]), [0.0055, 0.0130, 0.0095], [0, -0.28 * s, 0.10 * s])
  ));

  const neck = union(0.02,
    roundCone(h([0, -0.062, -0.028]), h([0, -0.215, -0.028]), 0.0495, 0.0565),
    ellipsoid(h([0, -0.118, 0.028]), [0.0085, 0.0105, 0.0085]),
    ...both((s) => capsule(h([0.024 * s, -0.195, -0.026]), h([0.082 * s, -0.232, -0.022]), 0.022))
  );

  let head = union(0.026, cranium, faceMass);
  head = union(0.022, head, ...buccal);
  head = union(0.022, head, ...cheeks, chin, brow);
  head = union(0.022, head, ...jaw);
  head = union(0.02, head, muzzle);
  head = union(0.022, head, neck);
  head = union(0.006, head, nose);
  head = union(0.0065, head, upperLip, lowerLip);
  head = union(0.003, head, ...lids);
  head = union(0.004, head, ...ears);

  const orbits = both((s) => ellipsoid(h([0.032 * s, 0.002, 0.0835]), [0.0195, 0.0122, 0.0105]));
  head = subtract(0.007, head, ...orbits);
  head = union(0.0025, head, ...lids);
  const openings = both((s) => ellipsoid(h([0.0315 * s, -0.0006, 0.0795]), [0.0148, 0.0049, 0.0085], [0, 0, -0.07 * s]));
  head = subtract(0.0009, head, ...openings);
  const crease = both((s) => ellipsoid(h([0.0315 * s, 0.0080, 0.0822]), [0.0135, 0.0009, 0.0040], [0, 0, -0.05 * s]));
  head = subtract(0.0012, head, ...crease);
  head = subtract(0.0012, head, ellipsoid(h([0, -0.0762, 0.1010]), [0.0208, 0.0007, 0.0052]));
  head = subtract(0.0015, head, ...both((s) => ellipsoid(h([0.0060 * s, -0.0470, 0.1015]), [0.0030, 0.0019, 0.0038])));
  head = subtract(0.002, head, ellipsoid(h([0, -0.0585, 0.1010]), [0.0026, 0.0068, 0.0014]));

  return intersect(0.002, head, plane(h([0, -0.255, 0]), [0, -1, 0.15]));
}

/** Eyebrows: a thin layer 0.9 mm above the skin inside a soft arched band (clean edges, no triangle cuts). */
export function browShape(head) {
  const lift = offset(head, 0.0009);
  const band = {
    f: (x, y, z) => {
      const q = [x - H[0], y - H[1], z - H[2]];
      const ax = Math.abs(q[0]);
      const t = Math.min(1, Math.max(0, (ax - 0.009) / 0.045));
      const cy = 0.0215 + 0.0075 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - 0.004 * t;
      const hh = 0.0040 * (1 - 0.55 * t) + 0.0012;
      const strands = 0.00035 * Math.sin(q[0] * 2400 + q[1] * 900);
      return Math.max(Math.abs(q[1] - cy) - hh + strands, 0.009 - ax, ax - 0.054, 0.055 - q[2]);
    },
    bb: [H[0] - 0.06, H[1] + 0.005, H[2] + 0.05, H[0] + 0.06, H[1] + 0.04, H[2] + 0.1]
  };
  return intersect(0.0006, lift, band);
}

/** Facial colour regions (head-local) used for vertex colours. Returns weights 0..1. */
export function faceRegions(p) {
  const q = [p[0] - H[0], p[1] - H[1], p[2] - H[2]];
  const ax = Math.abs(q[0]);
  const lipU = Math.hypot(q[0] / 0.025, (q[1] + 0.0700) / 0.0072, (q[2] - 0.098) / 0.012);
  const lipL = Math.hypot(q[0] / 0.022, (q[1] + 0.0832) / 0.0078, (q[2] - 0.096) / 0.012);
  const lips = 1 - smoothstep(0.85, 1.12, Math.min(lipU, lipL));
  const cheek = 1 - smoothstep(0.4, 1.0, Math.hypot((ax - 0.045) / 0.025, (q[1] + 0.03) / 0.022, (q[2] - 0.06) / 0.03));
  // stubble: jaw, chin, upper lip, below sideburns (front lower face only)
  const beardZone = smoothstep(-0.03, -0.045, q[1]) * smoothstep(0.0, 0.03, q[2]) * (1 - smoothstep(-0.13, -0.14, q[1]));
  const upperLipZone = (1 - smoothstep(0.004, 0.012, Math.abs(q[1] + 0.059))) * (1 - smoothstep(0.022, 0.03, ax)) * smoothstep(0.085, 0.095, q[2]);
  const stubble = Math.max(beardZone, upperLipZone) * (1 - lips);
  // lid margins + inner nostril darkening
  let lidLine = 0;
  for (const s of [1, -1]) {
    const e = Math.hypot((q[0] - 0.0315 * s) / 0.0152, (q[1] - 0.0004) / 0.0058, 0);
    lidLine = Math.max(lidLine, (1 - smoothstep(0.85, 1.15, e)) * smoothstep(0.075, 0.082, q[2]));
  }
  const nostril = 1 - smoothstep(0.0, 0.004, Math.min(
    Math.hypot(q[0] - 0.0066, q[1] + 0.0482, q[2] - 0.103), Math.hypot(q[0] + 0.0066, q[1] + 0.0482, q[2] - 0.103)) - 0.002);
  const mouthLine = (1 - smoothstep(0.0006, 0.0022, Math.abs(q[1] + 0.0762))) * (1 - smoothstep(0.018, 0.023, ax)) * smoothstep(0.085, 0.092, q[2]);
  return { lips, cheek, stubble, lidLine, nostril, mouthLine };
}

/** Eyebrow mask (head-local): true where the brow hair material applies. */
export function isBrow(p) {
  const q = [p[0] - H[0], p[1] - H[1], p[2] - H[2]];
  const ax = Math.abs(q[0]);
  if (ax < 0.009 || ax > 0.054 || q[2] < 0.06) return false;
  const t = (ax - 0.009) / 0.045; // 0 inner .. 1 outer
  const centerY = 0.0215 + 0.0075 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - 0.004 * t;
  const halfH = 0.0042 * (1 - 0.55 * t) + 0.0012;
  return Math.abs(q[1] - centerY) < halfH;
}

// ======================================================================= HAIR
export function hairShape() {
  const base = union(0.03,
    ellipsoid(h([0, 0.024, -0.014]), [0.0745, 0.094, 0.097]),
    ellipsoid(h([0, 0.046, 0.036]), [0.061, 0.050, 0.046])
  );
  // thickness: fuller on top, smooth even coverage down to the nape
  const thick = (x, y, z) => {
    const q = [x - H[0], y - H[1], z - H[2]];
    const top = smoothstep(0.015, 0.09, q[1]);
    const t = 0.0056 + 0.0070 * top + 0.0022 * smoothstep(0.0, 0.08, q[2]) * top;
    // side part at x = +0.025 (character's left): slight dip
    const part = 0.0032 * Math.exp(-Math.pow((q[0] - 0.026) / 0.004, 2)) * smoothstep(0.03, 0.08, q[2]) * top;
    const strands = 0.0003 * Math.sin(q[0] * 1400 + q[2] * 160 + 1.3 * noise3(x * 120, y * 120, z * 120)) * (0.4 + 0.6 * top);
    const clumps = 0.0006 * fbm(x * 90, y * 90, z * 90, 2);
    return t - part + strands + clumps;
  };
  const cap = { f: (x, y, z) => base.f(x, y, z) - thick(x, y, z), bb: base.bb.map((v, i) => v + (i < 3 ? -0.02 : 0.02)) };
  // continuous C1 hairline curve around forehead, sideburns, ears, and nape
  const mask = {
    f: (x, y, z) => {
      const q = [x - H[0], y - H[1], z - H[2]];
      const ax = Math.abs(q[0]);
      const frontW = smoothstep(0.015, 0.045, q[2]);
      const backW = smoothstep(-0.015, -0.065, q[2]);
      const frontY = 0.056 - 0.012 * smoothstep(0.02, 0.058, ax);
      const sideY = 0.032 - 0.048 * smoothstep(0.048, 0.068, ax);
      const napeY = -0.072 + 0.012 * smoothstep(0.03, 0.065, ax);
      const lineY = frontW * frontY + (1 - frontW) * ((1 - backW) * sideY + backW * napeY);
      const ear = Math.hypot((ax - 0.072) / 0.017, (q[1] + 0.006) / 0.034, (q[2] + 0.012) / 0.024) - 1;
      const above = lineY - q[1];
      return Math.max(above, -ear * 0.02);
    },
    bb: [-1, -1, -1, 1, 3, 1], unbounded: true
  };
  return intersect(0.004, cap, mask);
}

// ======================================================================= EYES (separate meshes)
/** UV-sphere eyeball with rings aligned to pupil/iris/limbus so vertex colours draw crisp circles. */
export function eyeballMesh(s) {
  const c = s > 0 ? EYE.centerL : mirror(EYE.centerL);
  const r = EYE.r;
  // polar angles (from +Z) at which rings are placed (radians)
  const ringAngles = [];
  const add = (a) => ringAngles.push(a);
  for (let a = 0; a <= 0.19; a += 0.019) add(a); // pupil (≈ Ø4 mm)
  for (let a = 0.205; a <= 0.50; a += 0.022) add(a); // iris
  add(0.515); add(0.535); add(0.56);
  for (let a = 0.62; a <= Math.PI; a += 0.12) add(a);
  const segs = 64;
  const pos = [], nor = [], col = [], idx = [];
  const sclera = [0.86, 0.83, 0.79];
  for (let ri = 0; ri < ringAngles.length; ri++) {
    const th = ringAngles[ri];
    for (let k = 0; k < segs; k++) {
      const ph = (k / segs) * Math.PI * 2;
      // gaze slightly downward-forward is natural; eyes look straight +Z
      const n = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
      // corneal bulge over the iris
      const bulge = th < 0.56 ? 0.0009 * Math.cos(th / 0.56 * Math.PI * 0.5) : 0;
      pos.push(c[0] + n[0] * (r + bulge), c[1] + n[1] * (r + bulge), c[2] + n[2] * (r + bulge));
      nor.push(...n);
      let rgb;
      if (th < 0.19) rgb = [0.012, 0.010, 0.010];
      else if (th < 0.50) {
        const t = (th - 0.19) / 0.31;
        const streak = 0.5 + 0.5 * Math.sin(ph * 37 + Math.sin(ph * 11) * 3);
        const base = [0.115, 0.058, 0.026];
        const light = [0.24, 0.14, 0.06];
        const m = 0.25 + 0.45 * streak * (1 - t * 0.7);
        rgb = base.map((v, i) => v + (light[i] - v) * m);
        if (t > 0.82) rgb = rgb.map((v) => v * 0.55); // darker outer iris
      } else if (th < 0.56) rgb = [0.05, 0.035, 0.03]; // limbal ring
      else {
        const vein = th > 0.9 ? 0.03 * Math.max(0, Math.sin(ph * 9) - 0.6) : 0;
        rgb = [sclera[0] + vein * 2, sclera[1] - vein, sclera[2] - vein];
      }
      col.push(...rgb);
    }
  }
  for (let ri = 0; ri < ringAngles.length - 1; ri++) {
    for (let k = 0; k < segs; k++) {
      const a = ri * segs + k, b = ri * segs + ((k + 1) % segs), c2 = (ri + 1) * segs + k, d = (ri + 1) * segs + ((k + 1) % segs);
      idx.push(a, c2, b, b, c2, d);
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), colors: new Float32Array(col), indices: new Uint32Array(idx) };
}

// ======================================================================= HAND + FOREARM (skin), left side
export function handShape() {
  // Built in the canonical hanging frame relative to the wrist, then mapped to world bind space.
  const W = [0, 0, 0];
  const parts = [];
  // forearm (inside the sleeve from mid-forearm) -> wrist; elliptical section via two cones
  const fa = (rel) => [rel[0], rel[1], rel[2]];
  parts.push(roundCone(fa([0.001, 0.13, -0.010]), fa([0.0, 0.010, 0.0]), 0.034, 0.025));
  parts.push(roundCone(fa([0.002, 0.10, -0.002]), fa([0.0, 0.005, 0.006]), 0.028, 0.022));
  // palm: rounded box + thenar & hypothenar eminences + knuckle row
  const palm = roundBox([0.0, -0.052, 0.002], [0.0125, 0.045, 0.039], 0.0115);
  const thenar = ellipsoid([-0.010, -0.038, 0.021], [0.0125, 0.028, 0.017], [0, 0, 0.25]);
  const hypothenar = ellipsoid([-0.0075, -0.055, -0.025], [0.0095, 0.031, 0.012]);
  const knuckles = ['Index', 'Middle', 'Ring', 'Pinky'].map((f) => sphere([ARM.fingers[f].mcp[0] + 0.004, ARM.fingers[f].mcp[1] + 0.004, ARM.fingers[f].mcp[2]], ARM.fingers[f].r[0] * 1.02));
  const wristPad = ellipsoid([-0.004, -0.006, 0.002], [0.017, 0.016, 0.026]);
  let hand = union(0.012, palm, thenar, hypothenar, wristPad);
  hand = union(0.006, hand, ...knuckles);
  hand = union(0.02, hand, ...parts);

  const fingers = [];
  for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
    const F = ARM.fingers[f];
    const ch = fingerChain(f);
    const segs = [];
    for (let i = 0; i < 3; i++) segs.push(roundCone(ch[i], ch[i + 1], F.r[i], F.r[i + 1]));
    // finger pads: slight palmar bulge on distal segment
    const tipDir = vec.norm(vec.sub(ch[3], ch[2]));
    const pad = sphere(vec.add(vec.add(ch[2], vec.scale(tipDir, F.seg[2] * 0.55)), [-0.0016, 0, 0]), F.r[3] * 1.02);
    fingers.push(union(0.0025, ...segs, pad));
  }
  const tc = thumbChain();
  const T = ARM.thumb;
  const thumb = union(0.004,
    roundCone(tc[0], tc[1], T.r[0], T.r[1]),
    roundCone(tc[1], tc[2], T.r[1], T.r[2]),
    roundCone(tc[2], tc[3], T.r[2], T.r[3])
  );
  // fingers blend into the palm only near their roots; keep inter-finger gaps sharp
  hand = union(0.0055, hand, ...fingers);
  hand = union(0.012, hand, thumb);
  // map canonical (wrist-relative) to world: left side
  const fn = (x, y, z) => hand.f(x, y, z);
  return { local: { f: fn, bb: hand.bb }, toWorld: (p) => handToWorld(p, 1) };
}

/** Nail mask in canonical hand frame (dorsal distal phalanx). */
export function nailWeight(pLocal) {
  let w = 0;
  const chains = ['Index', 'Middle', 'Ring', 'Pinky'].map((f) => [fingerChain(f), ARM.fingers[f].r[3]]);
  chains.push([thumbChain(), ARM.thumb.r[3]]);
  for (const [ch, r] of chains) {
    const a = ch[2], b = ch[3];
    const ab = vec.sub(b, a);
    const t = vec.dot(vec.sub(pLocal, a), ab) / vec.dot(ab, ab);
    if (t < 0.38 || t > 1.08) continue;
    const proj = vec.add(a, vec.scale(ab, t));
    const d = vec.sub(pLocal, proj);
    // dorsal = +X in canonical frame (thumb: rotated, approximate with radial-dorsal blend)
    const dl = vec.len(d);
    if (dl > r * 1.5) continue;
    const dorsal = d[0] / (dl || 1);
    w = Math.max(w, smoothstep(0.35, 0.65, dorsal) * smoothstep(0.38, 0.5, t));
  }
  return w;
}

// ======================================================================= CLOTHED BODY VOLUMES
function torsoVolume(ease) {
  const e = ease;
  return union(0.045,
    ellipsoid([0, 1.285, -0.012], [0.152 + e, 0.150 + e, 0.110 + e]), // chest / ribcage
    ellipsoid([0, 1.330, 0.018], [0.140 + e, 0.085 + e, 0.090 + e]), // pectorals
    ellipsoid([0, 1.120, -0.002], [0.146 + e, 0.135 + e, 0.103 + e]), // abdomen
    ellipsoid([0, 0.995, -0.010], [0.148 + e, 0.080 + e, 0.096 + e]), // pelvis top (tucked shirt)
    roundCone([0, 1.35, -0.028], [0, 1.460, -0.028], 0.088 + e, 0.066 + e), // upper back/neck base
    ...both((s) => capsule([0.042 * s, 1.430, -0.028], [0.150 * s, 1.404, -0.018], 0.044 + e)), // shoulders/trapezius
    ...both((s) => ellipsoid([0.160 * s, 1.384, -0.004], [0.042 + e, 0.052 + e, 0.044 + e])) // smooth deltoid cap
  );
}

function armVolume(s, ease, cuffEase) {
  const sh = [L.shoulderJoint[0] * s, L.shoulderJoint[1], L.shoulderJoint[2]];
  const elbow = armToWorld(ARM.elbow, s);
  const wrist = armToWorld(ARM.wrist, s);
  const cuffPt = armToWorld([ARM.wrist[0], ARM.wrist[1] + 0.022, ARM.wrist[2]], s);
  return union(0.03,
    roundCone(sh, elbow, 0.046 + ease, 0.040 + ease),
    roundCone(elbow, cuffPt, 0.042 + ease, 0.030 + cuffEase),
    roundCone(cuffPt, wrist, 0.030 + cuffEase, 0.029 + cuffEase)
  );
}

/** Long-sleeved, tucked smart shirt with folds, placket, yoke seam. */
export function shirtShape() {
  const ease = 0.008;
  const body = union(0.045, torsoVolume(ease), armVolume(1, 0.010, 0.004), armVolume(-1, 0.010, 0.004));
  const folds = (x, y, z) => {
    let d = 0;
    // blousing just above the belt
    const bl = smoothstep(1.10, 1.03, y) * smoothstep(0.98, 1.02, y);
    d -= bl * 0.0028 * (0.6 + 0.4 * Math.sin(x * 55 + 1.7 * noise3(x * 20, y * 30, z * 20)));
    // gentle vertical drape folds on front/back panels
    d -= 0.0012 * fbm(x * 18, y * 6, z * 18, 2);
    // sleeve: elbow ring folds & forearm bunching
    for (const s of [1, -1]) {
      const elbow = armToWorld(ARM.elbow, s);
      const de = Math.hypot(x - elbow[0], y - elbow[1], z - elbow[2]);
      const wrist = armToWorld(ARM.wrist, s);
      const dw = Math.hypot(x - wrist[0], y - wrist[1], z - wrist[2]);
      d -= 0.0022 * smoothstep(0.09, 0.0, de) * Math.sin(de * 160);
      d -= 0.0018 * smoothstep(0.10, 0.03, dw) * Math.sin(dw * 140 + noise3(x * 40, y * 40, z * 40));
    }
    return d;
  };
  let shirt = displace(body, folds, 0.006);
  // placket: raised strip down the centre front
  const placket = roundBox([0, 1.205, 0.120], [0.0155, 0.245, 0.02], 0.004);
  const preP = shirt;
  shirt = { f: (x, y, z) => { const d = preP.f(x, y, z); return z > 0.06 && Math.abs(x) < 0.03 ? smin(d, Math.max(d - 0.0016, placket.f(x, y, z)), 0.002) : d; }, bb: preP.bb };
  // yoke & side seams: thin grooves
  const seams = (x, y, z) => {
    let g = 0;
    if (z < 0) g += 0.0008 * (1 - smoothstep(0.0, 0.0025, Math.abs(y - 1.395 + 0.25 * x * x)));
    g += 0.0007 * (1 - smoothstep(0.0, 0.002, Math.abs(z + 0.012))) * smoothstep(0.12, 0.14, Math.abs(x));
    return g;
  };
  shirt = displace(shirt, seams, 0.001);
  // open at neck (collar is separate), tucked at bottom, cuffs at wrists
  const neckHole = roundCone([0, 1.41, -0.022], [0, 1.60, -0.032], 0.062, 0.060);
  shirt = subtract(0.003, shirt, neckHole);
  shirt = intersect(0.002, shirt, plane([0, 0.975, 0], [0, -1, 0]));
  for (const s of [1, -1]) {
    const w = armToWorld(ARM.wrist, s);
    const c = armToWorld([ARM.wrist[0], ARM.wrist[1] + 0.008, ARM.wrist[2]], s);
    const dir = vec.norm(vec.sub(w, c));
    shirt = intersect(0.0015, shirt, plane(c, dir));
  }
  return shirt;
}

/** Shirt collar: a shaped band standing around the neck with flat spread points lying smoothly on the chest. */
export function collarShape() {
  const neckAxisA = [0, 1.40, -0.022], neckAxisB = [0, 1.57, -0.034];
  const band = roundCone(neckAxisA, neckAxisB, 0.0715, 0.0675);
  // collar band height: higher at back, dips at front
  const slab = { f: (x, y, z) => { const top = 1.495 + 0.018 * smoothstep(0.06, -0.06, z) - 0.008 * smoothstep(0.03, 0.08, z); const bot = 1.434 + 0.018 * smoothstep(0.04, -0.06, z); return Math.max(y - top, bot - y); }, bb: [-1, -1, -1, 1, 3, 1], unbounded: true };
  let collar = intersect(0.002, shell(band, 0.0042), slab);
  // front opening (top button open): remove a narrow V at the centre front
  collar = subtract(0.002, collar, roundBox([0, 1.47, 0.085], [0.012, 0.06, 0.03], 0.004, [0, 0, 0]));
  // collar points tucked closely against the chest
  const leaves = both((s) => roundBox([0.038 * s, 1.448, 0.064], [0.026, 0.0025, 0.020], 0.002, [1.22, 0.42 * s, -0.25 * s]));
  return union(0.003, collar, ...leaves);
}

/** Trousers: pelvis + legs, front creases, waistband top, hem breaking on the shoe. */
export function trouserShape() {
  const legs = both((s) => {
    const hip = [L.hipJoint[0] * s, L.hipJoint[1], L.hipJoint[2]];
    const knee = [L.knee[0] * s, L.knee[1], L.knee[2]];
    const hem = [L.ankle[0] * s, 0.06, L.ankle[2] + 0.012];
    return union(0.04,
      roundCone([hip[0] * 1.05, hip[1] + 0.01, hip[2] - 0.005], knee, 0.098, 0.064),
      roundCone(knee, hem, 0.064, 0.058)
    );
  });
  const pelvis = union(0.05,
    ellipsoid([0, 0.985, -0.008], [0.172, 0.097, 0.119]),
    ellipsoid([0, 0.900, -0.040], [0.160, 0.085, 0.105]), // seat
    ...both((s) => ellipsoid([0.070 * s, 0.880, -0.055], [0.080, 0.085, 0.075])) // gluteals
  );
  let tr = union(0.06, pelvis, ...legs);
  const detail = (x, y, z) => {
    let d = 0;
    // pressed front creases
    for (const s of [1, -1]) {
      const cx = L.knee[0] * s;
      const crease = (1 - smoothstep(0.0, 0.006, Math.abs(x - cx))) * smoothstep(0.0, 0.02, z) * smoothstep(0.88, 0.80, y);
      d -= 0.0012 * crease;
      // knee & ankle soft folds
      d -= 0.0016 * smoothstep(0.08, 0.0, Math.abs(y - 0.48)) * (0.5 + 0.5 * Math.sin(y * 120 + x * 40)) * smoothstep(-0.02, 0.03, z);
      d -= 0.0022 * smoothstep(0.16, 0.07, y) * (0.5 + 0.5 * Math.sin(y * 150 + noise3(x * 50, y * 50, z * 50) * 2));
    }
    d -= 0.0008 * fbm(x * 15, y * 5, z * 15, 2);
    // side seam + slanted pocket openings
    d += 0.0007 * (1 - smoothstep(0.0, 0.0018, Math.abs(z + 0.005))) * smoothstep(0.08, 0.10, Math.abs(x));
    const pk = Math.abs((Math.abs(x) - 0.135) + (y - 0.96) * 0.45);
    d += 0.0010 * (1 - smoothstep(0.0, 0.0015, pk)) * smoothstep(0.86, 0.88, y) * smoothstep(1.0, 0.98, y) * smoothstep(0.0, 0.03, z);
    // fly placket line
    d += 0.0006 * (1 - smoothstep(0.0, 0.0012, Math.abs(x - 0.012))) * smoothstep(0.86, 0.88, y) * smoothstep(0.06, 0.08, z);
    return d;
  };
  tr = displace(tr, detail, 0.004);
  tr = intersect(0.002, tr, plane([0, L.waistY + 0.012, 0], [0, 1, 0]));
  // hem: slightly lower at the back
  tr = intersect(0.002, tr, { f: (x, y, z) => (0.052 + 0.018 * smoothstep(-0.05, 0.08, z)) - y, bb: [-1, -1, -1, 1, 3, 1], unbounded: true });
  return tr;
}

export function beltShape() {
  const band = { f: (x, y, z) => { const e = Math.hypot(x / 0.176, (z + 0.008) / 0.121) - 1; return Math.max(Math.abs(e * 0.15) - 0.0025, Math.abs(y - L.waistY) - 0.0165); }, bb: [-0.2, L.waistY - 0.02, -0.15, 0.2, L.waistY + 0.02, 0.15] };
  const buckle = subtract(0.001,
    roundBox([0.0, L.waistY, 0.118], [0.022, 0.0175, 0.003], 0.0025),
    roundBox([0.0, L.waistY, 0.122], [0.016, 0.0115, 0.004], 0.0015)
  );
  return { band, buckle };
}

/** Derby shoe for the LEFT foot, built around the ankle/ball landmarks. */
export function shoeShape() {
  const A = L.ankle, Bl = L.ball;
  const sole = roundBox([A[0] + 0.002, 0.0105, 0.072], [0.041, 0.0105, 0.150], 0.012, [0, 0.03, 0]);
  const toeBox = ellipsoid([Bl[0] + 0.002, 0.036, 0.158], [0.043, 0.031, 0.075], [0, 0.03, 0]);
  const vamp = roundCone([A[0], 0.082, A[2] + 0.012], [Bl[0], 0.047, 0.110], 0.045, 0.042);
  const heel = ellipsoid([A[0], 0.058, -0.040], [0.042, 0.058, 0.050]);
  let upper = union(0.03, toeBox, vamp, heel);
  upper = intersect(0.004, upper, plane([0, 0.105, 0], [0, 1, -0.22]));
  upper = intersect(0.003, upper, plane([0, 0.012, 0], [0, -1, 0]));
  upper = displace(upper, (x, y, z) => 0.0008 * (1 - smoothstep(0.0, 0.0016, Math.abs(x - A[0]))) * smoothstep(0.03, 0.05, z) * smoothstep(0.11, 0.09, z), 0.001);
  // sole = upper footprint grown 3 mm, 21 mm deep (welt + heel)
  const welt = intersect(0.002, offset(upper, 0.003), { f: (x, y, z) => Math.max(y - 0.021, -y), bb: [-1, -0.01, -1, 1, 0.03, 1] });
  const shoe = union(0.0025, upper, welt);
  void sole;
  return { shoe, soleTopY: 0.019 };
}

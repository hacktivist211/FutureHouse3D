/**
 * Minimal signed-distance-field sculpting kit used to build the guide character.
 *
 * Every shape is { f(x,y,z) -> signed distance (m), bb: [minX,minY,minZ,maxX,maxY,maxZ] }.
 * Bounding boxes let unions skip exact evaluation of far-away primitives, which keeps
 * millimetre-resolution polygonisation of a whole head/hand practical in plain Node.
 */

const sq = (v) => v * v;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Polynomial smooth minimum (k = blend radius in metres). */
export function smin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
  return mix(b, a, h) - k * h * (1 - h);
}
export function smax(a, b, k) {
  return -smin(-a, -b, k);
}

function bbDist(bb, x, y, z) {
  const dx = Math.max(bb[0] - x, 0, x - bb[3]);
  const dy = Math.max(bb[1] - y, 0, y - bb[4]);
  const dz = Math.max(bb[2] - z, 0, z - bb[5]);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
const grow = (bb, m) => [bb[0] - m, bb[1] - m, bb[2] - m, bb[3] + m, bb[4] + m, bb[5] + m];

// ------------------------------------------------------------------ rotations (3x3, row-major)
export function rotMat(rx = 0, ry = 0, rz = 0) {
  // R = Rz * Ry * Rx  (applied to column vectors)
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx
  ];
}
export const mulMV = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
];
export const transpose = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

// ------------------------------------------------------------------ primitives
export function sphere(c, r) {
  const [cx, cy, cz] = c;
  return { f: (x, y, z) => Math.sqrt(sq(x - cx) + sq(y - cy) + sq(z - cz)) - r, bb: [cx - r, cy - r, cz - r, cx + r, cy + r, cz + r] };
}

/** Ellipsoid (iq's bound-corrected approximation), optional rotation [rx,ry,rz]. */
export function ellipsoid(c, rad, rot = null) {
  const [cx, cy, cz] = c;
  const [a, b, d] = rad;
  const Rt = rot ? transpose(rotMat(...rot)) : null;
  const mr = Math.max(a, b, d);
  return {
    f: (x, y, z) => {
      let px = x - cx, py = y - cy, pz = z - cz;
      if (Rt) { const q = mulMV(Rt, [px, py, pz]); px = q[0]; py = q[1]; pz = q[2]; }
      const k0 = Math.sqrt(sq(px / a) + sq(py / b) + sq(pz / d));
      const k1 = Math.sqrt(sq(px / (a * a)) + sq(py / (b * b)) + sq(pz / (d * d)));
      return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b, d);
    },
    bb: [cx - mr, cy - mr, cz - mr, cx + mr, cy + mr, cz + mr]
  };
}

/** Round cone between points a and b with radii ra, rb (capsule when equal). */
export function roundCone(a, b, ra, rb) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const mr = Math.max(ra, rb);
  return {
    f: (x, y, z) => {
      const pax = x - a[0], pay = y - a[1], paz = z - a[2];
      const yv = pax * bax + pay * bay + paz * baz;
      const zv = yv - l2;
      const cx = pax * l2 - bax * yv, cy = pay * l2 - bay * yv, cz = paz * l2 - baz * yv;
      const x2 = cx * cx + cy * cy + cz * cz;
      const y2 = yv * yv * l2;
      const z2 = zv * zv * l2;
      const k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
      if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
      return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - ra;
    },
    bb: [
      Math.min(a[0], b[0]) - mr, Math.min(a[1], b[1]) - mr, Math.min(a[2], b[2]) - mr,
      Math.max(a[0], b[0]) + mr, Math.max(a[1], b[1]) + mr, Math.max(a[2], b[2]) + mr
    ]
  };
}
export const capsule = (a, b, r) => roundCone(a, b, r, r);

/** Rounded box: centre c, half extents h, corner radius r, optional rotation. */
export function roundBox(c, h, r, rot = null) {
  const Rt = rot ? transpose(rotMat(...rot)) : null;
  const m = Math.hypot(h[0], h[1], h[2]) + r;
  return {
    f: (x, y, z) => {
      let px = x - c[0], py = y - c[1], pz = z - c[2];
      if (Rt) { const q = mulMV(Rt, [px, py, pz]); px = q[0]; py = q[1]; pz = q[2]; }
      const qx = Math.abs(px) - h[0] + r, qy = Math.abs(py) - h[1] + r, qz = Math.abs(pz) - h[2] + r;
      const o = Math.sqrt(sq(Math.max(qx, 0)) + sq(Math.max(qy, 0)) + sq(Math.max(qz, 0)));
      return o + Math.min(Math.max(qx, qy, qz), 0) - r;
    },
    bb: [c[0] - m, c[1] - m, c[2] - m, c[0] + m, c[1] + m, c[2] + m]
  };
}

/** Half-space: points where dot(n, p - o) > 0 are OUTSIDE (positive distance). */
export function plane(o, n) {
  const l = Math.hypot(n[0], n[1], n[2]);
  const nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
  return { f: (x, y, z) => (x - o[0]) * nx + (y - o[1]) * ny + (z - o[2]) * nz, bb: [-1e3, -1e3, -1e3, 1e3, 1e3, 1e3], unbounded: true };
}

// ------------------------------------------------------------------ combinators
/** Smooth union with bbox culling: primitives farther than (best + k) cannot affect the result. */
export function union(k, ...shapes) {
  const list = shapes.flat().filter(Boolean);
  let bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const s of list) for (let i = 0; i < 3; i++) { bb[i] = Math.min(bb[i], s.bb[i]); bb[i + 3] = Math.max(bb[i + 3], s.bb[i + 3]); }
  const n = list.length;
  const dists = new Float64Array(n);
  const order = new Int32Array(n);
  return {
    f: (x, y, z) => {
      for (let i = 0; i < n; i++) { dists[i] = bbDist(list[i].bb, x, y, z); order[i] = i; }
      // insertion sort by bbox distance (n is small)
      for (let i = 1; i < n; i++) { const t = order[i]; let j = i - 1; while (j >= 0 && dists[order[j]] > dists[t]) { order[j + 1] = order[j]; j--; } order[j + 1] = t; }
      let d = Infinity;
      for (let ii = 0; ii < n; ii++) {
        const i = order[ii];
        if (dists[i] > d + k) {
          // remaining primitives can't reach: a lower bound is enough
          break;
        }
        const di = list[i].f(x, y, z);
        d = d === Infinity ? di : smin(d, di, k);
      }
      return d;
    },
    bb: grow(bb, k)
  };
}

export function subtract(k, base, ...cutters) {
  const cut = cutters.length === 1 ? cutters[0] : union(0, ...cutters);
  return {
    f: (x, y, z) => {
      const d = base.f(x, y, z);
      if (bbDist(cut.bb, x, y, z) > Math.abs(d) + k + 1e-4) return d;
      return smax(d, -cut.f(x, y, z), k);
    },
    bb: base.bb
  };
}

export function intersect(k, a, b) {
  return {
    f: (x, y, z) => smax(a.f(x, y, z), b.f(x, y, z), k),
    bb: b.unbounded ? a.bb : a.unbounded ? b.bb : [
      Math.max(a.bb[0], b.bb[0]), Math.max(a.bb[1], b.bb[1]), Math.max(a.bb[2], b.bb[2]),
      Math.min(a.bb[3], b.bb[3]), Math.min(a.bb[4], b.bb[4]), Math.min(a.bb[5], b.bb[5])
    ]
  };
}

/** Offset (inflate positive, deflate negative). */
export const offset = (s, o) => ({ f: (x, y, z) => s.f(x, y, z) - o, bb: grow(s.bb, Math.max(0, o)) });

/** Thin shell of thickness t around the surface of s. */
export const shell = (s, t) => ({ f: (x, y, z) => Math.abs(s.f(x, y, z)) - t * 0.5, bb: grow(s.bb, t) });

/** Additive displacement (fold detail); amp bounds the extra reach. */
export const displace = (s, fn, amp) => ({ f: (x, y, z) => s.f(x, y, z) + fn(x, y, z), bb: grow(s.bb, amp) });

/** Evaluate shape s in a transformed frame: p_local = R^T (p - t). */
export function transform(s, t, rot) {
  const R = rotMat(...rot);
  const Rt = transpose(R);
  // conservative world bbox from the 8 local corners
  const b = s.bb;
  let bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const v = mulMV(R, [i & 1 ? b[3] : b[0], i & 2 ? b[4] : b[1], i & 4 ? b[5] : b[2]]);
    for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], v[k] + t[k]); bb[k + 3] = Math.max(bb[k + 3], v[k] + t[k]); }
  }
  return {
    f: (x, y, z) => { const q = mulMV(Rt, [x - t[0], y - t[1], z - t[2]]); return s.f(q[0], q[1], q[2]); },
    bb
  };
}

// ------------------------------------------------------------------ value noise (deterministic)
function hash3(ix, iy, iz) {
  let h = (ix * 374761393 + iy * 668265263 + iz * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  let r = 0;
  for (let c = 0; c < 8; c++) {
    const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
    const w = (dx ? ux : 1 - ux) * (dy ? uy : 1 - uy) * (dz ? uz : 1 - uz);
    r += w * hash3(ix + dx, iy + dy, iz + dz);
  }
  return r * 2 - 1;
}
export function fbm(x, y, z, oct = 3) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; }
  return s;
}

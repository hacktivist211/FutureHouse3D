/**
 * Narrow-band Surface Nets polygoniser for SDF shapes.
 * - Coarse pass (block = 4 cells) finds blocks near the surface; only those get fine samples.
 * - One vertex per sign-changing cell (mean of edge crossings), then Newton-projected onto the
 *   exact surface; normals come from the SDF gradient, so shading is smooth regardless of topology.
 * Returns { positions: Float32Array, normals: Float32Array, indices: Uint32Array }.
 */
import { MeshoptSimplifier } from 'meshoptimizer';

export function polygonize(shape, { h = 0.0015, bounds = null, margin = 0.004, project = 2 } = {}) {
  const bb = bounds || shape.bb;
  const x0 = bb[0] - margin, y0 = bb[1] - margin, z0 = bb[2] - margin;
  const nx = Math.ceil((bb[3] - bb[0] + 2 * margin) / h) + 1;
  const ny = Math.ceil((bb[4] - bb[1] + 2 * margin) / h) + 1;
  const nz = Math.ceil((bb[5] - bb[2] + 2 * margin) / h) + 1;
  const f = shape.f;
  const B = 4;
  const bx = Math.ceil((nx - 1) / B) + 1, by = Math.ceil((ny - 1) / B) + 1, bz = Math.ceil((nz - 1) / B) + 1;

  // coarse samples at block corners
  const coarse = new Float32Array(bx * by * bz);
  for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
    coarse[i + bx * (j + by * k)] = f(x0 + i * B * h, y0 + j * B * h, z0 + k * B * h);
  }
  const band = B * h * Math.sqrt(3) * 1.6; // Lipschitz slack for smooth blends/displacements
  const N = nx * ny * nz;
  const field = new Float32Array(N);
  const idx = (i, j, k) => i + nx * (j + ny * k);

  for (let K = 0; K < bz - 1; K++) for (let J = 0; J < by - 1; J++) for (let I = 0; I < bx - 1; I++) {
    let near = false;
    let sgn = 0;
    for (let c = 0; c < 8; c++) {
      const v = coarse[(I + (c & 1)) + bx * ((J + ((c >> 1) & 1)) + by * (K + ((c >> 2) & 1)))];
      if (Math.abs(v) < band) near = true;
      sgn += v < 0 ? 1 : 0;
    }
    if (sgn > 0 && sgn < 8) near = true;
    for (let k = K * B; k <= Math.min((K + 1) * B, nz - 1); k++)
      for (let j = J * B; j <= Math.min((J + 1) * B, ny - 1); j++)
        for (let i = I * B; i <= Math.min((I + 1) * B, nx - 1); i++) {
          const id = idx(i, j, k);
          if (near) field[id] = f(x0 + i * h, y0 + j * h, z0 + k * h);
          else field[id] = coarse[I + bx * (J + by * K)] < 0 ? -band : band;
        }
  }

  // one vertex per sign-changing cell
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const v = field[idx(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
      cv[c] = v;
      if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) {
      const va = cv[a], vb = cv[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += (a & 1) + t * ((b & 1) - (a & 1));
      sy += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
      sz += ((a >> 2) & 1) + t * (((b >> 2) & 1) - ((a >> 2) & 1));
      n++;
    }
    cellVert[cidx(i, j, k)] = pos.length / 3;
    pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
  }

  // quads across sign-changing grid edges
  const tris = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) tris.push(a, c, b, a, d, c); else tris.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = field[idx(i, j, k)], b = field[idx(i + 1, j, k)];
    if ((a < 0) === (b < 0)) continue;
    quad(cellVert[cidx(i, j - 1, k - 1)], cellVert[cidx(i, j, k - 1)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j - 1, k)], a >= 0);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = field[idx(i, j, k)], b = field[idx(i, j + 1, k)];
    if ((a < 0) === (b < 0)) continue;
    quad(cellVert[cidx(i - 1, j, k - 1)], cellVert[cidx(i - 1, j, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j, k - 1)], a >= 0);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = field[idx(i, j, k)], b = field[idx(i, j, k + 1)];
    if ((a < 0) === (b < 0)) continue;
    quad(cellVert[cidx(i - 1, j - 1, k)], cellVert[cidx(i, j - 1, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i - 1, j, k)], a >= 0);
  }

  const positions = new Float32Array(pos);
  // Newton projection onto the exact surface (clamped to the cell size)
  const e = h * 0.25;
  for (let it = 0; it < project; it++) {
    for (let v = 0; v < positions.length; v += 3) {
      const x = positions[v], y = positions[v + 1], z = positions[v + 2];
      const d = f(x, y, z);
      const gx = f(x + e, y, z) - f(x - e, y, z);
      const gy = f(x, y + e, z) - f(x, y - e, z);
      const gz = f(x, y, z + e) - f(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) / (2 * e);
      if (gl < 1e-6) continue;
      const step = Math.max(-h, Math.min(h, d / gl));
      positions[v] = x - (gx / (2 * e) / gl) * step;
      positions[v + 1] = y - (gy / (2 * e) / gl) * step;
      positions[v + 2] = z - (gz / (2 * e) / gl) * step;
    }
  }
  return { positions, indices: new Uint32Array(tris), normals: gradientNormals(shape, positions, h) };
}

export function gradientNormals(shape, positions, h = 0.0015) {
  const f = shape.f;
  const e = Math.max(h * 0.5, 0.0004);
  const normals = new Float32Array(positions.length);
  for (let v = 0; v < positions.length; v += 3) {
    const x = positions[v], y = positions[v + 1], z = positions[v + 2];
    let gx = f(x + e, y, z) - f(x - e, y, z);
    let gy = f(x, y + e, z) - f(x, y - e, z);
    let gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    normals[v] = gx / l; normals[v + 1] = gy / l; normals[v + 2] = gz / l;
  }
  return normals;
}

/** Simplify with meshoptimizer, then compact unused vertices. */
export async function simplify(mesh, targetTris, maxError = 0.002) {
  await MeshoptSimplifier.ready;
  const triCount = mesh.indices.length / 3;
  if (triCount <= targetTris) return mesh;
  const [ind] = MeshoptSimplifier.simplify(mesh.indices, mesh.positions, 3, targetTris * 3, maxError, ['LockBorder']);
  // compact
  const remap = new Int32Array(mesh.positions.length / 3).fill(-1);
  let n = 0;
  for (const i of ind) if (remap[i] < 0) remap[i] = n++;
  const P = new Float32Array(n * 3);
  const Nn = new Float32Array(n * 3);
  for (let i = 0; i < remap.length; i++) {
    const r = remap[i];
    if (r < 0) continue;
    P.set(mesh.positions.subarray(i * 3, i * 3 + 3), r * 3);
    Nn.set(mesh.normals.subarray(i * 3, i * 3 + 3), r * 3);
  }
  const I = new Uint32Array(ind.length);
  for (let k = 0; k < ind.length; k++) I[k] = remap[ind[k]];
  return { positions: P, normals: Nn, indices: I };
}

/** Mirror a mesh across X (for the right hand / shoe), fixing winding and normals. */
export function mirrorX(mesh) {
  const P = mesh.positions.slice();
  const N = mesh.normals.slice();
  for (let i = 0; i < P.length; i += 3) { P[i] = -P[i]; N[i] = -N[i]; }
  const I = mesh.indices.slice();
  for (let t = 0; t < I.length; t += 3) { const tmp = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = tmp; }
  return { ...mesh, positions: P, normals: N, indices: I };
}

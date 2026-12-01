import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _geoCache = new Map();

function mm(n) {
  return Math.round(n * 1000);
}

/**
 * Retrieves or builds and caches an immutable BufferGeometry by semantic key.
 * Reusing cached geometries across the 6 rental apartments and duplex keeps draw memory low.
 */
export function getCachedGeo(key, factoryFn) {
  let geo = _geoCache.get(key);
  if (!geo) {
    geo = factoryFn();
    _geoCache.set(key, geo);
  }
  return geo;
}

export function createBoxGeo(w, h, d, wSeg = 1, hSeg = 1, dSeg = 1) {
  const key = `box_${mm(w)}_${mm(h)}_${mm(d)}_${wSeg}_${hSeg}_${dSeg}`;
  return getCachedGeo(key, () => new THREE.BoxGeometry(w, h, d, wSeg, hSeg, dSeg));
}

export function createCylinderGeo(rTop, rBot, h, segs = 14) {
  const key = `cyl_${mm(rTop)}_${mm(rBot)}_${mm(h)}_${segs}`;
  return getCachedGeo(key, () => new THREE.CylinderGeometry(rTop, rBot, h, segs));
}

export function createSphereGeo(r, wSeg = 14, hSeg = 10) {
  const key = `sph_${mm(r)}_${wSeg}_${hSeg}`;
  return getCachedGeo(key, () => new THREE.SphereGeometry(r, wSeg, hSeg));
}

export function createPlaneGeo(w, d, wSeg = 1, dSeg = 1) {
  const key = `pln_${mm(w)}_${mm(d)}_${wSeg}_${dSeg}`;
  return getCachedGeo(key, () => new THREE.PlaneGeometry(w, d, wSeg, dSeg));
}

export function disposeAssetCache() {
  for (const geo of _geoCache.values()) {
    geo?.dispose?.();
  }
  _geoCache.clear();
}

/**
 * Chamfered/rounded box using Three.js RoundedBoxGeometry with millimeter-keyed cache.
 */
export function createRoundedBoxGeo(w, h, d, radius = 0.018, segments = 3) {
  if (Math.min(w, h, d) < 0.095 || radius <= 0.012) {
    return createBoxGeo(w, h, d);
  }
  const safeR = Math.max(0.002, Math.min(radius, Math.min(w, h, d) * 0.45));
  const seg = Math.min(segments, 1);
  const key = `rbox_${mm(w)}_${mm(h)}_${mm(d)}_${mm(safeR)}_${seg}`;
  return getCachedGeo(key, () => new RoundedBoxGeometry(w, h, d, seg, safeR));
}

/**
 * Sculpted upholstered cushion (sofa seat, backrest, mattress topper) with gentle crown,
 * subtle seam pinch at perimeter edges, and soft organic corners.
 */
export function createLoftedCushionGeo(w, h, d, crown = 0.022, segs = 12) {
  const s = Math.min(segs, 5);
  const key = `cushion_${mm(w)}_${mm(h)}_${mm(d)}_${mm(crown)}_${s}`;
  return getCachedGeo(key, () => {
    const geo = new THREE.BoxGeometry(w, h, d, s, 3, s);
    const pos = geo.attributes.position;
    const hw = Math.max(1e-4, w * 0.5);
    const hh = Math.max(1e-4, h * 0.5);
    const hd = Math.max(1e-4, d * 0.5);

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const nx = x / hw; // -1..1
      const ny = y / hh;
      const nz = z / hd;

      const rx = Math.abs(nx);
      const rz = Math.abs(nz);
      const edgeDist = Math.max(rx, rz);
      const dome = Math.cos(rx * Math.PI * 0.48) * Math.cos(rz * Math.PI * 0.48);

      // Soft round corner tuck + subtle middle crown
      const cornerPinch = Math.pow(rx * rz, 1.35) * 0.08;
      x *= 1.0 - cornerPinch * 0.65;
      z *= 1.0 - cornerPinch * 0.65;

      // Soften vertical corners along height (cushion piping silhouette)
      const rimPinch = 1.0 - 0.14 * Math.pow(edgeDist, 3.0);
      if (ny > 0) {
        y = y * rimPinch + crown * dome;
      } else {
        y = y * (0.94 + 0.06 * rimPinch) - crown * 0.22 * dome;
      }

      pos.setXYZ(i, x, y, z);
    }

    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Pinched throw / sleeping pillow geometry with tapered stitched corners and plush center puff.
 */
export function createPinchedPillowGeo(w, h, d, segs = 12) {
  const s = Math.min(segs, 4);
  const key = `pillow_${mm(w)}_${mm(h)}_${mm(d)}_${s}`;
  return getCachedGeo(key, () => {
    const geo = new THREE.BoxGeometry(w, h, d, s, 2, s);
    const pos = geo.attributes.position;
    const hw = Math.max(1e-4, w * 0.5);
    const hd = Math.max(1e-4, d * 0.5);

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const rx = Math.abs(x / hw);
      const rz = Math.abs(z / hd);

      // Center thickness puff, perimeter pinched toward stitched seam
      const bulge = Math.cos(rx * Math.PI * 0.48) * Math.cos(rz * Math.PI * 0.48);
      const seamPinch = 0.22 + 0.98 * Math.pow(Math.max(0, bulge), 0.72);
      y *= seamPinch;

      // Subtle classic butterfly corner ear flare along diagonals
      const diag = rx * rz;
      const earScale = 1.0 - 0.09 * (rx * rx + rz * rz) + 0.10 * diag * diag;
      x *= earScale;
      z *= earScale;

      pos.setXYZ(i, x, y, z);
    }

    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Draped folded duvet / blanket top cover with soft waterfall perimeter curves over a mattress.
 */
export function createDuvetFoldGeo(w, h = 0.045, d = 1.32, overhang = 0.055) {
  const key = `duvet_${mm(w)}_${mm(h)}_${mm(d)}_${mm(overhang)}`;
  return getCachedGeo(key, () => {
    const geo = new THREE.BoxGeometry(w + overhang * 2, h, d, 6, 2, 6);
    const pos = geo.attributes.position;
    const hw = (w + overhang * 2) * 0.5;
    const hd = d * 0.5;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      const z = pos.getZ(i);

      const rx = Math.abs(x) / Math.max(1e-4, hw);
      const nz = z / Math.max(1e-4, hd);

      // Gently tuck corners and drape outer sides smoothly down
      const sideMask = THREE.MathUtils.smoothstep(rx, 0.72, 1.0);
      const frontMask = THREE.MathUtils.smoothstep(nz, 0.78, 1.0);
      y -= (sideMask * 0.075 + frontMask * 0.055);
      // Slight fabric ripple folds across width
      y += Math.sin(x * 11.0 + z * 3.0) * 0.004 * (1.0 - sideMask * 0.7);
      x *= 1.0 - frontMask * 0.03;

      pos.setXYZ(i, x, y, z);
    }

    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Lathe geometry from array of [radius, y] control points with cached key.
 */
export function createLatheProfileGeo(key, profilePairs, segs = 28) {
  const s = Math.min(segs, 16);
  return getCachedGeo(`lathe_${key}_${s}`, () => {
    const pts = profilePairs.map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(pts, s);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Curved TubeGeometry from array of [x, y, z] control points with cached key.
 */
export function createCurvedTubeGeo(key, pointsXYZ, radius = 0.011, tubularSegs = 20, radialSegs = 10) {
  const ts = Math.min(tubularSegs, 10);
  const rs = Math.min(radialSegs, 6);
  return getCachedGeo(`tube_${key}_${mm(radius)}_${ts}_${rs}`, () => {
    const curve = new THREE.CatmullRomCurve3(
      pointsXYZ.map(([x, y, z]) => new THREE.Vector3(x, y, z))
    );
    return new THREE.TubeGeometry(curve, ts, radius, rs, false);
  });
}

/**
 * Cached tapered cylinder for turned wood legs, lamp bases, barstool pedestals, and stems.
 */
export function createTaperedCylinderGeo(rTop, rBot, h, segs = 16) {
  const s = Math.min(segs, 10);
  const key = `tcyl_${mm(rTop)}_${mm(rBot)}_${mm(h)}_${s}`;
  return getCachedGeo(key, () => new THREE.CylinderGeometry(rTop, rBot, h, s));
}

/**
 * Attaches a soft feathered Contact AO plane under a furniture piece at y = 0.004.
 */
export function addContactShadow(parent, w, d, materials, y = 0.004) {
  if (!materials?.contactAO) return null;
  const planeGeo = getCachedGeo('unit_plane_xz', () => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  });
  const m = new THREE.Mesh(planeGeo, materials.contactAO);
  m.scale.set(w, 1, d);
  m.position.y = y;
  m.renderOrder = 1;
  m.userData.ignoreHover = true;
  parent.add(m);
  return m;
}

/**
 * Tags an Object3D (mesh or group) with semantic metadata consumed by HoverSystem.
 * priority hints raycast tie-breaking: 3 = furniture/appliances/fixtures, 2.5 = doors/windows/stairs/lift,
 * 2 = landscaping/vehicles, 1 = rooms/walls/slabs.
 */
export function tagSemantic(obj, {
  name,
  category = 'Object',
  floor = 'Site',
  room = '',
  description = '',
  priority = 2
} = {}) {
  if (!obj || !name) return obj;
  obj.userData.semantic = {
    name,
    category,
    floor,
    room,
    description,
    priority
  };
  return obj;
}

/**
 * Safely merges static leaf meshes sharing identical material, lighting, hover semantic owner,
 * Cutaway upper/lower group status, and Dollhouse exterior wall record.
 * Preserves all HoverSystem semantic labels, Cutaway visibility toggles, and Dollhouse face culling
 * while drastically reducing WebGL draw calls.
 */
export function mergeGroupByMaterial(root, {
  upperParts = null,
  exteriorRecords = null,
  skipMeshFn = null
} = {}) {
  if (!root) return root;
  root.updateMatrixWorld(true);

  const upperSet = upperParts && upperParts.length > 0 ? new Set(upperParts) : null;
  const recordByMesh = new Map();
  if (exteriorRecords && exteriorRecords.length > 0) {
    for (let i = 0; i < exteriorRecords.length; i++) {
      const rec = exteriorRecords[i];
      if (!rec?.meshes) continue;
      for (const m of rec.meshes) {
        recordByMesh.set(m, i);
      }
    }
  }

  const buckets = new Map();
  const invTargetCache = new Map();

  root.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (!obj.geometry || !obj.material || Array.isArray(obj.material)) return;
    if (obj.userData?.animated || obj.userData?.noMerge) return;
    if (skipMeshFn && skipMeshFn(obj)) return;

    // Locate closest semantic boundary & Cutaway parent group within root
    let semanticOwner = root;
    let upperGroupOwner = null;
    let cur = obj;
    while (cur) {
      if (semanticOwner === root && cur.userData?.semantic) {
        semanticOwner = cur;
      }
      if (cur !== obj && !upperGroupOwner && upperSet?.has(cur)) {
        upperGroupOwner = cur;
      }
      if (cur === root) break;
      cur = cur.parent;
    }

    const parentTarget = upperGroupOwner || semanticOwner || root;
    const isUpperLeaf = !upperGroupOwner && upperSet?.has(obj) ? 1 : 0;
    const recIdx = recordByMesh.has(obj) ? recordByMesh.get(obj) : -1;

    let invTarget = invTargetCache.get(parentTarget);
    if (!invTarget) {
      invTarget = new THREE.Matrix4().copy(parentTarget.matrixWorld).invert();
      invTargetCache.set(parentTarget, invTarget);
    }
    const relMat = new THREE.Matrix4().multiplyMatrices(invTarget, obj.matrixWorld);
    if (relMat.determinant() <= 0) return; // avoid negative-scale normal inversion

    const attrs = obj.geometry.attributes;
    if (!attrs?.position) return;
    const hasUv = attrs.uv ? 1 : 0;
    const hasUv1 = attrs.uv1 ? 1 : 0;
    const hasColor = attrs.color ? 1 : 0;

    const key = [
      parentTarget.uuid,
      isUpperLeaf,
      recIdx,
      obj.material.uuid,
      obj.castShadow ? 1 : 0,
      obj.receiveShadow ? 1 : 0,
      obj.renderOrder || 0,
      obj.userData?.ignoreHover ? 1 : 0,
      obj.visible ? 1 : 0,
      hasUv,
      hasUv1,
      hasColor
    ].join('|');

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        parentTarget,
        isUpperLeaf: isUpperLeaf === 1,
        recIdx,
        material: obj.material,
        hasUv: hasUv === 1,
        hasUv1: hasUv1 === 1,
        hasColor: hasColor === 1,
        items: []
      };
      buckets.set(key, bucket);
    }
    bucket.items.push({ mesh: obj, relMat });
  });

  const removedUpper = new Set();
  const allowedAttrs = new Set(['position', 'normal']);

  for (const bucket of buckets.values()) {
    if (bucket.items.length < 2) continue;
    const proto = bucket.items[0].mesh;

    const prepared = [];
    for (const { mesh, relMat } of bucket.items) {
      const baseGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      baseGeo.applyMatrix4(relMat);
      if (!baseGeo.attributes.normal) {
        baseGeo.computeVertexNormals();
      }
      for (const attrName of Object.keys(baseGeo.attributes)) {
        if (allowedAttrs.has(attrName)) continue;
        if (attrName === 'uv' && bucket.hasUv) continue;
        if (attrName === 'uv1' && bucket.hasUv1) continue;
        if (attrName === 'color' && bucket.hasColor) continue;
        baseGeo.deleteAttribute(attrName);
      }
      prepared.push(baseGeo);
    }

    const mergedGeo = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!mergedGeo) continue;

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = proto.castShadow;
    mergedMesh.receiveShadow = proto.receiveShadow;
    mergedMesh.renderOrder = proto.renderOrder;
    mergedMesh.visible = proto.visible;
    if (proto.userData?.ignoreHover) mergedMesh.userData.ignoreHover = true;
    mergedMesh.name = `${proto.name || bucket.parentTarget.name || 'Merged'}_batch`;

    const oldMeshSet = new Set();
    for (const { mesh } of bucket.items) {
      oldMeshSet.add(mesh);
      mesh.parent?.remove(mesh);
      if (bucket.isUpperLeaf) removedUpper.add(mesh);
    }

    bucket.parentTarget.add(mergedMesh);
    if (bucket.isUpperLeaf && upperParts) {
      upperParts.push(mergedMesh);
    }
    if (bucket.recIdx >= 0 && exteriorRecords?.[bucket.recIdx]?.meshes) {
      const list = exteriorRecords[bucket.recIdx].meshes;
      const nextList = list.filter((m) => !oldMeshSet.has(m));
      nextList.push(mergedMesh);
      exteriorRecords[bucket.recIdx].meshes = nextList;
    }
  }

  if (upperParts && removedUpper.size > 0) {
    let wIdx = 0;
    for (let i = 0; i < upperParts.length; i++) {
      if (!removedUpper.has(upperParts[i])) {
        upperParts[wIdx++] = upperParts[i];
      }
    }
    upperParts.length = wIdx;
  }

  return root;
}

// ---------------------------------------------------------------------------------------------
// Render-only batching (draw-call reduction that keeps every semantic object pickable)
// ---------------------------------------------------------------------------------------------

/** Layer holding the original, un-merged meshes: raycast-only (hover labels, tour camera anti-clip). */
export const PICK_ONLY_LAYER = 1;
/** Layer holding merged render batches: drawn by the main camera, never raycast. */
export const RENDER_BATCH_LAYER = 2;

const _tmpN = new THREE.Vector3();
const _tmpP = new THREE.Vector3();
const _nMat = new THREE.Matrix3();

/**
 * Merges static meshes under `root` into one draw per (material, shadow flags, visibility controller,
 * toggle-list membership). Unlike mergeGroupByMaterial this crosses semantic owners, so a whole floor's
 * plaster walls, glass, door frames, etc. collapse into a handful of draws.
 *
 * The original meshes are NOT destroyed: they move to PICK_ONLY_LAYER so HoverSystem / TourCamera keep
 * raycasting real, labelled objects, and Cutaway / Dollhouse keep toggling them. Every batch is pushed
 * into the same toggle lists as its sources so visibility stays in lock-step.
 *
 * @param {THREE.Object3D} root
 * @param {object} opts
 * @param {THREE.Object3D[]} [opts.controllers]  groups whose .visible is toggled at runtime; a batch is parented to its sources' nearest controller
 * @param {{items: THREE.Object3D[], onBatch: (m: THREE.Mesh) => void}[]} [opts.toggleLists] runtime per-item visibility lists
 * @param {(o: THREE.Object3D) => boolean} [opts.skip]  exclude subtrees (e.g. animated lift doors)
 * @returns {{sources: number, batches: number}}
 */
export function batchForRender(root, { controllers = [], toggleLists = [], skip = null } = {}) {
  if (!root) return { sources: 0, batches: 0 };
  root.updateMatrixWorld(true);
  const controllerSet = new Set(controllers.filter(Boolean));
  const listSets = toggleLists.map((l) => new Set(l.items));
  const buckets = new Map();

  const addPiece = (obj, controller, sig, material, start, count) => {
    const a = obj.geometry.attributes;
    const key = [
      controller.uuid, sig, material.uuid,
      obj.castShadow ? 1 : 0, obj.receiveShadow ? 1 : 0, obj.renderOrder | 0,
      a.uv ? 1 : 0, a.uv1 ? 1 : 0, a.color ? a.color.itemSize : 0
    ].join('|');
    let b = buckets.get(key);
    if (!b) {
      b = { controller, sig, proto: obj, material, pieces: [] };
      buckets.set(key, b);
    }
    b.pieces.push({ mesh: obj, start, count });
  };

  const visit = (obj, controller, skipped, sig, hiddenBelowController) => {
    if (obj !== root && controllerSet.has(obj)) {
      controller = obj;
      hiddenBelowController = false;
    } else if (obj !== root && !obj.visible) {
      hiddenBelowController = true;
    }
    if (!skipped && skip && skip(obj)) skipped = true;
    let mySig = sig;
    for (let i = 0; i < listSets.length; i++) {
      if (listSets[i].has(obj)) mySig = mySig ? mySig + ',' + i : String(i);
    }

    const g = obj.geometry;
    if (obj.isMesh && !skipped && !hiddenBelowController && !obj.isInstancedMesh && !obj.isSkinnedMesh
      && obj.material && g?.attributes?.position && !obj.userData?.animated && !obj.userData?.noMerge
      && !g.morphAttributes?.position && obj.matrixWorld.determinant() > 0) {
      const total = g.index ? g.index.count : g.attributes.position.count;
      if (Array.isArray(obj.material)) {
        // Multi-material (e.g. 6-face wall boxes): one piece per geometry group
        const groups = g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
        for (const grp of groups) {
          const m = obj.material[grp.materialIndex];
          if (!m) continue;
          addPiece(obj, controller, mySig, m, grp.start, Math.min(grp.count, total - grp.start));
        }
      } else {
        addPiece(obj, controller, mySig, obj.material, 0, total);
      }
    }
    for (const c of obj.children) visit(c, controller, skipped, mySig, hiddenBelowController);
  };
  visit(root, root, false, '', false);

  // A mesh is retired to the pick layer only if ALL of its pieces are drawn by batches.
  const meshPieceTotals = new Map();
  const meshPieceBatched = new Map();
  for (const b of buckets.values()) {
    for (const pc of b.pieces) meshPieceTotals.set(pc.mesh, (meshPieceTotals.get(pc.mesh) || 0) + 1);
  }
  const accepted = [];
  for (const b of buckets.values()) {
    if (b.pieces.length < 2) continue;
    accepted.push(b);
    for (const pc of b.pieces) meshPieceBatched.set(pc.mesh, (meshPieceBatched.get(pc.mesh) || 0) + 1);
  }
  // Leftover single pieces of partially-batched multi-material meshes become their own batch
  for (const b of buckets.values()) {
    if (b.pieces.length >= 2) continue;
    const m = b.pieces[0].mesh;
    if (meshPieceBatched.get(m) && meshPieceBatched.get(m) < meshPieceTotals.get(m)) {
      accepted.push(b);
      meshPieceBatched.set(m, meshPieceBatched.get(m) + 1);
    }
  }

  let batches = 0;
  const rel = new THREE.Matrix4();
  const touched = new Set();
  for (const b of accepted) {
    const inv = new THREE.Matrix4().copy(b.controller.matrixWorld).invert();
    const first = b.proto.geometry.attributes;
    const hasUv = !!first.uv;
    const hasUv1 = !!first.uv1;
    const colorSize = first.color ? first.color.itemSize : 0;

    // Compact per-piece vertex remap so multi-material boxes don't copy unused vertices
    const prepared = [];
    let vCount = 0;
    let iCount = 0;
    for (const pc of b.pieces) {
      const g = pc.mesh.geometry;
      if (!g.attributes.normal) g.computeVertexNormals();
      const remap = new Map();
      const order = [];
      const tri = new Array(pc.count);
      for (let k = 0; k < pc.count; k++) {
        const v = g.index ? g.index.getX(pc.start + k) : pc.start + k;
        let r = remap.get(v);
        if (r === undefined) { r = order.length; remap.set(v, r); order.push(v); }
        tri[k] = r;
      }
      prepared.push({ pc, order, tri, base: vCount });
      vCount += order.length;
      iCount += tri.length;
      touched.add(pc.mesh);
    }

    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const uv = hasUv ? new Float32Array(vCount * 2) : null;
    const uv1 = hasUv1 ? new Float32Array(vCount * 2) : null;
    const col = colorSize ? new Float32Array(vCount * colorSize) : null;
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);

    let io = 0;
    for (const { pc, order, tri, base } of prepared) {
      const g = pc.mesh.geometry;
      rel.multiplyMatrices(inv, pc.mesh.matrixWorld);
      _nMat.getNormalMatrix(rel);
      const P = g.attributes.position;
      const N = g.attributes.normal;
      for (let j = 0; j < order.length; j++) {
        const v = order[j];
        const o = base + j;
        _tmpP.fromBufferAttribute(P, v).applyMatrix4(rel);
        pos[o * 3] = _tmpP.x; pos[o * 3 + 1] = _tmpP.y; pos[o * 3 + 2] = _tmpP.z;
        _tmpN.fromBufferAttribute(N, v).applyMatrix3(_nMat).normalize();
        nor[o * 3] = _tmpN.x; nor[o * 3 + 1] = _tmpN.y; nor[o * 3 + 2] = _tmpN.z;
        if (uv) { uv[o * 2] = g.attributes.uv.getX(v); uv[o * 2 + 1] = g.attributes.uv.getY(v); }
        if (uv1) { uv1[o * 2] = g.attributes.uv1.getX(v); uv1[o * 2 + 1] = g.attributes.uv1.getY(v); }
        if (col) for (let k = 0; k < colorSize; k++) col[o * colorSize + k] = g.attributes.color.getComponent(v, k);
      }
      for (let k = 0; k < tri.length; k++) idx[io + k] = tri[k] + base;
      io += tri.length;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (uv1) geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, colorSize));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();

    const p = b.proto;
    const batch = new THREE.Mesh(geo, b.material);
    batch.name = 'RenderBatch_' + (b.material.name || b.material.type);
    batch.castShadow = p.castShadow;
    batch.receiveShadow = p.receiveShadow;
    batch.renderOrder = p.renderOrder;
    batch.layers.set(RENDER_BATCH_LAYER);
    batch.userData.ignoreHover = true;
    batch.userData.renderBatch = true;
    batch.matrixAutoUpdate = false;
    b.controller.add(batch);
    batch.updateMatrix();

    if (b.sig) {
      for (const id of new Set(b.sig.split(',').map(Number))) toggleLists[id].onBatch(batch);
    }
    batches++;
  }

  let sources = 0;
  for (const m of touched) {
    if ((meshPieceBatched.get(m) || 0) < (meshPieceTotals.get(m) || 0)) continue;
    m.layers.set(PICK_ONLY_LAYER);
    m.castShadow = false;
    m.matrixAutoUpdate = false;
    sources++;
  }
  return { sources, batches };
}

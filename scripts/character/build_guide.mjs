/**
 * Builds public/models/rohan_guide.glb — one coherent, rigged, animated adult male guide.
 *
 *   node scripts/character/build_guide.mjs            full build
 *   node scripts/character/build_guide.mjs --fast     coarser grids (quick iteration)
 *
 * Pipeline: master spec -> SDF sculpts per region -> Surface Nets -> meshopt simplification ->
 * orientation fix + vertex colours -> region-aware skin weights on ONE shared skeleton ->
 * IK-driven clips -> glTF (meshopt compressed).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsSheen, KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

import { polygonize, simplify, mirrorX } from './mesher.mjs';
import { L, ARM_ABDUCTION, vec } from './spec.mjs';
import {
  headShape, browShape, faceRegions, hairShape, eyeballMesh, handShape, nailWeight,
  shirtShape, collarShape, trouserShape, beltShape, shoeShape
} from './parts.mjs';
import { W, headWeights, handWeights, shirtWeights, collarWeights, trouserWeights, shoeWeights } from './skinning.mjs';
import { Rig, buildClips } from './anim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../../public/models/rohan_guide.glb');
const FAST = process.argv.includes('--fast');
const R = (h) => (FAST ? h * 1.8 : h);
const log = (...a) => console.log('[guide]', ...a);
const t0 = Date.now();

// ------------------------------------------------------------------ colours (linear sRGB)
const srgb = (hex) => new THREE.Color(hex); // THREE.Color(hex) converts sRGB hex -> linear
const SKIN = srgb(0xa8704f);
const LIP = srgb(0x8a4f44);
const CHEEK = srgb(0xa86650);
const STUBBLE = srgb(0x6d5546);
const LID = srgb(0x5a3a2c);
const NAIL = srgb(0xc69a86);

function fixOrientation(mesh) {
  const P = mesh.positions, N = mesh.normals, I = mesh.indices;
  let flipped = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = N[a] + N[b] + N[c], ny = N[a + 1] + N[b + 1] + N[c + 1], nz = N[a + 2] + N[b + 2] + N[c + 2];
    if (fx * nx + fy * ny + fz * nz < 0) { const tmp = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = tmp; flipped++; }
  }
  return flipped;
}

function transformMesh(mesh, fnP, fnN) {
  const P = mesh.positions.slice(), N = mesh.normals.slice();
  for (let i = 0; i < P.length; i += 3) {
    const p = fnP([P[i], P[i + 1], P[i + 2]]);
    const n = fnN([N[i], N[i + 1], N[i + 2]]);
    P.set(p, i); N.set(n, i);
  }
  return { ...mesh, positions: P, normals: N };
}

async function part(name, shape, h, targetTris, opts = {}) {
  const ts = Date.now();
  let m = polygonize(shape, { h: R(h), ...opts });
  const raw = m.indices.length / 3;
  m = await simplify(m, targetTris, opts.maxError ?? 0.0012);
  const fl = fixOrientation(m);
  log(`${name}: ${raw} -> ${m.indices.length / 3} tris (${m.positions.length / 3} verts, ${fl} flipped) in ${Date.now() - ts} ms`);
  return m;
}

// ------------------------------------------------------------------ geometry
const parts = []; // { name, material, mesh, weightFn(p, i) -> W, colors? }

// HEAD (single continuous skin surface: skull, face, ears, neck)
{
  const shape = headShape();
  const Hy = L.headOrigin[1];
  const head = await part('head', shape, 0.00115, 16000, { bounds: [-0.095, Hy - 0.27, -0.13, 0.095, L.vertex + 0.01, 0.13], maxError: 0.004 });
  const n = head.positions.length / 3;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = [head.positions[i * 3], head.positions[i * 3 + 1], head.positions[i * 3 + 2]];
    const r = faceRegions(p);
    const c = SKIN.clone();
    c.lerp(CHEEK, r.cheek * 0.35);
    c.lerp(STUBBLE, r.stubble * 0.38);
    c.lerp(LIP, r.lips * 0.85);
    c.lerp(LID, r.lidLine * 0.6);
    c.multiplyScalar(1 - 0.75 * r.nostril);
    c.multiplyScalar(1 - 0.55 * r.mouthLine);
    // subtle low-frequency mottling so the skin is not a flat fill
    const v = 1 + 0.035 * Math.sin(p[0] * 210 + p[1] * 170) * Math.sin(p[2] * 190 - p[1] * 120);
    col.set([c.r * v, c.g * v, c.b * v], i * 3);
  }
  parts.push({ name: 'Head', mesh: head, colors: col, groups: [['Skin', [...head.indices]]], weight: (p) => { const a = new W(); headWeights(p, a); return a; } });
  const Hh = L.headOrigin;
  const brows = await part('brows', browShape(shape), 0.0006, 1400, { bounds: [Hh[0] - 0.058, Hh[1] + 0.008, Hh[2] + 0.05, Hh[0] + 0.058, Hh[1] + 0.036, Hh[2] + 0.095], maxError: 0.03 });
  parts.push({ name: 'Brows', mesh: brows, groups: [['Brow', [...brows.indices]]], weight: () => new W().add('Head', 1) });
}

// HAIR
{
  const hair = await part('hair', hairShape(), 0.0012, 7000, { bounds: [-0.095, L.headOrigin[1] - 0.09, -0.125, 0.095, L.vertex + 0.025, 0.115], maxError: 0.01 });
  parts.push({ name: 'Hair', mesh: hair, groups: [['Hair', [...hair.indices]]], weight: (p) => new W().add('Head', 1) });
}

// EYES
for (const s of [1, -1]) {
  const e = eyeballMesh(s);
  parts.push({ name: s > 0 ? 'EyeL' : 'EyeR', mesh: e, colors: e.colors, groups: [['Eye', [...e.indices]]], weight: () => new W().add('Head', 1) });
}

// HANDS (one sculpt, mirrored): canonical frame -> world
{
  const hs = handShape();
  const local = await part('hand', hs.local, 0.00085, 5000, { bounds: [-0.035, -0.20, -0.06, 0.035, 0.14, 0.075], maxError: 0.008 });
  const ca = Math.cos(ARM_ABDUCTION), sa = Math.sin(ARM_ABDUCTION);
  const rotN = (n) => [n[0] * ca - n[1] * sa, n[0] * sa + n[1] * ca, n[2]];
  const left = transformMesh(local, (p) => hs.toWorld(p), rotN);
  const right = mirrorX(left);
  const nv = local.positions.length / 3;
  const cols = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const pl = [local.positions[i * 3], local.positions[i * 3 + 1], local.positions[i * 3 + 2]];
    const c = SKIN.clone();
    // palms lighter, knuckles slightly darker, nails pinkish
    const palmar = Math.max(0, -local.normals[i * 3]);
    c.lerp(srgb(0xc08a6e), palmar * 0.5 * (pl[1] < -0.01 ? 1 : 0));
    c.lerp(NAIL, nailWeight(pl) * 0.8);
    cols.set([c.r, c.g, c.b], i * 3);
  }
  for (const [side, mesh] of [['Left', left], ['Right', right]]) {
    parts.push({
      name: `Hand${side}`, mesh, colors: cols, groups: [['Skin', [...mesh.indices]]],
      weight: (p, i) => {
        const pl = [local.positions[i * 3], local.positions[i * 3 + 1], local.positions[i * 3 + 2]];
        const acc = new W();
        handWeights(pl, side, acc);
        return acc;
      }
    });
  }
}

// CLOTHING
{
  const shirt = await part('shirt', shirtShape(), 0.0026, 9000, { bounds: [-0.56, 0.93, -0.16, 0.56, 1.52, 0.16], maxError: 0.006 });
  parts.push({ name: 'Shirt', mesh: shirt, groups: [['Shirt', [...shirt.indices]]], weight: (p) => { const a = new W(); shirtWeights(p, a); return a; } });
  const collar = await part('collar', collarShape(), 0.0011, 2000, { bounds: [-0.11, 1.40, -0.12, 0.11, 1.54, 0.12], maxError: 0.02 });
  parts.push({ name: 'Collar', mesh: collar, groups: [['Shirt', [...collar.indices]]], weight: (p) => { const a = new W(); collarWeights(p, a); return a; } });

  const trousers = await part('trousers', trouserShape(), 0.0026, 7000, { bounds: [-0.22, 0.04, -0.17, 0.22, 1.03, 0.15], maxError: 0.006 });
  parts.push({ name: 'Trousers', mesh: trousers, groups: [['Trousers', [...trousers.indices]]], weight: (p) => { const a = new W(); trouserWeights(p, a); return a; } });

  const { band, buckle } = beltShape();
  const beltM = await part('belt', band, 0.0012, 1600, { bounds: [-0.2, L.waistY - 0.022, -0.15, 0.2, L.waistY + 0.022, 0.15], maxError: 0.02 });
  parts.push({ name: 'Belt', mesh: beltM, groups: [['Leather', [...beltM.indices]]], weight: () => new W().add('Hips', 0.85).add('Spine', 0.15) });
  const buckleM = await part('buckle', buckle, 0.0007, 500, { bounds: [-0.03, L.waistY - 0.025, 0.105, 0.03, L.waistY + 0.025, 0.13], maxError: 0.02 });
  parts.push({ name: 'Buckle', mesh: buckleM, groups: [['Metal', [...buckleM.indices]]], weight: () => new W().add('Hips', 0.85).add('Spine', 0.15) });

  // buttons placed on the placket surface by marching toward it from the front
  const shirtSDF = shirtShape();
  const btnPos = [];
  for (const y of [1.395, 1.30, 1.205, 1.11, 1.015]) {
    let z = 0.20;
    for (let k = 0; k < 200 && shirtSDF.f(0, y, z) > 0.0002; k++) z -= Math.max(0.0003, shirtSDF.f(0, y, z) * 0.8);
    btnPos.push([0, y, z]);
  }
  const btnGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.0022, 16, 1);
  btnGeo.rotateX(Math.PI / 2);
  const bp = [], bn = [], bi = [];
  for (const p of btnPos) {
    const g = btnGeo.clone().translate(p[0], p[1], p[2] + 0.0011);
    const off = bp.length / 3;
    const ni = g.toNonIndexed();
    const P = ni.attributes.position.array, N = ni.attributes.normal.array;
    bp.push(...P); bn.push(...N);
    for (let k = 0; k < P.length / 3; k++) bi.push(off + k);
  }
  const btnMesh = { positions: new Float32Array(bp), normals: new Float32Array(bn), indices: new Uint32Array(bi) };
  parts.push({ name: 'Buttons', mesh: btnMesh, groups: [['Button', [...bi]]], weight: (p) => { const a = new W(); shirtWeights(p, a); return a; } });

  const { shoe, soleTopY } = shoeShape();
  const shoeL = await part('shoe', shoe, 0.0014, 3000, { bounds: [0.04, -0.005, -0.11, 0.17, 0.13, 0.23], maxError: 0.01 });
  const shoeR = mirrorX(shoeL);
  for (const [side, m] of [['Left', shoeL], ['Right', shoeR]]) {
    const up = [], so = [];
    for (let t = 0; t < m.indices.length; t += 3) {
      const ys = (m.positions[m.indices[t] * 3 + 1] + m.positions[m.indices[t + 1] * 3 + 1] + m.positions[m.indices[t + 2] * 3 + 1]) / 3;
      (ys < soleTopY ? so : up).push(m.indices[t], m.indices[t + 1], m.indices[t + 2]);
    }
    parts.push({ name: `Shoe${side}`, mesh: m, groups: [['ShoeLeather', up], ['Sole', so]], weight: (p) => { const a = new W(); shoeWeights(p, side, a); return a; } });
  }
}

// ------------------------------------------------------------------ rig + clips
const rig = new Rig();
const jointNames = rig.spec.map((j) => j.name);
const jointIndex = new Map(jointNames.map((n, i) => [n, i]));
const clips = buildClips(rig);
log(`skeleton: ${jointNames.length} joints; clips: ${clips.map((c) => `${c.name}(${c.duration.toFixed(2)}s)`).join(', ')}`);

// ------------------------------------------------------------------ glTF document
const doc = new Document();
doc.createBuffer();
const sheenExt = doc.createExtension(KHRMaterialsSheen);
const ccExt = doc.createExtension(KHRMaterialsClearcoat);

const mats = {};
const mat = (name, { color, rough, metal = 0, vc = false, sheen = null, clearcoat = null }) => {
  const m = doc.createMaterial(name).setBaseColorFactor([color.r, color.g, color.b, 1]).setRoughnessFactor(rough).setMetallicFactor(metal);
  if (sheen) m.setExtension('KHR_materials_sheen', sheenExt.createSheen().setSheenColorFactor(sheen.color).setSheenRoughnessFactor(sheen.rough));
  if (clearcoat) m.setExtension('KHR_materials_clearcoat', ccExt.createClearcoat().setClearcoatFactor(clearcoat.f).setClearcoatRoughnessFactor(clearcoat.r));
  m.setExtras({ vertexColors: vc });
  mats[name] = m;
};
mat('Skin', { color: new THREE.Color(1, 1, 1), rough: 0.52, vc: true, sheen: { color: [0.18, 0.09, 0.06], rough: 0.6 } });
mat('Brow', { color: srgb(0x1f1712), rough: 0.62 });
mat('Hair', { color: srgb(0x1a130f), rough: 0.5, sheen: { color: [0.16, 0.12, 0.10], rough: 0.35 } });
mat('Eye', { color: new THREE.Color(1, 1, 1), rough: 0.12, vc: true, clearcoat: { f: 1, r: 0.04 } });
mat('Shirt', { color: srgb(0xb9c3cc), rough: 0.86, sheen: { color: [0.35, 0.37, 0.40], rough: 0.7 } });
mat('Button', { color: srgb(0xe8e4dc), rough: 0.35 });
mat('Trousers', { color: srgb(0x2b2d33), rough: 0.8, sheen: { color: [0.10, 0.10, 0.12], rough: 0.6 } });
mat('Leather', { color: srgb(0x3a2418), rough: 0.42, clearcoat: { f: 0.25, r: 0.3 } });
mat('Metal', { color: srgb(0xb8b4ac), rough: 0.28, metal: 1 });
mat('ShoeLeather', { color: srgb(0x3b2318), rough: 0.42, clearcoat: { f: 0.22, r: 0.3 } });
mat('Sole', { color: srgb(0x1b1714), rough: 0.7 });

// skeleton nodes
const nodes = new Map();
for (const j of rig.spec) {
  const p = j.parent ? rig.spec.find((x) => x.name === j.parent).pos : [0, 0, 0];
  nodes.set(j.name, doc.createNode(j.name).setTranslation([j.pos[0] - p[0], j.pos[1] - p[1], j.pos[2] - p[2]]));
}
for (const j of rig.spec) if (j.parent) nodes.get(j.parent).addChild(nodes.get(j.name));
const ibm = new Float32Array(jointNames.length * 16);
rig.spec.forEach((j, i) => {
  const m = new THREE.Matrix4().makeTranslation(-j.pos[0], -j.pos[1], -j.pos[2]);
  ibm.set(m.elements, i * 16);
});
const skin = doc.createSkin('RohanSkin')
  .setSkeleton(nodes.get('Hips'))
  .setInverseBindMatrices(doc.createAccessor('IBM').setType('MAT4').setArray(ibm));
for (const n of jointNames) skin.addJoint(nodes.get(n));

const charRoot = doc.createNode('Rohan');
const armature = doc.createNode('Armature').addChild(nodes.get('Hips'));
charRoot.addChild(armature);
const scene = doc.createScene('Scene').addChild(charRoot);
doc.getRoot().setDefaultScene(scene);

let totalTris = 0;
for (const p of parts) {
  const { mesh } = p;
  const nv = mesh.positions.length / 3;
  const J = new Uint16Array(nv * 4);
  const Wt = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const pos = [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]];
    const { j, w } = p.weight(pos, i).finish(jointIndex);
    J.set(j, i * 4); Wt.set(w, i * 4);
  }
  const gm = doc.createMesh(p.name);
  const posA = doc.createAccessor().setType('VEC3').setArray(mesh.positions);
  const norA = doc.createAccessor().setType('VEC3').setArray(mesh.normals);
  const jA = doc.createAccessor().setType('VEC4').setArray(J);
  const wA = doc.createAccessor().setType('VEC4').setArray(Wt);
  const cA = p.colors ? doc.createAccessor().setType('VEC3').setArray(p.colors) : null;
  for (const [mName, idx] of p.groups) {
    if (!idx.length) continue;
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', posA).setAttribute('NORMAL', norA)
      .setAttribute('JOINTS_0', jA).setAttribute('WEIGHTS_0', wA)
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)))
      .setMaterial(mats[mName]);
    if (cA && mats[mName].getExtras().vertexColors) prim.setAttribute('COLOR_0', cA);
    gm.addPrimitive(prim);
    totalTris += idx.length / 3;
  }
  charRoot.addChild(doc.createNode(p.name).setMesh(gm).setSkin(skin));
}
log(`total triangles: ${totalTris}`);

// animations
for (const c of clips) {
  const anim = doc.createAnimation(c.name);
  const input = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(c.times));
  for (const tr of c.tracks) {
    const node = nodes.get(tr.bone);
    if (tr.q) {
      const s = doc.createAnimationSampler().setInput(input).setOutput(doc.createAccessor().setType('VEC4').setArray(new Float32Array(tr.q))).setInterpolation('LINEAR');
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath('rotation').setSampler(s));
    } else if (tr.p) {
      const s = doc.createAnimationSampler().setInput(input).setOutput(doc.createAccessor().setType('VEC3').setArray(new Float32Array(tr.p))).setInterpolation('LINEAR');
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath('translation').setSampler(s));
    }
  }
}

await MeshoptEncoder.ready;
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const glb = await io.writeBinary(doc);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, glb);
log(`wrote ${OUT} (${(glb.length / 1024).toFixed(0)} KB) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

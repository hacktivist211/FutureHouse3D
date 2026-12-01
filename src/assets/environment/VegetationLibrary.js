import * as THREE from 'three';
import {
  getCachedGeo,
  createRoundedBoxGeo,
  createLatheProfileGeo,
  createCurvedTubeGeo,
  createTaperedCylinderGeo,
  addContactShadow,
  tagSemantic
} from '../AssetUtils.js';

function mm(n) {
  return Math.round(n * 1000);
}

/**
 * Deterministic PRNG so botanical silhouettes are repeatable per seed.
 */
function createRng(seed = 1) {
  let s = (Math.floor(Math.abs(seed) * 9301 + 49297) >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getUnitPlaneGeo() {
  return getCachedGeo('veg_unit_plane_1x1', () => new THREE.PlaneGeometry(1, 1));
}

/**
 * Gently cupped 1x1 card anchored at bottom (y in [0, 1]) so wind-anchored
 * shrub and bougainvillea foliage pivots smoothly from branch attachment tips.
 */
function getBaseAnchoredCardGeo() {
  return getCachedGeo('veg_base_card_1x1', () => {
    const geo = new THREE.PlaneGeometry(1, 1, 2, 2);
    geo.translate(0, 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = -0.055 * (1.0 - 3.2 * x * x) * Math.sin(y * Math.PI * 0.85);
      pos.setZ(i, z);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Parabolic arched + V-creased pinnate palm frond geometry of unit length 1.0.
 * Base rests strictly at (0, 0, 0) (v = 0, position.y = 0) and rises monotonically
 * in local Y while arching backward along +Z so wind shader anchorBase=true pins
 * the frond base at the cane crownshaft and sways the outer drooping tip.
 */
function getPalmFrondGeo() {
  return getCachedGeo('veg_areca_palm_frond_v1', () => {
    const width = 0.46;
    const len = 1.0;
    const geo = new THREE.PlaneGeometry(width, len, 4, 10);
    const pos = geo.attributes.position;
    const hw = width * 0.5;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = (y + len * 0.5) / len; // 0 at crown base, 1 at tip
      const nx = x / hw; // -1..1

      const basePinch = 0.52 + 0.48 * Math.min(1, t / 0.16);
      const newX = x * basePinch;
      const newY = 0.90 * t - 0.10 * t * t;
      const spineZ = 0.56 * Math.pow(t, 1.85);
      const dihedral = Math.abs(nx) * 0.052 * Math.sin(Math.min(1, t * 1.04) * Math.PI);

      pos.setXYZ(i, newX, newY, spineZ + dihedral);
    }

    geo.computeVertexNormals();
    return geo;
  });
}

function mergeBufferGeometries(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = totalVerts < 65535 ? new Uint16Array(totalIdx) : new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    positions.set(pos.array, vOff * 3);
    if (norm) normals.set(norm.array, vOff * 3);
    if (uv) uvs.set(uv.array, vOff * 2);

    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) {
        indices[iOff + i] = idx[i] + vOff;
      }
      iOff += idx.length;
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices[iOff + i] = vOff + i;
      }
      iOff += pos.count;
    }
    vOff += pos.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * 3-card crossed ornamental fountain grass tuft geometry.
 * Bottom vertices rest strictly at local y = 0; top tips reach y = 0.45 m
 * matching MaterialManager's tuftGrass heightSpan=0.45 wind anchor.
 */
function getGrassTuftGeo() {
  return getCachedGeo('veg_grass_tuft_3card_v1', () => {
    const h = 0.45;
    const w = 0.46;
    const parts = [];
    for (let k = 0; k < 3; k++) {
      const p = new THREE.PlaneGeometry(w, h, 2, 3);
      p.translate(0, h * 0.5, 0);
      const pos = p.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const t = Math.max(0, y / h);
        pos.setZ(i, 0.038 * Math.pow(t, 1.7));
      }
      p.rotateY((k * Math.PI * 2) / 3);
      p.computeVertexNormals();
      parts.push(p);
    }
    const merged = mergeBufferGeometries(parts);
    parts.forEach((p) => p.dispose());
    return merged;
  });
}

/**
 * Sculpted 5-petal cupped hibiscus blossom geometry (radius ~0.064 m).
 */
function getHibiscusPetalsGeo() {
  return getCachedGeo('veg_hibiscus_petals_v1', () => {
    const parts = [];
    const pw = 0.052;
    const ph = 0.064;
    for (let k = 0; k < 5; k++) {
      const p = new THREE.PlaneGeometry(pw, ph, 3, 4);
      p.translate(0, ph * 0.5, 0);
      const pos = p.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const t = y / ph;
        const nx = x / (pw * 0.5);
        const flareW = 0.24 + 0.88 * Math.sin(Math.min(1, t * 0.78) * Math.PI);
        const cupZ = 0.015 * Math.sin(t * Math.PI) - 0.011 * t * t + 0.003 * Math.cos(nx * Math.PI * 1.5) * t;
        pos.setXYZ(i, x * flareW, y, cupZ);
      }
      p.rotateZ(0.18);
      p.rotateX(0.96);
      p.rotateY((k / 5) * Math.PI * 2);
      p.computeVertexNormals();
      parts.push(p);
    }
    const merged = mergeBufferGeometries(parts);
    parts.forEach((p) => p.dispose());
    return merged;
  });
}

/**
 * Sculpted 5-petal spiral-overlapping frangipani (Plumeria) blossom geometry.
 */
function getFrangipaniPetalsGeo() {
  return getCachedGeo('veg_frangipani_petals_v1', () => {
    const parts = [];
    const pw = 0.025;
    const ph = 0.038;
    for (let k = 0; k < 5; k++) {
      const p = new THREE.PlaneGeometry(pw, ph, 2, 3);
      p.translate(0, ph * 0.5, 0);
      const pos = p.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const t = y / ph;
        const ovalW = 0.34 + 0.72 * Math.sin(Math.min(1, t * 0.85) * Math.PI);
        const cupZ = 0.005 * Math.sin(t * Math.PI);
        pos.setXYZ(i, x * ovalW, y, cupZ);
      }
      p.rotateY(0.28);
      p.rotateX(1.12);
      p.rotateY((k / 5) * Math.PI * 2);
      p.computeVertexNormals();
      parts.push(p);
    }
    const merged = mergeBufferGeometries(parts);
    parts.forEach((p) => p.dispose());
    return merged;
  });
}

function getMaterialsPalette(materials = {}) {
  return {
    bark: materials.bark || materials.woodWalnut || materials.woodTeak || materials.interiorWall,
    cane: materials.foliageWarm || materials.woodOak || materials.woodTeak,
    ring: materials.foliageWarm
      ? (materials.woodOak || materials.bark)
      : (materials.woodWalnut || materials.bark || materials.woodTeak),
    soil: materials.soilBed || materials.soil || materials.darkGranite,
    stonePot: materials.planterStone || materials.slabConcrete || materials.exteriorStone,
    terracottaPot: materials.terracottaPot || materials.woodTeak,
    plinthDark: materials.darkGranite || materials.planterStone || materials.matteBlackMetal,
    rainLeaf: materials.leafRainTree || materials.foliageCluster || materials.foliage,
    neemLeaf: materials.leafNeem || materials.foliageCluster || materials.foliage,
    gulLeaf: materials.leafGulmohar || materials.foliageCluster || materials.foliage,
    gulFlower: materials.flowerGulmohar || materials.bougainvillea || materials.flowerHibiscus,
    palmFrond: materials.palmFrond || materials.foliageWarm || materials.foliage,
    shrubLeaf: materials.shrubLeaf || materials.leafNeem || materials.foliageCluster,
    frangLeaf: materials.leafFrangipani || materials.leafRainTree || materials.foliageCluster,
    frangFlower: materials.flowerFrangipani || materials.ceramicWhite,
    hibiscusFlower: materials.flowerHibiscus || materials.bougainvillea,
    bougainvillea: materials.bougainvillea || materials.flowerHibiscus,
    tuftGrass: materials.tuftGrass || materials.shrubLeaf || materials.foliage,
    stamenGold: materials.warmEmissive || materials.champagneMetal || materials.flowerFrangipani
  };
}

function enableShadows(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/**
 * Adds a cluster of crossed, naturally tilted leaf cards (no spherical blobs).
 */
function addFoliageCardCluster(parent, {
  mat,
  cx,
  cy,
  cz,
  scaleW,
  scaleH = scaleW,
  cards = 3,
  tiltBase = 0.35,
  tiltVar = 0.25,
  yawOffset = 0,
  baseAnchored = false,
  rng
}) {
  const geo = baseAnchored ? getBaseAnchoredCardGeo() : getUnitPlaneGeo();
  for (let i = 0; i < cards; i++) {
    const card = new THREE.Mesh(geo, mat);
    card.position.set(
      cx + (rng() - 0.5) * scaleW * 0.14,
      cy + (rng() - 0.5) * scaleH * 0.12,
      cz + (rng() - 0.5) * scaleW * 0.14
    );
    card.scale.set(scaleW * (0.9 + rng() * 0.2), scaleH * (0.9 + rng() * 0.2), 1);
    card.rotation.order = 'YXZ';
    card.rotation.y = yawOffset + (i / cards) * Math.PI + (rng() - 0.5) * 0.35;
    card.rotation.x = (i % 2 === 0 ? 1 : -1) * (tiltBase + rng() * tiltVar);
    card.rotation.z = (rng() - 0.5) * 0.28;
    enableShadows(card, true, true);
    parent.add(card);
  }
}

/**
 * Builds a grounded stone or terracotta planter filled with soilBed.
 * Returns { soilY, potWidth }.
 */
function buildPlanterBase(parent, materials, pal, {
  planterStyle = 'stone',
  planterWidth = 0.50,
  potHeight
}) {
  const w = planterWidth;
  const h = potHeight;

  if (planterStyle === 'terracotta') {
    const rBot = w * 0.33;
    const rMid = w * 0.45;
    const rTop = w * 0.49;
    const rRim = w * 0.52;
    const profile = [
      [0.0, 0.0],
      [rBot, 0.0],
      [rBot * 1.06, h * 0.08],
      [rMid, h * 0.56],
      [rTop, h * 0.86],
      [rRim, h * 0.90],
      [rRim, h * 0.99],
      [rTop * 0.96, h],
      [rTop * 0.86, h],
      [rTop * 0.84, h * 0.86]
    ];
    const pot = new THREE.Mesh(
      createLatheProfileGeo(`terra_${mm(w)}_${mm(h)}`, profile, 22),
      pal.terracottaPot
    );
    enableShadows(pot, true, true);
    parent.add(pot);

    const soil = new THREE.Mesh(
      createTaperedCylinderGeo(rTop * 0.84, rTop * 0.80, 0.04, 18),
      pal.soil
    );
    soil.position.y = h - 0.045;
    soil.receiveShadow = true;
    parent.add(soil);

    addContactShadow(parent, w * 1.18, w * 1.18, materials, 0.004);
    return { soilY: h - 0.032, potWidth: w };
  }

  // Architectural stone planter with dark shadow plinth + chamfered stone coping
  const plinthH = Math.min(0.045, h * 0.14);
  const plinth = new THREE.Mesh(
    createRoundedBoxGeo(w * 0.84, plinthH, w * 0.84, 0.008, 2),
    pal.plinthDark
  );
  plinth.position.y = plinthH * 0.5;
  enableShadows(plinth, true, true);
  parent.add(plinth);

  const rimH = Math.min(0.045, h * 0.14);
  const bodyH = Math.max(0.12, h - plinthH - rimH * 0.6);
  const body = new THREE.Mesh(
    createRoundedBoxGeo(w, bodyH, w, 0.022, 3),
    pal.stonePot
  );
  body.position.y = plinthH + bodyH * 0.5;
  enableShadows(body, true, true);
  parent.add(body);

  const rim = new THREE.Mesh(
    createRoundedBoxGeo(w + 0.036, rimH, w + 0.036, 0.012, 2),
    pal.stonePot
  );
  rim.position.y = h - rimH * 0.5;
  enableShadows(rim, true, true);
  parent.add(rim);

  const soil = new THREE.Mesh(
    createRoundedBoxGeo(w - 0.08, 0.04, w - 0.08, 0.008, 2),
    pal.soil
  );
  soil.position.y = h - 0.038;
  soil.receiveShadow = true;
  parent.add(soil);

  addContactShadow(parent, w * 1.22, w * 1.22, materials, 0.004);
  return { soilY: h - 0.025, potWidth: w };
}

/**
 * 1. Broad canopy Bengaluru Avenue Rain Tree (Samanea saman).
 */
export function createRainTree(materials, {
  height = 6.2,
  spread = 4.6,
  seed = 1,
  label = 'Bengaluru Avenue Rain Tree'
} = {}) {
  const group = new THREE.Group();
  group.name = 'BengaluruRainTree';
  const pal = getMaterialsPalette(materials);
  const rng = createRng(seed);
  const variant = ((Math.floor(seed) % 4) + 4) % 4;

  const sH = height / 6.2;
  const sW = spread / 4.6;
  const trunkH = height * 0.39;

  // Fluted root buttress base + flared collar
  const rootCollar = new THREE.Mesh(
    createTaperedCylinderGeo(0.22 * sW, 0.34 * sW, height * 0.10, 10),
    pal.bark
  );
  rootCollar.position.y = height * 0.05;
  enableShadows(rootCollar, true, true);
  group.add(rootCollar);

  for (let r = 0; r < 4; r++) {
    const ang = (r / 4) * Math.PI * 2 + variant * 0.45;
    const fin = new THREE.Mesh(
      createTaperedCylinderGeo(0.05 * sW, 0.13 * sW, height * 0.13, 7),
      pal.bark
    );
    fin.position.set(Math.cos(ang) * 0.16 * sW, height * 0.072, Math.sin(ang) * 0.16 * sW);
    fin.rotation.order = 'YXZ';
    fin.rotation.y = ang;
    fin.rotation.z = -0.34;
    enableShadows(fin, true, true);
    group.add(fin);
  }

  // Main bark trunk
  const trunk = new THREE.Mesh(
    createTaperedCylinderGeo(0.16 * sW, 0.23 * sW, trunkH, 10),
    pal.bark
  );
  trunk.position.y = trunkH * 0.5;
  trunk.rotation.z = (variant % 2 === 0 ? 1 : -1) * 0.04;
  enableShadows(trunk, true, true);
  group.add(trunk);

  // 3 sculptural curved primary scaffold limbs + secondary forked twigs
  const forkY = trunkH * 0.90;
  const limbAngles = [0.25, 2.35, 4.35];
  for (let i = 0; i < 3; i++) {
    const ang = limbAngles[i] + (rng() - 0.5) * 0.32;
    const reach = spread * (0.34 + rng() * 0.06);
    const tipY = height * (0.71 + rng() * 0.07);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    const pts = [
      [0, forkY, 0],
      [cosA * reach * 0.35, forkY + (tipY - forkY) * 0.48, sinA * reach * 0.35],
      [cosA * reach * 0.74, forkY + (tipY - forkY) * 0.85, sinA * reach * 0.74],
      [cosA * reach, tipY, sinA * reach]
    ];
    const limb = new THREE.Mesh(
      createCurvedTubeGeo(`rain_limb_${mm(height)}_${mm(spread)}_${variant}_${i}`, pts, 0.078 * sW, 10, 7),
      pal.bark
    );
    enableShadows(limb, true, true);
    group.add(limb);

    // 2 secondary spreading twigs per scaffold limb
    for (let t = 0; t < 2; t++) {
      const subAng = ang + (t === 0 ? -0.52 : 0.52);
      const subLen = spread * 0.24;
      const sx = cosA * reach * 0.72;
      const sy = forkY + (tipY - forkY) * 0.82;
      const sz = sinA * reach * 0.72;
      const twigPts = [
        [sx, sy, sz],
        [sx + Math.cos(subAng) * subLen * 0.55, sy + 0.22 * sH, sz + Math.sin(subAng) * subLen * 0.55],
        [sx + Math.cos(subAng) * subLen, sy + 0.36 * sH, sz + Math.sin(subAng) * subLen]
      ];
      const twig = new THREE.Mesh(
        createCurvedTubeGeo(`rain_twig_${mm(height)}_${mm(spread)}_${variant}_${i}_${t}`, twigPts, 0.036 * sW, 7, 6),
        pal.bark
      );
      enableShadows(twig, true, false);
      group.add(twig);
    }
  }

  // Broad umbrella dome of 22 intersecting matte leafRainTree crossed cards (no spherical balls)
  const canopySpecs = [
    { x: 0, y: height * 0.84, z: 0, w: spread * 0.46, h: spread * 0.36, cards: 4, tilt: 0.22 },
    { x: spread * 0.32, y: height * 0.75, z: spread * 0.14, w: spread * 0.42, h: spread * 0.34, cards: 3, tilt: 0.32 },
    { x: -spread * 0.31, y: height * 0.76, z: spread * 0.16, w: spread * 0.42, h: spread * 0.34, cards: 3, tilt: 0.34 },
    { x: 0.08 * spread, y: height * 0.74, z: -spread * 0.33, w: spread * 0.42, h: spread * 0.34, cards: 3, tilt: 0.30 },
    { x: -0.14 * spread, y: height * 0.72, z: spread * 0.32, w: spread * 0.40, h: spread * 0.32, cards: 3, tilt: 0.38 },
    { x: spread * 0.22, y: height * 0.81, z: -spread * 0.20, w: spread * 0.38, h: spread * 0.30, cards: 3, tilt: 0.25 },
    { x: -spread * 0.22, y: height * 0.81, z: -spread * 0.18, w: spread * 0.38, h: spread * 0.30, cards: 3, tilt: 0.26 }
  ];

  for (let c = 0; c < canopySpecs.length; c++) {
    const sp = canopySpecs[c];
    addFoliageCardCluster(group, {
      mat: pal.rainLeaf,
      cx: sp.x,
      cy: sp.y,
      cz: sp.z,
      scaleW: sp.w,
      scaleH: sp.h,
      cards: sp.cards,
      tiltBase: sp.tilt,
      tiltVar: 0.24,
      yawOffset: c * 0.55 + rng() * 0.4,
      rng
    });
  }

  group.rotation.y = variant * 1.15;
  addContactShadow(group, spread * 0.68, spread * 0.68, materials, 0.008);
  tagSemantic(group, {
    name: label,
    category: 'Greenery',
    floor: 'Site',
    room: 'Neighborhood Avenue',
    description: 'Broad canopy Samanea saman avenue shade tree',
    priority: 2
  });
  return group;
}

/**
 * 2. Tall airy Indian Neem Tree (Azadirachta indica) with open daylight-filtering crown.
 */
export function createNeemTree(materials, {
  height = 5.4,
  spread = 3.2,
  seed = 1,
  label = 'Indian Neem Tree'
} = {}) {
  const group = new THREE.Group();
  group.name = 'IndianNeemTree';
  const pal = getMaterialsPalette(materials);
  const rng = createRng(seed);
  const variant = ((Math.floor(seed) % 4) + 4) % 4;

  const sH = height / 5.4;
  const sW = spread / 3.2;

  // Slightly sinuous ascending trunk via CatmullRom tube + root flare
  const collar = new THREE.Mesh(
    createTaperedCylinderGeo(0.14 * sW, 0.21 * sW, height * 0.09, 9),
    pal.bark
  );
  collar.position.y = height * 0.045;
  enableShadows(collar, true, true);
  group.add(collar);

  const bend = (variant % 2 === 0 ? 1 : -1) * 0.11 * sW;
  const trunkPts = [
    [0, 0, 0],
    [bend * 0.5, height * 0.22, -bend * 0.3],
    [-bend * 0.35, height * 0.42, bend * 0.4],
    [bend * 0.2, height * 0.56, 0]
  ];
  const trunk = new THREE.Mesh(
    createCurvedTubeGeo(`neem_trunk_${mm(height)}_${mm(spread)}_${variant}`, trunkPts, 0.11 * sW, 10, 7),
    pal.bark
  );
  enableShadows(trunk, true, true);
  group.add(trunk);

  // Bifurcating ascending upper limbs
  const forkBase = trunkPts[3];
  const limbCount = 4;
  for (let i = 0; i < limbCount; i++) {
    const ang = (i / limbCount) * Math.PI * 2 + 0.35 + rng() * 0.25;
    const r = spread * (0.26 + rng() * 0.08);
    const tipY = height * (0.76 + (i % 2) * 0.09);
    const limbPts = [
      forkBase,
      [forkBase[0] + Math.cos(ang) * r * 0.45, forkBase[1] + (tipY - forkBase[1]) * 0.52, forkBase[2] + Math.sin(ang) * r * 0.45],
      [forkBase[0] + Math.cos(ang) * r, tipY, forkBase[2] + Math.sin(ang) * r]
    ];
    const limb = new THREE.Mesh(
      createCurvedTubeGeo(`neem_limb_${mm(height)}_${mm(spread)}_${variant}_${i}`, limbPts, 0.045 * sW, 8, 6),
      pal.bark
    );
    enableShadows(limb, true, true);
    group.add(limb);
  }

  // Open feathery multi-tier leafNeem clusters showing authentic daylight gaps
  const tiers = [
    { x: 0, y: height * 0.88, z: 0, s: spread * 0.42, cards: 3 },
    { x: spread * 0.27, y: height * 0.78, z: spread * 0.10, s: spread * 0.38, cards: 3 },
    { x: -spread * 0.25, y: height * 0.76, z: spread * 0.18, s: spread * 0.37, cards: 3 },
    { x: 0.04 * spread, y: height * 0.73, z: -spread * 0.27, s: spread * 0.38, cards: 3 },
    { x: -spread * 0.22, y: height * 0.62, z: -spread * 0.16, s: spread * 0.34, cards: 3 },
    { x: spread * 0.18, y: height * 0.60, z: spread * 0.22, s: spread * 0.34, cards: 3 }
  ];

  for (let i = 0; i < tiers.length; i++) {
    const tr = tiers[i];
    addFoliageCardCluster(group, {
      mat: pal.neemLeaf,
      cx: tr.x,
      cy: tr.y,
      cz: tr.z,
      scaleW: tr.s,
      scaleH: tr.s * 0.92,
      cards: tr.cards,
      tiltBase: 0.38,
      tiltVar: 0.30,
      yawOffset: i * 0.8 + rng() * 0.4,
      rng
    });
  }

  group.rotation.y = variant * 1.4;
  addContactShadow(group, spread * 0.64, spread * 0.64, materials, 0.008);
  tagSemantic(group, {
    name: label,
    category: 'Greenery',
    floor: 'Site',
    room: 'Neighborhood Avenue',
    description: 'Azadirachta indica canopy tree with fine serrated foliage',
    priority: 2
  });
  return group;
}

/**
 * 3. Ornamental Gulmohar Blossom Tree (Delonix regia) in warm coral-vermilion bloom.
 */
export function createGulmoharTree(materials, {
  height = 5.0,
  spread = 4.4,
  seed = 1,
  label = 'Gulmohar Blossom Tree'
} = {}) {
  const group = new THREE.Group();
  group.name = 'GulmoharBlossomTree';
  const pal = getMaterialsPalette(materials);
  const rng = createRng(seed);
  const variant = ((Math.floor(seed) % 4) + 4) % 4;

  const sW = spread / 4.4;
  const trunkH = height * 0.33;

  // Low-forking gnarled trunk + base flare
  const rootBase = new THREE.Mesh(
    createTaperedCylinderGeo(0.18 * sW, 0.28 * sW, height * 0.09, 10),
    pal.bark
  );
  rootBase.position.y = height * 0.045;
  enableShadows(rootBase, true, true);
  group.add(rootBase);

  const trunk = new THREE.Mesh(
    createTaperedCylinderGeo(0.14 * sW, 0.19 * sW, trunkH, 9),
    pal.bark
  );
  trunk.position.y = trunkH * 0.5;
  trunk.rotation.z = (variant % 2 === 0 ? -1 : 1) * 0.05;
  enableShadows(trunk, true, true);
  group.add(trunk);

  // 4 broad-spreading horizontal-arching limbs forming wide architectural crown
  const forkY = trunkH * 0.90;
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.4 + rng() * 0.3;
    const reach = spread * (0.35 + rng() * 0.06);
    const tipY = height * (0.69 + (i % 2) * 0.06);
    const limbPts = [
      [0, forkY, 0],
      [Math.cos(ang) * reach * 0.42, forkY + (tipY - forkY) * 0.58, Math.sin(ang) * reach * 0.42],
      [Math.cos(ang) * reach, tipY, Math.sin(ang) * reach]
    ];
    const limb = new THREE.Mesh(
      createCurvedTubeGeo(`gul_limb_${mm(height)}_${mm(spread)}_${variant}_${i}`, limbPts, 0.058 * sW, 9, 7),
      pal.bark
    );
    enableShadows(limb, true, true);
    group.add(limb);
  }

  // Layered flat-umbrella bipinnate green foliage + fiery scarlet-orange blossom crown
  const crownPods = [
    { x: 0, y: height * 0.77, z: 0, w: spread * 0.46, h: spread * 0.34, bloomY: height * 0.85, bloomW: spread * 0.38 },
    { x: spread * 0.31, y: height * 0.71, z: spread * 0.12, w: spread * 0.40, h: spread * 0.30, bloomY: height * 0.78, bloomW: spread * 0.32 },
    { x: -spread * 0.30, y: height * 0.72, z: spread * 0.16, w: spread * 0.40, h: spread * 0.30, bloomY: height * 0.79, bloomW: spread * 0.32 },
    { x: 0.06 * spread, y: height * 0.70, z: -spread * 0.31, w: spread * 0.40, h: spread * 0.30, bloomY: height * 0.77, bloomW: spread * 0.32 },
    { x: -0.10 * spread, y: height * 0.69, z: spread * 0.30, w: spread * 0.38, h: spread * 0.28, bloomY: height * 0.76, bloomW: spread * 0.30 }
  ];

  for (let i = 0; i < crownPods.length; i++) {
    const pod = crownPods[i];
    addFoliageCardCluster(group, {
      mat: pal.gulLeaf,
      cx: pod.x,
      cy: pod.y,
      cz: pod.z,
      scaleW: pod.w,
      scaleH: pod.h,
      cards: 3,
      tiltBase: 0.20,
      tiltVar: 0.22,
      yawOffset: i * 0.65,
      rng
    });
    // Sun-kissed coral blossoms perched across the upper crown
    addFoliageCardCluster(group, {
      mat: pal.gulFlower,
      cx: pod.x + (rng() - 0.5) * 0.15,
      cy: pod.bloomY,
      cz: pod.z + (rng() - 0.5) * 0.15,
      scaleW: pod.bloomW,
      scaleH: pod.bloomW * 0.78,
      cards: 2 + (i === 0 ? 1 : 0),
      tiltBase: 0.18,
      tiltVar: 0.24,
      yawOffset: i * 0.95 + 0.3,
      rng
    });
  }

  group.rotation.y = variant * 1.25;
  addContactShadow(group, spread * 0.66, spread * 0.66, materials, 0.008);
  tagSemantic(group, {
    name: label,
    category: 'Greenery',
    floor: 'Site',
    room: 'Neighborhood Avenue',
    description: 'Delonix regia ornamental street tree in warm coral bloom',
    priority: 2
  });
  return group;
}

/**
 * 4. Clustered Tropical Areca Palm (Dypsis lutescens) with ringed bamboo-cane culms
 * and 10-14 parabolic arched curved pinnate frond meshes.
 */
export function createArecaPalm(materials, {
  height = 2.6,
  stems = 3,
  inPlanter = false,
  planterStyle = 'stone',
  planterWidth = 0.50,
  label = 'Areca Palm',
  upperParts = null,
  cutH = 1.15
} = {}) {
  const group = new THREE.Group();
  group.name = 'ArecaPalm';
  const pal = getMaterialsPalette(materials);
  const rng = createRng(Math.round(height * 100) + stems * 17);

  let baseY = 0;
  if (inPlanter) {
    const potH = Math.min(planterWidth * 0.88, Math.max(0.24, height * 0.30));
    const res = buildPlanterBase(group, materials, pal, {
      planterStyle,
      planterWidth,
      potHeight: potH
    });
    baseY = res.soilY;
  } else {
    addContactShadow(group, 0.75 * (height / 2.6), 0.75 * (height / 2.6), materials, 0.005);
  }

  const palmSpan = inPlanter ? Math.max(height * 0.68, height - baseY) : height;
  const stemCount = Math.max(1, Math.min(6, Math.round(stems)));
  const totalFronds = Math.max(10, Math.min(14, stemCount * 4 + (stemCount <= 2 ? 4 : 1)));
  const frondGeo = getPalmFrondGeo();

  const markCut = (obj, objTopY) => {
    if (Array.isArray(upperParts) && objTopY > cutH) {
      upperParts.push(obj);
    }
  };

  let frondsRemaining = totalFronds;
  for (let s = 0; s < stemCount; s++) {
    const isHero = s === 0;
    const stemRatio = isHero ? 1.0 : 0.72 + (s % 2) * 0.14;
    const stemH = palmSpan * 0.64 * stemRatio;
    const stemAng = (s / stemCount) * Math.PI * 2 + 0.35;
    const spreadBase = stemCount === 1 ? 0 : (inPlanter ? Math.min(0.055, planterWidth * 0.11) : 0.055);
    const leanOut = stemCount === 1 ? 0.03 : 0.09 + (s % 2) * 0.04;

    const sx0 = Math.cos(stemAng) * spreadBase;
    const sz0 = Math.sin(stemAng) * spreadBase;
    const sxTop = sx0 + Math.cos(stemAng) * stemH * leanOut;
    const szTop = sz0 + Math.sin(stemAng) * stemH * leanOut;
    const syTop = baseY + stemH;

    const rBot = (0.022 + 0.008 * Math.min(1.4, palmSpan / 2.0)) * (isHero ? 1.0 : 0.86);
    const rTop = rBot * 0.68;

    const canePts = [
      [sx0, baseY, sz0],
      [(sx0 + sxTop) * 0.45, baseY + stemH * 0.52, (sz0 + szTop) * 0.45],
      [sxTop, syTop, szTop]
    ];
    const cane = new THREE.Mesh(
      createCurvedTubeGeo(`areca_cane_${mm(stemH)}_${mm(rBot)}_${s}`, canePts, (rBot + rTop) * 0.5, 8, 7),
      pal.cane
    );
    enableShadows(cane, true, true);
    group.add(cane);
    markCut(cane, syTop);

    // Banded bamboo-cane node rings along culm
    const ringCount = Math.max(3, Math.round(stemH / 0.24));
    for (let k = 1; k < ringCount; k++) {
      const t = k / ringCount;
      const rx = THREE.MathUtils.lerp(sx0, sxTop, t);
      const ry = baseY + stemH * t;
      const rz = THREE.MathUtils.lerp(sz0, szTop, t);
      const rRing = THREE.MathUtils.lerp(rBot, rTop, t) * 1.18;
      const ring = new THREE.Mesh(
        createTaperedCylinderGeo(rRing, rRing, 0.015, 10),
        pal.ring
      );
      ring.position.set(rx, ry, rz);
      group.add(ring);
      markCut(ring, ry);
    }

    // Green crownshaft collar at top of culm where fronds emerge
    const sheathH = Math.min(0.24, stemH * 0.22);
    const sheath = new THREE.Mesh(
      createTaperedCylinderGeo(rTop * 1.15, rTop * 1.32, sheathH, 10),
      pal.cane
    );
    sheath.position.set(sxTop, syTop - sheathH * 0.35, szTop);
    enableShadows(sheath, true, true);
    group.add(sheath);
    markCut(sheath, syTop);

    // Allocate arched curved pinnate fronds cleanly around this stem crown
    const stemsLeft = stemCount - s;
    const frondsHere = s === stemCount - 1
      ? frondsRemaining
      : Math.max(3, Math.round(frondsRemaining / stemsLeft));
    frondsRemaining -= frondsHere;

    for (let f = 0; f < frondsHere; f++) {
      const fAzimuth = (f / frondsHere) * Math.PI * 2 + stemAng + (rng() - 0.5) * 0.32;
      const isUpperSpear = f === 0 && frondsHere >= 4;
      const frondLen = palmSpan * (isUpperSpear ? 0.38 : 0.44 + rng() * 0.08) * (isHero ? 1.0 : 0.90);
      const pitchOut = isUpperSpear
        ? 0.38 + rng() * 0.14
        : 0.68 + (f / frondsHere) * 0.38;

      const frond = new THREE.Mesh(frondGeo, pal.palmFrond);
      frond.position.set(sxTop, syTop, szTop);
      frond.scale.set(frondLen, frondLen, frondLen);
      frond.rotation.order = 'YXZ';
      frond.rotation.y = fAzimuth;
      frond.rotation.x = pitchOut;
      frond.rotation.z = (rng() - 0.5) * 0.22;
      enableShadows(frond, true, true);
      group.add(frond);
      markCut(frond, syTop + frondLen * 0.5);
    }
  }

  tagSemantic(group, {
    name: label,
    category: 'Greenery',
    floor: 'Site',
    room: inPlanter ? 'Architectural Planter' : 'Landscape Bed',
    description: 'Clustered tropical Areca palm with arching pinnate fronds',
    priority: 2.5
  });
  return group;
}

/**
 * 5. Flowering Indian Ornamental Shrub:
 *    - 'hibiscus': woody forked stems, shrubLeaf sprays, 3D 5-petal star crimson blooms + gold stamen tips
 *    - 'frangipani': stout forked bark stems, broad leafFrangipani rosettes, ivory-gold spiral blossoms
 *    - 'bougainvillea': arching woody stems, green shrubLeaf base, cascading papery magenta bract clusters
 */
export function createFloweringShrub(materials, {
  species = 'hibiscus',
  height = 1.0,
  seed = 1,
  inPlanter = false,
  planterStyle = 'terracotta',
  planterWidth = 0.40,
  label,
  upperParts = null,
  cutH = 1.15
} = {}) {
  const sp = ['hibiscus', 'bougainvillea', 'frangipani'].includes(species) ? species : 'hibiscus';
  const defaultLabels = {
    hibiscus: 'Tropical Hibiscus Shrub',
    bougainvillea: 'Bougainvillea Flowering Shrub',
    frangipani: 'Frangipani Ornamental Shrub'
  };
  const descriptions = {
    hibiscus: 'Hibiscus rosa-sinensis garden shrub with crimson five-petal star blooms',
    bougainvillea: 'Vibrant magenta papery bougainvillea shrub over woody arching stems',
    frangipani: 'Plumeria rubra ornamental shrub with sculptural forks and ivory-gold blooms'
  };

  const group = new THREE.Group();
  group.name = `Shrub_${sp}`;
  const pal = getMaterialsPalette(materials);
  const rng = createRng(seed + sp.length * 31);

  let baseY = 0;
  if (inPlanter) {
    const potH = Math.min(planterWidth * 0.85, Math.max(0.20, height * 0.32));
    const res = buildPlanterBase(group, materials, pal, {
      planterStyle,
      planterWidth,
      potHeight: potH
    });
    baseY = res.soilY;
  } else {
    addContactShadow(group, height * 0.95, height * 0.95, materials, 0.005);
  }

  const shrubH = inPlanter ? Math.max(height * 0.65, height - baseY) : height;
  const markCut = (obj, objTopY) => {
    if (Array.isArray(upperParts) && objTopY > cutH) {
      upperParts.push(obj);
    }
  };

  // Woody branching armature
  const branchCount = sp === 'frangipani' ? 3 : 4;
  const branchTips = [];
  const thickScale = sp === 'frangipani' ? 1.55 : 1.0;

  for (let b = 0; b < branchCount; b++) {
    const ang = (b / branchCount) * Math.PI * 2 + rng() * 0.45;
    const reach = shrubH * (sp === 'bougainvillea' ? 0.30 : 0.25) * (0.85 + rng() * 0.3);
    const tipY = baseY + shrubH * (0.48 + rng() * 0.18);
    const tipX = Math.cos(ang) * reach;
    const tipZ = Math.sin(ang) * reach;
    branchTips.push({ x: tipX, y: tipY, z: tipZ, ang });

    const rBot = 0.018 * thickScale * (shrubH / 1.0);
    const rTop = 0.010 * thickScale * (shrubH / 1.0);
    const pts = [
      [0, baseY, 0],
      [tipX * 0.45, baseY + (tipY - baseY) * 0.55, tipZ * 0.45],
      [tipX, tipY, tipZ]
    ];
    const stem = new THREE.Mesh(
      createCurvedTubeGeo(`shrub_stem_${sp}_${mm(shrubH)}_${b}`, pts, (rBot + rTop) * 0.5, 6, 6),
      pal.bark
    );
    enableShadows(stem, true, true);
    group.add(stem);
    markCut(stem, tipY);
  }

  // Central crown tip
  branchTips.push({ x: 0, y: baseY + shrubH * 0.60, z: 0, ang: 0 });

  // Foliage cards anchored at branch tips
  const leafScale = shrubH * (sp === 'frangipani' ? 0.52 : 0.46);
  const leafMat = sp === 'frangipani' ? pal.frangLeaf : pal.shrubLeaf;

  for (let i = 0; i < branchTips.length; i++) {
    const tip = branchTips[i];
    addFoliageCardCluster(group, {
      mat: leafMat,
      cx: tip.x,
      cy: tip.y - leafScale * 0.14,
      cz: tip.z,
      scaleW: leafScale * 1.15,
      scaleH: leafScale,
      cards: 3,
      tiltBase: 0.32,
      tiltVar: 0.25,
      yawOffset: tip.ang + i * 0.5,
      baseAnchored: sp !== 'frangipani',
      rng
    });

    if (sp === 'bougainvillea') {
      // Cascading papery magenta bougainvillea bract clusters
      addFoliageCardCluster(group, {
        mat: pal.bougainvillea,
        cx: tip.x * 1.12,
        cy: tip.y + leafScale * 0.06,
        cz: tip.z * 1.12,
        scaleW: leafScale * 0.96,
        scaleH: leafScale * 0.92,
        cards: 3,
        tiltBase: 0.38,
        tiltVar: 0.30,
        yawOffset: tip.ang + 0.4,
        baseAnchored: true,
        rng
      });
    }
  }

  // Sculpted 3D blossoms for Hibiscus & Frangipani
  if (sp === 'hibiscus') {
    const petalGeo = getHibiscusPetalsGeo();
    const stamenGeo = createTaperedCylinderGeo(0.0022, 0.0032, 0.052, 6);
    const antherGeo = createTaperedCylinderGeo(0.0052, 0.0034, 0.011, 6);

    for (let i = 0; i < branchTips.length; i++) {
      const tip = branchTips[i];
      const bloomsHere = i === branchTips.length - 1 ? 2 : 2;
      for (let f = 0; f < bloomsHere; f++) {
        const flower = new THREE.Group();
        const fScale = Math.max(0.75, Math.min(1.25, shrubH / 0.95));
        const petals = new THREE.Mesh(petalGeo, pal.hibiscusFlower);
        enableShadows(petals, true, false);
        flower.add(petals);

        const stamen = new THREE.Mesh(stamenGeo, pal.hibiscusFlower);
        stamen.position.y = 0.026;
        flower.add(stamen);

        const anther = new THREE.Mesh(antherGeo, pal.stamenGold);
        anther.position.y = 0.053;
        flower.add(anther);

        const az = tip.ang + (f - 0.5) * 0.9 + rng() * 0.35;
        flower.position.set(
          tip.x + Math.cos(az) * leafScale * 0.34,
          tip.y + leafScale * (0.36 + rng() * 0.20),
          tip.z + Math.sin(az) * leafScale * 0.34
        );
        flower.scale.setScalar(fScale);
        flower.rotation.order = 'YXZ';
        flower.rotation.y = az;
        flower.rotation.x = 0.35 + rng() * 0.35;
        group.add(flower);
        markCut(flower, flower.position.y);
      }
    }
  } else if (sp === 'frangipani') {
    const petalGeo = getFrangipaniPetalsGeo();
    const centerGeo = createTaperedCylinderGeo(0.006, 0.0035, 0.009, 7);

    for (let i = 0; i < branchTips.length; i++) {
      const tip = branchTips[i];
      // Corymb cluster of 3 ivory-gold blossoms at each stout fork tip
      for (let f = 0; f < 3; f++) {
        const flower = new THREE.Group();
        const petals = new THREE.Mesh(petalGeo, pal.frangFlower);
        enableShadows(petals, true, false);
        flower.add(petals);

        const nectar = new THREE.Mesh(centerGeo, pal.stamenGold);
        nectar.position.y = 0.006;
        flower.add(nectar);

        const cAng = (f / 3) * Math.PI * 2 + i * 0.8;
        flower.position.set(
          tip.x + Math.cos(cAng) * 0.045,
          tip.y + leafScale * 0.24 + (f === 0 ? 0.02 : 0),
          tip.z + Math.sin(cAng) * 0.045
        );
        flower.scale.setScalar(Math.max(0.85, shrubH / 0.95));
        flower.rotation.order = 'YXZ';
        flower.rotation.y = cAng;
        flower.rotation.x = 0.25 + rng() * 0.25;
        group.add(flower);
        markCut(flower, flower.position.y);
      }
    }
  }

  if (Array.isArray(upperParts)) {
    group.traverse((child) => {
      if (child.isMesh && !upperParts.includes(child) && child.position.y > cutH) {
        upperParts.push(child);
      }
    });
  }

  tagSemantic(group, {
    name: label || defaultLabels[sp],
    category: 'Greenery',
    floor: 'Site',
    room: inPlanter ? 'Architectural Planter' : 'Garden Bed',
    description: descriptions[sp],
    priority: inPlanter ? 2.2 : 2
  });
  return group;
}

/**
 * 6. High-efficiency InstancedMesh grass tuft batch (bottom edge at y = 0).
 * Marked with ignoreHover = true so tiny grass blades never steal pointer hover focus.
 */
export function createGrassTuftBatch(materials, worldPositions = []) {
  const pal = getMaterialsPalette(materials);
  if (!Array.isArray(worldPositions) || worldPositions.length === 0) {
    const empty = new THREE.Group();
    empty.name = 'OrnamentalGrassTuftBatch';
    empty.userData.ignoreHover = true;
    return empty;
  }

  const geo = getGrassTuftGeo();
  const mesh = new THREE.InstancedMesh(geo, pal.tuftGrass, worldPositions.length);
  mesh.name = 'OrnamentalGrassTuftBatch';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.ignoreHover = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < worldPositions.length; i++) {
    const p = worldPositions[i] || {};
    const sc = p.scale ?? 1.0;
    dummy.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    dummy.rotation.set(0, p.rotY ?? 0, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }

  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

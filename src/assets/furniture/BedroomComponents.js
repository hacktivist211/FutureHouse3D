import * as THREE from 'three';
import {
  getCachedGeo,
  createRoundedBoxGeo,
  createLoftedCushionGeo,
  createPinchedPillowGeo,
  createDuvetFoldGeo,
  createLatheProfileGeo,
  createCurvedTubeGeo,
  createTaperedCylinderGeo,
  addContactShadow,
  tagSemantic
} from '../AssetUtils.js';

function pickMat(materials, primary, fallback) {
  return materials?.[primary] || materials?.[fallback];
}

function makeMesh(geo, material, {
  pos = null,
  rot = null,
  castShadow = true,
  receiveShadow = true,
  name = ''
} = {}) {
  const mesh = new THREE.Mesh(geo, material);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  if (name) mesh.name = name;
  return mesh;
}

function createBrassKnob(materials, keyPrefix = 'knob') {
  const geo = createLatheProfileGeo(`${keyPrefix}_brass_knob`, [
    [0.000, 0.000],
    [0.008, 0.000],
    [0.007, 0.007],
    [0.014, 0.011],
    [0.015, 0.017],
    [0.010, 0.021],
    [0.000, 0.022]
  ], 18);
  const mesh = makeMesh(geo, pickMat(materials, 'champagneMetal', 'darkBronze'));
  mesh.rotation.x = Math.PI * 0.5;
  return mesh;
}

function createBarHandle(materials, length, thickness = 0.012, depth = 0.022) {
  const handleGroup = new THREE.Group();
  const brass = pickMat(materials, 'champagneMetal', 'darkBronze');
  const barGeo = createRoundedBoxGeo(thickness, length, thickness, 0.003, 2);
  const bar = makeMesh(barGeo, brass, { pos: [0, 0, depth] });
  handleGroup.add(bar);

  const standOffLen = depth;
  const standOffGeo = createTaperedCylinderGeo(thickness * 0.42, thickness * 0.48, standOffLen, 10);
  for (const sy of [-length * 0.36, length * 0.36]) {
    const post = makeMesh(standOffGeo, brass, {
      pos: [0, sy, standOffLen * 0.5],
      rot: [Math.PI * 0.5, 0, 0]
    });
    handleGroup.add(post);
  }
  return handleGroup;
}

/**
 * Creates a modern minimalist upholstered platform bed assembly.
 * Local coordinates: y = 0 at floor, centered at X = 0, Z = 0, headboard at -Z facing +Z.
 */
export function createBedAssembly(materials, {
  bedW = 1.62,
  bedD = 2.02,
  cutH = 1.14,
  floorLabel = '',
  roomName = 'Bedroom'
} = {}) {
  const group = new THREE.Group();
  group.name = 'BedAssembly';
  const upperParts = [];

  const walnutMat = pickMat(materials, 'woodWalnut', 'woodTeak');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');
  const padMat = pickMat(materials, 'fabricTaupe', 'bedFabric');
  const sheetMat = pickMat(materials, 'bedSheet', 'fabricCream');
  const cuffMat = pickMat(materials, 'fabricCream', 'bedSheet');

  // 1. Inset corner legs & recessed under-plinth
  const legH = 0.095;
  const legGeo = createRoundedBoxGeo(0.062, legH, 0.062, 0.012, 3);
  const ferruleGeo = createRoundedBoxGeo(0.066, 0.018, 0.066, 0.006, 2);
  const legOffX = bedW * 0.5 - 0.13;
  const legOffZ = bedD * 0.5 - 0.13;
  for (const lx of [-legOffX, legOffX]) {
    for (const lz of [-legOffZ, legOffZ]) {
      group.add(makeMesh(legGeo, walnutMat, { pos: [lx, legH * 0.5, lz] }));
      group.add(makeMesh(ferruleGeo, brassMat, { pos: [lx, 0.009, lz] }));
    }
  }
  group.add(makeMesh(legGeo, walnutMat, { pos: [0, legH * 0.5, 0] }));

  const subPlinthGeo = createRoundedBoxGeo(bedW - 0.18, 0.075, bedD - 0.18, 0.014, 2);
  group.add(makeMesh(subPlinthGeo, walnutMat, { pos: [0, 0.1225, 0] }));

  // Main walnut platform surround (y = 0.15..0.255)
  const frameGeo = createRoundedBoxGeo(bedW, 0.105, bedD, 0.022, 3);
  group.add(makeMesh(frameGeo, walnutMat, { pos: [0, 0.2025, 0] }));

  // 2. Sculpted upholstered headboard split cleanly at cutH
  const hbW = bedW + 0.08;
  const hbThickness = 0.062;
  const hbBackZ = -bedD * 0.5;
  const hbCenterZ = hbBackZ + hbThickness * 0.5;
  const hbTop = 1.20;
  const splitY = Math.min(hbTop, Math.max(0.45, cutH - 0.01));

  // Lower headboard panel (y = 0..splitY)
  const hbLowGeo = createRoundedBoxGeo(hbW, splitY, hbThickness, 0.014, 3);
  group.add(makeMesh(hbLowGeo, walnutMat, { pos: [0, splitY * 0.5, hbCenterZ] }));

  // Brass vertical reveal inlays on lower headboard
  const frontZ = hbBackZ + hbThickness + 0.002;
  const centerInlayH = Math.max(0.1, splitY - 0.28);
  const centerInlayGeo = createRoundedBoxGeo(0.016, centerInlayH, 0.008, 0.002, 2);
  group.add(makeMesh(centerInlayGeo, brassMat, { pos: [0, 0.26 + centerInlayH * 0.5, frontZ] }));

  const sideInlayH = Math.max(0.1, splitY - 0.06);
  const sideInlayGeo = createRoundedBoxGeo(0.012, sideInlayH, 0.008, 0.002, 2);
  for (const sx of [-1, 1]) {
    group.add(makeMesh(sideInlayGeo, brassMat, {
      pos: [sx * (hbW * 0.5 - 0.042), 0.04 + sideInlayH * 0.5, frontZ]
    }));
  }

  // Twin cushioned lofted panels facing +Z
  const padBottom = 0.34;
  const padTop = Math.min(1.10, splitY - 0.025);
  const padH = Math.max(0.20, padTop - padBottom);
  const padW = (hbW - 0.14) * 0.48;
  const padGeo = createLoftedCushionGeo(padW, 0.064, padH, 0.020, 12);
  for (const sx of [-1, 1]) {
    group.add(makeMesh(padGeo, padMat, {
      pos: [sx * (padW * 0.5 + 0.016), padBottom + padH * 0.5, hbBackZ + hbThickness + 0.028],
      rot: [Math.PI * 0.5, 0, 0]
    }));
  }

  // Upper crest pushed to upperParts if headboard exceeds cutH
  if (hbTop > cutH && hbTop - splitY > 0.005) {
    const crestH = hbTop - splitY;
    const crestGeo = createRoundedBoxGeo(hbW, crestH, hbThickness + 0.004, 0.012, 3);
    const crestMesh = makeMesh(crestGeo, walnutMat, {
      pos: [0, splitY + crestH * 0.5, hbCenterZ]
    });
    group.add(crestMesh);
    upperParts.push(crestMesh);

    const trimGeo = createRoundedBoxGeo(hbW - 0.024, 0.009, hbThickness + 0.008, 0.003, 2);
    const trimMesh = makeMesh(trimGeo, brassMat, {
      pos: [0, splitY + 0.005, hbCenterZ]
    });
    group.add(trimMesh);
    upperParts.push(trimMesh);

    const upperInlayH = Math.max(0.01, crestH - 0.016);
    const upperSideInlayGeo = createRoundedBoxGeo(0.012, upperInlayH, 0.008, 0.002, 2);
    for (const sx of [-1, 1]) {
      const sideCap = makeMesh(upperSideInlayGeo, brassMat, {
        pos: [sx * (hbW * 0.5 - 0.042), splitY + 0.008 + upperInlayH * 0.5, frontZ]
      });
      group.add(sideCap);
      upperParts.push(sideCap);
    }
  }

  // 3. Plush quilted mattress centered at y = 0.36
  const matW = bedW - 0.08;
  const matD = bedD - 0.14;
  const matZ = 0.03;
  const mattressGeo = createLoftedCushionGeo(matW, 0.24, matD, 0.025, 14);
  group.add(makeMesh(mattressGeo, sheetMat, { pos: [0, 0.36, matZ] }));

  // 4. Layered ivory fitted sheet border & draped taupe-beige duvet spanning foot 2/3
  const skirtGeo = createRoundedBoxGeo(matW + 0.014, 0.056, matD + 0.014, 0.018, 2);
  group.add(makeMesh(skirtGeo, cuffMat, { pos: [0, 0.278, matZ] }));

  const duvetD = matD * 0.66;
  const duvetZ = matZ + matD * 0.5 + 0.02 - duvetD * 0.5;
  const duvetGeo = createDuvetFoldGeo(matW, 0.050, duvetD, 0.062);
  group.add(makeMesh(duvetGeo, padMat, { pos: [0, 0.488, duvetZ] }));

  const turnbackGeo = createDuvetFoldGeo(matW - 0.01, 0.036, 0.22, 0.052);
  group.add(makeMesh(turnbackGeo, cuffMat, { pos: [0, 0.482, duvetZ - duvetD * 0.5 - 0.06] }));

  // 5. Four pinched pillows in two layers
  const bigPillowW = (matW - 0.14) * 0.48;
  const bigPillowGeo = createPinchedPillowGeo(bigPillowW, 0.14, 0.42, 12);
  const accentW = (matW - 0.24) * 0.39;
  const accentGeo = createPinchedPillowGeo(accentW, 0.12, 0.28, 12);

  for (const sx of [-1, 1]) {
    group.add(makeMesh(bigPillowGeo, sheetMat, {
      pos: [sx * (matW * 0.235), 0.66, hbBackZ + 0.25],
      rot: [1.02, -sx * 0.05, 0]
    }));
    group.add(makeMesh(accentGeo, padMat, {
      pos: [sx * (matW * 0.215), 0.60, hbBackZ + 0.40],
      rot: [0.88, -sx * 0.12, 0]
    }));
  }

  addContactShadow(group, bedW + 0.18, bedD + 0.18, materials);
  tagSemantic(group, {
    name: bedW >= 1.75 ? 'King Platform Bed' : 'Queen Upholstered Bed',
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: 'Platform bed with cushioned headboard, plush mattress, draped duvet, and layered pillows',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Creates a chamfered oak nightstand on splayed tapered legs with a ceramic & linen bedside lamp.
 * Local coordinates: y = 0 at floor, centered at X = 0, Z = 0, back against -Z facing +Z.
 */
export function createNightstandAndLamp(materials, {
  w = 0.44,
  d = 0.40,
  h = 0.48,
  cutH = 1.14,
  floorLabel = '',
  roomName = 'Bedroom'
} = {}) {
  const group = new THREE.Group();
  group.name = 'NightstandAndLamp';
  const upperParts = [];

  const oakMat = pickMat(materials, 'woodOak', 'woodTeak');
  const walnutMat = pickMat(materials, 'woodWalnut', 'woodTeak');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');
  const darkMat = pickMat(materials, 'darkBronze', 'matteBlackMetal');
  const drawerMat = pickMat(materials, 'cabinetBeige', 'woodOak');
  const ceramicMat = pickMat(materials, 'ceramicWhite', 'bedSheet');
  const shadeMat = pickMat(materials, 'curtainLinen', 'fabricCream');
  const glowMat = pickMat(materials, 'warmEmissive', 'ceramicWhite');

  // 1. Four splayed tapered legs with brass tips
  const legH = 0.145;
  const legGeo = createTaperedCylinderGeo(0.017, 0.011, legH, 12);
  const footGeo = createTaperedCylinderGeo(0.012, 0.010, 0.024, 12);
  const legX = w * 0.5 - 0.055;
  const legZ = d * 0.5 - 0.055;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(makeMesh(legGeo, walnutMat, {
        pos: [sx * legX, legH * 0.5, sz * legZ],
        rot: [sz * 0.06, 0, -sx * 0.06]
      }));
      group.add(makeMesh(footGeo, brassMat, {
        pos: [sx * (legX + 0.004), 0.014, sz * (legZ + 0.004)],
        rot: [sz * 0.06, 0, -sx * 0.06]
      }));
    }
  }

  // 2. Chamfered oak cabinet carcass + recessed drawer fronts + brass pulls
  const cabBottom = 0.135;
  const cabH = Math.max(0.22, h - cabBottom);
  const carcassGeo = createRoundedBoxGeo(w, cabH, d - 0.018, 0.014, 3);
  group.add(makeMesh(carcassGeo, oakMat, { pos: [0, cabBottom + cabH * 0.5, -0.009] }));

  // Subtle recessed dark reveal backplate
  const revealGeo = createRoundedBoxGeo(w - 0.022, cabH - 0.022, 0.010, 0.004, 2);
  group.add(makeMesh(revealGeo, darkMat, { pos: [0, cabBottom + cabH * 0.5, d * 0.5 - 0.016] }));

  // Two recessed drawer fronts facing +Z
  const drW = w - 0.036;
  const drH = (cabH - 0.044) * 0.48;
  const drawerGeo = createRoundedBoxGeo(drW, drH, 0.020, 0.007, 2);
  const pullGeo = createRoundedBoxGeo(0.11, 0.011, 0.018, 0.004, 2);
  const rowOffsets = [cabBottom + 0.016 + drH * 0.5, h - 0.016 - drH * 0.5];
  for (const ry of rowOffsets) {
    group.add(makeMesh(drawerGeo, drawerMat, { pos: [0, ry, d * 0.5 - 0.008] }));
    group.add(makeMesh(pullGeo, brassMat, { pos: [0, ry + 0.008, d * 0.5 + 0.009] }));
  }

  // 3. Turned ceramic vase-style bedside lamp with hollow linen shade
  const lampGroup = new THREE.Group();
  lampGroup.position.set(0, h, -0.025);

  const footBaseGeo = createLatheProfileGeo('ns_lamp_foot', [
    [0.000, 0.000],
    [0.062, 0.000],
    [0.060, 0.010],
    [0.048, 0.016],
    [0.000, 0.016]
  ], 24);
  lampGroup.add(makeMesh(footBaseGeo, brassMat));

  const vaseGeo = createLatheProfileGeo('ns_lamp_vase', [
    [0.000, 0.015],
    [0.045, 0.016],
    [0.066, 0.055],
    [0.072, 0.105],
    [0.060, 0.155],
    [0.032, 0.195],
    [0.026, 0.214],
    [0.000, 0.214]
  ], 28);
  lampGroup.add(makeMesh(vaseGeo, ceramicMat));

  const collarGeo = createLatheProfileGeo('ns_lamp_collar', [
    [0.022, 0.212],
    [0.030, 0.216],
    [0.028, 0.228],
    [0.012, 0.232],
    [0.010, 0.275],
    [0.000, 0.275]
  ], 20);
  lampGroup.add(makeMesh(collarGeo, brassMat));

  const bulbGeo = getCachedGeo('ns_lamp_bulb', () => new THREE.SphereGeometry(0.026, 14, 12));
  lampGroup.add(makeMesh(bulbGeo, glowMat, {
    pos: [0, 0.295, 0],
    castShadow: false,
    receiveShadow: false
  }));

  // Double-walled closed lathe profile so inside of shade is visible from above or below
  const shadeGeo = createLatheProfileGeo('ns_lamp_shade', [
    [0.134, 0.236],
    [0.136, 0.240],
    [0.097, 0.412],
    [0.095, 0.416],
    [0.091, 0.416],
    [0.090, 0.411],
    [0.129, 0.240],
    [0.131, 0.236],
    [0.134, 0.236]
  ], 28);
  lampGroup.add(makeMesh(shadeGeo, shadeMat));

  const finialGeo = createLatheProfileGeo('ns_lamp_finial', [
    [0.000, 0.416],
    [0.011, 0.418],
    [0.013, 0.428],
    [0.005, 0.436],
    [0.000, 0.440]
  ], 16);
  lampGroup.add(makeMesh(finialGeo, brassMat));

  group.add(lampGroup);
  if (h + 0.44 > cutH) {
    upperParts.push(lampGroup);
  }

  addContactShadow(group, w + 0.14, d + 0.14, materials);
  tagSemantic(group, {
    name: 'Bedside Table & Lamp',
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: 'Oak bedside table on tapered walnut legs with recessed drawers, brass hardware, and ceramic linen-shade lamp',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Creates a floor-to-ceiling minimalist wardrobe cleanly split at cutH - 0.02 for cutaway mode.
 * Local coordinates: y = 0 at floor, centered at X = 0, Z = 0, back against -Z facing +Z.
 */
export function createWardrobeAssembly(materials, {
  w = 1.4,
  h = 2.35,
  d = 0.58,
  cutH = 1.14,
  floorLabel = '',
  roomName = 'Bedroom'
} = {}) {
  const group = new THREE.Group();
  group.name = 'WardrobeAssembly';
  const upperParts = [];

  const walnutMat = pickMat(materials, 'woodWalnut', 'woodTeak');
  const doorMat = pickMat(materials, 'cabinetBeige', 'fabricCream');
  const loftMat = pickMat(materials, 'cabinetTaupe', 'cabinetBeige');
  const seamMat = pickMat(materials, 'darkBronze', 'matteBlackMetal');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');

  const splitY = Math.min(h - 0.25, Math.max(0.55, cutH - 0.02));
  const toeH = 0.085;
  const doorT = 0.022;
  const carcassD = d - doorT;
  const carcassZ = -doorT * 0.5;
  const doorZ = d * 0.5 - doorT * 0.5;

  // Recessed walnut toe-kick base
  const toeGeo = createRoundedBoxGeo(w - 0.03, toeH, d - 0.06, 0.008, 2);
  group.add(makeMesh(toeGeo, walnutMat, { pos: [0, toeH * 0.5, -0.025] }));

  // Lower carcass (y = toeH..splitY)
  const lowCarcassH = splitY - toeH;
  const lowCarcassGeo = createRoundedBoxGeo(w, lowCarcassH, carcassD, 0.012, 2);
  group.add(makeMesh(lowCarcassGeo, walnutMat, { pos: [0, toeH + lowCarcassH * 0.5, carcassZ] }));

  // Dark reveal plate behind vertical door seams
  const lowRevealGeo = createRoundedBoxGeo(w - 0.02, lowCarcassH - 0.012, 0.010, 0.003, 2);
  group.add(makeMesh(lowRevealGeo, seamMat, { pos: [0, toeH + lowCarcassH * 0.5, doorZ - doorT * 0.5] }));

  // Door column layout (2 or 3 vertical panels)
  const doorCount = w >= 1.45 ? 3 : 2;
  const outerMargin = 0.006;
  const seamGap = 0.008;
  const doorW = (w - outerMargin * 2 - seamGap * (doorCount - 1)) / doorCount;
  const lowDoorH = lowCarcassH - 0.008;
  const lowDoorGeo = createRoundedBoxGeo(doorW, lowDoorH, doorT, 0.008, 2);

  const handleH = Math.min(0.36, Math.max(0.20, lowCarcassH - 0.72));
  const handleY = Math.min(splitY - 0.04 - handleH * 0.5, 0.90);

  for (let i = 0; i < doorCount; i++) {
    const dx = -w * 0.5 + outerMargin + doorW * 0.5 + i * (doorW + seamGap);
    group.add(makeMesh(lowDoorGeo, doorMat, { pos: [dx, toeH + 0.004 + lowDoorH * 0.5, doorZ] }));

    // Slim vertical brushed brass bar handles facing +Z
    let hx = dx;
    if (doorCount === 2) {
      hx = dx + (i === 0 ? doorW * 0.5 - 0.042 : -doorW * 0.5 + 0.042);
    } else {
      hx = dx + (i === 2 ? -doorW * 0.5 + 0.042 : doorW * 0.5 - 0.042);
    }
    const handle = createBarHandle(materials, handleH, 0.011, 0.020);
    handle.position.set(hx, handleY, doorZ + doorT * 0.5);
    group.add(handle);
  }

  // Upper carcass, upper doors, loft doors & walnut cornice (upperParts)
  const corniceH = 0.042;
  const upperCarcassTop = h - corniceH;
  const upperCarcassH = upperCarcassTop - splitY;
  const upperCarcassGeo = createRoundedBoxGeo(w, upperCarcassH, carcassD, 0.012, 2);
  const upperCarcass = makeMesh(upperCarcassGeo, walnutMat, {
    pos: [0, splitY + upperCarcassH * 0.5, carcassZ]
  });
  group.add(upperCarcass);
  upperParts.push(upperCarcass);

  const upperRevealGeo = createRoundedBoxGeo(w - 0.02, upperCarcassH - 0.01, 0.010, 0.003, 2);
  const upperReveal = makeMesh(upperRevealGeo, seamMat, {
    pos: [0, splitY + upperCarcassH * 0.5, doorZ - doorT * 0.5]
  });
  group.add(upperReveal);
  upperParts.push(upperReveal);

  const loftSplitY = Math.min(upperCarcassTop - 0.34, Math.max(splitY + 0.32, 1.84));
  const midDoorH = loftSplitY - splitY - 0.004;
  const loftDoorH = upperCarcassTop - loftSplitY - 0.010;
  const midDoorGeo = createRoundedBoxGeo(doorW, midDoorH, doorT, 0.008, 2);
  const loftDoorGeo = createRoundedBoxGeo(doorW, loftDoorH, doorT, 0.008, 2);

  for (let i = 0; i < doorCount; i++) {
    const dx = -w * 0.5 + outerMargin + doorW * 0.5 + i * (doorW + seamGap);
    const midDoor = makeMesh(midDoorGeo, doorMat, { pos: [dx, splitY + midDoorH * 0.5, doorZ] });
    const loftDoor = makeMesh(loftDoorGeo, loftMat, {
      pos: [dx, loftSplitY + 0.006 + loftDoorH * 0.5, doorZ]
    });
    group.add(midDoor, loftDoor);
    upperParts.push(midDoor, loftDoor);

    const hx = doorCount === 2
      ? dx + (i === 0 ? doorW * 0.5 - 0.042 : -doorW * 0.5 + 0.042)
      : dx + (i === 2 ? -doorW * 0.5 + 0.042 : doorW * 0.5 - 0.042);
    const loftPull = createBarHandle(materials, 0.11, 0.009, 0.018);
    loftPull.position.set(hx, loftSplitY + 0.085, doorZ + doorT * 0.5);
    group.add(loftPull);
    upperParts.push(loftPull);
  }

  // Top chamfered walnut cornice & brass reveal shadow band
  const brassBandGeo = createRoundedBoxGeo(w - 0.01, 0.006, d - 0.006, 0.002, 2);
  const brassBand = makeMesh(brassBandGeo, brassMat, { pos: [0, upperCarcassTop + 0.003, 0] });
  const corniceGeo = createRoundedBoxGeo(w + 0.022, corniceH - 0.006, d + 0.016, 0.010, 2);
  const cornice = makeMesh(corniceGeo, walnutMat, {
    pos: [0, upperCarcassTop + 0.006 + (corniceH - 0.006) * 0.5, 0]
  });
  group.add(brassBand, cornice);
  upperParts.push(brassBand, cornice);

  addContactShadow(group, w + 0.16, d + 0.16, materials);
  tagSemantic(group, {
    name: 'Built-In Wardrobe',
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: 'Floor-to-ceiling panelled wardrobe with walnut toe-kick, loft cabinetry, and brushed brass bar handles',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Creates a study desk with brushed-aluminum monitor, brass task lamp, and tucked ergonomic chair.
 * Local coordinates: y = 0 at floor, desk centered at X = 0, Z = 0, back against -Z; chair at z = +0.44 facing -Z.
 */
export function createStudyDeskAndChair(materials, {
  w = 1.24,
  d = 0.56,
  cutH = 1.14,
  floorLabel = '',
  roomName = 'Study'
} = {}) {
  const group = new THREE.Group();
  group.name = 'StudyDeskAndChair';
  const upperParts = [];

  const oakMat = pickMat(materials, 'woodOak', 'woodTeak');
  const walnutMat = pickMat(materials, 'woodWalnut', 'woodTeak');
  const apronMat = pickMat(materials, 'cabinetBeige', 'woodOak');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');
  const aluMat = pickMat(materials, 'stainlessSteel', 'metalChrome');
  const chromeMat = pickMat(materials, 'metalChrome', 'stainlessSteel');
  const blackMat = pickMat(materials, 'matteBlackMetal', 'darkFrame');
  const seatMat = pickMat(materials, 'fabricTaupe', 'bedFabric');
  const padMat = pickMat(materials, 'fabricCharcoal', 'darkFrame');
  const screenMat = pickMat(materials, 'tvScreen', 'matteBlackMetal');
  const glowMat = pickMat(materials, 'warmEmissive', 'ceramicWhite');
  const ceramicMat = pickMat(materials, 'ceramicWhite', 'bedSheet');

  // 1. Chamfered oak desktop (top surface y = 0.74)
  const topT = 0.036;
  const topY = 0.74 - topT * 0.5;
  const topGeo = createRoundedBoxGeo(w, topT, d, 0.012, 3);
  group.add(makeMesh(topGeo, oakMat, { pos: [0, topY, 0] }));

  // Recessed drawer apron (y = 0.618..0.704)
  const apronH = 0.086;
  const apronY = 0.704 - apronH * 0.5;
  const apronW = w - 0.12;
  const apronD = d - 0.08;
  const apronGeo = createRoundedBoxGeo(apronW, apronH, apronD, 0.010, 2);
  group.add(makeMesh(apronGeo, apronMat, { pos: [0, apronY, -0.02] }));

  const drFrontW = (apronW - 0.05) * 0.5;
  const drFrontGeo = createRoundedBoxGeo(drFrontW, apronH - 0.018, 0.016, 0.006, 2);
  const drPullGeo = createRoundedBoxGeo(0.085, 0.008, 0.014, 0.003, 2);
  for (const sx of [-1, 1]) {
    const dx = sx * (drFrontW * 0.5 + 0.008);
    group.add(makeMesh(drFrontGeo, apronMat, { pos: [dx, apronY, -0.02 + apronD * 0.5 + 0.004] }));
    group.add(makeMesh(drPullGeo, brassMat, { pos: [dx, apronY, -0.02 + apronD * 0.5 + 0.016] }));
  }

  // 4 splayed tapered walnut legs
  const legH = 0.64;
  const legGeo = createTaperedCylinderGeo(0.021, 0.012, legH, 12);
  const footGeo = createTaperedCylinderGeo(0.013, 0.011, 0.022, 12);
  const lx = w * 0.5 - 0.10;
  const lzTop = d * 0.5 - 0.09;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(makeMesh(legGeo, walnutMat, {
        pos: [sx * lx, legH * 0.5, sz * lzTop - 0.01],
        rot: [sz * 0.09, 0, -sx * 0.09]
      }));
      group.add(makeMesh(footGeo, brassMat, {
        pos: [sx * (lx + 0.028), 0.013, sz * (lzTop + 0.028) - 0.01],
        rot: [sz * 0.09, 0, -sx * 0.09]
      }));
    }
  }

  // 2. Desktop accessories: desk mat, keyboard, mouse, brushed-aluminum monitor & brass task lamp
  const deskSurfaceY = 0.74;
  group.add(makeMesh(
    createRoundedBoxGeo(0.56, 0.004, 0.28, 0.002, 2),
    padMat,
    { pos: [0, deskSurfaceY + 0.002, 0.07] }
  ));
  group.add(makeMesh(
    createRoundedBoxGeo(0.32, 0.010, 0.11, 0.004, 2),
    apronMat,
    { pos: [-0.03, deskSurfaceY + 0.008, 0.06] }
  ));
  group.add(makeMesh(
    createRoundedBoxGeo(0.056, 0.022, 0.092, 0.010, 2),
    aluMat,
    { pos: [0.20, deskSurfaceY + 0.012, 0.07] }
  ));

  // Brushed-aluminum monitor at -Z back edge facing +Z
  const monGroup = new THREE.Group();
  const monZ = -d * 0.5 + 0.13;
  monGroup.position.set(0, deskSurfaceY, monZ);
  monGroup.add(makeMesh(createRoundedBoxGeo(0.18, 0.009, 0.13, 0.004, 2), aluMat, { pos: [0, 0.0045, 0] }));
  monGroup.add(makeMesh(createRoundedBoxGeo(0.032, 0.16, 0.016, 0.005, 2), aluMat, {
    pos: [0, 0.085, -0.025],
    rot: [-0.10, 0, 0]
  }));
  monGroup.add(makeMesh(createRoundedBoxGeo(0.54, 0.31, 0.016, 0.007, 2), aluMat, { pos: [0, 0.20, 0.005] }));
  monGroup.add(makeMesh(createRoundedBoxGeo(0.514, 0.282, 0.006, 0.003, 2), screenMat, {
    pos: [0, 0.202, 0.013],
    castShadow: false
  }));
  group.add(monGroup);
  if (deskSurfaceY + 0.36 > cutH) {
    upperParts.push(monGroup);
  }

  // Brass task lamp on desk left
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-w * 0.5 + 0.17, deskSurfaceY, -d * 0.5 + 0.13);
  lampGroup.add(makeMesh(createLatheProfileGeo('desk_lamp_base', [
    [0.000, 0.000],
    [0.072, 0.000],
    [0.070, 0.012],
    [0.052, 0.018],
    [0.000, 0.018]
  ], 22), brassMat));

  const armGeo = createCurvedTubeGeo('desk_lamp_arm', [
    [0, 0.015, 0],
    [-0.02, 0.14, -0.02],
    [0.02, 0.29, 0.02],
    [0.10, 0.33, 0.09]
  ], 0.007, 18, 10);
  lampGroup.add(makeMesh(armGeo, brassMat));

  const shadeHolder = new THREE.Group();
  shadeHolder.position.set(0.10, 0.325, 0.09);
  shadeHolder.rotation.set(0.32, 0, -0.35);
  const taskShadeGeo = createLatheProfileGeo('desk_task_shade', [
    [0.000, 0.032],
    [0.022, 0.030],
    [0.056, -0.028],
    [0.056, -0.034],
    [0.050, -0.034],
    [0.018, 0.024],
    [0.000, 0.026]
  ], 22);
  shadeHolder.add(makeMesh(taskShadeGeo, brassMat));
  shadeHolder.add(makeMesh(
    getCachedGeo('desk_task_bulb', () => new THREE.SphereGeometry(0.017, 12, 10)),
    glowMat,
    { pos: [0, -0.008, 0], castShadow: false, receiveShadow: false }
  ));
  lampGroup.add(shadeHolder);
  group.add(lampGroup);
  if (deskSurfaceY + 0.395 > cutH) {
    upperParts.push(lampGroup);
  }

  // Ceramic pen cup & book on desk right
  group.add(makeMesh(createTaperedCylinderGeo(0.036, 0.032, 0.095, 16), ceramicMat, {
    pos: [w * 0.5 - 0.16, deskSurfaceY + 0.0475, -d * 0.5 + 0.14]
  }));
  group.add(makeMesh(createRoundedBoxGeo(0.17, 0.022, 0.22, 0.005, 2), seatMat, {
    pos: [w * 0.5 - 0.20, deskSurfaceY + 0.011, 0.04],
    rot: [0, -0.18, 0]
  }));

  // 3. Ergonomic curved study chair tucked in front (z = +0.44) facing -Z
  const chair = new THREE.Group();
  chair.position.set(0, 0, 0.44);

  // 5-star caster base + gas lift cylinder
  const hubGeo = createTaperedCylinderGeo(0.034, 0.038, 0.055, 14);
  chair.add(makeMesh(hubGeo, blackMat, { pos: [0, 0.072, 0] }));
  const starArmGeo = createRoundedBoxGeo(0.024, 0.020, 0.23, 0.006, 2);
  const wheelGeo = createTaperedCylinderGeo(0.022, 0.022, 0.026, 12);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const armPivot = new THREE.Group();
    armPivot.rotation.y = a;
    armPivot.add(makeMesh(starArmGeo, chromeMat, { pos: [0, 0.058, 0.12], rot: [0.14, 0, 0] }));
    armPivot.add(makeMesh(wheelGeo, blackMat, { pos: [0, 0.022, 0.225], rot: [0, 0, Math.PI * 0.5] }));
    chair.add(armPivot);
  }

  chair.add(makeMesh(createTaperedCylinderGeo(0.028, 0.034, 0.16, 14), blackMat, { pos: [0, 0.17, 0] }));
  chair.add(makeMesh(createTaperedCylinderGeo(0.020, 0.022, 0.16, 14), chromeMat, { pos: [0, 0.32, 0] }));
  chair.add(makeMesh(createRoundedBoxGeo(0.28, 0.024, 0.28, 0.008, 2), blackMat, { pos: [0, 0.405, 0] }));

  // Upholstered lofted seat cushion
  chair.add(makeMesh(createLoftedCushionGeo(0.45, 0.072, 0.43, 0.018, 12), seatMat, { pos: [0, 0.445, 0] }));

  // Curved chrome spine bracket + sculpted curved backrest cushion facing -Z
  const spineGeo = createCurvedTubeGeo('chair_spine_bracket', [
    [0, 0.41, 0.10],
    [0, 0.44, 0.23],
    [0, 0.58, 0.24],
    [0, 0.72, 0.21]
  ], 0.014, 18, 10);
  chair.add(makeMesh(spineGeo, chromeMat));

  const backrestGeo = createLoftedCushionGeo(0.41, 0.062, 0.35, 0.022, 12);
  chair.add(makeMesh(backrestGeo, seatMat, {
    pos: [0, 0.71, 0.19],
    rot: [-Math.PI * 0.5 + 0.14, 0, 0]
  }));

  // Ergonomic armrests
  const armTubeGeo = createCurvedTubeGeo('chair_arm_tube', [
    [0, 0.41, 0.01],
    [0, 0.45, 0.08],
    [0, 0.59, 0.08],
    [0, 0.61, -0.02]
  ], 0.010, 14, 8);
  const armPadGeo = createRoundedBoxGeo(0.048, 0.020, 0.22, 0.008, 2);
  for (const sx of [-1, 1]) {
    const ax = sx * 0.24;
    chair.add(makeMesh(armTubeGeo, blackMat, { pos: [ax, 0, 0] }));
    chair.add(makeMesh(armPadGeo, padMat, { pos: [ax, 0.615, 0.02] }));
  }

  group.add(chair);

  // Paired contact shadows under desk and chair
  addContactShadow(group, w + 0.18, d + 0.18, materials);
  const chairAO = addContactShadow(group, 0.60, 0.60, materials);
  if (chairAO) chairAO.position.z = 0.44;

  tagSemantic(group, {
    name: 'Study Desk & Ergonomic Chair',
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: 'Oak study desk on splayed walnut legs with monitor, brass task lamp, and ergonomic swivel chair',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Creates a contoured home-theater recliner armchair with waterfall footrest and sunken brass cupholders.
 * Local coordinates: y = 0 at floor, centered at X = 0, Z = 0, back against -Z facing +Z.
 */
export function createTheaterArmchair(materials, {
  w = 0.86,
  d = 0.90,
  floorLabel = '',
  roomName = 'Home Theater'
} = {}) {
  const group = new THREE.Group();
  group.name = 'TheaterArmchair';
  const upperParts = [];

  const shellMat = pickMat(materials, 'fabricCharcoal', 'darkFrame');
  const cushionMat = pickMat(materials, 'fabricTaupe', 'bedFabric');
  const plinthMat = pickMat(materials, 'matteBlackMetal', 'darkBronze');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');

  // 1. Recessed metal swivel/recliner base plinth
  group.add(makeMesh(
    createRoundedBoxGeo(w - 0.12, 0.075, d - 0.16, 0.012, 2),
    plinthMat,
    { pos: [0, 0.0375, -0.02] }
  ));

  // 2. Lower upholstered chassis & rounded waterfall footrest
  const innerW = w - 0.28;
  group.add(makeMesh(
    createRoundedBoxGeo(innerW, 0.24, d - 0.20, 0.024, 3),
    shellMat,
    { pos: [0, 0.19, 0.02] }
  ));

  // Waterfall front footrest apron puffed toward +Z
  const footGeo = createLoftedCushionGeo(innerW, 0.13, 0.24, 0.026, 12);
  group.add(makeMesh(footGeo, shellMat, {
    pos: [0, 0.20, d * 0.5 - 0.08],
    rot: [Math.PI * 0.5, 0, 0]
  }));

  // 3. Deep plush lofted seat cushion
  const seatW = w - 0.30;
  const seatD = d - 0.24;
  group.add(makeMesh(
    createLoftedCushionGeo(seatW, 0.155, seatD, 0.026, 14),
    cushionMat,
    { pos: [0, 0.345, 0.06] }
  ));

  // 4. Thick tufted sloped backrest (lumbar + headrest) + angled rear shell
  group.add(makeMesh(
    createRoundedBoxGeo(w - 0.24, 0.84, 0.11, 0.026, 3),
    shellMat,
    { pos: [0, 0.51, -d * 0.5 + 0.09], rot: [-0.20, 0, 0] }
  ));

  group.add(makeMesh(
    createLoftedCushionGeo(seatW, 0.165, 0.35, 0.028, 12),
    cushionMat,
    { pos: [0, 0.55, -d * 0.5 + 0.18], rot: [Math.PI * 0.5 - 0.22, 0, 0] }
  ));

  group.add(makeMesh(
    createLoftedCushionGeo(seatW - 0.02, 0.155, 0.28, 0.026, 12),
    cushionMat,
    { pos: [0, 0.84, -d * 0.5 + 0.13], rot: [Math.PI * 0.5 - 0.14, 0, 0] }
  ));

  // 5. Flared rounded padded armrests + sunken champagne brass cupholder rings
  const armBodyGeo = createRoundedBoxGeo(0.16, 0.44, d - 0.10, 0.028, 3);
  const armPadGeo = createLoftedCushionGeo(0.175, 0.095, d - 0.12, 0.018, 12);
  const cupWellGeo = createLatheProfileGeo('cinema_cup_well', [
    [0.000, -0.048],
    [0.039, -0.048],
    [0.041, 0.002],
    [0.043, 0.002],
    [0.043, -0.050],
    [0.000, -0.050]
  ], 20);
  const cupRingGeo = createLatheProfileGeo('cinema_cup_ring', [
    [0.039, -0.002],
    [0.039, 0.006],
    [0.053, 0.007],
    [0.055, 0.002],
    [0.043, -0.002]
  ], 24);

  for (const sx of [-1, 1]) {
    const ax = sx * (w * 0.5 - 0.085);
    const tiltZ = -sx * 0.05;
    group.add(makeMesh(armBodyGeo, shellMat, { pos: [ax, 0.28, 0], rot: [0, 0, tiltZ] }));
    group.add(makeMesh(armPadGeo, shellMat, { pos: [ax, 0.515, 0.01], rot: [0, 0, tiltZ] }));

    const cupX = ax + sx * 0.012;
    const cupY = 0.562;
    const cupZ = d * 0.5 - 0.19;
    group.add(makeMesh(cupWellGeo, plinthMat, { pos: [cupX, cupY, cupZ], rot: [0, 0, tiltZ] }));
    group.add(makeMesh(cupRingGeo, brassMat, { pos: [cupX, cupY, cupZ], rot: [0, 0, tiltZ] }));
  }

  addContactShadow(group, w + 0.18, d + 0.18, materials);
  tagSemantic(group, {
    name: 'Cinema Lounge Recliner',
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: 'Contoured theater recliner with waterfall footrest, sloped headrest, padded armrests, and brass cupholders',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Creates a traditional-minimalist teakwood and marble Pooja altar with backlit lotus jaali and brass kalash/diyas.
 * Local coordinates: y = 0 at floor, centered at X = 0, Z = 0, back against -Z facing +Z.
 */
export function createPoojaAltarAssembly(materials, {
  w = 1.16,
  d = 0.50,
  cutH = 1.14,
  floorLabel = '4th Floor',
  roomName = 'Pooja Room'
} = {}) {
  const group = new THREE.Group();
  group.name = 'PoojaAltarAssembly';
  const upperParts = [];

  const teakMat = pickMat(materials, 'woodTeak', 'woodWalnut');
  const walnutMat = pickMat(materials, 'woodWalnut', 'woodTeak');
  const flutedMat = pickMat(materials, 'woodFluted', 'woodTeak');
  const marbleMat = pickMat(materials, 'counterMarble', 'marbleCrema');
  const trimMat = pickMat(materials, 'cabinetTaupe', 'woodOak');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');
  const glowMat = pickMat(materials, 'warmEmissive', 'ceramicWhite');

  // 1. Ground plinth & teak cabinet base (y = 0..0.72)
  const plinthH = 0.07;
  group.add(makeMesh(
    createRoundedBoxGeo(w - 0.06, plinthH, d - 0.05, 0.010, 2),
    walnutMat,
    { pos: [0, plinthH * 0.5, -0.015] }
  ));

  const cabH = 0.65;
  group.add(makeMesh(
    createRoundedBoxGeo(w, cabH, d - 0.02, 0.014, 3),
    teakMat,
    { pos: [0, plinthH + cabH * 0.5, -0.01] }
  ));

  // Twin carved bevelled lower storage drawers with turned brass knobs
  const drW = (w - 0.14) * 0.5;
  const drH = 0.34;
  const drY = 0.38;
  const drOuterGeo = createRoundedBoxGeo(drW, drH, 0.020, 0.008, 2);
  const drInnerFrameGeo = createRoundedBoxGeo(drW - 0.046, drH - 0.052, 0.012, 0.006, 2);
  const drCenterBevelGeo = createRoundedBoxGeo(drW - 0.090, drH - 0.096, 0.014, 0.006, 2);

  for (const sx of [-1, 1]) {
    const dx = sx * (drW * 0.5 + 0.022);
    group.add(makeMesh(drOuterGeo, teakMat, { pos: [dx, drY, d * 0.5 - 0.008] }));
    group.add(makeMesh(drInnerFrameGeo, trimMat, { pos: [dx, drY, d * 0.5 + 0.002] }));
    group.add(makeMesh(drCenterBevelGeo, teakMat, { pos: [dx, drY, d * 0.5 + 0.007] }));

    const knob = createBrassKnob(materials, 'pooja');
    knob.position.set(dx, drY, d * 0.5 + 0.014);
    group.add(knob);
  }

  // 2. Marble altar countertop & elevated marble puja step
  const slabH = 0.036;
  const counterTopY = 0.72 + slabH;
  group.add(makeMesh(
    createRoundedBoxGeo(w + 0.03, slabH, d + 0.03, 0.010, 3),
    marbleMat,
    { pos: [0, 0.72 + slabH * 0.5, 0] }
  ));

  const stepW = w * 0.66;
  const stepH = 0.09;
  const stepD = d * 0.50;
  const stepZ = -d * 0.14;
  const stepTopY = counterTopY + stepH;
  group.add(makeMesh(
    createRoundedBoxGeo(stepW, stepH, stepD, 0.010, 3),
    marbleMat,
    { pos: [0, counterTopY + stepH * 0.5, stepZ] }
  ));
  group.add(makeMesh(
    createRoundedBoxGeo(stepW + 0.006, 0.008, stepD + 0.006, 0.003, 2),
    brassMat,
    { pos: [0, stepTopY - 0.004, stepZ] }
  ));

  // 3. Turned brass Kalash vessels & stemmed Diyas (stay cleanly below cutH)
  const kalashGeo = createLatheProfileGeo('pooja_kalash', [
    [0.000, 0.000],
    [0.038, 0.000],
    [0.034, 0.012],
    [0.022, 0.024],
    [0.052, 0.068],
    [0.046, 0.104],
    [0.024, 0.122],
    [0.032, 0.134],
    [0.018, 0.150],
    [0.008, 0.165],
    [0.000, 0.172]
  ], 24);
  for (const sx of [-1, 1]) {
    group.add(makeMesh(kalashGeo, brassMat, { pos: [sx * (w * 0.21), stepTopY, stepZ] }));
  }
  // Central taller sacred kalash crest
  const centerKalash = makeMesh(kalashGeo, brassMat, { pos: [0, stepTopY, stepZ - 0.02] });
  centerKalash.scale.set(1.18, 1.24, 1.18);
  group.add(centerKalash);

  const diyaGeo = createLatheProfileGeo('pooja_diya', [
    [0.000, 0.000],
    [0.030, 0.000],
    [0.026, 0.008],
    [0.009, 0.018],
    [0.009, 0.044],
    [0.036, 0.062],
    [0.032, 0.066],
    [0.014, 0.052],
    [0.000, 0.050]
  ], 22);
  const flameGeo = getCachedGeo('pooja_flame', () => new THREE.ConeGeometry(0.007, 0.020, 10));
  for (const sx of [-1, 1]) {
    const dx = sx * (w * 0.36);
    const dz = d * 0.22;
    group.add(makeMesh(diyaGeo, brassMat, { pos: [dx, counterTopY, dz] }));
    group.add(makeMesh(flameGeo, glowMat, {
      pos: [dx, counterTopY + 0.064, dz],
      castShadow: false,
      receiveShadow: false
    }));
  }

  // 4. Twin fluted pillars + backlit lotus lattice frame, split cleanly at cutH
  const altarTop = 2.24;
  const canopyH = 0.068;
  const panelTop = altarTop - canopyH;
  const splitY = Math.min(panelTop - 0.15, Math.max(counterTopY + 0.10, cutH - 0.01));

  const backZ = -d * 0.5 + 0.03;
  const pillarX = w * 0.5 - 0.075;
  const pillarZ = backZ + 0.065;

  // Lower pillars & lower jaali frame (counterTopY..splitY)
  const lowSpan = splitY - counterTopY;
  const colBaseGeo = createRoundedBoxGeo(0.095, 0.042, 0.095, 0.008, 2);
  const lowShaftH = Math.max(0.05, lowSpan - 0.042);
  const lowShaftGeo = createTaperedCylinderGeo(0.036, 0.040, lowShaftH, 16);
  const brassRingGeo = createTaperedCylinderGeo(0.043, 0.043, 0.012, 18);

  for (const sx of [-1, 1]) {
    group.add(makeMesh(colBaseGeo, teakMat, { pos: [sx * pillarX, counterTopY + 0.021, pillarZ] }));
    group.add(makeMesh(brassRingGeo, brassMat, { pos: [sx * pillarX, counterTopY + 0.046, pillarZ] }));
    group.add(makeMesh(lowShaftGeo, flutedMat, {
      pos: [sx * pillarX, counterTopY + 0.042 + lowShaftH * 0.5, pillarZ]
    }));
  }

  const backW = w - 0.08;
  group.add(makeMesh(
    createRoundedBoxGeo(backW, lowSpan, 0.036, 0.008, 2),
    teakMat,
    { pos: [0, counterTopY + lowSpan * 0.5, backZ] }
  ));

  const jaaliW = w * 0.68;
  group.add(makeMesh(
    createRoundedBoxGeo(jaaliW, Math.max(0.04, lowSpan - 0.03), 0.012, 0.004, 2),
    glowMat,
    {
      pos: [0, counterTopY + 0.015 + (lowSpan - 0.03) * 0.5, backZ + 0.020],
      castShadow: false,
      receiveShadow: false
    }
  ));

  const slatCount = 7;
  const slatStep = jaaliW / (slatCount + 1);
  const lowSlatGeo = createRoundedBoxGeo(0.018, Math.max(0.04, lowSpan - 0.03), 0.014, 0.003, 2);
  for (let i = 1; i <= slatCount; i++) {
    const sx = -jaaliW * 0.5 + i * slatStep;
    group.add(makeMesh(lowSlatGeo, flutedMat, {
      pos: [sx, counterTopY + 0.015 + (lowSpan - 0.03) * 0.5, backZ + 0.030]
    }));
  }

  // Upper fluted pillars, backlit lotus lattice & canopy pushed to upperParts
  if (altarTop > cutH && panelTop > splitY + 0.02) {
    const highSpan = panelTop - splitY;
    const capH = 0.055;
    const highShaftH = Math.max(0.05, highSpan - capH);
    const highShaftGeo = createTaperedCylinderGeo(0.033, 0.036, highShaftH, 16);
    const capGeo = createTaperedCylinderGeo(0.052, 0.034, capH, 16);

    for (const sx of [-1, 1]) {
      const highShaft = makeMesh(highShaftGeo, flutedMat, {
        pos: [sx * pillarX, splitY + highShaftH * 0.5, pillarZ]
      });
      const cap = makeMesh(capGeo, teakMat, {
        pos: [sx * pillarX, panelTop - capH * 0.5, pillarZ]
      });
      const capRing = makeMesh(brassRingGeo, brassMat, {
        pos: [sx * pillarX, panelTop - capH, pillarZ]
      });
      group.add(highShaft, cap, capRing);
      upperParts.push(highShaft, cap, capRing);
    }

    const upperBack = makeMesh(
      createRoundedBoxGeo(backW, highSpan, 0.036, 0.008, 2),
      teakMat,
      { pos: [0, splitY + highSpan * 0.5, backZ] }
    );
    const upperGlow = makeMesh(
      createRoundedBoxGeo(jaaliW, highSpan - 0.02, 0.012, 0.004, 2),
      glowMat,
      {
        pos: [0, splitY + (highSpan - 0.02) * 0.5, backZ + 0.020],
        castShadow: false,
        receiveShadow: false
      }
    );
    group.add(upperBack, upperGlow);
    upperParts.push(upperBack, upperGlow);

    // Vertical & horizontal jaali lattice strips
    const highSlatGeo = createRoundedBoxGeo(0.018, highSpan - 0.02, 0.014, 0.003, 2);
    for (let i = 1; i <= slatCount; i++) {
      const sx = -jaaliW * 0.5 + i * slatStep;
      const slat = makeMesh(highSlatGeo, flutedMat, {
        pos: [sx, splitY + (highSpan - 0.02) * 0.5, backZ + 0.030]
      });
      group.add(slat);
      upperParts.push(slat);
    }

    const crossBarGeo = createRoundedBoxGeo(jaaliW, 0.018, 0.014, 0.003, 2);
    for (const cy of [splitY + highSpan * 0.28, splitY + highSpan * 0.72]) {
      const bar = makeMesh(crossBarGeo, flutedMat, { pos: [0, cy, backZ + 0.032] });
      group.add(bar);
      upperParts.push(bar);
    }

    // Sacred backlit lotus mandala motif centered on upper lattice
    const lotusGroup = new THREE.Group();
    const lotusY = Math.min(panelTop - 0.28, Math.max(splitY + 0.24, 1.62));
    lotusGroup.position.set(0, lotusY, backZ + 0.038);

    const outerHaloGeo = getCachedGeo('pooja_lotus_halo_outer', () => new THREE.TorusGeometry(0.18, 0.011, 10, 32));
    const innerHaloGeo = getCachedGeo('pooja_lotus_halo_inner', () => new THREE.TorusGeometry(0.085, 0.009, 10, 26));
    lotusGroup.add(makeMesh(outerHaloGeo, brassMat));
    lotusGroup.add(makeMesh(innerHaloGeo, brassMat));

    const petalGeo = createPinchedPillowGeo(0.056, 0.014, 0.14, 8);
    for (let p = 0; p < 8; p++) {
      const angle = (p / 8) * Math.PI * 2;
      const petalPivot = new THREE.Group();
      petalPivot.rotation.z = angle;
      petalPivot.add(makeMesh(petalGeo, brassMat, {
        pos: [0, 0.125, 0.002],
        rot: [Math.PI * 0.5, 0, 0]
      }));
      lotusGroup.add(petalPivot);
    }
    group.add(lotusGroup);
    upperParts.push(lotusGroup);

    // Stepped teakwood canopy lintel + under-cove glow + twin suspended brass bells
    const canopyD = d * 0.68;
    const canopyZ = backZ + canopyD * 0.5 - 0.02;
    const canopy = makeMesh(
      createRoundedBoxGeo(w + 0.06, canopyH, canopyD, 0.012, 3),
      teakMat,
      { pos: [0, altarTop - canopyH * 0.5, canopyZ] }
    );
    const canopyCrown = makeMesh(
      createRoundedBoxGeo(w + 0.10, 0.022, canopyD + 0.04, 0.008, 2),
      walnutMat,
      { pos: [0, altarTop + 0.006, canopyZ] }
    );
    const coveGlow = makeMesh(
      createRoundedBoxGeo(w * 0.62, 0.010, 0.026, 0.003, 2),
      glowMat,
      { pos: [0, panelTop - 0.004, canopyZ + 0.04], castShadow: false, receiveShadow: false }
    );
    group.add(canopy, canopyCrown, coveGlow);
    upperParts.push(canopy, canopyCrown, coveGlow);

    const chainGeo = createTaperedCylinderGeo(0.004, 0.004, 0.22, 8);
    const bellGeo = createLatheProfileGeo('pooja_bell', [
      [0.000, 0.080],
      [0.012, 0.075],
      [0.018, 0.052],
      [0.032, 0.024],
      [0.044, 0.004],
      [0.040, 0.000],
      [0.016, 0.024],
      [0.000, 0.035]
    ], 18);
    for (const sx of [-1, 1]) {
      const bx = sx * (w * 0.22);
      const bz = canopyZ + 0.06;
      const chain = makeMesh(chainGeo, brassMat, { pos: [bx, panelTop - 0.11, bz] });
      const bell = makeMesh(bellGeo, brassMat, { pos: [bx, panelTop - 0.29, bz] });
      group.add(chain, bell);
      upperParts.push(chain, bell);
    }
  }

  addContactShadow(group, w + 0.18, d + 0.18, materials);
  tagSemantic(group, {
    name: 'Sacred Teakwood Pooja Altar',
    category: 'Architectural Feature',
    floor: floorLabel,
    room: roomName,
    description: 'Traditional-minimalist teakwood and marble Pooja altar with bevelled drawers, fluted pillars, backlit lotus jaali, and turned brass kalash & diyas',
    priority: 3
  });

  return { group, upperParts };
}

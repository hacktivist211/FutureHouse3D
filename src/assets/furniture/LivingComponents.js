import * as THREE from 'three';
import {
  getCachedGeo,
  createRoundedBoxGeo,
  createLoftedCushionGeo,
  createPinchedPillowGeo,
  createLatheProfileGeo,
  createCurvedTubeGeo,
  createTaperedCylinderGeo,
  addContactShadow,
  tagSemantic
} from '../AssetUtils.js';

function mm(n) {
  return Math.round(n * 1000);
}

function pickMat(materials, ...keys) {
  for (const k of keys) {
    if (materials && materials[k]) return materials[k];
  }
  const vals = materials ? Object.values(materials) : [];
  return vals[0] || null;
}

function makeMesh(geo, mat, { pos = null, rot = null, cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

function getBowlGeo(key, outerR, height, footR = outerR * 0.44, wall = 0.009) {
  const innerR = Math.max(0.02, outerR - wall);
  const rimY = height;
  const wellBottomY = Math.max(0.010, height * 0.16);
  return createLatheProfileGeo(
    key,
    [
      [0, 0],
      [footR, 0],
      [footR + 0.005, 0.008],
      [outerR * 0.86, height * 0.34],
      [outerR, height * 0.78],
      [outerR * 0.99, rimY - 0.004],
      [outerR - wall * 0.45, rimY],
      [innerR, rimY - 0.004],
      [innerR * 0.82, height * 0.42],
      [footR * 0.70, wellBottomY],
      [0, wellBottomY]
    ],
    28
  );
}

function getDiningBackrestArcGeo(innerR = 0.245, outerR = 0.268, halfAngle = 0.74, arcH = 0.145) {
  const key = `dining_back_arc_${mm(innerR)}_${mm(outerR)}_${mm(halfAngle)}_${mm(arcH)}`;
  return getCachedGeo(key, () => {
    const shape = new THREE.Shape();
    const startA = -Math.PI * 0.5 - halfAngle;
    const endA = -Math.PI * 0.5 + halfAngle;
    shape.absarc(0, 0, outerR, startA, endA, false);
    shape.absarc(0, 0, innerR, endA, startA, true);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: arcH,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.005,
      bevelSegments: 1,
      curveSegments: 12
    });
    // Orient extrusion vertically along +Y, centered in Y, arc wrapping rear -Z
    geo.translate(0, 0, -arcH * 0.5);
    geo.rotateX(-Math.PI * 0.5);
    geo.computeVertexNormals();
    return geo;
  });
}

function getFanAirfoilBladeGeo(bladeLen) {
  const key = `fan_airfoil_${mm(bladeLen)}`;
  return getCachedGeo(key, () => {
    const shape = new THREE.Shape();
    const rootW = 0.036;
    const midLead = 0.064;
    const midTrail = -0.056;
    const tipLead = 0.014;
    const tipTrail = -0.016;

    shape.moveTo(0, -rootW);
    shape.bezierCurveTo(
      bladeLen * 0.28, midTrail,
      bladeLen * 0.72, midTrail * 0.86,
      bladeLen - 0.025, tipTrail
    );
    shape.quadraticCurveTo(bladeLen + 0.006, 0, bladeLen - 0.022, tipLead);
    shape.bezierCurveTo(
      bladeLen * 0.72, midLead * 0.92,
      bladeLen * 0.26, midLead,
      0, rootW
    );
    shape.closePath();

    const depth = 0.008;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.005,
      bevelSegments: 1,
      curveSegments: 10
    });
    geo.translate(0, 0, -depth * 0.5);
    geo.rotateX(-Math.PI * 0.5);
    geo.computeVertexNormals();
    return geo;
  });
}

function buildDiningChairPrototype(materials) {
  const oakMat = pickMat(materials, 'woodOak', 'woodTeak');
  const taupeMat = pickMat(materials, 'fabricTaupe', 'fabricCream');

  const chair = new THREE.Group();

  // 4 tapered cylindrical timber legs
  const legH = 0.43;
  const legLen = legH - 0.002;
  const legGeo = createTaperedCylinderGeo(0.017, 0.011, legLen, 12);
  const legX = 0.175;
  const legZFront = 0.165;
  const legZBack = -0.165;
  const legSpecs = [
    [-legX, legZFront, -0.06, -0.05],
    [legX, legZFront, 0.06, -0.05],
    [-legX, legZBack, -0.05, 0.05],
    [legX, legZBack, 0.05, 0.05]
  ];
  for (const [lx, lz, rz, rx] of legSpecs) {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, legH, lz);
    legPivot.rotation.set(rx, 0, rz);
    legPivot.add(makeMesh(legGeo, oakMat, { pos: [0, -legLen * 0.5, 0] }));
    chair.add(legPivot);
  }

  // Under-seat rail frame
  chair.add(
    makeMesh(createRoundedBoxGeo(0.37, 0.032, 0.35, 0.008, 2), oakMat, {
      pos: [0, 0.415, 0]
    })
  );

  // Sculpted upholstered seat cushion
  chair.add(
    makeMesh(createLoftedCushionGeo(0.42, 0.052, 0.41, 0.012, 10), taupeMat, {
      pos: [0, 0.448, 0.008]
    })
  );

  // Curved backrest stiles
  for (const sx of [-1, 1]) {
    const stileGeo = createCurvedTubeGeo(
      `chair_stile_${sx > 0 ? 'r' : 'l'}`,
      [
        [sx * 0.175, 0.42, -0.165],
        [sx * 0.180, 0.58, -0.192],
        [sx * 0.172, 0.74, -0.205]
      ],
      0.013,
      14,
      10
    );
    chair.add(makeMesh(stileGeo, oakMat));
  }

  // Steam-bent oak backrest arc wrapping rear of seat
  const backArcGeo = getDiningBackrestArcGeo(0.245, 0.268, 0.74, 0.145);
  chair.add(
    makeMesh(backArcGeo, oakMat, {
      pos: [0, 0.735, 0.042],
      rot: [-0.08, 0, 0]
    })
  );

  addContactShadow(chair, 0.54, 0.54, materials);
  return chair;
}

/**
 * Minimalist upholstered 3-seater / 2-seater sofa with sculpted seat & reclined backrest cushions,
 * teak plinth & splayed legs, and contrasting pinched throw pillows.
 */
export function createSofaAssembly(
  materials,
  {
    w = 1.95,
    d = 0.86,
    seatH = 0.42,
    style = '3seater',
    cutH = 1.14,
    floorLabel = '',
    roomName = 'Living Room'
  } = {}
) {
  const group = new THREE.Group();
  const upperParts = [];

  const teakMat = pickMat(materials, 'woodTeak', 'woodWalnut', 'woodOak');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');
  const creamMat = pickMat(materials, 'fabricCream', 'bedSheet');
  const taupeMat = pickMat(materials, 'fabricTaupe', 'fabricCream');
  const charcoalMat = pickMat(materials, 'fabricCharcoal', 'darkBronze');

  const legH = 0.13;
  const plinthH = 0.08;
  const deckH = 0.07;
  const deckTopY = legH + plinthH + deckH; // 0.28m

  const useMetalLegs = style === 'brass' || style === 'metal';
  const legMat = useMetalLegs ? brassMat : teakMat;
  const legLen = legH - 0.002;
  const legGeo = createTaperedCylinderGeo(0.024, 0.014, legLen, 12);
  const ferruleGeo = createTaperedCylinderGeo(0.0155, 0.014, 0.024, 12);

  // 4 splayed corner legs (pivoted at plinth base so feet rest flush on floor y >= 0)
  const legOffX = Math.max(0.22, w * 0.5 - 0.11);
  const legOffZ = Math.max(0.18, d * 0.5 - 0.11);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(sx * legOffX, legH, sz * legOffZ);
      legPivot.rotation.set(-sz * 0.10, 0, sx * 0.11);
      legPivot.add(
        makeMesh(legGeo, legMat, { pos: [0, -legLen * 0.5, 0] }),
        makeMesh(ferruleGeo, brassMat, { pos: [0, -legLen + 0.012, 0], cast: false })
      );
      group.add(legPivot);
    }
  }

  // Recessed timber base plinth rail
  const plinthGeo = createRoundedBoxGeo(w - 0.06, plinthH, d - 0.06, 0.014, 3);
  group.add(makeMesh(plinthGeo, teakMat, { pos: [0, legH + plinthH * 0.5, 0] }));

  // Armrests flanking X = ±(w/2 - 0.08)
  const armW = 0.16;
  const armCenterOffset = w * 0.5 - 0.08;
  const armH = Math.max(0.36, seatH + 0.19 - (legH + plinthH));
  const armD = d - 0.04;
  const armGeo = createRoundedBoxGeo(armW, armH, armD, 0.036, 4);
  for (const sx of [-1, 1]) {
    group.add(
      makeMesh(armGeo, creamMat, {
        pos: [sx * armCenterOffset, legH + plinthH + armH * 0.5, 0]
      })
    );
  }

  // Upholstered rear frame & under-seat deck
  const innerW = Math.max(0.60, w - armW * 2);
  const backFrameH = Math.max(0.46, seatH + 0.30 - (legH + plinthH));
  const backFrameD = 0.13;
  const backFrameZ = -d * 0.5 + 0.075;
  group.add(
    makeMesh(createRoundedBoxGeo(w - 0.02, backFrameH, backFrameD, 0.028, 3), creamMat, {
      pos: [0, legH + plinthH + backFrameH * 0.5, backFrameZ]
    })
  );

  const deckD = d - 0.14;
  const deckZ = 0.055;
  group.add(
    makeMesh(createRoundedBoxGeo(innerW + 0.01, deckH, deckD, 0.014, 3), creamMat, {
      pos: [0, legH + plinthH + deckH * 0.5, deckZ]
    })
  );

  // 3 distinct sculpted seat cushions + 1.5cm crisp dark shadow seams
  const cushCount = style === '2seater' ? 2 : 3;
  const seamGap = 0.015;
  const cushW = (innerW - (cushCount - 1) * seamGap) / cushCount;
  const cushH = Math.max(0.11, seatH - deckTopY);
  const cushD = d - 0.15;
  const seatCushZ = 0.06;
  const seatCushY = deckTopY + cushH * 0.5 - 0.008;

  const seatGeo = createLoftedCushionGeo(cushW, cushH, cushD, 0.022, 12);
  const seamGeo = createRoundedBoxGeo(0.009, 0.034, cushD - 0.05, 0.003, 2);

  // 3 contoured slightly reclined backrest cushions
  const backThick = 0.14;
  const backCushH = 0.39;
  const backGeo = createLoftedCushionGeo(cushW, backThick, backCushH, 0.020, 12);
  const backCushY = seatH + 0.155;
  const backCushZ = -d * 0.5 + 0.22;

  for (let i = 0; i < cushCount; i++) {
    const cx = -innerW * 0.5 + cushW * 0.5 + i * (cushW + seamGap);
    group.add(
      makeMesh(seatGeo, creamMat, {
        pos: [cx, seatCushY, seatCushZ]
      }),
      makeMesh(backGeo, creamMat, {
        pos: [cx, backCushY, backCushZ],
        rot: [Math.PI * 0.5 - 0.19, 0, 0]
      })
    );

    if (i < cushCount - 1) {
      const seamX = cx + cushW * 0.5 + seamGap * 0.5;
      group.add(
        makeMesh(seamGeo, charcoalMat, {
          pos: [seamX, deckTopY + 0.016, seatCushZ],
          cast: false
        })
      );
    }
  }

  // 4 plump pinched throw pillows leaning organically against corners & armrests
  const largePillowGeo = createPinchedPillowGeo(0.38, 0.12, 0.36, 12);
  const smallPillowGeo = createPinchedPillowGeo(0.33, 0.11, 0.32, 12);

  for (const sx of [-1, 1]) {
    const pOuter = makeMesh(largePillowGeo, taupeMat, {
      pos: [sx * (innerW * 0.5 - 0.16), seatH + 0.145, -d * 0.5 + 0.34]
    });
    pOuter.rotation.order = 'YXZ';
    pOuter.rotation.set(Math.PI * 0.5 - 0.28, -sx * 0.45, sx * 0.12);

    const pInner = makeMesh(smallPillowGeo, charcoalMat, {
      pos: [sx * (innerW * 0.5 - 0.34), seatH + 0.130, -d * 0.5 + 0.375]
    });
    pInner.rotation.order = 'YXZ';
    pInner.rotation.set(Math.PI * 0.5 - 0.34, -sx * 0.20, sx * 0.08);

    group.add(pOuter, pInner);
  }

  addContactShadow(group, w + 0.16, d + 0.16, materials);
  tagSemantic(group, {
    name: w > 2.0 ? '3-Seater Lounge Sofa' : 'Minimalist Upholstered Sofa',
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: 'Cream linen sofa with sculpted cushions, teak plinth, and accent pillows',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Chamfered travertine / marble coffee table with sculpted pedestal or bronze-framed lower tray,
 * stacked hardcover books, and ceramic bowl.
 */
export function createCoffeeTableAssembly(
  materials,
  {
    w = 0.88,
    d = 0.56,
    round = true,
    floorLabel = '',
    roomName = 'Living Room'
  } = {}
) {
  const group = new THREE.Group();
  const upperParts = [];

  const stoneMat = pickMat(materials, 'counterMarble', 'marbleCrema');
  const walnutMat = pickMat(materials, 'woodWalnut', 'woodTeak');
  const bronzeMat = pickMat(materials, 'darkBronze', 'matteBlackMetal');
  const bookMat1 = pickMat(materials, 'cabinetBeige', 'fabricCream');
  const bookMat2 = pickMat(materials, 'fabricTaupe', 'cabinetTaupe');
  const bowlMat = pickMat(materials, 'ceramicWhite', 'bedSheet');

  const tableH = 0.38;
  const topH = 0.044;
  const topBaseY = tableH - topH;

  if (round) {
    const r = w * 0.5;
    const topGeo = createLatheProfileGeo(
      `coffee_top_round_${mm(r)}_${mm(topH)}`,
      [
        [0, 0],
        [Math.max(0.05, r - 0.018), 0],
        [Math.max(0.05, r - 0.005), 0.008],
        [r, 0.018],
        [r, topH - 0.014],
        [Math.max(0.05, r - 0.008), topH - 0.004],
        [Math.max(0.05, r - 0.020), topH],
        [0, topH]
      ],
      36
    );
    group.add(makeMesh(topGeo, stoneMat, { pos: [0, topBaseY, 0] }));

    // Dark bronze base plinth ring
    const baseRingR = Math.min(0.24, r * 0.52);
    const baseRingGeo = createLatheProfileGeo(
      `coffee_ring_${mm(baseRingR)}`,
      [
        [0, 0],
        [baseRingR, 0],
        [baseRingR, 0.016],
        [baseRingR * 0.88, 0.028],
        [0, 0.028]
      ],
      32
    );
    group.add(makeMesh(baseRingGeo, bronzeMat));

    // Sculpted walnut pedestal column + fluted perimeter ribs
    const colH = topBaseY - 0.028;
    const pedGeo = createLatheProfileGeo(
      `coffee_ped_${mm(r)}_${mm(colH)}`,
      [
        [0, 0],
        [baseRingR * 0.78, 0],
        [baseRingR * 0.54, colH * 0.38],
        [baseRingR * 0.52, colH * 0.68],
        [baseRingR * 0.74, colH - 0.018],
        [baseRingR * 0.96, colH],
        [0, colH]
      ],
      28
    );
    group.add(makeMesh(pedGeo, walnutMat, { pos: [0, 0.028, 0] }));

    const ribCount = 14;
    const ribGeo = createRoundedBoxGeo(0.016, colH - 0.036, 0.018, 0.005, 2);
    const ribR = baseRingR * 0.62;
    for (let i = 0; i < ribCount; i++) {
      const ang = (i / ribCount) * Math.PI * 2;
      group.add(
        makeMesh(ribGeo, walnutMat, {
          pos: [Math.sin(ang) * ribR, 0.028 + colH * 0.5, Math.cos(ang) * ribR],
          rot: [0, ang, 0]
        })
      );
    }

    // Upper bronze collar under stone top
    const collarGeo = createTaperedCylinderGeo(baseRingR * 0.98, baseRingR * 0.78, 0.018, 28);
    group.add(makeMesh(collarGeo, bronzeMat, { pos: [0, topBaseY - 0.009, 0] }));
  } else {
    const topGeo = createRoundedBoxGeo(w, topH, d, 0.018, 4);
    group.add(makeMesh(topGeo, stoneMat, { pos: [0, topBaseY + topH * 0.5, 0] }));

    const legGeo = createTaperedCylinderGeo(0.020, 0.013, topBaseY, 14);
    const lx = Math.max(0.12, w * 0.5 - 0.075);
    const lz = Math.max(0.10, d * 0.5 - 0.075);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(makeMesh(legGeo, bronzeMat, { pos: [sx * lx, topBaseY * 0.5, sz * lz] }));
      }
    }

    // Lower walnut shelf tray
    const trayGeo = createRoundedBoxGeo(w - 0.14, 0.022, d - 0.14, 0.009, 3);
    group.add(makeMesh(trayGeo, walnutMat, { pos: [0, 0.115, 0] }));
  }

  // Decorative stack of 2 hardcover coffee table books
  const book1Geo = createRoundedBoxGeo(0.24, 0.024, 0.17, 0.005, 2);
  const book2Geo = createRoundedBoxGeo(0.20, 0.020, 0.14, 0.005, 2);
  group.add(
    makeMesh(book1Geo, bookMat1, {
      pos: [-0.11, tableH + 0.012, 0.055],
      rot: [0, 0.26, 0]
    }),
    makeMesh(book2Geo, bookMat2, {
      pos: [-0.105, tableH + 0.024 + 0.010, 0.050],
      rot: [0, 0.08, 0]
    })
  );

  // Sculpted ceramic bowl
  const bowlGeo = getBowlGeo('coffee_ceramic_bowl', 0.105, 0.068, 0.048, 0.009);
  group.add(makeMesh(bowlGeo, bowlMat, { pos: [0.135, tableH, -0.05] }));

  addContactShadow(group, w + 0.18, (round ? w : d) + 0.18, materials);
  tagSemantic(group, {
    name: 'Travertine Coffee Table',
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: 'Bevelled travertine coffee table with sculpted pedestal, art books, and ceramic bowl',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Media console & fluted walnut backdrop unit resting against -Z wall facing +Z.
 * Split cleanly across `cutH` so Cutaway mode hides upper wall backdrop, OLED TV, and cove LED.
 */
export function createTVCredenzaAndUnit(
  materials,
  {
    panelW = 1.75,
    cabW = 1.65,
    wallSide = 'north',
    cutH = 1.14,
    floorLabel = '',
    roomName = 'Living Room',
    ceilingClearH = 2.65
  } = {}
) {
  const group = new THREE.Group();
  const upperParts = [];

  const walnutMat = pickMat(materials, 'woodWalnut', 'woodTeak');
  const slatMat = pickMat(materials, 'woodFluted', 'woodOak', 'woodWalnut');
  const cabMat = pickMat(materials, 'cabinetBeige', 'fabricCream');
  const drawerMat = pickMat(materials, 'cabinetTaupe', 'fabricTaupe');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');
  const bronzeMat = pickMat(materials, 'darkBronze', 'matteBlackMetal');
  const matteBlackMat = pickMat(materials, 'matteBlackMetal', 'darkBronze');
  const marbleMat = pickMat(materials, 'counterMarble', 'marbleCrema');
  const screenMat = pickMat(materials, 'tvScreen', 'matteBlackMetal');
  const glowMat = pickMat(materials, 'warmEmissive', 'champagneMetal');

  // Z-coordinate layout: back face near z = -0.22, credenza front near z = +0.215
  const backingZ = -0.205;
  const slatZ = -0.186;
  const cabD = 0.38;
  const cabZ = 0.025;

  const splitY = Math.max(0.68, cutH - 0.02);
  const boardTopY = Math.max(splitY + 0.48, Math.min(2.42, ceilingClearH - 0.16));
  const skirtH = 0.022;
  const lowBoardH = splitY - skirtH;
  const highBoardH = boardTopY - splitY;

  // Lower fluted timber backboard (below cutH)
  group.add(
    makeMesh(createRoundedBoxGeo(panelW, skirtH, 0.032, 0.004, 2), bronzeMat, {
      pos: [0, skirtH * 0.5, backingZ]
    }),
    makeMesh(createRoundedBoxGeo(panelW, lowBoardH, 0.024, 0.005, 2), walnutMat, {
      pos: [0, skirtH + lowBoardH * 0.5, backingZ]
    })
  );

  // Upper fluted timber backboard group (above cutH -> upperParts)
  const upperBoardGroup = new THREE.Group();
  upperBoardGroup.add(
    makeMesh(createRoundedBoxGeo(panelW, highBoardH, 0.024, 0.005, 2), walnutMat, {
      pos: [0, splitY + highBoardH * 0.5, backingZ]
    })
  );

  // Vertical bevelled timber slats split cleanly across splitY
  const slatPitch = 0.056;
  const slatW = 0.034;
  const slatD = 0.018;
  const slatCount = Math.max(6, Math.floor((panelW - 0.08) / slatPitch));
  const slatSpan = (slatCount - 1) * slatPitch;
  const lowSlatGeo = createRoundedBoxGeo(slatW, lowBoardH, slatD, 0.004, 2);
  const highSlatGeo = createRoundedBoxGeo(slatW, highBoardH, slatD, 0.004, 2);

  for (let i = 0; i < slatCount; i++) {
    const sx = -slatSpan * 0.5 + i * slatPitch;
    group.add(
      makeMesh(lowSlatGeo, slatMat, {
        pos: [sx, skirtH + lowBoardH * 0.5, slatZ]
      })
    );
    upperBoardGroup.add(
      makeMesh(highSlatGeo, slatMat, {
        pos: [sx, splitY + highBoardH * 0.5, slatZ]
      })
    );
  }

  // Dark bronze side stiles & top cap (split at splitY)
  const lowStileGeo = createRoundedBoxGeo(0.016, lowBoardH, 0.042, 0.004, 2);
  const highStileGeo = createRoundedBoxGeo(0.016, highBoardH, 0.042, 0.004, 2);
  for (const sx of [-1, 1]) {
    const edgeX = sx * (panelW * 0.5 - 0.008);
    group.add(
      makeMesh(lowStileGeo, bronzeMat, { pos: [edgeX, skirtH + lowBoardH * 0.5, slatZ - 0.006] })
    );
    upperBoardGroup.add(
      makeMesh(highStileGeo, bronzeMat, { pos: [edgeX, splitY + highBoardH * 0.5, slatZ - 0.006] })
    );
  }
  upperBoardGroup.add(
    makeMesh(createRoundedBoxGeo(panelW + 0.01, 0.018, 0.046, 0.004, 2), bronzeMat, {
      pos: [0, boardTopY + 0.009, slatZ - 0.004]
    }),
    makeMesh(createRoundedBoxGeo(panelW - 0.08, 0.012, 0.014, 0.004, 2), glowMat, {
      pos: [0, boardTopY - 0.008, slatZ + 0.010],
      cast: false
    })
  );

  group.add(upperBoardGroup);
  upperParts.push(upperBoardGroup);

  // Media console credenza on tapered champagne-brass legs
  const legH = 0.15;
  const cabBodyH = 0.34;
  const topCapH = 0.024;
  const consoleTopY = legH + cabBodyH + topCapH; // 0.514m

  const legGeo = createTaperedCylinderGeo(0.016, 0.009, legH, 12);
  const legXPositions = cabW > 1.35 ? [-cabW * 0.5 + 0.09, 0, cabW * 0.5 - 0.09] : [-cabW * 0.5 + 0.09, cabW * 0.5 - 0.09];
  for (const lx of legXPositions) {
    for (const sz of [-1, 1]) {
      group.add(
        makeMesh(legGeo, brassMat, {
          pos: [lx, legH * 0.5, cabZ + sz * (cabD * 0.5 - 0.06)]
        })
      );
    }
  }

  // Chamfered beige console cabinet + stone top cap
  group.add(
    makeMesh(createRoundedBoxGeo(cabW, cabBodyH, cabD, 0.014, 3), cabMat, {
      pos: [0, legH + cabBodyH * 0.5, cabZ]
    }),
    makeMesh(createRoundedBoxGeo(cabW + 0.018, topCapH, cabD + 0.014, 0.008, 3), marbleMat, {
      pos: [0, legH + cabBodyH + topCapH * 0.5, cabZ]
    })
  );

  // 3 distinct recessed taupe drawer fronts + champagne brass bar pulls
  const drawerGap = 0.014;
  const drawerMargin = 0.026;
  const drawerW = (cabW - drawerMargin * 2 - drawerGap * 2) / 3;
  const drawerH = cabBodyH - 0.064;
  const drawerD = 0.018;
  const drawerFrontZ = cabZ + cabD * 0.5 + 0.004;
  const drawerY = legH + cabBodyH * 0.5;

  const drawerGeo = createRoundedBoxGeo(drawerW, drawerH, drawerD, 0.006, 3);
  const pullBarGeo = createRoundedBoxGeo(drawerW * 0.36, 0.010, 0.012, 0.004, 2);
  const standoffGeo = createTaperedCylinderGeo(0.005, 0.005, 0.014, 8);

  for (let i = 0; i < 3; i++) {
    const dx = -cabW * 0.5 + drawerMargin + drawerW * 0.5 + i * (drawerW + drawerGap);
    group.add(
      makeMesh(drawerGeo, drawerMat, {
        pos: [dx, drawerY, drawerFrontZ]
      }),
      makeMesh(pullBarGeo, brassMat, {
        pos: [dx, drawerY + drawerH * 0.28, drawerFrontZ + 0.020],
        cast: false
      })
    );
    for (const sx of [-1, 1]) {
      group.add(
        makeMesh(standoffGeo, brassMat, {
          pos: [dx + sx * drawerW * 0.12, drawerY + drawerH * 0.28, drawerFrontZ + 0.012],
          rot: [Math.PI * 0.5, 0, 0],
          cast: false
        })
      );
    }
  }

  // Compact dark matte soundbar on top of the credenza
  const sbW = Math.min(0.88, cabW * 0.52);
  const sbH = 0.056;
  const sbD = 0.088;
  group.add(
    makeMesh(createRoundedBoxGeo(sbW, sbH, sbD, 0.014, 3), matteBlackMat, {
      pos: [0, consoleTopY + sbH * 0.5, cabZ + 0.02]
    }),
    makeMesh(createRoundedBoxGeo(sbW - 0.04, sbH * 0.62, 0.008, 0.003, 2), bronzeMat, {
      pos: [0, consoleTopY + sbH * 0.5, cabZ + 0.02 + sbD * 0.5 - 0.002],
      cast: false
    })
  );

  // Slim chamfered OLED TV mounted on upper backdrop (pushed to upperParts)
  const tvGroup = new THREE.Group();
  const tvW = Math.min(cabW * 0.84, panelW * 0.80);
  const tvH = tvW * 0.5625;
  const tvY = Math.max(cutH + 0.12, 1.25);
  const tvZ = -0.138;

  tvGroup.add(
    makeMesh(createRoundedBoxGeo(tvW * 0.36, tvH * 0.32, 0.030, 0.004, 2), bronzeMat, {
      pos: [0, tvY, slatZ + 0.020]
    }),
    makeMesh(createRoundedBoxGeo(tvW, tvH, 0.020, 0.007, 2), matteBlackMat, {
      pos: [0, tvY, tvZ]
    }),
    makeMesh(createRoundedBoxGeo(tvW - 0.022, tvH - 0.022, 0.006, 0.002, 2), screenMat, {
      pos: [0, tvY, tvZ + 0.010],
      cast: false
    })
  );

  group.add(tvGroup);
  upperParts.push(tvGroup);

  addContactShadow(group, Math.max(panelW, cabW) + 0.18, 0.56, materials);
  tagSemantic(group, {
    name: 'Media Console & TV Unit',
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: `Fluted walnut backdrop (${wallSide}), chamfered beige credenza, soundbar, and OLED TV`,
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Bullnose dining table with tapered teak legs, centerpiece stoneware bowl & brass candle holder,
 * and `seatCount` contoured steam-bent oak chairs tucked cleanly around the perimeter.
 */
export function createDiningTableAndChairs(
  materials,
  {
    w = 1.38,
    d = 0.84,
    seatCount = 4,
    floorLabel = '',
    roomName = 'Dining Area'
  } = {}
) {
  const group = new THREE.Group();
  const upperParts = [];

  const topMat = pickMat(materials, 'counterMarble', 'woodTeak');
  const teakMat = pickMat(materials, 'woodTeak', 'woodWalnut');
  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');
  const bowlMat = pickMat(materials, 'ceramicWhite', 'bedSheet');
  const candleMat = pickMat(materials, 'bedSheet', 'fabricCream');
  const flameMat = pickMat(materials, 'warmEmissive', 'champagneMetal');

  // Rounded-edge bullnose tabletop at y = 0.74
  const tableCenterY = 0.74;
  const topThick = 0.042;
  const topSurfaceY = tableCenterY + topThick * 0.5;
  const topUnderY = tableCenterY - topThick * 0.5;

  group.add(
    makeMesh(createRoundedBoxGeo(w, topThick, d, 0.025, 3), topMat, {
      pos: [0, tableCenterY, 0]
    })
  );

  // Subtle recessed apron frame under tabletop
  const apronH = 0.052;
  const apronY = topUnderY - apronH * 0.5;
  const apronInset = 0.095;
  const longRailW = Math.max(0.4, w - apronInset * 2);
  const shortRailD = Math.max(0.3, d - apronInset * 2);
  const longRailGeo = createRoundedBoxGeo(longRailW, apronH, 0.028, 0.006, 2);
  const shortRailGeo = createRoundedBoxGeo(0.028, apronH, shortRailD, 0.006, 2);

  for (const sz of [-1, 1]) {
    group.add(makeMesh(longRailGeo, teakMat, { pos: [0, apronY, sz * (shortRailD * 0.5)] }));
  }
  for (const sx of [-1, 1]) {
    group.add(makeMesh(shortRailGeo, teakMat, { pos: [sx * (longRailW * 0.5), apronY, 0] }));
  }

  // 4 tapered cylindrical timber legs inset neatly under corners
  const legH = topUnderY;
  const legLen = legH - 0.002;
  const legGeo = createTaperedCylinderGeo(0.028, 0.017, legLen, 16);
  const ferruleGeo = createTaperedCylinderGeo(0.018, 0.017, 0.022, 16);
  const legX = Math.max(0.20, w * 0.5 - 0.115);
  const legZ = Math.max(0.16, d * 0.5 - 0.115);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(sx * legX, legH, sz * legZ);
      legPivot.rotation.set(-sz * 0.045, 0, sx * 0.045);
      legPivot.add(
        makeMesh(legGeo, teakMat, { pos: [0, -legLen * 0.5, 0] }),
        makeMesh(ferruleGeo, brassMat, { pos: [0, -legLen + 0.011, 0], cast: false })
      );
      group.add(legPivot);
    }
  }

  // Centerpiece glazed stoneware bowl + champagne brass candle holder
  const bowlGeo = getBowlGeo('dining_center_bowl', 0.135, 0.074, 0.058, 0.010);
  group.add(makeMesh(bowlGeo, bowlMat, { pos: [-0.08, topSurfaceY, 0.02] }));

  const holderGeo = createLatheProfileGeo(
    'dining_candle_holder',
    [
      [0, 0],
      [0.046, 0],
      [0.042, 0.012],
      [0.012, 0.024],
      [0.010, 0.075],
      [0.032, 0.092],
      [0.032, 0.104],
      [0.024, 0.104],
      [0.024, 0.094],
      [0, 0.094]
    ],
    22
  );
  group.add(
    makeMesh(holderGeo, brassMat, { pos: [0.13, topSurfaceY, -0.04] }),
    makeMesh(createTaperedCylinderGeo(0.018, 0.019, 0.075, 16), candleMat, {
      pos: [0.13, topSurfaceY + 0.094 + 0.0375, -0.04]
    }),
    makeMesh(createTaperedCylinderGeo(0.002, 0.005, 0.014, 8), flameMat, {
      pos: [0.13, topSurfaceY + 0.094 + 0.075 + 0.007, -0.04],
      cast: false
    })
  );

  // Build chair placements based on seatCount & table proportions
  const placements = [];
  const sideZ = d * 0.5 + 0.18;
  const endX = w * 0.5 + 0.18;

  if (seatCount <= 2) {
    placements.push([0, -sideZ, 0.02], [0, sideZ, Math.PI - 0.02]);
  } else if (seatCount <= 4) {
    const xOff = w * 0.24;
    placements.push(
      [-xOff, -sideZ, 0.03],
      [xOff, -sideZ, -0.03],
      [-xOff, sideZ, Math.PI - 0.02],
      [xOff, sideZ, Math.PI + 0.03]
    );
  } else if (w >= 1.75) {
    const xCols = [-w * 0.32, 0, w * 0.32];
    for (const xc of xCols) {
      placements.push([xc, -sideZ, 0.02], [xc, sideZ, Math.PI - 0.02]);
    }
    if (seatCount > 6) {
      placements.push([-endX, 0, Math.PI * 0.5], [endX, 0, -Math.PI * 0.5]);
    }
  } else {
    const xOff = w * 0.24;
    placements.push(
      [-xOff, -sideZ, 0.03],
      [xOff, -sideZ, -0.03],
      [-xOff, sideZ, Math.PI - 0.02],
      [xOff, sideZ, Math.PI + 0.03],
      [-endX, 0, Math.PI * 0.5 + 0.02],
      [endX, 0, -Math.PI * 0.5 - 0.02]
    );
  }

  const countToPlace = Math.min(seatCount, placements.length);
  for (let i = 0; i < countToPlace; i++) {
    const [cx, cz, ry] = placements[i];
    const chair = buildDiningChairPrototype(materials);
    chair.position.set(cx, 0, cz);
    chair.rotation.y = ry;
    tagSemantic(chair, {
      name: 'Dining Chair',
      category: 'Furniture',
      floor: floorLabel,
      room: roomName,
      description: 'Steam-bent oak dining chair with sculpted taupe seat cushion',
      priority: 3
    });
    group.add(chair);
  }

  addContactShadow(group, w + 0.26, d + 0.26, materials);
  tagSemantic(group, {
    name: `${seatCount}-Seater Dining Set`,
    category: 'Furniture',
    floor: floorLabel,
    room: roomName,
    description: 'Bullnose dining table with turned teak legs, centerpiece bowl, and steam-bent oak chairs',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Architectural 3-blade ceiling fan.
 * Local origin (0, 0, 0) is at the ceiling mount plane and drops downward to y = -dropH.
 */
export function createCeilingFanAssembly(
  materials,
  {
    spanRadius = 0.56,
    dropH = 0.28,
    floorLabel = '',
    roomName = 'Room'
  } = {}
) {
  const group = new THREE.Group();

  const brassMat = pickMat(materials, 'champagneMetal', 'darkBronze');
  const bronzeMat = pickMat(materials, 'darkBronze', 'matteBlackMetal');
  const bladeMat = pickMat(materials, 'woodOak', 'matteBlackMetal', 'woodWalnut');

  const safeDrop = Math.max(0.18, dropH);
  const hubBottomY = -safeDrop;
  const hubHeight = 0.095;
  const hubTopY = hubBottomY + hubHeight;

  // Ceiling canopy cup flush at y = 0 dropping downward
  const canopyGeo = createLatheProfileGeo(
    'fan_canopy_cup',
    [
      [0, 0],
      [0.068, 0],
      [0.068, -0.010],
      [0.048, -0.036],
      [0.022, -0.052],
      [0.015, -0.060],
      [0, -0.060]
    ],
    24
  );
  group.add(makeMesh(canopyGeo, brassMat));

  // Slim champagne metal downrod
  const rodH = Math.max(0.06, safeDrop - hubHeight - 0.03);
  const rodGeo = createTaperedCylinderGeo(0.012, 0.012, rodH, 14);
  group.add(
    makeMesh(rodGeo, brassMat, {
      pos: [0, -0.045 - rodH * 0.5, 0]
    })
  );

  // Sculpted aerodynamic motor hub centered above y = -dropH
  const hubGeo = createLatheProfileGeo(
    `fan_motor_hub_${mm(hubHeight)}`,
    [
      [0, hubTopY],
      [0.022, hubTopY],
      [0.064, hubTopY - 0.016],
      [0.106, hubTopY - 0.040],
      [0.106, hubTopY - 0.058],
      [0.088, hubBottomY + 0.020],
      [0.048, hubBottomY + 0.006],
      [0, hubBottomY]
    ],
    28
  );
  group.add(makeMesh(hubGeo, brassMat));

  // Subtle dark bronze blade-mount collar ring
  const collarY = hubTopY - 0.049;
  group.add(
    makeMesh(createTaperedCylinderGeo(0.109, 0.109, 0.016, 28), bronzeMat, {
      pos: [0, collarY, 0],
      cast: false
    })
  );

  // 3 contoured tapered airfoil blades
  const bladeRootR = 0.086;
  const bladeLen = Math.max(0.24, spanRadius - bladeRootR);
  const bladeGeo = getFanAirfoilBladeGeo(bladeLen);
  const shankGeo = createRoundedBoxGeo(0.068, 0.010, 0.040, 0.004, 2);

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.y = ang;

    const shank = makeMesh(shankGeo, brassMat, {
      pos: [bladeRootR + 0.016, collarY, 0],
      rot: [0.165, 0, 0],
      cast: false
    });
    const blade = makeMesh(bladeGeo, bladeMat, {
      pos: [bladeRootR, collarY, 0],
      rot: [0.165, 0, 0]
    });

    pivot.add(shank, blade);
    group.add(pivot);
  }

  tagSemantic(group, {
    name: 'Architectural Ceiling Fan',
    category: 'Appliance',
    floor: floorLabel,
    room: roomName,
    description: 'Low-profile 3-blade designer ceiling fan with brushed brass hub',
    priority: 3
  });

  return { group, upperParts: [group] };
}

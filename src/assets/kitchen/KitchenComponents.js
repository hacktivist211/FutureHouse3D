import * as THREE from 'three';
import {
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

function setShadow(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

const DOOR_SIDE_ROT = {
  '+z': 0,
  '-z': Math.PI,
  '+x': Math.PI * 0.5,
  '-x': -Math.PI * 0.5
};

const ORIENT_ROT = {
  z: 0,
  '+z': 0,
  '-z': Math.PI,
  x: Math.PI * 0.5,
  '+x': Math.PI * 0.5,
  '-x': -Math.PI * 0.5
};

/**
 * Modular lower kitchen counter assembly with recessed granite kick plinth,
 * chamfered cabinet carcass, shaker-recessed doors with champagne finger-pulls,
 * and bullnose bevelled countertop overhanging 1.5 cm.
 */
export function createCounterModule(materials, {
  w = 1.20,
  h = 0.84,
  d = 0.60,
  doorSide = '+z',
  cabinetMatKey = 'cabinetBeige',
  topMatKey = 'counterMarble',
  floorLabel = '',
  roomName = 'Kitchen'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const rotY = DOOR_SIDE_ROT[doorSide] ?? 0;
  const faceAlongX = doorSide === '+z' || doorSide === '-z';
  const cw = faceAlongX ? w : d;
  const cd = faceAlongX ? d : w;

  const cabMat = materials?.[cabinetMatKey] || materials?.cabinetBeige || materials?.cabinetTaupe;
  const topMat = materials?.[topMatKey] || materials?.counterMarble || materials?.marbleCrema;
  const plinthMat = materials?.darkGranite || materials?.darkBronze || materials?.matteBlackMetal;
  const pullMat = materials?.champagneMetal || materials?.metalChrome;
  const revealMat = materials?.darkBronze || materials?.matteBlackMetal;

  const inner = new THREE.Group();
  inner.rotation.y = rotY;
  group.add(inner);

  const kickH = Math.min(0.09, h * 0.14);
  const topThick = 0.04;
  const carcassH = Math.max(0.22, h - kickH - topThick);

  // Recessed dark granite kick plinth (y = 0..0.09)
  const kickW = Math.max(0.08, cw - 0.02);
  const kickD = Math.max(0.08, cd - 0.05);
  const kick = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(kickW, kickH, kickD, 0.004, 2),
    plinthMat
  ));
  kick.position.set(0, kickH * 0.5, -0.02);
  inner.add(kick);

  // Chamfered cabinet carcass behind the door fronts
  const doorThick = 0.018;
  const carcassD = Math.max(0.10, cd - doorThick);
  const carcass = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(Math.max(0.08, cw - 0.004), carcassH, carcassD, 0.007, 3),
    cabMat
  ));
  carcass.position.set(0, kickH + carcassH * 0.5, -doorThick * 0.5);
  inner.add(carcass);

  // Shadow Gola reveal strip immediately under countertop
  const revealBar = new THREE.Mesh(
    createRoundedBoxGeo(Math.max(0.08, cw - 0.012), 0.012, 0.016, 0.002, 2),
    revealMat
  );
  revealBar.position.set(0, kickH + carcassH - 0.006, cd * 0.5 - 0.012);
  inner.add(revealBar);

  // Recessed-panel cabinet doors along +z + horizontal champagne finger-pulls
  const doorGap = 0.006;
  const sideMargin = 0.004;
  const numDoors = Math.max(1, Math.round(cw / 0.45));
  const doorW = (cw - sideMargin * 2 - doorGap * (numDoors - 1)) / numDoors;
  const doorH = Math.max(0.16, carcassH - 0.014);
  const doorCY = kickH + 0.005 + doorH * 0.5;
  const doorZ = cd * 0.5 - doorThick * 0.5;

  const stileW = Math.min(0.036, doorW * 0.16);
  const railH = Math.min(0.038, doorH * 0.14);
  const innerPanelW = Math.max(0.04, doorW - stileW * 2 + 0.004);
  const innerPanelH = Math.max(0.06, doorH - railH * 2 + 0.004);
  const pullW = Math.max(0.06, doorW * 0.76);

  const panelGeo = createRoundedBoxGeo(innerPanelW, innerPanelH, 0.011, 0.003, 2);
  const railGeo = createRoundedBoxGeo(doorW, railH, doorThick, 0.004, 2);
  const stileGeo = createRoundedBoxGeo(stileW, Math.max(0.04, doorH - railH * 2), doorThick, 0.004, 2);
  const pullGeo = createRoundedBoxGeo(pullW, 0.014, 0.016, 0.004, 2);
  const pullLipGeo = createRoundedBoxGeo(pullW, 0.005, 0.020, 0.002, 2);

  for (let i = 0; i < numDoors; i++) {
    const dx = -cw * 0.5 + sideMargin + doorW * 0.5 + i * (doorW + doorGap);
    const doorGrp = new THREE.Group();
    doorGrp.position.set(dx, doorCY, doorZ);

    const panel = setShadow(new THREE.Mesh(panelGeo, cabMat));
    panel.position.z = -0.0035;

    const topRail = setShadow(new THREE.Mesh(railGeo, cabMat));
    topRail.position.y = doorH * 0.5 - railH * 0.5;

    const botRail = setShadow(new THREE.Mesh(railGeo, cabMat));
    botRail.position.y = -doorH * 0.5 + railH * 0.5;

    const leftStile = setShadow(new THREE.Mesh(stileGeo, cabMat));
    leftStile.position.x = -doorW * 0.5 + stileW * 0.5;

    const rightStile = setShadow(new THREE.Mesh(stileGeo, cabMat));
    rightStile.position.x = doorW * 0.5 - stileW * 0.5;

    // Brushed champagne metal horizontal profile finger-pull at top edge
    const pull = setShadow(new THREE.Mesh(pullGeo, pullMat), true, false);
    pull.position.set(0, doorH * 0.5 - 0.008, doorThick * 0.5 + 0.002);

    const pullLip = setShadow(new THREE.Mesh(pullLipGeo, pullMat), true, false);
    pullLip.position.set(0, doorH * 0.5 - 0.002, doorThick * 0.5 + 0.005);

    doorGrp.add(panel, topRail, botRail, leftStile, rightStile, pull, pullLip);
    inner.add(doorGrp);
  }

  // Bullnose bevelled marble/granite countertop (0.04m thick, 1.5cm overhang)
  const topW = cw + 0.015;
  const topD = cd + 0.015;
  const top = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(topW, topThick, topD, 0.016, 4),
    topMat
  ));
  top.position.set(0, h - topThick * 0.5, 0.0075);
  inner.add(top);

  addContactShadow(group, w + 0.08, d + 0.08, materials, 0.004);

  tagSemantic(group, {
    name: 'Modular Kitchen Counter',
    category: 'Kitchen',
    floor: floorLabel,
    room: roomName,
    description: 'Matte cabinetry with brushed brass pulls and bullnose marble top',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * 3-burner tempered black ceramic glass hob with cast-iron pan trivet rings,
 * brushed brass burner crowns, rotary control knobs, and a stainless steel kettle.
 * Local origin y = 0 sits directly on the countertop surface.
 */
export function createHobUnit(materials, {
  w = 0.64,
  d = 0.46,
  floorLabel = '',
  roomName = 'Kitchen'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const glassMat = materials?.tvScreen || materials?.darkFrame;
  const ironMat = materials?.matteBlackMetal || materials?.darkFrame;
  const brassMat = materials?.champagneMetal || materials?.metalChrome;
  const steelMat = materials?.stainlessSteel || materials?.metalChrome;

  // Lower bezel frame + bevelled ceramic glass deck
  const base = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w, 0.014, d, 0.006, 2),
    ironMat
  ), true, true);
  base.position.y = 0.007;

  const glassTop = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(Math.max(0.1, w - 0.012), 0.014, Math.max(0.1, d - 0.012), 0.006, 3),
    glassMat
  ), false, true);
  glassTop.position.y = 0.015;
  group.add(base, glassTop);

  const ySurf = 0.022;

  const burners = [
    { x: -w * 0.25, z: -0.01, rRing: 0.106, rCrown: 0.054, hasKettle: true },
    { x: w * 0.23, z: -d * 0.17, rRing: 0.086, rCrown: 0.042, hasKettle: false },
    { x: w * 0.23, z: d * 0.18, rRing: 0.070, rCrown: 0.032, hasKettle: false }
  ];

  for (let i = 0; i < burners.length; i++) {
    const b = burners[i];
    const bGrp = new THREE.Group();
    bGrp.position.set(b.x, ySurf, b.z);

    // Matte drip saucer
    const saucer = new THREE.Mesh(
      createTaperedCylinderGeo(b.rRing * 0.85, b.rRing * 0.78, 0.003, 24),
      ironMat
    );
    saucer.position.y = 0.0015;

    // Stepped brass burner crown
    const crown = setShadow(new THREE.Mesh(
      createLatheProfileGeo(`hob_crown_${mm(b.rCrown)}`, [
        [0, 0.002],
        [b.rCrown, 0.002],
        [b.rCrown * 0.94, 0.012],
        [b.rCrown * 0.80, 0.013],
        [b.rCrown * 0.78, 0.018],
        [0, 0.018]
      ], 24),
      brassMat
    ), true, false);

    // Matte cast-iron cap atop burner
    const cap = new THREE.Mesh(
      createTaperedCylinderGeo(b.rCrown * 0.84, b.rCrown * 0.90, 0.005, 22),
      ironMat
    );
    cap.position.y = 0.0205;

    // Cast-iron circular pan trivet ring + 4 radial support ribs
    const trivetRing = setShadow(new THREE.Mesh(
      createLatheProfileGeo(`hob_trivet_${mm(b.rRing)}`, [
        [b.rRing - 0.008, 0.004],
        [b.rRing + 0.008, 0.004],
        [b.rRing + 0.008, 0.024],
        [b.rRing + 0.005, 0.027],
        [b.rRing - 0.005, 0.027],
        [b.rRing - 0.008, 0.024],
        [b.rRing - 0.008, 0.004]
      ], 28),
      ironMat
    ), true, true);

    const fingerLen = Math.max(0.02, b.rRing - b.rCrown * 0.65);
    const fingerGeo = createRoundedBoxGeo(fingerLen, 0.011, 0.011, 0.003, 2);
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) * 0.5 + Math.PI * 0.25;
      const finger = setShadow(new THREE.Mesh(fingerGeo, ironMat), true, false);
      const midR = b.rRing - fingerLen * 0.42;
      finger.position.set(Math.cos(ang) * midR, 0.021, Math.sin(ang) * midR);
      finger.rotation.y = -ang;
      bGrp.add(finger);
    }

    bGrp.add(saucer, crown, cap, trivetRing);

    // Small stainless steel kettle resting on main burner trivet
    if (b.hasKettle) {
      const kettle = new THREE.Group();
      kettle.position.set(0, 0.027, 0);
      kettle.rotation.y = 0.35;

      const body = setShadow(new THREE.Mesh(
        createLatheProfileGeo('hob_kettle_body_v1', [
          [0, 0],
          [0.074, 0],
          [0.088, 0.018],
          [0.086, 0.048],
          [0.068, 0.098],
          [0.050, 0.116],
          [0.053, 0.122],
          [0.044, 0.124],
          [0.044, 0.132],
          [0.022, 0.138],
          [0, 0.139]
        ], 26),
        steelMat
      ), true, true);

      const lidKnob = new THREE.Mesh(
        createTaperedCylinderGeo(0.011, 0.008, 0.014, 16),
        ironMat
      );
      lidKnob.position.y = 0.145;

      const handle = setShadow(new THREE.Mesh(
        createCurvedTubeGeo('hob_kettle_handle_v1', [
          [0, 0.085, -0.068],
          [0, 0.145, -0.085],
          [0, 0.185, -0.035],
          [0, 0.175, 0.032],
          [0, 0.125, 0.045]
        ], 0.008, 18, 8),
        ironMat
      ), true, false);

      const spout = setShadow(new THREE.Mesh(
        createTaperedCylinderGeo(0.009, 0.016, 0.065, 14),
        steelMat
      ), true, false);
      spout.position.set(0, 0.072, 0.086);
      spout.rotation.x = 0.85;

      kettle.add(body, lidKnob, handle, spout);
      bGrp.add(kettle);
    }

    group.add(bGrp);
  }

  // Three tactile rotary control knobs on front glass strip
  const knobBodyGeo = createTaperedCylinderGeo(0.015, 0.017, 0.014, 18);
  const knobCollarGeo = createTaperedCylinderGeo(0.018, 0.019, 0.004, 18);
  for (let i = 0; i < 3; i++) {
    const kx = (i - 1) * 0.075 + w * 0.12;
    const kz = d * 0.5 - 0.042;
    const collar = new THREE.Mesh(knobCollarGeo, brassMat);
    collar.position.set(kx, ySurf + 0.002, kz);
    const knob = setShadow(new THREE.Mesh(knobBodyGeo, ironMat), true, false);
    knob.position.set(kx, ySurf + 0.010, kz);
    group.add(collar, knob);
  }

  tagSemantic(group, {
    name: '3-Burner Glass Hob',
    category: 'Appliance',
    floor: floorLabel,
    room: roomName,
    description: 'Tempered black ceramic glass hob with cast-iron trivets, brass burner crowns and steel kettle',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Brushed stainless steel sink with raised perimeter deck, sunken basin tray,
 * subtle drain strainer, and curved swan-neck tubular single-lever mixer faucet.
 * Local origin y = 0 rests on the countertop surface.
 */
export function createSinkAndFaucet(materials, {
  w = 0.56,
  d = 0.42,
  orient = 'z',
  floorLabel = '',
  roomName = 'Kitchen'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const steelMat = materials?.stainlessSteel || materials?.metalChrome;
  const chromeMat = materials?.metalChrome || materials?.stainlessSteel;
  const darkMat = materials?.matteBlackMetal || materials?.darkFrame;

  const inner = new THREE.Group();
  inner.rotation.y = ORIENT_ROT[orient] ?? 0;
  group.add(inner);

  const rimH = 0.018;
  const backDeckD = Math.min(0.08, d * 0.20);
  const sideRim = 0.034;

  // Stainless rim frame creating a sunken basin recess
  const backDeck = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w, rimH, backDeckD, 0.005, 2),
    steelMat
  ), true, true);
  backDeck.position.set(0, rimH * 0.5, -d * 0.5 + backDeckD * 0.5);

  const frontRim = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w, rimH, sideRim, 0.005, 2),
    steelMat
  ), true, true);
  frontRim.position.set(0, rimH * 0.5, d * 0.5 - sideRim * 0.5);

  const sideLen = Math.max(0.08, d - backDeckD - sideRim + 0.006);
  const sideZ = (backDeckD - sideRim) * 0.5;
  const sideGeo = createRoundedBoxGeo(sideRim, rimH, sideLen, 0.005, 2);

  const leftRim = setShadow(new THREE.Mesh(sideGeo, steelMat), true, true);
  leftRim.position.set(-w * 0.5 + sideRim * 0.5, rimH * 0.5, sideZ);

  const rightRim = setShadow(new THREE.Mesh(sideGeo, steelMat), true, true);
  rightRim.position.set(w * 0.5 - sideRim * 0.5, rimH * 0.5, sideZ);

  // Sunken stainless basin floor tray
  const basinW = Math.max(0.12, w - sideRim * 2 + 0.006);
  const basinD = Math.max(0.10, d - backDeckD - sideRim + 0.006);
  const basinFloor = new THREE.Mesh(
    createRoundedBoxGeo(basinW, 0.005, basinD, 0.002, 2),
    steelMat
  );
  basinFloor.position.set(0, 0.0025, sideZ);
  basinFloor.receiveShadow = true;

  // Subtle stepped inner basin walls for clean depth shadow
  const wallT = 0.008;
  const wallH = rimH - 0.004;
  const backWall = new THREE.Mesh(createRoundedBoxGeo(basinW, wallH, wallT, 0.002, 1), steelMat);
  backWall.position.set(0, 0.004 + wallH * 0.5, -d * 0.5 + backDeckD + wallT * 0.5);
  const frontWall = new THREE.Mesh(createRoundedBoxGeo(basinW, wallH, wallT, 0.002, 1), steelMat);
  frontWall.position.set(0, 0.004 + wallH * 0.5, d * 0.5 - sideRim - wallT * 0.5);

  inner.add(backDeck, frontRim, leftRim, rightRim, basinFloor, backWall, frontWall);

  // Drain strainer flange & perforated dark basket
  const strainerRim = new THREE.Mesh(
    createTaperedCylinderGeo(0.044, 0.044, 0.003, 22),
    chromeMat
  );
  strainerRim.position.set(0, 0.006, sideZ);

  const strainerBasket = new THREE.Mesh(
    createTaperedCylinderGeo(0.028, 0.028, 0.004, 18),
    darkMat
  );
  strainerBasket.position.set(0, 0.0065, sideZ);

  const strainerPin = new THREE.Mesh(
    createTaperedCylinderGeo(0.007, 0.007, 0.006, 12),
    chromeMat
  );
  strainerPin.position.set(0, 0.008, sideZ);
  inner.add(strainerRim, strainerBasket, strainerPin);

  // Curved swan-neck tubular mixer faucet + single-lever chrome handle
  const tapZ = -d * 0.5 + backDeckD * 0.52;
  const escutcheon = setShadow(new THREE.Mesh(
    createTaperedCylinderGeo(0.022, 0.025, 0.012, 20),
    chromeMat
  ), true, false);
  escutcheon.position.set(0, rimH + 0.006, tapZ);

  const mixerBody = setShadow(new THREE.Mesh(
    createTaperedCylinderGeo(0.016, 0.018, 0.072, 20),
    chromeMat
  ), true, false);
  mixerBody.position.set(0, rimH + 0.048, tapZ);

  const spoutReachZ = Math.min(0.04, sideZ + 0.01);
  const swanNeck = setShadow(new THREE.Mesh(
    createCurvedTubeGeo(`sink_faucet_${mm(d)}`, [
      [0, rimH + 0.078, tapZ],
      [0, rimH + 0.185, tapZ - 0.006],
      [0, rimH + 0.258, tapZ + 0.036],
      [0, rimH + 0.246, (tapZ + spoutReachZ) * 0.55],
      [0, rimH + 0.188, spoutReachZ]
    ], 0.0095, 22, 10),
    chromeMat
  ), true, false);

  const aerator = new THREE.Mesh(
    createTaperedCylinderGeo(0.012, 0.011, 0.016, 16),
    chromeMat
  );
  aerator.position.set(0, rimH + 0.184, spoutReachZ);

  // Single-lever side mixer handle
  const leverHub = new THREE.Mesh(
    createTaperedCylinderGeo(0.010, 0.010, 0.018, 14),
    chromeMat
  );
  leverHub.rotation.z = Math.PI * 0.5;
  leverHub.position.set(0.020, rimH + 0.056, tapZ);

  const leverPaddle = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(0.007, 0.008, 0.060, 0.003, 2),
    chromeMat
  ), true, false);
  leverPaddle.position.set(0.028, rimH + 0.064, tapZ + 0.022);
  leverPaddle.rotation.x = -0.26;

  inner.add(escutcheon, mixerBody, swanNeck, aerator, leverHub, leverPaddle);

  tagSemantic(group, {
    name: 'Kitchen Sink & Mixer Faucet',
    category: 'Fixture',
    floor: floorLabel,
    room: roomName,
    description: 'Brushed stainless sink basin with drain strainer and swan-neck single-lever mixer',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Wall-mounted angled glass-and-stainless exhaust chimney hood with vertical
 * telescopic flue column rising to ceiling. Canopy & flue reside in upperParts.
 */
export function createChimneyHood(materials, {
  w = 0.72,
  wallSide = '-z',
  cutH = 1.14,
  floorLabel = '',
  roomName = 'Kitchen'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const steelMat = materials?.stainlessSteel || materials?.metalChrome;
  const glassMat = materials?.tvScreen || materials?.darkFrame;
  const trimGlassMat = materials?.glassClear || glassMat;
  const darkMat = materials?.matteBlackMetal || materials?.darkFrame;
  const lightMat = materials?.warmEmissive || steelMat;

  const inner = new THREE.Group();
  inner.rotation.y = DOOR_SIDE_ROT[wallSide] ?? 0;
  group.add(inner);

  const canopyY = 1.62;
  const pushUpper = (obj, baseY) => {
    if (baseY >= cutH) upperParts.push(obj);
    return obj;
  };

  // Stainless horizontal filter deck
  const deck = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w, 0.044, 0.44, 0.008, 2),
    steelMat
  ), true, true);
  deck.position.set(0, canopyY, -0.04);
  inner.add(pushUpper(deck, canopyY - 0.022));

  // Recessed baffle grease filters underneath
  const filterW = (w - 0.09) * 0.5;
  const filterGeo = createRoundedBoxGeo(filterW, 0.008, 0.28, 0.003, 2);
  for (const sx of [-1, 1]) {
    const flt = new THREE.Mesh(filterGeo, darkMat);
    flt.position.set(sx * (filterW * 0.5 + 0.012), canopyY - 0.022, -0.04);
    inner.add(pushUpper(flt, canopyY - 0.026));
  }

  // Under-hood warm LED task light bar
  const taskLight = new THREE.Mesh(
    createRoundedBoxGeo(w * 0.68, 0.008, 0.024, 0.003, 2),
    lightMat
  );
  taskLight.position.set(0, canopyY - 0.022, 0.13);
  inner.add(pushUpper(taskLight, canopyY - 0.026));

  // Angled sculpted glass-and-stainless front visor
  const visor = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w + 0.008, 0.016, 0.34, 0.006, 2),
    glassMat
  ), true, false);
  visor.position.set(0, canopyY + 0.068, 0.02);
  visor.rotation.x = 0.38;
  inner.add(pushUpper(visor, canopyY));

  const visorEdge = new THREE.Mesh(
    createRoundedBoxGeo(w + 0.012, 0.008, 0.036, 0.003, 2),
    trimGlassMat
  );
  visorEdge.position.set(0, canopyY + 0.006, 0.175);
  visorEdge.rotation.x = 0.38;
  inner.add(pushUpper(visorEdge, canopyY));

  // Upper canopy crown housing transitioning into flue
  const collar = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(Math.max(0.26, w * 0.54), 0.085, 0.28, 0.012, 2),
    steelMat
  ), true, true);
  collar.position.set(0, canopyY + 0.06, -0.11);
  inner.add(pushUpper(collar, canopyY + 0.02));

  // Telescopic vertical rectangular flue column rising to ~2.75m ceiling
  const lowerFlue = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(0.24, 0.56, 0.22, 0.008, 2),
    steelMat
  ), true, true);
  lowerFlue.position.set(0, canopyY + 0.37, -0.15);
  inner.add(pushUpper(lowerFlue, canopyY + 0.09));

  const upperFlue = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(0.216, 0.56, 0.196, 0.008, 2),
    steelMat
  ), true, true);
  upperFlue.position.set(0, canopyY + 0.87, -0.16);
  inner.add(pushUpper(upperFlue, canopyY + 0.59));

  tagSemantic(group, {
    name: 'Kitchen Exhaust Chimney',
    category: 'Appliance',
    floor: floorLabel,
    room: roomName,
    description: 'Angled tempered-glass and brushed stainless exhaust hood with telescopic flue',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Brushed stainless double-door / French-door refrigerator cleanly split around cutH
 * with recessed center vertical seam, vertical integrated champagne handles,
 * water-dispenser inset, and floor contact shadow.
 */
export function createRefrigeratorAssembly(materials, {
  w = 0.72,
  d = 0.68,
  h = 1.72,
  cutH = 1.14,
  floorLabel = '',
  roomName = 'Kitchen'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const steelMat = materials?.stainlessSteel || materials?.metalChrome;
  const handleMat = materials?.champagneMetal || materials?.metalChrome;
  const darkMat = materials?.matteBlackMetal || materials?.darkBronze;
  const glassMat = materials?.tvScreen || darkMat;

  const splitY = Math.min(Math.max(0.45, cutH - 0.02), h - 0.15);
  const footH = 0.02;
  const bodyD = d - 0.045;
  const doorThick = 0.042;
  const doorZ = d * 0.5 - doorThick * 0.5;
  const doorGap = 0.008;
  const doorW = (w - doorGap) * 0.5;

  // Leveling feet
  const footGeo = createTaperedCylinderGeo(0.022, 0.020, footH, 12);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(footGeo, darkMat);
      foot.position.set(sx * (w * 0.42), footH * 0.5, sz * (d * 0.38));
      group.add(foot);
    }
  }

  // Lower carcass (below cutH)
  const lowBodyH = splitY - footH;
  const lowBody = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w - 0.006, lowBodyH, bodyD, 0.012, 3),
    steelMat
  ));
  lowBody.position.set(0, footH + lowBodyH * 0.5, -0.022);
  group.add(lowBody);

  // Upper carcass (above cutH -> upperParts)
  const highBodyH = h - splitY;
  const highBody = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w - 0.006, highBodyH, bodyD, 0.012, 3),
    steelMat
  ));
  highBody.position.set(0, splitY + highBodyH * 0.5, -0.022);
  group.add(highBody);
  upperParts.push(highBody);

  // Lower & upper split double doors flanking recessed center vertical seam
  const lowDoorH = splitY - (footH + 0.008);
  const lowDoorGeo = createRoundedBoxGeo(doorW, lowDoorH, doorThick, 0.009, 3);
  const highDoorGeo = createRoundedBoxGeo(doorW, highBodyH - 0.004, doorThick, 0.009, 3);

  for (const sx of [-1, 1]) {
    const dx = sx * (doorW * 0.5 + doorGap * 0.5);
    const dLow = setShadow(new THREE.Mesh(lowDoorGeo, steelMat));
    dLow.position.set(dx, footH + 0.008 + lowDoorH * 0.5, doorZ);
    group.add(dLow);

    const dHigh = setShadow(new THREE.Mesh(highDoorGeo, steelMat));
    dHigh.position.set(dx, splitY + (highBodyH - 0.004) * 0.5, doorZ);
    group.add(dHigh);
    upperParts.push(dHigh);
  }

  // Recessed center vertical shadow seam
  const lowSeam = new THREE.Mesh(
    createRoundedBoxGeo(doorGap + 0.002, lowDoorH, 0.012, 0.002, 1),
    darkMat
  );
  lowSeam.position.set(0, footH + 0.008 + lowDoorH * 0.5, doorZ - 0.010);
  group.add(lowSeam);

  const highSeam = new THREE.Mesh(
    createRoundedBoxGeo(doorGap + 0.002, highBodyH - 0.004, 0.012, 0.002, 1),
    darkMat
  );
  highSeam.position.set(0, splitY + (highBodyH - 0.004) * 0.5, doorZ - 0.010);
  group.add(highSeam);
  upperParts.push(highSeam);

  // Vertical integrated satin champagne handles (split around cutH)
  const handleX = 0.044;
  const handleLowBot = Math.min(0.62, splitY - 0.14);
  const handleLowTop = splitY - 0.004;
  const handleLowLen = Math.max(0.10, handleLowTop - handleLowBot);
  const handleHighBot = splitY + 0.004;
  const handleHighTop = Math.min(h - 0.22, 1.48);
  const handleHighLen = Math.max(0.10, handleHighTop - handleHighBot);

  const hLowGeo = createRoundedBoxGeo(0.018, handleLowLen, 0.024, 0.006, 2);
  const hHighGeo = createRoundedBoxGeo(0.018, handleHighLen, 0.024, 0.006, 2);
  const standoffGeo = createTaperedCylinderGeo(0.007, 0.007, 0.020, 10);

  for (const sx of [-1, 1]) {
    const hx = sx * handleX;
    const hLow = setShadow(new THREE.Mesh(hLowGeo, handleMat), true, false);
    hLow.position.set(hx, handleLowBot + handleLowLen * 0.5, d * 0.5 + 0.014);
    group.add(hLow);

    const hHigh = setShadow(new THREE.Mesh(hHighGeo, handleMat), true, false);
    hHigh.position.set(hx, handleHighBot + handleHighLen * 0.5, d * 0.5 + 0.014);
    group.add(hHigh);
    upperParts.push(hHigh);

    const botPin = new THREE.Mesh(standoffGeo, darkMat);
    botPin.rotation.x = Math.PI * 0.5;
    botPin.position.set(hx, handleLowBot + 0.04, d * 0.5 + 0.004);
    group.add(botPin);

    const topPin = new THREE.Mesh(standoffGeo, darkMat);
    topPin.rotation.x = Math.PI * 0.5;
    topPin.position.set(hx, handleHighTop - 0.04, d * 0.5 + 0.004);
    group.add(topPin);
    upperParts.push(topPin);
  }

  // Subtle recessed water-dispenser inset on left door (safely below splitY)
  const dispY = Math.min(1.00, splitY - 0.11);
  const dispX = -doorW * 0.5 - doorGap * 0.5;
  const dispFrame = new THREE.Mesh(
    createRoundedBoxGeo(0.14, 0.17, 0.010, 0.006, 2),
    darkMat
  );
  dispFrame.position.set(dispX, dispY, d * 0.5 - 0.002);

  const dispRecess = new THREE.Mesh(
    createRoundedBoxGeo(0.115, 0.135, 0.008, 0.004, 2),
    glassMat
  );
  dispRecess.position.set(dispX, dispY - 0.005, d * 0.5);

  const dispSpout = new THREE.Mesh(
    createTaperedCylinderGeo(0.006, 0.005, 0.018, 10),
    handleMat
  );
  dispSpout.position.set(dispX, dispY + 0.036, d * 0.5 + 0.005);

  const dispTray = new THREE.Mesh(
    createRoundedBoxGeo(0.11, 0.008, 0.022, 0.003, 2),
    steelMat
  );
  dispTray.position.set(dispX, dispY - 0.068, d * 0.5 + 0.006);
  group.add(dispFrame, dispRecess, dispSpout, dispTray);

  // Top hinge covers (upperParts)
  const hingeGeo = createRoundedBoxGeo(0.048, 0.020, 0.065, 0.005, 2);
  for (const sx of [-1, 1]) {
    const hinge = new THREE.Mesh(hingeGeo, darkMat);
    hinge.position.set(sx * (w * 0.42), h + 0.006, d * 0.5 - 0.055);
    group.add(hinge);
    upperParts.push(hinge);
  }

  addContactShadow(group, w + 0.14, d + 0.14, materials, 0.004);

  tagSemantic(group, {
    name: 'Double-Door Refrigerator',
    category: 'Appliance',
    floor: floorLabel,
    room: roomName,
    description: 'Brushed stainless French-door refrigerator with champagne handles and water dispenser',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Chamfered ceramic-white front-load washing machine with dark-tinted glass porthole drum,
 * chrome bezel ring, detergent drawer groove, and metallic rotary program dial.
 */
export function createWashingMachineAssembly(materials, {
  w = 0.60,
  d = 0.56,
  h = 0.84,
  floorLabel = '',
  roomName = 'Utility'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const bodyMat = materials?.ceramicWhite || materials?.cabinetBeige;
  const chromeMat = materials?.metalChrome || materials?.stainlessSteel;
  const steelMat = materials?.stainlessSteel || chromeMat;
  const darkMat = materials?.matteBlackMetal || materials?.darkBronze;
  const glassMat = materials?.glassClear || materials?.tvScreen;
  const displayMat = materials?.tvScreen || darkMat;

  const footH = 0.016;
  const footGeo = createTaperedCylinderGeo(0.018, 0.016, footH, 12);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(footGeo, darkMat);
      foot.position.set(sx * (w * 0.41), footH * 0.5, sz * (d * 0.40));
      group.add(foot);
    }
  }

  // Chamfered ceramic-white cabinet body
  const cabH = h - footH - 0.022;
  const body = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w, cabH, d - 0.02, 0.016, 3),
    bodyMat
  ));
  body.position.set(0, footH + cabH * 0.5, -0.01);

  const topCap = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(w - 0.004, 0.024, d - 0.014, 0.009, 3),
    bodyMat
  ));
  topCap.position.set(0, h - 0.012, -0.007);

  // Subtle shadow groove below upper fascia
  const fasciaSeam = new THREE.Mesh(
    createRoundedBoxGeo(w - 0.006, 0.004, 0.008, 0.001, 1),
    darkMat
  );
  fasciaSeam.position.set(0, h - 0.132, d * 0.5 - 0.021);
  group.add(body, topCap, fasciaSeam);

  // Front-load porthole drum assembly
  const drumY = h * 0.455;
  const frontZ = d * 0.5 - 0.018;

  const cavityRing = new THREE.Mesh(
    createTaperedCylinderGeo(0.162, 0.145, 0.028, 28),
    darkMat
  );
  cavityRing.rotation.x = Math.PI * 0.5;
  cavityRing.position.set(0, drumY, frontZ - 0.004);

  const innerDrum = new THREE.Mesh(
    createTaperedCylinderGeo(0.118, 0.118, 0.010, 24),
    steelMat
  );
  innerDrum.rotation.x = Math.PI * 0.5;
  innerDrum.position.set(0, drumY, frontZ - 0.014);

  const chromeBezel = setShadow(new THREE.Mesh(
    createLatheProfileGeo('washer_porthole_bezel_v1', [
      [0.148, 0],
      [0.198, 0],
      [0.202, 0.012],
      [0.194, 0.026],
      [0.162, 0.030],
      [0.146, 0.022],
      [0.148, 0]
    ], 32),
    chromeMat
  ), true, false);
  chromeBezel.rotation.x = Math.PI * 0.5;
  chromeBezel.position.set(0, drumY, frontZ);

  const glassDome = new THREE.Mesh(
    createLatheProfileGeo('washer_porthole_dome_v1', [
      [0, 0.024],
      [0.085, 0.021],
      [0.135, 0.012],
      [0.152, 0.002],
      [0.150, 0],
      [0.085, 0.016],
      [0, 0.019]
    ], 28),
    glassMat
  );
  glassDome.rotation.x = Math.PI * 0.5;
  glassDome.position.set(0, drumY, frontZ + 0.005);

  const doorLatch = new THREE.Mesh(
    createRoundedBoxGeo(0.022, 0.072, 0.014, 0.005, 2),
    darkMat
  );
  doorLatch.position.set(0.180, drumY, frontZ + 0.018);

  group.add(cavityRing, innerDrum, chromeBezel, glassDome, doorLatch);

  // Detergent dispenser drawer + recessed pull groove (top-left)
  const fasciaY = h - 0.076;
  const drawerW = w * 0.30;
  const drawerX = -w * 0.28;
  const drawerFace = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(drawerW, 0.080, 0.014, 0.005, 2),
    bodyMat
  ), true, false);
  drawerFace.position.set(drawerX, fasciaY, frontZ + 0.004);

  const drawerGroove = new THREE.Mesh(
    createRoundedBoxGeo(drawerW * 0.82, 0.010, 0.008, 0.003, 2),
    darkMat
  );
  drawerGroove.position.set(drawerX, fasciaY - 0.032, frontZ + 0.008);

  // Center metallic rotary program dial
  const dialCollar = new THREE.Mesh(
    createTaperedCylinderGeo(0.027, 0.029, 0.006, 24),
    chromeMat
  );
  dialCollar.rotation.x = Math.PI * 0.5;
  dialCollar.position.set(0, fasciaY, frontZ + 0.004);

  const dialKnob = setShadow(new THREE.Mesh(
    createTaperedCylinderGeo(0.022, 0.024, 0.018, 24),
    steelMat
  ), true, false);
  dialKnob.rotation.x = Math.PI * 0.5;
  dialKnob.position.set(0, fasciaY, frontZ + 0.014);

  // Digital cycle display panel (top-right)
  const displayPanel = new THREE.Mesh(
    createRoundedBoxGeo(w * 0.24, 0.048, 0.010, 0.004, 2),
    displayMat
  );
  displayPanel.position.set(w * 0.26, fasciaY, frontZ + 0.004);

  group.add(drawerFace, drawerGroove, dialCollar, dialKnob, displayPanel);

  addContactShadow(group, w + 0.10, d + 0.10, materials, 0.004);

  tagSemantic(group, {
    name: 'Front-Load Washing Machine',
    category: 'Appliance',
    floor: floorLabel,
    room: roomName,
    description: 'Chamfered ceramic-white front-load washer with chrome glass porthole and metallic rotary dial',
    priority: 3
  });

  return { group, upperParts };
}

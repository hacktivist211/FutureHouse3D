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

/**
 * Wall-hung glazed ceramic WC with concealed-cistern chrome/brass flush bezel plate,
 * smooth anatomical oval bowl sculpted via LatheGeometry, and chamfered wrap-over lid.
 */
export function createWCAssembly(materials, {
  floorLabel = '',
  roomName = 'Bathroom'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const ceramicMat = materials?.ceramicWhite || materials?.cabinetBeige;
  const chromeMat = materials?.metalChrome || materials?.stainlessSteel;
  const brassMat = materials?.champagneMetal || chromeMat;

  // Concealed tank wall-carrier dual-flush bezel plate (mounted at wall plane z = -0.25)
  const bezelPlate = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(0.22, 0.14, 0.012, 0.005, 2),
    chromeMat
  ), false, true);
  bezelPlate.position.set(0, 0.94, -0.244);

  const flushBtnLg = new THREE.Mesh(
    createRoundedBoxGeo(0.068, 0.086, 0.008, 0.004, 2),
    brassMat
  );
  flushBtnLg.position.set(-0.036, 0.94, -0.237);

  const flushBtnSm = new THREE.Mesh(
    createRoundedBoxGeo(0.048, 0.086, 0.008, 0.004, 2),
    brassMat
  );
  flushBtnSm.position.set(0.040, 0.94, -0.237);
  group.add(bezelPlate, flushBtnLg, flushBtnSm);

  // Rear sculpted ceramic wall-mounting shroud (connects bowl seamlessly to wall)
  const shroud = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(0.31, 0.23, 0.18, 0.042, 3),
    ceramicMat
  ));
  shroud.position.set(0, 0.285, -0.155);
  group.add(shroud);

  // Smooth sculpted oval ceramic bowl (Lathe profile scaled into anatomical oval)
  const bowlGeo = createLatheProfileGeo('wc_oval_bowl_v1', [
    [0.055, 0.155],
    [0.105, 0.175],
    [0.148, 0.230],
    [0.172, 0.305],
    [0.178, 0.365],
    [0.185, 0.392],
    [0.172, 0.402],
    [0.154, 0.398],
    [0.140, 0.360],
    [0.106, 0.280],
    [0.052, 0.228],
    [0, 0.224]
  ], 32);
  const bowl = setShadow(new THREE.Mesh(bowlGeo, ceramicMat));
  bowl.scale.set(0.95, 1.0, 1.24);
  bowl.position.set(0, 0, 0.04);
  group.add(bowl);

  // Inner soft-close seat ring + chamfered wrap-over toilet lid
  const seatRing = setShadow(new THREE.Mesh(
    createLatheProfileGeo('wc_seat_ring_v1', [
      [0.132, 0.401],
      [0.176, 0.401],
      [0.178, 0.412],
      [0.132, 0.412],
      [0.132, 0.401]
    ], 30),
    ceramicMat
  ), true, true);
  seatRing.scale.set(0.95, 1.0, 1.23);
  seatRing.position.set(0, 0, 0.04);

  const lid = setShadow(new THREE.Mesh(
    createLatheProfileGeo('wc_wrap_lid_v1', [
      [0, 0.432],
      [0.110, 0.430],
      [0.165, 0.424],
      [0.184, 0.414],
      [0.185, 0.402],
      [0.175, 0.402],
      [0.168, 0.415],
      [0, 0.419]
    ], 32),
    ceramicMat
  ), true, true);
  lid.scale.set(0.95, 1.0, 1.23);
  lid.position.set(0, 0, 0.04);

  // Subtle chrome hinge pins at rear deck
  const hingeGeo = createTaperedCylinderGeo(0.011, 0.011, 0.022, 14);
  for (const sx of [-1, 1]) {
    const hinge = new THREE.Mesh(hingeGeo, chromeMat);
    hinge.rotation.z = Math.PI * 0.5;
    hinge.position.set(sx * 0.078, 0.418, -0.145);
    group.add(hinge);
  }

  group.add(seatRing, lid);

  addContactShadow(group, 0.42, 0.50, materials, 0.004);

  tagSemantic(group, {
    name: 'Wall-Hung Ceramic WC',
    category: 'Sanitaryware',
    floor: floorLabel,
    room: roomName,
    description: 'Wall-hung glazed ceramic WC with soft-close wrap-over lid and chrome flush bezel',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Floating oak vanity cabinet with fluted brushed-brass drawer pulls, bullnose marble top,
 * flared ceramic vessel basin, arched tubular brass faucet, folded hand-towel,
 * and rounded-corner backlit mirror (pushed to upperParts).
 */
export function createVanityAssembly(materials, {
  w = 0.70,
  d = 0.42,
  rotated = false,
  cutH = 1.14,
  floorLabel = '',
  roomName = 'Bathroom'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const woodMat = materials?.woodOak || materials?.woodTeak || materials?.cabinetTaupe;
  const marbleMat = materials?.counterMarble || materials?.marbleCrema;
  const ceramicMat = materials?.ceramicWhite;
  const brassMat = materials?.champagneMetal || materials?.metalChrome;
  const chromeMat = materials?.metalChrome || brassMat;
  const towelMat = materials?.bedSheet || materials?.fabricCream;
  const mirrorMat = materials?.mirror || chromeMat;
  const glowMat = materials?.warmEmissive || towelMat;
  const trimMat = materials?.darkBronze || materials?.matteBlackMetal;

  // Support both explicit rotated bounds (e.g. w=0.40, d=0.66) and unswapped dimensions
  const vw = rotated ? Math.max(w, d) : w;
  const vd = rotated ? Math.min(w, d) : d;

  const inner = new THREE.Group();
  if (rotated) inner.rotation.y = Math.PI * 0.5;
  group.add(inner);

  // Floating chamfered woodOak cabinet body (y = 0.28..0.80)
  const cabBot = 0.28;
  const cabTop = 0.80;
  const cabH = cabTop - cabBot;
  const cabBody = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(vw, cabH, Math.max(0.16, vd - 0.022), 0.012, 3),
    woodMat
  ));
  cabBody.position.set(0, cabBot + cabH * 0.5, -0.011);
  inner.add(cabBody);

  // Two stacked drawer fronts with horizontal fluted champagne brass drawer pulls
  const drawerH = (cabH - 0.016) * 0.5;
  const drawerW = vw - 0.016;
  const drawerGeo = createRoundedBoxGeo(drawerW, drawerH, 0.020, 0.007, 2);
  const pullW = Math.max(0.14, vw * 0.78);
  const pullBaseGeo = createRoundedBoxGeo(pullW, 0.018, 0.016, 0.004, 2);
  const fluteRibGeo = createRoundedBoxGeo(pullW - 0.006, 0.0032, 0.005, 0.001, 1);

  for (let i = 0; i < 2; i++) {
    const dy = cabBot + 0.005 + drawerH * 0.5 + i * (drawerH + 0.006);
    const front = setShadow(new THREE.Mesh(drawerGeo, woodMat));
    front.position.set(0, dy, vd * 0.5 - 0.010);

    const pullY = dy + drawerH * 0.5 - 0.012;
    const pullZ = vd * 0.5 + 0.004;
    const pull = setShadow(new THREE.Mesh(pullBaseGeo, brassMat), true, false);
    pull.position.set(0, pullY, pullZ);
    inner.add(front, pull);

    // Three delicate horizontal fluted ribs on each brass pull
    for (let r = -1; r <= 1; r++) {
      const rib = new THREE.Mesh(fluteRibGeo, brassMat);
      rib.position.set(0, pullY + r * 0.005, pullZ + 0.008);
      inner.add(rib);
    }
  }

  // Bullnose counterMarble top (centered at y = 0.816, top surface at 0.832)
  const topThick = 0.032;
  const counterTop = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(vw + 0.02, topThick, vd + 0.02, 0.013, 4),
    marbleMat
  ));
  counterTop.position.set(0, 0.816, 0);
  inner.add(counterTop);

  const counterSurfY = 0.832;

  // Sculpted flared ceramic vessel basin (tapered chalice lathe profile)
  const basinZ = 0.024;
  const basinGeo = createLatheProfileGeo('vanity_vessel_chalice_v1', [
    [0, 0],
    [0.074, 0],
    [0.106, 0.018],
    [0.142, 0.052],
    [0.168, 0.095],
    [0.176, 0.122],
    [0.170, 0.128],
    [0.158, 0.124],
    [0.146, 0.092],
    [0.114, 0.048],
    [0.058, 0.018],
    [0, 0.015]
  ], 32);
  const basin = setShadow(new THREE.Mesh(basinGeo, ceramicMat));
  basin.position.set(0, counterSurfY, basinZ);

  const drainCap = new THREE.Mesh(
    createTaperedCylinderGeo(0.021, 0.021, 0.005, 18),
    chromeMat
  );
  drainCap.position.set(0, counterSurfY + 0.018, basinZ);
  inner.add(basin, drainCap);

  // Arched tubular brushed-brass mixer tap behind vessel basin
  const tapZ = -vd * 0.5 + 0.056;
  const tapBase = setShadow(new THREE.Mesh(
    createTaperedCylinderGeo(0.019, 0.023, 0.012, 18),
    brassMat
  ), true, false);
  tapBase.position.set(0, counterSurfY + 0.006, tapZ);

  const tapRiser = setShadow(new THREE.Mesh(
    createTaperedCylinderGeo(0.013, 0.014, 0.052, 18),
    brassMat
  ), true, false);
  tapRiser.position.set(0, counterSurfY + 0.038, tapZ);

  const tapArch = setShadow(new THREE.Mesh(
    createCurvedTubeGeo(`vanity_faucet_${mm(vd)}`, [
      [0, counterSurfY + 0.060, tapZ],
      [0, counterSurfY + 0.170, tapZ - 0.005],
      [0, counterSurfY + 0.242, tapZ + 0.032],
      [0, counterSurfY + 0.228, -0.025],
      [0, counterSurfY + 0.165, -0.010]
    ], 0.0085, 22, 10),
    brassMat
  ), true, false);

  const tapAerator = new THREE.Mesh(
    createTaperedCylinderGeo(0.011, 0.010, 0.014, 16),
    brassMat
  );
  tapAerator.position.set(0, counterSurfY + 0.161, -0.010);

  const leverArm = new THREE.Mesh(
    createTaperedCylinderGeo(0.0045, 0.0035, 0.044, 10),
    brassMat
  );
  leverArm.rotation.z = -Math.PI * 0.36;
  leverArm.position.set(0.024, counterSurfY + 0.052, tapZ);
  inner.add(tapBase, tapRiser, tapArch, tapAerator, leverArm);

  // Folded cotton hand-towel resting beside vessel basin
  const towelX = -vw * 0.34;
  if (Math.abs(towelX) > 0.20) {
    const towelBot = setShadow(new THREE.Mesh(
      createRoundedBoxGeo(0.135, 0.018, 0.21, 0.008, 3),
      towelMat
    ));
    towelBot.position.set(towelX, counterSurfY + 0.009, 0.03);
    towelBot.rotation.y = 0.06;

    const towelTop = setShadow(new THREE.Mesh(
      createRoundedBoxGeo(0.130, 0.016, 0.19, 0.007, 3),
      towelMat
    ));
    towelTop.position.set(towelX + 0.002, counterSurfY + 0.025, 0.025);
    towelTop.rotation.y = 0.02;
    inner.add(towelBot, towelTop);
  }

  // Rounded-corner backlit mirror (pushed to upperParts)
  const mirrorW = Math.max(0.36, vw * 0.82);
  const mirrorH = 0.68;
  const mirrorBotY = Math.max(1.15, cutH + 0.01);
  const mirrorCY = mirrorBotY + mirrorH * 0.5;
  const wallZ = -vd * 0.5;

  const mirrorGlow = new THREE.Mesh(
    createRoundedBoxGeo(mirrorW + 0.034, mirrorH + 0.034, 0.012, 0.055, 4),
    glowMat
  );
  mirrorGlow.position.set(0, mirrorCY, wallZ + 0.008);

  const mirrorFrame = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(mirrorW + 0.008, mirrorH + 0.008, 0.010, 0.048, 4),
    trimMat
  ), true, false);
  mirrorFrame.position.set(0, mirrorCY, wallZ + 0.016);

  const mirrorGlass = new THREE.Mesh(
    createRoundedBoxGeo(mirrorW, mirrorH, 0.016, 0.045, 4),
    mirrorMat
  );
  mirrorGlass.position.set(0, mirrorCY, wallZ + 0.025);

  inner.add(mirrorGlow, mirrorFrame, mirrorGlass);
  upperParts.push(mirrorGlow, mirrorFrame, mirrorGlass);

  tagSemantic(group, {
    name: 'Floating Vanity & Vessel Basin',
    category: 'Fixture',
    floor: floorLabel,
    room: roomName,
    description: 'Floating oak vanity with marble counter, fluted brass pulls, vessel basin and backlit mirror',
    priority: 3
  });

  return { group, upperParts };
}

/**
 * Walk-in frameless tempered glass shower enclosure cleanly split around cutH,
 * with brushed-brass clamp hardware, thin disc rain showerhead, curved wall shower arm,
 * thermostatic mixer plate with dual knobs, and flush linear floor drain.
 */
export function createShowerZoneAssembly(materials, {
  w = 0.90,
  d = 0.90,
  glassAlongX = true,
  cutH = 1.14,
  floorLabel = '',
  roomName = 'Bathroom'
} = {}) {
  const group = new THREE.Group();
  const upperParts = [];

  const glassMat = materials?.glassClear || materials?.glassWindow;
  const brassMat = materials?.champagneMetal || materials?.metalChrome;
  const chromeMat = materials?.metalChrome || brassMat;
  const steelMat = materials?.stainlessSteel || chromeMat;

  // Canonical layout: glass screen along -X, plumbing wall at +X
  const sw = glassAlongX ? w : d;
  const sd = glassAlongX ? d : w;

  const inner = new THREE.Group();
  if (!glassAlongX) inner.rotation.y = -Math.PI * 0.5;
  group.add(inner);

  const screenH = 2.08;
  const lowH = Math.max(0.25, Math.min(cutH - 0.02, screenH - 0.25));
  const highH = screenH - lowH;
  const glassX = -sw * 0.5;

  // Frameless tempered glass screen split cleanly below & above cutH
  const panelLow = new THREE.Mesh(
    createRoundedBoxGeo(0.014, lowH, sd, 0.004, 2),
    glassMat
  );
  panelLow.position.set(glassX, lowH * 0.5, 0);

  const panelHigh = new THREE.Mesh(
    createRoundedBoxGeo(0.014, highH, sd, 0.004, 2),
    glassMat
  );
  panelHigh.position.set(glassX, lowH + highH * 0.5, 0);
  inner.add(panelLow, panelHigh);
  upperParts.push(panelHigh);

  // Tiny brushed-brass floor & wall clamp hardware blocks
  const clampGeo = createRoundedBoxGeo(0.028, 0.036, 0.048, 0.004, 2);
  for (const sz of [-1, 1]) {
    const floorClamp = setShadow(new THREE.Mesh(clampGeo, brassMat), true, false);
    floorClamp.position.set(glassX, 0.018, sz * sd * 0.30);
    inner.add(floorClamp);
  }

  const wallClampLow = setShadow(new THREE.Mesh(clampGeo, brassMat), true, false);
  wallClampLow.position.set(glassX, 0.42, -sd * 0.5 + 0.024);
  inner.add(wallClampLow);

  const wallClampHigh = setShadow(new THREE.Mesh(clampGeo, brassMat), true, false);
  wallClampHigh.position.set(glassX, 1.72, -sd * 0.5 + 0.024);
  inner.add(wallClampHigh);
  upperParts.push(wallClampHigh);

  // Overhead horizontal brass stabilizer tie bar (upperParts)
  const tieBar = setShadow(new THREE.Mesh(
    createTaperedCylinderGeo(0.008, 0.008, sw, 12),
    brassMat
  ), true, false);
  tieBar.rotation.z = Math.PI * 0.5;
  tieBar.position.set(0, 2.04, -sd * 0.38);
  inner.add(tieBar);
  upperParts.push(tieBar);

  // Overhead thin disc rain showerhead + curved wall/ceiling brass shower arm (upperParts)
  const showerHead = setShadow(new THREE.Mesh(
    createLatheProfileGeo('shower_rain_disc_v1', [
      [0, 0],
      [0.132, 0],
      [0.136, 0.006],
      [0.128, 0.012],
      [0.030, 0.018],
      [0.016, 0.034],
      [0, 0.034]
    ], 30),
    brassMat
  ), true, false);
  showerHead.position.set(0, 2.10, 0);

  const wallX = sw * 0.5;
  const armRosette = setShadow(new THREE.Mesh(
    createTaperedCylinderGeo(0.032, 0.032, 0.012, 20),
    brassMat
  ), true, false);
  armRosette.rotation.z = Math.PI * 0.5;
  armRosette.position.set(wallX - 0.006, 2.22, 0);

  const showerArm = setShadow(new THREE.Mesh(
    createCurvedTubeGeo(`shower_arm_${mm(sw)}`, [
      [wallX, 2.22, 0],
      [wallX * 0.55, 2.24, 0],
      [wallX * 0.14, 2.22, 0],
      [0, 2.13, 0]
    ], 0.0105, 20, 10),
    brassMat
  ), true, false);

  inner.add(showerHead, armRosette, showerArm);
  upperParts.push(showerHead, armRosette, showerArm);

  // Thermostatic mixer plate with dual knobs (safely below cutH = 1.14)
  const mixerY = Math.min(1.02, cutH - 0.12);
  const mixerPlate = setShadow(new THREE.Mesh(
    createRoundedBoxGeo(0.012, 0.18, 0.088, 0.008, 2),
    brassMat
  ), false, true);
  mixerPlate.position.set(wallX - 0.006, mixerY, 0);
  inner.add(mixerPlate);

  const knobGeo = createTaperedCylinderGeo(0.019, 0.021, 0.028, 20);
  const collarGeo = createTaperedCylinderGeo(0.024, 0.024, 0.005, 20);
  for (const dy of [-0.042, 0.042]) {
    const collar = new THREE.Mesh(collarGeo, chromeMat);
    collar.rotation.z = Math.PI * 0.5;
    collar.position.set(wallX - 0.014, mixerY + dy, 0);

    const knob = setShadow(new THREE.Mesh(knobGeo, brassMat), true, false);
    knob.rotation.z = Math.PI * 0.5;
    knob.position.set(wallX - 0.028, mixerY + dy, 0);
    inner.add(collar, knob);
  }

  // Subtle linear stainless floor drain strip
  const drainStrip = new THREE.Mesh(
    createRoundedBoxGeo(0.052, 0.006, Math.max(0.32, sd * 0.64), 0.002, 1),
    steelMat
  );
  drainStrip.position.set(wallX - 0.10, 0.003, 0);
  drainStrip.receiveShadow = true;
  inner.add(drainStrip);

  tagSemantic(group, {
    name: 'Glass Walk-In Rain Shower',
    category: 'Fixture',
    floor: floorLabel,
    room: roomName,
    description: 'Frameless tempered glass screen with brushed brass clamps, thermostatic mixer and rain shower',
    priority: 3
  });

  return { group, upperParts };
}

import * as THREE from 'three';
import { tagSemantic, createBoxGeo, createCylinderGeo, createPlaneGeo, getCachedGeo } from '../assets/AssetUtils.js';

/**
 * Builds the Hero Property envelope strictly honoring `plot.json` boundaries and plinth elevation:
 * - Raised stone plinth matching the ground building footprint (0 to 1'-6" = 0.457 m)
 * - Flamed granite entrance stairs with warm LED tread strips and handrail
 * - Compound boundary walls with granite coping caps
 * - Main vehicular sliding gate, pedestrian gate, travertine feature pier with "Mr Seshaiah Residence" plaque
 * - Setback planter trough & granite driveway paving
 */
export class PlotBuilder {
  constructor(coords, materials, lighting) {
    this.coords = coords;
    this.materials = materials;
    this.lighting = lighting;
  }

  build(plotData, defaults) {
    const group = new THREE.Group();
    group.name = 'PlotAndSite';

    const eastEdgeZ = this.coords.toWorldZ(0);

    // 1. Crisp Survey Boundary Hairline
    const edgePts = [...plotData.verticesFt, plotData.verticesFt[0]].map(
      ([fx, fy]) => new THREE.Vector3(this.coords.toWorldX(fx), 0.018, this.coords.toWorldZ(fy))
    );
    const lineGeo = new THREE.BufferGeometry().setFromPoints(edgePts);
    const lineMat = new THREE.LineBasicMaterial({ color: 0xc8aa7e, transparent: true, opacity: 0.45 });
    const plotOutline = new THREE.Line(lineGeo, lineMat);
    plotOutline.name = 'PlotBoundaryOutline';
    group.add(plotOutline);

    // 2. Front Gate Setback Paving & Flamed Granite Driveway Apron
    const apronBox = this.coords.boxToWorld(0.0, 0.0, 32.9, 6.2);
    const apron = new THREE.Mesh(
      createBoxGeo(apronBox.widthM, 0.05, apronBox.depthM),
      this.materials.drivewayPaver
    );
    apron.position.set(apronBox.cx, -0.015, apronBox.cz);
    apron.receiveShadow = true;
    group.add(apron);

    // 3. Raised Building Plinth (0 to 1'-6" = 0.457 m) + Dark Granite Skirting Base
    const plinthFt = defaults.plinthHeightFt;
    const plinthH = this.coords.lenM(plinthFt);
    const plinthPts = [
      [0.0, 0.0],
      [32.865, 0.0],
      [32.865, 38.368],
      [-2.173, 38.368],
      [-2.173, 28.027],
      [0.993, 28.027],
      [0.993, 6.040],
      [0.0, 6.040]
    ].map(([fx, fy]) => new THREE.Vector2(this.coords.toWorldX(fx), -this.coords.toWorldZ(fy)));

    const plinthGeo = new THREE.ExtrudeGeometry(new THREE.Shape(plinthPts), { depth: plinthH, bevelEnabled: false });
    plinthGeo.rotateX(-Math.PI / 2);
    const plinthMesh = new THREE.Mesh(plinthGeo, this.materials.exteriorStone);
    plinthMesh.position.y = 0;
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    group.add(plinthMesh);

    // Dark granite chamfer/skirting strip along the East-front visible plinth base
    const skirtGeo = new THREE.ExtrudeGeometry(new THREE.Shape(plinthPts), { depth: 0.11, bevelEnabled: false });
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMesh = new THREE.Mesh(skirtGeo, this.materials.darkGranite);
    skirtMesh.scale.set(1.003, 1.0, 1.003);
    skirtMesh.position.y = -0.005;
    skirtMesh.receiveShadow = true;
    group.add(skirtMesh);

    // 4. Flamed-Granite Entry Steps onto Floor 1 Common Corridor (X=29.0..32.2) + LED step strips
    const entryStepsGroup = new THREE.Group();
    const entryX = this.coords.toWorldX(30.6);
    const stepW = 1.24;
    const stepH = plinthH / 3;
    const stepGeo = createBoxGeo(stepW, stepH, 0.34);
    const treadGeo = createBoxGeo(stepW + 0.04, 0.028, 0.37);
    const ledGeo = createBoxGeo(stepW * 0.86, 0.014, 0.02);
    for (let s = 0; s < 3; s++) {
      const stepY = (s + 0.5) * stepH;
      const stepZ = eastEdgeZ + (2 - s) * 0.34 + 0.17;

      const step = new THREE.Mesh(stepGeo, this.materials.darkGranite);
      step.position.set(entryX, stepY, stepZ);
      step.castShadow = true;
      step.receiveShadow = true;
      entryStepsGroup.add(step);

      // Granite top tread lip slightly overhanging riser
      const tread = new THREE.Mesh(treadGeo, this.materials.marbleCrema);
      tread.position.set(entryX, (s + 1) * stepH - 0.01, stepZ + 0.01);
      tread.castShadow = true;
      tread.receiveShadow = true;
      entryStepsGroup.add(tread);

      // Subtle warm LED cove beneath tread
      const led = new THREE.Mesh(ledGeo, this.materials.warmEmissive);
      led.position.set(entryX, (s + 1) * stepH - 0.03, stepZ + 0.175);
      entryStepsGroup.add(led);
    }

    // Sleek brushed handrail beside entry steps (sloped cleanly along Z-rise toward plinth)
    const postGeo = createCylinderGeo(0.020, 0.020, 0.78, 8);
    const railPostTop = new THREE.Mesh(postGeo, this.materials.champagneMetal);
    railPostTop.position.set(entryX - stepW * 0.52, plinthH + 0.39, eastEdgeZ + 0.17);
    const railPostBot = new THREE.Mesh(postGeo, this.materials.champagneMetal);
    railPostBot.position.set(entryX - stepW * 0.52, 0.16 + 0.39, eastEdgeZ + 0.85);
    const railDz = 0.68;
    const railDy = (plinthH + 0.78) - (0.16 + 0.78);
    const railLen = Math.hypot(railDz, railDy) + 0.06;
    const railBar = new THREE.Mesh(createCylinderGeo(0.022, 0.022, railLen, 8), this.materials.champagneMetal);
    railBar.position.set(entryX - stepW * 0.52, (plinthH + 0.16) * 0.5 + 0.78, eastEdgeZ + 0.51);
    railBar.rotation.x = Math.PI * 0.5 + Math.atan2(railDy, railDz);
    entryStepsGroup.add(railPostTop, railPostBot, railBar);
    tagSemantic(entryStepsGroup, {
      name: 'Granite Entrance Steps & Handrail',
      category: 'Architectural Feature',
      floor: 'Ground Approach',
      room: 'Pedestrian Entry',
      description: 'Flamed granite treads with warm LED strip lighting and brass rail',
      priority: 2.4
    });
    group.add(entryStepsGroup);

    // 5. Perimeter Compound Walls, Coping Stones, Planter, Gates & "Mr Seshaiah Residence" Plaque
    this._buildCompoundAndGates(group, plotData.verticesFt, eastEdgeZ, plinthH);

    return group;
  }

  _buildCompoundAndGates(group, vertsFt, eastEdgeZ, plinthH = 0.4572) {
    const wallH = 1.48;
    // South boundary wall: verts[3] -> verts[0]
    this._addCappedWall(group, vertsFt[3], vertsFt[0], wallH, 0.18, this.materials.exteriorPlaster);
    // West rear boundary wall: verts[2] -> verts[3]
    this._addCappedWall(group, vertsFt[2], vertsFt[3], wallH, 0.18, this.materials.exteriorPlaster);
    // North boundary wall: verts[1] -> verts[2]
    this._addCappedWall(group, vertsFt[1], vertsFt[2], wallH, 0.18, this.materials.exteriorPlaster);

    const xSouth = this.coords.toWorldX(0.0);
    const xPlanterEnd = this.coords.toWorldX(5.2);
    const xPedGateStart = this.coords.toWorldX(25.2);
    const xPedEntryMid = this.coords.toWorldX(28.5);
    const xNorth = this.coords.toWorldX(33.0);

    // South-East Raised Architectural Planter Trough + Coping + Foliage
    const planterW = xPlanterEnd - xSouth;
    const planterCx = (xSouth + xPlanterEnd) * 0.5;
    const planter = new THREE.Mesh(
      createBoxGeo(planterW, 0.72, 0.46),
      this.materials.exteriorStone
    );
    planter.position.set(planterCx, 0.36, eastEdgeZ + 0.24);
    planter.castShadow = true;
    planter.receiveShadow = true;
    tagSemantic(planter, {
      name: 'Entrance Stone Planter Bed',
      category: 'Planter',
      floor: 'Site',
      room: 'Front Compound',
      description: 'Travertine-clad raised planter trough with granite coping & Areca palms',
      priority: 2.3
    });
    group.add(planter);

    const planterCap = new THREE.Mesh(
      createBoxGeo(planterW + 0.06, 0.06, 0.52),
      this.materials.darkGranite
    );
    planterCap.position.set(planterCx, 0.72, eastEdgeZ + 0.24);
    planterCap.castShadow = true;
    group.add(planterCap);

    const soil = new THREE.Mesh(
      createBoxGeo(planterW - 0.18, 0.08, 0.32),
      this.materials.soilBed
    );
    soil.position.set(planterCx, 0.69, eastEdgeZ + 0.24);
    group.add(soil);

    // Subtle landscape uplight bar + warm garden accent under the planter coping shadow reveal
    const planterStrip = new THREE.Mesh(
      createBoxGeo(planterW - 0.35, 0.018, 0.025),
      this.materials.warmEmissive
    );
    planterStrip.position.set(planterCx, 0.68, eastEdgeZ + 0.49);
    group.add(planterStrip);
    if (this.lighting) {
      const palmUp = new THREE.PointLight(0xffcf88, 0, 5.2, 1.8);
      palmUp.position.set(planterCx, 0.92, eastEdgeZ + 0.38);
      palmUp.userData = { nightIntensity: 1.15, zone: 'landscape', floorNumber: 0, priority: 1.15 };
      group.add(palmUp);
      this.lighting.registerExteriorAccent(palmUp);
    }

    // Lush planter shrubs in front trough
    const shrubCount = 5;
    for (let i = 0; i < shrubCount; i++) {
      const sx = xSouth + 0.25 + (i / (shrubCount - 1)) * (planterW - 0.50);
      const rad = 0.22 + (i % 2) * 0.05;
      const bush = new THREE.Mesh(
        getCachedGeo(`dodec_${Math.round(rad * 100)}`, () => new THREE.DodecahedronGeometry(rad, 1)),
        this.materials.shrubLeaf
      );
      bush.scale.set(1.15, 0.85, 0.9);
      bush.position.set(sx, 0.86, eastEdgeZ + 0.24);
      bush.castShadow = true;
      group.add(bush);
    }

    // Main Feature Gate Piers (South Gate Pier, Signage Feature Pier, North Corner Pier)
    const pillars = [
      { x: xPlanterEnd, w: 0.42, h: 1.95, d: 0.38 },
      { x: xPedGateStart, w: 1.15, h: 2.08, d: 0.40, isSignPier: true }, // Wide Architectural Sign Pier!
      { x: xPedEntryMid, w: 0.38, h: 1.95, d: 0.38 },
      { x: xNorth - 0.16, w: 0.36, h: 1.95, d: 0.36 }
    ];
    const lanternGeo = createBoxGeo(0.11, 0.28, 0.09);
    const lensGeo = createBoxGeo(0.08, 0.22, 0.03);

    for (const p of pillars) {
      const body = new THREE.Mesh(
        createBoxGeo(p.w, p.h, p.d),
        this.materials.exteriorStone
      );
      body.position.set(p.x, p.h * 0.5, eastEdgeZ + 0.24);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const cap = new THREE.Mesh(
        createBoxGeo(p.w + 0.07, 0.07, p.d + 0.07),
        this.materials.darkGranite
      );
      cap.position.set(p.x, p.h + 0.035, eastEdgeZ + 0.24);
      cap.castShadow = true;
      group.add(cap);

      // Architectural sconce lantern on pier front
      const lanternBody = new THREE.Mesh(lanternGeo, this.materials.darkBronze);
      lanternBody.position.set(p.x + (p.isSignPier ? -p.w * 0.36 : 0), 1.48, eastEdgeZ + p.d * 0.5 + 0.27);
      group.add(lanternBody);

      const lens = new THREE.Mesh(lensGeo, this.materials.warmEmissive);
      lens.position.set(p.x + (p.isSignPier ? -p.w * 0.36 : 0), 1.48, eastEdgeZ + p.d * 0.5 + 0.31);
      group.add(lens);

      const ptLight = new THREE.PointLight(0xffcb82, 0, 5.8, 1.7);
      ptLight.position.set(p.x, 1.52, eastEdgeZ + 0.56);
      ptLight.userData = { nightIntensity: 1.75, zone: 'gate', floorNumber: 0, priority: 1.8 };
      group.add(ptLight);
      this.lighting?.registerExteriorAccent(ptLight);

      if (p.isSignPier) {
        // Carved "Mr Seshaiah Residence" Brass-on-Granite Architectural Plaque
        const plaqueFrame = new THREE.Mesh(
          createBoxGeo(0.92, 0.30, 0.035),
          this.materials.darkGranite
        );
        plaqueFrame.position.set(p.x + 0.08, 1.42, eastEdgeZ + p.d * 0.5 + 0.255);
        group.add(plaqueFrame);

        const plaqueFace = new THREE.Mesh(
          createPlaneGeo(0.86, 0.26),
          this.materials.entrancePlaque
        );
        plaqueFace.position.set(p.x + 0.08, 1.42, eastEdgeZ + p.d * 0.5 + 0.275);
        tagSemantic(plaqueFace, {
          name: 'Mr. Seshaiah Residence Plaque',
          category: 'Signage',
          floor: 'Site',
          room: 'Gate Pillar',
          description: 'Illuminated brass-on-granite residence nameplate',
          priority: 2.7
        });
        tagSemantic(plaqueFrame, {
          name: 'Mr. Seshaiah Residence Plaque',
          category: 'Signage',
          floor: 'Site',
          room: 'Gate Pillar',
          description: 'Illuminated brass-on-granite residence nameplate',
          priority: 2.7
        });
        group.add(plaqueFace);

        // Linear uplight bar illuminating the nameplate cleanly at dusk/night
        const washBar = new THREE.Mesh(
          createBoxGeo(0.82, 0.025, 0.04),
          this.materials.warmEmissive
        );
        washBar.position.set(p.x + 0.08, 1.24, eastEdgeZ + p.d * 0.5 + 0.27);
        group.add(washBar);

        // Pedestrian smart lock / video doorbell glow beside entry
        const intercom = new THREE.Mesh(
          createBoxGeo(0.06, 0.12, 0.025),
          this.materials.cardAccessGlow
        );
        intercom.position.set(p.x + p.w * 0.42, 1.28, eastEdgeZ + p.d * 0.5 + 0.25);
        group.add(intercom);
      }
    }

    // Sloped Flamed-Granite Driveway Ramp rising gently from East Street Footpath (0.0m) onto Stilt Garage Floor (plinthH)
    const rampW = xPedGateStart - xPlanterEnd - 0.8;
    const rampCx = (xPlanterEnd + xPedGateStart - 0.5) * 0.5;
    const rampDepth = 1.65;
    const rampLen = Math.hypot(rampDepth, plinthH);
    const rampGeo = createBoxGeo(rampW, 0.09, rampLen);
    const rampMesh = new THREE.Mesh(rampGeo, this.materials.darkGranite);
    rampMesh.position.set(rampCx, plinthH * 0.5 - 0.03, eastEdgeZ + 0.35);
    rampMesh.rotation.x = Math.atan2(plinthH, rampDepth);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    tagSemantic(rampMesh, {
      name: 'Stilt Garage Driveway Ramp',
      category: 'Circulation',
      floor: 'Ground Approach',
      room: 'Vehicular Entry',
      description: 'Flamed granite driveway apron rising from East street kerb into covered stilt garage',
      priority: 2.3
    });
    group.add(rampMesh);

    // Main Sliding Vehicular Gate (slid partially open ~52% so covered stilt garage is clearly inviting)
    const gateLeft = xPlanterEnd + 0.22;
    const gateRight = xPedGateStart - 0.58;
    const partialOpenRight = gateLeft + (gateRight - gateLeft) * 0.46;
    this._buildSlattedGate(group, gateLeft, partialOpenRight, eastEdgeZ + 0.24, 1.66, true);

    // Pedestrian Swing Gate (aligned neatly in front of entry steps bay)
    this._buildSlattedGate(group, xPedEntryMid + 0.20, xNorth - 0.36, eastEdgeZ + 0.24, 1.66, false);
  }

  _buildSlattedGate(group, xStart, xEnd, zPos, heightM, isWide) {
    const span = xEnd - xStart;
    const cx = (xStart + xEnd) * 0.5;
    if (span <= 0.3) return;

    const gateGroup = new THREE.Group();
    const topRail = new THREE.Mesh(
      createBoxGeo(span, 0.065, 0.065),
      this.materials.darkBronze
    );
    topRail.position.set(cx, heightM, zPos);
    const botRail = topRail.clone();
    botRail.position.y = 0.14;
    const midRail = new THREE.Mesh(
      createBoxGeo(span, 0.045, 0.05),
      this.materials.champagneMetal
    );
    midRail.position.set(cx, 0.72, zPos);
    gateGroup.add(topRail, botRail, midRail);

    // Vertical slats instanced into just 2 batched draw calls (teak + champagne)
    const pitch = isWide ? 0.12 : 0.11;
    const count = Math.max(6, Math.floor(span / pitch));
    const woodMats = [];
    const metalMats = [];
    const dummy = new THREE.Object3D();
    const slatH = heightM - 0.14;
    const slatY = (heightM + 0.14) * 0.5;
    for (let i = 0; i <= count; i++) {
      const sx = xStart + 0.04 + (i / count) * (span - 0.08);
      const isWood = i % 3 === 1;
      dummy.position.set(isWide ? sx : sx - xStart, slatY, isWide ? zPos : 0);
      dummy.updateMatrix();
      if (isWood) woodMats.push(dummy.matrix.clone());
      else metalMats.push(dummy.matrix.clone());
    }
    if (!isWide) {
      topRail.position.x -= xStart; topRail.position.z = 0;
      botRail.position.x -= xStart; botRail.position.z = 0;
      midRail.position.x -= xStart; midRail.position.z = 0;
      gateGroup.position.set(xStart, 0, zPos);
      gateGroup.rotation.y = 0.32;
      for (const part of [topRail, botRail, midRail]) {
        part.userData.noMerge = true;
        part.userData.animated = true;
      }
    }
    if (woodMats.length > 0) {
      const woodInst = new THREE.InstancedMesh(createBoxGeo(0.048, slatH, 0.042), this.materials.woodTeak, woodMats.length);
      woodInst.castShadow = true;
      woodMats.forEach((m, k) => woodInst.setMatrixAt(k, m));
      woodInst.instanceMatrix.needsUpdate = true;
      if (!isWide) woodInst.userData.animated = true;
      gateGroup.add(woodInst);
    }
    if (metalMats.length > 0) {
      const metalInst = new THREE.InstancedMesh(createBoxGeo(0.032, slatH, 0.036), this.materials.champagneMetal, metalMats.length);
      metalInst.castShadow = true;
      metalMats.forEach((m, k) => metalInst.setMatrixAt(k, m));
      metalInst.instanceMatrix.needsUpdate = true;
      if (!isWide) metalInst.userData.animated = true;
      gateGroup.add(metalInst);
    }

    if (!isWide) {
      this.pedestrianGateRecord = {
        id: 'ext_gate',
        floorNumber: 0,
        wallId: 'ped_gate',
        type: 'GATE',
        isHoriz: true,
        cx,
        cz: zPos,
        elevM: 0,
        widthM: span,
        pivot: gateGroup,
        closedAngle: 0.0,
        openAngle: 1.46,
        defaultOpenRatio: 0.22,
        openAmount: 0.22,
        targetOpen: 0.22
      };
    }

    tagSemantic(gateGroup, {
      name: isWide ? 'Vehicular Sliding Gate' : 'Pedestrian Entry Gate',
      category: 'Gate',
      floor: 'Site',
      room: 'East Street Frontage',
      description: isWide
        ? 'Champagne-steel and teak-slatted motorized driveway gate'
        : 'Architectural teak-slatted pedestrian gate beside entrance steps',
      priority: 2.5
    });
    group.add(gateGroup);
  }

  _addCappedWall(group, p1Ft, p2Ft, heightM, thickM, mat) {
    const x1 = this.coords.toWorldX(p1Ft[0]);
    const z1 = this.coords.toWorldZ(p1Ft[1]);
    const x2 = this.coords.toWorldX(p2Ft[0]);
    const z2 = this.coords.toWorldZ(p2Ft[1]);
    const len = Math.hypot(x2 - x1, z2 - z1);
    const yaw = -Math.atan2(z2 - z1, x2 - x1);

    const wall = new THREE.Mesh(createBoxGeo(len, heightM, thickM), mat);
    wall.position.set((x1 + x2) * 0.5, heightM * 0.5, (z1 + z2) * 0.5);
    wall.rotation.y = yaw;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const cap = new THREE.Mesh(
      createBoxGeo(len + 0.04, 0.06, thickM + 0.05),
      this.materials.darkGranite
    );
    cap.position.set((x1 + x2) * 0.5, heightM + 0.03, (z1 + z2) * 0.5);
    cap.rotation.y = yaw;
    cap.castShadow = true;
    cap.receiveShadow = true;
    group.add(cap);
  }
}

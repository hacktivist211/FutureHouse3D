import * as THREE from 'three';
import { tagSemantic, createBoxGeo, createCylinderGeo } from '../assets/AssetUtils.js';

function floorLabel(n) {
  if (n === 0) return 'Ground Floor · Parking';
  if (n <= 3) return `${['', '1st', '2nd', '3rd'][n]} Floor · Rental`;
  return n === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
}

/**
 * Builds the continuous G+5 Lift Shaft, animated lift cab, guide rails,
 * and floor-specific landing doors:
 *   - Floors G–3: Opens NORTH (+X) into the common lobby / 3'-6" rental corridor (brushed stainless steel).
 *   - Floors 4–5: Opens SOUTH (-X) directly inside the Private Family Duplex with
 *                 champagne-bronze trim & conceptual RFID card-access reader badge.
 */
export class LiftBuilder {
  constructor(coords, materials, lighting) {
    this.coords = coords;
    this.materials = materials;
    this.lighting = lighting;
    this.cabGroup = null;
    this.targetCabY = 0;
    this.currentCabY = 0;
    this.floorDoors = new Map(); // floorNum -> { leftGroup, rightGroup, openOffsetM, openAmount, targetOpen }
  }

  buildShaftInfrastructure(defaults, floorsData) {
    const group = new THREE.Group();
    group.name = 'ContinuousLiftShaft';

    const shaft = defaults.liftShaft;
    const b = this.coords.boxToWorld(shaft.innerX1Ft, shaft.innerY1Ft, shaft.innerX2Ft, shaft.innerY2Ft);
    const maxTopFt = Math.max(...floorsData.map((fl) => (fl.elevationFt || 0) + (fl.heightFt || 10.0)));
    const topY = this.coords.toWorldY(maxTopFt + 5.0); // extends through roof overrun
    const botY = 0.05;
    const totalH = topY - botY;

    // 1. Vertical Steel T-Guide Rails on East & West shaft walls
    const railGeo = createBoxGeo(0.06, totalH, 0.05);
    for (const zPos of [b.minZ + 0.08, b.maxZ - 0.08]) {
      const rail = new THREE.Mesh(railGeo, this.materials.stainlessSteel);
      rail.position.set(b.cx, botY + totalH * 0.5, zPos);
      group.add(rail);
    }

    // Suspension cables
    const cableGeo = createCylinderGeo(0.008, 0.008, totalH - 1.5, 6);
    for (const dx of [-0.14, -0.05, 0.05, 0.14]) {
      const cable = new THREE.Mesh(cableGeo, this.materials.darkBronze);
      cable.position.set(b.cx + dx, botY + totalH * 0.5 + 0.5, b.cz);
      group.add(cable);
    }

    // 2. Lift Car (Panoramic brushed champagne + clear glass side panels so user can see car inside shaft!)
    this.cabGroup = new THREE.Group();
    this.cabGroup.name = 'LiftCar';
    const cabW = b.widthM - 0.24;
    const cabD = b.depthM - 0.24;
    const cabH = 2.25;

    // Cab Floor (Crema Marble)
    const cabFloor = new THREE.Mesh(
      createBoxGeo(cabW, 0.08, cabD),
      this.materials.marbleCrema
    );
    cabFloor.position.y = 0.04;
    this.cabGroup.add(cabFloor);

    // Cab Ceiling with warm LED panel
    const cabRoof = new THREE.Mesh(
      createBoxGeo(cabW, 0.08, cabD),
      this.materials.champagneMetal
    );
    cabRoof.position.y = cabH;
    this.cabGroup.add(cabRoof);

    const cabLed = new THREE.Mesh(
      createBoxGeo(cabW * 0.72, 0.02, cabD * 0.72),
      this.materials.warmEmissive
    );
    cabLed.position.y = cabH - 0.045;
    this.cabGroup.add(cabLed);

    // Corner champagne posts + glazed panoramic walls
    const cabPostGeo = createBoxGeo(0.06, cabH, 0.06);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(cabPostGeo, this.materials.champagneMetal);
        post.position.set(sx * (cabW * 0.5 - 0.03), cabH * 0.5, sz * (cabD * 0.5 - 0.03));
        this.cabGroup.add(post);
      }
    }
    const glassZ = new THREE.Mesh(createBoxGeo(cabW - 0.1, cabH - 0.16, 0.02), this.materials.glassClear);
    const glassZ2 = glassZ.clone();
    glassZ.position.set(0, cabH * 0.5, cabD * 0.5 - 0.03);
    glassZ2.position.set(0, cabH * 0.5, -cabD * 0.5 + 0.03);
    this.cabGroup.add(glassZ, glassZ2);

    // Start Lift Car at Floor 4 (Family Duplex arrival) so users immediately spot the private orientation
    const f4Data = floorsData.find((fl) => fl.floorNumber === 4) || floorsData[floorsData.length - 1];
    const f4Elev = this.coords.toWorldY(f4Data.elevationFt);
    this.cabGroup.position.set(b.cx, f4Elev, b.cz);
    this.currentCabY = f4Elev;
    this.targetCabY = f4Elev;
    tagSemantic(this.cabGroup, {
      name: 'Panoramic Glass Passenger Lift',
      category: 'Elevator',
      floor: 'G+5 Vertical Spine',
      room: 'Central Lift Shaft',
      description: 'Champagne-brass glazed passenger cab serving Ground through 5th Floor (card-restricted to 4F/5F)',
      priority: 2.8
    });
    tagSemantic(group, {
      name: 'Continuous G+5 Lift Shaft',
      category: 'Elevator',
      floor: 'G+5 Vertical Spine',
      room: 'Central Core',
      description: 'Steel T-rails and suspension core spanning Ground Parking and all 5 residential floors',
      priority: 1.9
    });

    group.add(this.cabGroup);
    return group;
  }

  buildFloorLanding(floorData, openingRecords, defaults) {
    const group = new THREE.Group();
    group.name = `Floor_${floorData.floorNumber}_LiftLanding`;
    const upperParts = [];

    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const cutH = defaults ? this.coords.lenM(defaults.cutawayHeightFt) : 1.143;
    const liftOp = openingRecords.find((o) => o.type === 'LIFT');
    if (!liftOp) return { liftLandingGroup: group, upperParts };

    const sM = this.coords.toWorldZ(liftOp.startFt);
    const eM = this.coords.toWorldZ(liftOp.endFt);
    const openW = Math.abs(eM - sM);
    const openH = this.coords.lenM(liftOp.headFt);
    const cz = (sM + eM) * 0.5;
    const isPrivate = floorData.floorNumber >= 4;
    tagSemantic(group, {
      name: isPrivate ? 'Private Duplex Lift Landing' : 'Common Corridor Lift Doors',
      category: 'Elevator',
      floor: floorLabel(floorData.floorNumber),
      room: isPrivate ? 'South Private Foyer/Lounge Access' : 'North Common 3\'-6" Corridor',
      description: isPrivate
        ? 'Champagne-bronze biparting elevator doors with RFID card access opening South'
        : 'Brushed stainless steel biparting elevator doors opening North into rental corridor',
      priority: 2.6
    });

    // 1. Lift Frame Surround (split at cutH for Cutaway clarity)
    const frameMat = isPrivate ? this.materials.champagneMetal : this.materials.stainlessSteel;
    const doorMat = isPrivate ? this.materials.champagneMetal : this.materials.stainlessSteel;
    const surroundDepth = liftOp.thickM + 0.04;
    const lowH = cutH - 0.03;
    const highH = openH - lowH;

    for (const side of [-1, 1]) {
      const zPos = cz + side * (openW * 0.5 - 0.032);
      const jambLow = new THREE.Mesh(createBoxGeo(surroundDepth, lowH, 0.065), frameMat);
      jambLow.position.set(liftOp.fixedCenterM, elevM + lowH * 0.5, zPos);
      jambLow.castShadow = true;
      const jambHigh = new THREE.Mesh(createBoxGeo(surroundDepth, highH, 0.065), frameMat);
      jambHigh.position.set(liftOp.fixedCenterM, elevM + lowH + highH * 0.5, zPos);
      jambHigh.castShadow = true;
      group.add(jambLow, jambHigh);
      upperParts.push(jambHigh);
    }

    // Header fascia
    const header = new THREE.Mesh(
      createBoxGeo(surroundDepth, 0.14, openW),
      frameMat
    );
    header.position.set(liftOp.fixedCenterM, elevM + openH - 0.07, cz);
    group.add(header);
    upperParts.push(header);

    // 2. Biparting Elevator Doors (split at cutH, animated independently per floor!)
    const leafW = (openW - 0.14) * 0.5;
    const doorTopH = openH - 0.14 - lowH;
    const leftGroup = new THREE.Group();
    const rightGroup = new THREE.Group();
    const leafLowGeo = createBoxGeo(0.035, lowH, leafW - 0.01);
    const leafHighGeo = createBoxGeo(0.035, doorTopH, leafW - 0.01);
    for (const side of [-1, 1]) {
      const zLeaf = cz + side * (leafW * 0.5 + 0.008);
      const leafLow = new THREE.Mesh(leafLowGeo, doorMat);
      leafLow.position.set(liftOp.fixedCenterM, elevM + lowH * 0.5, zLeaf);
      leafLow.castShadow = true;

      const leafHigh = new THREE.Mesh(leafHighGeo, doorMat);
      leafHigh.position.set(liftOp.fixedCenterM, elevM + lowH + doorTopH * 0.5, zLeaf);
      leafHigh.castShadow = true;
      if (side < 0) leftGroup.add(leafLow, leafHigh);
      else rightGroup.add(leafLow, leafHigh);
      upperParts.push(leafHigh);
    }
    group.add(leftGroup, rightGroup);
    this.floorDoors.set(floorData.floorNumber, {
      leftGroup,
      rightGroup,
      openOffsetM: Math.max(0.32, leafW * 0.88),
      openAmount: 0,
      targetOpen: 0
    });

    // 3. Call Panel & Access Differentiation Badge
    // Floors 1-3 open North (+X), so call button is on +X face; Floors 4-5 open South (-X), so on -X face!
    const faceSign = isPrivate ? -1 : 1;
    const panelX = liftOp.fixedCenterM + faceSign * (liftOp.thickM * 0.5 + 0.02);
    const panelZ = cz + (openW * 0.5 + 0.14);

    const panel = new THREE.Mesh(
      createBoxGeo(0.025, 0.34, 0.11),
      this.materials.darkBronze
    );
    panel.position.set(panelX, elevM + 1.05, panelZ);
    group.add(panel);

    if (isPrivate) {
      // Glowing Green/Gold RFID Card Reader on Floors 4 & 5!
      const rfidPad = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.08, 0.06),
        this.materials.cardAccessGlow
      );
      rfidPad.position.set(panelX + faceSign * 0.006, elevM + 1.10, panelZ);
      group.add(rfidPad);

      // Decorative dark marble luxury portal surround on Private Family side
      const portalTop = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.22, openW + 0.36),
        this.materials.marbleDark
      );
      portalTop.position.set(panelX, elevM + openH + 0.11, cz);
      group.add(portalTop);
      upperParts.push(portalTop);
    } else {
      // Standard brushed steel call button glow on Rental Floors 1-3
      const btn = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.05, 0.05),
        this.materials.warmEmissive
      );
      btn.position.set(panelX + faceSign * 0.006, elevM + 1.05, panelZ);
      group.add(btn);
    }

    return { liftLandingGroup: group, upperParts };
  }

  setDoorsOpen(floorNumber, openRatio = 1.0) {
    for (const [flNum, rec] of this.floorDoors.entries()) {
      rec.targetOpen = flNum === floorNumber ? THREE.MathUtils.clamp(openRatio, 0, 1) : 0;
    }
  }

  closeAllDoors() {
    for (const rec of this.floorDoors.values()) {
      rec.targetOpen = 0;
    }
  }

  getCabWorldY() {
    return this.currentCabY;
  }

  setTargetFloor(floorNumber, floorsData) {
    const f = floorsData.find((fl) => fl.floorNumber === floorNumber);
    if (f) {
      this.targetCabY = this.coords.toWorldY(f.elevationFt);
    }
  }

  update(dt) {
    if (this.cabGroup) {
      const diff = this.targetCabY - this.currentCabY;
      if (Math.abs(diff) > 0.002) {
        this.currentCabY += diff * Math.min(1, dt * 4.2);
        this.cabGroup.position.y = this.currentCabY;
      }
    }
    for (const rec of this.floorDoors.values()) {
      const d = rec.targetOpen - rec.openAmount;
      if (Math.abs(d) > 0.002) {
        rec.openAmount += d * Math.min(1, dt * 6.0);
        const shift = rec.openAmount * rec.openOffsetM;
        rec.leftGroup.position.z = -shift;
        rec.rightGroup.position.z = shift;
      }
    }
  }
}

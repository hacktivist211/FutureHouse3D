import * as THREE from 'three';
import { tagSemantic, createBoxGeo, createCylinderGeo, createPlaneGeo, getCachedGeo, mergeGroupByMaterial } from '../assets/AssetUtils.js';
import { VehiclesBuilder } from '../world/VehiclesBuilder.js';
import { createArecaPalm } from '../assets/environment/VegetationLibrary.js';

/**
 * Builds detailed Ground Floor (Level 0) Stilt Parking Garage & North-Facing Residence Entrance:
 * - Load-bearing RCC column grid aligned cleanly with upper apartment/core axes
 * - Epoxy concrete bay striping (2 Car Bays + Two-Wheeler Zone), rubber wheel stops & drainage trench
 * - Linear 4200K LED batten garage fixtures, EV wall charger & corner safety bollards
 * - Parked family hatchback & scooter clearly grounded inside designated stalls
 * - North-facing (+X) Reception Vestibule accents, building directory & warm soffit entryway
 */
export class GroundFloorBuilder {
  constructor(coords, materials, lighting) {
    this.coords = coords;
    this.materials = materials;
    this.lighting = lighting;
  }

  build(floorData, defaults) {
    const group = new THREE.Group();
    group.name = 'Floor_0_GroundGarageDetails';
    const upperParts = [];
    const colliders = [];

    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const clearH = this.coords.lenM((floorData.heightFt || 10.0) - (defaults.slabThicknessFt || 0.5));
    const cutH = defaults ? this.coords.lenM(defaults.cutawayHeightFt) : 1.143;

    const concreteMat = this.materials.slabConcrete;
    const safetyYellowMat = new THREE.MeshStandardMaterial({ color: 0xdca528, roughness: 0.48, metalness: 0.05 });
    const lanePaintMat = new THREE.MeshStandardMaterial({ color: 0xe6dec8, roughness: 0.65 });
    const darkRubberMat = this.materials.rubberTire || this.materials.darkFrame;
    const ledFixtureMat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fc,
      emissive: 0xffeccf,
      emissiveIntensity: 0.45,
      roughness: 0.25
    });

    // 1. Structural RCC Columns + Transfer Beams aligned strictly to structural grid (zero aisle blockage)
    const colPositionsFt = [
      [1.25, 0.35], [1.25, 12.2], [1.25, 24.5], [1.25, 37.9],
      [11.6, 12.2], [11.6, 24.5], [11.6, 37.9],
      [22.6, 0.35], [22.6, 12.2], [22.6, 20.5], [22.6, 28.2], [22.6, 37.9],
      [32.55, 0.35], [32.55, 8.2], [32.55, 18.2], [32.55, 28.2], [32.55, 37.9]
    ];
    for (const [fx, fy] of colPositionsFt) {
      const col = this._buildStructuralColumn(fx, fy, elevM, clearH, cutH, concreteMat, safetyYellowMat, upperParts);
      group.add(col);
      // Add column collider only inside walkable interior spans (outside walls)
      if (fx > 3 && fx < 30 && fy > 2 && fy < 36) {
        const cx = this.coords.toWorldX(fx);
        const cz = this.coords.toWorldZ(fy);
        colliders.push({
          minX: cx - 0.22, maxX: cx + 0.22,
          minZ: cz - 0.28, maxZ: cz + 0.28,
          yMin: elevM, yMax: elevM + clearH
        });
      }
    }

    // Overhead transfer header beam across wide East stilt gate opening (X = 1.25..22.6 at Y = 0.35)
    const headerBox = this.coords.boxToWorld(1.25, 0.15, 22.6, 0.65);
    const headerBeam = new THREE.Mesh(
      createBoxGeo(headerBox.widthM, 0.42, headerBox.depthM),
      this.materials.exteriorPlaster
    );
    headerBeam.position.set(headerBox.cx, elevM + clearH - 0.21, headerBox.cz);
    headerBeam.castShadow = true;
    headerBeam.receiveShadow = true;
    group.add(headerBeam);
    upperParts.push(headerBeam);

    // 2. Galvanized Stormwater Trench Drain across Garage Threshold (X=1.8..22.2 at Y=2.4)
    const drainBox = this.coords.boxToWorld(1.8, 2.2, 22.2, 2.8);
    const drainGrate = new THREE.Mesh(
      createBoxGeo(drainBox.widthM, 0.022, drainBox.depthM),
      this.materials.stainlessSteel
    );
    drainGrate.position.set(drainBox.cx, elevM + 0.015, drainBox.cz);
    tagSemantic(drainGrate, {
      name: 'Garage Stormwater Trench Grate',
      category: 'Utility',
      floor: 'Ground Floor · Parking',
      room: 'Stilt Driveway Apron',
      description: 'Galvanized linear drainage channel preventing monsoon runoff inside garage',
      priority: 2.1
    });
    group.add(drainGrate);

    // 3. Painted Bay Markings & Wheel Stops (Bay 1: X=2.4..10.4, Y=13..27 | Bay 2: X=12.8..20.8, Y=13..27 | 2W Zone: X=2.6..10.8, Y=29..36.2)
    this._addParkingBayStripe(group, 2.4, 13.0, 10.4, 26.8, elevM, lanePaintMat, safetyYellowMat, darkRubberMat, 'Parking Bay 01 (Covered Car)');
    this._addParkingBayStripe(group, 12.8, 13.0, 20.8, 26.8, elevM, lanePaintMat, safetyYellowMat, darkRubberMat, 'Parking Bay 02 (Guest / 2nd Car)');
    this._addTwoWheelerBayStripe(group, 2.6, 29.0, 11.0, 36.2, elevM, safetyYellowMat);

    // 4. Parked Vehicles inside Stilt Garage (leaving wide East->West drive aisle clear)
    const vb = new VehiclesBuilder(this.coords, this.materials, this.lighting);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x16202a,
      metalness: 0.25,
      roughness: 0.08,
      clearcoat: 1.0,
      envMapIntensity: 1.4
    });
    const alloyMat = new THREE.MeshStandardMaterial({ color: 0xbec4cc, metalness: 0.85, roughness: 0.28 });
    const trimMat = this.materials.darkFrame || new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.72 });

    if (typeof vb._buildCar === 'function') {
      const familyCar = vb._buildCar({
        type: 'hatch',
        paintMat: this.materials.carPaintSilver,
        glassMat,
        alloyMat,
        trimMat
      });
      const b1Cx = this.coords.toWorldX(6.4);
      const b1Cz = this.coords.toWorldZ(20.0);
      familyCar.position.set(b1Cx, elevM + 0.015, b1Cz);
      familyCar.rotation.y = -Math.PI / 2; // facing East (+Z) ready for smooth exit
      tagSemantic(familyCar, {
        name: 'Family Hatch in Bay 01',
        category: 'Vehicle',
        floor: 'Ground Floor · Parking',
        room: 'Covered Stilt Parking Garage',
        description: 'Silver compact hatchback parked inside sheltered stilt Bay 01',
        priority: 2.6
      });
      group.add(familyCar);
      colliders.push({
        minX: b1Cx - 1.05, maxX: b1Cx + 1.05,
        minZ: b1Cz - 2.1, maxZ: b1Cz + 2.1,
        yMin: elevM, yMax: elevM + 1.7
      });
    }

    if (typeof vb._buildScooter === 'function') {
      const scooter = vb._buildScooter(this.materials.carPaintWhite, trimMat, alloyMat);
      const scX = this.coords.toWorldX(6.6);
      const scZ = this.coords.toWorldZ(32.8);
      scooter.position.set(scX, elevM + 0.015, scZ);
      scooter.rotation.y = -Math.PI * 0.42;
      tagSemantic(scooter, {
        name: 'Electric Two-Wheeler',
        category: 'Vehicle',
        floor: 'Ground Floor · Parking',
        room: 'Two-Wheeler Parking Zone',
        description: 'Commuter scooter parked in designated West 2-wheeler bay',
        priority: 2.4
      });
      group.add(scooter);
      colliders.push({
        minX: scX - 0.55, maxX: scX + 0.55,
        minZ: scZ - 0.95, maxZ: scZ + 0.95,
        yMin: elevM, yMax: elevM + 1.4
      });
    }

    // 5. EV Wall Charger (7.4kW Type-2) on South garage wall near Bay 01/02
    this._buildEVCharger(group, elevM, safetyYellowMat, darkRubberMat);

    // 6. Electrical Distribution & Meter Cabinet in SE Utility Niche (0.1..0.9, 1.0..5.2)
    this._buildMeterCabinet(group, elevM);

    // 7. North-Facing Entrance Porch & Ground Reception Foyer Accents
    this._buildNorthEntranceAndFoyerDetails(group, elevM, clearH, cutH, upperParts, colliders);

    // 8. Garage Linear Ceiling LED Fixtures & Lobby Downlights (ceiling-mounted -> upperParts)
    const lightPositionsFt = [
      [7.0, 7.0], [17.0, 7.0],
      [7.0, 20.0], [17.0, 20.0],
      [15.0, 32.0],
      [25.6, 5.5], [30.5, 16.5], [30.5, 5.0]
    ];
    for (let i = 0; i < lightPositionsFt.length; i++) {
      const [fx, fy] = lightPositionsFt[i];
      const wx = this.coords.toWorldX(fx);
      const wz = this.coords.toWorldZ(fy);
      const isGarage = fx < 22.8;

      const batten = new THREE.Mesh(
        createBoxGeo(isGarage ? 0.12 : 0.22, 0.04, isGarage ? 1.15 : 0.22),
        ledFixtureMat
      );
      batten.position.set(wx, elevM + clearH - 0.06, wz);
      group.add(batten);
      upperParts.push(batten);

      const pt = new THREE.PointLight(isGarage ? 0xfff0d8 : 0xffdfb0, 0.14, 11.5, 1.8);
      pt.position.set(wx, elevM + clearH - 0.32, wz);
      pt.userData = { dayIntensity: 0.14, nightIntensity: isGarage ? 1.35 : 1.55, floorNumber: 0 };
      group.add(pt);
      this.lighting?.registerInteriorLight(pt);
    }

    mergeGroupByMaterial(group, { upperParts });
    return { groundGroup: group, upperParts, colliders };
  }

  _buildStructuralColumn(fx, fy, elevM, clearH, cutH, concreteMat, yellowMat, upperParts) {
    const colGroup = new THREE.Group();
    const wx = this.coords.toWorldX(fx);
    const wz = this.coords.toWorldZ(fy);
    const colW = 0.28;
    const colD = 0.38;

    const lowH = Math.min(clearH, cutH);
    const lowCol = new THREE.Mesh(createBoxGeo(colW, lowH, colD), concreteMat);
    lowCol.position.set(wx, elevM + lowH * 0.5, wz);
    lowCol.castShadow = true;
    lowCol.receiveShadow = true;
    colGroup.add(lowCol);

    if (clearH > lowH + 0.05) {
      const highH = clearH - lowH;
      const highCol = new THREE.Mesh(createBoxGeo(colW, highH, colD), concreteMat);
      highCol.position.set(wx, elevM + lowH + highH * 0.5, wz);
      highCol.castShadow = true;
      highCol.receiveShadow = true;
      colGroup.add(highCol);
      upperParts.push(highCol);
    }

    // Reflective safety band at bumper height on interior parking columns
    if (fx > 3 && fx < 25) {
      const band = new THREE.Mesh(createBoxGeo(colW + 0.015, 0.18, colD + 0.015), yellowMat);
      band.position.set(wx, elevM + 0.58, wz);
      colGroup.add(band);
    }

    return colGroup;
  }

  _addParkingBayStripe(group, x1, y1, x2, y2, elevM, lineMat, yellowMat, rubberMat, labelName) {
    const b = this.coords.boxToWorld(x1, y1, x2, y2);
    const t = 0.065;
    const h = 0.008;
    const y = elevM + 0.018;

    const lines = [
      [b.cx, b.minZ, b.widthM, t],
      [b.minX, b.cz, t, b.depthM],
      [b.maxX, b.cz, t, b.depthM]
    ];
    for (const [lx, lz, w, d] of lines) {
      const m = new THREE.Mesh(createBoxGeo(w, h, d), lineMat);
      m.position.set(lx, y, lz);
      m.receiveShadow = true;
      group.add(m);
    }

    // Twin wheel stops at rear (West end, minZ + 0.55)
    const stopGeo = createBoxGeo(0.45, 0.095, 0.14);
    const stripeGeo = createBoxGeo(0.16, 0.098, 0.145);
    for (const side of [-0.55, 0.55]) {
      const stop = new THREE.Mesh(stopGeo, rubberMat);
      stop.position.set(b.cx + side, elevM + 0.05, b.minZ + 0.55);
      stop.castShadow = true;
      const stripe = new THREE.Mesh(stripeGeo, yellowMat);
      stripe.position.copy(stop.position);
      group.add(stop, stripe);
    }

    // Hit surface for HoverSystem labeling
    const bayHit = new THREE.Mesh(
      createPlaneGeo(b.widthM - 0.2, b.depthM - 0.2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
    );
    bayHit.rotation.x = -Math.PI / 2;
    bayHit.position.set(b.cx, elevM + 0.02, b.cz);
    tagSemantic(bayHit, {
      name: labelName,
      category: 'Parking',
      floor: 'Ground Floor · Parking',
      room: 'Covered Stilt Parking Garage',
      description: 'Marked residential stilt parking bay with wheel stops & overhead lighting',
      priority: 2.0
    });
    group.add(bayHit);
  }

  _addTwoWheelerBayStripe(group, x1, y1, x2, y2, elevM, yellowMat) {
    const b = this.coords.boxToWorld(x1, y1, x2, y2);
    const t = 0.055;
    const y = elevM + 0.018;
    const edges = [
      [b.cx, b.maxZ, b.widthM, t],
      [b.cx, b.minZ, b.widthM, t],
      [b.maxX, b.cz, t, b.depthM]
    ];
    for (const [lx, lz, w, d] of edges) {
      const m = new THREE.Mesh(createBoxGeo(w, 0.008, d), yellowMat);
      m.position.set(lx, y, lz);
      group.add(m);
    }
  }

  _buildEVCharger(group, elevM, yellowMat, darkMat) {
    const wx = this.coords.toWorldX(1.62);
    const wz = this.coords.toWorldZ(19.5);
    const box = new THREE.Group();

    const body = new THREE.Mesh(createBoxGeo(0.12, 0.44, 0.28), this.materials.ceramicWhite);
    body.position.set(wx, elevM + 1.25, wz);
    body.castShadow = true;

    const bezel = new THREE.Mesh(createBoxGeo(0.13, 0.18, 0.20), darkMat);
    bezel.position.set(wx, elevM + 1.30, wz);

    const statusLed = new THREE.Mesh(
      createBoxGeo(0.135, 0.035, 0.14),
      this.materials.cardAccessGlow || yellowMat
    );
    statusLed.position.set(wx, elevM + 1.38, wz);

    // Coiled Type-2 charging cable ring
    const coil = new THREE.Mesh(getCachedGeo('ev_coil', () => new THREE.TorusGeometry(0.11, 0.016, 8, 18)), darkMat);
    coil.rotation.y = Math.PI / 2;
    coil.position.set(wx + 0.03, elevM + 0.94, wz);

    box.add(body, bezel, statusLed, coil);
    tagSemantic(box, {
      name: '7.4kW EV Home Wallbox',
      category: 'Utility',
      floor: 'Ground Floor · Parking',
      room: 'Covered Stilt Parking Garage',
      description: 'Type-2 electric vehicle wall charger dedicated to Bay 01 & Bay 02',
      priority: 2.5
    });
    group.add(box);
  }

  _buildMeterCabinet(group, elevM) {
    const wx = this.coords.toWorldX(0.45);
    const wz = this.coords.toWorldZ(2.8);
    const cab = new THREE.Group();

    const enclosure = new THREE.Mesh(
      createBoxGeo(0.32, 1.35, 1.15),
      this.materials.cabinetTaupe || this.materials.exteriorStone
    );
    enclosure.position.set(wx, elevM + 1.25, wz);
    enclosure.castShadow = true;
    cab.add(enclosure);

    const louverTrim = new THREE.Mesh(
      createBoxGeo(0.34, 0.90, 0.92),
      this.materials.stainlessSteel
    );
    louverTrim.position.set(wx, elevM + 1.25, wz);
    cab.add(louverTrim);

    tagSemantic(cab, {
      name: 'Electrical Distribution & Meter Panel',
      category: 'Utility',
      floor: 'Ground Floor · Parking',
      room: 'SE Service Niche',
      description: 'Main BESCOM metering cabinet, MCB isolators & backup changeover panel',
      priority: 2.2
    });
    group.add(cab);
  }

  _buildNorthEntranceAndFoyerDetails(group, elevM, clearH, cutH, upperParts, colliders) {
    // 1. North-facing Entrance Directory Signage on North portal pier facing +X porch
    const signX = this.coords.toWorldX(28.92);
    const signZ = this.coords.toWorldZ(2.2);
    const plaque = new THREE.Mesh(
      createBoxGeo(0.035, 0.42, 0.62),
      this.materials.darkGranite
    );
    plaque.position.set(signX, elevM + 1.48, signZ);
    tagSemantic(plaque, {
      name: 'North Main Entrance Portal',
      category: 'Architectural Feature',
      floor: 'Ground Floor · Entrance',
      room: 'North Entrance Porch',
      description: 'Primary North-facing (+X) residence entrance into Ground Foyer & Lift Lobby',
      priority: 2.8
    });
    group.add(plaque);
    upperParts.push(plaque);

    const plaqueFace = new THREE.Mesh(
      createBoxGeo(0.04, 0.36, 0.56),
      this.materials.entrancePlaque || this.materials.champagneMetal
    );
    plaqueFace.position.copy(plaque.position);
    group.add(plaqueFace);
    upperParts.push(plaqueFace);

    // 2. Reception Waiting Bench inside Ground Entrance Foyer (f0_main_foyer: X=23.2..28.0, Y=1.2..3.0)
    const benchX = this.coords.toWorldX(25.4);
    const benchZ = this.coords.toWorldZ(1.65);
    const benchGroup = new THREE.Group();
    const base = new THREE.Mesh(createBoxGeo(1.18, 0.08, 0.46), this.materials.woodTeak);
    base.position.set(benchX, elevM + 0.34, benchZ);
    const cushion = new THREE.Mesh(createBoxGeo(1.12, 0.09, 0.42), this.materials.fabricTaupe || this.materials.fabricCream);
    cushion.position.set(benchX, elevM + 0.425, benchZ);
    const legGeo = createBoxGeo(0.05, 0.32, 0.42);
    for (const sx of [-0.48, 0.48]) {
      const leg = new THREE.Mesh(legGeo, this.materials.darkBronze);
      leg.position.set(benchX + sx, elevM + 0.16, benchZ);
      benchGroup.add(leg);
    }
    benchGroup.add(base, cushion);
    tagSemantic(benchGroup, {
      name: 'Foyer Welcome Bench',
      category: 'Furniture',
      floor: 'Ground Floor · Entrance',
      room: 'Ground Entrance Foyer',
      description: 'Teak and woven-linen reception bench inside the North-facing main foyer',
      priority: 2.3
    });
    group.add(benchGroup);
    colliders.push({
      minX: benchX - 0.65, maxX: benchX + 0.65,
      minZ: benchZ - 0.28, maxZ: benchZ + 0.28,
      yMin: elevM, yMax: elevM + 0.6
    });

    // 3. Foyer Accent Potted Palm
    const pot = createArecaPalm(this.materials, {
      height: 1.05,
      stems: 3,
      inPlanter: true,
      planterStyle: 'stone',
      planterWidth: 0.36,
      label: 'Foyer Areca Palm',
      upperParts,
      cutH
    });
    const potX = this.coords.toWorldX(23.7);
    const potZ = this.coords.toWorldZ(10.8);
    pot.position.set(potX, elevM + 0.014, potZ);
    group.add(pot);
    colliders.push({
      minX: potX - 0.32, maxX: potX + 0.32,
      minZ: potZ - 0.32, maxZ: potZ + 0.32,
      yMin: elevM, yMax: elevM + 1.2
    });

    // 4. Overhead Teak Pergola Baffle on North Entrance Porch ceiling
    const porchBox = this.coords.boxToWorld(29.1, 0.6, 32.1, 7.6);
    const battenGeo = createBoxGeo(porchBox.widthM - 0.12, 0.05, 0.075);
    for (let i = 0; i < 6; i++) {
      const tz = porchBox.minZ + 0.25 + (i / 5) * (porchBox.depthM - 0.5);
      const batten = new THREE.Mesh(battenGeo, this.materials.woodTeak);
      batten.position.set(porchBox.cx, elevM + clearH - 0.06, tz);
      group.add(batten);
      upperParts.push(batten);
    }

    // 5. Recessed Stilt Garage LED Battens, North Entrance Porch Downlight & Ground Foyer Glow
    const porchSpot = new THREE.Mesh(createCylinderGeo(0.065, 0.065, 0.02, 12), this.materials.warmEmissive);
    porchSpot.position.set(porchBox.cx, elevM + clearH - 0.03, porchBox.cz);
    group.add(porchSpot);
    upperParts.push(porchSpot);

    const gStripGeo = createBoxGeo(1.15, 0.025, 0.09);
    for (const fy of [17.5, 29.5]) {
      const led = new THREE.Mesh(gStripGeo, this.materials.warmEmissive);
      led.position.set(this.coords.toWorldX(14.5), elevM + clearH - 0.035, this.coords.toWorldZ(fy));
      group.add(led);
      upperParts.push(led);
    }

    if (this.lighting) {
      const garagePt = new THREE.PointLight(0xffe9ca, 0.25, 11.5, 1.65);
      garagePt.position.set(this.coords.toWorldX(15.2), elevM + clearH - 0.25, this.coords.toWorldZ(23.5));
      garagePt.userData = { dayIntensity: 0.28, nightIntensity: 1.45, floorNumber: 0, priority: 1.6 };
      group.add(garagePt);
      this.lighting.registerInteriorLight(garagePt);

      const foyerPt = new THREE.PointLight(0xffddb0, 0.30, 8.0, 1.65);
      foyerPt.position.set(this.coords.toWorldX(26.2), elevM + clearH - 0.25, this.coords.toWorldZ(5.5));
      foyerPt.userData = { dayIntensity: 0.30, nightIntensity: 1.40, floorNumber: 0, priority: 1.6 };
      group.add(foyerPt);
      this.lighting.registerInteriorLight(foyerPt);

      const porchExt = new THREE.PointLight(0xffd092, 0, 7.0, 1.7);
      porchExt.position.set(porchBox.cx, elevM + clearH - 0.22, porchBox.cz);
      porchExt.userData = { nightIntensity: 1.35, zone: 'porch', floorNumber: 0, priority: 1.5 };
      group.add(porchExt);
      this.lighting.registerExteriorAccent(porchExt);
    }
  }
}

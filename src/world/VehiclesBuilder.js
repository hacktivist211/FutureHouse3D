import * as THREE from 'three';
import { tagSemantic } from '../assets/AssetUtils.js';

/**
 * Builds proportionate passenger vehicles and two-wheelers parked realistically along the
 * residential street shoulders and neighboring driveway aprons, never obscuring the hero facade.
 */
export class VehiclesBuilder {
  constructor(coords, materials, lighting = null) {
    this.coords = coords;
    this.materials = materials;
    this.lighting = lighting;
  }

  build() {
    const group = new THREE.Group();
    group.name = 'NeighborhoodVehicles';

    const eastEdgeZ = this.coords.toWorldZ(0);
    const roadCenterZ = eastEdgeZ + 6.4;
    const roadTopY = -0.08;
    const footpathTopY = 0.0;

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x16202a,
      metalness: 0.25,
      roughness: 0.08,
      clearcoat: 1.0,
      envMapIntensity: 1.4
    });
    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0xbec4cc,
      metalness: 0.85,
      roughness: 0.28
    });
    const trimMat = this.materials.darkFrame || new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.72 });

    // 1. Metallic Bronze Compact SUV parked along North curb on East road
    const suv = this._buildCar({
      type: 'suv',
      paintMat: this.materials.carPaintBronze,
      glassMat,
      alloyMat,
      trimMat
    });
    suv.position.set(12.2, roadTopY, roadCenterZ - 2.95);
    suv.rotation.y = Math.PI; // parked facing South-west lane
    tagSemantic(suv, {
      name: 'Compact Urban SUV',
      category: 'Vehicle',
      floor: 'Street',
      room: 'North CurbShoulder',
      description: 'Metallic bronze SUV parked cleanly clear of residence gate',
      priority: 2.3
    });
    group.add(suv);

    // 2. Pearl White Hatchback parked along South street shoulder (leaves hero gate unobstructed)
    const hatch = this._buildCar({
      type: 'hatch',
      paintMat: this.materials.carPaintWhite,
      glassMat,
      alloyMat,
      trimMat
    });
    hatch.position.set(-10.8, roadTopY, roadCenterZ - 2.95);
    hatch.rotation.y = 0;
    tagSemantic(hatch, {
      name: 'City Hatchback',
      category: 'Vehicle',
      floor: 'Street',
      room: 'South Curb Shoulder',
      description: 'Pearl white urban hatchback along residential street shoulder',
      priority: 2.3
    });
    group.add(hatch);

    // 3. Silver Sedan parked on across-street residential bay
    const sedan = this._buildCar({
      type: 'sedan',
      paintMat: this.materials.carPaintSilver,
      glassMat,
      alloyMat,
      trimMat
    });
    sedan.position.set(-3.8, roadTopY, roadCenterZ + 2.95);
    sedan.rotation.y = Math.PI;
    tagSemantic(sedan, {
      name: 'Executive Sedan',
      category: 'Vehicle',
      floor: 'Street',
      room: 'Opposite Shoulder',
      description: 'Metallic silver sedan parked along across-street residential verge',
      priority: 2.3
    });
    group.add(sedan);

    // 4. Dark Slate Sedan parked inside North Neighbor driveway setback
    const neighborCar = this._buildCar({
      type: 'sedan',
      paintMat: this.materials.carPaintSlate,
      glassMat,
      alloyMat,
      trimMat
    });
    neighborCar.position.set(13.8, -0.06, eastEdgeZ - 1.2);
    neighborCar.rotation.y = -Math.PI / 2;
    tagSemantic(neighborCar, {
      name: 'Neighbor Driveway Sedan',
      category: 'Vehicle',
      floor: 'Street',
      room: 'Adjacent Driveway',
      description: 'Slate metallic sedan parked in neighboring driveway apron',
      priority: 2.3
    });
    group.add(neighborCar);

    // 5. Scooter parked cleanly beside hero South compound corner (common Bengaluru sight)
    const scooter = this._buildScooter(this.materials.carPaintWhite, trimMat, alloyMat);
    scooter.position.set(-4.35, footpathTopY, eastEdgeZ + 0.72);
    scooter.rotation.y = 0.28;
    tagSemantic(scooter, {
      name: 'City Scooter',
      category: 'Vehicle',
      floor: 'Street',
      room: 'Footpath Shoulder',
      description: 'Compact white commuter scooter beside front compound wall',
      priority: 2.3
    });
    group.add(scooter);

    // 6. Commuter motorcycle parked across at North neighbor front apron
    const bike = this._buildScooter(this.materials.carPaintSlate, trimMat, alloyMat);
    bike.position.set(10.6, footpathTopY, eastEdgeZ + 0.78);
    bike.rotation.y = -0.35;
    tagSemantic(bike, {
      name: 'Commuter Two-Wheeler',
      category: 'Vehicle',
      floor: 'Street',
      room: 'North Neighbor Apron',
      description: 'Two-wheeler parked outside adjacent North residence gate',
      priority: 2.3
    });
    group.add(bike);

    return group;
  }

  _buildCar({ type, paintMat, glassMat, alloyMat, trimMat }) {
    const car = new THREE.Group();
    const dims = {
      hatch: { len: 3.92, wid: 1.72, hBase: 0.62, cabLen: 2.05, cabH: 0.56, cabOffset: -0.22, wb: 2.46, rWheel: 0.30 },
      sedan: { len: 4.48, wid: 1.78, hBase: 0.58, cabLen: 2.18, cabH: 0.52, cabOffset: -0.08, wb: 2.70, rWheel: 0.31 },
      suv: { len: 4.36, wid: 1.84, hBase: 0.72, cabLen: 2.38, cabH: 0.60, cabOffset: -0.18, wb: 2.64, rWheel: 0.35 }
    }[type];

    const clearance = 0.16;

    // Lower body sill & bumper skirt
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(dims.len + 0.04, 0.14, dims.wid + 0.02),
      trimMat
    );
    skirt.position.y = clearance + 0.07;
    skirt.castShadow = true;
    skirt.receiveShadow = true;
    car.add(skirt);

    // Main sculpted lower body shell
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(dims.len, dims.hBase - 0.12, dims.wid),
      paintMat
    );
    body.position.y = clearance + (dims.hBase + 0.02) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    car.add(body);

    // Subtle hood slope accent
    const hood = new THREE.Mesh(
      new THREE.BoxGeometry(dims.len * 0.28, 0.06, dims.wid * 0.88),
      paintMat
    );
    hood.position.set(dims.len * 0.31, clearance + dims.hBase - 0.02, 0);
    hood.rotation.z = -0.05;
    car.add(hood);

    // Greenhouse cabin + recessed dark glazing belt
    const cabinOuter = new THREE.Mesh(
      new THREE.BoxGeometry(dims.cabLen, dims.cabH, dims.wid * 0.84),
      paintMat
    );
    cabinOuter.position.set(dims.cabOffset, clearance + dims.hBase + dims.cabH * 0.45, 0);
    cabinOuter.castShadow = true;
    car.add(cabinOuter);

    // Side & front/rear glazed greenhouse inset
    const cabinGlass = new THREE.Mesh(
      new THREE.BoxGeometry(dims.cabLen * 0.94, dims.cabH * 0.76, dims.wid * 0.86),
      glassMat
    );
    cabinGlass.position.set(dims.cabOffset, clearance + dims.hBase + dims.cabH * 0.43, 0);
    car.add(cabinGlass);

    // Windshield & rear glass pitched planes
    const frontGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, dims.cabH * 0.88, dims.wid * 0.82),
      glassMat
    );
    frontGlass.position.set(dims.cabOffset + dims.cabLen * 0.48, clearance + dims.hBase + dims.cabH * 0.40, 0);
    frontGlass.rotation.z = 0.48;
    car.add(frontGlass);

    // Wing mirrors
    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.14), paintMat);
      mirror.position.set(dims.cabOffset + dims.cabLen * 0.38, clearance + dims.hBase + 0.06, side * (dims.wid * 0.5 + 0.05));
      car.add(mirror);
    }

    // Front grille + Headlights + Rear taillights
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, dims.wid * 0.52), trimMat);
    grille.position.set(dims.len * 0.5, clearance + dims.hBase * 0.44, 0);
    car.add(grille);

    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.12, 0.24),
        this.materials.carHeadlight
      );
      hl.position.set(dims.len * 0.495, clearance + dims.hBase * 0.62, side * (dims.wid * 0.36));
      car.add(hl);

      const tl = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.11, 0.26),
        this.materials.carTaillight
      );
      tl.position.set(-dims.len * 0.495, clearance + dims.hBase * 0.64, side * (dims.wid * 0.35));
      car.add(tl);
    }

    // Four wheels + rims seated at Y = 0
    const tireGeo = new THREE.CylinderGeometry(dims.rWheel, dims.rWheel, 0.22, 18);
    tireGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(dims.rWheel * 0.62, dims.rWheel * 0.62, 0.23, 12);
    rimGeo.rotateX(Math.PI / 2);

    const axleX = dims.wb * 0.5;
    const axleZ = dims.wid * 0.5 - 0.08;
    for (const ax of [-axleX, axleX]) {
      for (const az of [-axleZ, axleZ]) {
        const tire = new THREE.Mesh(tireGeo, this.materials.rubberTire);
        tire.position.set(ax, dims.rWheel, az);
        tire.castShadow = true;
        car.add(tire);

        const rim = new THREE.Mesh(rimGeo, alloyMat);
        rim.position.set(ax, dims.rWheel, az);
        car.add(rim);
      }
    }

    // Soft road contact shadow under vehicle chassis
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(dims.len + 0.45, dims.wid + 0.45), this.materials.contactAO);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.009;
    ao.renderOrder = 2;
    car.add(ao);

    return car;
  }

  _buildScooter(paintMat, trimMat, alloyMat) {
    const sc = new THREE.Group();
    const rWheel = 0.21;
    const wheelGeo = new THREE.CylinderGeometry(rWheel, rWheel, 0.10, 14);
    wheelGeo.rotateX(Math.PI / 2);

    for (const wx of [-0.58, 0.58]) {
      const w = new THREE.Mesh(wheelGeo, this.materials.rubberTire);
      w.position.set(wx, rWheel, 0);
      w.castShadow = true;
      sc.add(w);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.11, 10), alloyMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, rWheel, 0);
      sc.add(hub);
    }

    // Floorboard & rear cowl
    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.34), trimMat);
    floor.position.set(0, 0.28, 0);
    sc.add(floor);

    const rearCowl = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.32, 0.42), paintMat);
    rearCowl.position.set(-0.38, 0.48, 0);
    rearCowl.castShadow = true;
    sc.add(rearCowl);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.10, 0.32), trimMat);
    seat.position.set(-0.28, 0.70, 0);
    sc.add(seat);

    // Front apron & steering stem + mirrors
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 0.36), paintMat);
    apron.position.set(0.46, 0.58, 0);
    apron.rotation.z = -0.18;
    apron.castShadow = true;
    sc.add(apron);

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 8), trimMat);
    handlebar.rotation.x = Math.PI / 2;
    handlebar.position.set(0.38, 0.96, 0);
    sc.add(handlebar);

    const headlamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, 0.16), this.materials.carHeadlight);
    headlamp.position.set(0.47, 0.94, 0);
    sc.add(headlamp);

    return sc;
  }
}

import * as THREE from 'three';
import { tagSemantic, createBoxGeo, createCylinderGeo, mergeGroupByMaterial } from '../assets/AssetUtils.js';

function floorLabel(n) {
  if (n === 0) return 'Ground Floor · Parking';
  if (n <= 3) return `${['', '1st', '2nd', '3rd'][n]} Floor · Rental`;
  return n === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
}

/**
 * Builds both vertical stair systems accurately from the PDF CAD geometry:
 * 1) Main Common Dog-Leg Staircase (Floors 1->2->3->4) in the North-West shaft.
 *    Plus the protective 4th Floor arrival balustrade (terminating before 5F Home Theater).
 * 2) Private Internal Duplex U-Staircase (Floor 4 <-> Floor 5) with double-height atrium void.
 */
export class StaircaseBuilder {
  constructor(coords, materials, lighting) {
    this.coords = coords;
    this.materials = materials;
    this.lighting = lighting;
  }

  build(floorData, defaults) {
    const group = new THREE.Group();
    group.name = `Floor_${floorData.floorNumber}_Staircases`;

    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const floorHM = this.coords.lenM(floorData.heightFt);

    const flLabel = floorLabel(floorData.floorNumber);

    // On Floor 4, Main Staircase arrives FROM Floor 3, so add protective railing around the 3F->4F slab void!
    if (floorData.floorNumber === 4) {
      this._buildFloor4MainStairArrivalGuard(group, elevM);
    }

    for (const st of floorData.staircases || []) {
      const sGroup = new THREE.Group();
      if (st.kind === 'main_dogleg') {
        this._buildMainDogleg(sGroup, st, elevM, floorHM);
        tagSemantic(sGroup, {
          name: 'Main Common Dog-Leg Staircase',
          category: 'Circulation',
          floor: flLabel,
          room: 'North-West Stairwell',
          description: 'Teak tread dog-leg staircase linking Rental Floors 1–3 to Floor 4',
          priority: 2.5
        });
      } else if (st.kind === 'duplex_u') {
        this._buildDuplexU(sGroup, st, elevM, floorHM);
        tagSemantic(sGroup, {
          name: 'Private Duplex U-Staircase',
          category: 'Circulation',
          floor: flLabel,
          room: 'Double-Height Atrium',
          description: 'Open-riser teak and champagne-brass U-stair linking 4th and 5th Floors',
          priority: 2.5
        });
      }
      group.add(sGroup);
    }

    mergeGroupByMaterial(group);
    return group;
  }

  _buildMainDogleg(group, st, elevM, floorHM) {
    // Flight 1 (Westward / UP): X = 25.862..28.862 (3'-0"), Y = 28.20..34.868 (9 risers)
    // Half landing: X = 25.862..32.365, Y = 34.868..37.868 at elevM + floorHM * 0.5
    // Flight 2 (Eastward / UP): X = 29.365..32.365 (3'-0"), Y = 34.868..28.20 (9 risers)
    const risersPerFlight = 9;
    const riserH = (floorHM * 0.5) / risersPerFlight;
    const halfY = elevM + floorHM * 0.5;
    const flightW = this.coords.lenM(st.flightWidthFt);
    const yStartFt = st.y1;
    const yLandFt = st.halfLandingY1;
    const treadDepthM = Math.abs(this.coords.toWorldZ(yLandFt) - this.coords.toWorldZ(yStartFt)) / risersPerFlight;

    // Flight 1 (South flight rising toward West)
    const f1X = this.coords.toWorldX(st.x1 + st.flightWidthFt * 0.5);
    const zStart = this.coords.toWorldZ(yStartFt);
    const zLand = this.coords.toWorldZ(yLandFt);
    for (let i = 0; i < risersPerFlight; i++) {
      const z = zStart - (i + 0.5) * treadDepthM;
      const y = elevM + (i + 1) * riserH;
      this._addStep(group, f1X, y, z, flightW, treadDepthM, riserH, true);
    }
    this._addSlopedWaistSoffitZ(group, f1X, elevM, zStart, halfY, zLand, flightW * 0.96);
    this._addSlopedStringerAndRail(
      group,
      this.coords.toWorldX(st.x1 + st.flightWidthFt - 0.08),
      elevM, zStart,
      halfY, zLand,
      false
    );

    // Half-landing slab
    const landBox = this.coords.boxToWorld(st.x1, st.halfLandingY1, st.x2, st.halfLandingY2);
    const landMesh = new THREE.Mesh(
      createBoxGeo(landBox.widthM, 0.14, landBox.depthM),
      this.materials.marbleCrema
    );
    landMesh.position.set(landBox.cx, halfY - 0.07, landBox.cz);
    landMesh.castShadow = true;
    landMesh.receiveShadow = true;
    group.add(landMesh);

    // Continuous half-landing inner return guardrail connecting Flight 1 & Flight 2 handrails
    const xR1 = this.coords.toWorldX(st.x1 + st.flightWidthFt - 0.08);
    const xR2 = this.coords.toWorldX(st.x2 - st.flightWidthFt + 0.08);
    const connLen = Math.max(0.08, Math.abs(xR2 - xR1));
    const connRail = new THREE.Mesh(
      createBoxGeo(connLen + 0.04, 0.04, 0.04),
      this.materials.champagneMetal
    );
    connRail.position.set((xR1 + xR2) * 0.5, halfY + 0.92, zLand);
    group.add(connRail);

    // Flight 2 (North flight rising back East)
    const f2X = this.coords.toWorldX(st.x2 - st.flightWidthFt * 0.5);
    for (let i = 0; i < risersPerFlight; i++) {
      const z = zLand + (i + 0.5) * treadDepthM;
      const y = halfY + (i + 1) * riserH;
      this._addStep(group, f2X, y, z, flightW, treadDepthM, riserH, true);
    }
    this._addSlopedWaistSoffitZ(group, f2X, halfY, zLand, elevM + floorHM, zStart, flightW * 0.96);
    this._addSlopedStringerAndRail(
      group,
      this.coords.toWorldX(st.x2 - st.flightWidthFt + 0.08),
      halfY, zLand,
      elevM + floorHM, zStart,
      false
    );

    // Warm architectural stairwell half-landing sconce + virtual PointLight
    const sconceZ = this.coords.toWorldZ(st.halfLandingY2 - 0.18);
    const sconceY = halfY + 1.55;
    const sconce = new THREE.Mesh(
      createBoxGeo(0.28, 0.09, 0.055),
      this.materials.warmEmissive
    );
    sconce.position.set(landBox.cx, sconceY, sconceZ);
    group.add(sconce);

    if (this.lighting) {
      const pt = new THREE.PointLight(0xffdfb0, 0, 7.5, 1.5);
      pt.position.set(landBox.cx, halfY + 1.95, landBox.cz + 0.35);
      pt.userData = {
        baseIntensity: 0.72,
        roomType: 'staircase',
        floorNumber: Math.round(elevM / Math.max(2.9, floorHM))
      };
      group.add(pt);
      this.lighting.registerInteriorLight(pt);
    }
  }

  _buildFloor4MainStairArrivalGuard(group, elevM) {
    // Guards the 3F->4F main stairwell opening on Floor 4 along X = 25.862..29.365 at Y = 28.20 (since Flight 2 arrives at X=29.365..32.365)
    const railH = this.coords.lenM(3.5);
    const x1 = this.coords.toWorldX(25.862);
    const x2 = this.coords.toWorldX(29.365);
    const z = this.coords.toWorldZ(28.20);
    const len = Math.abs(x2 - x1);

    const glass = new THREE.Mesh(createBoxGeo(len, railH - 0.06, 0.025), this.materials.glassClear);
    glass.position.set((x1 + x2) * 0.5, elevM + (railH - 0.06) * 0.5, z);
    const topRail = new THREE.Mesh(createBoxGeo(len + 0.04, 0.045, 0.05), this.materials.champagneMetal);
    topRail.position.set((x1 + x2) * 0.5, elevM + railH - 0.02, z);
    group.add(glass, topRail);

    // Center divider rail between arriving flight and south flight
    const zLand = this.coords.toWorldZ(34.868);
    const xMid = this.coords.toWorldX(29.365);
    const dLen = Math.abs(zLand - z);
    const midGlass = new THREE.Mesh(createBoxGeo(0.025, railH - 0.06, dLen), this.materials.glassClear);
    midGlass.position.set(xMid, elevM + (railH - 0.06) * 0.5, (z + zLand) * 0.5);
    const midRail = new THREE.Mesh(createBoxGeo(0.05, 0.045, dLen), this.materials.champagneMetal);
    midRail.position.set(xMid, elevM + railH - 0.02, (z + zLand) * 0.5);
    group.add(midGlass, midRail);
  }

  _buildDuplexU(group, st, elevM, floorHM) {
    // 18 risers total across 3 runs:
    // Run 1 (Bottom/East, Y=12.371..15.371): X=9.497 -> 4.495 (6 risers going South/-X)
    // Corner Landing 1: X=1.493..4.495, Y=12.371..15.371 (elev = elevM + 6/18 * floorHM)
    // Run 2 (West middle, X=1.493..4.495): Y=15.371 -> 19.532 (6 risers going West/-Z)
    // Corner Landing 2: X=1.493..4.495, Y=19.532..22.532 (elev = elevM + 12/18 * floorHM)
    // Run 3 (Top/West, Y=19.532..22.532): X=4.495 -> 9.497 (6 risers going North/+X to 5F Lounge!)
    const totalRisers = 18;
    const riserH = floorHM / totalRisers;
    const flightW = this.coords.lenM(3.0);

    // Run 1: 6 steps from X=9.497 to X=4.495 (5.0' run -> 10" tread each)
    const run1Z = this.coords.toWorldZ((12.371 + 15.371) * 0.5);
    const run1Dx = (this.coords.toWorldX(4.495) - this.coords.toWorldX(9.497)) / 6;
    for (let i = 0; i < 6; i++) {
      const x = this.coords.toWorldX(9.497) + (i + 0.5) * run1Dx;
      const y = elevM + (i + 1) * riserH;
      this._addStep(group, x, y, run1Z, Math.abs(run1Dx), flightW, riserH, false, true);
    }
    this._addSlopedWaistSoffitX(
      group,
      this.coords.toWorldX(9.497), elevM,
      this.coords.toWorldX(4.495), elevM + 6 * riserH,
      run1Z, 0.24, this.materials.woodTeak
    );
    this._addSlopedStringerAndRailX(
      group,
      this.coords.toWorldX(9.497), elevM,
      this.coords.toWorldX(4.495), elevM + 6 * riserH,
      this.coords.toWorldZ(15.371 - 0.08)
    );

    // Corner Landing 1
    const yL1 = elevM + 6 * riserH;
    const l1 = this.coords.boxToWorld(1.493, 12.371, 4.495, 15.371);
    const l1Mesh = new THREE.Mesh(createBoxGeo(l1.widthM, 0.14, l1.depthM), this.materials.marbleCrema);
    l1Mesh.position.set(l1.cx, yL1 - 0.07, l1.cz);
    l1Mesh.castShadow = true;
    l1Mesh.receiveShadow = true;
    group.add(l1Mesh);

    // Run 2: 6 steps along West wall (X=1.493..4.495) from Y=15.371 to Y=19.532
    const run2X = this.coords.toWorldX((1.493 + 4.495) * 0.5);
    const run2Dz = (this.coords.toWorldZ(19.532) - this.coords.toWorldZ(15.371)) / 6;
    for (let i = 0; i < 6; i++) {
      const z = this.coords.toWorldZ(15.371) + (i + 0.5) * run2Dz;
      const y = yL1 + (i + 1) * riserH;
      this._addStep(group, run2X, y, z, flightW, Math.abs(run2Dz), riserH, true, true);
    }
    this._addSlopedWaistSoffitZ(
      group,
      run2X,
      yL1, this.coords.toWorldZ(15.371),
      yL1 + 6 * riserH, this.coords.toWorldZ(19.532),
      0.24, this.materials.woodTeak
    );
    this._addSlopedStringerAndRail(
      group,
      this.coords.toWorldX(4.495 - 0.08),
      yL1, this.coords.toWorldZ(15.371),
      yL1 + 6 * riserH, this.coords.toWorldZ(19.532),
      true
    );

    // Corner Landing 2
    const yL2 = elevM + 12 * riserH;
    const l2 = this.coords.boxToWorld(1.493, 19.532, 4.495, 22.532);
    const l2Mesh = new THREE.Mesh(createBoxGeo(l2.widthM, 0.14, l2.depthM), this.materials.marbleCrema);
    l2Mesh.position.set(l2.cx, yL2 - 0.07, l2.cz);
    l2Mesh.castShadow = true;
    l2Mesh.receiveShadow = true;
    group.add(l2Mesh);

    // Run 3: 6 steps from X=4.495 to X=9.497 arriving at Floor 5 elevation!
    const run3Z = this.coords.toWorldZ((19.532 + 22.532) * 0.5);
    const run3Dx = (this.coords.toWorldX(9.497) - this.coords.toWorldX(4.495)) / 6;
    for (let i = 0; i < 6; i++) {
      const x = this.coords.toWorldX(4.495) + (i + 0.5) * run3Dx;
      const y = yL2 + (i + 1) * riserH;
      this._addStep(group, x, y, run3Z, Math.abs(run3Dx), flightW, riserH, false, true);
    }
    this._addSlopedWaistSoffitX(
      group,
      this.coords.toWorldX(4.495), yL2,
      this.coords.toWorldX(9.497), elevM + floorHM,
      run3Z, 0.24, this.materials.woodTeak
    );
    this._addSlopedStringerAndRailX(
      group,
      this.coords.toWorldX(4.495), yL2,
      this.coords.toWorldX(9.497), elevM + floorHM,
      this.coords.toWorldZ(19.532 + 0.08)
    );

    // Warm architectural wall wash sconce + virtual PointLight for duplex stair well
    const wallX = this.coords.toWorldX(1.62);
    const wallZ = this.coords.toWorldZ(17.45);
    const sconce = new THREE.Mesh(createBoxGeo(0.055, 0.34, 0.12), this.materials.warmEmissive);
    sconce.position.set(wallX, yL1 + 1.35, wallZ);
    group.add(sconce);
    if (this.lighting) {
      const pt = new THREE.PointLight(0xffdfb0, 0, 8.0, 1.5);
      pt.position.set(this.coords.toWorldX(4.8), yL1 + 1.55, wallZ);
      pt.userData = { baseIntensity: 0.92, roomType: 'staircase', floorNumber: 4 };
      group.add(pt);
      this.lighting.registerInteriorLight(pt);
    }
  }

  _addSlopedWaistSoffitZ(group, x, y1, z1, y2, z2, widthM, mat = null) {
    const dz = z2 - z1;
    const dy = y2 - y1;
    const len = Math.hypot(dz, dy);
    const angle = Math.atan2(dy, dz);
    const soffit = new THREE.Mesh(
      createBoxGeo(widthM, 0.16, len),
      mat || this.materials.interiorWall
    );
    soffit.position.set(x, (y1 + y2) * 0.5 - 0.085, (z1 + z2) * 0.5);
    soffit.rotation.x = -angle;
    soffit.castShadow = true;
    soffit.receiveShadow = true;
    group.add(soffit);
  }

  _addSlopedWaistSoffitX(group, x1, y1, x2, y2, z, depthM, mat = null) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const soffit = new THREE.Mesh(
      createBoxGeo(len, 0.13, depthM),
      mat || this.materials.interiorWall
    );
    soffit.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5 - 0.10, z);
    soffit.rotation.z = angle;
    soffit.castShadow = true;
    soffit.receiveShadow = true;
    group.add(soffit);
  }

  _addStep(group, cx, topY, cz, wX, dZ, riserH, alongZ, ledGlow = false) {
    // Marble tread + warm oak riser/carriage
    const tread = new THREE.Mesh(
      createBoxGeo(wX, 0.045, dZ),
      this.materials.marbleCrema
    );
    tread.position.set(cx, topY - 0.0225, cz);
    tread.castShadow = true;
    tread.receiveShadow = true;
    group.add(tread);

    const riser = new THREE.Mesh(
      createBoxGeo(alongZ ? wX * 0.96 : 0.04, riserH - 0.04, alongZ ? 0.04 : dZ * 0.96),
      this.materials.woodTeak
    );
    riser.position.set(cx, topY - riserH * 0.5 - 0.02, cz);
    riser.castShadow = true;
    group.add(riser);

    if (ledGlow) {
      const strip = new THREE.Mesh(
        createBoxGeo(alongZ ? wX * 0.72 : 0.015, 0.01, alongZ ? 0.015 : dZ * 0.72),
        this.materials.warmEmissive
      );
      strip.position.set(cx, topY - 0.046, cz);
      group.add(strip);
    }
  }

  _addSlopedStringerAndRail(group, x, y1, z1, y2, z2, glassWell) {
    const dz = z2 - z1;
    const dy = y2 - y1;
    const len = Math.hypot(dz, dy);
    const angle = Math.atan2(dy, dz);

    // Champagne handrail
    const rail = new THREE.Mesh(
      createBoxGeo(0.04, 0.04, len),
      this.materials.champagneMetal
    );
    rail.position.set(x, (y1 + y2) * 0.5 + 0.92, (z1 + z2) * 0.5);
    rail.rotation.x = -angle;
    group.add(rail);

    // Baluster posts
    const posts = 4;
    const postGeo = createCylinderGeo(0.016, 0.016, 0.92, 8);
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const py = y1 + dy * t;
      const pz = z1 + dz * t;
      const post = new THREE.Mesh(postGeo, this.materials.champagneMetal);
      post.position.set(x, py + 0.46, pz);
      group.add(post);
    }

    if (glassWell) {
      const glass = new THREE.Mesh(
        createBoxGeo(0.02, 0.78, len),
        this.materials.glassClear
      );
      glass.position.set(x, (y1 + y2) * 0.5 + 0.48, (z1 + z2) * 0.5);
      glass.rotation.x = -angle;
      group.add(glass);
    }
  }

  _addSlopedStringerAndRailX(group, x1, y1, x2, y2, z) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    const rail = new THREE.Mesh(
      createBoxGeo(len, 0.04, 0.04),
      this.materials.champagneMetal
    );
    rail.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5 + 0.92, z);
    rail.rotation.z = angle;
    group.add(rail);

    const glass = new THREE.Mesh(
      createBoxGeo(len, 0.78, 0.02),
      this.materials.glassClear
    );
    glass.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5 + 0.48, z);
    glass.rotation.z = angle;
    group.add(glass);

    const postGeo = createCylinderGeo(0.016, 0.016, 0.92, 8);
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const post = new THREE.Mesh(postGeo, this.materials.champagneMetal);
      post.position.set(x1 + dx * t, y1 + dy * t + 0.46, z);
      group.add(post);
    }
  }
}

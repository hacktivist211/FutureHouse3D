import * as THREE from 'three';
import { createBoxGeo, createPlaneGeo } from '../assets/AssetUtils.js';

/**
 * Constructs a continuous Bengaluru residential streetscape & terrain environment:
 *   - 160 m × 160 m urban site parcels (no floating plane or green grid!)
 *   - Extended East-front asphalt residential street + cross-street junctions
 *   - Precast concrete footpaths on both sides, kerbs, driveway aprons, and stormwater drain grates
 *   - Irregular hero plot ground strictly preserving the PDF surveyed quadrilateral
 */
export class TerrainAndRoadBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
  }

  build(plotData) {
    const group = new THREE.Group();
    group.name = 'TerrainAndRoad';

    const eastEdgeZ = this.coords.toWorldZ(0); // front street boundary
    const westEdgeZ = this.coords.toWorldZ(40);
    const roadCenterZ = eastEdgeZ + 6.4;
    const roadWidth = 8.4;

    // 1. Extended Urban Neighborhood Base Ground
    const baseTerrain = new THREE.Mesh(
      createPlaneGeo(240, 240),
      new THREE.MeshStandardMaterial({ color: 0x6e6a60, roughness: 0.95 })
    );
    baseTerrain.rotation.x = -Math.PI / 2;
    baseTerrain.position.y = -0.20;
    baseTerrain.receiveShadow = true;
    group.add(baseTerrain);

    // 2. Surrounding Parcel Ground Pads (varied natural soil, paving, and lawn margins)
    // South Neighbor Parcel (-X)
    this._addParcelPad(group, -26, 0, -7.2, 16, 18, 'soil');
    this._addParcelPad(group, -15.5, -1, 14, 15, this.materials.drivewayPaver);
    // North Neighbor Parcel (+X)
    this._addParcelPad(group, 15.8, -0.5, 14.5, 16, this.materials.drivewayPaver);
    // Rear West Neighbor Parcels (-Z)
    this._addParcelPad(group, -9.5, westEdgeZ - 9.5, 16, 15, this.materials.soil);
    this._addParcelPad(group, 9.5, westEdgeZ - 9.5, 16, 15, this.materials.soil);
    // Across-street East Parcels (+Z)
    this._addParcelPad(group, -16, roadCenterZ + 13.5, 16, 15, this.materials.drivewayPaver);
    this._addParcelPad(group, 0, roadCenterZ + 13.5, 14, 15, this.materials.grass);
    this._addParcelPad(group, 16, roadCenterZ + 13.5, 16, 15, this.materials.drivewayPaver);

    // 3. Main East-Front Asphalt Road + Cross Streets at +/- 42 m
    const mainRoad = new THREE.Mesh(
      createBoxGeo(160, 0.14, roadWidth),
      this.materials.streetAsphalt
    );
    mainRoad.position.set(0, -0.15, roadCenterZ);
    mainRoad.receiveShadow = true;
    group.add(mainRoad);

    // Cross-streets at X = -44 and X = +44 so street corridor feels continuous from every angle
    const crossRoadGeo = createBoxGeo(8.2, 0.135, 140);
    for (const cx of [-44, 44]) {
      const crossRoad = new THREE.Mesh(crossRoadGeo, this.materials.streetAsphalt);
      crossRoad.position.set(cx, -0.155, 0);
      crossRoad.receiveShadow = true;
      group.add(crossRoad);
    }

    // Subtle faded center road markings instanced cleanly into 1 draw call
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xc5bfb3, roughness: 0.85 });
    const dashGeo = createBoxGeo(1.9, 0.008, 0.13);
    const dashPositions = [];
    for (let x = -38; x <= 38; x += 4.2) dashPositions.push(x);
    const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashPositions.length);
    dashInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    dashPositions.forEach((dx, idx) => {
      dummy.position.set(dx, -0.076, roadCenterZ);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      dashInst.setMatrixAt(idx, dummy.matrix);
    });
    dashInst.instanceMatrix.needsUpdate = true;
    group.add(dashInst);

    // 4. Concrete Footpaths, Raised Kerbs & Stormwater Drainage Grates on BOTH sides of Road
    const nearFootZ = eastEdgeZ + 1.1; // between plot (eastEdgeZ) and road edge (eastEdgeZ + 2.2)
    const farFootZ = roadCenterZ + roadWidth * 0.5 + 1.1;

    const footGeo = createBoxGeo(82, 0.18, 2.2);
    const kerbGeo = createBoxGeo(82, 0.21, 0.14);
    const grateGeo = createBoxGeo(0.75, 0.02, 0.42);
    const grateMatrices = [];
    for (const fz of [nearFootZ, farFootZ]) {
      const footpath = new THREE.Mesh(footGeo, this.materials.sidewalk);
      footpath.position.set(0, -0.09, fz);
      footpath.receiveShadow = true;
      footpath.castShadow = true;
      group.add(footpath);

      // Raised kerbstone edge facing road
      const isNear = fz === nearFootZ;
      const kerbZ = isNear ? fz + 1.06 : fz - 1.06;
      const kerb = new THREE.Mesh(kerbGeo, this.materials.slabConcrete);
      kerb.position.set(0, -0.07, kerbZ);
      kerb.receiveShadow = true;
      group.add(kerb);

      // Stormwater drain covers & cast-iron grates every 8 m along the road shoulder
      const drainZ = isNear ? kerbZ + 0.34 : kerbZ - 0.34;
      for (let x = -32; x <= 32; x += 8) {
        dummy.position.set(x, -0.075, drainZ);
        dummy.updateMatrix();
        grateMatrices.push(dummy.matrix.clone());
      }
    }
    const grateInst = new THREE.InstancedMesh(grateGeo, this.materials.matteBlackMetal, grateMatrices.length);
    grateMatrices.forEach((m, i) => grateInst.setMatrixAt(i, m));
    grateInst.instanceMatrix.needsUpdate = true;
    group.add(grateInst);

    // Sloped granite driveway ramp transitioning from road over kerb to Mr. Seshaiah's Main Gate
    const gateRampX = this.coords.toWorldX(15.8);
    const ramp = new THREE.Mesh(
      createBoxGeo(5.6, 0.16, 1.3),
      this.materials.drivewayPaver
    );
    ramp.position.set(gateRampX, -0.09, nearFootZ + 0.95);
    ramp.rotation.x = 0.08;
    ramp.receiveShadow = true;
    group.add(ramp);

    // 5. Irregular Plot Ground & Setback Surface (strictly preserving surveyed plot vertices!)
    const pts2D = plotData.verticesFt.map(([fx, fy]) => new THREE.Vector2(
      this.coords.toWorldX(fx),
      -this.coords.toWorldZ(fy)
    ));
    const plotShape = new THREE.Shape(pts2D);
    const plotGeo = new THREE.ExtrudeGeometry(plotShape, { depth: 0.22, bevelEnabled: false });
    plotGeo.rotateX(-Math.PI / 2);
    const plotMesh = new THREE.Mesh(plotGeo, this.materials.drivewayPaver);
    plotMesh.position.y = -0.18;
    plotMesh.receiveShadow = true;
    group.add(plotMesh);

    // Subtle brass survey outline right on plot perimeter
    const edgePts = [...plotData.verticesFt, plotData.verticesFt[0]].map(
      ([fx, fy]) => new THREE.Vector3(this.coords.toWorldX(fx), 0.045, this.coords.toWorldZ(fy))
    );
    const plotOutline = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(edgePts),
      new THREE.LineBasicMaterial({ color: 0xc8a979, transparent: true, opacity: 0.68 })
    );
    plotOutline.name = 'PlotBoundaryOutline';
    group.add(plotOutline);

    // Green setback planting strip along the flared South plot boundary (inside plot, outside building!)
    const southStrip = new THREE.Mesh(
      createBoxGeo(0.45, 0.06, 10.6),
      this.materials.soil
    );
    southStrip.position.set(this.coords.toWorldX(-1.35), 0.03, this.coords.toWorldZ(23.0));
    southStrip.rotation.y = -0.075;
    southStrip.receiveShadow = true;
    group.add(southStrip);

    return group;
  }

  _addParcelPad(group, cx, cz, w, d, matOrName) {
    const mat = typeof matOrName === 'string' ? this.materials[matOrName] : matOrName;
    const pad = new THREE.Mesh(createBoxGeo(w, 0.14, d), mat);
    pad.position.set(cx, -0.15, cz);
    pad.receiveShadow = true;
    group.add(pad);
  }
}

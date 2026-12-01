import * as THREE from 'three';
import { tagSemantic, createBoxGeo, createCylinderGeo, mergeGroupByMaterial } from '../assets/AssetUtils.js';

/**
 * Builds believable Bengaluru residential neighborhood context around the hero plot:
 *   - 9 varied nearby residential buildings (G+1 to G+3) with fade-isolated per-building materials
 *   - Distant urban street block silhouettes for horizon depth (also fade-isolated)
 *   - 6 Bengaluru LED streetlights casting real warm road illumination in Evening & Night modes
 *   - Non-obstructing street compound walls/gates preserved alongside roads & trees
 */
export class NeighborhoodBuilder {
  constructor(coords, materials, lighting) {
    this.coords = coords;
    this.materials = materials;
    this.lighting = lighting;
    this.streetLights = [];
    this.occludableBuildings = [];
  }

  build() {
    const group = new THREE.Group();
    group.name = 'BengaluruNeighborhood';
    this.occludableBuildings = [];

    const eastEdgeZ = this.coords.toWorldZ(0);
    const westEdgeZ = this.coords.toWorldZ(40);
    const roadCenterZ = eastEdgeZ + 6.4;

    // 1. Surrounding Multi-Story Residences (fade-isolated per building for OcclusionManager)
    const specs = [
      { id: 'nb_south_near', cx: -14.2, cz: 0.2, w: 9.6, d: 10.8, floors: 3, mat: 'neighborBeige', accent: 'woodTeak', gateSide: 'E', hasBalcony: true },
      { id: 'nb_north_near', cx: 14.2, cz: -0.4, w: 10.2, d: 11.4, floors: 4, mat: 'neighborSage', accent: 'champagneMetal', gateSide: 'E', hasBalcony: true },
      { id: 'nb_south_far', cx: -27.5, cz: -0.2, w: 10.5, d: 11.2, floors: 3, mat: 'neighborCream', accent: 'neighborTerracotta', gateSide: 'E', hasBalcony: false },
      { id: 'nb_north_far', cx: 28.0, cz: 0.4, w: 10.0, d: 10.6, floors: 2, mat: 'neighborTerracotta', accent: 'neighborCream', gateSide: 'E', hasBalcony: true },

      { id: 'nb_west_south', cx: -9.5, cz: westEdgeZ - 11.2, w: 11.5, d: 9.8, floors: 3, mat: 'neighborCream', accent: 'darkBronze', gateSide: 'W', hasBalcony: false },
      { id: 'nb_west_north', cx: 9.5, cz: westEdgeZ - 11.5, w: 11.0, d: 10.2, floors: 2, mat: 'neighborBeige', accent: 'woodTeak', gateSide: 'W', hasBalcony: true },

      { id: 'nb_east_south', cx: -15.5, cz: roadCenterZ + 13.5, w: 10.4, d: 9.8, floors: 2, mat: 'neighborCream', accent: 'woodTeak', gateSide: 'N_FACE', hasBalcony: true },
      { id: 'nb_east_mid', cx: 0.0, cz: roadCenterZ + 14.0, w: 9.6, d: 10.2, floors: 3, mat: 'neighborSage', accent: 'neighborBeige', gateSide: 'N_FACE', hasBalcony: true },
      { id: 'nb_east_north', cx: 16.0, cz: roadCenterZ + 13.4, w: 10.8, d: 9.6, floors: 4, mat: 'neighborBeige', accent: 'neighborTerracotta', gateSide: 'N_FACE', hasBalcony: true }
    ];

    for (const sp of specs) {
      const bGroup = this._buildContextBuilding(sp);
      group.add(bGroup);
      this._registerFadeRecord(sp.id, bGroup, sp.isDistant = false);
    }

    // 2. Distant Urban Horizon Silhouettes (individually fade-isolated so distant blocks never linger in close views)
    const distantBlocks = [
      [-32, -26, 12, 12, 10], [32, -26, 12, 11, 13], [-32, 24, 11, 9, 10],
      [32, 24, 12, 14, 11], [-60, 0, 14, 10, 16], [60, 0, 14, 13, 16],
      [-15, -42, 15, 11, 12], [16, -42, 14, 14, 12], [0, 44, 16, 10, 14]
    ];
    distantBlocks.forEach(([bx, bz, bw, bh, bd], idx) => {
      const dGroup = new THREE.Group();
      dGroup.name = `DistantBlock_${idx}`;
      const m = new THREE.Mesh(
        createBoxGeo(bw, bh, bd),
        this.materials.neighborCream
      );
      m.position.set(bx, bh * 0.5 - 0.2, bz);
      m.receiveShadow = true;
      dGroup.add(m);
      group.add(dGroup);
      this._registerFadeRecord(`distant_${idx}`, dGroup, true);
    });

    // 3. Neighboring Front Compound Walls (low 1.45 m context preserved alongside footpaths)
    this._buildNeighborCompounds(group, eastEdgeZ, roadCenterZ);

    // 4. Streetlights along East-front footpaths (always visible)
    const lampSpots = [
      [-22, eastEdgeZ + 1.85, 0],
      [-7.5, eastEdgeZ + 1.85, 0],
      [11.5, eastEdgeZ + 1.85, 0],
      [26, eastEdgeZ + 1.85, 0],
      [-14, roadCenterZ + 4.8, Math.PI],
      [15, roadCenterZ + 4.8, Math.PI]
    ];
    for (const [lx, lz, rot] of lampSpots) {
      group.add(this._buildStreetLight(lx, lz, rot));
    }

    return group;
  }

  getOccludableBuildings() {
    return this.occludableBuildings;
  }

  _registerFadeRecord(id, bGroup, isDistant) {
    const matMap = new Map();
    const mats = [];
    const meshes = [];
    const litWindowScales = new Map([
      [this.materials.neighborWindowLit, 1.0],
      [this.materials.neighborWindowLitSoft, 0.62],
      [this.materials.neighborWindowLitAmber, 0.92]
    ]);

    bGroup.traverse((obj) => {
      if (!obj.isMesh) return;
      meshes.push(obj);
      const src = obj.material;
      if (!src) return;
      let cloned = matMap.get(src);
      if (!cloned) {
        cloned = src.clone();
        cloned.userData = {
          baseOpacity: cloned.opacity ?? 1.0,
          wasTransparent: !!cloned.transparent,
          baseDepthWrite: cloned.depthWrite !== false
        };
        matMap.set(src, cloned);
        mats.push(cloned);
        const litScale = litWindowScales.get(src);
        if (litScale !== undefined) {
          this.lighting?.registerDynamicWindowMat?.(cloned, litScale);
        }
      }
      obj.material = cloned;
    });

    const box = new THREE.Box3().setFromObject(bGroup);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    this.occludableBuildings.push({
      id,
      group: bGroup,
      meshes,
      mats,
      box,
      center,
      radius: size.length() * 0.5,
      isDistant,
      opacity: 1.0,
      targetOpacity: 1.0,
      wasOccluding: false,
      clearFrames: 0
    });
  }

  _buildContextBuilding(sp) {
    const bg = new THREE.Group();
    bg.name = `Neighbor_${sp.id}`;
    const fh = 3.0;
    const totalH = sp.floors * fh;
    const wallMat = this.materials[sp.mat] || this.materials.neighborCream;
    const accMat = this.materials[sp.accent] || this.materials.darkBronze;

    const plinth = new THREE.Mesh(
      createBoxGeo(sp.w + 0.3, 0.45, sp.d + 0.3),
      this.materials.slabConcrete
    );
    plinth.position.set(sp.cx, 0.225, sp.cz);
    plinth.receiveShadow = true;
    bg.add(plinth);

    const body = new THREE.Mesh(
      createBoxGeo(sp.w, totalH, sp.d),
      wallMat
    );
    body.position.set(sp.cx, 0.45 + totalH * 0.5, sp.cz);
    body.castShadow = true;
    body.receiveShadow = true;
    bg.add(body);

    const parapetH = 0.95;
    const roofY = 0.45 + totalH;
    const parapet = new THREE.Mesh(
      createBoxGeo(sp.w + 0.12, parapetH, sp.d + 0.12),
      wallMat
    );
    parapet.position.set(sp.cx, roofY + parapetH * 0.5, sp.cz);
    parapet.castShadow = true;
    bg.add(parapet);

    const mumty = new THREE.Mesh(
      createBoxGeo(2.6, 2.3, 3.0),
      wallMat
    );
    mumty.position.set(sp.cx - sp.w * 0.25, roofY + 1.15, sp.cz - sp.d * 0.2);
    mumty.castShadow = true;
    bg.add(mumty);

    const tank = new THREE.Mesh(
      createCylinderGeo(0.65, 0.65, 1.3, 12),
      this.materials.matteBlackMetal
    );
    tank.position.set(sp.cx + sp.w * 0.22, roofY + 1.1, sp.cz + sp.d * 0.18);
    bg.add(tank);

    // Varied residential window states (dark, soft warm, cream-warm, amber-lit)
    const litPalette = [
      this.materials.neighborWindowLit,
      this.materials.neighborWindowLitSoft,
      this.materials.neighborWindowLitAmber
    ];
    const faceZ = sp.gateSide === 'N_FACE' ? sp.cz - sp.d * 0.5 - 0.04 : sp.cz + sp.d * 0.5 + 0.04;
    const ledgeGeo = createBoxGeo(sp.w + 0.24, 0.14, sp.d + 0.24);
    const frameGeo = createBoxGeo(1.55, 1.45, 0.10);
    const glassGeo = createBoxGeo(1.38, 1.28, 0.12);
    const balSlabGeo = createBoxGeo(sp.w * 0.48, 0.12, 1.05);
    const balRailGeo = createBoxGeo(sp.w * 0.48, 0.95, 0.05);

    for (let f = 0; f < sp.floors; f++) {
      const fy = 0.45 + f * fh;
      const ledge = new THREE.Mesh(ledgeGeo, accMat);
      ledge.position.set(sp.cx, fy + fh - 0.07, sp.cz);
      bg.add(ledge);

      for (let w = -1; w <= 1; w++) {
        const wx = sp.cx + w * (sp.w * 0.30);
        const seed = Math.abs(Math.round(sp.cx * 3 + f * 7 + w * 11));
        const isLit = (seed % 5) < 2; // roughly 40% warm lit occupancy, natural variation
        const winMat = isLit ? litPalette[seed % litPalette.length] : this.materials.neighborWindowDark;
        const winFrame = new THREE.Mesh(frameGeo, this.materials.darkBronze);
        winFrame.position.set(wx, fy + 1.55, faceZ);
        const winGlass = new THREE.Mesh(glassGeo, winMat);
        winGlass.position.set(wx, fy + 1.55, faceZ);
        bg.add(winFrame, winGlass);
      }

      if (sp.hasBalcony && f >= 1) {
        const balZ = sp.gateSide === 'N_FACE' ? faceZ - 0.52 : faceZ + 0.52;
        const slab = new THREE.Mesh(balSlabGeo, accMat);
        slab.position.set(sp.cx - sp.w * 0.12, fy + 0.06, balZ);
        slab.castShadow = true;
        const rail = new THREE.Mesh(balRailGeo, this.materials.glassClear);
        rail.position.set(sp.cx - sp.w * 0.12, fy + 0.56, sp.gateSide === 'N_FACE' ? balZ - 0.48 : balZ + 0.48);
        bg.add(slab, rail);
      }
    }

    mergeGroupByMaterial(bg);
    return bg;
  }

  _buildNeighborCompounds(group, eastEdgeZ, roadCenterZ) {
    const cWalls = [
      [-20.5, eastEdgeZ, 12.5],
      [14.2, eastEdgeZ, 12.5],
      [-15.5, roadCenterZ + 6.4, 12.5],
      [0.0, roadCenterZ + 6.4, 11.5],
      [16.0, roadCenterZ + 6.4, 12.5]
    ];
    const gateGeo = createBoxGeo(3.2, 1.50, 0.08);
    for (const [cx, cz, len] of cWalls) {
      const cw = new THREE.Mesh(
        createBoxGeo(len, 1.45, 0.20),
        this.materials.neighborCream
      );
      cw.position.set(cx, 0.725, cz);
      cw.castShadow = true;
      cw.receiveShadow = true;
      group.add(cw);

      const gate = new THREE.Mesh(gateGeo, this.materials.darkBronze);
      gate.position.set(cx + len * 0.22, 0.75, cz + 0.06);
      group.add(gate);
    }
  }

  _buildStreetLight(x, z, rotY) {
    const sl = new THREE.Group();
    const pole = new THREE.Mesh(
      createCylinderGeo(0.055, 0.085, 5.4, 8),
      this.materials.matteBlackMetal
    );
    pole.position.y = 2.7;
    pole.castShadow = true;

    const arm = new THREE.Mesh(
      createBoxGeo(0.06, 0.06, 1.25),
      this.materials.matteBlackMetal
    );
    arm.position.set(0, 5.32, 0.55);

    const head = new THREE.Mesh(
      createBoxGeo(0.24, 0.07, 0.46),
      this.materials.matteBlackMetal
    );
    head.position.set(0, 5.29, 1.10);

    const lens = new THREE.Mesh(
      createBoxGeo(0.18, 0.03, 0.36),
      this.materials.streetLampGlow
    );
    lens.position.set(0, 5.25, 1.10);

    const light = new THREE.PointLight(0xffd28f, 0, 14.5, 1.7);
    light.position.set(0, 5.05, 1.10);
    light.userData = { nightIntensity: 4.5, eveningIntensity: 2.2 };
    this.lighting.registerExteriorAccent(light);

    sl.add(pole, arm, head, lens, light);
    sl.position.set(x, -0.02, z);
    sl.rotation.y = rotY;
    tagSemantic(sl, {
      name: 'Bengaluru LED Streetlight',
      category: 'Streetscape',
      floor: 'Street',
      room: 'Neighborhood Road',
      description: 'Warm municipal LED street lamp illuminating pavement & carriageway',
      priority: 2.2
    });
    mergeGroupByMaterial(sl);
    return sl;
  }
}

import * as THREE from 'three';
import { tagSemantic, createBoxGeo, createCylinderGeo } from '../assets/AssetUtils.js';

/**
 * Builds the Terrace Roof Slab above Floor 5 (respecting 5F 1'-6" Home Theater setback),
 * Granite-Capped Terrace Parapets, Lift Overrun, Rooftop Pergola, Bengaluru Solar Water Heater,
 * AC Outdoor Condensers, Rainwater Downpipes, and Proposed Modern Minimalist Facade Accents
 * (teak soffits, stone cornice bands, travertine pier, champagne louvers, and warm wash lights).
 */
export class RoofBuilder {
  constructor(coords, materials, lighting) {
    this.coords = coords;
    this.materials = materials;
    this.lighting = lighting;
  }

  build(defaults) {
    const roofGroup = new THREE.Group();
    roofGroup.name = 'RoofAndTerrace';

    const roofElevFt = defaults.roofElevationFt ?? 61.5;
    const roofElevM = this.coords.toWorldY(roofElevFt);
    const slabThickM = this.coords.lenM(defaults.slabThicknessFt);
    const parapetH = this.coords.lenM(defaults.terraceParapetHeightFt);

    // 1. Main Terrace Roof Polygon (preserving 5F setback & Sit-Out opening)
    const roofPts = [
      [0.993, 0.0],
      [23.369, 0.0],
      [23.369, 12.207],
      [28.864, 12.207],
      [28.864, 23.033],
      [31.365, 23.033],
      [31.365, 38.368],
      [-2.158, 38.368],
      [-2.158, 28.027],
      [0.993, 28.027]
    ].map(([fx, fy]) => new THREE.Vector2(this.coords.toWorldX(fx), -this.coords.toWorldZ(fy)));

    const shape = new THREE.Shape(roofPts);
    const lb = this.coords.boxToWorld(
      defaults.liftShaft.innerX1Ft,
      defaults.liftShaft.innerY1Ft,
      defaults.liftShaft.innerX2Ft,
      defaults.liftShaft.innerY2Ft
    );
    const liftHole = new THREE.Path();
    liftHole.moveTo(lb.minX, -lb.maxZ);
    liftHole.lineTo(lb.maxX, -lb.maxZ);
    liftHole.lineTo(lb.maxX, -lb.minZ);
    liftHole.lineTo(lb.minX, -lb.minZ);
    liftHole.closePath();
    shape.holes.push(liftHole);

    const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: slabThickM, bevelEnabled: false });
    roofGeo.rotateX(-Math.PI / 2);
    const roofMesh = new THREE.Mesh(roofGeo, this.materials.exteriorPlaster);
    roofMesh.position.y = roofElevM - slabThickM;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    roofGroup.add(roofMesh);

    // Warm Terrace Deck Cooling Tile Overlay slightly recessed inside parapets
    const deckBox = this.coords.boxToWorld(2.0, 1.0, 22.4, 37.2);
    const deck = new THREE.Mesh(
      createBoxGeo(deckBox.widthM, 0.02, deckBox.depthM),
      this.materials.porcelainTile
    );
    deck.position.set(deckBox.cx, roofElevM + 0.01, deckBox.cz);
    deck.receiveShadow = true;
    tagSemantic(deck, {
      name: 'Cooling Terrace Deck',
      category: 'Room',
      floor: 'Terrace Roof',
      room: 'Open Roof Deck',
      description: 'Solar-reflective porcelain terrace flooring bordered by granite parapet',
      priority: 1
    });
    roofGroup.add(deck);

    // Architectural East Front Cantilevered Canopy with Warm Teakwood Soffit & Recessed Lights
    const eastSoffit = this.coords.boxToWorld(0.993, -1.35, 32.865, 0.5);
    const canopyCap = new THREE.Mesh(
      createBoxGeo(eastSoffit.widthM + 0.14, 0.10, eastSoffit.depthM + 0.08),
      this.materials.exteriorStone
    );
    canopyCap.position.set(eastSoffit.cx, roofElevM - 0.05, eastSoffit.cz);
    canopyCap.castShadow = true;
    roofGroup.add(canopyCap);

    const canopyTeak = new THREE.Mesh(
      createBoxGeo(eastSoffit.widthM - 0.10, 0.07, eastSoffit.depthM - 0.08),
      this.materials.woodTeak
    );
    canopyTeak.position.set(eastSoffit.cx, roofElevM - 0.135, eastSoffit.cz);
    canopyTeak.castShadow = true;
    roofGroup.add(canopyTeak);

    // Recessed warm soffit downlight pucks under top canopy
    const puckGeo = createCylinderGeo(0.055, 0.055, 0.015, 10);
    for (let i = 0; i < 6; i++) {
      const px = eastSoffit.minX + 0.65 + (i / 5) * (eastSoffit.widthM - 1.30);
      const puck = new THREE.Mesh(puckGeo, this.materials.warmEmissive);
      puck.position.set(px, roofElevM - 0.172, eastSoffit.cz + 0.12);
      roofGroup.add(puck);
    }

    // 2. Terrace Perimeter Parapet Walls + Dark Granite Coping Caps
    const parapetSegs = [
      [0.993, 0.0, 23.369, 0.5],
      [22.868, 0.5, 23.369, 12.207],
      [23.369, 12.207, 28.864, 12.707],
      [28.363, 12.707, 28.864, 23.033],
      [28.864, 22.532, 31.365, 23.033],
      [30.864, 23.033, 31.365, 38.368],
      [0.993, 37.868, 30.864, 38.368],
      [0.993, 0.5, 1.493, 37.868]
    ];
    for (const [x1, y1, x2, y2] of parapetSegs) {
      const b = this.coords.boxToWorld(x1, y1, x2, y2);
      const pMesh = new THREE.Mesh(
        createBoxGeo(b.widthM, parapetH, b.depthM),
        this.materials.exteriorPlaster
      );
      pMesh.position.set(b.cx, roofElevM + parapetH * 0.5, b.cz);
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      roofGroup.add(pMesh);

      const cap = new THREE.Mesh(
        createBoxGeo(b.widthM + 0.06, 0.055, b.depthM + 0.06),
        this.materials.darkGranite
      );
      cap.position.set(b.cx, roofElevM + parapetH + 0.027, b.cz);
      cap.castShadow = true;
      roofGroup.add(cap);
    }

    // 3. Rooftop Pergola over North-East Sit-Out Terrace Opening (X=23.2..30.6, Y=2.0..11.5)
    this._buildTerracePergola(roofGroup, roofElevM);

    // 4. Bengaluru Solar Water Heater Array on Rear West Terrace (X=6..12, Y=26..33)
    this._buildSolarHeater(roofGroup, roofElevM);

    // 5. Lift Overrun / Machine Room Enclosure above Roof
    const lo = this.coords.boxToWorld(
      defaults.liftShaft.outerX1Ft,
      defaults.liftShaft.outerY1Ft,
      defaults.liftShaft.outerX2Ft,
      defaults.liftShaft.outerY2Ft
    );
    const overrunH = 2.08;
    const overrun = new THREE.Mesh(
      createBoxGeo(lo.widthM, overrunH, lo.depthM),
      this.materials.exteriorStone
    );
    overrun.position.set(lo.cx, roofElevM + overrunH * 0.5, lo.cz);
    overrun.castShadow = true;
    overrun.receiveShadow = true;
    roofGroup.add(overrun);

    const overrunCap = new THREE.Mesh(
      createBoxGeo(lo.widthM + 0.30, 0.14, lo.depthM + 0.30),
      this.materials.darkBronze
    );
    overrunCap.position.set(lo.cx, roofElevM + overrunH + 0.07, lo.cz);
    overrunCap.castShadow = true;
    roofGroup.add(overrunCap);

    // Rooftop Concealed Overhead Water Tank behind Lift Overrun
    const tankBox = this.coords.boxToWorld(15.2, 24.5, 20.4, 29.8);
    const tankBase = new THREE.Mesh(
      createBoxGeo(tankBox.widthM, 1.35, tankBox.depthM),
      this.materials.exteriorPlaster
    );
    tankBase.position.set(tankBox.cx, roofElevM + 0.675, tankBox.cz);
    tankBase.castShadow = true;
    tankBase.receiveShadow = true;
    roofGroup.add(tankBase);

    const tankLid = new THREE.Mesh(
      createBoxGeo(tankBox.widthM + 0.12, 0.08, tankBox.depthM + 0.12),
      this.materials.darkGranite
    );
    tankLid.position.set(tankBox.cx, roofElevM + 1.39, tankBox.cz);
    tagSemantic(tankBase, {
      name: 'Concealed Overhead Water Tank',
      category: 'Utility',
      floor: 'Terrace Roof',
      room: 'Roof Utility',
      description: 'Gravity domestic water reservoir integrated behind lift overrun',
      priority: 2.2
    });
    roofGroup.add(tankLid);

    // 6. Exterior Architectural Facade Features
    const facadeGroup = this._buildProposedFacadeAccents(defaults);

    return { roofGroup, facadeGroup };
  }

  _buildTerracePergola(roofGroup, roofElevM) {
    const pgBox = this.coords.boxToWorld(23.5, 1.2, 31.2, 11.8);
    const postH = 2.55;
    const topY = roofElevM + postH;

    // 4 Corner steel columns
    const corners = [
      [pgBox.minX + 0.15, pgBox.minZ + 0.15],
      [pgBox.maxX - 0.15, pgBox.minZ + 0.15],
      [pgBox.maxX - 0.15, pgBox.maxZ - 0.15],
      [pgBox.minX + 0.15, pgBox.maxZ - 0.15]
    ];
    const colGeo = createBoxGeo(0.11, postH, 0.11);
    for (const [cx, cz] of corners) {
      const col = new THREE.Mesh(colGeo, this.materials.darkBronze);
      col.position.set(cx, roofElevM + postH * 0.5, cz);
      col.castShadow = true;
      roofGroup.add(col);
    }

    // Perimeter header beams
    const zBeamGeo = createBoxGeo(pgBox.widthM - 0.18, 0.13, 0.11);
    for (const zSide of [pgBox.minZ + 0.15, pgBox.maxZ - 0.15]) {
      const beam = new THREE.Mesh(zBeamGeo, this.materials.darkBronze);
      beam.position.set(pgBox.cx, topY, zSide);
      beam.castShadow = true;
      roofGroup.add(beam);
    }
    const xBeamGeo = createBoxGeo(0.11, 0.13, pgBox.depthM - 0.18);
    for (const xSide of [pgBox.minX + 0.15, pgBox.maxX - 0.15]) {
      const beam = new THREE.Mesh(xBeamGeo, this.materials.darkBronze);
      beam.position.set(xSide, topY, pgBox.cz);
      beam.castShadow = true;
      roofGroup.add(beam);
    }

    // Spaced Teakwood Shade Rafters (instanced into 1 draw call!)
    const numRafters = 11;
    const rafterInst = new THREE.InstancedMesh(
      createBoxGeo(0.06, 0.12, pgBox.depthM + 0.18),
      this.materials.woodTeak,
      numRafters
    );
    rafterInst.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < numRafters; i++) {
      const rx = pgBox.minX + 0.35 + (i / (numRafters - 1)) * (pgBox.widthM - 0.70);
      dummy.position.set(rx, topY + 0.04, pgBox.cz);
      dummy.updateMatrix();
      rafterInst.setMatrixAt(i, dummy.matrix);
    }
    rafterInst.instanceMatrix.needsUpdate = true;
    roofGroup.add(rafterInst);

    // Subtle warm linear cove strips under rooftop pergola beams + warm terrace ambient fill
    const coveStripGeo = createBoxGeo(pgBox.widthM - 0.55, 0.018, 0.028);
    for (const zBeam of [pgBox.minZ + 0.19, pgBox.maxZ - 0.19]) {
      const coveStrip = new THREE.Mesh(coveStripGeo, this.materials.warmEmissive);
      coveStrip.position.set(pgBox.cx, topY - 0.072, zBeam);
      roofGroup.add(coveStrip);
    }
    if (this.lighting) {
      const pergolaLight = new THREE.PointLight(0xffcf8b, 0, 8.5, 1.7);
      pergolaLight.position.set(pgBox.cx, topY - 0.18, pgBox.cz);
      pergolaLight.userData = { nightIntensity: 1.45, zone: 'roof', floorNumber: 5, priority: 1.6 };
      roofGroup.add(pergolaLight);
      this.lighting.registerExteriorAccent(pergolaLight);
    }
  }

  _buildSolarHeater(roofGroup, roofElevM) {
    const shPos = this.coords.boxToWorld(5.8, 29.0, 9.6, 33.4);
    const solar = new THREE.Group();
    solar.position.set(shPos.cx, roofElevM, shPos.cz);

    // Steel stand legs
    for (const lx of [-0.62, 0.62]) {
      for (const lz of [-0.45, 0.45]) {
        const leg = new THREE.Mesh(
          createBoxGeo(0.04, lz < 0 ? 0.92 : 0.48, 0.04),
          this.materials.darkBronze
        );
        leg.position.set(lx, lz < 0 ? 0.46 : 0.24, lz);
        solar.add(leg);
      }
    }

    // Horizontal insulated stainless hot water drum
    const drum = new THREE.Mesh(
      createCylinderGeo(0.24, 0.24, 1.56, 14),
      this.materials.metalChrome
    );
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, 1.05, -0.45);
    drum.castShadow = true;
    solar.add(drum);

    // Tilted vacuum-tube collector bed facing South-East sun
    const collector = new THREE.Mesh(
      createBoxGeo(1.48, 0.06, 1.25),
      new THREE.MeshPhysicalMaterial({ color: 0x16253b, metalness: 0.45, roughness: 0.15, clearcoat: 0.9 })
    );
    collector.position.set(0, 0.62, 0.12);
    collector.rotation.x = 0.44;
    collector.castShadow = true;
    solar.add(collector);
    tagSemantic(solar, {
      name: 'Solar Water Heater System',
      category: 'Utility',
      floor: 'Terrace Roof',
      room: 'West Terrace',
      description: 'Evacuated vacuum-tube solar thermal collector with insulated drum',
      priority: 2.6
    });

    roofGroup.add(solar);
  }

  _buildProposedFacadeAccents(defaults) {
    const fg = new THREE.Group();
    fg.name = 'ProposedExteriorFacade';

    const eastZ = this.coords.toWorldZ(0.0);
    const roofElevFt = defaults.roofElevationFt ?? 61.5;
    const baseFt = defaults.plinthHeightFt ?? 1.5;
    const floorH = defaults.floorToFloorHeightFt ?? 10.0;
    const numLevels = Math.round((roofElevFt - baseFt) / floorH);
    const topRoofY = this.coords.toWorldY(roofElevFt);
    const baseY = this.coords.toWorldY(baseFt);
    const totalH = topRoofY - baseY;

    // A) Left (South-East) Vertical Travertine & Dark Marble Feature Column
    const pierX = this.coords.toWorldX(2.4);
    const pier = new THREE.Mesh(
      createBoxGeo(0.92, totalH, 0.24),
      this.materials.exteriorStone
    );
    pier.position.set(pierX, baseY + totalH * 0.5, eastZ + 0.12);
    pier.castShadow = true;
    pier.receiveShadow = true;
    fg.add(pier);

    const inlay = new THREE.Mesh(
      createBoxGeo(0.24, totalH - 0.5, 0.05),
      this.materials.marbleDark
    );
    inlay.position.set(pierX + 0.14, baseY + totalH * 0.5, eastZ + 0.245);
    inlay.castShadow = true;
    fg.add(inlay);

    // Brass trim edge bordering the stone pier
    const brassStrip = new THREE.Mesh(
      createBoxGeo(0.03, totalH - 0.5, 0.04),
      this.materials.champagneMetal
    );
    brassStrip.position.set(pierX - 0.02, baseY + totalH * 0.5, eastZ + 0.245);
    fg.add(brassStrip);

    // B) Vertical Champagne Louver Screen along North-East staircase/corridor bay (Levels 1..5, keeping Ground entrance porch clear)
    const louverStartX = this.coords.toWorldX(29.0);
    const louverEndX = this.coords.toWorldX(32.5);
    const slats = 8;
    const southEdgeX = this.coords.toWorldX(0.993);
    const louverFH = this.coords.lenM(floorH - (defaults.slabThicknessFt ?? 0.5));
    const louverInst = new THREE.InstancedMesh(
      createBoxGeo(0.042, louverFH, 0.10),
      this.materials.champagneMetal,
      Math.max(1, (numLevels - 1) * slats)
    );
    louverInst.castShadow = true;
    const lDummy = new THREE.Object3D();
    let lIdx = 0;

    const slabBand = this.coords.boxToWorld(0.993, -0.45, 32.865, 0.05);
    const bandGeo = createBoxGeo(slabBand.widthM, 0.22, slabBand.depthM);
    const soffitGeo = createBoxGeo(slabBand.widthM - 0.08, 0.035, slabBand.depthM - 0.04);
    const dripGeo = createBoxGeo(slabBand.widthM + 0.02, 0.03, 0.03);
    const stripGeo = createBoxGeo(slabBand.widthM * 0.68, 0.022, 0.026);
    const sconceGeo = createBoxGeo(0.08, 0.22, 0.07);
    const acUnitGeo = createBoxGeo(0.28, 0.52, 0.72);
    const acGrilleGeo = createCylinderGeo(0.18, 0.18, 0.04, 12);

    for (let f = 0; f < numLevels; f++) {
      const fBot = this.coords.toWorldY(baseFt + f * floorH);
      const fH = louverFH;
      if (f >= 1) {
        for (let i = 0; i < slats; i++) {
          const sx = louverStartX + (i / (slats - 1)) * (louverEndX - louverStartX);
          lDummy.position.set(sx, fBot + fH * 0.5, eastZ + 0.12);
          lDummy.updateMatrix();
          louverInst.setMatrixAt(lIdx++, lDummy.matrix);
        }

        // C) Horizontal Stone Slab Fascia + Teakwood Under-Soffit + Bronze Drip Reveal (Levels 1..5 above stilt)
        const band = new THREE.Mesh(bandGeo, this.materials.exteriorStone);
        band.position.set(slabBand.cx, fBot - 0.11, slabBand.cz);
        band.castShadow = true;
        band.receiveShadow = true;
        fg.add(band);

        const soffitUnder = new THREE.Mesh(soffitGeo, this.materials.woodTeak);
        soffitUnder.position.set(slabBand.cx, fBot - 0.225, slabBand.cz);
        fg.add(soffitUnder);

        const dripChannel = new THREE.Mesh(dripGeo, this.materials.darkBronze);
        dripChannel.position.set(slabBand.cx, fBot - 0.21, eastZ + 0.14);
        fg.add(dripChannel);

        // Exposed recessed linear LED cove strip cleanly mounted under the timber soffit
        const strip = new THREE.Mesh(stripGeo, this.materials.warmEmissive);
        strip.position.set(this.coords.toWorldX(17.5), fBot - 0.248, eastZ + 0.02);
        fg.add(strip);
      }

      // Architectural sconce on stone pier per floor
      const sconce = new THREE.Mesh(sconceGeo, this.materials.darkBronze);
      sconce.position.set(pierX + 0.14, fBot + 1.55, eastZ + 0.27);
      fg.add(sconce);

      const sconceLens = new THREE.Mesh(createBoxGeo(0.055, 0.16, 0.02), this.materials.warmEmissive);
      sconceLens.position.set(pierX + 0.14, fBot + 1.55, eastZ + 0.305);
      fg.add(sconceLens);

      // Night wall-wash lights positioned close to the actual soffit & stone pier surfaces
      const wash = new THREE.PointLight(0xffcf8a, 0, 7.8, 1.5);
      wash.position.set(this.coords.toWorldX(17.5), fBot + fH - 0.34, eastZ + 0.30);
      wash.userData = { nightIntensity: 2.15, zone: `facade_${f}`, floorNumber: f, priority: 1.65 };
      fg.add(wash);
      this.lighting.registerExteriorAccent(wash);

      const pierWash = new THREE.PointLight(0xffcb85, 0, 5.5, 1.7);
      pierWash.position.set(pierX + 0.14, fBot + 1.58, eastZ + 0.42);
      pierWash.userData = { nightIntensity: 1.35, zone: `pier_${f}`, floorNumber: f, priority: 1.25 };
      fg.add(pierWash);
      this.lighting.registerExteriorAccent(pierWash);

      // Discreet dark matte AC outdoor condenser neatly mounted along South utility setback wall (Floors 1..4)
      if (f >= 1 && f <= 4) {
        const acUnit = new THREE.Mesh(acUnitGeo, this.materials.darkBronze);
        acUnit.position.set(southEdgeX - 0.15, fBot + 1.15, this.coords.toWorldZ(25.5));
        acUnit.castShadow = true;
        fg.add(acUnit);

        const acGrille = new THREE.Mesh(acGrilleGeo, this.materials.darkFrame || this.materials.darkGranite);
        acGrille.rotation.z = Math.PI / 2;
        acGrille.position.set(southEdgeX - 0.29, fBot + 1.15, this.coords.toWorldZ(25.5));
        fg.add(acGrille);
      }
    }
    louverInst.instanceMatrix.needsUpdate = true;
    fg.add(louverInst);

    // D) Sleek Rainwater Downpipes tucked neatly at North-West & South-West corners
    const pipePositions = [
      [this.coords.toWorldX(1.15), this.coords.toWorldZ(27.5)],
      [this.coords.toWorldX(32.6), this.coords.toWorldZ(38.1)]
    ];
    const pipeGeo = createCylinderGeo(0.042, 0.042, totalH, 10);
    for (const [px, pz] of pipePositions) {
      const pipe = new THREE.Mesh(pipeGeo, this.materials.darkBronze);
      pipe.position.set(px, baseY + totalH * 0.5, pz);
      fg.add(pipe);
    }

    return fg;
  }
}

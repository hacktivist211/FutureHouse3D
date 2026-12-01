import * as THREE from 'three';
import { tagSemantic, createBoxGeo, createCylinderGeo, mergeGroupByMaterial } from '../assets/AssetUtils.js';

function floorLabel(n) {
  if (n === 0) return 'Ground Floor · Parking';
  if (n <= 3) return `${['', '1st', '2nd', '3rd'][n]} Floor · Rental`;
  return n === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
}

/**
 * Builds deep architectural UPVC/aluminum sliding & casement windows, ventilated louvers,
 * projecting granite exterior drip sills, stepped dual-plane glazing sashes, champagne latch accents,
 * and tailored linen side-drapes mounted on the interior side — respecting Cutaway slicing.
 */
export class WindowBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
  }

  build(floorData, openingRecords, defaults) {
    const group = new THREE.Group();
    group.name = `Floor_${floorData.floorNumber}_Windows`;
    const upperParts = [];
    const exteriorWindowRecords = [];

    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const cutH = this.coords.lenM(defaults.cutawayHeightFt);

    for (const op of openingRecords) {
      if (!['W', 'W1', 'KW', 'W2', 'V', 'V_LOUVER'].includes(op.type)) continue;

      const sM = op.isHoriz ? this.coords.toWorldX(op.startFt) : this.coords.toWorldZ(op.startFt);
      const eM = op.isHoriz ? this.coords.toWorldX(op.endFt) : this.coords.toWorldZ(op.endFt);
      const winW = Math.abs(eM - sM);
      const sillM = this.coords.lenM(op.sillFt);
      const headM = this.coords.lenM(op.headFt);
      const winH = headM - sillM;
      const centerAlong = (sM + eM) * 0.5;
      const frameDepth = op.thickM + 0.018;
      const isUpperOnly = sillM >= cutH - 0.02;

      const winUnit = new THREE.Group();
      const frameMat = this.materials.darkBronze;
      const isFrosted = op.type === 'V' || op.type === 'V_LOUVER';
      const glassMat = isFrosted ? this.materials.glassFrosted : (this.materials.glassWindow || this.materials.glassClear);

      // Outward/inward normal along wall thickness
      let outOffset = 0;
      if (op.extSide === 'E') outOffset = 0.028;
      else if (op.extSide === 'W') outOffset = -0.028;
      else if (op.extSide === 'N') outOffset = 0.028;
      else if (op.extSide === 'S') outOffset = -0.028;

      const ft = 0.044;

      // 1. Projecting Granite Exterior Window Sill (protects stucco from monsoon stains)
      const sillGeo = op.isHoriz
        ? createBoxGeo(winW + 0.08, 0.046, frameDepth + 0.075)
        : createBoxGeo(frameDepth + 0.075, 0.046, winW + 0.08);
      const sillBar = new THREE.Mesh(sillGeo, this.materials.darkGranite);
      sillBar.position.set(
        (op.isHoriz ? centerAlong : op.fixedCenterM) + (op.isHoriz ? 0 : outOffset * 0.7),
        elevM + sillM + 0.023,
        (op.isHoriz ? op.fixedCenterM : centerAlong) + (op.isHoriz ? outOffset * 0.7 : 0)
      );
      sillBar.castShadow = true;
      sillBar.receiveShadow = true;
      winUnit.add(sillBar);
      if (isUpperOnly) upperParts.push(sillBar);

      // 2. Crisp Upper Perimeter Hood / Frame Bar
      const headBar = new THREE.Mesh(
        op.isHoriz
          ? createBoxGeo(winW + 0.03, ft, frameDepth + 0.025)
          : createBoxGeo(frameDepth + 0.025, ft, winW + 0.03),
        frameMat
      );
      headBar.position.set(
        (op.isHoriz ? centerAlong : op.fixedCenterM) + (op.isHoriz ? 0 : outOffset * 0.2),
        elevM + headM - ft * 0.5,
        (op.isHoriz ? op.fixedCenterM : centerAlong) + (op.isHoriz ? outOffset * 0.2 : 0)
      );
      headBar.castShadow = true;
      winUnit.add(headBar);
      upperParts.push(headBar);

      // 3. Stepped Sliding Sashes + Glazing + Outer Jambs split at Cutaway height
      const slices = (sillM < cutH && headM > cutH)
        ? [{ y1: sillM, y2: cutH, upper: false }, { y1: cutH, y2: headM, upper: true }]
        : [{ y1: sillM, y2: headM, upper: sillM >= cutH - 0.02 }];

      const numPanes = winW > 1.35 ? 3 : (winW > 0.75 ? 2 : 1);
      const paneW = (winW - ft * 2) / numPanes;

      for (const sl of slices) {
        const sh = sl.y2 - sl.y1;
        if (sh < 0.02) continue;

        // Stepped sash planes so glass breaks reflections cleanly from exterior camera
        for (let p = 0; p < numPanes; p++) {
          const paneCenter = -winW * 0.5 + ft + (p + 0.5) * paneW;
          const trackDepthOffset = (p % 2 === 0 ? -0.016 : 0.016);

          const gGeo = op.isHoriz
            ? createBoxGeo(paneW + 0.012, sh - 0.02, 0.014)
            : createBoxGeo(0.014, sh - 0.02, paneW + 0.012);
          const glass = new THREE.Mesh(gGeo, glassMat);
          glass.position.set(
            (op.isHoriz ? centerAlong + paneCenter : op.fixedCenterM + trackDepthOffset),
            elevM + sl.y1 + sh * 0.5,
            (op.isHoriz ? op.fixedCenterM + trackDepthOffset : centerAlong + paneCenter)
          );
          winUnit.add(glass);
          if (sl.upper) upperParts.push(glass);

          // Slim inner sash stiles
          const railW = 0.026;
          for (const side of [-1, 1]) {
            const stGeo = op.isHoriz
              ? createBoxGeo(railW, sh, 0.032)
              : createBoxGeo(0.032, sh, railW);
            const stile = new THREE.Mesh(stGeo, frameMat);
            stile.position.set(
              op.isHoriz ? centerAlong + paneCenter + side * (paneW * 0.5 - railW * 0.4) : op.fixedCenterM + trackDepthOffset,
              elevM + sl.y1 + sh * 0.5,
              op.isHoriz ? op.fixedCenterM + trackDepthOffset : centerAlong + paneCenter + side * (paneW * 0.5 - railW * 0.4)
            );
            stile.castShadow = true;
            winUnit.add(stile);
            if (sl.upper) upperParts.push(stile);
          }
        }

        // Exterior deep outer box jambs
        for (const side of [-1, 1]) {
          const off = side * (winW * 0.5 - ft * 0.5);
          const mGeo = op.isHoriz
            ? createBoxGeo(ft, sh, frameDepth)
            : createBoxGeo(frameDepth, sh, ft);
          const mull = new THREE.Mesh(mGeo, frameMat);
          mull.position.set(
            op.isHoriz ? centerAlong + off : op.fixedCenterM,
            elevM + sl.y1 + sh * 0.5,
            op.isHoriz ? op.fixedCenterM : centerAlong + off
          );
          mull.castShadow = true;
          winUnit.add(mull);
          if (sl.upper) upperParts.push(mull);
        }

        // Tailored pleated linen side-drapes inside living/bedroom windows
        const hasCurtains = ['W', 'W1', 'W2'].includes(op.type) && winW >= 0.85 && outOffset !== 0;
        if (hasCurtains) {
          const inShift = -Math.sign(outOffset) * (op.thickM * 0.5 + 0.055);
          const drapeW = Math.min(0.28, winW * 0.21);
          for (const side of [-1, 1]) {
            const drOff = side * (winW * 0.5 - drapeW * 0.52);
            const dGeo = op.isHoriz
              ? createBoxGeo(drapeW, sh, 0.045)
              : createBoxGeo(0.045, sh, drapeW);
            const drape = new THREE.Mesh(dGeo, this.materials.curtainLinen || this.materials.bedFabric);
            drape.position.set(
              (op.isHoriz ? centerAlong + drOff : op.fixedCenterM + inShift),
              elevM + sl.y1 + sh * 0.5,
              (op.isHoriz ? op.fixedCenterM + inShift : centerAlong + drOff)
            );
            drape.castShadow = true;
            winUnit.add(drape);
            if (sl.upper) upperParts.push(drape);
          }
        }
      }

      // Curtain rod on upper interior trim for draped windows
      if (['W', 'W1', 'W2'].includes(op.type) && winW >= 0.85 && outOffset !== 0) {
        const inShift = -Math.sign(outOffset) * (op.thickM * 0.5 + 0.055);
        const rodGeo = createCylinderGeo(0.012, 0.012, winW + 0.14, 8);
        const rod = new THREE.Mesh(rodGeo, this.materials.champagneMetal);
        if (op.isHoriz) rod.rotation.z = Math.PI / 2;
        else rod.rotation.x = Math.PI / 2;
        rod.position.set(
          op.isHoriz ? centerAlong : op.fixedCenterM + inShift,
          elevM + headM + 0.03,
          op.isHoriz ? op.fixedCenterM + inShift : centerAlong
        );
        winUnit.add(rod);
        upperParts.push(rod);
      }

      // 4. Ventilator Horizontal Glass/Champagne Louvers
      if (op.type === 'V_LOUVER' || op.type === 'V') {
        const blades = 5;
        for (let b = 1; b < blades; b++) {
          const by = sillM + (b / blades) * winH;
          const bGeo = op.isHoriz
            ? createBoxGeo(winW - 0.08, 0.018, 0.085)
            : createBoxGeo(0.085, 0.018, winW - 0.08);
          const blade = new THREE.Mesh(bGeo, this.materials.champagneMetal);
          blade.position.set(
            op.isHoriz ? centerAlong : op.fixedCenterM,
            elevM + by,
            op.isHoriz ? op.fixedCenterM : centerAlong
          );
          if (op.isHoriz) blade.rotation.x = 0.45;
          else blade.rotation.z = 0.45;
          winUnit.add(blade);
          if (by >= cutH) upperParts.push(blade);
        }
      }

      group.add(winUnit);
      tagSemantic(winUnit, {
        name: isFrosted
          ? 'Bathroom Ventilator Louvers'
          : (op.type === 'KW' ? 'Kitchen Casement Window' : 'Sliding Glass Window'),
        category: 'Window',
        floor: floorLabel(floorData.floorNumber),
        room: op.extSide ? `${op.extSide} Elevation` : 'Exterior Wall',
        description: isFrosted
          ? 'Frosted glass louvers in dark bronze frame with granite sill'
          : 'Dark-bronze slim UPVC/aluminum glazing with linen drapes',
        priority: 2.5
      });
      if (op.extSide) {
        exteriorWindowRecords.push({
          side: op.extSide,
          wallId: op.wallId,
          meshes: [winUnit]
        });
      }
    }

    mergeGroupByMaterial(group, {
      upperParts,
      exteriorRecords: exteriorWindowRecords
    });
    return { windowGroup: group, upperParts, exteriorWindowRecords };
  }
}

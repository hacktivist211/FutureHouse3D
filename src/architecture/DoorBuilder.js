import * as THREE from 'three';
import { tagSemantic, createBoxGeo, mergeGroupByMaterial } from '../assets/AssetUtils.js';

function floorLabel(n) {
  if (n === 0) return 'Ground Floor · Parking';
  if (n <= 3) return `${['', '1st', '2nd', '3rd'][n]} Floor · Rental`;
  return n === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
}

/**
 * Builds high-craft architectural doors inside real WallBuilder openings:
 * - Chamfered wood architrave casing trim on both faces
 * - Granite/brass floor threshold sill
 * - Multi-panel or champagne brass inlay door leaf pivoted gently ajar for Walkthrough clarity
 * - Brushed metallic lever handles and rose plates on both faces
 */
export class DoorBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
    this.doorRecords = [];
  }

  build(floorData, openingRecords, defaults) {
    const group = new THREE.Group();
    group.name = `Floor_${floorData.floorNumber}_Doors`;
    const upperParts = [];
    const exteriorDoorRecords = [];
    const floorDoorRecords = [];

    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const cutH = this.coords.lenM(defaults.cutawayHeightFt);

    for (const op of openingRecords) {
      if (!['MD', 'MD_ENTRY', 'D', 'D1'].includes(op.type)) continue;
      const doorUnit = new THREE.Group();

      const sM = op.isHoriz ? this.coords.toWorldX(op.startFt) : this.coords.toWorldZ(op.startFt);
      const eM = op.isHoriz ? this.coords.toWorldX(op.endFt) : this.coords.toWorldZ(op.endFt);
      const openW = Math.abs(eM - sM);
      const openH = this.coords.lenM(op.headFt - op.sillFt);
      const centerAlong = (sM + eM) * 0.5;
      const frameThick = 0.048;
      const frameDepth = op.thickM + 0.032;

      const isMain = op.type === 'MD' || op.type === 'MD_ENTRY';
      const isBath = op.type === 'D1';
      const frameMat = isMain ? this.materials.woodTeak : this.materials.woodOak;
      const leafMat = isMain
        ? this.materials.woodTeak
        : (isBath ? this.materials.cabinetTaupe : this.materials.woodOak);

      // Granite floor threshold strip under main & bathroom doors
      if (isMain || isBath) {
        const threshGeo = op.isHoriz
          ? createBoxGeo(openW, 0.018, frameDepth + 0.02)
          : createBoxGeo(frameDepth + 0.02, 0.018, openW);
        const thresh = new THREE.Mesh(threshGeo, this.materials.darkGranite);
        thresh.position.set(
          op.isHoriz ? centerAlong : op.fixedCenterM,
          elevM + 0.009,
          op.isHoriz ? op.fixedCenterM : centerAlong
        );
        thresh.receiveShadow = true;
        doorUnit.add(thresh);
      }

      // Door jambs + Architrave trim flanges (split cleanly at cutH)
      const slices = openH > cutH
        ? [{ y1: 0, y2: cutH, upper: false }, { y1: cutH, y2: openH, upper: true }]
        : [{ y1: 0, y2: openH, upper: false }];

      for (const sl of slices) {
        const sh = sl.y2 - sl.y1;
        for (const side of [-1, 1]) {
          const offset = side * (openW * 0.5 - frameThick * 0.5);
          const jambGeo = op.isHoriz
            ? createBoxGeo(frameThick, sh, frameDepth)
            : createBoxGeo(frameDepth, sh, frameThick);
          const jamb = new THREE.Mesh(jambGeo, frameMat);
          jamb.position.set(
            op.isHoriz ? centerAlong + offset : op.fixedCenterM,
            elevM + sl.y1 + sh * 0.5,
            op.isHoriz ? op.fixedCenterM : centerAlong + offset
          );
          jamb.castShadow = true;
          jamb.receiveShadow = true;
          doorUnit.add(jamb);
          if (sl.upper) upperParts.push(jamb);

          // Proud architrave casing trim on both wall faces
          const archOffset = side * (openW * 0.5 + 0.012);
          const archGeo = op.isHoriz
            ? createBoxGeo(0.065, sh, frameDepth + 0.022)
            : createBoxGeo(frameDepth + 0.022, sh, 0.065);
          const arch = new THREE.Mesh(archGeo, frameMat);
          arch.position.set(
            op.isHoriz ? centerAlong + archOffset : op.fixedCenterM,
            elevM + sl.y1 + sh * 0.5,
            op.isHoriz ? op.fixedCenterM : centerAlong + archOffset
          );
          doorUnit.add(arch);
          if (sl.upper) upperParts.push(arch);
        }
      }

      // Top transom header + architrave lintel
      const headGeo = op.isHoriz
        ? createBoxGeo(openW + 0.09, frameThick + 0.02, frameDepth + 0.02)
        : createBoxGeo(frameDepth + 0.02, frameThick + 0.02, openW + 0.09);
      const header = new THREE.Mesh(headGeo, frameMat);
      header.position.set(
        op.isHoriz ? centerAlong : op.fixedCenterM,
        elevM + openH - frameThick * 0.4,
        op.isHoriz ? op.fixedCenterM : centerAlong
      );
      doorUnit.add(header);
      upperParts.push(header);

      // Door Leaf (pivoted at hinge ~60 deg ajar)
      const leafW = openW - frameThick * 2 - 0.01;
      const leafThick = 0.044;
      const hingeAtMin = op.hinge !== 'max';
      const hingeAlong = op.isHoriz
        ? (hingeAtMin ? Math.min(sM, eM) + frameThick : Math.max(sM, eM) - frameThick)
        : (hingeAtMin ? Math.max(sM, eM) - frameThick : Math.min(sM, eM) + frameThick);

      const pivot = new THREE.Group();
      pivot.position.set(
        op.isHoriz ? hingeAlong : op.fixedCenterM,
        elevM,
        op.isHoriz ? op.fixedCenterM : hingeAlong
      );

      const dirSign = hingeAtMin ? 1 : -1;
      const closedAngle = 0.0;
      const openAngle = (op.isHoriz ? 1 : -1) * dirSign * (op.swing === 'out' ? -1.46 : 1.46);
      const defaultOpenRatio = 0.38;
      pivot.rotation.y = closedAngle + (openAngle - closedAngle) * defaultOpenRatio;

      for (const sl of slices) {
        const sh = sl.y2 - sl.y1 - (sl.upper ? 0.03 : 0);
        if (sh <= 0.02) continue;
        const leafX = op.isHoriz ? dirSign * leafW * 0.5 : 0;
        const leafZ = op.isHoriz ? 0 : -dirSign * leafW * 0.5;

        const lGeo = op.isHoriz
          ? createBoxGeo(leafW, sh, leafThick)
          : createBoxGeo(leafThick, sh, leafW);
        const leaf = new THREE.Mesh(lGeo, leafMat);
        leaf.position.set(leafX, sl.y1 + sh * 0.5, leafZ);
        leaf.castShadow = true;
        leaf.receiveShadow = true;
        pivot.add(leaf);
        if (sl.upper) upperParts.push(leaf);

        // Decorative brass vertical inlay on Main Entrance Doors / subtle recessed stile groove on interior doors
        const inlayMat = isMain ? this.materials.champagneMetal : this.materials.woodWalnut;
        const stripW = isMain ? 0.024 : 0.016;
        const stripGeo = op.isHoriz
          ? createBoxGeo(stripW, sh - 0.02, leafThick + 0.006)
          : createBoxGeo(leafThick + 0.006, sh - 0.02, stripW);
        const strip = new THREE.Mesh(stripGeo, inlayMat);
        const inlayOffset = dirSign * (leafW * (isMain ? 0.72 : 0.80));
        strip.position.set(
          op.isHoriz ? inlayOffset : 0,
          sl.y1 + sh * 0.5,
          op.isHoriz ? 0 : -inlayOffset
        );
        pivot.add(strip);
        if (sl.upper) upperParts.push(strip);
      }

      // Lever Handle + Backplate Escutcheon
      const handleMat = isMain ? this.materials.champagneMetal : this.materials.metalChrome;
      const handleDist = leafW - 0.10;
      const hx = op.isHoriz ? dirSign * handleDist : 0;
      const hz = op.isHoriz ? 0 : -dirSign * handleDist;

      const rose = new THREE.Mesh(createBoxGeo(0.05, 0.16, leafThick + 0.018), handleMat);
      rose.position.set(hx, 1.02, hz);
      if (!op.isHoriz) rose.rotation.y = Math.PI * 0.5;
      pivot.add(rose);

      const handle = new THREE.Mesh(createBoxGeo(0.13, 0.022, leafThick + 0.08), handleMat);
      handle.position.set(
        op.isHoriz ? hx - dirSign * 0.04 : hx,
        1.03,
        op.isHoriz ? hz : hz + dirSign * 0.04
      );
      if (!op.isHoriz) handle.rotation.y = Math.PI * 0.5;
      pivot.add(handle);

      // Merge geometries within this door leaf pivot only, then lock leaf from outer merging/batching
      mergeGroupByMaterial(pivot, { upperParts });
      pivot.traverse((o) => {
        if (o.isMesh) {
          o.userData.noMerge = true;
          o.userData.animated = true;
          o.userData.isDoorLeaf = true;
        }
      });

      const rec = {
        id: `${floorData.floorNumber}_${op.wallId}_${Math.round(op.startFt * 10)}`,
        floorNumber: floorData.floorNumber,
        wallId: op.wallId,
        type: op.type,
        isHoriz: op.isHoriz,
        cx: op.isHoriz ? centerAlong : op.fixedCenterM,
        cz: op.isHoriz ? op.fixedCenterM : centerAlong,
        elevM,
        widthM: openW,
        pivot,
        closedAngle,
        openAngle,
        defaultOpenRatio,
        openAmount: defaultOpenRatio,
        targetOpen: defaultOpenRatio
      };
      this.doorRecords.push(rec);
      floorDoorRecords.push(rec);

      doorUnit.add(pivot);
      tagSemantic(doorUnit, {
        name: isMain ? 'Main Entrance Teak Door' : (isBath ? 'Bathroom Flush Door' : 'Bedroom Timber Door'),
        category: 'Door',
        floor: floorLabel(floorData.floorNumber),
        room: isMain ? 'Main Entry' : (isBath ? 'Bathroom Access' : 'Interior Room'),
        description: isMain
          ? 'Teak veneered main entry door with brass inlay and stone threshold'
          : 'Engineered oak frame door with brushed metallic lever hardware',
        priority: 2.6
      });
      group.add(doorUnit);
      if (op.extSide) {
        exteriorDoorRecords.push({ side: op.extSide, wallId: op.wallId, meshes: [doorUnit] });
      }
    }

    mergeGroupByMaterial(group, {
      upperParts,
      exteriorRecords: exteriorDoorRecords
    });
    return { doorGroup: group, upperParts, exteriorDoorRecords, doorRecords: floorDoorRecords };
  }

  setTourClosedMode(closedMode) {
    for (const rec of this.doorRecords) {
      const r = closedMode ? 0.0 : rec.defaultOpenRatio;
      rec.targetOpen = r;
      rec.openAmount = r;
      rec.pivot.rotation.y = rec.closedAngle + (rec.openAngle - rec.closedAngle) * r;
    }
  }

  update(dt) {
    const rate = Math.min(1, dt * 6.5);
    for (const rec of this.doorRecords) {
      const d = rec.targetOpen - rec.openAmount;
      if (Math.abs(d) > 0.002) {
        rec.openAmount += d * rate;
      } else if (rec.openAmount !== rec.targetOpen) {
        rec.openAmount = rec.targetOpen;
      }
      rec.pivot.rotation.y = rec.closedAngle + (rec.openAngle - rec.closedAngle) * rec.openAmount;
    }
  }
}

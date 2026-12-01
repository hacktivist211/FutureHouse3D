import * as THREE from 'three';
import { tagSemantic, createBoxGeo, mergeGroupByMaterial } from '../assets/AssetUtils.js';

function floorLabel(n) {
  if (n === 0) return 'Ground Floor · Parking';
  if (n <= 3) return `${['', '1st', '2nd', '3rd'][n]} Floor · Rental`;
  return n === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
}

/**
 * Builds walls with REAL openings (left/right piers, sill spandrel, upper lintel)
 * and splits each wall vertically at `cutawayHeight` so Cutaway Mode slices walls cleanly
 * with capped tops and zero clipping-plane artifacts.
 *
 * Also tags each exterior wall with its outward cardinal face ('E', 'W', 'S', 'N')
 * so Dollhouse Mode automatically opens whichever exterior walls face the camera.
 */
export class WallBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
  }

  build(floorData, defaults) {
    const fullGroup = new THREE.Group();
    fullGroup.name = `Floor_${floorData.floorNumber}_Walls`;

    const upperParts = [];
    const exteriorWallRecords = []; // { meshList, side: 'E'|'W'|'S'|'N' }
    const openingRecords = []; // passed to DoorBuilder and WindowBuilder
    const intWallGroup = new THREE.Group();
    intWallGroup.name = `Floor_${floorData.floorNumber}_InteriorWalls`;
    tagSemantic(intWallGroup, {
      name: 'Interior Partition Wall',
      category: 'Structure',
      floor: floorLabel(floorData.floorNumber),
      room: 'Interior Layout',
      description: 'Warm ivory plaster partition wall',
      priority: 0.7
    });
    fullGroup.add(intWallGroup);

    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const fullWallHeightFt = floorData.heightFt - defaults.slabThicknessFt;
    const cutH = this.coords.lenM(defaults.cutawayHeightFt);

    for (const wall of floorData.walls) {
      const targetHeightFt = wall.heightFt ?? fullWallHeightFt;
      const wallHM = this.coords.lenM(targetHeightFt);
      const isHoriz = (wall.x2 - wall.x1) >= (wall.y2 - wall.y1);
      const spanStart = isHoriz ? wall.x1 : wall.y1;
      const spanEnd = isHoriz ? wall.x2 : wall.y2;
      const fixedMin = isHoriz ? wall.y1 : wall.x1;
      const fixedMax = isHoriz ? wall.y2 : wall.x2;
      const thickM = this.coords.lenM(fixedMax - fixedMin);
      const fixedCenterM = isHoriz
        ? this.coords.toWorldZ((fixedMin + fixedMax) * 0.5)
        : this.coords.toWorldX((fixedMin + fixedMax) * 0.5);

      // Sort openings along span
      const ops = [...(wall.openings || [])].sort((a, b) => a.startFt - b.startFt);

      // Classify exterior side for Dollhouse smart camera-facing opening
      let extSide = null;
      if (wall.isExterior) {
        if (isHoriz) {
          extSide = wall.y1 < 18 ? 'E' : 'W';
        } else {
          extSide = wall.x1 < 16 ? 'S' : 'N';
        }
      }

      // Compute sub-rectangles [sFt, eFt, yBotFt, yTopFt]
      const rects = [];
      let cursor = spanStart;

      for (const op of ops) {
        if (op.startFt > cursor + 0.005) {
          rects.push([cursor, op.startFt, 0, targetHeightFt]);
        }
        const sched = defaults.openingsSchedule[op.type] || defaults.openingsSchedule[op.type.replace('_ENTRY', '')] || {};
        const sillFt = op.sillFt ?? sched.sillFt ?? 0;
        const headFt = op.headFt ?? sched.headFt ?? 7.0;

        if (sillFt > 0.01) {
          rects.push([op.startFt, op.endFt, 0, sillFt]);
        }
        if (headFt < targetHeightFt - 0.01) {
          rects.push([op.startFt, op.endFt, headFt, targetHeightFt]);
        }

        // Record opening for DoorBuilder / WindowBuilder
        openingRecords.push({
          wallId: wall.id,
          isExterior: wall.isExterior,
          isHoriz,
          extSide,
          fixedMinFt: fixedMin,
          fixedMaxFt: fixedMax,
          thickM,
          fixedCenterM,
          sillFt,
          headFt,
          ...op
        });

        cursor = op.endFt;
      }

      if (cursor < spanEnd - 0.005) {
        rects.push([cursor, spanEnd, 0, targetHeightFt]);
      }

      const wallMeshesForDollhouse = [];

      // Create meshes split cleanly across cutH
      for (const [sFt, eFt, yBotFt, yTopFt] of rects) {
        const yBotM = this.coords.lenM(yBotFt);
        const yTopM = this.coords.lenM(yTopFt);
        const sM = isHoriz ? this.coords.toWorldX(sFt) : this.coords.toWorldZ(sFt);
        const eM = isHoriz ? this.coords.toWorldX(eFt) : this.coords.toWorldZ(eFt);
        const lenM = Math.abs(eM - sM);
        const centerAlongM = (sM + eM) * 0.5;
        if (lenM < 0.01) continue;

        if (wall.kind === 'railing') {
          this._buildBalconyRailing(fullGroup, isHoriz, centerAlongM, fixedCenterM, lenM, thickM, elevM, wallHM, wallMeshesForDollhouse);
          continue;
        }

        // Split [yBotM, yTopM] at cutH so Cutaway hides upperParts cleanly
        const slices = [];
        if (yBotM < cutH && yTopM > cutH) {
          slices.push({ y1: yBotM, y2: cutH, isUpper: false });
          slices.push({ y1: cutH, y2: yTopM, isUpper: true });
        } else {
          slices.push({ y1: yBotM, y2: yTopM, isUpper: yBotM >= cutH - 0.005 });
        }

        for (const sl of slices) {
          const hM = sl.y2 - sl.y1;
          if (hM < 0.01) continue;

          const geo = isHoriz
            ? createBoxGeo(lenM, hM, thickM)
            : createBoxGeo(thickM, hM, lenM);

          const useSingleIntMat = !wall.isExterior && sl.isUpper;
          const matOrArray = useSingleIntMat
            ? this.materials.interiorWall
            : this._wallMaterialArray(wall, isHoriz, extSide);
          const mesh = new THREE.Mesh(geo, matOrArray);
          mesh.position.set(
            isHoriz ? centerAlongM : fixedCenterM,
            elevM + sl.y1 + hM * 0.5,
            isHoriz ? fixedCenterM : centerAlongM
          );
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          if (!wall.isExterior && wall.kind !== 'parapet') {
            intWallGroup.add(mesh);
          } else {
            tagSemantic(mesh, {
              name: wall.kind === 'parapet'
                ? 'Roof Terrace Parapet Wall'
                : 'Exterior Architectural Wall',
              category: 'Structure',
              floor: floorLabel(floorData.floorNumber),
              room: extSide ? `${extSide} Facade` : 'Interior Layout',
              description: 'Textured plaster & travertine facade masonry',
              priority: 0.7
            });
            fullGroup.add(mesh);
          }

          if (sl.isUpper) {
            upperParts.push(mesh);
          }
          if (extSide) {
            wallMeshesForDollhouse.push(mesh);
          }
        }
      }

      if (extSide && wallMeshesForDollhouse.length > 0) {
        exteriorWallRecords.push({ side: extSide, meshes: wallMeshesForDollhouse, wallId: wall.id });
      }
    }

    mergeGroupByMaterial(fullGroup, { upperParts, exteriorRecords: exteriorWallRecords });
    return {
      wallGroup: fullGroup,
      upperParts,
      exteriorWallRecords,
      openingRecords
    };
  }

  _buildBalconyRailing(group, isHoriz, centerAlongM, fixedCenterM, lenM, thickM, elevM, totalHM, dollhouseList) {
    const curbH = 0.28; // 11" tiled/stone curb
    const glassH = totalHM - curbH - 0.04;

    const curbGeo = isHoriz
      ? createBoxGeo(lenM, curbH, thickM)
      : createBoxGeo(thickM, curbH, lenM);
    const curb = new THREE.Mesh(curbGeo, this.materials.exteriorStone);
    curb.position.set(
      isHoriz ? centerAlongM : fixedCenterM,
      elevM + curbH * 0.5,
      isHoriz ? fixedCenterM : centerAlongM
    );
    curb.castShadow = true;
    curb.receiveShadow = true;
    group.add(curb);

    const glassGeo = isHoriz
      ? createBoxGeo(lenM - 0.04, glassH, 0.025)
      : createBoxGeo(0.025, glassH, lenM - 0.04);
    const glass = new THREE.Mesh(glassGeo, this.materials.glassClear);
    glass.position.set(
      isHoriz ? centerAlongM : fixedCenterM,
      elevM + curbH + glassH * 0.5,
      isHoriz ? fixedCenterM : centerAlongM
    );
    group.add(glass);

    const railGeo = isHoriz
      ? createBoxGeo(lenM, 0.045, 0.06)
      : createBoxGeo(0.06, 0.045, lenM);
    const rail = new THREE.Mesh(railGeo, this.materials.champagneMetal);
    rail.position.set(
      isHoriz ? centerAlongM : fixedCenterM,
      elevM + curbH + glassH + 0.022,
      isHoriz ? fixedCenterM : centerAlongM
    );
    group.add(rail);

    dollhouseList.push(curb, glass, rail);
  }

  /**
   * Returns 6-face material array [ +x, -x, +y, -y, +z, -z ] so exterior faces get
   * limestone/stucco while interior room faces get warm ivory plaster, and top (+y) gets cut cap!
   */
  _wallMaterialArray(wall, isHoriz, extSide) {
    const intMat = wall.id.includes('ht_') || wall.id === '5f_ward_ht_div' || wall.id === '5f_lounge_top_r'
      ? this.materials.interiorWall
      : this.materials.interiorWall;
    const capMat = this.materials.wallCutCap;

    if (!wall.isExterior) {
      return [intMat, intMat, capMat, intMat, intMat, intMat];
    }

    // Proposed facade language: travertine stone on front/balcony accents, cream plaster elsewhere
    const extMat = (extSide === 'E' || wall.kind === 'parapet')
      ? this.materials.exteriorStone
      : this.materials.exteriorPlaster;

    if (extSide === 'E') {
      // Front East wall faces +Z outward, -Z inward
      return [extMat, extMat, capMat, intMat, extMat, intMat];
    }
    if (extSide === 'W') {
      // Rear West wall faces -Z outward, +Z inward
      return [extMat, extMat, capMat, intMat, intMat, extMat];
    }
    if (extSide === 'N') {
      // Right North wall faces +X outward, -X inward
      return [extMat, intMat, capMat, intMat, extMat, extMat];
    }
    // South wall faces -X outward, +X inward
    return [intMat, extMat, capMat, intMat, extMat, extMat];
  }
}

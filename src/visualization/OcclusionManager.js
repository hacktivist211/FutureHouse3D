import * as THREE from 'three';

/**
 * Adaptive Camera-Aware Neighbor Visibility & Obstruction Manager:
 * - Preserves the entire Bengaluru residential streetscape, trees, lights, roads, and footpaths.
 * - Detects whenever neighboring structures obstruct lines of sight between the camera and the
 *   Hero Residence (Raycaster 11-point grid + screen-space bounding-box overlap + camera proximity).
 * - Smoothly fades ONLY obstructing buildings with zero-flicker hysteresis while NEVER fading the main house.
 * - Supports Auto Focus (default ON), Neighborhood toggle, House Focus mode, and Floor Isolation priority.
 */
export class OcclusionManager {
  constructor(coords, floorsData) {
    this.coords = coords;
    this.floorsData = floorsData;
    this.buildings = []; // registered by NeighborhoodBuilder

    this.autoFocus = true;
    this.neighborhoodVisible = true;
    this.houseFocus = false;

    this._raycaster = new THREE.Raycaster();
    this._heroCenter = new THREE.Vector3();
    this._heroBox = new THREE.Box3();
    this._heroColumnBox = new THREE.Box3();
    this._tmpExpandBox = new THREE.Box3();
    this._samplePts = Array.from({ length: 15 }, () => new THREE.Vector3());
    this._tmpVec = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
    this._recDir = new THREE.Vector3();
    this._projCorners = Array.from({ length: 8 }, () => new THREE.Vector3());
    this._lastCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
    this._lastCamQuat = new THREE.Quaternion();
    this._lastEvalKey = '';
  }

  registerBuildings(records) {
    this.buildings = records || [];
  }

  _updateHeroBounds(selectedFloor, floorBundles, explodedEnabled = false) {
    // Anchor hero building volume accurately from surveyed PDF footprint
    const minX = this.coords.toWorldX(-1.5);
    const maxX = this.coords.toWorldX(32.8);
    const minZ = this.coords.toWorldZ(38.2);
    const maxZ = this.coords.toWorldZ(0.2);

    const botF = this.floorsData[0];
    const topF = this.floorsData[this.floorsData.length - 1];
    const groundY = this.coords.toWorldY(botF ? botF.elevationFt : 0);
    let minY = groundY;
    let maxY = this.coords.toWorldY(topF ? topF.elevationFt + topF.heightFt + 1.0 : 62.5);

    if (selectedFloor !== 'all' && selectedFloor !== 'none') {
      const nums = Array.isArray(selectedFloor)
        ? selectedFloor
        : (selectedFloor instanceof Set ? [...selectedFloor] : [selectedFloor]);
      if (nums.length > 0) {
        let lo = Infinity;
        let hi = -Infinity;
        for (const n of nums) {
          const f = this.floorsData.find((fl) => fl.floorNumber === n);
          if (!f) continue;
          let fy1 = this.coords.toWorldY(f.elevationFt);
          let fy2 = this.coords.toWorldY(f.elevationFt + f.heightFt);
          const bundle = floorBundles?.get(n);
          if (bundle) {
            fy1 += bundle.rootGroup.position.y;
            fy2 += bundle.rootGroup.position.y;
          }
          lo = Math.min(lo, fy1);
          hi = Math.max(hi, fy2);
        }
        if (Number.isFinite(lo)) {
          minY = lo;
          maxY = hi;
        }
      }
    } else if (explodedEnabled && floorBundles?.get(5)) {
      maxY += floorBundles.get(5).rootGroup.position.y;
    }

    this._heroBox.min.set(minX, minY, minZ);
    this._heroBox.max.set(maxX, maxY, maxZ);
    this._heroBox.getCenter(this._heroCenter);

    this._heroColumnBox.min.set(minX, Math.min(groundY, minY), minZ);
    this._heroColumnBox.max.set(maxX, maxY, maxZ);

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const mx1 = THREE.MathUtils.lerp(minX, cx, 0.06);
    const mx2 = THREE.MathUtils.lerp(maxX, cx, 0.06);
    const mz1 = THREE.MathUtils.lerp(minZ, cz, 0.06);
    const mz2 = THREE.MathUtils.lerp(maxZ, cz, 0.06);
    const yLow = THREE.MathUtils.lerp(minY, maxY, 0.16);
    const yHigh = THREE.MathUtils.lerp(minY, maxY, 0.84);

    const p = this._samplePts;
    p[0].set(cx, cy, cz);
    p[1].set(mx1, yLow, mz1);
    p[2].set(mx2, yLow, mz1);
    p[3].set(mx1, yLow, mz2);
    p[4].set(mx2, yLow, mz2);
    p[5].set(mx1, yHigh, mz1);
    p[6].set(mx2, yHigh, mz1);
    p[7].set(mx1, yHigh, mz2);
    p[8].set(mx2, yHigh, mz2);
    p[9].set(cx, yHigh, mz2);
    p[10].set(cx, yLow, mz2);
    p[11].set(mx2, cy, cz);
    p[12].set(mx1, cy, cz);
    p[13].set(cx, cy, mz1);
    p[14].set(cx, cy, mz2);
  }

  _computeScreenRect(box, camera) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let inFront = false;
    const { min, max } = box;
    let idx = 0;
    for (let ix = 0; ix < 2; ix++) {
      for (let iy = 0; iy < 2; iy++) {
        for (let iz = 0; iz < 2; iz++) {
          const v = this._projCorners[idx++];
          v.set(ix ? max.x : min.x, iy ? max.y : min.y, iz ? max.z : min.z).project(camera);
          if (v.z <= 1.0) inFront = true;
          minX = Math.min(minX, v.x);
          minY = Math.min(minY, v.y);
          maxX = Math.max(maxX, v.x);
          maxY = Math.max(maxY, v.y);
        }
      }
    }
    if (!inFront) return null;
    minX = Math.max(-1.05, minX);
    minY = Math.max(-1.05, minY);
    maxX = Math.min(1.05, maxX);
    maxY = Math.min(1.05, maxY);
    if (maxX <= minX || maxY <= minY) return null;
    return { minX, minY, maxX, maxY, area: (maxX - minX) * (maxY - minY) };
  }

  update(dt, camera, state, selectedFloor, floorBundles) {
    if (!this.buildings.length) return;

    const camPos = camera.position;
    const selKey = Array.isArray(selectedFloor)
      ? selectedFloor.join(',')
      : (selectedFloor instanceof Set ? [...selectedFloor].join(',') : String(selectedFloor));
    const evalKey = `${selKey}|${!!state.dollhouse}|${!!state.cutaway}|${!!state.exploded}|${!!state.walkthrough}|${!!state.activeRoomView}|${this.autoFocus}|${this.neighborhoodVisible}|${this.houseFocus}`;
    const camMoved = this._lastCamPos.distanceToSquared(camPos) > 0.0004 ||
      Math.abs(this._lastCamQuat.dot(camera.quaternion)) < 0.99999;
    const stateChanged = evalKey !== this._lastEvalKey;
    const shouldRecomputeRays = camMoved || stateChanged;

    if (shouldRecomputeRays) {
      this._lastCamPos.copy(camPos);
      this._lastCamQuat.copy(camera.quaternion);
      this._lastEvalKey = evalKey;
      this._updateHeroBounds(selectedFloor, floorBundles, state.exploded);
    }

    this._camDir.subVectors(this._heroCenter, camPos);
    const heroDist = this._camDir.length();
    if (heroDist > 0.001) this._camDir.divideScalar(heroDist);

    const heroRect = shouldRecomputeRays ? this._computeScreenRect(this._heroBox, camera) : null;
    const heroColRect = shouldRecomputeRays ? this._computeScreenRect(this._heroColumnBox, camera) : null;

    const selNums = Array.isArray(selectedFloor) ? selectedFloor : (selectedFloor instanceof Set ? [...selectedFloor] : []);
    const hasSubsetSelection = selectedFloor !== 'all' && selectedFloor !== 'none';
    const isInteriorInspect = (state.dollhouse || state.cutaway || state.exploded || hasSubsetSelection || (selNums.length > 0 && selNums.length < 6)) && !state.walkthrough;
    const isInsideRoomView = !!state.walkthrough || state.activeRoomView;

    for (const rec of this.buildings) {
      let target = rec.targetOpacity ?? 1.0;

      if (!shouldRecomputeRays && !rec.wasOccluding) {
        // Stationary camera & clear state: only animate pending fades cleanly
      } else if (!this.neighborhoodVisible) {
        target = 0.0;
        rec.wasOccluding = true;
        rec.clearFrames = 0;
      } else if (isInsideRoomView) {
        // Inside walkthrough or room photography: keep real surrounding world visible outside windows
        target = 1.0;
        rec.wasOccluding = false;
      } else if (this.autoFocus || this.houseFocus || isInteriorInspect) {
        let obstructing = false;
        const distFromHero = rec.center.distanceTo(this._heroCenter);

        // 1. Proximity / camera penetration check with generous hysteresis
        const proxPad = rec.wasOccluding ? 3.2 : 2.1;
        this._tmpExpandBox.copy(rec.box).expandByScalar(proxPad);
        if (this._tmpExpandBox.containsPoint(camPos)) {
          obstructing = true;
        }

        // 2. Multi-floor isolation / Cutaway / Dollhouse / House Focus:
        //    Clear immediate adjacent plots and any close buildings photobombing behind hidden middle floors.
        if (!obstructing && (this.houseFocus || isInteriorInspect)) {
          const xzMargin = this.houseFocus ? 16.0 : (state.cutaway || state.dollhouse ? 8.5 : 6.0);
          const nearPlot =
            rec.box.max.x >= this._heroBox.min.x - xzMargin &&
            rec.box.min.x <= this._heroBox.max.x + xzMargin &&
            rec.box.max.z >= this._heroBox.min.z - xzMargin &&
            rec.box.min.z <= this._heroBox.max.z + xzMargin;

          if (!rec.isDistant && nearPlot) {
            obstructing = true;
          } else if (this.houseFocus && distFromHero < 48) {
            obstructing = true;
          } else if (heroColRect && distFromHero < 34) {
            const recRect = this._computeScreenRect(rec.box, camera);
            if (recRect) {
              const pad = 0.06;
              const ix1 = Math.max(heroColRect.minX - pad, recRect.minX);
              const iy1 = Math.max(heroColRect.minY - pad, recRect.minY);
              const ix2 = Math.min(heroColRect.maxX + pad, recRect.maxX);
              const iy2 = Math.min(heroColRect.maxY + pad, recRect.maxY);
              if (ix2 > ix1 && iy2 > iy1) {
                obstructing = true;
              }
            }
          }
        }

        // 3. Foremost line-of-sight & projected screen-space occlusion check
        if (!obstructing) {
          this._recDir.subVectors(rec.center, camPos);
          const alongCamRay = this._recDir.dot(this._camDir);
          if (alongCamRay > -rec.radius && alongCamRay < heroDist + rec.radius * 0.25) {
            if (heroRect && alongCamRay < heroDist - 1.0 && !rec.isDistant) {
              const recRect = this._computeScreenRect(rec.box, camera);
              if (recRect) {
                const pad = 0.04;
                const ix1 = Math.max(heroRect.minX - pad, recRect.minX);
                const iy1 = Math.max(heroRect.minY - pad, recRect.minY);
                const ix2 = Math.min(heroRect.maxX + pad, recRect.maxX);
                const iy2 = Math.min(heroRect.maxY + pad, recRect.maxY);
                if (ix2 > ix1 && iy2 > iy1) {
                  const overlapArea = (ix2 - ix1) * (iy2 - iy1);
                  const ratio = overlapArea / Math.max(0.01, heroRect.area);
                  if (ratio > (rec.wasOccluding ? 0.025 : 0.055)) {
                    obstructing = true;
                  }
                }
              }
            }

            if (!obstructing && rec.meshes.length > 0) {
              const origVis = rec.group.visible;
              rec.group.visible = true;
              for (let s = 0; s < this._samplePts.length; s++) {
                this._tmpVec.subVectors(this._samplePts[s], camPos);
                const ptDist = this._tmpVec.length();
                if (ptDist < 0.1) continue;
                this._tmpVec.divideScalar(ptDist);
                this._raycaster.set(camPos, this._tmpVec);
                this._raycaster.far = ptDist - 0.5;
                const hits = this._raycaster.intersectObjects(rec.meshes, false);
                if (hits.length > 0) {
                  obstructing = true;
                  break;
                }
              }
              rec.group.visible = origVis;
            }
          }
        }

        if (obstructing) {
          rec.wasOccluding = true;
          rec.clearFrames = 0;
          target = 0.0;
        } else if (rec.wasOccluding) {
          rec.clearFrames += 1;
          if (rec.clearFrames < 8) {
            target = 0.0;
          } else {
            rec.wasOccluding = false;
            target = this.houseFocus ? (distFromHero < 34 ? 0.0 : 0.28) : 1.0;
          }
        } else if (this.houseFocus) {
          target = distFromHero < 34 ? 0.0 : (rec.isDistant ? 0.35 : 0.15);
        } else {
          target = 1.0;
        }
      } else {
        rec.wasOccluding = false;
        target = 1.0;
      }

      rec.targetOpacity = target;
      const diff = target - rec.opacity;
      if (Math.abs(diff) > 0.002) {
        const rate = (!this.neighborhoodVisible || this.houseFocus)
          ? (diff < 0 ? 14.0 : 6.0)
          : (diff < 0 ? 8.5 : 4.2);
        rec.opacity = Math.abs(diff) < 0.015 ? target : THREE.MathUtils.clamp(rec.opacity + diff * Math.min(1, dt * rate), 0, 1);
        this._applyOpacity(rec);
      } else if (rec.opacity !== target) {
        rec.opacity = target;
        this._applyOpacity(rec);
      }
    }
  }

  _applyOpacity(rec) {
    const op = rec.opacity;
    if (op <= 0.03) {
      rec.group.visible = false;
      return;
    }

    rec.group.visible = true;
    const isOpaque = op >= 0.985;

    for (const mat of rec.mats) {
      const baseOp = mat.userData?.baseOpacity ?? 1.0;
      if (isOpaque && !mat.userData?.wasTransparent) {
        mat.transparent = false;
        mat.opacity = baseOp;
        mat.depthWrite = mat.userData?.baseDepthWrite ?? true;
      } else {
        mat.transparent = true;
        mat.opacity = baseOp * op;
        mat.depthWrite = false;
      }
    }

    // Preserve realistic cast shadows cleanly while opaque, disable softly as ghost dissolves
    const cast = op > 0.35;
    for (const m of rec.meshes) {
      m.castShadow = cast;
      m.renderOrder = isOpaque ? 0 : 8;
    }
  }

  getActiveOccludedIds() {
    return this.buildings.filter((b) => b.opacity < 0.95).map((b) => b.id);
  }
}

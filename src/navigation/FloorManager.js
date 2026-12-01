import * as THREE from 'three';

/**
 * Manages set-based Multi-Floor selection (All Floors or arbitrary subsets like 4+5, 1+2, 1+3+5,
 * down to 0 floors), per-floor visibility Eye toggles, smooth animated vertical Exploded View,
 * and muted structural ghost floorplates strictly below the lowest selected floor.
 */
export class FloorManager {
  constructor() {
    this.allFloors = true;
    this.selectedFloors = new Set([0, 1, 2, 3, 4, 5]);
    this.hiddenFloors = new Set();
    this.floorBundles = new Map(); // floorNum -> { rootGroup, slabGroup, wallGroup, ceilingGroup }
    this.ghostPlates = new Map(); // floorNum -> lightweight translucent architectural massing block
    this.roofGroup = null;
    this.facadeGroup = null;
    this.ghostGroup = new THREE.Group();
    this.ghostGroup.name = 'IsolatedFloorGhosts';
    this.ghostGroup.visible = false;

    this.explodedEnabled = false;
    this._explodedFactor = 0.0;
    this._lastVizState = null;
  }

  /**
   * Backwards-compatible getter returning 'all', 'none', single floor number, or sorted array.
   */
  get selectedFloor() {
    if (this.allFloors) return 'all';
    const arr = this.getSelectedArray();
    if (arr.length === 0) return 'none';
    if (arr.length === 1) return arr[0];
    return arr;
  }

  getSelectedArray() {
    return [...this.selectedFloors].sort((a, b) => a - b);
  }

  getVisibleArray() {
    const out = [];
    for (let n = 0; n <= 5; n++) {
      if (this.isFloorVisible(n)) out.push(n);
    }
    return out;
  }

  getSnapshot() {
    return {
      allFloors: this.allFloors,
      selectedFloors: new Set(this.selectedFloors),
      hiddenFloors: new Set(this.hiddenFloors)
    };
  }

  restoreSnapshot(snap) {
    if (!snap) return;
    this.allFloors = !!snap.allFloors;
    this.selectedFloors = new Set(snap.selectedFloors || [0, 1, 2, 3, 4, 5]);
    this.hiddenFloors = new Set(snap.hiddenFloors || []);
    this.applyVisibilityState(this._lastVizState);
  }

  initGhosts(scene, coords, floorsData, defaults) {
    const slabH = coords.lenM(10.0);
    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0xd9d4ca,
      roughness: 0.85,
      transparent: true,
      opacity: 0.24,
      depthWrite: false
    });
    const ghostEdgeMat = new THREE.LineBasicMaterial({
      color: 0xc2b9aa,
      transparent: true,
      opacity: 0.38
    });

    for (const fl of floorsData) {
      const fg = new THREE.Group();
      const elevM = coords.toWorldY(fl.elevationFt);
      const b = coords.boxToWorld(0.993, 0.0, 32.865, 38.368);
      const geo = new THREE.BoxGeometry(b.widthM, slabH - 0.06, b.depthM);
      const box = new THREE.Mesh(geo, ghostMat);
      box.position.set(b.cx, elevM + slabH * 0.48, b.cz);
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo), ghostEdgeMat);
      wire.position.copy(box.position);
      fg.add(box, wire);
      fg.visible = false;
      this.ghostGroup.add(fg);
      this.ghostPlates.set(fl.floorNumber, fg);
    }
    scene.add(this.ghostGroup);
    void defaults;
  }

  registerFloor(floorNum, bundle) {
    this.floorBundles.set(floorNum, bundle);
  }

  registerFloorInteriorGroup(floorNum, interiorGroup) {
    const bundle = this.floorBundles.get(floorNum);
    if (bundle) {
      bundle.interiorGroup = interiorGroup;
    }
  }

  registerRoof(roofGroup, facadeGroup) {
    this.roofGroup = roofGroup;
    this.facadeGroup = facadeGroup;
  }

  /**
   * Click behavior for Floor Selector:
   * - Clicking 'all': restores all 5 floors.
   * - Clicking a numbered floor while All Floors is active: isolates ONLY that floor.
   * - Clicking an unselected numbered floor in multi-floor mode: adds it simultaneously.
   * - Clicking an already selected floor: removes ONLY that floor (can reach 0 floors without resetting).
   */
  selectFloor(floorOrAll) {
    if (floorOrAll === 'all') {
      this.showAllFloors();
      return;
    }
    const num = Number(floorOrAll);
    if (Number.isNaN(num)) return;

    if (this.allFloors) {
      this.allFloors = false;
      this.selectedFloors = new Set([num]);
      this.hiddenFloors.delete(num);
    } else if (this.selectedFloors.has(num)) {
      this.selectedFloors.delete(num);
    } else {
      this.selectedFloors.add(num);
      this.hiddenFloors.delete(num);
    }

    this.applyVisibilityState(this._lastVizState);
  }

  selectSingleFloor(floorNum) {
    this.allFloors = false;
    this.selectedFloors = new Set([floorNum]);
    this.hiddenFloors.delete(floorNum);
    this.applyVisibilityState(this._lastVizState);
  }

  toggleFloorVisibility(floorNum) {
    if (this.hiddenFloors.has(floorNum)) {
      this.hiddenFloors.delete(floorNum);
      if (!this.allFloors) {
        this.selectedFloors.add(floorNum);
      }
    } else {
      this.hiddenFloors.add(floorNum);
    }
    this.applyVisibilityState(this._lastVizState);
  }

  showAllFloors() {
    this.allFloors = true;
    this.selectedFloors = new Set([0, 1, 2, 3, 4, 5]);
    this.hiddenFloors.clear();
    this.applyVisibilityState(this._lastVizState);
  }

  setExploded(enabled, immediate = false) {
    this.explodedEnabled = !!enabled;
    if (immediate) {
      this._explodedFactor = this.explodedEnabled ? 1.0 : 0.0;
      const spacing = 1.55;
      for (const [num, b] of this.floorBundles.entries()) {
        b.rootGroup.position.y = num * spacing * this._explodedFactor;
      }
      if (this.roofGroup) {
        this.roofGroup.position.y = 6 * spacing * this._explodedFactor;
      }
    }
    this.applyVisibilityState(this._lastVizState);
  }

  isFloorVisible(floorNum) {
    if (this.hiddenFloors.has(floorNum)) return false;
    if (this.allFloors) return true;
    return this.selectedFloors.has(floorNum);
  }

  applyVisibilityState(vizState = null) {
    if (vizState !== null) this._lastVizState = vizState;
    const vs = this._lastVizState;

    const isOpenMode = vs ? (vs.dollhouse || vs.cutaway || vs.exteriorMode === 'interior') : false;
    const showEnclosedInteriors = Boolean(
      isOpenMode ||
      !this.allFloors ||
      this.explodedEnabled ||
      vs?.walkthrough ||
      vs?.activeRoomView
    );

    const visibleNums = [];
    for (const [num, b] of this.floorBundles.entries()) {
      const vis = this.isFloorVisible(num);
      b.rootGroup.visible = vis;
      if (vis) visibleNums.push(num);
      if (b.ceilingGroup) {
        const hasVisibleAbove = this.isFloorVisible(num + 1);
        const showCeiling = vis && !isOpenMode && !this.explodedEnabled && (this.allFloors || hasVisibleAbove);
        b.ceilingGroup.visible = showCeiling;
      }
      if (b.interiorSlabGroup) {
        b.interiorSlabGroup.visible = vis;
      }
      if (b.interiorGroup && num >= 1 && num <= 4) {
        b.interiorGroup.visible = vis && showEnclosedInteriors;
      }
    }

    visibleNums.sort((a, b) => a - b);
    const minVisibleFloor = visibleNums.length > 0 ? visibleNums[0] : 99;

    // Ground isolated or multi-floor upper selections with muted lower structural massing plates
    const showGhosts = !this.explodedEnabled && !this.allFloors && visibleNums.length > 0 && minVisibleFloor > 0;
    this.ghostGroup.visible = showGhosts;
    for (const [num, g] of this.ghostPlates.entries()) {
      g.visible = showGhosts && num < minVisibleFloor;
    }

    const hasFloor5 = visibleNums.includes(5);
    if (this.roofGroup) {
      this.roofGroup.visible = hasFloor5 && (!isOpenMode || this.explodedEnabled) && (this.allFloors || visibleNums.length > 0);
    }
    if (this.facadeGroup) {
      // Full-height continuous facade louver fins display cleanly when all 6 levels (G+5) are visible
      this.facadeGroup.visible = this.allFloors && this.hiddenFloors.size === 0 && !isOpenMode && !this.explodedEnabled;
    }
  }

  updateCutawaySteepness(camera, target, vizState) {
    const isSteepCutaway = Boolean(
      camera &&
      vizState &&
      (vizState.cutaway || vizState.dollhouse) &&
      !vizState.exploded &&
      !vizState.walkthrough &&
      !vizState.activeRoomView
    );
    const tx = target ? target.x : 0;
    const ty = target ? target.y : 6.0;
    const tz = target ? target.z : 0;
    const horizDist = isSteepCutaway ? Math.hypot(camera.position.x - tx, camera.position.z - tz) : 1;
    // Pitch > ~36 deg down from horizontal opens upper interior slab over consecutive stacked floors (e.g. 5F over 4F)
    const isOverhead = isSteepCutaway && (camera.position.y - ty) > Math.max(1.0, horizDist) * 0.72;

    const visibleNums = this.getVisibleArray();
    const visibleSet = new Set(visibleNums);
    const multiVisible = visibleNums.length > 1;

    for (const [num, b] of this.floorBundles.entries()) {
      const vis = visibleSet.has(num);
      if (b.interiorSlabGroup) {
        const blocksSelectedBelow = isOverhead && multiVisible && visibleSet.has(num - 1);
        b.interiorSlabGroup.visible = vis && !blocksSelectedBelow;
      }
    }
  }

  update(dt) {
    const target = this.explodedEnabled ? 1.0 : 0.0;
    const diff = target - this._explodedFactor;
    if (Math.abs(diff) < 0.0005 && this._explodedFactor === target) return;

    const speed = Math.min(1, dt * 6.5);
    this._explodedFactor = Math.abs(diff) < 0.001 ? target : this._explodedFactor + diff * speed;

    const spacing = 1.55;
    for (const [num, b] of this.floorBundles.entries()) {
      b.rootGroup.position.y = num * spacing * this._explodedFactor;
    }
    if (this.roofGroup) {
      this.roofGroup.position.y = 6 * spacing * this._explodedFactor;
    }
  }
}

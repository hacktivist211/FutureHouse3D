import * as THREE from 'three';

/**
 * First-person Walkthrough controller tailored for effortless non-technical navigation:
 *   - Drag mouse anywhere on viewport to look around (no intrusive pointer lock trap)
 *   - WASD or Arrow keys to walk smoothly at 1.65 m eye height
 *   - AABB wall collision keeps user out of solid walls while passing freely through real doorways
 *   - Automatic floor-height tracking allows walking smoothly up/down the Main Staircase (1F-4F)
 *     and Duplex U-Staircase (4F-5F)
 *   - Direct Room-Jump selector for instant teleport into any room across all 5 floors
 */
export class WalkthroughController {
  constructor(camera, domElement, coords, floorsData, defaults) {
    this.camera = camera;
    this.domElement = domElement;
    this.coords = coords;
    this.floorsData = floorsData;
    this.defaults = defaults;

    this.active = false;
    this.eyeHeight = 1.65;
    this.walkSpeed = 3.4; // m/s
    this.yaw = 0;
    this.pitch = -0.05;

    this.keys = new Set();
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;

    this.collidersByFloor = new Map();
    this._buildWallColliders();

    this._onKeyDown = (e) => {
      if (!this.active) return;
      this.keys.add(e.code);
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onPointerDown = (e) => {
      if (!this.active || e.button !== 0) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    this._onPointerMove = (e) => {
      if (!this.active || !this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw -= dx * 0.0042;
      this.pitch = Math.max(-1.1, Math.min(1.1, this.pitch - dy * 0.0038));
    };
    this._onPointerUp = () => { this.dragging = false; };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    this.domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
  }

  _buildWallColliders() {
    const pad = 0.22; // player radius
    for (const fl of this.floorsData) {
      const boxes = [];
      for (const wall of fl.walls) {
        const isHoriz = (wall.x2 - wall.x1) >= (wall.y2 - wall.y1);
        const spanStart = isHoriz ? wall.x1 : wall.y1;
        const spanEnd = isHoriz ? wall.x2 : wall.y2;
        const fixedMin = isHoriz ? wall.y1 : wall.x1;
        const fixedMax = isHoriz ? wall.y2 : wall.x2;
        const ops = [...(wall.openings || [])].sort((a, b) => a.startFt - b.startFt);

        let cur = spanStart;
        const solidIntervals = [];
        for (const op of ops) {
          // Only full-height doorways allow walking through; windows/ventilators block walking
          const isPassable = ['MD', 'MD_ENTRY', 'D', 'D1', 'LIFT'].includes(op.type);
          if (isPassable) {
            if (op.startFt > cur + 0.02) solidIntervals.push([cur, op.startFt]);
            cur = op.endFt;
          }
        }
        if (cur < spanEnd - 0.02) solidIntervals.push([cur, spanEnd]);

        for (const [sFt, eFt] of solidIntervals) {
          const b = isHoriz
            ? this.coords.boxToWorld(sFt, fixedMin, eFt, fixedMax)
            : this.coords.boxToWorld(fixedMin, sFt, fixedMax, eFt);
          boxes.push({
            minX: b.minX - pad,
            maxX: b.maxX + pad,
            minZ: b.minZ - pad,
            maxZ: b.maxZ + pad
          });
        }
      }
      this.collidersByFloor.set(fl.floorNumber, boxes);
    }
  }

  addFurnitureColliders(floorNumber, aabbList = []) {
    const pad = 0.22;
    const boxes = this.collidersByFloor.get(floorNumber);
    if (!boxes) return;
    for (const aabb of aabbList) {
      boxes.push({
        minX: aabb.minX - pad,
        maxX: aabb.maxX + pad,
        minZ: aabb.minZ - pad,
        maxZ: aabb.maxZ + pad,
        yMin: aabb.yMin,
        yMax: aabb.yMax
      });
    }
  }

  getRoomJumpList() {
    const list = [];
    for (const fl of this.floorsData) {
      for (const rm of fl.rooms) {
        if (['lift'].includes(rm.type) || rm.id.includes('passage') || rm.id.includes('vanity') || rm.id.includes('hall') || rm.id.includes('alcove') || rm.id.includes('lobby')) continue;
        const posFt = rm.labelPosFt || (rm.boundsFt
          ? [(rm.boundsFt[0] + rm.boundsFt[2]) * 0.5, (rm.boundsFt[1] + rm.boundsFt[3]) * 0.5]
          : [16, 16]);
        list.push({
          floorNumber: fl.floorNumber,
          id: rm.id,
          label: `${fl.floorNumber === 0 ? 'G' : 'F' + fl.floorNumber} · ${rm.name}`,
          posFt
        });
      }
    }
    return list;
  }

  enter(selectedFloor) {
    this.active = true;
    this.domElement.classList.add('walkthrough-active');
    const flNum = selectedFloor === 'all' ? 0 : selectedFloor;
    const flObj = this.floorsData.find((f) => f.floorNumber === flNum) || this.floorsData[0];
    const startRoom = flNum === 0
      ? flObj?.rooms.find((r) => r.id === 'f0_main_foyer')
      : (flNum === 4
        ? flObj?.rooms.find((r) => r.id === 'f4_foyer')
        : flObj?.rooms.find((r) => r.type === 'living' || r.type === 'lounge'));
    if (startRoom) {
      const posFt = startRoom.labelPosFt || [(startRoom.boundsFt[0] + startRoom.boundsFt[2]) * 0.5, (startRoom.boundsFt[1] + startRoom.boundsFt[3]) * 0.5];
      this.jumpToRoom(flNum, posFt);
    }
    return startRoom || null;
  }

  exit() {
    this.active = false;
    this.dragging = false;
    this.keys.clear();
    this.domElement.classList.remove('walkthrough-active');
  }

  jumpToRoom(floorNumber, posFt) {
    const fl = this.floorsData.find((f) => f.floorNumber === floorNumber);
    if (!fl) return;
    let x = this.coords.toWorldX(posFt[0]);
    let z = this.coords.toWorldZ(posFt[1]);

    // Guarantee spawn position is never inside a dining table / bed / counter collider
    if (this._collides(x, z, floorNumber)) {
      const offsets = [
        [0, 1.35], [0, -1.35], [1.35, 0], [-1.35, 0],
        [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1],
        [0, 2.1], [0, -2.1], [2.1, 0], [-2.1, 0]
      ];
      for (const [ox, oz] of offsets) {
        if (!this._collides(x + ox, z + oz, floorNumber)) {
          x += ox;
          z += oz;
          break;
        }
      }
    }

    const y = this.coords.toWorldY(fl.elevationFt) + this.eyeHeight;
    this.camera.position.set(x, y, z);

    // Orient comfortably along clear architectural sightlines into open room space
    if (posFt[1] < 10 && posFt[0] >= 18) {
      this.yaw = 0.52; // F4 Foyer -> look South-West diagonally toward Dining, Chandelier, Void & Lift
    } else if (posFt[1] > 24) {
      this.yaw = Math.PI * 0.85;
    } else if (posFt[0] > 24) {
      this.yaw = Math.PI * 0.45;
    } else if (posFt[0] < 12) {
      this.yaw = -Math.PI * 0.45;
    } else {
      this.yaw = Math.PI * 0.35;
    }
    this.pitch = -0.04;
    this._applyLook();
  }

  _getCurrentFloorNumber(yFeetPos) {
    let best = 1;
    let minD = Infinity;
    for (const fl of this.floorsData) {
      const fy = this.coords.toWorldY(fl.elevationFt);
      const d = Math.abs(yFeetPos - fy);
      if (d < minD) {
        minD = d;
        best = fl.floorNumber;
      }
    }
    return best;
  }

  _sampleFloorHeightM(wx, wz, currentFeetY) {
    const findFl = (n) => this.floorsData.find((fl) => fl.floorNumber === n);
    // Check if standing inside 4F->5F Duplex Staircase zone (X=1.493..9.497, Y=12.371..22.532)
    const f4 = findFl(4);
    const f5 = findFl(5);
    const f4ElevM = this.coords.toWorldY(f4 ? f4.elevationFt : 41.5);
    const f5ElevM = this.coords.toWorldY(f5 ? f5.elevationFt : 51.5);

    if (currentFeetY >= f4ElevM - 0.8 && currentFeetY <= f5ElevM + 0.8) {
      const fx = wx / 0.3048 + this.coords.cxFt;
      const fy = -wz / 0.3048 + this.coords.cyFt;
      // Duplex U-Stair envelope
      if (fx >= 1.49 && fx <= 9.65 && fy >= 12.35 && fy <= 22.55) {
        let progress = null;
        if (fy <= 15.37 && fx >= 4.49) {
          progress = (9.50 - fx) / (9.50 - 4.49) * 0.333; // Run 1
        } else if (fx <= 4.49 && fy <= 15.37) {
          progress = 0.333;
        } else if (fx <= 4.49 && fy > 15.37 && fy < 19.53) {
          progress = 0.333 + ((fy - 15.37) / (19.53 - 15.37)) * 0.333; // Run 2
        } else if (fx <= 4.49 && fy >= 19.53) {
          progress = 0.667;
        } else if (fy >= 19.53 && fx > 4.49) {
          progress = 0.667 + ((fx - 4.49) / (9.50 - 4.49)) * 0.333; // Run 3
        }
        if (progress !== null) {
          return f4ElevM + Math.max(0, Math.min(1, progress)) * (f5ElevM - f4ElevM);
        }
      }
    }

    // Check Main Common Staircase (Floors G-3 rising to Floor 4)
    const fx = wx / 0.3048 + this.coords.cxFt;
    const fy = -wz / 0.3048 + this.coords.cyFt;
    if (fx >= 25.86 && fx <= 32.36 && fy >= 28.15 && fy <= 37.9) {
      const curFl = this._getCurrentFloorNumber(currentFeetY);
      const baseFl = Math.min(3, Math.max(0, curFl));
      const baseObj = findFl(baseFl);
      const baseElev = this.coords.toWorldY(baseObj ? baseObj.elevationFt : 1.5);
      const stepH = this.coords.lenM(10.0);
      if (fy >= 34.87) return baseElev + stepH * 0.5;
      const t = Math.max(0, Math.min(1, (fy - 28.20) / (34.87 - 28.20)));
      if (fx <= 29.0) return baseElev + t * 0.5 * stepH;
      return baseElev + (1.0 - t * 0.5) * stepH;
    }

    const curFl = this._getCurrentFloorNumber(currentFeetY);
    const curObj = findFl(curFl);
    return this.coords.toWorldY(curObj ? curObj.elevationFt : 1.5);
  }

  _collides(nx, nz, floorNum, curFeetY = null) {
    const boxes = this.collidersByFloor.get(floorNum) || [];
    for (const b of boxes) {
      if (nx >= b.minX && nx <= b.maxX && nz >= b.minZ && nz <= b.maxZ) {
        if (curFeetY !== null && b.yMax !== undefined && curFeetY > b.yMax) {
          continue;
        }
        return true;
      }
    }
    return false;
  }

  _applyLook() {
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);
  }

  update(dt) {
    if (!this.active) return;
    this._applyLook();

    let fwd = 0;
    let strafe = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;

    if (fwd !== 0 || strafe !== 0) {
      const len = Math.hypot(fwd, strafe);
      fwd /= len;
      strafe /= len;

      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const moveX = (-sinY * fwd + cosY * strafe) * this.walkSpeed * dt;
      const moveZ = (-cosY * fwd - sinY * strafe) * this.walkSpeed * dt;

      const curFeetY = this.camera.position.y - this.eyeHeight;
      const flNum = this._getCurrentFloorNumber(curFeetY);

      const tryX = this.camera.position.x + moveX;
      if (!this._collides(tryX, this.camera.position.z, flNum, curFeetY)) {
        this.camera.position.x = tryX;
      }
      const tryZ = this.camera.position.z + moveZ;
      if (!this._collides(this.camera.position.x, tryZ, flNum, curFeetY)) {
        this.camera.position.z = tryZ;
      }

      const targetFloorY = this._sampleFloorHeightM(this.camera.position.x, this.camera.position.z, curFeetY);
      const desiredEyeY = targetFloorY + this.eyeHeight;
      this.camera.position.y += (desiredEyeY - this.camera.position.y) * Math.min(1, dt * 10);
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
  }
}

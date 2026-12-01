import * as THREE from 'three';

/**
 * Smooth third-person damped tracking camera for the Guided Architectural Tour.
 * Keeps the animated guide + featured room cleanly framed while automatically
 * pulling inward via raycast spring-arm whenever a wall/partition sits behind.
 */
export class TourCamera {
  constructor(camera, coords, floorsData) {
    this.camera = camera;
    this.coords = coords;
    this.floorsData = floorsData;
    this.wallObstacles = [];

    this._raycaster = new THREE.Raycaster();
    this._raycaster.layers.enable(1); // walls live on PICK_ONLY_LAYER once floors are render-batched
    this._currentPos = new THREE.Vector3();
    this._currentTarget = new THREE.Vector3();
    this._idealPos = new THREE.Vector3();
    this._headLook = new THREE.Vector3();
    this._idealTarget = new THREE.Vector3();
    this._featVec = new THREE.Vector3();
    this._tmpOrigin = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._initialized = false;
  }

  setWallObstacles(meshes = []) {
    this.wallObstacles = meshes.filter(Boolean);
  }

  resetTracking(guidePos, yawRad) {
    const fwdX = Math.sin(yawRad);
    const fwdZ = Math.cos(yawRad);
    this._currentTarget.set(guidePos.x + fwdX * 1.1, guidePos.y + 1.38, guidePos.z + fwdZ * 1.1);
    this._currentPos.set(guidePos.x - fwdX * 2.35, guidePos.y + 1.72, guidePos.z - fwdZ * 2.35);
    this.camera.position.copy(this._currentPos);
    this.camera.lookAt(this._currentTarget);
    this._initialized = true;
  }

  update(dt, {
    guidePos,
    guideYaw,
    floorNumber = 0,
    mode = 'walk', // 'walk' | 'stair' | 'present' | 'lift' | 'exterior'
    featurePoint = null
  }) {
    if (!guidePos) return;
    if (!this._initialized) {
      this.resetTracking(guidePos, guideYaw);
    }

    const fwdX = Math.sin(guideYaw);
    const fwdZ = Math.cos(guideYaw);
    const rightX = Math.cos(guideYaw);
    const rightZ = -Math.sin(guideYaw);

    const isExt = mode === 'exterior';
    const isStair = mode === 'stair';
    const isPresent = mode === 'present';
    const isLift = mode === 'lift';

    const portraitK = THREE.MathUtils.clamp((1 - this.camera.aspect) / 0.5, 0, 1);
    const distBack = (isExt ? 3.85 : (isLift ? 1.55 : (isStair ? 1.75 : (isPresent ? 2.25 : 2.15)))) + portraitK * (isLift ? 0.2 : 0.65);
    const sideOffset = isPresent ? 0.85 : (isStair ? 0.34 : (isLift ? 0.32 : 0.46));
    const camHeight = isExt ? 2.10 : (isStair ? 1.82 : (isLift ? 1.48 : 1.58));

    // Evaluate multi-angle room-aware candidates so camera selects open space rather than backing into walls/doors
    const cands = isStair
      ? [
          { back: 1.52, side: 0.0, up: 1.62, front: false, bias: 1.35 },
          { back: 1.48, side: 0.22, up: 1.68, front: false, bias: 1.05 },
          { back: 1.48, side: -0.22, up: 1.68, front: false, bias: 1.05 },
          { back: -1.40, side: 0.0, up: 1.25, front: true, bias: 0.86 }
        ]
      : [
          { back: distBack, side: sideOffset, up: camHeight, front: false, bias: 1.15 },
          { back: distBack, side: -sideOffset, up: camHeight, front: false, bias: 1.10 },
          { back: distBack * 0.72, side: sideOffset * 0.55, up: camHeight + 0.16, front: false, bias: 1.0 },
          { back: distBack * 0.68, side: -sideOffset * 0.55, up: camHeight + 0.16, front: false, bias: 0.98 },
          { back: 0.25, side: 1.65, up: camHeight - 0.04, front: false, bias: 0.86 },
          { back: 0.25, side: -1.65, up: camHeight - 0.04, front: false, bias: 0.86 },
          { back: -distBack * 0.88, side: sideOffset * 1.15, up: camHeight - 0.05, front: true, bias: (isPresent || isLift) ? 1.05 : 0.74 },
          { back: -distBack * 0.88, side: -sideOffset * 1.15, up: camHeight - 0.05, front: true, bias: (isPresent || isLift) ? 1.02 : 0.72 }
        ];

    const flData = this.floorsData.find((fl) => fl.floorNumber === floorNumber);
    const floorClearCeilingY = (!isExt && !isStair && flData && floorNumber <= 4)
      ? this.coords.toWorldY(flData.elevationFt + (flData.heightFt || 10.0) - 0.55)
      : Infinity;

    const candPos = (c, out) => {
      const targetY = isStair ? (guidePos.y + c.up) : Math.min(guidePos.y + c.up, floorClearCeilingY);
      return out.set(
        guidePos.x - fwdX * c.back + rightX * c.side,
        Math.max(guidePos.y + 0.85, targetY),
        guidePos.z - fwdZ * c.back + rightZ * c.side
      );
    };
    this._tmpOrigin.set(guidePos.x, guidePos.y + 1.38, guidePos.z);

    this._candTimer = (this._candTimer ?? 0) - dt;
    if (this._candIdx === undefined || this._candIdx >= cands.length) this._candIdx = 0;
    if (this._candTimer <= 0 && this.wallObstacles.length > 0) {
      this._candTimer = isStair ? 0.14 : 0.22;
      let best = this._candIdx;
      let bestScore = -1;
      for (let i = 0; i < cands.length; i++) {
        const pos = candPos(cands[i], this._idealPos);
        const free = this._clearance(pos);
        // Penalize candidates that hit a barrier very close to guide (< 0.85 m)
        const minSpacePenalty = free < 0.85 ? 0.25 : 1.0;
        const stickiness = i === this._candIdx ? 1.22 : 1.0;
        const score = free * cands[i].bias * stickiness * minSpacePenalty;
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      }
      this._candIdx = best;
    }

    const chosen = cands[this._candIdx];
    const idealPos = candPos(chosen, this._idealPos);

    // Look target: guide upper torso / pointed architectural feature
    const idealTarget = this._idealTarget;
    if (chosen.front) {
      idealTarget.set(guidePos.x, guidePos.y + 1.32 - portraitK * 0.45, guidePos.z);
      if (featurePoint) {
        this._featVec.copy(featurePoint).setY(guidePos.y + 1.25 - portraitK * 0.50);
        idealTarget.lerp(this._featVec, 0.24);
      }
    } else {
      this._headLook.set(guidePos.x + fwdX * 1.15, guidePos.y + 1.38 - portraitK * 0.50, guidePos.z + fwdZ * 1.15);
      idealTarget.copy(this._headLook);
      if (featurePoint) {
        this._featVec.copy(featurePoint).setY(guidePos.y + 1.25 - portraitK * 0.50);
        idealTarget.lerp(this._featVec, 0.42);
      }
    }

    // Pull ideal camera inside any wall/slab/door/stair obstacle along ray
    this._pullBeforeObstacle(idealPos, this._tmpOrigin);

    const alphaPos = 1 - Math.exp(-(isStair ? 6.5 : 5.2) * dt);
    const alphaTgt = 1 - Math.exp(-6.2 * dt);
    this._currentPos.lerp(idealPos, alphaPos);
    this._currentTarget.lerp(idealTarget, alphaTgt);

    // Post-lerp hard visibility invariant: smoothed position must NEVER tunnel past walls, ceilings, or doors
    this._pullBeforeObstacle(this._currentPos, this._tmpOrigin);

    this.camera.position.copy(this._currentPos);
    this.camera.lookAt(this._currentTarget);
  }

  _coneFirstHit(origin, targetPos, pad = 0.22) {
    const dir = this._tmpDir;
    dir.subVectors(targetPos, origin);
    const len = dir.length();
    if (len < 0.08) return Infinity;
    dir.divideScalar(len);

    let minHit = this._firstHit(origin, dir, len + 0.18);
    // Lateral & vertical frustum-width offsets prevent corner/jamb/pillar lens clipping
    const up = this._upVec || (this._upVec = new THREE.Vector3(0, 1, 0));
    const lat = this._latVec || (this._latVec = new THREE.Vector3());
    lat.crossVectors(dir, up);
    if (lat.lengthSq() > 1e-4) lat.normalize();
    else lat.set(1, 0, 0);
    const probeTarget = this._probeVec || (this._probeVec = new THREE.Vector3());
    const probeDir = this._probeDir || (this._probeDir = new THREE.Vector3());

    for (const [lx, uy] of [
      [pad, 0], [-pad, 0],
      [pad * 0.45, 0], [-pad * 0.45, 0],
      [0, pad * 0.65], [0, -pad * 0.5],
      [pad * 0.6, pad * 0.4], [-pad * 0.6, pad * 0.4]
    ]) {
      probeTarget.copy(targetPos).addScaledVector(lat, lx);
      probeTarget.y += uy;
      probeDir.subVectors(probeTarget, origin);
      const plen = probeDir.length();
      if (plen < 0.08) continue;
      probeDir.divideScalar(plen);
      const h = this._firstHit(origin, probeDir, plen + 0.12);
      if (h < minHit) minHit = h;
    }
    return minHit;
  }

  _pullBeforeObstacle(pos, origin) {
    if (this.wallObstacles.length === 0) return;
    this._tmpDir.subVectors(pos, origin);
    const len = this._tmpDir.length();
    if (len < 0.22) return;
    const hitD = this._coneFirstHit(origin, pos, 0.22);
    if (hitD < len + 0.14) {
      this._tmpDir.subVectors(pos, origin).divideScalar(len);
      const safeDist = Math.max(0.24, Math.min(len, hitD - 0.30));
      pos.copy(origin).addScaledVector(this._tmpDir, safeDist);
    }
    // Keep camera lens cleanly below any overhead slab, soffit, or landing
    const upDir = this._upVec || (this._upVec = new THREE.Vector3(0, 1, 0));
    const headHit = this._firstHit(pos, upDir, 0.36);
    if (headHit < 0.36) {
      pos.y -= (0.36 - headHit);
    }
  }

  _firstHit(origin, dir, far) {
    this._raycaster.set(origin, dir);
    this._raycaster.near = 0.06;
    this._raycaster.far = far;
    const hits = this._raycaster.intersectObjects(this.wallObstacles, false);
    for (const h of hits) {
      if (!h.object?.visible) continue;
      const mat = Array.isArray(h.object.material) ? h.object.material[h.face?.materialIndex ?? 0] : h.object.material;
      if (mat && mat.transparent && (mat.opacity ?? 1) < 0.72) continue;
      return h.distance;
    }
    return Infinity;
  }

  /** Clear distance (m) across the frustum cone from guide head toward candidate camera position. */
  _clearance(pos) {
    const len = pos.distanceTo(this._tmpOrigin);
    if (len < 1e-3) return 0;
    return Math.min(len, this._coneFirstHit(this._tmpOrigin, pos, 0.24));
  }
}

/**
 * Dollhouse Mode:
 *   - Opens the building top (roof & ceiling soffits hidden via FloorManager)
 *   - Dynamically hides the exterior perimeter walls facing the camera so users can orbit
 *     all around the 5-floor building (or isolated floor) and see directly into every room.
 */
export class DollhouseMode {
  constructor() {
    this.enabled = false;
    this.floorRecords = [];
  }

  /** Records in the same class are always shown/hidden together (used to batch them into one draw). */
  static visibilityClass(rec) {
    const isRailingOrParapet = rec.wallId.includes('balcony_') || rec.wallId.includes('rail') || rec.wallId.includes('setback');
    return isRailingOrParapet ? 'rail' : (rec.side || '?');
  }

  registerFloorWalls(exteriorWallRecords) {
    this.floorRecords.push(...exteriorWallRecords);
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
  }

  restoreAll(cutawayEnabled = false) {
    for (const rec of this.floorRecords) {
      for (const m of rec.meshes) {
        m.visible = !(cutawayEnabled && m.userData?.isCutawayUpper);
      }
    }
  }

  update(camera, target = null, cutawayEnabled = false, activeRoomView = false) {
    const peelFacingWalls = (this.enabled || cutawayEnabled) && !activeRoomView;
    if (!peelFacingWalls) {
      if (this._wasPeeling) {
        this.restoreAll(cutawayEnabled);
        this._wasPeeling = false;
      }
      return;
    }
    this._wasPeeling = true;

    const tx = target ? target.x : 0;
    const ty = target ? target.y : 6.0;
    const tz = target ? target.z : 0;
    const dx = camera.position.x - tx;
    const dz = camera.position.z - tz;
    const horizDist = Math.hypot(dx, dz);

    // Keep walls intact when camera is inside a room (walkthrough) or nearly straight top-down
    const hideFacing = horizDist > 2.4 && (camera.position.y - ty) < horizDist * 2.6;
    const invH = horizDist > 0.001 ? 1 / horizDist : 0;
    const nx = dx * invH;
    const nz = dz * invH;

    // Facing outer envelope walls relative to current target: E (+Z), W (-Z), N (+X), S (-X)
    const openE = hideFacing && nz > 0.16;
    const openW = hideFacing && nz < -0.16;
    const openN = hideFacing && nx > 0.16;
    const openS = hideFacing && nx < -0.16;

    for (const rec of this.floorRecords) {
      let shouldHide = false;
      if (DollhouseMode.visibilityClass(rec) !== 'rail') {
        if (rec.side === 'E' && openE) shouldHide = true;
        if (rec.side === 'W' && openW) shouldHide = true;
        if (rec.side === 'N' && openN) shouldHide = true;
        if (rec.side === 'S' && openS) shouldHide = true;
      }
      for (const m of rec.meshes) {
        if (cutawayEnabled && m.userData?.isCutawayUpper) {
          m.visible = false;
        } else {
          m.visible = !shouldHide;
        }
      }
    }
  }
}

import * as THREE from 'three';

/**
 * Coordinates animated inter-floor transport (Take Lift vs Take Stairs) during the guided tour:
 * - Lift sequence: walks to waiting lobby -> presses button -> cab arrives & doors slide open ->
 *   guide boards cab -> doors close -> rides panoramic lift smoothly to destination -> exits cleanly.
 * - Stairs sequence: walks stairwell segments smoothly with climbing knee animation.
 */
export class TransportManager {
  constructor(navGraph, liftBuilder, floorsData) {
    this.navGraph = navGraph;
    this.liftBuilder = liftBuilder;
    this.floorsData = floorsData;

    this.active = false;
    this.mode = null; // 'lift'
    this.phase = null;
    this.fromFloor = 0;
    this.toFloor = 1;
    this.timer = 0;
    this.onComplete = null;

    this._cabFloorY = 0;
  }

  startLiftRide(fromFloor, toFloor, onComplete) {
    this.active = true;
    this.mode = 'lift';
    this.phase = 'walk_to_lobby';
    this.fromFloor = fromFloor;
    this.toFloor = toFloor;
    this.timer = 0;
    this.onComplete = onComplete;

    const lobbyNode = this.navGraph.getNode(`f${fromFloor}_lift_wait`) || this.navGraph.getNode(`f${fromFloor}_lift_lobby`);
    return lobbyNode;
  }

  isRidingCab() {
    return this.active && this.mode === 'lift' && (this.phase === 'close_and_travel' || this.phase === 'travel');
  }

  getActiveFloorNumber() {
    return this.phase === 'travel' || this.phase === 'open_dest' || this.phase === 'exit_cab'
      ? this.toFloor
      : this.fromFloor;
  }

  cancel() {
    this.active = false;
    this.mode = null;
    this.phase = null;
    this.onComplete = null;
    this.liftBuilder?.closeAllDoors?.();
  }

  /**
   * Advances Lift boarding, cab travel, door animation, and disembarkation.
   * Returns `{ guidePos, guideYaw, animState, floorNumber, camMode }` when overriding guide motion.
   */
  update(dt, currentGuidePos, moveTowardsFn) {
    if (!this.active || this.mode !== 'lift') return null;

    const waitNodeId = this.fromFloor >= 4 ? `f${this.fromFloor}_lift_lobby` : `f${this.fromFloor}_lift_wait`;
    const cabFromNode = this.navGraph.getNode(`f${this.fromFloor}_lift_cab`);
    const destCabNode = this.navGraph.getNode(`f${this.toFloor}_lift_cab`);
    const destExitNodeId = this.toFloor >= 4 ? `f${this.toFloor}_lift_lobby` : `f${this.toFloor}_lift_wait`;
    const destExitNode = this.navGraph.getNode(destExitNodeId);

    const doorDirYaw = waitNode && cabFromNode
      ? Math.atan2(cabFromNode.pos.x - waitNode.pos.x, cabFromNode.pos.z - waitNode.pos.z)
      : (this.fromFloor >= 4 ? Math.PI * 0.5 : -Math.PI * 0.5);
    const exitYaw = destCabNode && destExitNode
      ? Math.atan2(destExitNode.pos.x - destCabNode.pos.x, destExitNode.pos.z - destCabNode.pos.z)
      : (this.toFloor >= 4 ? -Math.PI * 0.5 : Math.PI * 0.5);

    this.timer += dt;

    if (this.phase === 'walk_to_lobby') {
      const targetNode = this.navGraph.getNode(waitNodeId);
      const arrived = moveTowardsFn(targetNode.pos, 1.15, dt);
      if (arrived) {
        this.phase = 'call_lift';
        this.timer = 0;
        this.liftBuilder.setTargetFloor(this.fromFloor, this.floorsData);
      }
      return { animState: 'walk', floorNumber: this.fromFloor, camMode: 'walk' };
    }

    if (this.phase === 'call_lift') {
      const fFromData = this.floorsData.find((f) => f.floorNumber === this.fromFloor);
      const expectedY = this.navGraph.coords.toWorldY(fFromData?.elevationFt ?? 1.5);
      const cabDiff = Math.abs(this.liftBuilder.getCabWorldY() - expectedY);
      if (cabDiff < 0.05 && this.timer > 0.45) {
        this.liftBuilder.setDoorsOpen(this.fromFloor, 1.0);
        this.phase = 'wait_doors_open';
        this.timer = 0;
      }
      return { animState: 'liftRide', yaw: doorDirYaw, floorNumber: this.fromFloor, camMode: 'lift' };
    }

    if (this.phase === 'wait_doors_open') {
      const doorRec = this.liftBuilder.floorDoors?.get(this.fromFloor);
      const doorOpenEnough = doorRec ? doorRec.openAmount >= 0.88 : this.timer > 0.65;
      if (doorOpenEnough || this.timer > 2.0) {
        this.phase = 'board_cab';
        this.timer = 0;
      }
      return { animState: 'idle', yaw: doorDirYaw, floorNumber: this.fromFloor, camMode: 'lift' };
    }

    if (this.phase === 'board_cab') {
      const arrived = moveTowardsFn(cabFromNode.pos, 0.95, dt);
      if (arrived) {
        this.liftBuilder.closeAllDoors();
        this.phase = 'wait_doors_close';
        this.timer = 0;
      }
      return { animState: 'walk', floorNumber: this.fromFloor, camMode: 'lift' };
    }

    if (this.phase === 'wait_doors_close') {
      const doorRec = this.liftBuilder.floorDoors?.get(this.fromFloor);
      const doorClosed = doorRec ? doorRec.openAmount <= 0.10 : this.timer > 0.55;
      if (doorClosed || this.timer > 1.8) {
        this.liftBuilder.setTargetFloor(this.toFloor, this.floorsData);
        this.phase = 'travel';
        this.timer = 0;
      }
      return { animState: 'liftRide', yaw: exitYaw, floorNumber: this.fromFloor, camMode: 'lift' };
    }

    if (this.phase === 'travel') {
      const cabY = this.liftBuilder.getCabWorldY();
      currentGuidePos.y = cabY;
      const destElevDiff = Math.abs(destCabNode.pos.y - cabY);
      if (destElevDiff < 0.04 && this.timer > 0.35) {
        currentGuidePos.y = destCabNode.pos.y;
        this.liftBuilder.setDoorsOpen(this.toFloor, 1.0);
        this.phase = 'open_dest';
        this.timer = 0;
      }
      const approxFl = Math.round((cabY / this.navGraph.coords.lenM(10.0)));
      return { animState: 'idle', yaw: exitYaw, floorNumber: Math.max(0, Math.min(5, approxFl)), camMode: 'lift' };
    }

    if (this.phase === 'open_dest') {
      const destDoorRec = this.liftBuilder.floorDoors?.get(this.toFloor);
      const destOpen = destDoorRec ? destDoorRec.openAmount >= 0.88 : this.timer > 0.65;
      if (destOpen || this.timer > 2.0) {
        this.phase = 'exit_cab';
        this.timer = 0;
      }
      return { animState: 'idle', yaw: exitYaw, floorNumber: this.toFloor, camMode: 'lift' };
    }

    if (this.phase === 'exit_cab') {
      const arrived = moveTowardsFn(destExitNode.pos, 1.05, dt);
      if (arrived) {
        this.liftBuilder.closeAllDoors();
        this.active = false;
        this.phase = null;
        const cb = this.onComplete;
        this.onComplete = null;
        cb?.(destExitNode);
      }
      return { animState: 'walk', floorNumber: this.toFloor, camMode: 'walk' };
    }

    return null;
  }
}

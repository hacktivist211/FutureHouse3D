import * as THREE from 'three';
import { GuideCharacter } from './GuideCharacter.js';
import { GuideAnimationController } from './GuideAnimationController.js';
import { NavigationGraph } from './NavigationGraph.js';
import { TourPlanner } from './TourPlanner.js';
import { DialogueManager } from './DialogueManager.js';
import { TourCamera } from './TourCamera.js';
import { TransportManager } from './TransportManager.js';
import { GuidedTourPanel } from '../ui/GuidedTourPanel.js';
/** Speeds (m/s) the guide GLB clips were authored for (scripts/character/anim.mjs NOMINAL). */
const GUIDE_NOMINAL_SPEED = { walk: 1.15, climbStairs: 0.5 };

/**
 * Orchestrates the complete Human-Led Architectural Walkthrough:
 * - Animated smart-casual rigged human guide stepping through verified doorways & stairs
 * - Smooth third-person damped camera with raycast wall anti-clipping
 * - Interactive Lift vs Stairs choices at level transitions
 * - Synchronized Comic Speech Bubble narration + optional TTS + Pause/Resume/Skip/Restart
 */
export class TourManager {
  constructor({ scene, camera, coords, floorsData, materials, liftBuilder, doorBuilder, onFloorChange, onExitCallback }) {
    this.scene = scene;
    this.camera = camera;
    this.coords = coords;
    this.floorsData = floorsData;
    this.liftBuilder = liftBuilder;
    this.doorBuilder = doorBuilder || null;
    this.onFloorChange = onFloorChange;
    this.onExitCallback = onExitCallback;

    this.character = new GuideCharacter(materials);
    this.character.setVisible(false);
    this.scene.add(this.character.root);

    this.animCtrl = new GuideAnimationController(this.character);
    this.navGraph = new NavigationGraph(coords, floorsData);
    this.dialogue = new DialogueManager();
    this.tourCamera = new TourCamera(camera, coords, floorsData);
    this.transport = new TransportManager(this.navGraph, liftBuilder, floorsData);

    this.panel = new GuidedTourPanel({
      onRestart: () => this.restart(),
      onTogglePause: () => this.togglePause(),
      onSkipNext: () => this.skipNext(),
      onExit: () => this.stop(),
      onToggleTts: () => {
        this.dialogue.setTtsEnabled(!this.dialogue.ttsEnabled);
        this._refreshPanel();
      },
      onToggleMute: () => {
        this.dialogue.setMuted(!this.dialogue.muted);
        this._refreshPanel();
      },
      onVolumeChange: (v) => {
        this.dialogue.setVolume(v);
        this._refreshPanel();
      },
      onChooseTransport: (choice) => this.chooseTransport(choice)
    });

    this.active = false;
    this.paused = false;
    this.itinerary = null;
    this.stepIndex = 0;
    this.phase = 'idle'; // 'walk_path' | 'present' | 'await_transport' | 'transport_ride' | 'complete'

    this._pathQueue = [];
    this._currentNodeId = 'ext_arrival';
    this._guidePos = new THREE.Vector3();
    this._guideYaw = 0;
    this._targetYaw = 0;
    this._presentTimer = 0;
    this._presentDuration = 5.0;
    this._autoTransportTimer = 9.0;
    this._activeFloor = 0;
    this._cachedLaunchConfig = null;
    this._openedDoors = new Set();
  }

  setWallObstacles(meshes) {
    this.tourCamera.setWallObstacles(meshes);
  }

  setNavObstacles(collidersMap) {
    this.navGraph.setFloorObstacles(collidersMap);
  }

  async start({ selectedFloors, allFloors }) {
    this._cachedLaunchConfig = {
      selectedFloors: selectedFloors ? new Set(selectedFloors) : null,
      allFloors
    };

    if (!this.character.isReady) {
      await this.character.load('./models/rohan_guide.glb');
      this.animCtrl.bindClips(this.character.clips);
    }

    this.itinerary = TourPlanner.buildItinerary(selectedFloors, allFloors);
    this.stepIndex = 0;
    this.active = true;
    this.paused = false;
    this.transport.cancel();
    this.liftBuilder?.closeAllDoors?.();
    this.doorBuilder?.setTourClosedMode?.(true);
    this._openedDoors.clear();

    const startNode = this.navGraph.getNode(this.itinerary.startNodeId);
    this._currentNodeId = startNode.id;
    this._guidePos.copy(startNode.pos);
    this._activeFloor = startNode.floorNumber;

    // Initial welcoming orientation
    const firstStep = this.itinerary.steps[0];
    this._faceTargetFxFy(firstStep?.lookAtFxFy || [20, 10]);
    this._guideYaw = this._targetYaw;
    this.character.root.position.copy(this._guidePos);
    this.character.root.rotation.y = this._guideYaw;
    this.character.setVisible(true);

    this.tourCamera.resetTracking(this._guidePos, this._guideYaw);
    this.panel.setVisible(true);
    this.liftBuilder?.setTargetFloor?.(this._activeFloor, this.floorsData);
    this.onFloorChange?.(this._activeFloor);

    this._beginStep(0);
  }

  restart() {
    if (!this._cachedLaunchConfig) return;
    this.dialogue.stopSpeech();
    this.start(this._cachedLaunchConfig);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.paused = false;
    this.phase = 'idle';
    this.transport.cancel();
    this.doorBuilder?.setTourClosedMode?.(false);
    this._openedDoors.clear();
    this.dialogue.stopSpeech();
    this.panel.setVisible(false);
    this.character.setVisible(false);
    this.onExitCallback?.();
  }

  togglePause() {
    if (!this.active) return;
    this.paused = !this.paused;
    if (this.paused) {
      this.dialogue.stopSpeech();
      this.animCtrl.play('idle');
    }
    this._refreshPanel();
  }

  skipNext() {
    if (!this.active || !this.itinerary) return;
    this.dialogue.stopSpeech();
    this.transport.cancel();
    this.panel.hideTransportPrompt();

    // Advance cleanly past any immediate transport prompt to the next stop
    let nextIdx = this.stepIndex + 1;
    while (nextIdx < this.itinerary.steps.length && this.itinerary.steps[nextIdx].type === 'transport_auto_lift') {
      nextIdx++;
    }
    if (nextIdx >= this.itinerary.steps.length) {
      this.restart();
      return;
    }

    // If skipping out of a transport prompt, walk smoothly via default route to next stop
    const curStep = this.itinerary.steps[this.stepIndex];
    if (curStep?.type === 'transport_prompt') {
      this.chooseTransport(curStep.allowDuplexStair ? 'stairs' : 'stairs');
      return;
    }

    this._beginStep(nextIdx);
  }

  chooseTransport(choice) {
    if (!this.active || this.phase !== 'await_transport') return;
    const step = this.itinerary.steps[this.stepIndex];
    if (!step || step.type !== 'transport_prompt') return;

    this.panel.hideTransportPrompt();
    const targetStop = this.itinerary.steps[this.stepIndex + 1];

    if (choice === 'lift') {
      this.phase = 'transport_ride';
      const lobbyNode = this.transport.startLiftRide(step.fromFloor, step.toFloor, (arrivalNode) => {
        this._currentNodeId = arrivalNode.id;
        this._activeFloor = arrivalNode.floorNumber;
        this.onFloorChange?.(this._activeFloor);
        this.stepIndex++;
        if (this.stepIndex < this.itinerary.steps.length) {
          this._beginStep(this.stepIndex);
        }
      });
      // First walk smoothly to elevator wait node on current floor!
      const prePath = this.navGraph.findPath(this._currentNodeId, lobbyNode.id, { allowLift: false });
      this._pathQueue = prePath.slice(1);
      this._pendingTransportFn = () => {
        // Now handover to TransportManager state machine
      };
      this.dialogue.stopSpeech();
      this._showStatusSpeech(`Taking the Lift (${step.fromFloor === 0 ? 'G' : step.fromFloor + 'F'} → ${step.toFloor}F)`, `Follow me to the elevator doors — riding up to ${step.toFloor}F cleanly.`);
      return;
    }

    // Stairs chosen! Walk real stairwell path step by step cleanly
    const stairGoalId = targetStop ? targetStop.nodeId : `f${step.toFloor}_stair_arr`;
    const fullPath = this.navGraph.findPath(this._currentNodeId, stairGoalId, { allowLift: false });
    this.stepIndex++;
    const nextStop = this.itinerary.steps[this.stepIndex];
    this._startWalkToStop(nextStop, fullPath);
    const sName = step.allowDuplexStair ? 'internal open-riser Duplex U-staircase' : 'Main Dog-Leg Staircase';
    this._showStatusSpeech(`Walking Up (${step.fromFloor === 0 ? 'G' : step.fromFloor + 'F'} → ${step.toFloor}F)`, `Taking the ${sName} step by step up to ${step.toFloor}F!`);
  }

  _beginStep(idx) {
    this.stepIndex = idx;
    const step = this.itinerary.steps[idx];
    if (!step) {
      this.phase = 'complete';
      this.animCtrl.play('greet');
      return;
    }

    if (step.type === 'transport_prompt') {
      this.phase = 'await_transport';
      this._autoTransportTimer = 9.5;
      this.animCtrl.play('idle');
      this.panel.showTransportPrompt(step, this._autoTransportTimer);
      this._showStatusSpeech(
        `Level Transition (${step.fromFloor === 0 ? 'G' : step.fromFloor + 'F'} → ${step.toFloor}F)`,
        `Would you prefer to take the lift or walk up the staircase to Floor ${step.toFloor}? Tap TAKE LIFT or TAKE STAIRS whenever you are ready.`
      );
      return;
    }

    if (step.type === 'transport_auto_lift') {
      this.phase = 'transport_ride';
      this.transport.startLiftRide(step.fromFloor, step.toFloor, (arrivalNode) => {
        this._currentNodeId = arrivalNode.id;
        this._activeFloor = arrivalNode.floorNumber;
        this.onFloorChange?.(this._activeFloor);
        this._beginStep(idx + 1);
      });
      this._pathQueue = [];
      return;
    }

    // Regular destination stop: plan clean path from _currentNodeId
    const path = this.navGraph.findPath(this._currentNodeId, step.nodeId, { allowLift: false });
    if (path.length <= 1) {
      this._arriveAtStop(step);
    } else {
      this._startWalkToStop(step, path);
    }
  }

  _startWalkToStop(step, path) {
    this.phase = 'walk_path';
    this._pathQueue = path.slice(1);
    this._refreshPanel(step);
  }

  _arriveAtStop(step) {
    this._currentNodeId = step.nodeId;
    const node = this.navGraph.getNode(step.nodeId);
    if (node) {
      this._activeFloor = node.floorNumber;
      this.onFloorChange?.(this._activeFloor);
    }

    this.phase = 'present';
    this._faceTargetFxFy(step.lookAtFxFy);
    this.animCtrl.play(step.anim || 'explain');

    const script = this.dialogue.getScript(step.scriptKey);
    this._presentDuration = this.dialogue.estimateReadTimeSec(script.text);
    this._presentTimer = 0;

    this._refreshPanel(step);
    this.dialogue.speak(script.text, () => {
      if (this.active && !this.paused && this.phase === 'present') {
        this._presentTimer = Math.max(this._presentTimer, this._presentDuration - 0.65);
      }
    });
  }

  _showStatusSpeech(title, text) {
    const info = this._countStopIndices();
    this.panel.updateDialogue({
      title,
      text,
      index: info.curNum,
      total: info.totalStops,
      nextLabel: info.nextLabel,
      modeLabel: this.itinerary?.modeLabel,
      paused: this.paused,
      ttsEnabled: this.dialogue.ttsEnabled,
      muted: this.dialogue.muted,
      volume: this.dialogue.volume
    });
  }

  _countStopIndices() {
    if (!this.itinerary) return { curNum: 1, totalStops: 1, nextLabel: '' };
    const stopEntries = [];
    this.itinerary.steps.forEach((s, i) => {
      if (!s.type) stopEntries.push({ step: s, idx: i });
    });
    let curNum = 1;
    let nextLabel = '';
    for (let k = 0; k < stopEntries.length; k++) {
      if (stopEntries[k].idx <= this.stepIndex) curNum = k + 1;
      if (stopEntries[k].idx > this.stepIndex && !nextLabel) {
        nextLabel = this.dialogue.getScript(stopEntries[k].step.scriptKey).title;
      }
    }
    return { curNum, totalStops: Math.max(1, stopEntries.length), nextLabel };
  }

  _refreshPanel(activeStep = null) {
    const s = activeStep || this.itinerary?.steps[this.stepIndex];
    const info = this._countStopIndices();
    if (s && !s.type) {
      const script = this.dialogue.getScript(s.scriptKey);
      this.panel.updateDialogue({
        title: script.title,
        text: script.text,
        index: info.curNum,
        total: info.totalStops,
        nextLabel: info.nextLabel,
        modeLabel: this.itinerary?.modeLabel,
        paused: this.paused,
        ttsEnabled: this.dialogue.ttsEnabled,
        muted: this.dialogue.muted,
        volume: this.dialogue.volume
      });
    } else {
      this.panel.updateDialogue({
        title: this.panel.titleEl?.textContent || 'Guided Tour',
        text: this.panel.textEl?.textContent || '',
        index: info.curNum,
        total: info.totalStops,
        nextLabel: info.nextLabel,
        modeLabel: this.itinerary?.modeLabel,
        paused: this.paused,
        ttsEnabled: this.dialogue.ttsEnabled,
        muted: this.dialogue.muted,
        volume: this.dialogue.volume
      });
    }
  }

  _faceTargetFxFy(fxFy) {
    if (!fxFy) return;
    const tx = this.coords.toWorldX(fxFy[0]);
    const tz = this.coords.toWorldZ(fxFy[1]);
    const dx = tx - this._guidePos.x;
    const dz = tz - this._guidePos.z;
    if (Math.hypot(dx, dz) > 0.05) {
      this._targetYaw = Math.atan2(dx, dz);
    }
  }

  /**
   * Detects closed doors/gates ahead on the walking path, opens them smoothly as Rohan
   * approaches, pauses outside the threshold until open >= 84%, then closes behind him.
   * Returns true while waiting for a closed door to finish opening.
   */
  _handleDoorApproach(targetPos) {
    const records = this.doorBuilder?.doorRecords;
    if (!records || records.length === 0) return false;

    const dirX = targetPos.x - this._guidePos.x;
    const dirZ = targetPos.z - this._guidePos.z;
    const segLen = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / segLen;
    const uz = dirZ / segLen;

    let waitingForDoor = false;

    for (const rec of records) {
      if (rec.floorNumber !== this._activeFloor && !this._openedDoors.has(rec)) continue;
      if (Math.abs(rec.elevM - this._guidePos.y) > 2.2) continue;

      const toDoorX = rec.cx - this._guidePos.x;
      const toDoorZ = rec.cz - this._guidePos.z;
      const dist = Math.hypot(toDoorX, toDoorZ);

      // Keep previously opened doors/gates clear until BOTH Rohan and trailing TourCamera have passed through
      if (this._openedDoors.has(rec)) {
        const camX = this.camera?.position?.x ?? this._guidePos.x;
        const camZ = this.camera?.position?.z ?? this._guidePos.z;
        const camDist = Math.hypot(rec.cx - camX, rec.cz - camZ);
        const guideToDoorX = this._guidePos.x - rec.cx;
        const guideToDoorZ = this._guidePos.z - rec.cz;
        const camToDoorX = camX - rec.cx;
        const camToDoorZ = camZ - rec.cz;
        const camBehindDoor = (guideToDoorX * camToDoorX + guideToDoorZ * camToDoorZ) < 0;
        if (dist > 2.75 && (!camBehindDoor || camDist > 2.85)) {
          rec.targetOpen = 0.0;
          this._openedDoors.delete(rec);
        }
        continue;
      }

      if (rec.floorNumber !== this._activeFloor) continue;

      // Project onto movement ray to check whether this door lies directly ahead
      const proj = toDoorX * ux + toDoorZ * uz;
      const perp = Math.abs(toDoorX * uz - toDoorZ * ux);
      const isAhead = proj > -0.15 && proj < Math.min(1.85, segLen + 0.65) && perp < 0.72;
      if (!isAhead && dist > 0.90) continue;

      if (dist < 1.85) {
        rec.targetOpen = 1.0;
        this._openedDoors.add(rec);
        if (dist < 0.75 && rec.openAmount < 0.84) {
          this._targetYaw = Math.atan2(toDoorX, toDoorZ);
          waitingForDoor = true;
        }
      }
    }

    return waitingForDoor;
  }

  _moveTowards(targetPos, speedMps, dt, isStair = false) {
    const dx = targetPos.x - this._guidePos.x;
    const dy = targetPos.y - this._guidePos.y;
    const dz = targetPos.z - this._guidePos.z;
    const dist = Math.hypot(dx, dy, dz);
    const stepLen = speedMps * dt;

    if (Math.hypot(dx, dz) > 0.03) {
      this._targetYaw = Math.atan2(dx, dz);
    }

    if (dist <= stepLen + 0.025) {
      this._guidePos.copy(targetPos);
      return true;
    }

    const inv = 1 / dist;
    this._guidePos.x += dx * inv * stepLen;
    this._guidePos.y += dy * inv * stepLen;
    this._guidePos.z += dz * inv * stepLen;

    if (!isStair && this._guidePos.y >= 0.3) {
      this.navGraph.resolveCapsuleCollision(this._activeFloor, this._guidePos, 0.20);
    }
    return false;
  }

  _smoothRotateYaw(dt) {
    let diff = this._targetYaw - this._guideYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this._guideYaw += diff * Math.min(1, dt * 8.5);
  }

  update(dt) {
    if (!this.active) return;

    this.animCtrl.update(dt);
    this._smoothRotateYaw(dt);

    if (this.paused) {
      this.character.root.position.copy(this._guidePos);
      this.character.root.rotation.y = this._guideYaw;
      return;
    }

    let camMode = this._currentNodeId === 'ext_arrival' || this._currentNodeId === 'f5_sitout' ? 'exterior' : 'walk';
    let featureWorldPt = null;

    if (this.phase === 'await_transport') {
      const step = this.itinerary.steps[this.stepIndex];
      this._autoTransportTimer -= dt;
      this.panel.updateTransportCountdown(this._autoTransportTimer, step?.allowDuplexStair);
      if (this._autoTransportTimer <= 0) {
        this.chooseTransport('stairs');
      }
      camMode = 'present';
    } else if (this.phase === 'transport_ride') {
      if (this._pathQueue.length > 0) {
        const nextSeg = this._pathQueue[0];
        if (this._handleDoorApproach(nextSeg.node.pos)) {
          this.animCtrl.play('idle');
        } else {
          this.animCtrl.play('walk');
          this.animCtrl.setWalkRate(1.25, GUIDE_NOMINAL_SPEED.walk);
          if (this._moveTowards(nextSeg.node.pos, 1.25, dt, false)) {
            this._currentNodeId = nextSeg.node.id;
            this._pathQueue.shift();
          }
        }
      } else {
        const trState = this.transport.update(dt, this._guidePos, (tp, sp, dTime) => this._moveTowards(tp, sp, dTime, true));
        if (trState) {
          this.animCtrl.play(trState.animState);
          if (typeof trState.yaw === 'number') this._targetYaw = trState.yaw;
          camMode = trState.camMode || 'lift';
          if (trState.floorNumber !== this._activeFloor) {
            this._activeFloor = trState.floorNumber;
            this.onFloorChange?.(this._activeFloor);
          }
        }
      }
    } else if (this.phase === 'walk_path') {
      if (this._pathQueue.length === 0) {
        const stop = this.itinerary.steps[this.stepIndex];
        this._arriveAtStop(stop);
      } else {
        const seg = this._pathQueue[0];
        const isStair = seg.mode === 'stair_up' || seg.mode === 'stair_down' || seg.node.kind === 'stair_step';
        if (isStair) camMode = 'stair';
        if (this._handleDoorApproach(seg.node.pos)) {
          this.animCtrl.play('idle');
        } else {
          const speed = isStair ? GUIDE_NOMINAL_SPEED.climbStairs : 1.25;
          this.animCtrl.play(isStair ? 'climbStairs' : 'walk');
          this.animCtrl.setWalkRate(speed, isStair ? GUIDE_NOMINAL_SPEED.climbStairs : GUIDE_NOMINAL_SPEED.walk);
          if (seg.node.floorNumber !== this._activeFloor && seg.mode !== 'stair_up') {
            this._activeFloor = seg.node.floorNumber;
            this.onFloorChange?.(this._activeFloor);
          }
          if (this._moveTowards(seg.node.pos, speed, dt, isStair)) {
            this._currentNodeId = seg.node.id;
            this._activeFloor = seg.node.floorNumber;
            this._pathQueue.shift();
            if (this._pathQueue.length === 0) {
              const stop = this.itinerary.steps[this.stepIndex];
              this._arriveAtStop(stop);
            }
          }
        }
      }
    } else if (this.phase === 'present') {
      const stop = this.itinerary.steps[this.stepIndex];
      camMode = (stop?.nodeId === 'ext_arrival' || stop?.nodeId === 'f5_sitout') ? 'exterior' : 'present';
      if (stop?.lookAtFxFy) {
        featureWorldPt = new THREE.Vector3(
          this.coords.toWorldX(stop.lookAtFxFy[0]),
          this._guidePos.y + 1.25,
          this.coords.toWorldZ(stop.lookAtFxFy[1])
        );
      }
      this._presentTimer += dt;
      if (this._presentTimer >= this._presentDuration) {
        const nextIdx = this.stepIndex + 1;
        if (nextIdx >= this.itinerary.steps.length) {
          this.phase = 'complete';
          this.animCtrl.play('greet');
          this._showStatusSpeech('Architectural Tour Complete', 'We have explored every level cleanly! Click Restart anytime or End Tour to explore freely.');
        } else {
          this._beginStep(nextIdx);
        }
      }
    } else if (this.phase === 'complete') {
      camMode = 'exterior';
    }

    this.character.root.position.copy(this._guidePos);
    this.character.root.rotation.y = this._guideYaw;

    this.tourCamera.update(dt, {
      guidePos: this._guidePos,
      guideYaw: this._guideYaw,
      floorNumber: this._activeFloor,
      mode: camMode,
      featurePoint: featureWorldPt
    });
  }

  dispose() {
    this.stop();
    this.panel?.dispose();
    this.animCtrl?.dispose();
    this.character?.dispose();
  }
}

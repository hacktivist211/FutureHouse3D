import * as THREE from 'three';

export class CameraManager {
  constructor(camera, controls) {
    this.camera = camera;
    this.controls = controls;
    this.animating = false;
    this.animTime = 0;
    this.animDuration = 0.85;
    this.startPos = new THREE.Vector3();
    this.endPos = new THREE.Vector3();
    this.startTarget = new THREE.Vector3();
    this.endTarget = new THREE.Vector3();
  }

  flyTo(pos, target, duration = 0.85) {
    this.startPos.copy(this.camera.position);
    this.endPos.copy(pos);
    this.startTarget.copy(this.controls.orbit.target);
    this.endTarget.copy(target);
    this.animTime = 0;
    this.animDuration = duration;
    this.animating = true;
  }

  snapTo(pos, target) {
    this.animating = false;
    this.camera.position.copy(pos);
    this.controls.orbit.target.copy(target);
    this.controls.orbit.update();
  }

  zoomStep(factor) {
    const offset = this.camera.position.clone().sub(this.controls.orbit.target);
    offset.multiplyScalar(factor);
    const len = offset.length();
    if (len >= this.controls.orbit.minDistance && len <= this.controls.orbit.maxDistance) {
      this.camera.position.copy(this.controls.orbit.target).add(offset);
    }
  }

  update(dt) {
    if (!this.animating) return;
    this.animTime += dt;
    const t = Math.min(this.animTime / this.animDuration, 1);
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    this.camera.position.lerpVectors(this.startPos, this.endPos, ease);
    this.controls.orbit.target.lerpVectors(this.startTarget, this.endTarget, ease);
    this.controls.orbit.update();

    if (t >= 1) {
      this.animating = false;
    }
  }
}

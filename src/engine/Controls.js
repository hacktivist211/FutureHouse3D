import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * OrbitControls tailored for smooth architectural exploration around the Hero Residence:
 * - Keeps the orbit target centered comfortably on the property envelope
 * - Prevents the camera from getting trapped inside adjacent neighbor buildings without causing extreme close-ups
 */
export class Controls {
  constructor(camera, domElement) {
    this.camera = camera;
    this.orbit = new OrbitControls(camera, domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.075;
    this.orbit.rotateSpeed = 0.85;
    this.orbit.zoomSpeed = 1.05;
    this.orbit.panSpeed = 0.85;
    // Touch: one finger orbits, two-finger pinch zooms, two-finger drag pans.
    this.orbit.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN
    };
    // The canvas owns every touch gesture: no browser scroll / pinch-zoom / double-tap zoom fighting it.
    if (domElement?.style) {
      domElement.style.touchAction = 'none';
      domElement.style.webkitUserSelect = 'none';
      domElement.style.webkitTouchCallout = 'none';
    }
    // iOS Safari fires proprietary gesture events for pinch even with touch-action:none on some versions.
    this._preventGesture = (e) => e.preventDefault();
    this._domElement = domElement;
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      domElement?.addEventListener?.(type, this._preventGesture, { passive: false });
    }
    // Long-press on the canvas should not open the browser context menu / image callout on touch devices.
    this._preventContextMenu = (e) => { if (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents) e.preventDefault(); };
    domElement?.addEventListener?.('contextmenu', this._preventContextMenu);
    this.orbit.minDistance = 3.2;
    this.orbit.maxDistance = 54;
    this.orbit.maxPolarAngle = Math.PI * 0.488; // Stay comfortably above road plane
    this.orbit.minPolarAngle = 0.05;
    this.orbit.target.set(0, 7.6, 0);
    this.orbit.enablePan = true;
    this.orbit.screenSpacePanning = true;

    this._neighborBounds = [];
    this._heroCenter = new THREE.Vector3(0, 7.2, 0);
    this._tmpBox = new THREE.Box3();
  }

  setNeighborBounds(buildings = []) {
    // Only collide strictly against solid non-distant building volumes when AutoFocus isn't hiding them
    this._neighborBounds = buildings
      .filter((b) => !b.isDistant)
      .map((b) => ({ id: b.id, box: b.box, rec: b }));
  }

  setEnabled(enabled) {
    this.orbit.enabled = enabled;
  }

  setInsideRoomMode(inside) {
    this.orbit.minDistance = inside ? 0.45 : 3.2;
  }

  update(clampTargets = true, insideRoomView = false) {
    if (!this.orbit.enabled) return;
    this.setInsideRoomMode(insideRoomView);
    this.orbit.update();

    // Keep user gently anchored to the property envelope during exterior/floor inspection
    if (clampTargets && !insideRoomView) {
      this.orbit.target.x = THREE.MathUtils.clamp(this.orbit.target.x, -7.5, 7.5);
      this.orbit.target.y = THREE.MathUtils.clamp(this.orbit.target.y, 1.2, 18.0);
      this.orbit.target.z = THREE.MathUtils.clamp(this.orbit.target.z, -7.5, 7.5);

      // Gentle ground clearance above road/sidewalk
      if (this.camera.position.y < 0.75) {
        this.camera.position.y = 0.75;
      }

      // If neighboring buildings are visible & opaque, smoothly elevate over roof parapet rather than trapping camera inside walls
      for (const item of this._neighborBounds) {
        if (!item.rec.group.visible || item.rec.opacity < 0.5) continue;
        this._tmpBox.copy(item.box).expandByScalar(0.65);
        if (this._tmpBox.containsPoint(this.camera.position)) {
          const roofClearY = item.box.max.y + 0.9;
          const distToRoof = roofClearY - this.camera.position.y;
          if (distToRoof < 4.5) {
            // Lift softly above parapet edge instead of jarring radial snap into hero walls
            this.camera.position.y += distToRoof * 0.35;
          } else {
            // Smoothly step slightly outward radially outside neighbor facade
            const dir = this.camera.position.clone().sub(item.rec.center);
            dir.y = 0;
            if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
            dir.normalize();
            this.camera.position.addScaledVector(dir, 0.35);
          }
        }
      }
    }
  }

  dispose() {
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      this._domElement?.removeEventListener?.(type, this._preventGesture);
    }
    this._domElement?.removeEventListener?.('contextmenu', this._preventContextMenu);
    this.orbit.dispose();
  }
}

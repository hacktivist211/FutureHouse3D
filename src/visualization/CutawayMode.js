/**
 * Cutaway Mode:
 *   - Hides upper wall sections, lintels, and upper window panels above 3'-9" (1.15 m),
 *     leaving crisp capped architectural plan walls so interiors are unobstructed from every angle.
 */
export class CutawayMode {
  constructor() {
    this.enabled = false;
    this.upperParts = [];
  }

  registerUpperParts(parts) {
    for (const mesh of parts) {
      if (!mesh) continue;
      if (!mesh.userData) mesh.userData = {};
      mesh.userData.isCutawayUpper = true;
      mesh.visible = !this.enabled;
      this.upperParts.push(mesh);
    }
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    for (const mesh of this.upperParts) {
      mesh.visible = !this.enabled;
    }
  }
}

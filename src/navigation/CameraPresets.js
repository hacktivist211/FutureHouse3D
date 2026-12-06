import * as THREE from 'three';

export const ARCHITECTURAL_VIEWS = [
  // Exterior (9)
  { id: 'ext_ground_parking', group: 'Exterior Views', label: '00 · Ground Parking & Entry', mode: 'exterior' },
  { id: 'ext_hero_34', group: 'Exterior Views', label: '01 · Hero 3/4 Street View', mode: 'exterior' },
  { id: 'ext_front_elev', group: 'Exterior Views', label: '02 · East Elevation', mode: 'exterior' },
  { id: 'ext_pedestrian_arrival', group: 'Exterior Views', label: '03 · Gate & Plaque', mode: 'exterior' },
  { id: 'ext_ne_corridor', group: 'Exterior Views', label: '04 · NE Louvers', mode: 'exterior' },
  { id: 'ext_south_balcony', group: 'Exterior Views', label: '05 · SW Balconies', mode: 'exterior' },
  { id: 'ext_rear_west', group: 'Exterior Views', label: '06 · West Context', mode: 'exterior' },
  { id: 'ext_sitout_terrace', group: 'Exterior Views', label: '07 · 5F Sit-Out', mode: 'exterior' },
  { id: 'ext_bird_neighborhood', group: 'Exterior Views', label: '08 · Street Aerial', mode: 'exterior' },

  // Interior (13)
  { id: 'int_0f_foyer_garage', group: 'Interior Rooms', label: '00b · Ground Foyer & Stilt', mode: 'room' },
  { id: 'int_1bhk_living', group: 'Interior Rooms', label: '09 · F1 1BHK Living', mode: 'room' },
  { id: 'int_1bhk_bedroom', group: 'Interior Rooms', label: '10 · F1 1BHK Bedroom', mode: 'room' },
  { id: 'int_2bhk_living', group: 'Interior Rooms', label: '11 · F2 2BHK Living', mode: 'room' },
  { id: 'int_2bhk_master', group: 'Interior Rooms', label: '12 · F2 2BHK Master', mode: 'room' },
  { id: 'int_2bhk_kitchen', group: 'Interior Rooms', label: '13 · F3 2BHK Kitchen', mode: 'room' },
  { id: 'int_4f_foyer_lift', group: 'Interior Rooms', label: '14 · F4 Foyer & Lift', mode: 'room' },
  { id: 'int_4f_living', group: 'Interior Rooms', label: '15 · F4 Family Living', mode: 'room' },
  { id: 'int_4f_dining_void', group: 'Interior Rooms', label: '16 · F4 Dining & Stairs', mode: 'room' },
  { id: 'int_4f_pooja_kit', group: 'Interior Rooms', label: '17 · F4 Pooja & Kitchen', mode: 'room' },
  { id: 'int_5f_lounge_lift', group: 'Interior Rooms', label: '18 · F5 Lounge & Lift', mode: 'room' },
  { id: 'int_5f_master_suite', group: 'Interior Rooms', label: '19 · F5 Master Suite', mode: 'room' },
  { id: 'int_5f_theater', group: 'Interior Rooms', label: '20 · F5 Home Theater', mode: 'room' },

  // Architectural (6)
  { id: 'arch_top_plan', group: 'Architectural Studies', label: '21 · Top Blueprint', mode: 'exterior' },
  { id: 'arch_dollhouse_iso', group: 'Architectural Studies', label: '22 · 5F Dollhouse', mode: 'dollhouse' },
  { id: 'arch_cutaway_4f', group: 'Architectural Studies', label: '23 · F4 Cutaway Plan', mode: 'cutaway4' },
  { id: 'arch_exploded_stack', group: 'Architectural Studies', label: '24 · 5F Exploded Stack', mode: 'exploded' },
  { id: 'arch_lift_core', group: 'Architectural Studies', label: '25 · Lift Shaft Core', mode: 'dollhouse' },
  { id: 'arch_roof_solar', group: 'Architectural Studies', label: '26 · Solar & Pergola', mode: 'exterior' }
];

/**
 * Provides family-friendly camera viewpoints (Isometric, Front, Top, Floor Focus, Interior)
 * plus the 26 named architectural photography presets.
 */
export class CameraPresets {
  constructor(coords, cameraManager) {
    this.coords = coords;
    this.cameraManager = cameraManager;
  }

  resolveSelectedArray(selectedSpec) {
    if (selectedSpec === 'all') return [0, 1, 2, 3, 4, 5];
    if (selectedSpec === 'none' || selectedSpec == null) return [];
    if (typeof selectedSpec === 'number') return [selectedSpec];
    if (selectedSpec instanceof Set) return [...selectedSpec].sort((a, b) => a - b);
    if (Array.isArray(selectedSpec)) return [...selectedSpec].sort((a, b) => a - b);
    return [0, 1, 2, 3, 4, 5];
  }

  getFloorFocusSpec(selectedSpec, floorsData) {
    if (selectedSpec === 'all') {
      const topF = floorsData[floorsData.length - 1];
      const maxTop = topF ? this.coords.toWorldY(topF.elevationFt + topF.heightFt) : 18.8;
      return {
        isAll: true,
        isEmpty: false,
        nums: [0, 1, 2, 3, 4, 5],
        centerY: this.coords.toWorldY(31.5),
        spanY: maxTop
      };
    }
    const nums = this.resolveSelectedArray(selectedSpec);
    if (nums.length === 0) {
      return { isAll: false, isEmpty: true, nums: [], centerY: 7.5, spanY: 3.0 };
    }
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nums) {
      const f = floorsData.find((fl) => fl.floorNumber === n);
      if (!f) continue;
      minY = Math.min(minY, this.coords.toWorldY(f.elevationFt));
      maxY = Math.max(maxY, this.coords.toWorldY(f.elevationFt + f.heightFt));
    }
    if (!Number.isFinite(minY)) {
      return { isAll: false, isEmpty: false, nums, centerY: 7.5, spanY: 3.2 };
    }
    return {
      isAll: nums.length === 6,
      isEmpty: false,
      nums,
      centerY: (minY + maxY) * 0.5,
      spanY: Math.max(3.0, maxY - minY)
    };
  }

  getFloorFocusY(selectedFloor, floorsData) {
    return this.getFloorFocusSpec(selectedFloor, floorsData).centerY;
  }

  _computeFramingDistance(spec) {
    if (spec.isAll) return 35.0;
    const cam = this.cameraManager?.camera;
    const vFov = THREE.MathUtils.degToRad(cam?.fov || 45);
    const rawAspect = cam?.aspect || 1.77;
    const isPortrait = rawAspect < 0.85;
    const aspect = Math.max(isPortrait ? 0.45 : 0.55, rawAspect);
    const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);

    // Building footprint diagonal half-extent ~7.2 m; portrait screens fill horizontally slightly fuller
    const fillV = spec.nums.length === 1 ? 0.45 : 0.62;
    const fillH = isPortrait ? 0.84 : 0.64;
    const vDist = ((spec.spanY + 1.8) * 0.5) / (fillV * Math.tan(vFov * 0.5));
    const hDist = (isPortrait ? 6.6 : 7.6) / (fillH * Math.tan(hFov * 0.5));
    const minDist = spec.nums.length === 1 ? 15.8 : 18.4;
    return Math.max(minDist, vDist, hDist);
  }

  /**
   * Smoothly frames a single floor or any multi-floor combination while optionally preserving
   * the user's current horizontal orbit angle & comfortable vertical viewing pitch.
   */
  frameSelectedFloors(selectedSpec, floorsData, currentCamPos = null, currentTarget = null, preserveAngle = true, preferredDir = null) {
    const spec = this.getFloorFocusSpec(selectedSpec, floorsData);
    if (spec.isEmpty) return;

    const rawAspect = this.cameraManager?.camera?.aspect || 1.77;
    const isPortrait = rawAspect < 0.85;

    // Ground Floor isolated view avoids foreground tree canopy cleanly from front-gate open angle
    if (!spec.isAll && spec.nums.length === 1 && spec.nums[0] === 0) {
      const gTgt = new THREE.Vector3(0.0, 2.0, 0.2);
      const baseOffset = new THREE.Vector3(-8.4, 7.2, 16.3);
      if (isPortrait) baseOffset.multiplyScalar(1.65);
      const gPos = gTgt.clone().add(baseOffset);
      this.cameraManager.flyTo(gPos, gTgt);
      return;
    }

    const ty = spec.centerY;
    const dist = this._computeFramingDistance(spec);
    const target = new THREE.Vector3(0, ty, 0);
    const isMultiSubset = !spec.isAll && spec.nums.length > 1;

    if (preserveAngle && currentCamPos && currentTarget) {
      const dir = new THREE.Vector3().subVectors(currentCamPos, currentTarget);
      if (dir.lengthSq() > 0.25) {
        dir.normalize();
        // Stacked multi-floor views use a gentler pitch cap so upper slabs do not hide lower floors
        dir.y = THREE.MathUtils.clamp(dir.y, 0.24, isMultiSubset ? 0.48 : 0.70);
        dir.normalize();
        const pos = target.clone().addScaledVector(dir, dist);
        this.cameraManager.flyTo(pos, target);
        return;
      }
    }

    const defaultDir = preferredDir
      ? preferredDir.clone().normalize()
      : new THREE.Vector3(-0.56, 0.34, 0.80).normalize();
    const pos = target.clone().addScaledVector(defaultDir, dist);
    this.cameraManager.flyTo(pos, target);
  }

  resetToSelection(selectedFloor, floorsData) {
    const spec = this.getFloorFocusSpec(selectedFloor, floorsData);
    if (spec.isEmpty) return;
    if (spec.isAll) {
      this.goIsometric('all', floorsData);
      return;
    }
    this.frameSelectedFloors(selectedFloor, floorsData, null, null, false);
  }

  goIsometric(selectedFloor, floorsData, immediate = false) {
    const spec = this.getFloorFocusSpec(selectedFloor, floorsData);
    if (spec.isEmpty) return;
    if (spec.isAll) {
      // Balanced hero isometric view framing G + 5 levels + rooftop pergola + blue sky cleanly below top HUD
      const pos = new THREE.Vector3(-27.8, 12.6, 37.5);
      const target = new THREE.Vector3(0.4, 9.6, 0.0);
      if (immediate) this.cameraManager.snapTo(pos, target);
      else this.cameraManager.flyTo(pos, target);
      return;
    }
    this.frameSelectedFloors(selectedFloor, floorsData, null, null, false);
  }

  goFront(selectedFloor, floorsData) {
    const spec = this.getFloorFocusSpec(selectedFloor, floorsData);
    if (spec.isEmpty) return;
    const ty = spec.centerY;
    const dist = spec.isAll ? 31.0 : Math.max(17.5, this._computeFramingDistance(spec) * 1.05);
    const pos = new THREE.Vector3(0, ty + (spec.isAll ? 1.2 : 2.5), dist);
    const target = new THREE.Vector3(0, ty, 0);
    this.cameraManager.flyTo(pos, target);
  }

  goTop(selectedFloor, floorsData) {
    const spec = this.getFloorFocusSpec(selectedFloor, floorsData);
    if (spec.isEmpty) return;
    const ty = spec.isAll ? 12.0 : spec.centerY;
    const height = spec.isAll ? 34.0 : Math.max(22.0, 17.0 + spec.spanY * 1.1);
    const pos = new THREE.Vector3(0, ty + height, 0.05);
    const target = new THREE.Vector3(0, ty, 0);
    this.cameraManager.flyTo(pos, target);
  }

  goInteriorView(selectedFloor, floorsData) {
    const spec = this.getFloorFocusSpec(selectedFloor, floorsData);
    if (spec.isEmpty) return;
    if (spec.isAll) {
      const target = new THREE.Vector3(0, 10.5, 0);
      const pos = new THREE.Vector3(-14.5, 19.5, 16.5);
      this.cameraManager.flyTo(pos, target);
      return;
    }
    this.frameSelectedFloors(selectedFloor, floorsData, null, null, false);
  }

  _pt(fx, fy, worldY) {
    return new THREE.Vector3(this.coords.toWorldX(fx), worldY, this.coords.toWorldZ(fy));
  }

  goNamedPreset(id, floorsData) {
    const yFl = (n, offsetM = 1.55) => {
      const f = floorsData.find((fl) => fl.floorNumber === n);
      return (f ? this.coords.toWorldY(f.elevationFt) : 0) + offsetM;
    };

    const specs = {
      ext_ground_parking: {
        pos: this._pt(23.5, -15.5, 2.2),
        target: this._pt(14.5, 9.0, 1.85)
      },
      ext_hero_34: {
        pos: new THREE.Vector3(-27.8, 12.6, 37.5),
        target: new THREE.Vector3(0.4, 9.6, 0.0)
      },
      ext_front_elev: {
        pos: new THREE.Vector3(0.2, 9.8, 34.5),
        target: new THREE.Vector3(0.2, 9.5, 0.5)
      },
      ext_pedestrian_arrival: {
        pos: this._pt(29.5, -16.0, 1.85),
        target: this._pt(26.8, -0.5, 1.75)
      },
      ext_ne_corridor: {
        pos: new THREE.Vector3(17.5, 11.2, 20.5),
        target: new THREE.Vector3(3.5, 9.8, 2.5)
      },
      ext_south_balcony: {
        pos: new THREE.Vector3(-19.5, 12.2, -13.0),
        target: new THREE.Vector3(-3.2, 10.5, -3.5)
      },
      ext_rear_west: {
        pos: new THREE.Vector3(13.5, 13.5, -26.0),
        target: new THREE.Vector3(0.0, 9.2, -2.5)
      },
      ext_sitout_terrace: {
        pos: new THREE.Vector3(14.5, 19.6, 17.5),
        target: this._pt(27.5, 7.0, yFl(5, 1.4))
      },
      ext_bird_neighborhood: {
        pos: new THREE.Vector3(-30.0, 32.0, 34.0),
        target: new THREE.Vector3(0.0, 7.5, 2.0)
      },

      // Interior Room Eye-Level Photography
      int_0f_foyer_garage: {
        pos: this._pt(25.2, 2.2, yFl(0, 1.55)),
        target: this._pt(10.0, 16.5, yFl(0, 1.2))
      },
      int_1bhk_living: {
        pos: this._pt(22.0, 24.4, yFl(1, 1.55)),
        target: this._pt(14.5, 31.2, yFl(1, 1.05))
      },
      int_1bhk_bedroom: {
        pos: this._pt(11.6, 29.5, yFl(1, 1.55)),
        target: this._pt(5.5, 35.0, yFl(1, 0.95))
      },
      int_2bhk_living: {
        pos: this._pt(27.2, 10.6, yFl(2, 1.48)),
        target: this._pt(17.5, 4.2, yFl(2, 1.25))
      },
      int_2bhk_master: {
        pos: this._pt(11.8, 14.2, yFl(2, 1.55)),
        target: this._pt(4.5, 18.2, yFl(2, 0.95))
      },
      int_2bhk_kitchen: {
        pos: this._pt(10.6, 4.0, yFl(3, 1.58)),
        target: this._pt(5.2, 2.0, yFl(3, 0.92))
      },
      int_4f_foyer_lift: {
        pos: this._pt(27.0, 3.0, yFl(4, 1.55)),
        target: this._pt(21.0, 12.2, yFl(4, 1.25))
      },
      int_4f_living: {
        pos: this._pt(19.5, 21.0, yFl(4, 1.55)),
        target: this._pt(19.5, 33.5, yFl(4, 1.05))
      },
      int_4f_dining_void: {
        pos: this._pt(22.2, 11.4, yFl(4, 1.72)),
        target: this._pt(15.2, 18.0, yFl(4, 1.22))
      },
      int_4f_pooja_kit: {
        pos: this._pt(19.0, 10.2, yFl(4, 1.55)),
        target: this._pt(11.5, 4.2, yFl(4, 1.15))
      },
      int_5f_lounge_lift: {
        pos: this._pt(15.6, 20.6, yFl(5, 1.55)),
        target: this._pt(21.5, 14.8, yFl(5, 1.15))
      },
      int_5f_master_suite: {
        pos: this._pt(14.8, 24.4, yFl(5, 1.55)),
        target: this._pt(5.8, 31.8, yFl(5, 1.0))
      },
      int_5f_theater: {
        pos: this._pt(24.4, 24.4, yFl(5, 1.55)),
        target: this._pt(27.0, 35.5, yFl(5, 1.25))
      },

      // Architectural Studies
      arch_top_plan: {
        pos: new THREE.Vector3(0, 49.0, 0.06),
        target: new THREE.Vector3(0, 12.0, 0)
      },
      arch_dollhouse_iso: {
        pos: new THREE.Vector3(-17.8, 22.0, 21.2),
        target: new THREE.Vector3(0, 10.0, 0)
      },
      arch_cutaway_4f: {
        pos: new THREE.Vector3(-9.5, 23.8, 10.8),
        target: new THREE.Vector3(0, yFl(4, 0.8), 0)
      },
      arch_exploded_stack: {
        pos: new THREE.Vector3(-29.5, 25.0, 32.5),
        target: new THREE.Vector3(0.0, 12.2, 0.0)
      },
      arch_lift_core: {
        pos: new THREE.Vector3(14.0, 16.5, 13.5),
        target: this._pt(25.8, 15.2, 9.5)
      },
      arch_roof_solar: {
        pos: new THREE.Vector3(-11.0, 27.6, -13.0),
        target: new THREE.Vector3(0.5, 19.3, -1.5)
      }
    };

    const s = specs[id];
    if (s) {
      this.cameraManager.flyTo(s.pos, s.target);
    }
  }
}

import * as THREE from 'three';

/**
 * Calibrated astronomical Lighting controller driven continuously by solar/lunar position
 * and atmospheric twilight blend, ensuring seamless Day / Golden-Hour / Sunset / Blue-Hour / Night transitions
 * while strictly maintaining consistent material hues without daylight highlight washout.
 */
export class Lighting {
  constructor(scene, materials = null) {
    this.scene = scene;
    this.materials = materials;
    this.mode = 'day';
    this.interiorLights = [];
    this.exteriorAccents = [];
    this.extraWindowMats = [];
    this.windMaterials = [];
    this._interiorFillsEnabled = false;
    this._activeRoomView = false;
    this._qualityProfile = 'balanced';
    this._visibleFloors = new Set([0, 1, 2, 3, 4, 5]);
    this._focusPos = new THREE.Vector3(0, 6.5, 0);
    this._interiorCurve = 0;
    this._exteriorCurve = 0;
    this._baseHemiIntensity = 0.34;
    this._baseFillIntensity = 0.16;
    this._tmpLightPos = new THREE.Vector3();

    this.pool = null;
    this._buildCoreLights();
    this._ensurePool();
  }

  setInteriorFillsEnabled(enabled) {
    this._interiorFillsEnabled = !!enabled;
    this._refreshPointLightBudget();
  }

  updateVisibilityContext({
    qualityProfile,
    visibleFloors,
    activeRoomView,
    focusPos,
    interiorFillsEnabled
  } = {}) {
    if (qualityProfile) this._qualityProfile = qualityProfile;
    if (Array.isArray(visibleFloors)) this._visibleFloors = new Set(visibleFloors);
    if (typeof activeRoomView === 'boolean') this._activeRoomView = activeRoomView;
    if (typeof interiorFillsEnabled === 'boolean') this._interiorFillsEnabled = interiorFillsEnabled;
    if (focusPos) this._focusPos.copy(focusPos);
    this._refreshPointLightBudget();
  }

  /**
   * Fixed-size PointLight pool.
   *
   * Three.js bakes the number of visible point lights into every lit shader program, so any change
   * in that count (time of day, floor toggles, camera focus, hiding a floor that contains a lamp)
   * recompiles EVERY material — measured at ~20 s of main-thread stall on an Intel UHD / ANGLE-D3D11
   * laptop. Registered lamps are therefore "virtual": they never render themselves. Each refresh picks
   * the most relevant lamps and copies their parameters into a constant number of real pool lights
   * (unused slots get intensity 0), so the program cache key never changes after startup.
   */
  static POOL_CAPS = {
    high: { int: 16, ext: 12 },
    balanced: { int: 14, ext: 10 },
    mobile_mid: { int: 10, ext: 8 },
    mobile_low: { int: 6, ext: 4 }
  };

  _ensurePool() {
    const caps = Lighting.POOL_CAPS[this._qualityProfile] || Lighting.POOL_CAPS.balanced;
    const size = caps.int + caps.ext;
    if (this.pool && this.pool.length === size) return caps;
    for (const l of this.pool || []) this.scene.remove(l);
    this.pool = [];
    for (let i = 0; i < size; i++) {
      const pl = new THREE.PointLight(0xffffff, 0, 10, 2);
      pl.name = `PooledPointLight_${i}`;
      pl.castShadow = false;
      pl.userData.source = null;
      this.scene.add(pl);
      this.pool.push(pl);
    }
    return caps;
  }

  _isSourceShown(light) {
    // Source lamps are permanently hidden; honour their ancestors' visibility (floor/interior groups).
    let p = light.parent;
    while (p) {
      if (!p.visible) return false;
      p = p.parent;
    }
    return true;
  }

  _refreshPointLightBudget() {
    const caps = this._ensurePool();

    // Daylight: subtle architectural bounce lift when inside or inspecting cutaways
    const needsDayInteriorLift = this._interiorFillsEnabled && this._interiorCurve <= 0.04 && !this._activeRoomView;
    this.hemiLight.intensity = this._baseHemiIntensity + (needsDayInteriorLift ? 0.11 : 0);
    this.fillLight.intensity = this._baseFillIntensity + (needsDayInteriorLift ? 0.08 : 0);

    const pickByGroups = (sources, minIntensity, cap, enabled, groupFn, out) => {
      if (!enabled || cap <= 0) return;
      const byGroup = new Map();
      const all = [];
      for (const l of sources) {
        l.visible = false;
        const fl = l.userData?.floorNumber;
        if (fl !== undefined && !this._visibleFloors.has(fl)) continue;
        if (l.intensity <= minIntensity || !this._isSourceShown(l)) continue;
        l.getWorldPosition(this._tmpLightPos);
        const distSq = this._tmpLightPos.distanceToSquared(this._focusPos);
        const prio = l.userData?.priority ?? 1.0;
        const item = { light: l, distSq, score: distSq / Math.max(0.35, prio) };
        all.push(item);
        const gk = groupFn(l);
        if (!byGroup.has(gk)) byGroup.set(gk, []);
        byGroup.get(gk).push(item);
      }
      const picked = new Set();
      // Pass 1: fair round-robin distribution across every visible floor / lighting zone
      for (const list of byGroup.values()) {
        list.sort((a, b) => a.score - b.score);
      }
      const queues = [...byGroup.values()];
      let round = 0;
      while (picked.size < cap && round < 4) {
        let progressed = false;
        for (const q of queues) {
          if (picked.size >= cap) break;
          if (round < q.length && !picked.has(q[round].light)) {
            picked.add(q[round].light);
            out.push(q[round].light);
            progressed = true;
          }
        }
        if (!progressed) break;
        round++;
      }
      // Pass 2: fill any remaining budget by closest focus distance + priority
      if (picked.size < cap) {
        all.sort((a, b) => a.score - b.score);
        for (const item of all) {
          if (picked.size >= cap) break;
          if (!picked.has(item.light)) {
            picked.add(item.light);
            out.push(item.light);
          }
        }
      }
    };

    for (const l of this.interiorLights) l.visible = false;
    for (const l of this.exteriorAccents) l.visible = false;
    const chosen = [];
    const interiorActive = this._activeRoomView || this._interiorCurve > 0.03 || this._interiorFillsEnabled;
    pickByGroups(
      this.interiorLights,
      0.01,
      caps.int,
      interiorActive,
      (l) => (this._activeRoomView ? 'room' : String(l.userData?.floorNumber ?? 'g')),
      chosen
    );
    pickByGroups(
      this.exteriorAccents,
      0.015,
      caps.ext,
      this._exteriorCurve > 0.02,
      (l) => String(l.userData?.zone || l.userData?.floorNumber || 'ext'),
      chosen
    );

    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].userData.source = chosen[i] || null;
    }
    this.syncPool();
  }

  /** Cheap per-frame copy of the chosen lamps' live parameters (handles exploded-view motion). */
  syncPool() {
    if (!this.pool) return;
    for (const pl of this.pool) {
      const src = pl.userData.source;
      if (!src) {
        pl.intensity = 0;
        continue;
      }
      src.getWorldPosition(pl.position);
      pl.color.copy(src.color);
      pl.intensity = this._isSourceShown(src) ? src.intensity : 0;
      pl.distance = src.distance;
      pl.decay = src.decay;
    }
  }

  getPointLightPoolSize() {
    return this.pool?.length || 0;
  }

  setMaterials(materials) {
    this.materials = materials;
  }

  registerDynamicWindowMat(mat, scale = 1.0) {
    this.extraWindowMats.push({ mat, scale });
  }

  registerWindMaterial(uniformsRef) {
    this.windMaterials.push(uniformsRef);
  }

  _buildCoreLights() {
    this.hemiLight = new THREE.HemisphereLight(0xbcd6f2, 0x6f6559, 0.34);
    this.hemiLight.position.set(0, 35, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff2dc, 1.75);
    this.sunLight.position.set(-22, 34, 28);
    this.sunLight.target.position.set(0, 6.8, 0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 125;
    const d = 27;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.014;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0xc9dff6, 0.16);
    this.fillLight.position.set(24, 18, -22);
    this.scene.add(this.fillLight);
  }

  registerInteriorLight(light) {
    light.visible = false; // virtual source; rendered through the fixed pool
    this.interiorLights.push(light);
  }

  registerExteriorAccent(light) {
    light.visible = false;
    this.exteriorAccents.push(light);
  }

  setShadowMapSize(size) {
    if (this.sunLight.shadow.mapSize.x !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  /**
   * Smoothly drives lighting colors, intensities, shadow caster direction (sun vs moon),
   * interior lighting, facade sconces, streetlights, and window lights from astronomical state.
   */
  applyContinuousState({
    sunDir,
    sunAltDeg,
    moonDir,
    moonAltDeg,
    moonFraction = 0.5,
    sunColor,
    skyColor,
    groundColor,
    sunIntensity,
    hemiIntensity,
    fillIntensity,
    envIntensity,
    artificialMix, // 0 (full day) -> 1 (full night)
    modeLabel
  }) {
    this.mode = modeLabel || (artificialMix > 0.7 ? 'night' : (artificialMix > 0.25 ? 'evening' : 'day'));

    this.hemiLight.color.copy(skyColor);
    this.hemiLight.groundColor.copy(groundColor);
    this.hemiLight.intensity = hemiIntensity;

    // Crossfade primary shadow caster smoothly between Sun (above -1 deg) and Moon (night)
    if (sunAltDeg > -1.0) {
      const clampedAlt = Math.max(sunAltDeg, 2.5); // keep shadow caster cleanly above ground near horizon
      const horizLen = Math.hypot(sunDir.x, sunDir.z) || 1e-4;
      const radAlt = (clampedAlt * Math.PI) / 180;
      const cA = Math.cos(radAlt);
      const effDir = new THREE.Vector3(
        (sunDir.x / horizLen) * cA,
        Math.sin(radAlt),
        (sunDir.z / horizLen) * cA
      );
      this.sunLight.position.copy(effDir).multiplyScalar(54);
      this.sunLight.position.y += 5.5;
      this.sunLight.color.copy(sunColor);
      this.sunLight.intensity = sunIntensity;
    } else {
      const mAlt = Math.max(moonAltDeg, 16.0);
      const horizLen = Math.hypot(moonDir.x, moonDir.z) || 1e-4;
      const radAlt = (mAlt * Math.PI) / 180;
      const cA = Math.cos(radAlt);
      const effMoon = new THREE.Vector3(
        (moonDir.x / horizLen) * cA,
        Math.sin(radAlt),
        (moonDir.z / horizLen) * cA
      );
      this.sunLight.position.copy(effMoon).multiplyScalar(52);
      this.sunLight.position.y += 5.5;
      this.sunLight.color.setHex(0x7592cc);
      const nightMoonFade = THREE.MathUtils.smoothstep(moonAltDeg, -4, 18);
      const lunarPhaseScale = 0.25 + 0.75 * THREE.MathUtils.clamp(moonFraction, 0, 1);
      this.sunLight.intensity = 0.16 + 0.38 * nightMoonFade * lunarPhaseScale;
    }
    this.sunLight.target.position.set(0, 6.8, 0);

    // Subtle cool sky fill opposite sun vector
    this.fillLight.position.set(-this.sunLight.position.x * 0.65, 18, -this.sunLight.position.z * 0.65);
    this.fillLight.color.copy(skyColor).lerp(new THREE.Color(0x5d729c), artificialMix * 0.7);
    this._baseHemiIntensity = hemiIntensity;
    this._baseFillIntensity = fillIntensity;

    this.scene.environmentIntensity = envIntensity;

    // Smooth artificial residential lighting progression across sunset/dusk
    const interiorCurve = THREE.MathUtils.smoothstep(artificialMix, 0.12, 0.85);
    const exteriorCurve = THREE.MathUtils.smoothstep(artificialMix, 0.22, 0.82);
    this._interiorCurve = interiorCurve;
    this._exteriorCurve = exteriorCurve;

    for (const l of this.interiorLights) {
      const baseVal = l.userData.baseIntensity ?? l.userData.nightIntensity ?? 1.40;
      const dayVal = l.userData.dayIntensity ?? (this._interiorFillsEnabled ? baseVal * 0.24 : 0.08);
      const nightVal = l.userData.nightIntensity ?? baseVal;
      l.intensity = THREE.MathUtils.lerp(dayVal, nightVal, interiorCurve);
    }

    for (const l of this.exteriorAccents) {
      const nightVal = l.userData.nightIntensity ?? 1.65;
      l.intensity = nightVal * exteriorCurve;
    }

    this._refreshPointLightBudget();

    const dayGlow = this._interiorFillsEnabled ? 0.22 : 0.07;
    this._updateEmissives(
      THREE.MathUtils.lerp(dayGlow, 1.28, Math.max(interiorCurve * 0.85, exteriorCurve)),
      1.18 * exteriorCurve,
      1.55 * exteriorCurve,
      1.15 * exteriorCurve
    );
  }

  _updateEmissives(warmInt, neighborWinInt, streetLampInt, vehicleLightInt) {
    const m = this.materials;
    if (!m) return;
    if (m.warmEmissive) m.warmEmissive.emissiveIntensity = warmInt;
    if (m.neighborWindowLit) m.neighborWindowLit.emissiveIntensity = neighborWinInt;
    if (m.neighborWindowLitSoft) m.neighborWindowLitSoft.emissiveIntensity = neighborWinInt * 0.62;
    if (m.neighborWindowLitAmber) m.neighborWindowLitAmber.emissiveIntensity = neighborWinInt * 0.92;
    for (const item of this.extraWindowMats) {
      item.mat.emissiveIntensity = neighborWinInt * item.scale;
    }
    if (m.streetLampGlow) m.streetLampGlow.emissiveIntensity = streetLampInt;
    if (m.carHeadlight) m.carHeadlight.emissiveIntensity = vehicleLightInt;
    if (m.carTaillight) m.carTaillight.emissiveIntensity = vehicleLightInt * 0.95;
  }
}

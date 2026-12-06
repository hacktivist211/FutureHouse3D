import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { SolarLunarCalculator, TIME_PRESETS } from './SolarLunarCalculator.js';
import { CloudLayer } from './CloudLayer.js';
import { MoonRenderer } from './MoonRenderer.js';
import { SunRenderer } from './SunRenderer.js';

/**
 * Dynamic Bengaluru Date & Time Astronomical Sky Controller:
 * - Wraps true solar/lunar ephemeris for any chosen calendar date & IST time
 * - Coordinates visible Sun photosphere + corona, Sun-terminator Moon phases, fading stars,
 *   multi-strata clouds, directional sunlight/moonlight, and CubeCamera sky/street reflection probes.
 */
export class EnvironmentManager {
  constructor(scene, lighting, renderer = null, camera = null, options = {}) {
    this.scene = scene;
    this.lighting = lighting;
    this.renderer = renderer;
    this.camera = camera;
    this.solarCalc = new SolarLunarCalculator({ dateStr: '2026-12-01' });

    this.dateStr = '2026-12-01';
    this.timeHours = 9.5; // Default crisp Bengaluru Morning daylight
    this.mode = 'day'; // 'day' | 'evening' | 'night'
    this._lastPmremSunY = -99;
    this._lastPmremDate = '';
    this._pmremPending = false;
    this._pmremTimer = 0;
    this._probeHideObjects = [];
    this._lastAstro = null;

    this._initSky();
    this._initStars();
    this._initCelestialAndClouds();

    this.setTimeHours(this.timeHours, !options.deferInitialPmrem);
  }

  setProbeHideObjects(objects = [], refreshProbe = true) {
    this._probeHideObjects = objects.filter(Boolean);
    if (refreshProbe) {
      this._refreshReflectionProbe(true);
    }
  }

  _initSky() {
    this.sky = new Sky();
    this.sky.scale.setScalar(1200);
    this._skyNightUniform = { value: 0.0 };
    this._skyDayBlueUniform = { value: 1.0 };
    this.sky.material.uniforms.uNightSkyMix = this._skyNightUniform;
    this.sky.material.uniforms.uDayBlueMix = this._skyDayBlueUniform;
    this.sky.material.customProgramCacheKey = () => 'futurehouse_sky_v3';
    this.sky.material.onBeforeCompile = (shader) => {
      shader.uniforms.uNightSkyMix = this._skyNightUniform;
      shader.uniforms.uDayBlueMix = this._skyDayBlueUniform;
      shader.fragmentShader = shader.fragmentShader.replace(
        'varying vec3 vWorldPosition;',
        `varying vec3 vWorldPosition;
        uniform float uNightSkyMix;
        uniform float uDayBlueMix;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        'gl_FragColor = vec4( retColor, 1.0 );',
        `vec3 skyDir = normalize( vWorldPosition - cameraPosition );
        float zenithF = smoothstep( 0.0, 0.42, max( 0.0, skyDir.y ) );
        // Lush deep cobalt zenith blending cleanly to crisp cerulean horizon
        vec3 azureSky = mix( vec3( 0.46, 0.72, 0.96 ), vec3( 0.11, 0.39, 0.82 ), zenithF );
        retColor = mix( retColor, mix( retColor * 0.44, azureSky, 0.82 ), uDayBlueMix );
        vec3 nightGrad = mix( vec3( 0.032, 0.052, 0.115 ), vec3( 0.005, 0.011, 0.032 ), zenithF );
        retColor = mix( retColor, nightGrad, uNightSkyMix );
        gl_FragColor = vec4( retColor, 1.0 );`
      );
    };
    this.scene.add(this.sky);

    // Fallback earth-balanced Sky probe prior to CubeCamera world probe readiness
    this._envScene = new THREE.Scene();
    this._envSky = new Sky();
    this._envSky.scale.setScalar(100);
    this._envScene.add(this._envSky);

    this._envGroundMat = new THREE.MeshBasicMaterial({ color: 0x5d5347 });
    const groundDisc = new THREE.Mesh(new THREE.CircleGeometry(95, 32), this._envGroundMat);
    groundDisc.rotation.x = -Math.PI / 2;
    groundDisc.position.y = -0.5;
    this._envScene.add(groundDisc);
  }

  _initStars() {
    const count = 750;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = (Math.sin(i * 17.3) * 0.5 + 0.5) * Math.PI * 2;
      const phi = Math.acos(0.03 + (Math.cos(i * 53.7) * 0.5 + 0.5) * 0.92);
      const r = 740;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf2f6ff,
      size: 2.0,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.0,
      fog: false
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.visible = false;
    this.scene.add(this.stars);
  }

  _initCelestialAndClouds() {
    this.sun = new SunRenderer();
    this.scene.add(this.sun.group);

    this.cloudLayer = new CloudLayer();
    this.scene.add(this.cloudLayer.mesh);

    this.moon = new MoonRenderer();
    this.scene.add(this.moon.group);
  }

  setDate(dateStr, immediatePmrem = true) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    this.dateStr = dateStr;
    this.solarCalc.setDate(dateStr);
    this.setTimeHours(this.timeHours, immediatePmrem);
  }

  setMode(mode) {
    const events = this.solarCalc.getDayEvents(this.dateStr);
    if (mode === 'day') this.setTimeHours(9.5, true);
    else if (mode === 'evening') {
      const gh = events.goldenHour?.hours;
      this.setTimeHours(typeof gh === 'number' ? gh : 17.45, true);
    } else if (mode === 'night') this.setTimeHours(21.5, true);
  }

  setPreset(presetId) {
    const p = TIME_PRESETS.find((t) => t.id === presetId);
    if (!p) return;
    if (p.solarEvent) {
      const events = this.solarCalc.getDayEvents(this.dateStr);
      const ev = events[p.solarEvent];
      if (ev && typeof ev.hours === 'number') {
        this.setTimeHours(ev.hours, true);
        return;
      }
    }
    this.setTimeHours(p.hours, true);
  }

  getPresetResolvedHours(presetId) {
    const p = TIME_PRESETS.find((t) => t.id === presetId);
    if (!p) return 9.5;
    if (p.solarEvent) {
      const events = this.solarCalc.getDayEvents(this.dateStr);
      const ev = events[p.solarEvent];
      if (ev && typeof ev.hours === 'number') return ev.hours;
    }
    return p.hours;
  }

  getFormattedTime() {
    const totalMins = Math.round((((this.timeHours % 24) + 24) % 24) * 60) % 1440;
    const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
    const mm = String(totalMins % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  getTimeLabel() {
    const alt = this._lastAstro?.sunAltDeg ?? 35;
    const h = this.timeHours;
    if (alt < -6.0) return 'Night';
    if (alt < 0.0) return h < 12 ? 'Dawn' : 'Blue Hour';
    if (alt < 4.5) return h < 12 ? 'Sunrise' : 'Sunset';
    if (alt < 15.0) return h < 12 ? 'Morning' : 'Golden Hour';
    if (h < 11.4) return 'Morning';
    if (h < 13.8) return 'Solar Noon';
    return 'Afternoon';
  }

  getAstroSummary() {
    const a = this._lastAstro || this.solarCalc.compute(this.timeHours, this.dateStr);
    const ev = a.events || this.solarCalc.getDayEvents(this.dateStr);
    return {
      dateStr: this.dateStr,
      timeHours: this.timeHours,
      formattedTime: this.getFormattedTime(),
      timeLabel: this.getTimeLabel(),
      sunAltDeg: Math.round(a.sunAltDeg * 10) / 10,
      sunAzDeg: Math.round(a.sunAzDeg * 10) / 10,
      sunCompass: a.sunCompass,
      sunriseClock: ev.sunrise?.clock || '--:--',
      solarNoonClock: ev.solarNoon?.clock || '--:--',
      sunsetClock: ev.sunset?.clock || '--:--',
      moonPhaseName: a.moonPhaseName,
      moonFractionPct: Math.round((a.moonFraction || 0) * 100),
      moonAltDeg: Math.round(a.moonAltDeg * 10) / 10,
      moonCompass: a.moonCompass,
      moonriseClock: ev.moonrise?.clock || '--:--',
      moonsetClock: ev.moonset?.clock || '--:--',
      presetClocks: TIME_PRESETS.reduce((acc, p) => {
        const hrs = this.getPresetResolvedHours(p.id);
        const mins = Math.round((((hrs % 24) + 24) % 24) * 60) % 1440;
        acc[p.id] = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
        return acc;
      }, {})
    };
  }

  _refreshReflectionProbe(useWorldProbe = true) {
    if (!this.renderer) return;
    const qp = this.renderer.qualityProfile;
    const fastSkyProbe = this.renderer._isSoftwareWebGL || qp === 'mobile_mid' || qp === 'mobile_low';
    if (!fastSkyProbe && useWorldProbe && this._probeHideObjects.length > 0 && typeof this.renderer.updateEnvironmentFromProbe === 'function') {
      this.renderer.updateEnvironmentFromProbe(this.scene, this._probeHideObjects, this._envScene);
    } else {
      this.renderer.updateEnvironmentFromScene?.(this._envScene);
    }
  }

  /**
   * Smoothly drives sky scattering, visible Sun disc & corona, astronomical Moon phase,
   * cloud shading, starfield, directional light vectors, fog, exposure, and reflections.
   */
  setTimeHours(hours, immediatePmrem = false) {
    this.timeHours = ((hours % 24) + 24) % 24;
    const astro = this.solarCalc.compute(this.timeHours, this.dateStr);
    this._lastAstro = astro;
    const { sunDir, sunAltDeg, moonDir, moonAltDeg, moonFraction } = astro;

    const dayBlend = THREE.MathUtils.smoothstep(sunAltDeg, -2.0, 22.0);
    const horizonGlow =
      THREE.MathUtils.smoothstep(sunAltDeg, -6.5, 1.5) *
      (1.0 - THREE.MathUtils.smoothstep(sunAltDeg, 7.0, 22.0));
    const nightMix = 1.0 - THREE.MathUtils.smoothstep(sunAltDeg, -8.0, 6.0);
    const artificialMix = 1.0 - THREE.MathUtils.smoothstep(sunAltDeg, -4.5, 11.5);

    if (nightMix > 0.65) this.mode = 'night';
    else if (horizonGlow > 0.25 || sunAltDeg < 16.0) this.mode = 'evening';
    else this.mode = 'day';

    // Sky scattering parameters
    const turbidity = THREE.MathUtils.lerp(0.88, 7.6, horizonGlow) + nightMix * 1.5;
    const rayleigh = THREE.MathUtils.lerp(2.75, 3.45, horizonGlow) * (1.0 - nightMix * 0.85) + 0.30 * nightMix;
    const mieCoeff = THREE.MathUtils.lerp(0.0008, 0.011, horizonGlow) * (1.0 - nightMix * 0.75);
    const mieG = THREE.MathUtils.lerp(0.76, 0.88, horizonGlow);

    const uSky = this.sky.material.uniforms;
    uSky.turbidity.value = turbidity;
    uSky.rayleigh.value = rayleigh;
    uSky.mieCoefficient.value = mieCoeff;
    uSky.mieDirectionalG.value = mieG;
    uSky.sunPosition.value.copy(sunDir);
    if (this._skyDayBlueUniform) {
      this._skyDayBlueUniform.value = THREE.MathUtils.clamp(dayBlend * (1.0 - horizonGlow) * (1.0 - nightMix), 0, 1);
    }
    if (this._skyNightUniform) {
      this._skyNightUniform.value = nightMix;
    }

    // Fallback probe clamped sun direction
    const probeAltDeg = Math.max(sunAltDeg, -6);
    const clampedProbeAlt = probeAltDeg > 26 ? 26 + (probeAltDeg - 26) * 0.25 : probeAltDeg;
    const hLen = Math.max(1e-4, Math.hypot(sunDir.x, sunDir.z));
    const pCos = Math.cos(clampedProbeAlt * Math.PI / 180);
    const probeDir = new THREE.Vector3(
      pCos * (sunDir.x / hLen),
      Math.sin(clampedProbeAlt * Math.PI / 180),
      pCos * (sunDir.z / hLen)
    );

    const uEnv = this._envSky.material.uniforms;
    uEnv.turbidity.value = turbidity;
    uEnv.rayleigh.value = rayleigh;
    uEnv.mieCoefficient.value = THREE.MathUtils.lerp(0.0005, 0.0022, horizonGlow);
    uEnv.mieDirectionalG.value = 0.72;
    uEnv.sunPosition.value.copy(probeDir);

    // Colors
    const noonSunCol = new THREE.Color(0xfff5e4);
    const goldenSunCol = new THREE.Color(0xffae66);
    const sunColor = noonSunCol.clone().lerp(goldenSunCol, horizonGlow);

    const daySkyCol = new THREE.Color(0xbcd6f2);
    const eveSkyCol = new THREE.Color(0xdcb4aa);
    const nightSkyCol = new THREE.Color(0x263554);
    const skyColor = daySkyCol.clone().lerp(eveSkyCol, horizonGlow).lerp(nightSkyCol, nightMix);

    const dayGroundCol = new THREE.Color(0x6c6156);
    const eveGroundCol = new THREE.Color(0x4b3f38);
    const nightGroundCol = new THREE.Color(0x181615);
    const groundColor = dayGroundCol.clone().lerp(eveGroundCol, horizonGlow).lerp(nightGroundCol, nightMix);

    const probeGround = new THREE.Color(0x5d5347).lerp(new THREE.Color(0x453b34), horizonGlow).lerp(new THREE.Color(0x141720), nightMix);
    this._envGroundMat.color.copy(probeGround);

    const cloudFactor = this.cloudLayer.getCloudSunFactor();
    const highSunBoost = THREE.MathUtils.smoothstep(sunAltDeg, 12, 72) * 0.24;
    const sunIntensity = ((1.64 + highSunBoost) * dayBlend + 1.20 * horizonGlow * (1.0 - nightMix)) * cloudFactor;
    const hemiIntensity = THREE.MathUtils.lerp(0.36, 0.48, horizonGlow) * (1.0 - nightMix) + 0.42 * nightMix;
    const fillIntensity = THREE.MathUtils.lerp(0.18, 0.27, horizonGlow) * (1.0 - nightMix) + 0.22 * nightMix;
    const envIntensity = THREE.MathUtils.lerp(0.32, 0.39, horizonGlow) * (1.0 - nightMix) + 0.27 * nightMix;
    const exposure = THREE.MathUtils.lerp(0.88, 0.97, horizonGlow) * (1.0 - nightMix) + 1.08 * nightMix;

    const fogDay = new THREE.Color(0xb4cee8);
    const fogSunset = new THREE.Color(0xdba78e);
    const fogBlue = new THREE.Color(0x3a4c6e);
    const fogNight = new THREE.Color(0x0f1624);
    const blueHourFactor =
      THREE.MathUtils.smoothstep(sunAltDeg, -10, -2) *
      (1.0 - THREE.MathUtils.smoothstep(sunAltDeg, -2, 4));
    const fogCol = fogDay.clone().lerp(fogSunset, horizonGlow).lerp(fogBlue, blueHourFactor).lerp(fogNight, nightMix);
    const fogDensity = 0.00036 + horizonGlow * 0.00090 + nightMix * 0.00140;
    this.scene.fog = new THREE.FogExp2(fogCol.getHex(), fogDensity);

    const starAlpha = (1.0 - THREE.MathUtils.smoothstep(sunAltDeg, -8.5, 1.5)) * 0.92;
    if (starAlpha > 0.01) {
      this.stars.visible = true;
      this.stars.material.opacity = starAlpha;
    } else {
      this.stars.visible = false;
    }

    // Visible Sun, Astronomical Moon & Clouds
    this.sun.update({ sunDir, sunAltDeg, nightMix, camera: this.camera });
    this.moon.update({ moonDir, moonAltDeg, nightMix, sunDir, moonFraction });

    const moonLight = THREE.MathUtils.smoothstep(moonAltDeg, -2, 18) * (0.25 + 0.75 * moonFraction);
    const cloudOpacity = THREE.MathUtils.lerp(0.70, 0.80, horizonGlow) * (1.0 - nightMix * 0.44);
    this._latestCloudArgs = { sunDir, moonDir, sunColor, ambientColor: skyColor, nightMix, cloudOpacity, moonLight };
    this.cloudLayer.update(0, this._latestCloudArgs);

    this.lighting.applyContinuousState({
      sunDir,
      sunAltDeg,
      moonDir,
      moonAltDeg,
      moonFraction,
      sunColor,
      skyColor,
      groundColor,
      sunIntensity,
      hemiIntensity,
      fillIntensity,
      envIntensity,
      artificialMix,
      modeLabel: this.mode
    });

    if (this.renderer) {
      this.renderer.setExposure?.(exposure);
      this.renderer.setBloomMode?.(this.mode, nightMix);
      if (immediatePmrem || this._lastPmremDate !== this.dateStr || Math.abs(sunDir.y - this._lastPmremSunY) > 0.12) {
        this._refreshReflectionProbe(this._probeHideObjects.length > 0);
        this._lastPmremSunY = sunDir.y;
        this._lastPmremDate = this.dateStr;
        this._pmremPending = false;
      } else {
        this._pmremPending = true;
        this._pmremTimer = 0.14;
      }
    }
  }

  update(dt) {
    if (this._latestCloudArgs) {
      this.cloudLayer.update(dt, this._latestCloudArgs);
    }
    if (this.sun && this.camera && this._lastAstro) {
      const sunAltDeg = this._lastAstro.sunAltDeg;
      const nightMix = 1.0 - THREE.MathUtils.smoothstep(sunAltDeg, -8.0, 6.0);
      this.sun.update({ sunDir: this._lastAstro.sunDir, sunAltDeg, nightMix, camera: this.camera });
    }
    if (this._pmremPending && this.renderer) {
      this._pmremTimer -= dt;
      if (this._pmremTimer <= 0) {
        this._refreshReflectionProbe(this._probeHideObjects.length > 0);
        const astro = this._lastAstro || this.solarCalc.compute(this.timeHours, this.dateStr);
        this._lastPmremSunY = astro.sunDir.y;
        this._lastPmremDate = this.dateStr;
        this._pmremPending = false;
      }
    }
  }
}

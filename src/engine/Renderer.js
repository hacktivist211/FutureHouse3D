import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';

THREE.ColorManagement.enabled = true;

export const QUALITY_PROFILES = {
  high: {
    id: 'high',
    label: 'High',
    dprCap: 2.0,
    minDpr: 1.35,
    shadowSize: 2048,
    cubeRes: 256,
    useComposer: true,
    composerSamples: 4,
    useSmaa: true,
    texScale: 1.0,
    anisotropy: 8
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    dprCap: 1.75,
    minDpr: 1.2,
    shadowSize: 2048,
    cubeRes: 256,
    useComposer: true,
    composerSamples: 4,
    useSmaa: true,
    texScale: 1.0,
    anisotropy: 8
  },
  mobile_mid: {
    id: 'mobile_mid',
    label: 'Mobile',
    dprCap: 1.75,
    minDpr: 1.0,
    shadowSize: 1024,
    cubeRes: 256,
    useComposer: false,
    composerSamples: 0,
    useSmaa: false,
    texScale: 0.85,
    anisotropy: 4
  },
  mobile_low: {
    id: 'mobile_low',
    label: 'Eco',
    dprCap: 1.25,
    minDpr: 1.0,
    shadowSize: 1024,
    cubeRes: 256,
    useComposer: false,
    composerSamples: 0,
    useSmaa: false,
    texScale: 0.65,
    anisotropy: 2
  }
};

export function detectRecommendedQualityProfile(renderer = null) {
  try {
    const q = new URLSearchParams(window.location.search).get('quality');
    if (q && QUALITY_PROFILES[q]) return q;
  } catch {
    // ignore URL search issues
  }

  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 800;
  const minSide = Math.min(w, h);
  const maxSide = Math.max(w, h);
  const mem = typeof navigator !== 'undefined' ? (navigator.deviceMemory || 0) : 0;
  const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 0) : 0;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  let gpu = '';
  let maxTex = 4096;
  if (renderer) {
    try {
      const gl = renderer.getContext();
      maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) gpu = (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
    } catch {
      // ignore extension errors
    }
  }
  const isSoftware = /swiftshader|llvmpipe|software/.test(gpu);
  const isIntegrated = /uhd graphics|iris|intel|radeon\(tm\) graphics|vega \d graphics/.test(gpu);
  // Old mobile GPUs (e.g. Galaxy A5 2016/2017: Mali-T720/T830; Adreno 3xx/4xx/50x; PowerVR GE/GX)
  const isLegacyMobileGpu = /mali-t|mali-4|adreno \(tm\) [345]\d\d|adreno \(tm\) 50\d|powervr sgx|powervr rogue ge/.test(gpu);
  const isApple = gpu.includes('apple');

  if (isSoftware) return 'mobile_low';
  if (isLegacyMobileGpu || maxTex < 4096) return 'mobile_low';
  if (minSide <= 460) {
    // Phones: low-memory / few-core devices get the Eco tier; Apple and newer Android the Mobile tier
    if (!isApple && ((mem > 0 && mem <= 2) || (cores > 0 && cores <= 4) || maxSide <= 700)) return 'mobile_low';
    return 'mobile_mid';
  }
  if ((coarse || maxSide <= 920) && minSide <= 620) return 'mobile_mid';
  // Touch-first tablets (iPad 7th gen, Android tablets): mobile GPUs, high DPR screens
  if (coarse && minSide <= 1100) return 'mobile_mid';
  if (isIntegrated || minSide <= 680) return 'balanced';
  return 'high';
}

const PROFILE_ORDER = ['high', 'balanced', 'mobile_mid', 'mobile_low'];

/**
 * Frame-time governor: while the scene is animating it tracks an EMA of frame time and gently
 * adjusts internal render scale between 0.88x and 1x of the tier's DPR cap only on sustained slowness.
 */
class AdaptiveResolution {
  constructor() {
    this.scale = 1;
    this.ema = 1 / 60;
    this.slowFor = 0;
    this.fastFor = 0;
    this.cooldown = 1.5;
    this.lastDowngrade = -1e9;
    this.warmupFrames = 16;
  }

  sample(dt, nowMs) {
    if (!(dt > 0)) return null;
    if (this.warmupFrames > 0) {
      this.warmupFrames--;
      return null;
    }
    // Tab switches already reset the clock (visibilitychange), so a long frame is genuine slowness:
    // clamp it rather than drop it, otherwise a sub-2 FPS device would never adapt.
    dt = Math.min(dt, 0.25);
    this.ema += (dt - this.ema) * (dt > 0.1 ? 0.35 : 0.08);
    this.cooldown -= dt;
    if (this.ema > 1 / 20) { this.slowFor += dt; this.fastFor = 0; }
    else if (this.ema < 1 / 48) { this.fastFor += dt; this.slowFor = 0; }
    else { this.slowFor = 0; this.fastFor = 0; }
    if (this.cooldown > 0) return null;

    if (this.slowFor > 2.2) {
      this.slowFor = 0;
      this.cooldown = 2.0;
      if (this.scale > 0.89) {
        this.scale = Math.max(0.88, this.scale * 0.92);
        return 'resize';
      }
      if (this.ema > 1 / 16 && nowMs - this.lastDowngrade > 25000) {
        this.lastDowngrade = nowMs;
        return 'downgrade';
      }
    } else if (this.fastFor > 2.5 && this.scale < 1) {
      this.fastFor = 0;
      this.cooldown = 1.8;
      this.scale = Math.min(1, this.scale * 1.08);
      return 'resize';
    }
    return null;
  }
}

/**
 * WebGL2 Renderer + Modern Three.js Color Management (SRGBColorSpace + AgXToneMapping)
 * + Adaptive 4-tier Quality Scaling (Direct AgX fast-path on mobile/software WebGL vs MSAA Composer on discrete GPUs)
 * + Dynamic earth-balanced Sky PMREM reflections + true pre-OutputPass draw/triangle telemetry.
 */
export class Renderer {
  constructor(canvas, scene, camera = null, options = {}) {
    this.canvas = canvas;
    this.scene = scene;
    this.camera = camera;
    this._isSoftwareWebGL = false;
    this._isCoarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this._lastSceneCalls = 0;
    this._lastSceneTriangles = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });

    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const name = (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
        this._isSoftwareWebGL = name.includes('swiftshader') || name.includes('llvmpipe');
      }
    } catch {
      // ignore
    }

    this.qualityProfile = detectRecommendedQualityProfile(this.renderer);
    this.adaptive = new AdaptiveResolution();
    this._qualityLocked = (() => {
      try { return !!new URLSearchParams(window.location.search).get('quality'); } catch { return false; }
    })();
    this.renderer.setPixelRatio(this._targetPixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 0.86;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Skip fallback RoomEnvironment PMREM when EnvironmentManager immediately supplies sky/probe PMREM
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = null;
    if (!options.skipInitialEnv) {
      const roomEnv = new RoomEnvironment();
      this.envRT = this.pmrem.fromScene(roomEnv, 0.04);
      scene.environment = this.envRT.texture;
      roomEnv.dispose();
    }
    scene.environmentIntensity = 0.26;

    // World-space CubeCamera probe, allocated lazily (mobile tiers use the cheaper sky-only PMREM).
    // Its size MUST equal PMREMGenerator.fromScene's fixed 256 so every environment map shares one
    // envMapCubeUVHeight: a different height is part of the program cache key and would force a
    // recompile of every lit material whenever the probe replaces the sky environment.
    this._cubeRes = this.getQualityConfig().cubeRes;
    this.cubeRT = null;
    this.cubeCamera = null;

    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.outputPass = null;
    this.smaaPass = null;
    this._composerSamples = 0;
    if (camera && this._shouldUseComposer()) {
      this._initComposer(scene, camera);
    }
  }

  resetAdaptiveWarmup() {
    if (!this.adaptive) return;
    this.adaptive.scale = 1;
    this.adaptive.ema = 1 / 60;
    this.adaptive.slowFor = 0;
    this.adaptive.fastFor = 0;
    this.adaptive.cooldown = 1.5;
    this.adaptive.warmupFrames = 16;
  }

  getQualityConfig() {
    return QUALITY_PROFILES[this.qualityProfile] || QUALITY_PROFILES.high;
  }

  _shouldUseComposer() {
    const cfg = this.getQualityConfig();
    return Boolean(cfg.useComposer && !this._isSoftwareWebGL);
  }

  _targetPixelRatio() {
    const cfg = this.getQualityConfig();
    const nativeDpr = window.devicePixelRatio || 1;
    const floorDpr = !this._isSoftwareWebGL && !this._isCoarsePointer ? (cfg.minDpr || 1) : 1;
    const base = Math.min(Math.max(nativeDpr, floorDpr), cfg.dprCap);
    const minPR = !this._isSoftwareWebGL && !this._isCoarsePointer ? 1.0 : 0.85;
    return Math.max(minPR, base * (this.adaptive?.scale ?? 1));
  }

  /**
   * Feed one animated frame's duration. Returns the name of a lower quality tier when the
   * governor wants a downgrade (caller applies it so lighting/material state stays coherent).
   */
  noteFrame(dt, nowMs) {
    const action = this.adaptive.sample(dt, nowMs);
    if (action === 'resize') {
      this.resize();
    } else if (action === 'downgrade' && !this._qualityLocked) {
      const i = PROFILE_ORDER.indexOf(this.qualityProfile);
      if (i >= 0 && i < PROFILE_ORDER.length - 1) {
        this.adaptive.scale = 0.92;
        return PROFILE_ORDER[i + 1];
      }
    }
    return null;
  }

  _initComposer(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this._disposeComposer();
    const cfg = this.getQualityConfig();
    const maxSamples = this.renderer.capabilities?.maxSamples ?? 4;
    const samples = cfg.composerSamples > 0 ? Math.min(cfg.composerSamples, maxSamples) : 0;
    this._composerSamples = samples;
    const pr = this._targetPixelRatio();
    const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(window.innerWidth, window.innerHeight);

    this.renderPass = new RenderPass(scene, camera);
    const origPassRender = this.renderPass.render.bind(this.renderPass);
    this.renderPass.render = (...args) => {
      origPassRender(...args);
      this._lastSceneCalls = this.renderer.info.render.calls;
      this._lastSceneTriangles = this.renderer.info.render.triangles;
    };

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.024,
      0.22,
      0.96
    );
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    if (cfg.useSmaa) {
      this.smaaPass = new SMAAPass(
        Math.max(1, Math.round(window.innerWidth * pr)),
        Math.max(1, Math.round(window.innerHeight * pr))
      );
      this.composer.addPass(this.smaaPass);
    }
  }

  _disposeComposer() {
    this.bloomPass?.dispose?.();
    this.outputPass?.dispose?.();
    this.smaaPass?.dispose?.();
    this.composer?.dispose();
    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.outputPass = null;
    this.smaaPass = null;
    this._composerSamples = 0;
  }

  setExposure(val) {
    this.renderer.toneMappingExposure = val;
  }

  setBloomMode(mode, nightMix = null) {
    if (!this.bloomPass) return;
    if (typeof nightMix === 'number') {
      const t = THREE.MathUtils.clamp(
        Math.max(nightMix, mode === 'evening' ? Math.max(nightMix, 0.44) : 0),
        0,
        1
      );
      this.bloomPass.strength = THREE.MathUtils.lerp(0.015, 0.14, t);
      this.bloomPass.threshold = THREE.MathUtils.lerp(0.995, 0.86, t);
      this.bloomPass.radius = THREE.MathUtils.lerp(0.18, 0.34, t);
      return;
    }
    if (mode === 'day') {
      this.bloomPass.strength = 0.015;
      this.bloomPass.threshold = 0.995;
      this.bloomPass.radius = 0.18;
    } else if (mode === 'evening') {
      this.bloomPass.strength = 0.075;
      this.bloomPass.threshold = 0.93;
      this.bloomPass.radius = 0.28;
    } else {
      this.bloomPass.strength = 0.14;
      this.bloomPass.threshold = 0.86;
      this.bloomPass.radius = 0.34;
    }
  }

  setQualityProfile(profile, lighting = null, materialManager = null) {
    this.qualityProfile = QUALITY_PROFILES[profile] ? profile : 'high';
    const cfg = this.getQualityConfig();

    if (this._cubeRes !== cfg.cubeRes) {
      this._cubeRes = cfg.cubeRes;
      this.cubeRT?.dispose();
      this.cubeRT = null;
      this.cubeCamera = null;
    }

    if (this._shouldUseComposer()) {
      if (!this.composer && this.camera) {
        this._initComposer(this.scene, this.camera);
      } else if (this.composer && this.camera) {
        this._initComposer(this.scene, this.camera);
      }
    } else {
      this._disposeComposer();
    }

    this.resize();
    if (lighting) {
      lighting.setShadowMapSize(cfg.shadowSize);
    }
    if (materialManager?.setAnisotropy) {
      materialManager.setAnisotropy(cfg.anisotropy);
    }
    this.requestShadowUpdate();
  }

  updateEnvironmentFromScene(envScene) {
    try {
      const nextRT = this.pmrem.fromScene(envScene, 0.04);
      this.scene.environment = nextRT.texture;
      this.envRT?.dispose();
      this.envRT = nextRT;
    } catch {
      // Retain existing PMREM if context is busy
    }
  }

  /**
   * Captures a live 360-deg reflection probe of the real Sky, Sun, Clouds, Trees,
   * and Neighboring context (temporarily hiding main house volumes) for accurate
   * glass, metal, and satin stone reflections.
   */
  updateEnvironmentFromProbe(scene, hideObjects = [], fallbackEnvScene = null) {
    const saved = [];
    for (const obj of hideObjects) {
      if (obj) {
        saved.push([obj, obj.visible]);
        obj.visible = false;
      }
    }
    try {
      if (!this.cubeRT) {
        this.cubeRT = new THREE.WebGLCubeRenderTarget(this._cubeRes, {
          type: THREE.HalfFloatType,
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter
        });
        this.cubeCamera = new THREE.CubeCamera(0.4, 1400, this.cubeRT);
        this.cubeCamera.position.set(-2.5, 10.5, 1.5);
        // Reflections must see merged render batches (layer 2), like the main camera
        for (const c of this.cubeCamera.children) c.layers.enable(2);
      }
      this.cubeCamera.update(this.renderer, scene);
      const nextRT = this.pmrem.fromCubemap(this.cubeRT.texture);
      this.scene.environment = nextRT.texture;
      this.envRT?.dispose();
      this.envRT = nextRT;
    } catch {
      if (fallbackEnvScene) {
        this.updateEnvironmentFromScene(fallbackEnvScene);
      }
    } finally {
      for (const [obj, wasVis] of saved) {
        obj.visible = wasVis;
      }
    }
  }

  requestShadowUpdate() {
    this.renderer.shadowMap.needsUpdate = true;
  }

  resize() {
    const pr = this._targetPixelRatio();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(window.innerWidth, window.innerHeight);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(window.innerWidth, window.innerHeight);
    }
  }

  render(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    if (this._shouldUseComposer()) {
      if (!this.composer && camera) {
        this._initComposer(scene, camera);
      }
      if (this.renderPass) {
        this.renderPass.scene = scene;
        this.renderPass.camera = camera;
      }
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
      this._lastSceneCalls = this.renderer.info.render.calls;
      this._lastSceneTriangles = this.renderer.info.render.triangles;
    }
  }

  getStats() {
    return {
      calls: this._lastSceneCalls || this.renderer.info.render.calls,
      triangles: this._lastSceneTriangles || this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      qualityProfile: this.qualityProfile,
      composerActive: Boolean(this.composer && this._shouldUseComposer()),
      composerSamples: this._composerSamples || 0,
      smaaActive: Boolean(this.smaaPass && this._shouldUseComposer()),
      pixelRatio: this.renderer.getPixelRatio(),
      adaptiveScale: Number((this.adaptive?.scale ?? 1).toFixed(2)),
      frameMsEma: Number(((this.adaptive?.ema ?? 0) * 1000).toFixed(1)),
      toneMapping: this.renderer.toneMapping,
      exposure: this.renderer.toneMappingExposure,
      outputColorSpace: this.renderer.outputColorSpace
    };
  }

  dispose() {
    this._disposeComposer();
    this.envRT?.dispose();
    this.cubeRT?.dispose();
    this.pmrem?.dispose();
    this.renderer.dispose();
  }
}

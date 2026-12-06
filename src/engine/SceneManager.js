import * as THREE from 'three';
import plotData from '../data/plot.json';
import defaultsData from '../data/defaults.json';
import floor0Data from '../data/floor0.json';
import floor1Data from '../data/floor1.json';
import floor2Data from '../data/floor2.json';
import floor3Data from '../data/floor3.json';
import floor4Data from '../data/floor4.json';
import floor5Data from '../data/floor5.json';

import { CoordMapper } from '../architecture/coords.js';
import { MaterialManager } from '../interiors/MaterialManager.js';
import { disposeAssetCache, batchForRender, RENDER_BATCH_LAYER } from '../assets/AssetUtils.js';
import { Renderer } from './Renderer.js';
import { Lighting } from './Lighting.js';
import { Controls } from './Controls.js';
import { CameraManager } from './CameraManager.js';

import { PlotBuilder } from '../architecture/PlotBuilder.js';
import { FloorBuilder } from '../architecture/FloorBuilder.js';
import { GroundFloorBuilder } from '../architecture/GroundFloorBuilder.js';
import { WallBuilder } from '../architecture/WallBuilder.js';
import { DoorBuilder } from '../architecture/DoorBuilder.js';
import { WindowBuilder } from '../architecture/WindowBuilder.js';
import { StaircaseBuilder } from '../architecture/StaircaseBuilder.js';
import { LiftBuilder } from '../architecture/LiftBuilder.js';
import { RoofBuilder } from '../architecture/RoofBuilder.js';

import { FloorManager } from '../navigation/FloorManager.js';
import { CameraPresets } from '../navigation/CameraPresets.js';
import { WalkthroughController } from '../navigation/WalkthroughController.js';

import { EnvironmentManager } from '../visualization/EnvironmentManager.js';
import { DollhouseMode } from '../visualization/DollhouseMode.js';
import { CutawayMode } from '../visualization/CutawayMode.js';
import { OcclusionManager } from '../visualization/OcclusionManager.js';

import { Toolbar, isMobilePhoneViewport } from '../ui/Toolbar.js';
import { FloorSelector } from '../ui/FloorSelector.js';
import { NavigationUI } from '../ui/NavigationUI.js';
import { HoverSystem } from '../interaction/HoverSystem.js';

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export class SceneManager {
  constructor(canvas, onProgress) {
    this.canvas = canvas;
    this.onProgress = onProgress;
    this.floorsData = [floor0Data, floor1Data, floor2Data, floor3Data, floor4Data, floor5Data];
    this._disposed = false;

    this.scene = new THREE.Scene();
    // 42 deg natural architectural lens + far=1600 so Sky.js dome & horizon never clip
    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.12, 1600);
    this.camera.position.set(-15.5, 19.5, 22.0);
    this.camera.layers.enable(RENDER_BATCH_LAYER); // merged per-floor draw batches

    this.onProgress?.(6, 'Initializing WebGL renderer…');
    this.renderer = new Renderer(canvas, this.scene, this.camera, { skipInitialEnv: true });
    const qCfg = this.renderer.getQualityConfig();
    this.onProgress?.(12, 'Generating architectural materials…');
    this.materials = new MaterialManager({ texScale: qCfg.texScale, anisotropy: qCfg.anisotropy });
    this.lighting = new Lighting(this.scene, this.materials);
    this.lighting.setShadowMapSize(qCfg.shadowSize);

    this.controls = new Controls(this.camera, canvas);
    this.cameraManager = new CameraManager(this.camera, this.controls);
    this.coords = new CoordMapper(plotData.centerFt);

    this.floorManager = new FloorManager();
    this.cameraPresets = new CameraPresets(this.coords, this.cameraManager);
    this.environment = new EnvironmentManager(this.scene, this.lighting, this.renderer, this.camera, {
      deferInitialPmrem: true
    });
    this.dollhouse = new DollhouseMode();
    this.cutaway = new CutawayMode();
    this.occlusion = new OcclusionManager(this.coords, this.floorsData);

    this.state = {
      exteriorMode: 'exterior', // 'exterior' | 'interior'
      walkthrough: false,
      tourLoading: false,
      dollhouse: false,
      cutaway: false,
      exploded: false,
      envMode: 'day', // 'day' | 'evening' | 'night'
      dateStr: this.environment.dateStr,
      timeHours: this.environment.timeHours,
      formattedTime: this.environment.getFormattedTime(),
      timeLabel: this.environment.getTimeLabel(),
      activeTimePreset: 'late_morning',
      astroSummary: this.environment.getAstroSummary(),
      autoFocus: true,
      neighborhoodVisible: true,
      houseFocus: false,
      activeRoomView: false,
      qualityProfile: this.renderer.qualityProfile,
      worldReady: false
    };
    this._savedStateBeforeWalk = null;
    this._mobileSavedViewBeforeFloor = null;
    this._floorColliders = new Map();
    this._floorRoots = new Map();
    this._hoverRoots = [];
    this.tourManager = null;
    this._tourManagerPromise = null;
    this._lastActivityMs = performance.now();
    this._lastIdleRenderMs = 0;

    this._initWalkthrough();
    this.hoverSystem = new HoverSystem(this.canvas, this.camera, this._hoverRoots);
    this._initUI();
    this._bindEvents();

    // Position camera directly at hero isometric angle so GPU warmup matches initial reveal
    this.cameraPresets.goIsometric('all', this.floorsData, true);
    this._syncUI(false);

    this.clock = new THREE.Clock();
    this._rafId = null;
    this._lastShadowRefreshMs = 0;
    this._worldReadyPromise = this._initializeWorld();
    /** Resolves once the entire initial scene, probes, shadows & shaders are warmed and ready. */
    this.ready = this._worldReadyPromise;
  }

  /**
   * Compile shader programs off the main thread (KHR_parallel_shader_compile) before they are first
   * drawn. Synchronous first-use compilation was measured at ~20 s of main-thread stall on an
   * integrated GPU, which is what made the page feel frozen while loading.
   */
  async _compileAsync(obj) {
    const r = this.renderer.renderer;
    const prevTarget = r.getRenderTarget();
    try {
      // Program variants depend on the render target (tone mapping / output colour space differ for
      // off-screen targets). Compile for the target the scene is actually drawn into: the bloom
      // composer's buffer when active (this also matches the reflection-probe cube target), else canvas.
      const composer = this.renderer.composer;
      if (composer && this.renderer._shouldUseComposer()) r.setRenderTarget(composer.readBuffer);
      const pending = r.compileAsync(obj, this.camera, this.scene); // programs are created synchronously here
      r.setRenderTarget(prevTarget);
      await pending;
    } catch {
      r.setRenderTarget(prevTarget);
      // Fallback: programs compile lazily on first draw
    }
  }

  markDirty() {
    this._lastActivityMs = performance.now();
  }

  /** One toggle list per Dollhouse visibility class (side / railing) instead of one per wall record. */
  _dollhouseToggleLists(records) {
    const byClass = new Map();
    for (const rec of records) {
      if (!rec?.meshes?.length) continue;
      const k = DollhouseMode.visibilityClass(rec);
      if (!byClass.has(k)) byClass.set(k, { items: [], rep: rec });
      byClass.get(k).items.push(...rec.meshes);
    }
    return [...byClass.values()].map(({ items, rep }) => ({ items, onBatch: (m) => rep.meshes.push(m) }));
  }

  async _initializeWorld() {
    this._streamingInProgress = true;
    await nextFrame();
    if (this._disposed) return;

    this.onProgress?.(16, 'Constructing residence structure…');

    // 1. Hero Property Envelope (Plinth, Entry Steps, Compound Walls, Gates, "Mr Seshaiah Residence" Plaque)
    const plotBuilder = new PlotBuilder(this.coords, this.materials, this.lighting);
    const plotGroup = plotBuilder.build(plotData, defaultsData);
    this._plotGroup = plotGroup;
    this.scene.add(plotGroup);

    // 2. Continuous Vertical Lift Shaft + Animated Car
    this.liftBuilder = new LiftBuilder(this.coords, this.materials, this.lighting);
    const liftShaftGroup = this.liftBuilder.buildShaftInfrastructure(defaultsData, this.floorsData);
    this._liftShaftGroup = liftShaftGroup;
    this.scene.add(liftShaftGroup);

    this._hoverRoots.push(plotGroup, liftShaftGroup);
    this.floorManager.initGhosts(this.scene, this.coords, this.floorsData, defaultsData);

    // 3. All 6 Core Structural Levels (yielded periodically to keep loading bar & main thread responsive)
    const floorBuilder = new FloorBuilder(this.coords, this.materials);
    const groundFloorBuilder = new GroundFloorBuilder(this.coords, this.materials, this.lighting);
    const wallBuilder = new WallBuilder(this.coords, this.materials);
    this.doorBuilder = new DoorBuilder(this.coords, this.materials);
    const doorBuilder = this.doorBuilder;
    if (plotBuilder.pedestrianGateRecord) {
      this.doorBuilder.doorRecords.push(plotBuilder.pedestrianGateRecord);
    }
    const windowBuilder = new WindowBuilder(this.coords, this.materials);
    const stairBuilder = new StaircaseBuilder(this.coords, this.materials, this.lighting);

    for (let i = 0; i < this.floorsData.length; i++) {
      if (i > 0 && i % 2 === 0) {
        await nextFrame();
        if (this._disposed) return;
      }
      const fData = this.floorsData[i];
      const nextFData = this.floorsData[i + 1] || null;
      const fRoot = new THREE.Group();
      fRoot.name = `Floor_${fData.floorNumber}_Root`;

      const { slabGroup, ceilingGroup, interiorSlabGroup } = floorBuilder.build(fData, defaultsData, nextFData);
      const { wallGroup, upperParts, exteriorWallRecords, openingRecords } = wallBuilder.build(fData, defaultsData);
      const { doorGroup, upperParts: doorUppers, exteriorDoorRecords } = doorBuilder.build(fData, openingRecords, defaultsData);
      const { windowGroup, upperParts: winUppers, exteriorWindowRecords } = windowBuilder.build(fData, openingRecords, defaultsData);
      const stairGroup = stairBuilder.build(fData, defaultsData);
      const { liftLandingGroup, upperParts: liftUppers } = this.liftBuilder.buildFloorLanding(fData, openingRecords, defaultsData);

      let extraGroundGroup = null;
      let groundUppers = [];
      let groundColliders = [];
      if (fData.floorNumber === 0) {
        const gRes = groundFloorBuilder.build(fData, defaultsData);
        extraGroundGroup = gRes.groundGroup;
        groundUppers = gRes.upperParts || [];
        groundColliders = gRes.colliders || [];
      }

      this._floorColliders.set(fData.floorNumber, [...groundColliders]);
      this.walkthrough?.addFurnitureColliders(fData.floorNumber, groundColliders);
      this._floorRoots.set(fData.floorNumber, fRoot);

      fRoot.add(
        slabGroup,
        wallGroup,
        ceilingGroup,
        doorGroup,
        windowGroup,
        stairGroup,
        liftLandingGroup
      );
      if (extraGroundGroup) fRoot.add(extraGroundGroup);
      this.scene.add(fRoot);
      this._hoverRoots.push(fRoot);

      this.floorManager.registerFloor(fData.floorNumber, {
        rootGroup: fRoot,
        slabGroup,
        interiorSlabGroup,
        wallGroup,
        ceilingGroup
      });
      const dollRecords = [...exteriorWallRecords, ...exteriorWindowRecords, ...exteriorDoorRecords];
      const floorUppers = [...upperParts, ...doorUppers, ...winUppers, ...liftUppers, ...groundUppers];
      this.dollhouse.registerFloorWalls(dollRecords);
      this.cutaway.registerUpperParts(floorUppers);

      const stats = batchForRender(fRoot, {
        controllers: [ceilingGroup, interiorSlabGroup],
        toggleLists: [
          { items: floorUppers, onBatch: (m) => this.cutaway.registerUpperParts([m]) },
          ...this._dollhouseToggleLists(dollRecords)
        ],
        skip: (o) => o === liftLandingGroup
      });
      this._batchedSources = (this._batchedSources || 0) + stats.sources;
      this._batchCount = (this._batchCount || 0) + stats.batches;

      this.onProgress?.(20 + Math.round(((i + 1) / this.floorsData.length) * 26));
    }

    // 4. Roof Terrace, Pergola, Solar Water Heater & Exterior Facade Accents
    const roofBuilder = new RoofBuilder(this.coords, this.materials, this.lighting);
    const { roofGroup, facadeGroup } = roofBuilder.build(defaultsData);
    for (const g of [plotGroup, roofGroup, facadeGroup]) batchForRender(g);
    this.scene.add(roofGroup, facadeGroup);
    this._hoverRoots.push(roofGroup, facadeGroup);
    this.floorManager.registerRoof(roofGroup, facadeGroup);

    this._probeHideBase = [plotGroup, liftShaftGroup, roofGroup, facadeGroup];
    for (const [, b] of this.floorManager.floorBundles) {
      this._probeHideBase.push(b.rootGroup);
    }

    // 5. Site Terrain & Neighborhood Context
    this.onProgress?.(50, 'Loading site terrain & neighborhood…');
    await nextFrame();
    if (this._disposed) return;

    const [{ TerrainAndRoadBuilder }, { NeighborhoodBuilder }] = await Promise.all([
      import('../world/TerrainAndRoadBuilder.js'),
      import('../world/NeighborhoodBuilder.js')
    ]);
    if (this._disposed) return;

    const terrainBuilder = new TerrainAndRoadBuilder(this.coords, this.materials);
    const terrainGroup = terrainBuilder.build(plotData);
    const neighborBuilder = new NeighborhoodBuilder(this.coords, this.materials, this.lighting);
    const neighborGroup = neighborBuilder.build();
    this.scene.add(terrainGroup, neighborGroup);
    const occludable = neighborBuilder.getOccludableBuildings();
    this.occlusion.registerBuildings(occludable);
    this.controls.setNeighborBounds(occludable);
    this._hoverRoots.push(terrainGroup, neighborGroup);

    // 6. Interior Furnishings Across All 6 Levels (yielded across batches before GPU warmup)
    this.onProgress?.(58, 'Furnishing duplex & apartments…');
    await nextFrame();
    if (this._disposed) return;

    const [{ KitchenBuilder }, { BathroomBuilder }, { FurnitureBuilder }] = await Promise.all([
      import('../interiors/KitchenBuilder.js'),
      import('../interiors/BathroomBuilder.js'),
      import('../interiors/FurnitureBuilder.js')
    ]);
    if (this._disposed) return;

    const kitchenBuilder = new KitchenBuilder(this.coords, this.materials);
    const bathBuilder = new BathroomBuilder(this.coords, this.materials);
    const furnitureBuilder = new FurnitureBuilder(this.coords, this.materials, this.lighting);
    const skipInteriorShadows = this.renderer.qualityProfile !== 'high';

    const populateFloorRange = (indices) => {
      for (const i of indices) {
        const fData = this.floorsData[i];
        const fRoot = this._floorRoots.get(fData.floorNumber);
        if (!fRoot) continue;
        const { kitchenGroup, upperParts: kitUppers, colliders: kitColliders } = kitchenBuilder.build(fData, defaultsData);
        const { bathGroup, upperParts: bathUppers, colliders: bathColliders } = bathBuilder.build(fData, defaultsData);
        const { furnGroup, upperParts: furnUppers, colliders: furnColliders } = furnitureBuilder.build(fData, defaultsData);

        const interiorGroup = new THREE.Group();
        interiorGroup.name = `Floor_${fData.floorNumber}_InteriorProps`;
        interiorGroup.add(kitchenGroup, bathGroup, furnGroup);
        if (skipInteriorShadows && fData.floorNumber >= 1) {
          interiorGroup.traverse((o) => {
            if (o.isMesh) o.castShadow = false;
          });
        }
        const interiorUppers = [...(kitUppers || []), ...(bathUppers || []), ...(furnUppers || [])];
        const st = batchForRender(interiorGroup, {
          toggleLists: [{ items: interiorUppers, onBatch: (m) => this.cutaway.registerUpperParts([m]) }]
        });
        this._batchedSources = (this._batchedSources || 0) + st.sources;
        this._batchCount = (this._batchCount || 0) + st.batches;
        fRoot.add(interiorGroup);
        this.floorManager.registerFloorInteriorGroup(fData.floorNumber, interiorGroup);

        const addedColliders = [...(kitColliders || []), ...(bathColliders || []), ...(furnColliders || [])];
        const prev = this._floorColliders.get(fData.floorNumber) || [];
        this._floorColliders.set(fData.floorNumber, [...prev, ...addedColliders]);
        this.walkthrough?.addFurnitureColliders(fData.floorNumber, addedColliders);

        this.cutaway.registerUpperParts([
          ...(kitUppers || []),
          ...(bathUppers || []),
          ...(furnUppers || [])
        ]);
      }
    };

    populateFloorRange([3, 4, 5]);
    this.onProgress?.(68, 'Furnishing apartments & parking…');
    await nextFrame();
    if (this._disposed) return;

    populateFloorRange([0, 1, 2]);
    this.onProgress?.(78, 'Adding landscaping & streetscape…');
    await nextFrame();
    if (this._disposed) return;

    // 7. Landscaping, Street Vehicles & Residents
    const [{ LandscapingBuilder }, { VehiclesBuilder }, { PeopleBuilder }] = await Promise.all([
      import('../world/LandscapingBuilder.js'),
      import('../world/VehiclesBuilder.js'),
      import('../world/PeopleBuilder.js')
    ]);
    if (this._disposed) return;

    const landscapingGroup = new LandscapingBuilder(this.coords, this.materials).build();
    const vehiclesGroup = new VehiclesBuilder(this.coords, this.materials, this.lighting).build();
    const peopleGroup = new PeopleBuilder(this.coords, this.materials).build();
    batchForRender(vehiclesGroup);
    batchForRender(peopleGroup);
    this.scene.add(landscapingGroup, vehiclesGroup, peopleGroup);
    this._hoverRoots.push(landscapingGroup, vehiclesGroup, peopleGroup);

    this._streamingInProgress = false;

    // 8. Final Texture Decode, Single World Reflection Probe, Shadows, Unified Compile & Warmup Frame
    this.onProgress?.(86, 'Preparing textures & reflections…');
    await nextFrame();
    if (this._disposed) return;

    await this.materials.whenTexturesReady(2500);
    if (this._disposed) return;

    this.floorManager.applyVisibilityState(this.state);
    this.environment.setProbeHideObjects(this._probeHideBase || [], false);
    this.environment.setTimeHours(this.environment.timeHours, true);
    this.lighting.updateVisibilityContext({
      qualityProfile: this.renderer?.qualityProfile,
      visibleFloors: this.floorManager.getVisibleArray(),
      activeRoomView: false,
      focusPos: this.controls?.orbit?.target,
      interiorFillsEnabled: false
    });
    this.lighting.syncPool();
    this.occlusion.update(0.016, this.camera, this.state, 'all', this.floorManager.floorBundles);
    this.renderer.requestShadowUpdate();

    this.onProgress?.(93, 'Compiling shaders & shadows…');
    await this._compileAsync(this.scene);
    if (this._disposed) return;

    await nextFrame();
    if (this._disposed) return;

    // Warm the complete initial scene (shadows + post-processing + GPU textures) before reveal
    this.renderer.render(this.scene, this.camera);
    this.state.worldReady = true;
    this._syncUI(false);
    this.renderer.resetAdaptiveWarmup();
    this.clock.getDelta();
    this.markDirty();

    this.onProgress?.(100, 'Ready');
    await nextFrame();
    if (this._disposed) return;

    this._animate();
  }

  _initWalkthrough() {
    this.walkthrough = new WalkthroughController(
      this.camera,
      this.canvas,
      this.coords,
      this.floorsData,
      defaultsData
    );
    for (const [flNum, boxes] of this._floorColliders.entries()) {
      this.walkthrough.addFurnitureColliders(flNum, boxes);
    }
  }

  async _ensureTourManager() {
    if (this.tourManager) return this.tourManager;
    if (!this._tourManagerPromise) {
      this._tourManagerPromise = (async () => {
        if (this._worldReadyPromise) {
          await this._worldReadyPromise;
        }
        const { TourManager } = await import('../guidedtour/TourManager.js');
        if (this._disposed) return null;
        this.tourManager = new TourManager({
          scene: this.scene,
          camera: this.camera,
          coords: this.coords,
          floorsData: this.floorsData,
          materials: this.materials,
          liftBuilder: this.liftBuilder,
          doorBuilder: this.doorBuilder,
          onFloorChange: (flNum) => {
            this.markDirty();
            if (!this.tourManager?.transport?.active) {
              this.liftBuilder.setTargetFloor(flNum, this.floorsData);
            }
          },
          onExitCallback: () => {
            if (this.state.walkthrough) {
              this._exitWalkthrough();
            }
          }
        });
        const camObstacles = [];
        const addObstacleGroup = (grp) => {
          grp?.traverse((obj) => {
            if (obj.isMesh && !obj.userData?.renderBatch) {
              camObstacles.push(obj);
            }
          });
        };
        addObstacleGroup(this._plotGroup);
        addObstacleGroup(this._liftShaftGroup);
        for (const [, bundle] of this.floorManager.floorBundles) {
          addObstacleGroup(bundle.wallGroup);
          addObstacleGroup(bundle.slabGroup);
          addObstacleGroup(bundle.ceilingGroup);
          for (const child of bundle.rootGroup?.children || []) {
            if (child !== bundle.interiorGroup && child !== bundle.wallGroup && child !== bundle.slabGroup && child !== bundle.ceilingGroup) {
              addObstacleGroup(child);
            }
          }
        }
        this.tourManager.setWallObstacles(camObstacles);
        this.tourManager.setNavObstacles(this._floorColliders);
        return this.tourManager;
      })();
    }
    return this._tourManagerPromise;
  }

  _initUI() {
    this.toolbar = new Toolbar(document.getElementById('top-bar'), {
      onExteriorInterior: (mode) => this._setExteriorInterior(mode),
      onExplore: () => this._exitWalkthrough(),
      onWalkthrough: () => this._enterWalkthrough(),
      onSetEnvMode: (mode) => this._setEnvMode(mode),
      onSetDate: (dateStr) => this._setDate(dateStr),
      onSetTimeHours: (hours, immediate) => this._setTimeHours(hours, immediate),
      onSelectTimePreset: (presetId) => this._selectTimePreset(presetId),
      onSetQualityProfile: (profile) => this.setQualityProfile(profile),
      onReset: () => this._resetAll()
    });

    this.floorSelector = new FloorSelector(document.getElementById('floor-panel'), {
      onSelectFloor: (floorOrAll) => this._selectFloor(floorOrAll),
      onToggleFloorVisibility: (floorNum) => this._toggleFloorVisibility(floorNum),
      onToggleAutoFocus: () => this._toggleAutoFocus(),
      onToggleNeighborhood: () => this._toggleNeighborhood(),
      onToggleHouseFocus: () => this._toggleHouseFocus()
    });

    this.navUI = new NavigationUI(
      document.getElementById('nav-bar'),
      document.getElementById('walkthrough-hud'),
      document.getElementById('info-pill'),
      {
        onPreset: (preset) => this._applyCameraPreset(preset),
        onSelectNamedView: (viewId) => this._applyNamedView(viewId),
        onZoom: (factor) => {
          this.markDirty();
          if (!this.state.walkthrough) this.cameraManager.zoomStep(factor);
        },
        onToggleDollhouse: () => this._toggleDollhouse(),
        onToggleCutaway: () => this._toggleCutaway(),
        onToggleExploded: () => this._toggleExploded(),
        onSetQualityProfile: (profile) => this.setQualityProfile(profile),
        onResetView: () => this._resetCameraOnly(),
        onRoomJump: (item) => {
          this.markDirty();
          this.walkthrough.jumpToRoom(item.floorNumber, item.posFt);
          this.liftBuilder.setTargetFloor(item.floorNumber, this.floorsData);
        }
      }
    );

    this.navUI.populateWalkthroughRooms(this.walkthrough.getRoomJumpList());
  }

  _bindEvents() {
    this._onResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.resize();
      this.markDirty();
    };
    window.addEventListener('resize', this._onResize);
    // Mobile: browser toolbars collapsing, rotation and fullscreen don't always fire window.resize
    this._onResizeDeferred = () => {
      this._onResize();
      setTimeout(this._onResize, 250); // iOS reports final dimensions after the rotation animation
    };
    window.visualViewport?.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResizeDeferred);
    document.addEventListener('fullscreenchange', this._onResizeDeferred);

    this._onKeyDown = (e) => {
      this.markDirty();
      if (e.code === 'Escape' && this.state.walkthrough) {
        this._exitWalkthrough();
      }
    };
    window.addEventListener('keydown', this._onKeyDown);

    this._onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      } else if (!this._disposed && this._rafId == null) {
        this.clock.getDelta();
        this.markDirty();
        this._animate();
      }
    };
    document.addEventListener('visibilitychange', this._onVisibility);

    this.controls.orbit?.addEventListener('change', () => this.markDirty());
    this.canvas.addEventListener('pointerdown', () => this.markDirty(), { passive: true });
    this.canvas.addEventListener('wheel', () => this.markDirty(), { passive: true });
    this.canvas.addEventListener('touchstart', () => this.markDirty(), { passive: true });
  }

  setQualityProfile(profile) {
    this.renderer.setQualityProfile(profile, this.lighting, this.materials);
    this.state.qualityProfile = this.renderer.qualityProfile;
    this.markDirty();
    this._syncUI();
  }

  _setExteriorInterior(mode) {
    if (this.state.walkthrough) this._exitWalkthrough();
    this._mobileSavedViewBeforeFloor = null;
    this.state.activeRoomView = false;
    this.state.exteriorMode = mode;

    if (mode === 'interior') {
      this.state.dollhouse = true;
      this.dollhouse.setEnabled(true);
      this.state.cutaway = false;
      this.cutaway.setEnabled(false);
      this.state.exploded = false;
      this.floorManager.setExploded(false);
      this.cameraPresets.goInteriorView(this.floorManager.selectedFloor, this.floorsData);
    } else {
      this.state.dollhouse = false;
      this.dollhouse.setEnabled(false);
      this.state.cutaway = false;
      this.cutaway.setEnabled(false);
      this.state.exploded = false;
      this.floorManager.setExploded(false);
      if (this.floorManager.selectedFloor !== 'all') {
        this.floorManager.showAllFloors();
      }
      this.cameraPresets.goIsometric('all', this.floorsData);
    }
    this.floorManager.applyVisibilityState(this.state);
    this._syncUI();
  }

  async _enterWalkthrough() {
    if (this.state.walkthrough || this.state.tourLoading) return;
    this.markDirty();
    this.state.activeRoomView = false;
    const prevSnap = this.floorManager.getSnapshot();
    this._savedStateBeforeWalk = {
      dollhouse: this.state.dollhouse,
      cutaway: this.state.cutaway,
      exploded: this.state.exploded,
      exteriorMode: this.state.exteriorMode,
      floorSnap: prevSnap
    };

    this.state.tourLoading = true;
    this._syncUI();
    let tour;
    try {
      tour = await this._ensureTourManager();
    } finally {
      this.state.tourLoading = false;
    }
    if (!tour || this._disposed) {
      this._syncUI();
      return;
    }

    this.state.walkthrough = true;
    this.state.exteriorMode = 'interior';
    this.state.dollhouse = false;
    this.state.cutaway = false;
    this.state.exploded = false;

    this.dollhouse.setEnabled(false);
    this.cutaway.setEnabled(false);
    this.floorManager.setExploded(false);
    this.floorManager.showAllFloors();
    for (const [, b] of this.floorManager.floorBundles) {
      b.rootGroup.visible = true;
      if (b.ceilingGroup) b.ceilingGroup.visible = true;
    }
    if (this.floorManager.ghostGroup) this.floorManager.ghostGroup.visible = false;
    if (this.floorManager.roofGroup) this.floorManager.roofGroup.visible = true;
    if (this.floorManager.facadeGroup) this.floorManager.facadeGroup.visible = true;

    this.controls.setEnabled(false);
    await tour.start({
      selectedFloors: prevSnap.selectedFloors,
      allFloors: prevSnap.allFloors
    });
    this.markDirty();
    this._syncUI();
  }

  _exitWalkthrough() {
    if (!this.state.walkthrough) return;
    this.state.walkthrough = false;
    this.tourManager?.stop();
    this.walkthrough.exit();
    this.controls.setEnabled(true);

    if (this._savedStateBeforeWalk) {
      this.state.dollhouse = this._savedStateBeforeWalk.dollhouse;
      this.state.cutaway = this._savedStateBeforeWalk.cutaway;
      this.state.exploded = this._savedStateBeforeWalk.exploded;
      this.state.exteriorMode = this._savedStateBeforeWalk.exteriorMode;
      if (this._savedStateBeforeWalk.floorSnap) {
        this.floorManager.restoreSnapshot(this._savedStateBeforeWalk.floorSnap);
      }
      this.dollhouse.setEnabled(this.state.dollhouse);
      this.cutaway.setEnabled(this.state.cutaway);
      this.floorManager.setExploded(this.state.exploded);
    }
    this.floorManager.applyVisibilityState(this.state);
    if (this.floorManager.selectedFloor === 'all') {
      this.cameraPresets.goIsometric('all', this.floorsData);
    } else {
      this.cameraPresets.frameSelectedFloors(
        this.floorManager.selectedFloor,
        this.floorsData,
        this.camera.position,
        this.controls.orbit.target,
        false
      );
    }
    this._syncUI();
  }

  _selectFloor(floorOrAll) {
    if (this.state.walkthrough) {
      this._exitWalkthrough();
    }
    this.state.activeRoomView = false;

    const mobilePhone = isMobilePhoneViewport();
    const wasAllFloors = this.floorManager.allFloors;
    const wasSelectedCount = this.floorManager.selectedFloors.size;

    this.floorManager.selectFloor(floorOrAll);

    if (!this.floorManager.allFloors) {
      const selArr = this.floorManager.getSelectedArray();
      if (mobilePhone) {
        if (wasAllFloors && !this._mobileSavedViewBeforeFloor) {
          this._mobileSavedViewBeforeFloor = {
            dollhouse: this.state.dollhouse,
            cutaway: this.state.cutaway,
            exploded: this.state.exploded,
            exteriorMode: this.state.exteriorMode
          };
        }
        if (selArr.length > 0) {
          this.state.exploded = false;
          this.floorManager.setExploded(false, true);
          this.state.dollhouse = true;
          this.dollhouse.setEnabled(true);
          this.state.cutaway = true;
          this.cutaway.setEnabled(true);
          this.state.exteriorMode = 'interior';
        }
      }
      if (selArr.length > 0) {
        this.state.exteriorMode = 'interior';
        const topSel = typeof floorOrAll === 'number' && this.floorManager.selectedFloors.has(floorOrAll)
          ? floorOrAll
          : selArr[selArr.length - 1];
        this.liftBuilder.setTargetFloor(topSel, this.floorsData);
      }
    } else if (mobilePhone && this._mobileSavedViewBeforeFloor) {
      const prev = this._mobileSavedViewBeforeFloor;
      this._mobileSavedViewBeforeFloor = null;
      this.state.dollhouse = prev.dollhouse;
      this.state.cutaway = prev.cutaway;
      this.state.exploded = prev.exploded;
      this.state.exteriorMode = prev.exteriorMode;
      this.dollhouse.setEnabled(this.state.dollhouse);
      this.cutaway.setEnabled(this.state.cutaway);
      this.floorManager.setExploded(this.state.exploded, true);
    } else {
      this._mobileSavedViewBeforeFloor = null;
      this.state.exteriorMode = (this.state.dollhouse || this.state.cutaway) ? 'interior' : 'exterior';
    }

    this.floorManager.applyVisibilityState(this.state);

    if (this.floorManager.allFloors && mobilePhone) {
      if (this.state.dollhouse || this.state.cutaway || this.state.exteriorMode === 'interior') {
        this.cameraPresets.goInteriorView('all', this.floorsData);
      } else {
        this.cameraPresets.goIsometric('all', this.floorsData);
      }
    } else {
      const selArr = this.floorManager.getSelectedArray();
      const preserveAngle = mobilePhone && (wasAllFloors || wasSelectedCount === 0)
        ? false
        : floorOrAll !== 'all';
      const mobileDir = mobilePhone && !this.floorManager.allFloors && selArr.length > 0
        ? new THREE.Vector3(-0.54, selArr.length > 1 ? 0.44 : 0.56, 0.72).normalize()
        : null;
      this.cameraPresets.frameSelectedFloors(
        this.floorManager.selectedFloor,
        this.floorsData,
        this.camera.position,
        this.controls.orbit.target,
        preserveAngle,
        mobileDir
      );
    }

    this.dollhouse.update(
      this.camera,
      this.controls.orbit.target,
      this.state.cutaway,
      this.state.activeRoomView || this.state.walkthrough
    );
    this.floorManager.updateCutawaySteepness(this.camera, this.controls.orbit.target, this.state);
    this._syncUI();
  }

  _toggleFloorVisibility(floorNum) {
    if (this.state.walkthrough) this._exitWalkthrough();
    this.floorManager.toggleFloorVisibility(floorNum);
    this.floorManager.applyVisibilityState(this.state);
    this._syncUI();
  }

  _toggleDollhouse() {
    if (this.state.walkthrough) this._exitWalkthrough();
    const wasRoom = this.state.activeRoomView;
    this.state.activeRoomView = false;
    this.state.dollhouse = !this.state.dollhouse;
    this.dollhouse.setEnabled(this.state.dollhouse);
    if (this.state.dollhouse) {
      this.state.exteriorMode = 'interior';
      if (wasRoom) this.cameraPresets.goInteriorView(this.floorManager.selectedFloor, this.floorsData);
    } else if (!this.state.cutaway && this.floorManager.allFloors) {
      this.state.exteriorMode = 'exterior';
      if (wasRoom) this.cameraPresets.goIsometric('all', this.floorsData);
    }
    this.floorManager.applyVisibilityState(this.state);
    this.dollhouse.update(this.camera, this.controls.orbit.target, this.state.cutaway, this.state.activeRoomView || this.state.walkthrough);
    this._syncUI();
  }

  _toggleCutaway() {
    if (this.state.walkthrough) this._exitWalkthrough();
    const wasRoom = this.state.activeRoomView;
    this.state.activeRoomView = false;
    this.state.cutaway = !this.state.cutaway;
    this.cutaway.setEnabled(this.state.cutaway);
    if (this.state.cutaway) {
      this.state.exteriorMode = 'interior';
      if (wasRoom) {
        this.cameraPresets.goInteriorView(this.floorManager.selectedFloor, this.floorsData);
      } else if (!this.floorManager.allFloors && this.floorManager.selectedFloors.size > 0) {
        this.cameraPresets.frameSelectedFloors(
          this.floorManager.selectedFloor,
          this.floorsData,
          this.camera.position,
          this.controls.orbit.target,
          true
        );
      }
    } else if (!this.state.dollhouse && this.floorManager.allFloors) {
      this.state.exteriorMode = 'exterior';
      if (wasRoom) this.cameraPresets.goIsometric('all', this.floorsData);
    }
    this.floorManager.applyVisibilityState(this.state);
    this.dollhouse.update(this.camera, this.controls.orbit.target, this.state.cutaway, this.state.activeRoomView || this.state.walkthrough);
    this._syncUI();
  }

  _toggleExploded() {
    if (this.state.walkthrough) this._exitWalkthrough();
    this.state.activeRoomView = false;
    this.state.exploded = !this.state.exploded;
    if (this.state.exploded) {
      this.state.cutaway = false;
      this.state.dollhouse = false;
      this.state.exteriorMode = 'exterior';
      this.cutaway.setEnabled(false);
      this.dollhouse.setEnabled(false);
      if (!this.floorManager.allFloors) {
        this.floorManager.showAllFloors();
      }
      this.floorManager.setExploded(true);
      this.floorManager.applyVisibilityState(this.state);
      this.cameraPresets.goNamedPreset('arch_exploded_stack', this.floorsData);
    } else {
      this.floorManager.setExploded(false);
      this.floorManager.applyVisibilityState(this.state);
      this.cameraPresets.goIsometric(this.floorManager.selectedFloor, this.floorsData);
    }
    this._syncUI();
  }

  _syncEnvState(activePreset = this.state.activeTimePreset) {
    this.state.envMode = this.environment.mode;
    this.state.dateStr = this.environment.dateStr;
    this.state.timeHours = this.environment.timeHours;
    this.state.formattedTime = this.environment.getFormattedTime();
    this.state.timeLabel = this.environment.getTimeLabel();
    this.state.astroSummary = this.environment.getAstroSummary();
    this.state.activeTimePreset = activePreset;
    this._syncUI();
  }

  _setDate(dateStr) {
    this.environment.setDate(dateStr, true);
    this._syncEnvState(this.state.activeTimePreset);
  }

  _setEnvMode(mode) {
    this.environment.setMode(mode);
    const preset = mode === 'day' ? 'late_morning' : mode === 'evening' ? 'golden_hour' : 'night';
    this._syncEnvState(preset);
  }

  _setTimeHours(hours, immediate = false) {
    this.environment.setTimeHours(hours, immediate);
    this._syncEnvState(null);
  }

  _selectTimePreset(presetId) {
    this.environment.setPreset(presetId);
    this._syncEnvState(presetId);
  }

  _applyCameraPreset(preset) {
    if (this.state.walkthrough) this._exitWalkthrough();
    this.state.activeRoomView = false;
    const fl = this.floorManager.selectedFloor;
    if (preset === 'iso') this.cameraPresets.goIsometric(fl, this.floorsData);
    if (preset === 'top') this.cameraPresets.goTop(fl, this.floorsData);
    if (preset === 'front') this.cameraPresets.goFront(fl, this.floorsData);
  }

  _toggleAutoFocus() {
    this.state.autoFocus = !this.state.autoFocus;
    this.occlusion.autoFocus = this.state.autoFocus;
    this._syncUI();
  }

  _toggleNeighborhood() {
    this.state.neighborhoodVisible = !this.state.neighborhoodVisible;
    this.occlusion.neighborhoodVisible = this.state.neighborhoodVisible;
    if (this.state.neighborhoodVisible && this.state.houseFocus) {
      this.state.houseFocus = false;
      this.occlusion.houseFocus = false;
    }
    this._syncUI();
  }

  _toggleHouseFocus() {
    this.state.houseFocus = !this.state.houseFocus;
    this.occlusion.houseFocus = this.state.houseFocus;
    if (this.state.houseFocus && !this.state.neighborhoodVisible) {
      this.state.neighborhoodVisible = true;
      this.occlusion.neighborhoodVisible = true;
    }
    this._syncUI();
  }

  _applyNamedView(viewId) {
    if (this.state.walkthrough) this._exitWalkthrough();
    this._mobileSavedViewBeforeFloor = null;

    if (viewId.startsWith('int_')) {
      // Full enclosed architectural room photography with ceilings, cove lights, and outdoor context
      this.state.activeRoomView = true;
      this.controls.setInsideRoomMode(true);
      this.state.dollhouse = false;
      this.state.cutaway = false;
      this.state.exploded = false;
      this.state.exteriorMode = 'interior';
      this.dollhouse.setEnabled(false);
      this.cutaway.setEnabled(false);
      this.floorManager.setExploded(false, true);
      this.floorManager.showAllFloors();
      for (const [, b] of this.floorManager.floorBundles) {
        b.rootGroup.visible = true;
        if (b.ceilingGroup) b.ceilingGroup.visible = true;
      }
      if (this.floorManager.ghostGroup) this.floorManager.ghostGroup.visible = false;
      if (this.floorManager.roofGroup) this.floorManager.roofGroup.visible = true;
      if (this.floorManager.facadeGroup) this.floorManager.facadeGroup.visible = true;
    } else if (viewId === 'arch_dollhouse_iso' || viewId === 'arch_lift_core') {
      this.state.activeRoomView = false;
      this.state.dollhouse = true;
      this.state.cutaway = false;
      this.state.exploded = false;
      this.state.exteriorMode = 'interior';
      this.dollhouse.setEnabled(true);
      this.cutaway.setEnabled(false);
      this.floorManager.setExploded(false, true);
      this.floorManager.showAllFloors();
      this.floorManager.applyVisibilityState(this.state);
    } else if (viewId === 'arch_cutaway_4f') {
      this.state.activeRoomView = false;
      this.state.dollhouse = false;
      this.state.cutaway = true;
      this.state.exploded = false;
      this.state.exteriorMode = 'interior';
      this.dollhouse.setEnabled(false);
      this.cutaway.setEnabled(true);
      this.floorManager.setExploded(false, true);
      this.floorManager.selectSingleFloor(4);
      this.floorManager.applyVisibilityState(this.state);
    } else if (viewId === 'arch_exploded_stack') {
      this.state.activeRoomView = false;
      this.state.exploded = true;
      this.state.cutaway = false;
      this.state.dollhouse = false;
      this.state.exteriorMode = 'exterior';
      this.dollhouse.setEnabled(false);
      this.cutaway.setEnabled(false);
      this.floorManager.showAllFloors();
      this.floorManager.setExploded(true);
      this.floorManager.applyVisibilityState(this.state);
    } else {
      // Exterior photography presets
      this.state.activeRoomView = false;
      this.state.dollhouse = false;
      this.state.cutaway = false;
      this.state.exploded = false;
      this.state.exteriorMode = 'exterior';
      this.dollhouse.setEnabled(false);
      this.cutaway.setEnabled(false);
      this.floorManager.setExploded(false, true);
      this.floorManager.showAllFloors();
      this.floorManager.applyVisibilityState(this.state);
    }

    this.cameraPresets.goNamedPreset(viewId, this.floorsData);
    this._syncUI();
  }

  _resetCameraOnly() {
    if (this.state.walkthrough) this._exitWalkthrough();
    this.state.activeRoomView = false;
    this.cameraPresets.resetToSelection(this.floorManager.selectedFloor, this.floorsData);
  }

  _resetAll() {
    if (this.state.walkthrough) this._exitWalkthrough();
    this._mobileSavedViewBeforeFloor = null;
    this.state.activeRoomView = false;
    this.state.dollhouse = false;
    this.state.cutaway = false;
    this.state.exploded = false;
    this.state.exteriorMode = 'exterior';
    this.state.autoFocus = true;
    this.state.neighborhoodVisible = true;
    this.state.houseFocus = false;
    this.occlusion.autoFocus = true;
    this.occlusion.neighborhoodVisible = true;
    this.occlusion.houseFocus = false;
    this.dollhouse.setEnabled(false);
    this.cutaway.setEnabled(false);
    this.floorManager.setExploded(false);
    this.floorManager.showAllFloors();
    this.floorManager.applyVisibilityState(this.state);
    this.liftBuilder.setTargetFloor(4, this.floorsData);
    this.cameraPresets.goIsometric('all', this.floorsData);
    if (this.navUI?.viewsSelect) this.navUI.viewsSelect.value = '';
    this._syncUI();
  }

  _syncUI(requestShadows = true) {
    this.markDirty();
    const visibleFloors = this.floorManager.getVisibleArray();
    const interiorFills =
      this.state.exteriorMode === 'interior' ||
      this.state.walkthrough ||
      this.state.dollhouse ||
      this.state.cutaway ||
      !this.floorManager.allFloors;
    this.lighting?.updateVisibilityContext({
      qualityProfile: this.renderer?.qualityProfile,
      visibleFloors,
      activeRoomView: this.state.activeRoomView,
      focusPos: this.controls?.orbit?.target,
      interiorFillsEnabled: interiorFills
    });
    if (requestShadows) {
      this.renderer?.requestShadowUpdate();
    }
    this.controls.setInsideRoomMode(this.state.activeRoomView);
    this.toolbar.updateState(this.state);
    this.floorSelector.updateState({
      allFloors: this.floorManager.allFloors,
      selectedFloors: this.floorManager.selectedFloors,
      visibleFloors,
      hiddenFloors: this.floorManager.hiddenFloors,
      walkthrough: this.state.walkthrough,
      autoFocus: this.state.autoFocus,
      neighborhoodVisible: this.state.neighborhoodVisible,
      houseFocus: this.state.houseFocus
    });
    this.navUI.updateState({
      ...this.state,
      selectedFloor: this.floorManager.selectedFloor,
      allFloors: this.floorManager.allFloors,
      visibleFloors
    });
  }

  _animate() {
    if (this._disposed) return;
    this._rafId = requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const settleMs = this.renderer._isSoftwareWebGL ? 260 : 650;
    const isMoving =
      (this.state.walkthrough && this.tourManager?.active) ||
      this.cameraManager?.animating ||
      this.walkthrough?.enabled ||
      (now - this._lastActivityMs) < settleMs;

    if (!isMoving) {
      // Idle: keep clouds/foliage/sky alive at a low rate; after 30 s untouched drop to ~2.5 Hz
      // (saves battery on phones). Any input, tour or camera animation restores full rate instantly.
      const qp = this.renderer.qualityProfile;
      let idleIntervalMs = qp === 'high' ? 50 : (qp === 'balanced' ? 75 : 110);
      if (this.renderer._isSoftwareWebGL) idleIntervalMs = 110;
      if (now - this._lastActivityMs > 30000) idleIntervalMs = 400;
      if (now - this._lastIdleRenderMs < idleIntervalMs) {
        return;
      }
      this._lastIdleRenderMs = now;
    }

    const rawDt = this.clock.getDelta();
    if (isMoving && this._wasMoving) {
      const downgrade = this.renderer.noteFrame(rawDt, now);
      if (downgrade) this.setQualityProfile(downgrade);
    }
    this._wasMoving = isMoving;
    const dt = Math.min(rawDt, isMoving ? 0.05 : 0.12);
    const camDt = Math.min(rawDt, 0.45);
    const occDt = Math.min(rawDt, 0.25);

    if (this.state.walkthrough && this.tourManager?.active) {
      this.tourManager.update(dt);
      // Guide's moving shadow: refresh the cached shadow map at ~6 Hz instead of ~20% of all frames
      if (now - this._lastShadowRefreshMs > 160) {
        this._lastShadowRefreshMs = now;
        this.renderer.requestShadowUpdate();
      }
    } else {
      this.cameraManager.update(camDt);
      this.controls.update(true, this.state.activeRoomView);
      this.walkthrough.update(dt);
    }
    this.environment.update(dt);
    const orbitTgt = this.controls?.orbit?.target;
    if (orbitTgt && this.lighting) {
      if (!this._lastLightFocus) this._lastLightFocus = orbitTgt.clone();
      else if (this._lastLightFocus.distanceToSquared(orbitTgt) > 4.0) {
        this._lastLightFocus.copy(orbitTgt);
        this.lighting.updateVisibilityContext({
          qualityProfile: this.renderer?.qualityProfile,
          visibleFloors: this.floorManager.getVisibleArray(),
          activeRoomView: this.state.activeRoomView,
          focusPos: orbitTgt,
          interiorFillsEnabled:
            this.state.exteriorMode === 'interior' ||
            this.state.walkthrough ||
            this.state.dollhouse ||
            this.state.cutaway ||
            !this.floorManager.allFloors
        });
      }
    }
    this.lighting.syncPool();
    this.materials?.tickWind?.(dt);
    this.liftBuilder.update(camDt);
    this.doorBuilder?.update(camDt);
    this.floorManager.update(camDt);
    this.floorManager.updateCutawaySteepness(this.camera, this.controls.orbit.target, this.state);
    this.dollhouse.update(
      this.camera,
      this.controls.orbit.target,
      this.state.cutaway,
      this.state.activeRoomView || this.state.walkthrough
    );
    const visFloorSpec = (this.floorManager.allFloors && this.floorManager.hiddenFloors.size === 0)
      ? 'all'
      : this.floorManager.getVisibleArray();
    this.occlusion.update(
      occDt,
      this.camera,
      this.state,
      visFloorSpec,
      this.floorManager.floorBundles
    );

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this._disposed = true;
    cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    window.visualViewport?.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResizeDeferred);
    document.removeEventListener('fullscreenchange', this._onResizeDeferred);
    window.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.hoverSystem?.dispose();
    this.tourManager?.dispose();
    this.walkthrough.dispose();
    this.controls.dispose();
    this.scene?.traverse((obj) => {
      if (obj.isMesh || obj.isLine || obj.isPoints) {
        obj.geometry?.dispose?.();
      }
    });
    disposeAssetCache();
    this.materials.dispose();
    this.renderer.dispose();
  }
}

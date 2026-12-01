import * as THREE from 'three';
import { Renderer } from '../engine/Renderer.js';
import { Lighting } from '../engine/Lighting.js';
import { Controls } from '../engine/Controls.js';
import { EnvironmentManager } from '../visualization/EnvironmentManager.js';
import { GuideCharacter } from '../guidedtour/GuideCharacter.js';
import { GuideAnimationController } from '../guidedtour/GuideAnimationController.js';

const CAMERA_VIEWS = {
  three_quarter: { pos: [1.42, 1.15, 2.48], target: [0.0, 0.90, 0.0], label: '3/4 Full' },
  front: { pos: [0.0, 1.02, 2.98], target: [0.0, 0.90, 0.0], label: 'Front' },
  side: { pos: [2.85, 1.02, 0.05], target: [0.0, 0.90, 0.0], label: 'Side' },
  back: { pos: [0.0, 1.04, -2.98], target: [0.0, 0.90, 0.0], label: 'Back' },
  face: { pos: [0.06, 1.635, 0.46], target: [0.0, 1.625, 0.04], label: 'Close-Up Face' },
  hands: { pos: [0.62, 0.92, 0.52], target: [0.24, 0.80, 0.02], label: 'Hands & Sleeve' },
  shoes: { pos: [0.55, 0.30, 0.72], target: [0.0, 0.08, 0.06], label: 'Footwear & Cuff' },
  walk_side: { pos: [3.2, 1.0, 0.0], target: [0.0, 0.85, 0.0], label: 'Side (gait)' }
};

/**
 * Isolated Validation Studio (`?charTest=1`) rendering Rohan (`public/models/rohan_guide.glb`)
 * under the exact FutureHouse3D Renderer, Lighting, and Sky/Probe Environment pipeline
 * before integrating into the residential walkthrough.
 */
export async function mountCharacterValidation(canvas, onProgress) {
  onProgress?.(25);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.05, 1400);

  const renderer = new Renderer(canvas, scene, camera);
  const lighting = new Lighting(scene, null);
  lighting.setShadowMapSize(2048);

  const environment = new EnvironmentManager(scene, lighting, renderer, camera);
  const controls = new Controls(camera, canvas);
  controls.orbit.minDistance = 0.28;
  controls.orbit.maxDistance = 8.0;
  controls.orbit.maxPolarAngle = Math.PI * 0.52;

  // Architectural limestone/granite plinth & studio ground plane (non-baked neutral PBR)
  const plinthGroup = new THREE.Group();
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0xbab1a2, roughness: 0.78, metalness: 0.04 });
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.88 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.22, 0.14, 48), plinthMat);
  plinth.position.y = -0.07;
  plinth.receiveShadow = true;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(45, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.14;
  ground.receiveShadow = true;
  plinthGroup.add(plinth, ground);
  scene.add(plinthGroup);

  // Move directional light target to origin (character stance) cleanly
  lighting.sunLight.target.position.set(0, 0.9, 0);
  lighting.sunLight.shadow.camera.left = -2.2;
  lighting.sunLight.shadow.camera.right = 2.2;
  lighting.sunLight.shadow.camera.top = 2.2;
  lighting.sunLight.shadow.camera.bottom = -2.2;
  lighting.sunLight.shadow.camera.updateProjectionMatrix();

  onProgress?.(60);
  const character = new GuideCharacter(null);
  await character.load('./models/rohan_guide.glb');
  character.setVisible(true);
  scene.add(character.root);

  const animCtrl = new GuideAnimationController(character);
  animCtrl.bindClips(character.clips);
  onProgress?.(100);

  environment.setProbeHideObjects([character.root]);
  environment.setMode('day');

  // Re-center sun direction relative to character (light offset from origin)
  const syncCharSun = () => {
    const dir = environment._lastAstro?.sun?.dir || new THREE.Vector3(0.4, 0.8, 0.4).normalize();
    if (environment.mode === 'night') {
      lighting.sunLight.position.set(-4, 6, 5);
    } else {
      lighting.sunLight.position.copy(dir).multiplyScalar(14);
    }
    lighting.sunLight.target.position.set(0, 0.9, 0);
  };
  syncCharSun();

  let frozen = false;
  let activeView = 'three_quarter';
  const setView = (key) => {
    const v = CAMERA_VIEWS[key] || CAMERA_VIEWS.three_quarter;
    activeView = key;
    camera.position.set(...v.pos);
    controls.orbit.target.set(...v.target);
    controls.orbit.update();
    document.querySelectorAll('[data-cv-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cvView === key);
    });
  };
  setView('three_quarter');

  const setAnim = (clipName, freezeSec = null) => {
    if (typeof freezeSec === 'number') {
      frozen = true;
      animCtrl.setPausedTime(clipName, freezeSec);
      const pBtn = document.getElementById('cv-freeze');
      if (pBtn) pBtn.classList.add('active');
    } else {
      animCtrl.play(clipName, 0.15);
    }
    document.querySelectorAll('[data-cv-anim]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cvAnim === clipName);
    });
  };

  const setEnv = (mode) => {
    environment.setMode(mode);
    syncCharSun();
    document.querySelectorAll('[data-cv-env]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cvEnv === mode);
    });
  };

  // Hide normal app chrome & mount clean character inspection controls
  document.querySelector('.top-hud-stack')?.classList.add('hidden');
  document.getElementById('floor-panel')?.classList.add('hidden');
  document.getElementById('nav-bar')?.classList.add('hidden');

  const hud = document.createElement('div');
  hud.id = 'char-validation-hud';
  hud.className = 'glass-panel';
  hud.style.cssText = 'position:fixed;top:12px;left:12px;width:225px;z-index:50;padding:10px;display:flex;flex-wrap:wrap;gap:6px;max-height:94vh;overflow:auto;align-items:center;justify-content:flex-start;';
  hud.innerHTML = `
    <span style="font-weight:600;color:#dfc49a;margin-right:6px;">Character Validation Studio</span>
    ${Object.entries(CAMERA_VIEWS).map(([k, v]) => `<button class="ui-btn ${k === 'three_quarter' ? 'active' : ''}" data-cv-view="${k}">${v.label}</button>`).join('')}
    <div class="divider-v"></div>
    ${['idle', 'walk', 'point', 'explain', 'greet', 'climbStairs'].map((a) => `<button class="ui-btn ${a === 'idle' ? 'active' : ''}" data-cv-anim="${a}">${a}</button>`).join('')}
    <button id="cv-freeze" class="ui-btn">Freeze</button>
    <div class="divider-v"></div>
    ${['day', 'evening', 'night'].map((e) => `<button class="ui-btn ${e === 'day' ? 'active' : ''}" data-cv-env="${e}">${e}</button>`).join('')}
  `;
  document.getElementById('app').appendChild(hud);

  hud.querySelectorAll('[data-cv-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.cvView)));
  hud.querySelectorAll('[data-cv-anim]').forEach((b) => b.addEventListener('click', () => {
    frozen = false;
    document.getElementById('cv-freeze')?.classList.remove('active');
    setAnim(b.dataset.cvAnim);
  }));
  hud.querySelectorAll('[data-cv-env]').forEach((b) => b.addEventListener('click', () => setEnv(b.dataset.cvEnv)));
  document.getElementById('cv-freeze')?.addEventListener('click', (e) => {
    frozen = !frozen;
    e.currentTarget.classList.toggle('active', frozen);
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.resize();
  });

  window.__CHAR_TEST__ = {
    setView,
    setAnim,
    setEnv,
    getClips: () => character.clips.map((c) => c.name),
    getBonesCount: () => Object.keys(character.bones).length,
    getStats: () => renderer.getStats(),
    getActiveView: () => activeView,
    listMeshes: () => { const o = []; character.root.traverse((m) => { if (m.isMesh) o.push(m.name); }); return o; },
    setMeshVisible: (name, v) => { character.root.traverse((m) => { if (m.isMesh && (m.name === name || m.parent?.name === name)) m.visible = v; }); }
  };

  const clock = new THREE.Clock();
  const loop = () => {
    requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!frozen) animCtrl.update(dt);
    controls.orbit.update();
    environment.update(dt);
    renderer.render(scene, camera);
  };
  loop();
}

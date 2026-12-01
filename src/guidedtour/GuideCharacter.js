import * as THREE from 'three';
import { tagSemantic } from '../assets/AssetUtils.js';

/**
 * Photorealistic 1.76 m Adult Male Architectural Host ('Rohan').
 * Lazily loads the self-contained 35-bone rigged & animated GLB asset
 * (`./models/rohan_guide.glb`) on demand so startup stays fast and lean.
 */
export class GuideCharacter {
  constructor(materials = null) {
    this.materials = materials;
    this.root = new THREE.Group();
    this.root.name = 'GuidedTourCharacter';

    this.modelScene = null;
    this.clips = [];
    this.bones = {};
    this.isReady = false;
    this._loadPromise = null;
    this._contactAO = null;

    tagSemantic(this.root, {
      name: 'Rohan · Architectural Host',
      category: 'Guide',
      floor: 'Active Tour',
      room: 'Guided Walkthrough',
      description: 'Resident architectural specialist leading the interactive G+5 family walkthrough',
      priority: 3.0
    });
  }

  async load(modelUrl = './models/rohan_guide.glb') {
    if (this.isReady && this.modelScene) return this;
    if (this._loadPromise) return this._loadPromise;

    this._loadPromise = (async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/libs/meshopt_decoder.module.js')
      ]);
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder); // geometry/animation are EXT_meshopt_compression encoded
      const gltf = await loader.loadAsync(modelUrl);

      this.modelScene = gltf.scene;
      this.clips = gltf.animations || [];

      this.modelScene.traverse((obj) => {
        if (obj.isBone) {
          this.bones[obj.name] = obj;
        }
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.isSkinnedMesh) {
            obj.frustumCulled = false;
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            // Ensure neutral envMap intensity under centralized SceneManager environment
            if (typeof m.envMapIntensity !== 'number' || m.envMapIntensity > 1.1) {
              m.envMapIntensity = m.name?.includes('Cornea') ? 1.2 : 0.72;
            }
          }
        }
      });

      this.root.add(this.modelScene);

      // Soft ground contact shadow decal at feet
      const aoMat = this.materials?.contactAO || new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      });
      this._ownAoMat = !this.materials?.contactAO ? aoMat : null;
      const aoGeo = new THREE.CircleGeometry(0.32, 20);
      aoGeo.rotateX(-Math.PI / 2);
      this._contactAO = new THREE.Mesh(aoGeo, aoMat);
      this._contactAO.position.y = 0.004;
      this._contactAO.renderOrder = 2;
      this._contactAO.userData.ignoreHover = true;
      this.root.add(this._contactAO);

      this.isReady = true;
      return this;
    })();

    return this._loadPromise;
  }

  setVisible(visible) {
    this.root.visible = !!visible;
  }

  dispose() {
    if (this.modelScene) {
      const disposedMats = new Set();
      const disposedTex = new Set();
      this.modelScene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of arr) {
            if (!m || disposedMats.has(m)) continue;
            disposedMats.add(m);
            for (const val of Object.values(m)) {
              if (val && val.isTexture && !disposedTex.has(val)) {
                disposedTex.add(val);
                val.dispose();
              }
            }
            m.dispose();
          }
        }
      });
      this.root.remove(this.modelScene);
      this.modelScene = null;
    }
    if (this._contactAO) {
      this._contactAO.geometry?.dispose();
      this._ownAoMat?.dispose();
      this.root.remove(this._contactAO);
      this._contactAO = null;
    }
    this.clips = [];
    this.bones = {};
    this.isReady = false;
    this._loadPromise = null;
  }
}

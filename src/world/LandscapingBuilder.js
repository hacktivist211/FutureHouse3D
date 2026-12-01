import * as THREE from 'three';
import {
  createArecaPalm,
  createFloweringShrub,
  createGrassTuftBatch,
  createGulmoharTree,
  createNeemTree,
  createRainTree
} from '../assets/environment/VegetationLibrary.js';
import { mergeGroupByMaterial } from '../assets/AssetUtils.js';

/**
 * Replaces simple green masses with authentic multi-species Bengaluru urban flora:
 * - Mature Rain Trees, Gulmohar Blossom Trees, and Neem Avenue Trees
 * - Arched pinnate Areca Palms in front raised planter trough
 * - Hibiscus, Frangipani, and Bougainvillea flowering shrubs along setbacks and sidewalks
 * - Single InstancedMesh batch of wind-animated ornamental grass tufts along verges
 */
export class LandscapingBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
  }

  build() {
    const group = new THREE.Group();
    group.name = 'BengaluruLandscaping';

    const eastEdgeZ = this.coords.toWorldZ(0);
    const roadCenterZ = eastEdgeZ + 6.4;

    // 1. Varied Mature Avenue Trees (placed cleanly clear of hero East elevation sightline)
    const treeSpecs = [
      { kind: 'gulmohar', x: this.coords.toWorldX(-6.5), z: eastEdgeZ + 1.4, height: 5.1, spread: 4.5, seed: 1, label: 'Gulmohar Blossom Tree' },
      { kind: 'raintree', x: this.coords.toWorldX(39.0), z: eastEdgeZ + 1.4, height: 6.4, spread: 4.9, seed: 2, label: 'Bengaluru Rain Tree' },
      { kind: 'raintree', x: -24.5, z: roadCenterZ + 5.1, height: 6.8, spread: 5.2, seed: 3, label: 'Bengaluru Rain Tree' },
      { kind: 'neem', x: 24.0, z: roadCenterZ + 5.1, height: 5.8, spread: 3.6, seed: 4, label: 'Indian Neem Tree' },
      { kind: 'neem', x: -16.5, z: -13.0, height: 5.9, spread: 3.8, seed: 5, label: 'Indian Neem Tree' },
      { kind: 'gulmohar', x: 18.5, z: -14.0, height: 5.4, spread: 4.6, seed: 6, label: 'Gulmohar Blossom Tree' },
      // Background lushness behind neighbor perimeter
      { kind: 'raintree', x: -26.0, z: 18.0, height: 6.1, spread: 4.4, seed: 7, label: 'Street Shade Rain Tree' },
      { kind: 'neem', x: 29.0, z: 17.5, height: 5.5, spread: 3.5, seed: 8, label: 'Indian Neem Tree' }
    ];

    const grassPlacements = [];

    for (const sp of treeSpecs) {
      let tree;
      if (sp.kind === 'gulmohar') {
        tree = createGulmoharTree(this.materials, sp);
      } else if (sp.kind === 'neem') {
        tree = createNeemTree(this.materials, sp);
      } else {
        tree = createRainTree(this.materials, sp);
      }
      tree.position.set(sp.x, -0.05, sp.z);
      tree.rotation.y = sp.seed * 1.15;
      group.add(tree);

      // Ring tree well with crisp ornamental grass tufts
      for (let g = 0; g < 4; g++) {
        const ang = (g / 4) * Math.PI * 2 + sp.seed * 0.5;
        grassPlacements.push({
          x: sp.x + Math.cos(ang) * 0.48,
          y: -0.03,
          z: sp.z + Math.sin(ang) * 0.48,
          scale: 0.72 + (g % 2) * 0.22,
          rotY: ang
        });
      }
    }

    // 2. Hero Property Entrance Areca Palms in raised South-East Planter Bed
    const planterBaseX = this.coords.toWorldX(2.1);
    const planterZ = eastEdgeZ + 0.22;
    for (let i = 0; i < 4; i++) {
      const palm = createArecaPalm(this.materials, {
        height: 1.18 + (i % 2) * 0.24,
        stems: 3,
        inPlanter: false,
        label: 'Entrance Planter Areca Palm'
      });
      palm.position.set(planterBaseX - 0.36 + i * 0.25, 0.71, planterZ);
      palm.rotation.y = i * 0.9;
      group.add(palm);
    }

    // 3. Flared South Setback Flowering Shrubs & Ornamentals inside plot edge
    const setbackSpecies = ['hibiscus', 'bougainvillea', 'frangipani', 'hibiscus', 'bougainvillea'];
    for (let i = 0; i < 5; i++) {
      const fy = 11.8 + i * 3.6;
      const sx = this.coords.toWorldX(-0.9 - i * 0.14);
      const sz = this.coords.toWorldZ(fy);
      const species = setbackSpecies[i];
      const shrub = createFloweringShrub(this.materials, {
        species,
        height: 0.78 + (i % 2) * 0.18,
        seed: i + 10,
        inPlanter: false,
        label: species === 'hibiscus'
          ? 'Red Hibiscus Shrub'
          : (species === 'bougainvillea' ? 'Flowering Bougainvillea' : 'South Setback Frangipani')
      });
      shrub.position.set(sx, 0.02, sz);
      group.add(shrub);

      grassPlacements.push({ x: sx - 0.32, y: 0.0, z: sz + 0.18, scale: 0.85, rotY: i * 1.1 });
      grassPlacements.push({ x: sx + 0.28, y: 0.0, z: sz - 0.22, scale: 0.78, rotY: i * 1.9 });
    }

    // 4. Opposite footpath & avenue edge ornamental planters / flowering verges
    const footpathSpots = [-20, -14, -9, 7, 14, 21];
    footpathSpots.forEach((hx, idx) => {
      const sp = idx % 3 === 0 ? 'bougainvillea' : (idx % 3 === 1 ? 'hibiscus' : 'frangipani');
      const shrub = createFloweringShrub(this.materials, {
        species: sp,
        height: 0.88 + (idx % 2) * 0.16,
        seed: 40 + idx,
        inPlanter: false,
        label: sp === 'bougainvillea'
          ? 'Roadside Bougainvillea'
          : (sp === 'hibiscus' ? 'Avenue Hibiscus Border' : 'Frangipani Street Accent')
      });
      shrub.position.set(hx, -0.02, roadCenterZ + 4.9);
      group.add(shrub);

      grassPlacements.push({ x: hx - 0.55, y: -0.02, z: roadCenterZ + 4.8, scale: 0.9, rotY: idx * 0.7 });
      grassPlacements.push({ x: hx + 0.55, y: -0.02, z: roadCenterZ + 5.0, scale: 0.82, rotY: idx * 1.3 });
    });

    // 5. Batched wind-swaying ornamental grass tufts (1 InstancedMesh draw call)
    group.add(createGrassTuftBatch(this.materials, grassPlacements));

    // Only tall avenue canopies & palms cast directional shadows; small shrub blossoms skip shadow-map pass
    group.traverse((o) => {
      if (o.isMesh && o.castShadow && o.parent?.name?.startsWith('Shrub_')) {
        o.castShadow = false;
      }
    });
    mergeGroupByMaterial(group);

    return group;
  }
}

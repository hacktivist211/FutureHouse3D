import * as THREE from 'three';
import { mergeGroupByMaterial } from '../assets/AssetUtils.js';
import {
  createShowerZoneAssembly,
  createVanityAssembly,
  createWCAssembly
} from '../assets/bathroom/BathroomComponents.js';

/**
 * Fits all bathrooms (1BHK, 2BHK A/C Toilets, 4F A.Toilet, 5F Master & Children's A.Toilets)
 * with modern minimalist sculptural sanitaryware: Lathe ceramic wall-hung WC, wood-and-marble
 * vanity with vessel basin, arched tubular mixer tap, backlit mirror, and glass rain shower.
 */
export class BathroomBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
  }

  _floorLabel(floorNum) {
    if (floorNum === 0) return 'Ground Floor · Parking';
    if (floorNum <= 3) return `${['', '1st', '2nd', '3rd'][floorNum]} Floor · Rental`;
    return floorNum === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
  }

  build(floorData, defaults) {
    const group = new THREE.Group();
    group.name = `Floor_${floorData.floorNumber}_Bathrooms`;
    const upperParts = [];
    const colliders = [];
    const cutH = defaults ? this.coords.lenM(defaults.cutawayHeightFt) : 1.143;
    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const flLabel = this._floorLabel(floorData.floorNumber);

    for (const room of floorData.rooms) {
      if (room.type !== 'bathroom') continue;
      const b = this.coords.boxToWorld(...room.boundsFt);
      const isWideX = b.widthM >= b.depthM;
      const bGroup = new THREE.Group();

      if (isWideX) {
        const showerW = Math.min(0.95, b.widthM * 0.38);
        const showerX = b.maxX - showerW * 0.5 - 0.04;
        const shRes = createShowerZoneAssembly(this.materials, {
          w: showerW,
          d: b.depthM - 0.08,
          glassAlongX: true,
          cutH,
          floorLabel: flLabel,
          roomName: room.name
        });
        shRes.group.position.set(showerX, elevM, b.cz);
        bGroup.add(shRes.group);
        upperParts.push(...shRes.upperParts);

        const vanX = b.minX + 0.46;
        const vanRes = createVanityAssembly(this.materials, {
          w: 0.70,
          d: 0.42,
          rotated: false,
          cutH,
          floorLabel: flLabel,
          roomName: room.name
        });
        vanRes.group.position.set(vanX, elevM, b.minZ + 0.26);
        bGroup.add(vanRes.group);
        upperParts.push(...vanRes.upperParts);
        colliders.push({
          minX: vanX - 0.36, maxX: vanX + 0.36,
          minZ: b.minZ + 0.05, maxZ: b.minZ + 0.48,
          yMin: elevM, yMax: elevM + 1.5
        });

        const wcX = (vanX + 0.36 + (showerX - showerW * 0.5)) * 0.5;
        const hasCenterGap = Math.abs(showerX - showerW * 0.5 - (vanX + 0.36)) > 0.42;
        const wcRes = createWCAssembly(this.materials, {
          floorLabel: flLabel,
          roomName: room.name
        });
        if (hasCenterGap) {
          wcRes.group.position.set(wcX, elevM, b.minZ + 0.28);
          wcRes.group.rotation.y = 0;
        } else {
          wcRes.group.position.set(b.minX + 0.34, elevM, b.maxZ - 0.32);
          wcRes.group.rotation.y = Math.PI;
        }
        bGroup.add(wcRes.group);
        colliders.push({
          minX: wcRes.group.position.x - 0.22, maxX: wcRes.group.position.x + 0.22,
          minZ: wcRes.group.position.z - 0.26, maxZ: wcRes.group.position.z + 0.26,
          yMin: elevM, yMax: elevM + 1.0
        });
      } else {
        const showerD = Math.min(0.95, b.depthM * 0.42);
        const showerZ = b.maxZ - showerD * 0.5 - 0.04;
        const shRes = createShowerZoneAssembly(this.materials, {
          w: b.widthM - 0.08,
          d: showerD,
          glassAlongX: false,
          cutH,
          floorLabel: flLabel,
          roomName: room.name
        });
        shRes.group.position.set(b.cx, elevM, showerZ);
        bGroup.add(shRes.group);
        upperParts.push(...shRes.upperParts);

        const vanRes = createVanityAssembly(this.materials, {
          w: 0.40,
          d: 0.66,
          rotated: true,
          cutH,
          floorLabel: flLabel,
          roomName: room.name
        });
        vanRes.group.position.set(b.minX + 0.25, elevM, b.minZ + 0.48);
        bGroup.add(vanRes.group);
        upperParts.push(...vanRes.upperParts);
        colliders.push({
          minX: b.minX + 0.05, maxX: b.minX + 0.45,
          minZ: b.minZ + 0.14, maxZ: b.minZ + 0.82,
          yMin: elevM, yMax: elevM + 1.5
        });

        const wcRes = createWCAssembly(this.materials, {
          floorLabel: flLabel,
          roomName: room.name
        });
        wcRes.group.position.set(b.maxX - 0.28, elevM, b.minZ + 0.52);
        wcRes.group.rotation.y = -Math.PI * 0.5;
        bGroup.add(wcRes.group);
        colliders.push({
          minX: wcRes.group.position.x - 0.22, maxX: wcRes.group.position.x + 0.22,
          minZ: wcRes.group.position.z - 0.26, maxZ: wcRes.group.position.z + 0.26,
          yMin: elevM, yMax: elevM + 1.0
        });
      }

      group.add(bGroup);
    }

    mergeGroupByMaterial(group, { upperParts });
    return { bathGroup: group, upperParts, colliders };
  }
}

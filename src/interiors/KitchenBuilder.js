import * as THREE from 'three';
import { createRoundedBoxGeo, mergeGroupByMaterial, tagSemantic } from '../assets/AssetUtils.js';
import {
  createChimneyHood,
  createCounterModule,
  createHobUnit,
  createRefrigeratorAssembly,
  createSinkAndFaucet,
  createWashingMachineAssembly
} from '../assets/kitchen/KitchenComponents.js';

/**
 * Builds bespoke modular L-shaped kitchens respecting all real KW window openings
 * (no upper wall cabinets or chimneys blocking kitchen windows!), stone backsplashes,
 * sculptural 3-burner glass hobs, chimneys, sinks + curved mixer faucets,
 * double-door refrigerators, utility front-load washers, and semantic hover metadata.
 */
export class KitchenBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
  }

  _floorLabel(floorNum) {
    if (floorNum === 0) return 'Ground Floor · Parking';
    if (floorNum <= 3) return `${['', '1st', '2nd', '3rd'][floorNum]} Floor · Rental`;
    return floorNum === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
  }

  build(floorData, defaults = null) {
    const group = new THREE.Group();
    group.name = `Floor_${floorData.floorNumber}_Kitchens`;
    const upperParts = [];
    const colliders = [];
    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const cutH = defaults ? this.coords.lenM(defaults.cutawayHeightFt) : 1.143;
    const flLabel = this._floorLabel(floorData.floorNumber);

    for (const kit of floorData.kitchenCounters || []) {
      const kGroup = new THREE.Group();
      const counterH = 0.84;
      const wallCabY = 1.48;
      const wallCabH = 0.72;
      const kitRoom = kit.id === '1bhk_kit_counter'
        ? '1BHK Kitchen'
        : (kit.id === '2bhk_kit_counter' ? '2BHK Kitchen' : 'Family Kitchen');

      for (let idx = 0; idx < kit.segments.length; idx++) {
        const [x1, y1, x2, y2] = kit.segments[idx];
        const b = this.coords.boxToWorld(x1, y1, x2, y2);
        const isWideX = b.widthM >= b.depthM;
        const is1bhk = kit.id === '1bhk_kit_counter';
        const is2bhk = kit.id === '2bhk_kit_counter';
        const is4f = kit.id === '4f_kit_counter';

        colliders.push({
          minX: b.minX, maxX: b.maxX,
          minZ: b.minZ, maxZ: b.maxZ,
          yMin: elevM, yMax: elevM + 2.2
        });

        // Determine cabinet door face pointing into room walkway
        let doorSide = '+z';
        if (isWideX) {
          const attachToMaxZ = y1 > 20 || y1 < 2 || (is4f && idx === 1);
          doorSide = attachToMaxZ ? '-z' : '+z';
        } else {
          doorSide = '+x';
        }

        const modRes = createCounterModule(this.materials, {
          w: b.widthM,
          h: counterH,
          d: b.depthM,
          doorSide,
          cabinetMatKey: 'cabinetBeige',
          topMatKey: 'counterMarble',
          floorLabel: flLabel,
          roomName: kitRoom
        });
        modRes.group.position.set(b.cx, elevM, b.cz);
        kGroup.add(modRes.group);
        upperParts.push(...modRes.upperParts);

        // Window clearance rules preserved strictly
        const hasFullUpperCab = (is1bhk && idx === 0) || (is2bhk && idx === 1) || (is4f && idx === 1);
        const upperDepth = 0.36;

        if (hasFullUpperCab) {
          const upperW = isWideX ? b.widthM - 0.12 : upperDepth;
          const upperD = isWideX ? upperDepth : b.depthM - 0.12;
          let ucX = b.cx;
          let ucZ = b.cz;
          if (isWideX) {
            const attachToMaxZ = y1 > 20 || y1 < 2;
            const onPartyWall4F = is4f && idx === 1;
            ucZ = (attachToMaxZ || onPartyWall4F) ? b.maxZ - upperD * 0.5 : b.minZ + upperD * 0.5;
          } else {
            ucX = b.minX + upperW * 0.5;
          }

          // Porcelain stone backsplash
          const bs = new THREE.Mesh(
            createRoundedBoxGeo(isWideX ? upperW : 0.022, wallCabY - counterH, isWideX ? 0.022 : upperD, 0.004, 2),
            this.materials.porcelainTile
          );
          bs.position.set(
            isWideX ? ucX : ucX - upperW * 0.45,
            elevM + counterH + (wallCabY - counterH) * 0.5,
            isWideX ? (ucZ === b.maxZ - upperD * 0.5 ? b.maxZ - 0.02 : b.minZ + 0.02) : ucZ
          );
          kGroup.add(bs);
          upperParts.push(bs);

          const wallCab = new THREE.Mesh(
            createRoundedBoxGeo(upperW, wallCabH, upperD, 0.012, 2),
            this.materials.cabinetTaupe
          );
          wallCab.position.set(ucX, elevM + wallCabY + wallCabH * 0.5, ucZ);
          wallCab.castShadow = true;
          tagSemantic(wallCab, {
            name: 'Upper Overhead Kitchen Cabinets',
            category: 'Kitchen',
            floor: flLabel,
            room: kitRoom,
            description: 'Taupe laminate upper storage cabinetry with under-cabinet task lighting',
            priority: 3
          });
          kGroup.add(wallCab);
          upperParts.push(wallCab);

          const led = new THREE.Mesh(
            new THREE.BoxGeometry(isWideX ? upperW * 0.85 : 0.02, 0.012, isWideX ? 0.02 : upperD * 0.85),
            this.materials.warmEmissive
          );
          led.position.set(ucX, elevM + wallCabY - 0.008, ucZ);
          kGroup.add(led);
          upperParts.push(led);
        }

        // Hob + Chimney assignment (guaranteed on solid wall clear of KW window!)
        const isHobSeg = (is1bhk && idx === 0) || (is2bhk && idx === 0) || (is4f && idx === 1);
        if (isHobSeg) {
          const hx = (is2bhk && idx === 0) ? this.coords.toWorldX(11.85) : b.cx;
          const hz = b.cz;
          const hobRes = createHobUnit(this.materials, {
            w: 0.64,
            d: 0.46,
            floorLabel: flLabel,
            roomName: kitRoom
          });
          hobRes.group.position.set(hx, elevM + counterH, hz);
          if (!isWideX) hobRes.group.rotation.y = Math.PI * 0.5;
          kGroup.add(hobRes.group);

          const hoodRes = createChimneyHood(this.materials, {
            w: 0.72,
            wallSide: doorSide === '+z' ? '-z' : '+z',
            cutH,
            floorLabel: flLabel,
            roomName: kitRoom
          });
          hoodRes.group.position.set(hx, elevM, hz);
          if (!isWideX) hoodRes.group.rotation.y = Math.PI * 0.5;
          kGroup.add(hoodRes.group);
          upperParts.push(...hoodRes.upperParts);
        } else {
          const sinkRes = createSinkAndFaucet(this.materials, {
            w: 0.56,
            d: 0.42,
            orient: isWideX ? '+z' : '+x',
            floorLabel: flLabel,
            roomName: kitRoom
          });
          sinkRes.group.position.set(b.cx, elevM + counterH, b.cz);
          kGroup.add(sinkRes.group);
        }
      }

      // Stainless Steel Double-Door Fridge (split cleanly at cutH!)
      const refPosFt = kit.id === '1bhk_kit_counter'
        ? [12.5, 24.1]
        : (kit.id === '2bhk_kit_counter' ? [12.5, 4.6] : [12.4, 5.1]);
      const fx = this.coords.toWorldX(refPosFt[0]);
      const fz = this.coords.toWorldZ(refPosFt[1]);

      const fridgeRes = createRefrigeratorAssembly(this.materials, {
        w: 0.72,
        d: 0.68,
        h: 1.78,
        cutH,
        floorLabel: flLabel,
        roomName: kitRoom
      });
      fridgeRes.group.position.set(fx, elevM, fz);
      if (kit.id === '1bhk_kit_counter') fridgeRes.group.rotation.y = Math.PI;
      kGroup.add(fridgeRes.group);
      upperParts.push(...fridgeRes.upperParts);

      colliders.push({
        minX: fx - 0.38, maxX: fx + 0.38,
        minZ: fz - 0.36, maxZ: fz + 0.36,
        yMin: elevM, yMax: elevM + 1.9
      });

      group.add(kGroup);
    }

    // Utility Areas (Front-load washing machine)
    for (const room of floorData.rooms) {
      if (room.type !== 'utility') continue;
      const b = this.coords.boxToWorld(...room.boundsFt);
      const wmRes = createWashingMachineAssembly(this.materials, {
        w: 0.60,
        d: 0.56,
        h: 0.84,
        floorLabel: flLabel,
        roomName: room.name
      });
      wmRes.group.position.set(b.minX + 0.38, elevM, b.maxZ - 0.42);
      wmRes.group.rotation.y = Math.PI; // face -Z into utility bay
      group.add(wmRes.group);
      upperParts.push(...wmRes.upperParts);

      colliders.push({
        minX: wmRes.group.position.x - 0.32, maxX: wmRes.group.position.x + 0.32,
        minZ: wmRes.group.position.z - 0.32, maxZ: wmRes.group.position.z + 0.32,
        yMin: elevM, yMax: elevM + 1.0
      });
    }

    mergeGroupByMaterial(group, { upperParts });
    return { kitchenGroup: group, upperParts, colliders };
  }
}

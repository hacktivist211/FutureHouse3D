import * as THREE from 'three';
import {
  addContactShadow,
  createLoftedCushionGeo,
  createRoundedBoxGeo,
  mergeGroupByMaterial,
  tagSemantic
} from '../assets/AssetUtils.js';
import {
  createCeilingFanAssembly,
  createCoffeeTableAssembly,
  createDiningTableAndChairs,
  createSofaAssembly,
  createTVCredenzaAndUnit
} from '../assets/furniture/LivingComponents.js';
import {
  createBedAssembly,
  createNightstandAndLamp,
  createPoojaAltarAssembly,
  createStudyDeskAndChair,
  createTheaterArmchair,
  createWardrobeAssembly
} from '../assets/furniture/BedroomComponents.js';
import { createVanityAssembly } from '../assets/bathroom/BathroomComponents.js';
import { createArecaPalm, createFloweringShrub } from '../assets/environment/VegetationLibrary.js';

/**
 * Furnishes all rooms across all 5 floors in Modern Minimalist Cream / Ivory / Natural Wood / Champagne
 * using shared sculpted 3D component assemblies:
 * - Fixes 2BHK Living TV placement to solid wall Y=12.035 (leaving East W2 window completely unobstructed)
 * - Fixes 1BHK Living zone to keep kitchen entry and MD door clear
 * - Keeps 5F Family Lounge furniture well clear of the Private Lift landing (X=22.87, Y=13.7..17.0)
 * - Exports AABB colliders so Walkthrough navigation respects every bed, sofa, and table cleanly
 * - Tags every major furniture & fixture assembly for HoverSystem identification
 */
export class FurnitureBuilder {
  constructor(coords, materials, lighting) {
    this.coords = coords;
    this.materials = materials;
    this.lighting = lighting;
  }

  _floorLabel(floorNum) {
    if (floorNum === 0) return 'Ground Floor · Parking';
    if (floorNum <= 3) return `${['', '1st', '2nd', '3rd'][floorNum]} Floor · Rental`;
    return floorNum === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
  }

  build(floorData, defaults) {
    const group = new THREE.Group();
    group.name = `Floor_${floorData.floorNumber}_Furniture`;
    this.upperParts = [];
    this.colliders = [];
    this.cutH = defaults ? this.coords.lenM(defaults.cutawayHeightFt) : 1.143;
    this.ceilClearH = defaults
      ? this.coords.lenM((floorData.heightFt || 10.0) - defaults.slabThicknessFt)
      : 2.89;
    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const flLabel = this._floorLabel(floorData.floorNumber);

    for (const room of floorData.rooms) {
      const b = this.coords.boxToWorld(...room.boundsFt);

      switch (room.type) {
        case 'master_bedroom':
        case 'bedroom':
        case 'child_bedroom':
          if (room.id.includes('alcove')) {
            this._addStudyNook(group, room, b, elevM, flLabel);
          } else {
            this._addBedroom(group, room, b, elevM, flLabel);
          }
          break;
        case 'living':
        case 'lounge':
          if (room.id.includes('vanity') || room.id.includes('passage') || room.id.includes('hall') || room.id.includes('lobby')) {
            if (room.id.includes('vanity')) this._addWashBasinConsole(group, room, b, elevM, flLabel);
          } else {
            this._addLivingOrLounge(group, room, b, elevM, flLabel);
          }
          break;
        case 'dining':
          this._addDining(group, room, b, elevM, flLabel);
          break;
        case 'pooja':
          this._addPoojaRoom(group, room, b, elevM, flLabel);
          break;
        case 'foyer':
          this._addFoyer(group, room, b, elevM, flLabel);
          break;
        case 'home_theater':
          this._addHomeTheater(group, room, b, elevM, flLabel);
          break;
        case 'wardrobe':
          this._addWalkInWardrobe(group, room, b, elevM, flLabel);
          break;
        case 'balcony':
        case 'sitout':
          this._addOutdoorFurniture(group, room, b, elevM, flLabel);
          break;
      }
    }

    this._addFloorAmbientLights(group, floorData, elevM);

    mergeGroupByMaterial(group, { upperParts: this.upperParts });
    return { furnGroup: group, upperParts: this.upperParts, colliders: this.colliders };
  }

  _addCollider(cx, cz, w, d, elevM, h = 1.4) {
    this.colliders.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      yMin: elevM,
      yMax: elevM + h
    });
  }

  _addBedroom(group, room, b, elevM, flLabel) {
    const isMaster = room.type === 'master_bedroom' || room.id === 'f4_bedroom';
    const isChild = room.type === 'child_bedroom';
    const bedW = isMaster ? 1.65 : (isChild ? 1.35 : 1.55);
    const bedL = 2.02;

    const headAgainstWest = room.id.includes('1bhk_bed') || room.id.includes('f4_bedroom') || room.id.includes('f5_mbed');
    const headAgainstSouth = room.id.includes('2bhk_mbed');
    const bedCluster = new THREE.Group();

    let bx = b.cx;
    let bz = b.cz;
    let rotY = 0;

    if (headAgainstWest) {
      bx = b.cx + (room.id.includes('f5_mbed') ? -0.35 : 0.15);
      bz = b.minZ + bedL * 0.5 + 0.18;
      rotY = 0;
    } else if (headAgainstSouth) {
      bx = b.minX + bedL * 0.5 + 0.18;
      bz = b.cz;
      rotY = Math.PI * 0.5;
    } else if (room.id.includes('f5_cbed')) {
      bx = b.cx - 0.25;
      bz = b.maxZ - bedL * 0.5 - 0.22;
      rotY = Math.PI;
    } else {
      bx = b.cx;
      bz = b.minZ + bedL * 0.5 + 0.18;
      rotY = 0;
    }

    // Woven under-bed chamfered rug
    const rug = new THREE.Mesh(
      createRoundedBoxGeo(bedW + 0.85, 0.014, bedL + 0.45, 0.006, 2),
      this.materials.areaRug || this.materials.fabricCream
    );
    rug.position.set(0, 0.011, 0.15);
    rug.receiveShadow = true;
    tagSemantic(rug, {
      name: 'Woven Area Rug',
      category: 'Decor',
      floor: flLabel,
      room: room.name,
      description: 'Textured flatweave under-bed carpet rug',
      priority: 2.1
    });
    bedCluster.add(rug);

    // Sculpted bed assembly
    const bedRes = createBedAssembly(this.materials, {
      bedW,
      bedD: bedL,
      cutH: this.cutH,
      floorLabel: flLabel,
      roomName: room.name
    });
    bedCluster.add(bedRes.group);
    this.upperParts.push(...bedRes.upperParts);

    // Framed diptych artwork over headboard (only on solid walls without headboard windows!)
    if (!room.id.includes('f5_mbed')) {
      for (const ax of [-0.36, 0.36]) {
        const art = this._makeWallArt(0.56, 0.44, flLabel, room.name);
        art.position.set(ax, 1.56, -bedL * 0.5 - 0.01);
        bedCluster.add(art);
        this.upperParts.push(art);
      }
    }

    // Sculpted nightstands & ceramic lamps
    for (const sx of [-1, 1]) {
      const ntRes = createNightstandAndLamp(this.materials, {
        w: 0.44,
        d: 0.40,
        h: 0.48,
        cutH: this.cutH,
        floorLabel: flLabel,
        roomName: room.name
      });
      ntRes.group.position.set(sx * (bedW * 0.5 + 0.34), 0, -bedL * 0.5 + 0.22);
      bedCluster.add(ntRes.group);
      this.upperParts.push(...ntRes.upperParts);
    }

    bedCluster.position.set(bx, elevM, bz);
    bedCluster.rotation.y = rotY;
    group.add(bedCluster);

    // Collider sized properly for orientation
    const rotRightAngle = Math.abs(Math.sin(rotY)) > 0.5;
    this._addCollider(
      bx, bz,
      rotRightAngle ? bedL + 0.15 : bedW + 0.90,
      rotRightAngle ? bedW + 0.90 : bedL + 0.15,
      elevM, 1.4
    );

    // Wardrobe cleanly split across cutH
    if (!room.id.includes('f5_mbed') && !room.id.includes('f5_cbed')) {
      const wardW = Math.min(1.75, b.widthM * 0.46);
      const wx = headAgainstWest && !room.id.includes('2bhk_cbed') ? b.maxX - 0.32 : b.maxX - wardW * 0.5 - 0.15;
      const wz = headAgainstWest && !room.id.includes('2bhk_cbed') ? b.maxZ - 1.25 : b.minZ + 0.32;
      const wrot = headAgainstWest && !room.id.includes('2bhk_cbed') ? Math.PI * 0.5 : 0;

      const wardRes = createWardrobeAssembly(this.materials, {
        w: wardW,
        h: 2.35,
        d: 0.56,
        cutH: this.cutH,
        floorLabel: flLabel,
        roomName: room.name
      });
      wardRes.group.position.set(wx, elevM, wz);
      // Note createWardrobeAssembly faces +Z with back at -Z -> +Math.PI/2 points front into -X (room interior)
      wardRes.group.rotation.y = wrot === 0 ? 0 : -Math.PI * 0.5;
      group.add(wardRes.group);
      this.upperParts.push(...wardRes.upperParts);

      const wRot90 = Math.abs(Math.sin(wrot)) > 0.5;
      this._addCollider(wx, wz, wRot90 ? 0.58 : wardW, wRot90 ? wardW : 0.58, elevM, 2.3);
    }

    // Ceiling fan centered on bedroom (upperParts)
    const fanRes = createCeilingFanAssembly(this.materials, {
      spanRadius: 0.56,
      dropH: 0.28,
      floorLabel: flLabel,
      roomName: room.name
    });
    fanRes.group.position.set(b.cx, elevM + this.ceilClearH, b.cz);
    group.add(fanRes.group);
    this.upperParts.push(fanRes.group);
  }

  _addStudyNook(group, room, b, elevM, flLabel) {
    const deskRes = createStudyDeskAndChair(this.materials, {
      w: Math.min(1.18, b.depthM - 0.18),
      d: 0.54,
      cutH: this.cutH,
      floorLabel: flLabel,
      roomName: room.name
    });
    // Place desk back (-Z) against East wall (b.maxX) facing -X (interior)
    deskRes.group.position.set(b.maxX - 0.32, elevM, b.cz);
    deskRes.group.rotation.y = -Math.PI * 0.5;
    group.add(deskRes.group);
    this.upperParts.push(...deskRes.upperParts);
    this._addCollider(b.cx, b.cz, 0.9, 1.15, elevM, 1.2);
  }

  _addWashBasinConsole(group, room, b, elevM, flLabel) {
    const vanRes = createVanityAssembly(this.materials, {
      w: 0.74,
      d: 0.42,
      rotated: false,
      cutH: this.cutH,
      floorLabel: flLabel,
      roomName: room.name
    });
    vanRes.group.position.set(b.cx, elevM, b.minZ + 0.24);
    group.add(vanRes.group);
    this.upperParts.push(...vanRes.upperParts);
  }

  _addLivingOrLounge(group, room, b, elevM, flLabel) {
    const is4FLiving = room.id === 'f4_living';
    const is5FLounge = room.id === 'f5_lounge';
    const is2bhkLiving = room.id.includes('2bhk_living');

    const sofaLen = is4FLiving ? 2.26 : (is2bhkLiving ? 2.06 : (is5FLounge ? 1.66 : 1.72));
    const tvLen = is4FLiving ? 2.02 : (is2bhkLiving ? 1.56 : 1.50);

    const sofaRes = createSofaAssembly(this.materials, {
      w: sofaLen,
      d: 0.86,
      style: sofaLen < 1.8 ? '2seater' : '3seater',
      cutH: this.cutH,
      floorLabel: flLabel,
      roomName: room.name
    });
    const tvRes = createTVCredenzaAndUnit(this.materials, {
      panelW: tvLen * 1.04,
      cabW: tvLen,
      cutH: this.cutH,
      floorLabel: flLabel,
      roomName: room.name,
      ceilingClearH: this.ceilClearH
    });

    const sofa = sofaRes.group;
    const tvUnit = tvRes.group;
    this.upperParts.push(...sofaRes.upperParts, ...tvRes.upperParts);

    let zoneCx = b.cx;
    let zoneCz = b.cz;

    if (is4FLiving) {
      zoneCx = b.cx;
      zoneCz = this.coords.toWorldZ(32.5);
      sofa.position.set(b.minX + 0.54, elevM, zoneCz);
      sofa.rotation.y = Math.PI * 0.5;
      tvUnit.position.set(b.maxX - 0.24, elevM, zoneCz);
      tvUnit.rotation.y = -Math.PI * 0.5;
      this._addCollider(sofa.position.x, sofa.position.z, 0.90, sofaLen, elevM);
      this._addCollider(tvUnit.position.x, tvUnit.position.z, 0.44, tvLen, elevM);
    } else if (is5FLounge) {
      // Strictly keep X=22.87 Lift Lobby & C.Bed/H.Theater passages wide open!
      zoneCx = this.coords.toWorldX(17.7);
      zoneCz = this.coords.toWorldZ(17.8);
      sofa.position.set(zoneCx, elevM, this.coords.toWorldZ(16.6));
      sofa.rotation.y = Math.PI;
      tvUnit.position.set(this.coords.toWorldX(19.4), elevM, b.minZ + 0.24);
      tvUnit.rotation.y = 0;
      this._addCollider(sofa.position.x, sofa.position.z, sofaLen, 0.90, elevM);
      this._addCollider(tvUnit.position.x, tvUnit.position.z, tvLen, 0.44, elevM);
    } else if (is2bhkLiving) {
      // TV console sits on SOLID North-interior wall Y=12.035 (b.minZ) leaving East W2 open
      zoneCx = this.coords.toWorldX(20.1);
      zoneCz = this.coords.toWorldZ(7.5);
      tvUnit.position.set(zoneCx, elevM, b.minZ + 0.24);
      tvUnit.rotation.y = 0;
      sofa.position.set(zoneCx, elevM, this.coords.toWorldZ(3.9));
      sofa.rotation.y = Math.PI;
      this._addCollider(sofa.position.x, sofa.position.z, sofaLen, 0.90, elevM);
      this._addCollider(tvUnit.position.x, tvUnit.position.z, tvLen, 0.44, elevM);
    } else {
      // 1BHK Living shifted cleanly toward Y=30.5 away from MD & Kitchen entries
      zoneCx = b.cx;
      zoneCz = this.coords.toWorldZ(30.5);
      sofa.position.set(b.minX + 0.54, elevM, zoneCz);
      sofa.rotation.y = Math.PI * 0.5;
      tvUnit.position.set(b.maxX - 0.24, elevM, zoneCz);
      tvUnit.rotation.y = -Math.PI * 0.5;
      this._addCollider(sofa.position.x, sofa.position.z, 0.90, sofaLen, elevM);
      this._addCollider(tvUnit.position.x, tvUnit.position.z, 0.44, tvLen, elevM);
    }

    // Woven textured chamfered area rug + Travertine Coffee Table
    const rugW = is2bhkLiving ? 2.35 : Math.min(2.5, b.widthM * 0.62);
    const rugD = is2bhkLiving ? 1.85 : Math.min(2.1, b.depthM * 0.48);
    const rug = new THREE.Mesh(
      createRoundedBoxGeo(rugW, 0.014, rugD, 0.006, 2),
      this.materials.areaRug || this.materials.fabricCream
    );
    rug.position.set(zoneCx, elevM + 0.014, zoneCz);
    rug.receiveShadow = true;
    tagSemantic(rug, {
      name: 'Woven Area Rug',
      category: 'Decor',
      floor: flLabel,
      room: room.name,
      description: 'Hand-tufted dhurrie living area rug',
      priority: 2.1
    });

    const coffeeRes = createCoffeeTableAssembly(this.materials, {
      w: 0.90,
      d: 0.58,
      round: true,
      floorLabel: flLabel,
      roomName: room.name
    });
    coffeeRes.group.position.set(zoneCx, elevM, zoneCz);
    this._addCollider(zoneCx, zoneCz, 0.92, 0.92, elevM, 0.6);

    // Framed art centered behind sofa ONLY when sofa backs onto a solid wall
    if (!is2bhkLiving && !is5FLounge) {
      const art = this._makeWallArt(0.95, 0.62, flLabel, room.name);
      art.position.set(0, 1.58, -0.44);
      sofa.add(art);
      this.upperParts.push(art);
    }

    // Potted Areca palm tucked neatly into corner
    const pot = createArecaPalm(this.materials, {
      height: 1.32,
      stems: 3,
      inPlanter: true,
      planterStyle: 'stone',
      planterWidth: 0.42,
      label: 'Indoor Areca Palm',
      upperParts: this.upperParts,
      cutH: this.cutH
    });
    const plantX = is5FLounge ? b.minX + 0.38 : (is2bhkLiving ? this.coords.toWorldX(27.2) : b.minX + 0.40);
    const plantZ = is5FLounge ? b.minZ + 0.38 : (is2bhkLiving ? b.minZ + 0.42 : b.maxZ - 0.45);
    pot.position.set(plantX, elevM, plantZ);

    // Ceiling fan above living zone (upperParts)
    const fanRes = createCeilingFanAssembly(this.materials, {
      spanRadius: 0.58,
      dropH: 0.28,
      floorLabel: flLabel,
      roomName: room.name
    });
    fanRes.group.position.set(zoneCx, elevM + this.ceilClearH, zoneCz);
    this.upperParts.push(fanRes.group);

    group.add(rug, sofa, tvUnit, coffeeRes.group, pot, fanRes.group);
  }

  _addDining(group, room, b, elevM, flLabel) {
    const tx = b.cx + 0.45;
    const tz = b.cz;
    const diningRes = createDiningTableAndChairs(this.materials, {
      w: 1.78,
      d: 0.94,
      seatCount: 6,
      floorLabel: flLabel,
      roomName: room.name
    });
    diningRes.group.position.set(tx, elevM, tz);
    group.add(diningRes.group);
    this.upperParts.push(...diningRes.upperParts);
    this._addCollider(tx, tz, 1.95, 1.45, elevM, 1.1);

    // Tiered Halo Dining Chandelier suspended nicely inside Double-Height Atrium
    const chandGroup = new THREE.Group();
    for (const [r, yOff] of [[0.42, 2.48], [0.24, 2.28]]) {
      const chand = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.018, 8, 28),
        this.materials.warmEmissive
      );
      chand.rotation.x = Math.PI * 0.5;
      chand.position.set(tx, elevM + yOff, tz);
      chandGroup.add(chand);
    }
    tagSemantic(chandGroup, {
      name: 'Atrium Halo Chandelier',
      category: 'Lighting',
      floor: flLabel,
      room: room.name,
      description: 'Double-tier warm brass ring chandelier above dining void',
      priority: 3
    });
    group.add(chandGroup);
    this.upperParts.push(chandGroup);
  }

  _addPoojaRoom(group, room, b, elevM, flLabel) {
    const poojaRes = createPoojaAltarAssembly(this.materials, {
      w: Math.min(1.22, b.widthM - 0.14),
      d: 0.48,
      cutH: this.cutH,
      floorLabel: flLabel,
      roomName: room.name
    });
    // Back of Pooja sits against b.maxZ facing -Z into living/hall
    poojaRes.group.position.set(b.cx, elevM, b.maxZ - 0.26);
    poojaRes.group.rotation.y = Math.PI;
    group.add(poojaRes.group);
    this.upperParts.push(...poojaRes.upperParts);
    this._addCollider(b.cx, b.maxZ - 0.26, b.widthM - 0.14, 0.48, elevM, 1.5);
  }

  _addFoyer(group, room, b, elevM, flLabel) {
    const foyerConsole = new THREE.Group();
    const cab = new THREE.Mesh(
      createRoundedBoxGeo(0.38, 0.78, 1.35, 0.018, 3),
      this.materials.woodTeak
    );
    cab.position.set(0, 0.41, 0);
    cab.castShadow = true;
    const top = new THREE.Mesh(
      createRoundedBoxGeo(0.41, 0.032, 1.38, 0.012, 3),
      this.materials.counterMarble
    );
    top.position.set(0, 0.816, 0);
    top.castShadow = true;
    foyerConsole.add(cab, top);
    addContactShadow(foyerConsole, 0.56, 1.50, materialsSafe(this.materials));
    foyerConsole.position.set(b.minX + 0.22, elevM, b.cz + 0.2);
    tagSemantic(foyerConsole, {
      name: 'Entry Foyer Console',
      category: 'Furniture',
      floor: flLabel,
      room: room.name,
      description: 'Teak entry console table with crema marble top & circular mirror',
      priority: 3
    });
    this._addCollider(foyerConsole.position.x, foyerConsole.position.z, 0.42, 1.35, elevM, 1.2);

    const mirror = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.03, 24),
      this.materials.mirror
    );
    mirror.rotation.z = Math.PI * 0.5;
    mirror.position.set(b.minX + 0.04, elevM + 1.48, b.cz + 0.2);
    tagSemantic(mirror, {
      name: 'Circular Foyer Mirror',
      category: 'Decor',
      floor: flLabel,
      room: room.name,
      description: 'Backlit round brass-trimmed wall mirror',
      priority: 3
    });

    const plant = createArecaPalm(this.materials, {
      height: 1.28,
      stems: 3,
      inPlanter: true,
      planterStyle: 'terracotta',
      planterWidth: 0.40,
      label: 'Foyer Areca Palm',
      upperParts: this.upperParts,
      cutH: this.cutH
    });
    plant.position.set(b.minX + 0.35, elevM, b.minZ + 0.45);
    group.add(foyerConsole, mirror, plant);
    this.upperParts.push(mirror);
  }

  _addHomeTheater(group, room, b, elevM, flLabel) {
    // Backlit Acoustic Cinema Screen
    const screenFrame = new THREE.Mesh(
      createRoundedBoxGeo(b.widthM * 0.88, 1.44, 0.05, 0.015, 2),
      this.materials.darkBronze
    );
    screenFrame.position.set(b.cx, elevM + 1.48, b.minZ + 0.05);
    const screen = new THREE.Mesh(
      createRoundedBoxGeo(b.widthM * 0.82, 1.34, 0.03, 0.008, 2),
      this.materials.projectorScreen
    );
    screen.position.set(b.cx, elevM + 1.48, b.minZ + 0.08);
    tagSemantic(screen, {
      name: '4K Cinema Projection Screen',
      category: 'Appliance',
      floor: flLabel,
      room: room.name,
      description: 'Motorized high-contrast projection screen with backlit frame',
      priority: 3
    });
    group.add(screenFrame, screen);
    this.upperParts.push(screenFrame, screen);

    for (const rowZ of [b.cz - 0.45, b.cz + 0.95]) {
      const riserH = rowZ > b.cz ? 0.20 : 0.0;
      if (riserH > 0) {
        const tier = new THREE.Mesh(
          createRoundedBoxGeo(b.widthM - 0.1, riserH, 1.35, 0.014, 2),
          this.materials.acousticWall
        );
        tier.position.set(b.cx, elevM + riserH * 0.5, rowZ);
        group.add(tier);
      }
      for (const sx of [-0.52, 0.52]) {
        const reclRes = createTheaterArmchair(this.materials, {
          w: 0.82,
          d: 0.88,
          floorLabel: flLabel,
          roomName: room.name
        });
        reclRes.group.position.set(b.cx + sx, elevM + riserH, rowZ);
        // Armchair faces -Z screen from +Z -> rotate PI so front +Z aims at -Z screen!
        reclRes.group.rotation.y = Math.PI;
        group.add(reclRes.group);
        this.upperParts.push(...reclRes.upperParts);
        this._addCollider(b.cx + sx, rowZ, 0.82, 0.88, elevM + riserH, 1.3);
      }
    }
  }

  _addWalkInWardrobe(group, room, b, elevM, flLabel) {
    const depth = 0.50;
    const lowH = this.cutH - 0.04;
    const highH = 2.38 - lowH;
    for (const side of [-1, 1]) {
      const cx = side === -1 ? b.minX + depth * 0.5 + 0.04 : b.maxX - depth * 0.5 - 0.04;
      const wardBank = new THREE.Group();
      const cabLow = new THREE.Mesh(
        createRoundedBoxGeo(depth, lowH, b.depthM - 0.30, 0.014, 2),
        this.materials.woodTeak
      );
      cabLow.position.set(cx, elevM + lowH * 0.5, b.cz);
      cabLow.castShadow = true;

      const cabHigh = new THREE.Mesh(
        createRoundedBoxGeo(depth, highH, b.depthM - 0.30, 0.014, 2),
        this.materials.woodTeak
      );
      cabHigh.position.set(cx, elevM + lowH + highH * 0.5, b.cz);
      cabHigh.castShadow = true;

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 2.24, b.depthM - 0.36),
        this.materials.glassClear
      );
      glass.position.set(cx - side * (depth * 0.5 + 0.015), elevM + 1.19, b.cz);
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.02, b.depthM - 0.45),
        this.materials.warmEmissive
      );
      led.position.set(cx - side * 0.12, elevM + 2.30, b.cz);
      wardBank.add(cabLow, cabHigh, glass, led);
      tagSemantic(wardBank, {
        name: 'Glass-Front Walk-In Wardrobe',
        category: 'Furniture',
        floor: flLabel,
        room: room.name,
        description: 'Backlit teakwood dressing closet with smoked glass shutters',
        priority: 3
      });
      group.add(wardBank);
      this.upperParts.push(cabHigh, glass, led);
      this._addCollider(cx, b.cz, depth, b.depthM - 0.30, elevM, 2.3);
    }
  }

  _addOutdoorFurniture(group, room, b, elevM, flLabel) {
    if (room.type === 'sitout' && room.id === 'f5_sitout') {
      const sofaRes = createSofaAssembly(this.materials, {
        w: 1.9,
        d: 0.86,
        style: '3seater',
        cutH: this.cutH,
        floorLabel: flLabel,
        roomName: room.name
      });
      const sofaX = b.minX + 1.08;
      sofaRes.group.position.set(sofaX, elevM, b.minZ + 0.62);

      const coffeeRes = createCoffeeTableAssembly(this.materials, {
        w: 0.92,
        d: 0.56,
        round: false,
        floorLabel: flLabel,
        roomName: room.name
      });
      coffeeRes.group.position.set(sofaX, elevM, b.cz);

      const p1 = createArecaPalm(this.materials, {
        height: 1.45,
        stems: 3,
        inPlanter: true,
        planterStyle: 'stone',
        planterWidth: 0.44,
        label: 'Terrace Areca Palm',
        upperParts: this.upperParts,
        cutH: this.cutH
      });
      p1.position.set(b.maxX - 0.42, elevM, b.maxZ - 0.42);

      const p2 = createFloweringShrub(this.materials, {
        species: 'frangipani',
        height: 1.05,
        seed: 7,
        inPlanter: true,
        planterStyle: 'terracotta',
        planterWidth: 0.40,
        label: 'Potted Frangipani Planter',
        upperParts: this.upperParts,
        cutH: this.cutH
      });
      p2.position.set(b.minX + 0.42, elevM, b.maxZ - 0.42);

      group.add(sofaRes.group, coffeeRes.group, p1, p2);
      this.upperParts.push(...sofaRes.upperParts);
      this._addCollider(sofaX, b.minZ + 0.62, 1.9, 0.88, elevM);
      this._addCollider(sofaX, b.cz, 0.95, 0.60, elevM, 0.7);
    } else if (room.type === 'balcony') {
      const chair = new THREE.Group();
      const seat = new THREE.Mesh(
        createLoftedCushionGeo(0.54, 0.08, 0.52, 0.015, 10),
        this.materials.fabricTaupe
      );
      seat.position.y = 0.40;
      const frame = new THREE.Mesh(
        createRoundedBoxGeo(0.58, 0.36, 0.56, 0.018, 3),
        this.materials.woodTeak
      );
      frame.position.y = 0.18;
      frame.castShadow = true;
      const back = new THREE.Mesh(
        createRoundedBoxGeo(0.58, 0.42, 0.06, 0.016, 3),
        this.materials.woodTeak
      );
      back.position.set(0, 0.56, -0.24);
      back.rotation.x = -0.14;
      chair.add(frame, seat, back);
      chair.position.set(b.cx, elevM, b.minZ + 0.45);
      tagSemantic(chair, {
        name: 'Balcony Lounge Chair',
        category: 'Furniture',
        floor: flLabel,
        room: room.name,
        description: 'Teak and weather-linen outdoor balcony chair',
        priority: 3
      });

      const plant = createFloweringShrub(this.materials, {
        species: 'hibiscus',
        height: 0.92,
        seed: 3,
        inPlanter: true,
        planterStyle: 'terracotta',
        planterWidth: 0.36,
        label: 'Balcony Hibiscus Planter'
      });
      plant.position.set(b.cx, elevM, b.minZ + 1.25);
      group.add(chair, plant);
    }
  }

  _makeWallArt(w, h, floorLabel = '', roomName = '') {
    const art = new THREE.Group();
    const frame = new THREE.Mesh(
      createRoundedBoxGeo(w, h, 0.025, 0.005, 2),
      this.materials.darkBronze
    );
    const mat = new THREE.Mesh(
      createRoundedBoxGeo(w - 0.05, h - 0.05, 0.028, 0.004, 2),
      this.materials.bedSheet
    );
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.14, h - 0.14, 0.031),
      this.materials.framedArt1 || this.materials.exteriorStone
    );
    art.add(frame, mat, canvas);
    tagSemantic(art, {
      name: 'Minimalist Framed Wall Art',
      category: 'Decor',
      floor: floorLabel,
      room: roomName,
      description: 'Matte gallery print in slim brushed bronze frame',
      priority: 2.6
    });
    return art;
  }

  _addFloorAmbientLights(group, floorData, elevM) {
    if (floorData.floorNumber === 0 || !this.lighting) return;
    const fl = floorData.floorNumber;

    const specsByType = {
      living:        { color: 0xffddb0, day: 0.34, night: 1.48, dist: 9.5,  yOff: 2.55, prio: 1.45 },
      lounge:        { color: 0xffddb0, day: 0.36, night: 1.52, dist: 9.8,  yOff: 2.55, prio: 1.55 },
      dining:        { color: 0xffd79e, day: 0.42, night: 1.82, dist: 10.5, yOff: 2.82, prio: 1.90 },
      pooja:         { color: 0xffc670, day: 0.36, night: 1.45, dist: 5.0,  yOff: 2.18, prio: 1.55 },
      kitchen:       { color: 0xffeacc, day: 0.34, night: 1.32, dist: 6.4,  yOff: 2.38, prio: 1.30 },
      master_bedroom:{ color: 0xffd6a5, day: 0.28, night: 1.18, dist: 7.4,  yOff: 2.35, prio: 1.25 },
      bedroom:       { color: 0xffd8ab, day: 0.26, night: 1.10, dist: 6.8,  yOff: 2.35, prio: 1.15 },
      child_bedroom: { color: 0xffdeba, day: 0.26, night: 1.12, dist: 6.6,  yOff: 2.35, prio: 1.15 },
      home_theater:  { color: 0xffb874, day: 0.18, night: 0.82, dist: 6.8,  yOff: 2.38, prio: 1.20 },
      foyer:         { color: 0xffdfb4, day: 0.28, night: 1.15, dist: 6.0,  yOff: 2.50, prio: 1.10 },
      bathroom:      { color: 0xfff0dc, day: 0.22, night: 0.90, dist: 4.5,  yOff: 2.28, prio: 0.70 },
      wardrobe:      { color: 0xffe4c2, day: 0.20, night: 0.82, dist: 4.2,  yOff: 2.28, prio: 0.65 },
      corridor:      { color: 0xffdfb4, day: 0.22, night: 0.92, dist: 6.2,  yOff: 2.52, prio: 0.85 },
      sitout:        { color: 0xffcf8f, day: 0.14, night: 1.32, dist: 6.8,  yOff: 2.42, prio: 1.35 },
      balcony:       { color: 0xffcf8f, day: 0.10, night: 1.15, dist: 5.5,  yOff: 2.38, prio: 1.10 }
    };

    const placedCenters = [];
    for (const room of floorData.rooms) {
      if (room.id.includes('vanity') || room.id.includes('passage') || room.id.includes('utility') || room.id.includes('alcove')) {
        continue;
      }
      const spec = specsByType[room.type];
      if (!spec) continue;
      const b = this.coords.boxToWorld(...room.boundsFt);
      if (b.widthM < 1.0 && b.depthM < 1.0) continue;

      // Avoid clustering multiple lights within 2.4 m of each other on the same floor
      const tooClose = placedCenters.some(([px, pz]) => Math.hypot(px - b.cx, pz - b.cz) < 2.2);
      if (tooClose) continue;
      placedCenters.push([b.cx, b.cz]);

      const yOff = (fl === 4 && room.id === 'f4_dining') ? 3.25 : spec.yOff;
      const pt = new THREE.PointLight(spec.color, spec.day, spec.dist, 1.65);
      pt.position.set(b.cx, elevM + yOff, b.cz);
      pt.userData = {
        dayIntensity: spec.day,
        nightIntensity: spec.night,
        floorNumber: fl,
        roomType: room.type,
        priority: spec.prio
      };
      group.add(pt);

      if (room.type === 'balcony' || room.type === 'sitout') {
        pt.userData.zone = `balc_${fl}`;
        this.lighting.registerExteriorAccent(pt);
        // Subtle architectural wall sconce housing at balcony/sitout wall edge
        const sconce = new THREE.Mesh(
          createRoundedBoxGeo(0.14, 0.22, 0.06, 0.01, 2),
          this.materials.warmEmissive
        );
        sconce.position.set(b.cx, elevM + 2.15, b.minZ + 0.10);
        group.add(sconce);
        this.upperParts.push(sconce);
      } else {
        this.lighting.registerInteriorLight(pt);
      }
    }
  }
}

function materialsSafe(m) {
  return m || {};
}

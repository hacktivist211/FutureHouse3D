import * as THREE from 'three';
import { tagSemantic, createBoxGeo, createCylinderGeo } from '../assets/AssetUtils.js';

function floorLabel(n) {
  if (n === 0) return 'Ground Floor · Parking';
  if (n <= 3) return `${['', '1st', '2nd', '3rd'][n]} Floor · Rental`;
  return n === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
}

/**
 * Builds each floor's structural RCC slab (with exact voids cut out for stairs and lift shaft),
 * room-specific floor finishes (porcelain marble, oak wood, balcony/bath ceramic anti-skid tile),
 * subtle skirting baseboards, and recessed cove ceilings (hidden cleanly in Dollhouse / Cutaway).
 */
function normalizeRect(x1, y1, x2, y2) {
  return {
    x1: Math.min(x1, x2),
    y1: Math.min(y1, y2),
    x2: Math.max(x1, x2),
    y2: Math.max(y1, y2)
  };
}

/**
 * Splits axis-aligned rectangle [rx1, ry1, rx2, ry2] in feet by subtracting every
 * opening in `openings` so finishes and soffits leave exact stair/lift/atrium voids.
 */
function subtractOpeningsFromRect(boundsFt, openings = []) {
  let rects = [normalizeRect(boundsFt[0], boundsFt[1], boundsFt[2], boundsFt[3])];
  const eps = 1e-4;
  for (const op of openings) {
    const o = normalizeRect(op.x1, op.y1, op.x2, op.y2);
    const next = [];
    for (const r of rects) {
      const ix1 = Math.max(r.x1, o.x1);
      const ix2 = Math.min(r.x2, o.x2);
      const iy1 = Math.max(r.y1, o.y1);
      const iy2 = Math.min(r.y2, o.y2);
      if (ix2 - ix1 <= eps || iy2 - iy1 <= eps) {
        next.push(r);
        continue;
      }
      if (ix1 - r.x1 > eps) next.push({ x1: r.x1, y1: r.y1, x2: ix1, y2: r.y2 });
      if (r.x2 - ix2 > eps) next.push({ x1: ix2, y1: r.y1, x2: r.x2, y2: r.y2 });
      if (iy1 - r.y1 > eps) next.push({ x1: ix1, y1: r.y1, x2: ix2, y2: iy1 });
      if (r.y2 - iy2 > eps) next.push({ x1: ix1, y1: iy2, x2: ix2, y2: r.y2 });
    }
    rects = next;
    if (rects.length === 0) break;
  }
  return rects;
}

export class FloorBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
  }

  build(floorData, defaults, nextFloorData = null) {
    const slabGroup = new THREE.Group();
    slabGroup.name = `Floor_${floorData.floorNumber}_SlabAndFinishes`;

    const interiorSlabGroup = new THREE.Group();
    interiorSlabGroup.name = `Floor_${floorData.floorNumber}_InteriorSlabSurface`;
    slabGroup.add(interiorSlabGroup);

    const ceilingGroup = new THREE.Group();
    ceilingGroup.name = `Floor_${floorData.floorNumber}_Ceilings`;

    const elevM = this.coords.toWorldY(floorData.elevationFt);
    const slabThickM = this.coords.lenM(defaults.slabThicknessFt);
    const ceilingY = elevM + this.coords.lenM(floorData.heightFt - defaults.slabThicknessFt);
    const floorOpenings = floorData.slabOpenings || [];
    const ceilingOpenings = nextFloorData?.slabOpenings || [];

    // 1. Structural RCC Slab (extruded downwards from elevM by slabThickM, preserving exact stair/lift voids)
    const holes = floorOpenings.map((op) => {
      const b = this.coords.boxToWorld(op.x1, op.y1, op.x2, op.y2);
      const p = new THREE.Path();
      p.moveTo(b.minX, -b.maxZ);
      p.lineTo(b.maxX, -b.maxZ);
      p.lineTo(b.maxX, -b.minZ);
      p.lineTo(b.minX, -b.minZ);
      p.closePath();
      return p;
    });

    for (const slabDef of floorData.slabs) {
      const pts = slabDef.polygonFt.map(([fx, fy]) => new THREE.Vector2(
        this.coords.toWorldX(fx),
        -this.coords.toWorldZ(fy)
      ));
      const shape = new THREE.Shape(pts);

      if (slabDef.id === 'main_slab') {
        for (const h of holes) shape.holes.push(h);
      }

      const geo = new THREE.ExtrudeGeometry(shape, { depth: slabThickM, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this.materials.slabConcrete);
      mesh.position.y = elevM - slabThickM;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (slabDef.id === 'main_slab') {
        interiorSlabGroup.add(mesh);
      } else {
        slabGroup.add(mesh);
      }
    }

    // 2. Room Floor Finishes & Architectural Cove Ceilings (subtracting structural stair/lift/atrium voids)
    const flLabel = floorLabel(floorData.floorNumber);
    for (const room of floorData.rooms) {
      if (room.type === 'lift' || room.type === 'double_height_void') continue;
      const roomBox = this.coords.boxToWorld(...room.boundsFt);
      const finishMat = this._materialForRoom(room.type);
      const floorParent = (room.type === 'balcony' || room.type === 'sitout' || room.type === 'porch')
        ? slabGroup
        : interiorSlabGroup;

      const floorSubRects = subtractOpeningsFromRect(room.boundsFt, floorOpenings);
      for (const r of floorSubRects) {
        const b = this.coords.boxToWorld(r.x1, r.y1, r.x2, r.y2);
        if (b.widthM < 0.02 || b.depthM < 0.02) continue;
        const floorGeo = createBoxGeo(b.widthM, 0.014, b.depthM);
        const floorMesh = new THREE.Mesh(floorGeo, finishMat);
        floorMesh.position.set(b.cx, elevM + 0.007, b.cz);
        floorMesh.receiveShadow = true;
        floorMesh.userData = { roomId: room.id, roomName: room.name, unit: room.unit };
        tagSemantic(floorMesh, {
          name: room.name,
          category: 'Room',
          floor: flLabel,
          room: room.name,
          description: `${room.unit ? room.unit + ' · ' : ''}${Math.round(roomBox.widthM * 3.28)}' × ${Math.round(roomBox.depthM * 3.28)}' finish floor`,
          priority: 1
        });
        floorParent.add(floorMesh);
      }

      if (room.type === 'balcony' || room.type === 'sitout') {
        if (room.type === 'sitout' && room.id === 'f5_sitout') {
          this._addSitoutPergola(slabGroup, roomBox, ceilingY);
        }
        continue;
      }

      // Gypsum soffit ceiling for enclosed rooms (subtracting openings belonging to the floor above)
      const ceilSubRects = subtractOpeningsFromRect(room.boundsFt, ceilingOpenings);
      const ceilMat = room.type === 'home_theater'
        ? this.materials.acousticWall
        : (this.materials.ceilingPlaster || this.materials.interiorWall);
      let largestCeilBox = null;
      let largestArea = 0;

      for (const r of ceilSubRects) {
        const b = this.coords.boxToWorld(r.x1, r.y1, r.x2, r.y2);
        if (b.widthM < 0.02 || b.depthM < 0.02) continue;
        const ceilGeo = createBoxGeo(b.widthM, 0.045, b.depthM);
        const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
        ceilMesh.position.set(b.cx, ceilingY - 0.022, b.cz);
        ceilMesh.receiveShadow = true;
        ceilingGroup.add(ceilMesh);

        const area = b.widthM * b.depthM;
        if (area > largestArea) {
          largestArea = area;
          largestCeilBox = b;
        }
      }

      // Architectural false-ceiling perimeter drop + glowing cove strip + downlights in primary rooms
      // Placed strictly inside the largest solid ceiling sub-rect so voids/atria remain unobstructed
      if (largestCeilBox && ['living', 'dining', 'lounge', 'master_bedroom', 'bedroom'].includes(room.type)
          && largestCeilBox.widthM > 2.1 && largestCeilBox.depthM > 2.1) {
        const coveW = largestCeilBox.widthM * 0.70;
        const coveD = largestCeilBox.depthM * 0.70;

        const cove = new THREE.Mesh(
          createBoxGeo(coveW, 0.016, coveD),
          this.materials.warmEmissive
        );
        cove.position.set(largestCeilBox.cx, ceilingY - 0.048, largestCeilBox.cz);
        ceilingGroup.add(cove);

        const dropCenter = new THREE.Mesh(
          createBoxGeo(coveW - 0.08, 0.032, coveD - 0.08),
          this.materials.interiorWall
        );
        dropCenter.position.set(largestCeilBox.cx, ceilingY - 0.062, largestCeilBox.cz);
        ceilingGroup.add(dropCenter);

        // Four corner gimbal spotlight pucks
        const spotGeo = createCylinderGeo(0.045, 0.045, 0.014, 10);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const spot = new THREE.Mesh(spotGeo, this.materials.warmEmissive);
            spot.position.set(
              largestCeilBox.cx + sx * coveW * 0.42,
              ceilingY - 0.08,
              largestCeilBox.cz + sz * coveD * 0.42
            );
            ceilingGroup.add(spot);
          }
        }
      }
    }

    // 3. Frameless Glass Balustrade around Floor 5 Double-Height Dining Atrium Void
    if (floorData.voidBalustrades) {
      const railH = this.coords.lenM(3.5);
      for (const seg of floorData.voidBalustrades) {
        const p1x = this.coords.toWorldX(seg.x1);
        const p1z = this.coords.toWorldZ(seg.y1);
        const p2x = this.coords.toWorldX(seg.x2);
        const p2z = this.coords.toWorldZ(seg.y2);
        const len = Math.hypot(p2x - p1x, p2z - p1z);
        const ang = -Math.atan2(p2z - p1z, p2x - p1x);
        const cx = (p1x + p2x) * 0.5;
        const cz = (p1z + p2z) * 0.5;

        const glass = new THREE.Mesh(
          createBoxGeo(len, railH - 0.06, 0.024),
          this.materials.glassClear
        );
        glass.position.set(cx, elevM + (railH - 0.06) * 0.5, cz);
        glass.rotation.y = ang;
        slabGroup.add(glass);

        const cap = new THREE.Mesh(
          createBoxGeo(len + 0.03, 0.044, 0.048),
          this.materials.champagneMetal
        );
        cap.position.set(cx, elevM + railH - 0.02, cz);
        cap.rotation.y = ang;
        tagSemantic(glass, {
          name: 'Atrium Glass Balustrade',
          category: 'Architectural Feature',
          floor: flLabel,
          room: 'Double-Height Void',
          description: 'Frameless toughened glass handrail overlooking dining void',
          priority: 2.3
        });
        slabGroup.add(cap);
      }
    }

    return { slabGroup, ceilingGroup, interiorSlabGroup };
  }

  _addSitoutPergola(group, b, ceilingY) {
    const pergGroup = new THREE.Group();
    const beamH = 0.14;
    const frameW = 0.24;
    const northBeam = new THREE.Mesh(createBoxGeo(frameW, beamH, b.depthM), this.materials.exteriorPlaster);
    northBeam.position.set(b.maxX - frameW * 0.5, ceilingY, b.cz);
    northBeam.castShadow = true;
    const eastBeam = new THREE.Mesh(createBoxGeo(b.widthM, beamH, frameW), this.materials.exteriorPlaster);
    eastBeam.position.set(b.cx, ceilingY, b.maxZ - frameW * 0.5);
    eastBeam.castShadow = true;
    pergGroup.add(northBeam, eastBeam);

    const slats = 11;
    const slatGeo = createBoxGeo(b.widthM - 0.15, 0.10, 0.065);
    for (let i = 0; i < slats; i++) {
      const z = b.minZ + 0.18 + (i / (slats - 1)) * (b.depthM - 0.36);
      const slat = new THREE.Mesh(slatGeo, this.materials.woodTeak);
      slat.position.set(b.cx, ceilingY, z);
      slat.castShadow = true;
      pergGroup.add(slat);
    }
    tagSemantic(pergGroup, {
      name: 'Teakwood Terrace Pergola',
      category: 'Architectural Feature',
      floor: '5th Floor · Duplex Upper',
      room: 'Terrace Sit-Out',
      description: 'Timber-slatted architectural shade canopy over sit-out terrace',
      priority: 2.2
    });
    group.add(pergGroup);
  }

  _materialForRoom(type) {
    switch (type) {
      case 'master_bedroom':
      case 'child_bedroom':
      case 'bedroom':
      case 'wardrobe':
      case 'home_theater':
        return this.materials.woodOak;
      case 'bathroom':
      case 'utility':
        return this.materials.bathTile;
      case 'garage':
        return this.materials.slabConcrete;
      case 'porch':
        return this.materials.exteriorStone;
      case 'balcony':
      case 'sitout':
        return this.materials.balconyTile;
      default:
        return this.materials.marbleCrema;
    }
  }
}

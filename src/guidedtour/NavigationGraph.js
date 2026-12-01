import * as THREE from 'three';

/**
 * Verified architectural waypoint graph spanning Ground Approach + Levels 0..5.
 * Respects exact doorways, party walls (1BHK vs 2BHK never merge),
 * Lift access rules (0–3 open North +X, 4–5 open South -X),
 * Main Dog-Leg Staircase (0 -> 4), and internal Duplex U-Staircase (4 <-> 5).
 */
export class NavigationGraph {
  constructor(coords, floorsData) {
    this.coords = coords;
    this.floorsData = floorsData;
    this.nodes = new Map();
    this.adj = new Map();
    this.wallCollidersByFloor = new Map();
    this.extraCollidersByFloor = new Map();
    this.combinedCollidersByFloor = new Map();
    this.walkableRectsByFloor = new Map();
    this.doorPortalsByFloor = new Map();
    this.grids = new Map();
    this._agentRadius = 0.21;
    this._cellSize = 0.15;

    this._buildStaticCollidersAndWalkZones();
    this._buildGraph();
  }

  _buildStaticCollidersAndWalkZones() {
    for (const fl of this.floorsData) {
      const n = fl.floorNumber;
      const wallBoxes = [];
      const portals = [];

      for (const wall of fl.walls || []) {
        const isHoriz = (wall.x2 - wall.x1) >= (wall.y2 - wall.y1);
        const spanStart = isHoriz ? wall.x1 : wall.y1;
        const spanEnd = isHoriz ? wall.x2 : wall.y2;
        const fixedMin = isHoriz ? wall.y1 : wall.x1;
        const fixedMax = isHoriz ? wall.y2 : wall.x2;
        const ops = [...(wall.openings || [])].sort((a, b) => a.startFt - b.startFt);

        let cur = spanStart;
        const solidIntervals = [];
        for (const op of ops) {
          const isPassable = ['MD', 'MD_ENTRY', 'D', 'D1', 'LIFT'].includes(op.type);
          if (isPassable) {
            if (op.startFt > cur + 0.02) solidIntervals.push([cur, op.startFt]);
            const midAlong = (op.startFt + op.endFt) * 0.5;
            const midFixed = (fixedMin + fixedMax) * 0.5;
            const cx = this.coords.toWorldX(isHoriz ? midAlong : midFixed);
            const cz = this.coords.toWorldZ(isHoriz ? midFixed : midAlong);
            portals.push({
              type: op.type,
              wallId: wall.id,
              isHoriz,
              cx,
              cz,
              halfW: this.coords.lenM(Math.abs(op.endFt - op.startFt)) * 0.5
            });
            cur = op.endFt;
          }
        }
        if (cur < spanEnd - 0.02) solidIntervals.push([cur, spanEnd]);

        for (const [sFt, eFt] of solidIntervals) {
          const b = isHoriz
            ? this.coords.boxToWorld(sFt, fixedMin, eFt, fixedMax)
            : this.coords.boxToWorld(fixedMin, sFt, fixedMax, eFt);
          wallBoxes.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, kind: 'wall' });
        }
      }

      // Slab voids (except ground slab under start steps) act as open well obstacles on walking legs
      for (const op of fl.slabOpenings || []) {
        const b = this.coords.boxToWorld(op.x1, op.y1, op.x2, op.y2);
        wallBoxes.push({
          minX: b.minX + 0.05,
          maxX: b.maxX - 0.05,
          minZ: b.minZ + 0.05,
          maxZ: b.maxZ - 0.05,
          kind: op.id.includes('lift') ? 'lift_void' : 'void'
        });
      }

      const walkRects = [];
      for (const room of fl.rooms || []) {
        if (room.type === 'lift' || room.type === 'double_height_void') continue;
        const b = this.coords.boxToWorld(...room.boundsFt);
        walkRects.push({ minX: b.minX - 0.05, maxX: b.maxX + 0.05, minZ: b.minZ - 0.05, maxZ: b.maxZ + 0.05 });
      }
      if (n === 0) {
        const extApproach = this.coords.boxToWorld(25.0, -5.0, 32.8, 12.2);
        walkRects.push({ minX: extApproach.minX, maxX: extApproach.maxX, minZ: extApproach.minZ, maxZ: extApproach.maxZ });
      }

      this.wallCollidersByFloor.set(n, wallBoxes);
      this.doorPortalsByFloor.set(n, portals);
      this.walkableRectsByFloor.set(n, walkRects);
      this._rebuildFloorCombined(n);
    }
  }

  /** Receives all runtime furniture, column, planter, and railing colliders per floor from SceneManager. */
  setFloorObstacles(collidersByFloorMap) {
    for (const [flNum, list] of collidersByFloorMap.entries()) {
      this.extraCollidersByFloor.set(flNum, (list || []).map((b) => ({ ...b, kind: 'prop' })));
      this._rebuildFloorCombined(flNum);
    }
  }

  _rebuildFloorCombined(floorNumber) {
    const walls = this.wallCollidersByFloor.get(floorNumber) || [];
    const extras = this.extraCollidersByFloor.get(floorNumber) || [];
    this.combinedCollidersByFloor.set(floorNumber, [...walls, ...extras]);
    this.grids.delete(floorNumber); // rebuild lazily on demand
  }

  _isCircleClear(floorNumber, x, z, radius = this._agentRadius, ignoreVoid = false) {
    const boxes = this.combinedCollidersByFloor.get(floorNumber) || [];
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (ignoreVoid && (b.kind === 'void' || b.kind === 'lift_void')) continue;
      if (x >= b.minX - radius && x <= b.maxX + radius && z >= b.minZ - radius && z <= b.maxZ + radius) {
        return false;
      }
    }
    return true;
  }

  hasClearPath(floorNumber, a, b, radius = this._agentRadius) {
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    if (dist < 0.08) return true;
    const steps = Math.max(4, Math.ceil(dist / 0.09));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      if (!this._isCircleClear(floorNumber, x, z, radius, false)) return false;
    }
    return true;
  }

  /** Hard runtime push-out against solid walls and props (never blocks open doorways). */
  resolveCapsuleCollision(floorNumber, pos, radius = 0.20) {
    const boxes = this.combinedCollidersByFloor.get(floorNumber) || [];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (b.kind === 'lift_void' || b.kind === 'void') continue;
        const cx = Math.max(b.minX, Math.min(b.maxX, pos.x));
        const cz = Math.max(b.minZ, Math.min(b.maxZ, pos.z));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
          const dist = Math.sqrt(distSq);
          if (dist > 1e-5) {
            const push = radius - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            // Inside AABB: push toward nearest box face
            const dl = pos.x - (b.minX - radius);
            const dr = (b.maxX + radius) - pos.x;
            const dt = pos.z - (b.minZ - radius);
            const db = (b.maxZ + radius) - pos.z;
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) pos.x = b.minX - radius;
            else if (m === dr) pos.x = b.maxX + radius;
            else if (m === dt) pos.z = b.minZ - radius;
            else pos.z = b.maxZ + radius;
          }
        }
      }
    }
  }

  _getGrid(floorNumber) {
    if (this.grids.has(floorNumber)) return this.grids.get(floorNumber);
    const rects = this.walkableRectsByFloor.get(floorNumber) || [];
    if (rects.length === 0) return null;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const r of rects) {
      minX = Math.min(minX, r.minX);
      maxX = Math.max(maxX, r.maxX);
      minZ = Math.min(minZ, r.minZ);
      maxZ = Math.max(maxZ, r.maxZ);
    }
    const cs = this._cellSize;
    const cols = Math.max(4, Math.ceil((maxX - minX) / cs) + 1);
    const rows = Math.max(4, Math.ceil((maxZ - minZ) / cs) + 1);
    const blocked = new Uint8Array(cols * rows);
    blocked.fill(1);

    for (let r = 0; r < rows; r++) {
      const z = minZ + r * cs;
      for (let c = 0; c < cols; c++) {
        const x = minX + c * cs;
        let insideRoom = false;
        for (let k = 0; k < rects.length; k++) {
          const rect = rects[k];
          if (x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ) {
            insideRoom = true;
            break;
          }
        }
        if (!insideRoom) continue;
        if (this._isCircleClear(floorNumber, x, z, this._agentRadius * 0.90, false)) {
          blocked[r * cols + c] = 0;
        }
      }
    }

    const grid = { minX, minZ, cs, cols, rows, blocked };
    this.grids.set(floorNumber, grid);
    return grid;
  }

  _findWalkableCell(grid, wx, wz) {
    const c0 = Math.max(0, Math.min(grid.cols - 1, Math.round((wx - grid.minX) / grid.cs)));
    const r0 = Math.max(0, Math.min(grid.rows - 1, Math.round((wz - grid.minZ) / grid.cs)));
    if (grid.blocked[r0 * grid.cols + c0] === 0) return [c0, r0];
    for (let rad = 1; rad <= 6; rad++) {
      let best = null;
      let bestD = Infinity;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nc = c0 + dc;
          const nr = r0 + dr;
          if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
          if (grid.blocked[nr * grid.cols + nc] === 0) {
            const px = grid.minX + nc * grid.cs;
            const pz = grid.minZ + nr * grid.cs;
            const d = (px - wx) * (px - wx) + (pz - wz) * (pz - wz);
            if (d < bestD) { bestD = d; best = [nc, nr]; }
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** True A* pathfinder on per-floor NavGrid + swept-circle string pulling smoothing. */
  planFloorWalk(floorNumber, startPos, endPos) {
    if (this.hasClearPath(floorNumber, startPos, endPos, this._agentRadius * 0.92)) {
      return [endPos.clone()];
    }
    const grid = this._getGrid(floorNumber);
    if (!grid) return [endPos.clone()];
    const sc = this._findWalkableCell(grid, startPos.x, startPos.z);
    const gc = this._findWalkableCell(grid, endPos.x, endPos.z);
    if (!sc || !gc) return [endPos.clone()];

    const total = grid.cols * grid.rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const parent = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const sIdx = sc[1] * grid.cols + sc[0];
    const gIdx = gc[1] * grid.cols + gc[0];

    gScore[sIdx] = 0;
    const open = [[Math.hypot(gc[0] - sc[0], gc[1] - sc[1]), sIdx]];
    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]
    ];

    let found = false;
    while (open.length > 0) {
      let bestI = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i][0] < open[bestI][0]) bestI = i;
      }
      const cur = open[bestI][1];
      open[bestI] = open[open.length - 1];
      open.pop();

      if (cur === gIdx) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;

      const cr = Math.floor(cur / grid.cols);
      const cc = cur - cr * grid.cols;
      for (let d = 0; d < 8; d++) {
        const nc = cc + dirs[d][0];
        const nr = cr + dirs[d][1];
        if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
        const ni = nr * grid.cols + nc;
        if (closed[ni] || grid.blocked[ni] !== 0) continue;
        if (d >= 4 && (grid.blocked[cr * grid.cols + nc] !== 0 || grid.blocked[nr * grid.cols + cc] !== 0)) continue;

        const tg = gScore[cur] + dirs[d][2];
        if (tg < gScore[ni]) {
          gScore[ni] = tg;
          parent[ni] = cur;
          const h = Math.hypot(gc[0] - nc, gc[1] - nr);
          open.push([tg + h, ni]);
        }
      }
    }

    if (!found) return [endPos.clone()];

    const pts = [];
    let cur = gIdx;
    while (cur !== -1 && cur !== sIdx) {
      const r = Math.floor(cur / grid.cols);
      const c = cur - r * grid.cols;
      pts.push(new THREE.Vector3(grid.minX + c * grid.cs, endPos.y, grid.minZ + r * grid.cs));
      cur = parent[cur];
    }
    pts.reverse();
    if (pts.length > 0 && this._isCircleClear(floorNumber, endPos.x, endPos.z, this._agentRadius * 0.82, false)) {
      pts[pts.length - 1].copy(endPos);
    }

    // Swept-circle string-pulling simplification so movement stays natural and corner-safe
    const smoothed = [];
    let anchor = startPos.clone();
    let idx = 0;
    while (idx < pts.length) {
      let far = idx;
      for (let j = pts.length - 1; j > idx; j--) {
        if (this.hasClearPath(floorNumber, anchor, pts[j], this._agentRadius * 0.90)) {
          far = j;
          break;
        }
      }
      smoothed.push(pts[far]);
      anchor = pts[far];
      idx = far + 1;
    }
    return smoothed.length > 0 ? smoothed : [endPos.clone()];
  }

  _elevFt(floorNumber) {
    const f = this.floorsData.find((fl) => fl.floorNumber === floorNumber);
    return f ? f.elevationFt : 1.5;
  }

  _addNode({ id, floorNumber, fx, fy, offsetYFt = 0, kind = 'walk', label = '' }) {
    const worldY = this.coords.toWorldY(this._elevFt(floorNumber) + offsetYFt);
    const pos = new THREE.Vector3(
      this.coords.toWorldX(fx),
      worldY,
      this.coords.toWorldZ(fy)
    );
    this.nodes.set(id, { id, floorNumber, fx, fy, offsetYFt, kind, label, pos });
    if (!this.adj.has(id)) this.adj.set(id, []);
  }

  _link(a, b, mode = 'walk', weight = null) {
    const na = this.nodes.get(a);
    const nb = this.nodes.get(b);
    if (!na || !nb) return;
    const dist = weight ?? na.pos.distanceTo(nb.pos);
    this.adj.get(a).push({ to: b, mode, cost: dist });
    this.adj.get(b).push({ to: a, mode, cost: dist });
  }

  _linkDirected(a, b, mode = 'stair_up', weight = null) {
    const na = this.nodes.get(a);
    const nb = this.nodes.get(b);
    if (!na || !nb) return;
    const dist = weight ?? na.pos.distanceTo(nb.pos);
    this.adj.get(a).push({ to: b, mode, cost: dist });
  }

  _buildGraph() {
    // ---------------------------------------------------------
    // 0. EXTERIOR STREET ENTRY -> GROUND FLOOR (Parking & North Vestibule)
    // ---------------------------------------------------------
    this._addNode({ id: 'ext_arrival', floorNumber: 0, fx: 30.8, fy: -4.2, offsetYFt: -1.45, label: 'East Street Gate Arrival' });
    this._addNode({ id: 'ext_gate', floorNumber: 0, fx: 30.6, fy: -1.6, offsetYFt: -0.9, label: 'Pedestrian Gate & Granite Steps' });
    this._addNode({ id: 'g_porch', floorNumber: 0, fx: 30.4, fy: 2.5, label: 'Covered North Entrance Porch' });
    this._addNode({ id: 'g_md_north', floorNumber: 0, fx: 28.61, fy: 5.25, kind: 'door', label: 'North-Facing Main Door' });
    this._addNode({ id: 'g_foyer', floorNumber: 0, fx: 25.8, fy: 5.4, label: 'Ground Entrance Foyer' });
    this._addNode({ id: 'g_foyer_west', floorNumber: 0, fx: 26.2, fy: 9.6, label: 'Foyer Gallery' });
    this._addNode({ id: 'g_gar_door', floorNumber: 0, fx: 22.62, fy: 5.0, kind: 'door', label: 'Garage Access Door' });
    this._addNode({ id: 'g_drive_apron', floorNumber: 0, fx: 16.5, fy: 5.6, label: 'Stilt Driveway Apron' });
    this._addNode({ id: 'g_garage_bays', floorNumber: 0, fx: 13.8, fy: 18.2, label: 'Covered Parking Bays' });
    this._addNode({ id: 'g_garage_west', floorNumber: 0, fx: 16.2, fy: 25.3, label: 'West Garage Lane' });
    this._addNode({ id: 'g_corr_door', floorNumber: 0, fx: 28.61, fy: 25.3, kind: 'door', label: 'Lobby Fire Door' });

    this._addNode({ id: 'g_corr_e', floorNumber: 0, fx: 30.5, fy: 10.2, label: 'North Vestibule Passage' });
    this._addNode({ id: 'f0_lift_wait', floorNumber: 0, fx: 30.5, fy: 15.33, label: 'Ground Lift Lobby' });
    this._addNode({ id: 'f0_lift_door', floorNumber: 0, fx: 28.61, fy: 15.33, kind: 'lift_door' });
    this._addNode({ id: 'f0_lift_cab', floorNumber: 0, fx: 25.86, fy: 15.33, kind: 'lift_cab', label: 'Lift Cab (Ground)' });
    this._addNode({ id: 'f0_corr_w', floorNumber: 0, fx: 30.5, fy: 25.3, label: 'North Corridor' });
    this._addNode({ id: 'f0_stair_turn', floorNumber: 0, fx: 30.5, fy: 27.3 });
    this._addNode({ id: 'f0_stair_foot', floorNumber: 0, fx: 27.362, fy: 27.3, kind: 'stair_base', label: 'Main Stairwell Foot (G)' });

    this._link('ext_arrival', 'ext_gate', 'stair_up');
    this._link('ext_gate', 'g_porch', 'stair_up');
    this._link('g_porch', 'g_md_north');
    this._link('g_md_north', 'g_foyer');
    this._link('g_foyer', 'g_gar_door');
    this._link('g_gar_door', 'g_drive_apron');
    this._link('g_drive_apron', 'g_garage_bays');
    this._link('g_garage_bays', 'g_garage_west');
    this._link('g_garage_west', 'g_corr_door');
    this._link('g_corr_door', 'f0_corr_w');

    this._link('g_foyer', 'g_foyer_west');
    this._link('g_foyer_west', 'g_corr_e');
    this._link('g_corr_e', 'f0_lift_wait');
    this._link('f0_lift_wait', 'f0_corr_w');
    this._link('f0_corr_w', 'f0_stair_turn');
    this._link('f0_stair_turn', 'f0_stair_foot');
    this._link('f0_lift_wait', 'f0_lift_door');
    this._link('f0_lift_door', 'f0_lift_cab');

    // ---------------------------------------------------------
    // 1..3. TYPICAL RENTAL FLOORS (Separate 1BHK & 2BHK + North Common Spine)
    // ---------------------------------------------------------
    for (const n of [1, 2, 3]) {
      const p = `f${n}`;
      this._addNode({ id: `${p}_stair_arr`, floorNumber: n, fx: 30.865, fy: 27.3, label: `Main Stair Arrival (${n}F)` });
      this._addNode({ id: `${p}_stair_foot`, floorNumber: n, fx: 27.362, fy: 27.3, kind: 'stair_base', label: `Main Stair Foot (${n}F)` });
      this._addNode({ id: `${p}_corr_w`, floorNumber: n, fx: 30.5, fy: 24.78, label: `${n}F 1BHK Vestibule` });
      this._addNode({ id: `${p}_lift_wait`, floorNumber: n, fx: 30.5, fy: 15.33, label: `${n}F Lift Lobby` });
      this._addNode({ id: `${p}_lift_door`, floorNumber: n, fx: 28.61, fy: 15.33, kind: 'lift_door' });
      this._addNode({ id: `${p}_lift_cab`, floorNumber: n, fx: 25.86, fy: 15.33, kind: 'lift_cab', label: `Lift Cab (${n}F)` });
      this._addNode({ id: `${p}_corr_e`, floorNumber: n, fx: 30.5, fy: 10.29, label: `${n}F 2BHK Entry Vestibule` });

      // 1BHK Apartment (Unit A)
      this._addNode({ id: `${p}_1bhk_md`, floorNumber: n, fx: 25.61, fy: 24.78, kind: 'door' });
      this._addNode({ id: `${p}_1bhk_living`, floorNumber: n, fx: 22.8, fy: 25.2, label: `${n}F 1BHK Living Hall` });
      this._addNode({ id: `${p}_1bhk_kit`, floorNumber: n, fx: 11.8, fy: 25.4, label: `${n}F 1BHK Kitchen` });
      this._addNode({ id: `${p}_1bhk_bed_door`, floorNumber: n, fx: 12.0, fy: 28.2, kind: 'door' });
      this._addNode({ id: `${p}_1bhk_bed`, floorNumber: n, fx: 11.4, fy: 35.6, label: `${n}F 1BHK Bedroom` });

      // 2BHK Apartment (Unit B)
      this._addNode({ id: `${p}_2bhk_md`, floorNumber: n, fx: 28.61, fy: 10.29, kind: 'door' });
      this._addNode({ id: `${p}_2bhk_living`, floorNumber: n, fx: 24.5, fy: 9.8, label: `${n}F 2BHK Living & Dining` });
      this._addNode({ id: `${p}_2bhk_hall_mid`, floorNumber: n, fx: 15.2, fy: 9.8, label: `${n}F 2BHK Hall` });
      this._addNode({ id: `${p}_2bhk_kit`, floorNumber: n, fx: 11.8, fy: 4.4, label: `${n}F 2BHK Kitchen` });
      this._addNode({ id: `${p}_2bhk_cbed_door`, floorNumber: n, fx: 15.33, fy: 12.2, kind: 'door' });
      this._addNode({ id: `${p}_2bhk_cbed`, floorNumber: n, fx: 15.3, fy: 14.2, label: `${n}F 2BHK Children's Bedroom` });
      this._addNode({ id: `${p}_2bhk_mbed_door`, floorNumber: n, fx: 12.0, fy: 12.2, kind: 'door' });
      this._addNode({ id: `${p}_2bhk_mbed`, floorNumber: n, fx: 11.5, fy: 14.5, label: `${n}F 2BHK Master Bedroom` });

      // Connect Common North Spine
      this._link(`${p}_stair_arr`, `${p}_stair_foot`);
      this._link(`${p}_stair_arr`, `${p}_corr_w`);
      this._link(`${p}_stair_foot`, `${p}_corr_w`);
      this._link(`${p}_corr_w`, `${p}_lift_wait`);
      this._link(`${p}_lift_wait`, `${p}_corr_e`);
      this._link(`${p}_lift_wait`, `${p}_lift_door`);
      this._link(`${p}_lift_door`, `${p}_lift_cab`);

      // Connect 1BHK via MD (25.61, 24.78)
      this._link(`${p}_corr_w`, `${p}_1bhk_md`);
      this._link(`${p}_1bhk_md`, `${p}_1bhk_living`);
      this._link(`${p}_1bhk_living`, `${p}_1bhk_kit`);
      this._link(`${p}_1bhk_kit`, `${p}_1bhk_bed_door`);
      this._link(`${p}_1bhk_bed_door`, `${p}_1bhk_bed`);

      // Connect 2BHK via MD (28.61, 10.29)
      this._link(`${p}_corr_e`, `${p}_2bhk_md`);
      this._link(`${p}_2bhk_md`, `${p}_2bhk_living`);
      this._link(`${p}_2bhk_living`, `${p}_2bhk_hall_mid`);
      this._link(`${p}_2bhk_hall_mid`, `${p}_2bhk_kit`);
      this._link(`${p}_2bhk_hall_mid`, `${p}_2bhk_cbed_door`);
      this._link(`${p}_2bhk_cbed_door`, `${p}_2bhk_cbed`);
      this._link(`${p}_2bhk_hall_mid`, `${p}_2bhk_mbed_door`);
      this._link(`${p}_2bhk_mbed_door`, `${p}_2bhk_mbed`);
    }

    // ---------------------------------------------------------
    // 4. FLOOR 4 — PRIVATE FAMILY DUPLEX (LOWER)
    // ---------------------------------------------------------
    this._addNode({ id: 'f4_stair_arr', floorNumber: 4, fx: 30.86, fy: 27.5, label: '4F Stair Arrival Corridor' });
    this._addNode({ id: 'f4_corr_mid', floorNumber: 4, fx: 30.5, fy: 15.0 });
    this._addNode({ id: 'f4_corr_e', floorNumber: 4, fx: 30.5, fy: 2.25 });
    this._addNode({ id: 'f4_md', floorNumber: 4, fx: 28.61, fy: 2.25, kind: 'door', label: '4F Main Duplex Door' });
    this._addNode({ id: 'f4_foyer', floorNumber: 4, fx: 24.6, fy: 4.5, label: '4F Private Foyer' });
    this._addNode({ id: 'f4_hall', floorNumber: 4, fx: 16.2, fy: 9.8, label: '4F Central Hall' });
    this._addNode({ id: 'f4_pooja', floorNumber: 4, fx: 15.8, fy: 6.4, label: '4F Pooja Room' });
    this._addNode({ id: 'f4_kitchen', floorNumber: 4, fx: 10.6, fy: 9.2, label: '4F Modular Kitchen & Utility' });

    // Private Lift opens SOUTH (-X) directly into Dining & Atrium!
    this._addNode({ id: 'f4_lift_cab', floorNumber: 4, fx: 25.86, fy: 15.33, kind: 'lift_cab', label: 'Private Lift Cab (4F)' });
    this._addNode({ id: 'f4_lift_door', floorNumber: 4, fx: 23.12, fy: 15.33, kind: 'lift_door' });
    this._addNode({ id: 'f4_lift_lobby', floorNumber: 4, fx: 21.4, fy: 15.33, label: '4F Private Lift Arrival' });
    this._addNode({ id: 'f4_dining', floorNumber: 4, fx: 12.6, fy: 17.5, label: '4F Double-Height Dining & Atrium' });
    this._addNode({ id: 'f4_living', floorNumber: 4, fx: 21.4, fy: 23.6, label: '4F Family Living Room' });
    this._addNode({ id: 'f4_passage', floorNumber: 4, fx: 12.2, fy: 24.8 });
    this._addNode({ id: 'f4_bed_door', floorNumber: 4, fx: 12.0, fy: 27.52, kind: 'door' });
    this._addNode({ id: 'f4_bedroom', floorNumber: 4, fx: 11.4, fy: 35.0, label: '4F Guest Bedroom' });
    this._addNode({ id: 'f4_dup_stair_foot', floorNumber: 4, fx: 10.2, fy: 13.85, kind: 'duplex_stair', label: 'Duplex U-Stair Base' });

    this._link('f4_stair_arr', 'f4_corr_mid');
    this._link('f4_corr_mid', 'f4_corr_e');
    this._link('f4_corr_e', 'f4_md');
    this._link('f4_md', 'f4_foyer');
    this._link('f4_foyer', 'f4_hall');
    this._link('f4_hall', 'f4_pooja');
    this._link('f4_hall', 'f4_kitchen');
    this._link('f4_foyer', 'f4_lift_lobby');
    this._link('f4_lift_lobby', 'f4_lift_door');
    this._link('f4_lift_door', 'f4_lift_cab');
    this._link('f4_hall', 'f4_dining');
    this._link('f4_dining', 'f4_dup_stair_foot');
    this._link('f4_lift_lobby', 'f4_living');
    this._link('f4_living', 'f4_passage');
    this._link('f4_passage', 'f4_bed_door');
    this._link('f4_bed_door', 'f4_bedroom');
    this._link('f4_dining', 'f4_passage');

    // ---------------------------------------------------------
    // 5. FLOOR 5 — PRIVATE FAMILY DUPLEX (UPPER)
    // ---------------------------------------------------------
    this._addNode({ id: 'f5_dup_stair_top', floorNumber: 5, fx: 10.4, fy: 21.0, kind: 'duplex_stair', label: '5F Duplex Stair Arrival' });
    this._addNode({ id: 'f5_lounge', floorNumber: 5, fx: 21.4, fy: 19.6, label: '5F Family Lounge' });
    this._addNode({ id: 'f5_lift_lobby', floorNumber: 5, fx: 21.8, fy: 15.33, label: '5F Private Lift Arrival' });
    this._addNode({ id: 'f5_lift_door', floorNumber: 5, fx: 23.12, fy: 15.33, kind: 'lift_door' });
    this._addNode({ id: 'f5_lift_cab', floorNumber: 5, fx: 25.86, fy: 15.33, kind: 'lift_cab', label: 'Private Lift Cab (5F)' });

    this._addNode({ id: 'f5_mbed_door', floorNumber: 5, fx: 15.0, fy: 22.7, kind: 'door' });
    this._addNode({ id: 'f5_mbed', floorNumber: 5, fx: 13.8, fy: 29.8, label: '5F Master Suite' });
    this._addNode({ id: 'f5_balc_door', floorNumber: 5, fx: 1.24, fy: 29.86, kind: 'door' });
    this._addNode({ id: 'f5_balcony', floorNumber: 5, fx: -0.4, fy: 31.5, label: '5F Master Balcony' });

    this._addNode({ id: 'f5_ht_door', floorNumber: 5, fx: 24.36, fy: 22.78, kind: 'door' });
    this._addNode({ id: 'f5_home_theater', floorNumber: 5, fx: 26.8, fy: 24.4, label: '5F Home Theater' });

    this._addNode({ id: 'f5_cbed_door', floorNumber: 5, fx: 21.37, fy: 12.2, kind: 'door' });
    this._addNode({ id: 'f5_cbed', floorNumber: 5, fx: 19.8, fy: 6.2, label: '5F Children\'s Suite' });

    this._addNode({ id: 'f5_sitout_mid', floorNumber: 5, fx: 25.2, fy: 19.7 });
    this._addNode({ id: 'f5_sitout_door', floorNumber: 5, fx: 28.61, fy: 19.7, kind: 'door' });
    this._addNode({ id: 'f5_sitout_pass', floorNumber: 5, fx: 30.5, fy: 17.5 });
    this._addNode({ id: 'f5_sitout', floorNumber: 5, fx: 29.8, fy: 6.4, label: '5F Sit-Out Terrace' });

    this._link('f5_dup_stair_top', 'f5_lounge');
    this._link('f5_lounge', 'f5_lift_lobby');
    this._link('f5_lift_lobby', 'f5_lift_door');
    this._link('f5_lift_door', 'f5_lift_cab');
    this._link('f5_lounge', 'f5_mbed_door');
    this._link('f5_mbed_door', 'f5_mbed');
    this._link('f5_mbed', 'f5_balc_door');
    this._link('f5_balc_door', 'f5_balcony');
    this._link('f5_lounge', 'f5_sitout_mid');
    this._link('f5_sitout_mid', 'f5_ht_door');
    this._link('f5_ht_door', 'f5_home_theater');
    this._link('f5_sitout_mid', 'f5_sitout_door');
    this._link('f5_sitout_door', 'f5_sitout_pass');
    this._link('f5_sitout_pass', 'f5_sitout');
    this._link('f5_lounge', 'f5_cbed_door');
    this._link('f5_cbed_door', 'f5_cbed');

    // ---------------------------------------------------------
    // 6. MAIN DOG-LEG STAIRWAYS (0->1, 1->2, 2->3, 3->4) & DUPLEX U-STAIR (4->5)
    // Exact tread entry/exit coords matching StaircaseBuilder geometry
    // ---------------------------------------------------------
    for (let fl = 0; fl <= 3; fl++) {
      const startId = fl === 0 ? 'f0_stair_foot' : `f${fl}_stair_foot`;
      const endId = `f${fl + 1}_stair_arr`;
      const f1Bot = `stair_${fl}_f1bot`;
      const f1Top = `stair_${fl}_f1top`;
      const m1 = `stair_${fl}_half1`;
      const m2 = `stair_${fl}_half2`;
      const f2Bot = `stair_${fl}_f2bot`;
      const f2Top = `stair_${fl}_f2top`;

      this._addNode({ id: f1Bot, floorNumber: fl, fx: 27.362, fy: 28.20, offsetYFt: 0.0, kind: 'stair_step' });
      this._addNode({ id: f1Top, floorNumber: fl, fx: 27.362, fy: 35.02, offsetYFt: 5.0, kind: 'stair_step' });
      this._addNode({ id: m1, floorNumber: fl, fx: 27.362, fy: 36.35, offsetYFt: 5.0, kind: 'walk' });
      this._addNode({ id: m2, floorNumber: fl, fx: 30.865, fy: 36.35, offsetYFt: 5.0, kind: 'walk' });
      this._addNode({ id: f2Bot, floorNumber: fl, fx: 30.865, fy: 35.02, offsetYFt: 5.0, kind: 'walk' });
      this._addNode({ id: f2Top, floorNumber: fl + 1, fx: 30.865, fy: 28.20, offsetYFt: 0.0, kind: 'stair_step' });
      for (const id of [f1Bot, f1Top, m1, m2, f2Bot, f2Top]) this.nodes.get(id).onStair = true;

      this._link(startId, f1Bot, 'walk');
      this._link(f1Bot, f1Top, 'stair_up');
      this._link(f1Top, m1, 'walk');
      this._link(m1, m2, 'walk');
      this._link(m2, f2Bot, 'walk');
      this._link(f2Bot, f2Top, 'stair_up');
      this._link(f2Top, endId, 'walk');
    }

    // Internal Duplex U-Staircase (4F <-> 5F) matching exact 3-run coordinates
    this._addNode({ id: 'dup_r1_bot', floorNumber: 4, fx: 9.497, fy: 13.87, offsetYFt: 0.0, kind: 'stair_step' });
    this._addNode({ id: 'dup_step_1', floorNumber: 4, fx: 4.495, fy: 13.87, offsetYFt: 3.33, kind: 'stair_step' });
    this._addNode({ id: 'dup_l1_turn', floorNumber: 4, fx: 2.994, fy: 13.87, offsetYFt: 3.33, kind: 'walk' });
    this._addNode({ id: 'dup_step_2', floorNumber: 4, fx: 2.994, fy: 15.371, offsetYFt: 3.33, kind: 'walk' });
    this._addNode({ id: 'dup_step_3', floorNumber: 4, fx: 2.994, fy: 19.532, offsetYFt: 6.67, kind: 'stair_step' });
    this._addNode({ id: 'dup_l2_turn', floorNumber: 4, fx: 2.994, fy: 21.032, offsetYFt: 6.67, kind: 'walk' });
    this._addNode({ id: 'dup_step_4', floorNumber: 4, fx: 4.495, fy: 21.032, offsetYFt: 6.67, kind: 'walk' });
    this._addNode({ id: 'dup_r3_top', floorNumber: 5, fx: 9.497, fy: 21.032, offsetYFt: 0.0, kind: 'stair_step' });
    for (const id of ['dup_r1_bot', 'dup_step_1', 'dup_l1_turn', 'dup_step_2', 'dup_step_3', 'dup_l2_turn', 'dup_step_4', 'dup_r3_top']) {
      this.nodes.get(id).onStair = true;
    }

    this._link('f4_dup_stair_foot', 'dup_r1_bot', 'walk');
    this._link('dup_r1_bot', 'dup_step_1', 'stair_up');
    this._link('dup_step_1', 'dup_l1_turn', 'walk');
    this._link('dup_l1_turn', 'dup_step_2', 'walk');
    this._link('dup_step_2', 'dup_step_3', 'stair_up');
    this._link('dup_step_3', 'dup_l2_turn', 'walk');
    this._link('dup_l2_turn', 'dup_step_4', 'walk');
    this._link('dup_step_4', 'dup_r3_top', 'stair_up');
    this._link('dup_r3_top', 'f5_dup_stair_top', 'walk');

    // Lift Shaft Vertical Links (handled by TransportManager animation, marked 'lift_ride')
    for (let fl = 0; fl <= 4; fl++) {
      this._link(`f${fl}_lift_cab`, `f${fl + 1}_lift_cab`, 'lift_ride', 12.0);
    }
  }

  getNode(id) {
    return this.nodes.get(id) || null;
  }

  /**
   * Shortest collision-free path combining verified doorway/stair topology with
   * per-floor A* + swept-circle smoothing around furniture, columns, and walls.
   */
  findPath(startId, goalId, { allowLift = false } = {}) {
    if (!this.nodes.has(startId) || !this.nodes.has(goalId)) return [];
    if (startId === goalId) return [{ node: this.nodes.get(startId), mode: 'walk' }];

    const dist = new Map();
    const prev = new Map();
    const visited = new Set();
    const pq = [[0, startId]];
    dist.set(startId, 0);

    while (pq.length > 0) {
      pq.sort((a, b) => a[0] - b[0]);
      const [, u] = pq.shift();
      if (visited.has(u)) continue;
      visited.add(u);
      if (u === goalId) break;

      for (const edge of (this.adj.get(u) || [])) {
        if (!allowLift && edge.mode === 'lift_ride') continue;
        const nd = dist.get(u) + edge.cost;
        if (nd < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, nd);
          prev.set(edge.to, { from: u, mode: edge.mode });
          pq.push([nd, edge.to]);
        }
      }
    }

    if (!prev.has(goalId)) return [];
    const coarse = [];
    let cur = goalId;
    while (cur) {
      const pInfo = prev.get(cur);
      coarse.push({ node: this.nodes.get(cur), mode: pInfo ? pInfo.mode : 'walk' });
      cur = pInfo ? pInfo.from : null;
    }
    coarse.reverse();

    // Expand flat same-floor walk segments through A* NavGrid whenever walls or props intervene
    const refined = [coarse[0]];
    const skipKinds = new Set(['lift_cab', 'lift_door', 'stair_step']);
    for (let i = 1; i < coarse.length; i++) {
      const prevSeg = coarse[i - 1];
      const nextSeg = coarse[i];
      const a = prevSeg.node;
      const b = nextSeg.node;

      const sameElev = Math.abs(a.pos.y - b.pos.y) < 0.08;
      const isFlatWalk =
        nextSeg.mode === 'walk' &&
        a.floorNumber === b.floorNumber &&
        sameElev &&
        !skipKinds.has(a.kind) &&
        !skipKinds.has(b.kind) &&
        !this.hasClearPath(a.floorNumber, a.pos, b.pos, this._agentRadius * 0.88);

      if (isFlatWalk) {
        const subPts = this.planFloorWalk(a.floorNumber, a.pos, b.pos);
        for (let k = 0; k < subPts.length; k++) {
          const isLast = k === subPts.length - 1;
          refined.push({
            node: isLast
              ? b
              : {
                  id: `${a.id}_via_${k}`,
                  floorNumber: a.floorNumber,
                  kind: 'walk',
                  label: b.label,
                  pos: subPts[k]
                },
            mode: 'walk'
          });
        }
      } else {
        refined.push(nextSeg);
      }
    }
    return refined;
  }
}

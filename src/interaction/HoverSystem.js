import * as THREE from 'three';

/**
 * Interactive semantic hover & touch-tap identification engine:
 * - Single delegated Raycaster across explicit architectural/site roots (throttled to ~30 Hz)
 * - Skips hidden floors/ceilings/cutaway upperParts, faded neighbor buildings, and drag-orbiting
 * - Respects solid opaque surfaces (never shows hidden interior labels through opaque walls),
 *   while allowing transparent glazing to reveal framed rooms/interiors behind glass
 * - Renders a sleek, non-intrusive viewport-clamped glassmorphic `#hover-tooltip` (`pointer-events: none`)
 */
export class HoverSystem {
  constructor(canvas, camera, hoverRoots = []) {
    this.canvas = canvas;
    this.camera = camera;
    this.hoverRoots = hoverRoots;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.enable(1); // PICK_ONLY_LAYER: original semantic meshes behind render batches
    this.pointerNDC = new THREE.Vector2();

    this._lastRayTime = 0;
    this._throttleMs = 34;
    this._lastClientX = -9999;
    this._lastClientY = -9999;
    this._isPointerDown = false;
    this._downX = 0;
    this._downY = 0;
    this._lastPointerType = 'mouse';
    this._currentKey = '';

    this._initTooltip();
    this._bindEvents();
  }

  _initTooltip() {
    const appEl = document.getElementById('app') || document.body;
    const prev = document.getElementById('hover-tooltip');
    if (prev) prev.remove();

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.id = 'hover-tooltip';
    this.tooltipEl.className = 'hover-tooltip glass-panel hidden';
    this.tooltipEl.innerHTML = `
      <div class="hover-top">
        <span id="hover-cat" class="hover-cat"></span>
        <span id="hover-loc" class="hover-loc"></span>
      </div>
      <div id="hover-name" class="hover-name"></div>
      <div id="hover-desc" class="hover-desc"></div>
    `;
    appEl.appendChild(this.tooltipEl);

    this.catEl = this.tooltipEl.querySelector('#hover-cat');
    this.locEl = this.tooltipEl.querySelector('#hover-loc');
    this.nameEl = this.tooltipEl.querySelector('#hover-name');
    this.descEl = this.tooltipEl.querySelector('#hover-desc');
  }

  _bindEvents() {
    this._onPointerDown = (e) => {
      this._isPointerDown = true;
      this._downX = e.clientX;
      this._downY = e.clientY;
      this._lastPointerType = e.pointerType || 'mouse';
      if (e.pointerType !== 'touch') {
        this.hide();
      }
    };

    this._onPointerUp = (e) => {
      const moved = Math.hypot(e.clientX - this._downX, e.clientY - this._downY);
      this._isPointerDown = false;
      this._lastPointerType = e.pointerType || 'mouse';
      // Touch tap-to-identify support (drag > 8px cancels tooltip and orbits cleanly)
      if (e.pointerType === 'touch') {
        if (moved < 9 && e.target === this.canvas) {
          this._evaluateAt(e.clientX, e.clientY);
        } else {
          this.hide();
        }
      }
    };

    this._onPointerMove = (e) => {
      if (e.pointerType === 'touch') {
        if (this._isPointerDown && Math.hypot(e.clientX - this._downX, e.clientY - this._downY) > 9) {
          this.hide();
        }
        return;
      }
      if (e.target !== this.canvas || this._isPointerDown || (e.buttons && e.buttons !== 0)) {
        this.hide();
        return;
      }

      const dx = e.clientX - this._lastClientX;
      const dy = e.clientY - this._lastClientY;
      if (dx * dx + dy * dy < 4) {
        // Still keep tooltip softly tracking cursor if already open
        if (!this.tooltipEl.classList.contains('hidden')) {
          this._positionTooltip(e.clientX, e.clientY);
        }
        return;
      }

      const now = performance.now();
      if (now - this._lastRayTime < this._throttleMs) {
        if (!this.tooltipEl.classList.contains('hidden')) {
          this._positionTooltip(e.clientX, e.clientY);
        }
        return;
      }

      this._lastRayTime = now;
      this._lastClientX = e.clientX;
      this._lastClientY = e.clientY;
      this._evaluateAt(e.clientX, e.clientY);
    };

    this._onPointerLeave = (e) => {
      this._isPointerDown = false;
      // Touch pointers always fire pointerout/pointerleave right after pointerup; ignoring them keeps the
      // tap-to-identify tooltip visible (it is hidden by the next tap, drag or a tap elsewhere).
      if (e?.pointerType === 'touch') return;
      this.hide();
    };

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
    window.addEventListener('blur', this._onPointerLeave);
  }

  _isVisibleHierarchy(obj) {
    let cur = obj;
    while (cur) {
      if (cur.visible === false) return false;
      if (cur.userData?.ignoreHover) return false;
      cur = cur.parent;
    }
    return true;
  }

  _isFadedOut(obj) {
    const mat = obj.material;
    if (!mat) return false;
    if (Array.isArray(mat)) {
      return mat.every((m) => m && m.transparent && m.opacity < 0.24);
    }
    return Boolean(mat.transparent && mat.opacity < 0.24);
  }

  _isTransparentGlazing(obj) {
    const mat = obj.material;
    if (!mat || Array.isArray(mat)) return false;
    return Boolean(mat.transparent && mat.opacity >= 0.24 && mat.opacity <= 0.72);
  }

  _findSemantic(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData?.semantic) return cur.userData.semantic;
      cur = cur.parent;
    }
    return null;
  }

  _evaluateAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.hoverRoots, true);

    if (!hits || hits.length === 0) {
      this.hide();
      return;
    }

    let firstOpaqueDist = Infinity;
    let bestOpaqueSem = null;
    let bestOpaqueScore = -Infinity;
    let glassFallback = null;

    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (h.distance > firstOpaqueDist + 0.08) break;

      const obj = h.object;
      if (!obj || obj.isLine || obj.isPoints) continue;
      if (!this._isVisibleHierarchy(obj)) continue;
      if (this._isFadedOut(obj)) continue;

      const sem = this._findSemantic(obj);
      const isGlass = this._isTransparentGlazing(obj);

      if (isGlass) {
        if (!glassFallback && sem) glassFallback = sem;
        continue;
      }

      // First opaque blocking surface reached
      if (h.distance < firstOpaqueDist) {
        firstOpaqueDist = h.distance;
      }

      if (sem) {
        const pri = typeof sem.priority === 'number' ? sem.priority : 2;
        if (pri > bestOpaqueScore) {
          bestOpaqueScore = pri;
          bestOpaqueSem = sem;
        }
      } else if (bestOpaqueSem === null) {
        // Untapped opaque surface (terrain/road/neighbor) blocks interior hits behind it
        break;
      }
    }

    const chosen = bestOpaqueSem || glassFallback;
    if (!chosen) {
      this.hide();
      return;
    }

    this._showSemantic(chosen, clientX, clientY);
  }

  _showSemantic(sem, clientX, clientY) {
    const key = `${sem.name}|${sem.category}|${sem.floor}|${sem.room}`;
    if (this._currentKey !== key) {
      this._currentKey = key;
      this.catEl.textContent = sem.category || 'Component';
      const locParts = [sem.floor, sem.room].filter(Boolean);
      this.locEl.textContent = locParts.join(' · ');
      this.locEl.classList.toggle('hidden', locParts.length === 0);
      this.nameEl.textContent = sem.name || 'Architectural Element';
      this.descEl.textContent = sem.description || '';
      this.descEl.classList.toggle('hidden', !sem.description);
    }
    this.tooltipEl.classList.remove('hidden');
    this._positionTooltip(clientX, clientY);
  }

  _positionTooltip(clientX, clientY) {
    const pad = 14;
    const tipW = this.tooltipEl.offsetWidth || 220;
    const tipH = this.tooltipEl.offsetHeight || 68;
    const isTouch = this._lastPointerType === 'touch';
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Keep the tooltip in the free viewport area between the top HUD and any bottom dock / tour card,
    // so on phones it never hides under (or covers) the controls.
    const rectOf = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.classList.contains('hidden')) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? r : null;
    };
    const hud = rectOf('.top-hud-stack');
    let minTop = Math.max(pad, hud && hud.bottom < vh * 0.5 ? hud.bottom + 6 : pad);
    let maxBottom = vh - pad;
    for (const sel of ['#ui-dock', '#guided-tour-panel']) {
      const r = rectOf(sel);
      // Only bottom-anchored, full-ish width bars limit the bottom edge (side rails do not).
      if (r && r.top > vh * 0.45 && r.width > vw * 0.6) maxBottom = Math.min(maxBottom, r.top - 6);
    }
    if (maxBottom - minTop < tipH) { minTop = pad; maxBottom = vh - pad; }

    let left = isTouch ? clientX - tipW * 0.5 : clientX + 16;
    let top = isTouch ? clientY - tipH - 28 : clientY + 16;

    left = Math.max(pad, Math.min(left, vw - tipW - pad));
    if (top < minTop) {
      top = isTouch ? clientY + 28 : minTop;
    }
    if (top + tipH > maxBottom) {
      top = isTouch ? clientY - tipH - 28 : clientY - tipH - 16;
    }
    top = Math.max(minTop, Math.min(top, maxBottom - tipH));

    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  hide() {
    this._currentKey = '';
    this.tooltipEl?.classList.add('hidden');
  }

  dispose() {
    this.hide();
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    window.removeEventListener('blur', this._onPointerLeave);
    this.tooltipEl?.remove();
  }
}

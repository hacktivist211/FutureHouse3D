import { ARCHITECTURAL_VIEWS } from '../navigation/CameraPresets.js';

const NAV_ICONS = {
  iso: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l9 5v10l-9 5-9-5V7l9-5z"/><path d="M12 22V12M21 7l-9 5-9-5"/></svg>`,
  top: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M3 12h18"/></svg>`,
  front: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M8 9h3v3H8zM13 9h3v3h-3zM10 20v-5h4v5"/></svg>`,
  zoomIn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35M11 8v6M8 11h6"/></svg>`,
  zoomOut: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35M8 11h6"/></svg>`,
  dollhouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10l9-7 9 7v11H3V10z"/><path d="M9 21V12h6v9"/></svg>`,
  cutaway: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 18h16v3H4zM6 12h12v6H6z"/><path d="M3 7l18-3" stroke-dasharray="3 2"/></svg>`,
  exploded: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l8 4-8 4-8-4 8-4z"/><path d="M4 12l8 4 8-4"/><path d="M4 17l8 4 8-4"/></svg>`,
  reset: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`
};

export class NavigationUI {
  constructor(container, walkthroughHud, infoPill, callbacks) {
    this.container = container;
    this.walkthroughHud = walkthroughHud;
    this.infoPill = infoPill;
    this.callbacks = callbacks;
    this._render();
  }

  _buildViewsOptionsHtml() {
    const groups = new Map();
    for (const v of ARCHITECTURAL_VIEWS) {
      if (!groups.has(v.group)) groups.set(v.group, []);
      groups.get(v.group).push(v);
    }
    let html = `<option value="" selected disabled>Views ▾ (${ARCHITECTURAL_VIEWS.length})</option>`;
    for (const [grpName, items] of groups.entries()) {
      html += `<optgroup label="${grpName}">`;
      for (const item of items) {
        html += `<option value="${item.id}">${item.label}</option>`;
      }
      html += `</optgroup>`;
    }
    return html;
  }

  _render() {
    this.container.innerHTML = `
      <button type="button" id="btn-preset-iso" class="ui-btn" title="Isometric 3D perspective">${NAV_ICONS.iso}<span>Isometric</span></button>
      <button type="button" id="btn-preset-top" class="ui-btn" title="Top-down floor plan view">${NAV_ICONS.top}<span>Top</span></button>
      <button type="button" id="btn-preset-front" class="ui-btn" title="East street-front elevation">${NAV_ICONS.front}<span>Front</span></button>
      <select id="camera-views-select" class="ui-select" aria-label="Jump to a saved camera view" title="Jump to curated architectural camera views">${this._buildViewsOptionsHtml()}</select>
      <div class="divider-v"></div>
      <button type="button" id="btn-zoom-in" class="ui-btn" aria-label="Zoom in" title="Zoom closer">${NAV_ICONS.zoomIn}<span>Zoom +</span></button>
      <button type="button" id="btn-zoom-out" class="ui-btn" aria-label="Zoom out" title="Zoom out">${NAV_ICONS.zoomOut}<span>Zoom −</span></button>
      <div class="divider-v"></div>
      <button type="button" id="btn-dollhouse" class="ui-btn" aria-pressed="false" title="Open exterior walls & ceilings to inspect all floors">${NAV_ICONS.dollhouse}<span>Dollhouse</span></button>
      <button type="button" id="btn-cutaway" class="ui-btn" aria-pressed="false" title="Lower walls to see inside every room clearly">${NAV_ICONS.cutaway}<span>Cutaway</span></button>
      <button type="button" id="btn-exploded" class="ui-btn" aria-pressed="false" title="Separate all 6 G+5 floor plates vertically">${NAV_ICONS.exploded}<span>Exploded</span></button>
      <button type="button" id="btn-reset-view" class="ui-btn" title="Reset camera position">${NAV_ICONS.reset}<span>Reset</span></button>
    `;

    this.btnDollhouse = this.container.querySelector('#btn-dollhouse');
    this.btnCutaway = this.container.querySelector('#btn-cutaway');
    this.btnExploded = this.container.querySelector('#btn-exploded');
    this.viewsSelect = this.container.querySelector('#camera-views-select');

    this.container.querySelector('#btn-preset-iso').addEventListener('click', () => this.callbacks.onPreset('iso'));
    this.container.querySelector('#btn-preset-top').addEventListener('click', () => this.callbacks.onPreset('top'));
    this.container.querySelector('#btn-preset-front').addEventListener('click', () => this.callbacks.onPreset('front'));
    this.viewsSelect.addEventListener('change', () => {
      const id = this.viewsSelect.value;
      if (id) {
        this.callbacks.onSelectNamedView?.(id);
      }
    });
    this.container.querySelector('#btn-zoom-in').addEventListener('click', () => this.callbacks.onZoom(0.8));
    this.container.querySelector('#btn-zoom-out').addEventListener('click', () => this.callbacks.onZoom(1.25));
    this.btnDollhouse.addEventListener('click', () => this.callbacks.onToggleDollhouse());
    this.btnCutaway.addEventListener('click', () => this.callbacks.onToggleCutaway());
    this.btnExploded.addEventListener('click', () => this.callbacks.onToggleExploded?.());
    this.container.querySelector('#btn-reset-view').addEventListener('click', () => {
      this.viewsSelect.value = '';
      this.callbacks.onResetView();
    });
  }

  populateWalkthroughRooms(roomList) {
    const options = roomList
      .map((r, i) => `<option value="${i}">${r.label}</option>`)
      .join('');
    this.walkthroughHud.innerHTML = `
      <span><strong>Walkthrough</strong></span>
      <label style="display:flex;align-items:center;gap:6px;">
        <span>Jump to:</span>
        <select id="wt-room-select">${options}</select>
      </label>
      <span>Drag mouse to look · <span class="kbd">W</span><span class="kbd">A</span><span class="kbd">S</span><span class="kbd">D</span> or Arrows to walk · <span class="kbd">Esc</span> to exit</span>
    `;
    this._wtRoomList = roomList;
    const sel = this.walkthroughHud.querySelector('#wt-room-select');
    sel.addEventListener('change', () => {
      const idx = parseInt(sel.value, 10);
      const item = roomList[idx];
      if (item) this.callbacks.onRoomJump(item);
    });
  }

  syncWalkthroughRoom(roomId) {
    if (!this._wtRoomList || !roomId) return;
    const idx = this._wtRoomList.findIndex((r) => r.id === roomId);
    const sel = this.walkthroughHud.querySelector('#wt-room-select');
    if (sel && idx >= 0) sel.value = String(idx);
  }

  updateState({
    dollhouse,
    cutaway,
    exploded,
    walkthrough,
    selectedFloor,
    allFloors = true,
    visibleFloors = [0, 1, 2, 3, 4, 5],
    exteriorMode
  }) {
    for (const [btn, on] of [[this.btnDollhouse, dollhouse], [this.btnCutaway, cutaway], [this.btnExploded, exploded]]) {
      if (!btn) continue;
      btn.classList.toggle('active', !!on);
      btn.setAttribute('aria-pressed', String(!!on));
    }
    this.walkthroughHud.classList.add('hidden');
    this.container.classList.toggle('hidden', !!walkthrough);

    let badge = '';
    let text = '';
    const selList = Array.isArray(selectedFloor) ? selectedFloor : (typeof selectedFloor === 'number' ? [selectedFloor] : []);

    if (walkthrough) {
      badge = 'Guided Walkthrough';
      text = 'Follow your architectural guide through the residence · Choose Lift or Stairs between levels';
    } else if (exploded) {
      badge = 'Exploded Architectural View';
      text = 'Ground Floor + 5 Residential levels separated vertically around the continuous lift spine';
    } else if (!allFloors && (selectedFloor === 'none' || visibleFloors.length === 0)) {
      badge = 'No Floor Selected';
      text = 'Select a floor in the left panel or click All Floors to continue';
    } else if (!allFloors && selList.length > 1) {
      const names = selList.map((n) => (n === 0 ? 'G' : `${n}F`)).join(' + ');
      const isDuplexPair = selList.length === 2 && selList[0] === 4 && selList[1] === 5;
      badge = isDuplexPair ? '4F + 5F · Private Family Duplex' : `Multi-Floor · ${names}`;
      text = isDuplexPair
        ? 'Connected lower & upper duplex shown simultaneously with internal atrium staircase & lift core'
        : `Displaying ${selList.length} selected floor levels simultaneously at architectural elevations`;
    } else if (selList.length === 1 && selList[0] === 0) {
      badge = 'Ground Floor · Parking & North Entry';
      text = 'Covered stilt garage (Bay 01, Bay 02 & 2W zone) · North-facing main entrance vestibule & lift lobby';
    } else if (selList.length === 1 && (selList[0] === 4 || selList[0] === 5)) {
      badge = selList[0] === 4 ? '4th Floor · Duplex Lower' : '5th Floor · Duplex Upper';
      text = 'Private Family Residence · Card-authorized lift opens South directly inside the home';
    } else if (selList.length === 1 && selList[0] >= 1 && selList[0] <= 3) {
      badge = `${['', '1st', '2nd', '3rd'][selList[0]]} Floor · Rental`;
      text = 'Separate 1BHK (Apt A) & 2BHK (Apt B) · Common lift opens North into 3\'-6" corridor';
    } else if (dollhouse) {
      badge = 'Dollhouse View';
      text = 'Orbit around the building — facing walls open automatically to reveal all G + 5 levels';
    } else if (cutaway) {
      badge = 'Cutaway Plan View';
      text = 'Walls lowered to 3\'-9" for unobstructed inspection of room layouts and circulation';
    } else if (exteriorMode === 'exterior') {
      badge = 'Mr. Seshaiah Residence · Bengaluru';
      text = 'G + 5 Plot (36\' × 40\' × 33\' × 39\'-11½") · North Entrance · East Street Frontage';
    }

    if (text) {
      this.infoPill.innerHTML = `<span class="info-badge">${badge}</span><span>${text}</span>`;
      this.infoPill.classList.remove('hidden');
    } else {
      this.infoPill.classList.add('hidden');
    }
  }
}

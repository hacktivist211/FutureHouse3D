import { LAYOUT_MQ, relocateWithMedia } from './Toolbar.js';

const EYE_OPEN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-6.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-3.17 4.74"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

const FLOOR_META = [
  { num: 5, title: '5th Floor', short: '5th', sub: 'Duplex Upper · Private Lift' },
  { num: 4, title: '4th Floor', short: '4th', sub: 'Duplex Lower · Private Lift' },
  { num: 3, title: '3rd Floor', short: '3rd', sub: 'Rental · 1BHK + 2BHK' },
  { num: 2, title: '2nd Floor', short: '2nd', sub: 'Rental · 1BHK + 2BHK' },
  { num: 1, title: '1st Floor', short: '1st', sub: 'Rental · 1BHK + 2BHK' },
  { num: 0, title: 'Ground Floor', short: 'G', sub: 'Parking · Garage · N Entry' }
];

export class FloorSelector {
  constructor(container, callbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this._render();
  }

  _render() {
    let html = `
      <div class="panel-heading-row">
        <span class="panel-heading">Floors</span>
        <span id="floors-selection-summary" class="floor-count-chip" aria-live="polite">All 6</span>
        <button id="floor-panel-collapse" type="button" class="panel-collapse-btn" aria-expanded="true" aria-controls="floor-pills-scroll" aria-label="Collapse floor list" title="Collapse or expand the floor list"><span aria-hidden="true">▾</span></button>
      </div>
      <div id="floor-pills-scroll" class="floor-pills-scroll" role="group" aria-label="Choose floors (tap several to compare)">
        <div class="floor-row floor-row-all" data-floor="all">
          <button id="floor-btn-all" type="button" class="floor-btn" data-floor="all" aria-pressed="true" aria-label="All floors">
            <div class="floor-btn-top">
              <span class="floor-btn-main">All Floors</span>
              <span class="floor-btn-short">All</span>
              <span class="floor-badge">ALL</span>
            </div>
            <span class="floor-btn-sub">Complete G + 5 View</span>
          </button>
        </div>
    `;

    for (const f of FLOOR_META) {
      html += `
        <div class="floor-row" data-floor="${f.num}">
          <button id="floor-btn-${f.num}" type="button" class="floor-btn" data-floor="${f.num}" aria-pressed="false" aria-label="${f.title}">
            <div class="floor-btn-top">
              <span class="floor-btn-main">${f.title}</span>
              <span class="floor-btn-short">${f.short}</span>
              <span class="floor-badge" aria-hidden="true">SELECTED</span>
            </div>
            <span class="floor-btn-sub">${f.sub}</span>
          </button>
          <button id="floor-eye-${f.num}" type="button" class="eye-btn" data-eye="${f.num}" title="Hide or show ${f.title}" aria-label="Show ${f.title}" aria-pressed="true">
            ${EYE_OPEN}
          </button>
        </div>
      `;
    }

    html += `
      </div>
      <div class="floor-focus-drawer" role="group" aria-label="Context focus">
        <div class="panel-heading panel-subheading">Context Focus</div>
        <div class="focus-controls">
          <button id="btn-auto-focus" type="button" role="switch" aria-checked="true" class="focus-toggle active" title="Automatically fade neighboring buildings that block the main residence">
            <span class="focus-label">Auto Focus</span>
            <span class="toggle-pill" aria-hidden="true"><span class="toggle-thumb"></span></span>
          </button>
          <button id="btn-neighborhood" type="button" role="switch" aria-checked="true" class="focus-toggle active" title="Show or hide surrounding neighborhood buildings">
            <span class="focus-label">Neighborhood</span>
            <span class="toggle-pill" aria-hidden="true"><span class="toggle-thumb"></span></span>
          </button>
          <button id="btn-house-focus" type="button" role="switch" aria-checked="false" class="focus-toggle" title="Prioritize unobstructed view of the main house">
            <span class="focus-label">House Focus</span>
            <span class="toggle-pill" aria-hidden="true"><span class="toggle-thumb"></span></span>
          </button>
        </div>
      </div>
    `;

    this.container.innerHTML = html;
    this.summaryChip = this.container.querySelector('#floors-selection-summary');

    // Empty selection center prompt banner inside #app
    const appEl = document.getElementById('app') || document.body;
    const prevEmpty = document.getElementById('empty-floors-prompt');
    if (prevEmpty) prevEmpty.remove();
    this.emptyPrompt = document.createElement('div');
    this.emptyPrompt.id = 'empty-floors-prompt';
    this.emptyPrompt.className = 'empty-floors-prompt glass-panel hidden';
    this.emptyPrompt.innerHTML = `
      <div class="empty-prompt-title">Select a floor to continue</div>
      <div class="empty-prompt-sub">Tap one or more floors in the floor list to inspect them together, or restore all levels.</div>
      <button id="btn-empty-show-all" type="button" class="ui-btn active">Show All Floors</button>
    `;
    appEl.appendChild(this.emptyPrompt);
    this.emptyPrompt.querySelector('#btn-empty-show-all').addEventListener('click', () => {
      this.callbacks.onSelectFloor('all');
    });

    this.container.querySelector('#floor-btn-all').addEventListener('click', () => {
      this.callbacks.onSelectFloor('all');
    });

    for (const f of FLOOR_META) {
      this.container.querySelector(`#floor-btn-${f.num}`).addEventListener('click', () => {
        this.callbacks.onSelectFloor(f.num);
      });
      this.container.querySelector(`#floor-eye-${f.num}`).addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onToggleFloorVisibility(f.num);
      });
    }

    this.btnAutoFocus = this.container.querySelector('#btn-auto-focus');
    this.btnNeighborhood = this.container.querySelector('#btn-neighborhood');
    this.btnHouseFocus = this.container.querySelector('#btn-house-focus');

    this.collapseBtn = this.container.querySelector('#floor-panel-collapse');
    this.collapseBtn?.addEventListener('click', () => {
      const collapsed = !this.container.classList.contains('is-collapsed');
      this.container.classList.toggle('is-collapsed', collapsed);
      this.collapseBtn.setAttribute('aria-expanded', String(!collapsed));
      this.collapseBtn.setAttribute('aria-label', collapsed ? 'Expand floor list' : 'Collapse floor list');
    });

    // Phones / short landscape: the Context Focus toggles move into the Menu sheet.
    relocateWithMedia(LAYOUT_MQ.compact, [
      { node: this.container.querySelector('.floor-focus-drawer'), target: () => document.getElementById('sheet-slot-floors') }
    ]);

    this.btnAutoFocus.addEventListener('click', () => this.callbacks.onToggleAutoFocus?.());
    this.btnNeighborhood.addEventListener('click', () => this.callbacks.onToggleNeighborhood?.());
    this.btnHouseFocus.addEventListener('click', () => this.callbacks.onToggleHouseFocus?.());
  }

  updateState({
    allFloors = true,
    selectedFloors = new Set([0, 1, 2, 3, 4, 5]),
    visibleFloors = [0, 1, 2, 3, 4, 5],
    hiddenFloors = new Set(),
    walkthrough = false,
    autoFocus = true,
    neighborhoodVisible = true,
    houseFocus = false
  }) {
    const allBtn = this.container.querySelector('#floor-btn-all');
    allBtn.classList.toggle('active', !!allFloors);
    allBtn.setAttribute('aria-pressed', String(!!allFloors));

    for (const f of FLOOR_META) {
      const btn = this.container.querySelector(`#floor-btn-${f.num}`);
      const eye = this.container.querySelector(`#floor-eye-${f.num}`);
      const isHidden = hiddenFloors.has(f.num);
      const isSelected = !allFloors && selectedFloors.has(f.num);
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
      eye.classList.toggle('is-hidden', isHidden);
      eye.setAttribute('aria-pressed', String(!isHidden));
      eye.setAttribute('aria-label', `Show ${f.title}`);
      eye.innerHTML = isHidden ? EYE_OFF : EYE_OPEN;
    }

    if (this.summaryChip) {
      if (allFloors) {
        this.summaryChip.textContent = hiddenFloors.size ? `${visibleFloors.length}/6` : 'All 6';
      } else if (selectedFloors.size === 0) {
        this.summaryChip.textContent = 'None';
      } else {
        const list = [...selectedFloors].sort((a, b) => a - b);
        const fmt = list.map((n) => (n === 0 ? 'G' : `${n}F`));
        this.summaryChip.textContent = fmt.join('+');
      }
    }

    if (this.emptyPrompt) {
      const showEmpty = !walkthrough && visibleFloors.length === 0;
      this.emptyPrompt.classList.toggle('hidden', !showEmpty);
    }

    for (const [btn, on] of [[this.btnAutoFocus, autoFocus], [this.btnNeighborhood, neighborhoodVisible], [this.btnHouseFocus, houseFocus]]) {
      if (!btn) continue;
      btn.classList.toggle('active', !!on);
      btn.setAttribute('aria-checked', String(!!on));
    }
  }
}

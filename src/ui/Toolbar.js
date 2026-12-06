import { DATE_PRESETS, TIME_PRESETS } from '../visualization/SolarLunarCalculator.js';

const ICONS = {
  building: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M9 10h.01M15 10h.01M9 14h.01M15 14h.01"/></svg>`,
  orbit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a8 8 0 1 0-2.4 2.4"/></svg>`,
  walk: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="4" r="2"/><path d="M9 20l2-6-2-3 4-2 2 3 3 1M7 14l2-3"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`,
  evening: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 10V2M4.93 10.93l1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2M16 18a4 4 0 0 0-8 0"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  reset: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
  tools: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>`
};

function formatPresetClock(hours) {
  const totalMins = Math.round((((hours % 24) + 24) % 24) * 60) % 1440;
  const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
  const mm = String(totalMins % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Layout tiers (must match the media queries in styles.css):
 *  - compact: phones in portrait (< 600px wide) and any short landscape screen (<= 500px tall)
 *  - dock:    compact + tablets in portrait / narrow windows (< 1024px wide)
 * These are viewport media queries (no user-agent sniffing). They only decide which container
 * a few existing controls live in; all styling is in CSS.
 */
export const LAYOUT_MQ = {
  compact: '(max-width: 599px), (max-height: 500px)',
  dock: '(max-width: 1023px), (max-height: 500px)'
};

/**
 * True on mobile phones (touch/coarse pointer paired with phone portrait width or short landscape
 * dimensions), while keeping laptops, desktops, and tablets/iPads unchanged.
 */
export function isMobilePhoneViewport() {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth || 0;
  const h = window.innerHeight || 0;
  const mq = (q) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  const hasCoarse = mq('(pointer: coarse)') || mq('(any-pointer: coarse)');
  const hasFinePrimary = mq('(pointer: fine)');
  const touchDevice = hasCoarse || ((typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) && !hasFinePrimary);
  const phoneViewport = (w > 0 && w <= 599) || (h > 0 && h <= 500 && w <= 960);
  return Boolean(touchDevice && phoneViewport);
}

/**
 * Moves `node`s into `target()` containers while `query` matches, and back to their exact original
 * DOM position otherwise (a comment marker remembers the spot). Event listeners stay attached.
 */
export function relocateWithMedia(query, moves, onChange = null) {
  const mq = window.matchMedia(query);
  const marks = moves.map(({ node }) => {
    const mark = document.createComment('relocate-slot');
    node.before(mark);
    return mark;
  });
  const apply = () => {
    moves.forEach(({ node, target }, i) => {
      if (mq.matches) {
        const t = target();
        if (t && node.parentNode !== t) t.appendChild(node);
      } else if (marks[i].nextSibling !== node) {
        marks[i].after(node);
      }
    });
    onChange?.(mq.matches);
  };
  apply();
  if (mq.addEventListener) mq.addEventListener('change', apply);
  else mq.addListener?.(apply);
  return mq;
}

function setPressed(btn, on) {
  if (!btn) return;
  btn.classList.toggle('active', !!on);
  btn.setAttribute('aria-pressed', String(!!on));
}

export class Toolbar {
  constructor(container, callbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.popoverOpen = false;
    this.sheetOpen = false;
    this._tourLoading = false;
    this._render();
  }

  _render() {
    this.container.innerHTML = `
      <div class="brand-block">
        <div class="brand-title">FutureHouse3D</div>
        <div class="brand-subtitle">Mr. Seshaiah Residence · Bengaluru (G + 5)</div>
        <div id="mode-chip" class="mode-chip" aria-live="polite">Exterior · Day</div>
      </div>
      <div class="top-actions">
        <div class="seg-group view-mode-group" role="group" aria-label="Exterior or interior view">
          <button id="btn-exterior" type="button" class="ui-btn active" aria-pressed="true" title="View exterior architecture">${ICONS.building}<span>Exterior</span></button>
          <button id="btn-interior" type="button" class="ui-btn" aria-pressed="false" title="Look inside furnished rooms">${ICONS.building}<span>Interior</span></button>
        </div>
        <div class="divider-v div-explore"></div>
        <button id="btn-explore" type="button" class="ui-btn active" aria-pressed="true" title="Rotate, pan, and zoom around the building">${ICONS.orbit}<span class="btn-label">Explore</span></button>
        <button id="btn-walkthrough" type="button" class="ui-btn walk-btn" aria-pressed="false" title="Start human-led guided architectural tour">${ICONS.walk}<span id="btn-walkthrough-label">Guided Tour</span></button>
        <div class="divider-v div-env"></div>
        <div class="time-pill-group" role="group" aria-label="Lighting time of day">
          <div class="env-mode-group" role="group" aria-label="Day, evening or night lighting">
            <button id="btn-mode-day" type="button" class="ui-btn active" aria-pressed="true" title="Bright Bengaluru daylight">${ICONS.sun}<span class="btn-label">Day</span></button>
            <button id="btn-mode-evening" type="button" class="ui-btn" aria-pressed="false" title="Warm golden hour sunset">${ICONS.evening}<span class="btn-label">Evening</span></button>
            <button id="btn-mode-night" type="button" class="ui-btn" aria-pressed="false" title="Night sky & architectural lighting">${ICONS.moon}<span class="btn-label">Night</span></button>
          </div>
          <button id="btn-time-popover" type="button" class="ui-btn time-tune-btn" title="Astronomical date, sun & moon settings" aria-label="Date, time of day and render quality" aria-expanded="false" aria-controls="time-popover">${ICONS.clock}<span id="time-pill-clock">09:30</span><span class="time-btn-label">Date, time &amp; quality</span><span class="time-caret" aria-hidden="true">▾</span></button>
        </div>
        <button id="btn-reset-top" type="button" class="ui-btn reset-btn" title="Return to default starting view" aria-label="Reset view">${ICONS.reset}<span class="btn-label">Reset</span></button>
        <button id="btn-mobile-drawer" type="button" class="ui-btn menu-btn" title="Views, cutaway, layers, date & quality controls" aria-label="Menu: more controls" aria-expanded="false" aria-controls="ui-sheet">${ICONS.tools}<span class="mobile-drawer-label">Menu</span></button>
      </div>
    `;

    const appEl = document.getElementById('app') || document.body;
    const existingPopover = document.getElementById('time-popover');
    if (existingPopover) existingPopover.remove();

    const dateChips = DATE_PRESETS.map((d) => `
      <button type="button" class="date-chip-btn" data-date-str="${d.dateStr}" title="${d.title}">${d.label}</button>
    `).join('');

    const presetButtons = TIME_PRESETS.map((p) => `
      <button type="button" class="time-preset-btn" data-preset-id="${p.id}" title="${p.label} (${formatPresetClock(p.hours)})">
        <span class="time-preset-name">${p.label}</span>
        <span class="time-preset-sub" data-preset-clock="${p.id}">${formatPresetClock(p.hours)}</span>
      </button>
    `).join('');

    this.popover = document.createElement('div');
    this.popover.id = 'time-popover';
    this.popover.className = 'time-popover glass-panel hidden';
    this.popover.setAttribute('role', 'dialog');
    this.popover.setAttribute('aria-label', 'Date, sky, sun and render quality');
    this.popover.innerHTML = `
      <div class="time-popover-head">
        <div>
          <div class="time-popover-title">Bengaluru Date, Sky &amp; Sun</div>
          <div class="time-popover-sub">12.97° N, 77.59° E · N Entry / E Road</div>
        </div>
        <div class="time-popover-readout">
          <span id="time-readout-clock" class="time-clock">09:30</span>
          <span id="time-readout-phase" class="info-badge">Morning</span>
          <button id="btn-time-popover-done" type="button" class="ui-btn popover-done-btn">Done</button>
        </div>
      </div>
      <div class="popover-mode-row" role="group" aria-label="Quick lighting mode">
        <button id="pop-mode-day" type="button" class="quality-chip-btn active" aria-pressed="true">Day</button>
        <button id="pop-mode-evening" type="button" class="quality-chip-btn" aria-pressed="false">Evening</button>
        <button id="pop-mode-night" type="button" class="quality-chip-btn" aria-pressed="false">Night</button>
      </div>
      <div class="sky-date-row">
        <input type="date" id="env-date-input" class="env-date-input" value="2026-12-01" aria-label="Calendar date" />
        <div class="date-chip-group">${dateChips}</div>
      </div>
      <div class="time-slider-wrap">
        <input type="range" id="time-hours-slider" class="time-slider" min="0" max="24" step="0.05" value="9.5" aria-label="Time of day hours" />
        <div class="time-ticks">
          <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
        </div>
      </div>
      <div class="astro-telemetry" id="astro-telemetry-bar">
        <span id="astro-sun-metrics">Sun Alt --° · --</span>
        <span id="astro-sun-events">SR --:-- · SN --:-- · SS --:--</span>
        <span id="astro-moon-metrics">Moon --</span>
      </div>
      <div class="time-preset-grid">
        ${presetButtons}
      </div>
      <div class="quality-row">
        <span class="quality-label">Render Quality</span>
        <div class="quality-chip-group" role="group" aria-label="Render quality profile">
          <button type="button" class="quality-chip-btn" data-quality="high" aria-pressed="false">High</button>
          <button type="button" class="quality-chip-btn" data-quality="balanced" aria-pressed="false">Balanced</button>
          <button type="button" class="quality-chip-btn" data-quality="mobile_mid" aria-pressed="false">Mobile</button>
          <button type="button" class="quality-chip-btn" data-quality="mobile_low" aria-pressed="false">Eco</button>
        </div>
      </div>
    `;
    appEl.appendChild(this.popover);

    this.btnExterior = this.container.querySelector('#btn-exterior');
    this.btnInterior = this.container.querySelector('#btn-interior');
    this.btnExplore = this.container.querySelector('#btn-explore');
    this.btnWalk = this.container.querySelector('#btn-walkthrough');
    this.btnWalkLabel = this.container.querySelector('#btn-walkthrough-label');
    this.btnDay = this.container.querySelector('#btn-mode-day');
    this.btnEvening = this.container.querySelector('#btn-mode-evening');
    this.btnNight = this.container.querySelector('#btn-mode-night');
    this.btnTimePopover = this.container.querySelector('#btn-time-popover');
    this.pillClockEl = this.container.querySelector('#time-pill-clock');
    this.btnReset = this.container.querySelector('#btn-reset-top');
    this.btnMobileDrawer = this.container.querySelector('#btn-mobile-drawer');
    this.modeChipEl = this.container.querySelector('#mode-chip');

    this.readoutClockEl = this.popover.querySelector('#time-readout-clock');
    this.readoutPhaseEl = this.popover.querySelector('#time-readout-phase');
    this.dateInput = this.popover.querySelector('#env-date-input');
    this.dateChipButtons = Array.from(this.popover.querySelectorAll('.date-chip-btn'));
    this.timeSlider = this.popover.querySelector('#time-hours-slider');
    this.sunMetricsEl = this.popover.querySelector('#astro-sun-metrics');
    this.sunEventsEl = this.popover.querySelector('#astro-sun-events');
    this.moonMetricsEl = this.popover.querySelector('#astro-moon-metrics');
    this.presetButtons = Array.from(this.popover.querySelectorAll('.time-preset-btn'));
    this.qualityButtons = Array.from(this.popover.querySelectorAll('[data-quality]'));
    this.popDay = this.popover.querySelector('#pop-mode-day');
    this.popEvening = this.popover.querySelector('#pop-mode-evening');
    this.popNight = this.popover.querySelector('#pop-mode-night');

    this.btnExterior.addEventListener('click', () => this.callbacks.onExteriorInterior('exterior'));
    this.btnInterior.addEventListener('click', () => this.callbacks.onExteriorInterior('interior'));
    this.btnExplore.addEventListener('click', () => this.callbacks.onExplore());
    this.btnWalk.addEventListener('click', () => this.callbacks.onWalkthrough());
    this.btnDay.addEventListener('click', () => this.callbacks.onSetEnvMode('day'));
    this.btnEvening.addEventListener('click', () => this.callbacks.onSetEnvMode('evening'));
    this.btnNight.addEventListener('click', () => this.callbacks.onSetEnvMode('night'));
    this.popDay?.addEventListener('click', () => this.callbacks.onSetEnvMode('day'));
    this.popEvening?.addEventListener('click', () => this.callbacks.onSetEnvMode('evening'));
    this.popNight?.addEventListener('click', () => this.callbacks.onSetEnvMode('night'));
    this.btnReset.addEventListener('click', () => this.callbacks.onReset());

    this.btnMobileDrawer?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._setSheetOpen(!this.sheetOpen);
    });
    document.getElementById('btn-sheet-close')?.addEventListener('click', () => this._setSheetOpen(false));
    this.popover.querySelector('#btn-time-popover-done')?.addEventListener('click', () => this._setPopoverOpen(false));

    this.qualityButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSetQualityProfile?.(btn.dataset.quality);
      });
    });

    this.btnTimePopover.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.sheetOpen) this._setSheetOpen(false);
      this._setPopoverOpen(!this.popoverOpen);
    });

    this.dateInput.addEventListener('change', (e) => {
      if (e.target.value) this.callbacks.onSetDate?.(e.target.value);
    });
    this.dateChipButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSetDate?.(btn.dataset.dateStr);
      });
    });

    this.timeSlider.addEventListener('input', (e) => {
      const h = parseFloat(e.target.value);
      this.callbacks.onSetTimeHours?.(h, false);
    });
    this.timeSlider.addEventListener('change', (e) => {
      const h = parseFloat(e.target.value);
      this.callbacks.onSetTimeHours?.(h, true);
    });

    this.presetButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSelectTimePreset?.(btn.dataset.presetId);
      });
    });

    this._onDocPointerDown = (e) => {
      if (this.popoverOpen && !this.popover.contains(e.target) && !this.btnTimePopover.contains(e.target)) {
        this._setPopoverOpen(false);
      }
      if (this.sheetOpen) {
        const sheetEl = document.getElementById('ui-sheet');
        const floorEl = document.getElementById('floor-panel');
        if (
          !sheetEl?.contains(e.target) &&
          !floorEl?.contains(e.target) &&
          !this.btnMobileDrawer?.contains(e.target)
        ) {
          this._setSheetOpen(false);
        }
      }
    };
    document.addEventListener('pointerdown', this._onDocPointerDown);

    this._onDocKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (this.popoverOpen) {
        this._setPopoverOpen(false);
        this.btnTimePopover?.focus();
      } else if (this.sheetOpen) {
        this._setSheetOpen(false);
        this.btnMobileDrawer?.focus();
      }
    };
    document.addEventListener('keydown', this._onDocKeyDown);

    // Responsive placement (viewport media queries only — no device sniffing).
    // Phones / short landscape: Exterior-Interior + date/time button live in the Menu sheet.
    relocateWithMedia(LAYOUT_MQ.compact, [
      { node: this.container.querySelector('.view-mode-group'), target: () => document.getElementById('sheet-slot-toolbar') },
      { node: this.btnTimePopover, target: () => document.getElementById('sheet-slot-toolbar') }
    ]);
    // Phones + tablets (portrait): Walkthrough, Day/Evening/Night and Reset live in the bottom quick dock.
    relocateWithMedia(LAYOUT_MQ.dock, [
      { node: this.btnWalk, target: () => document.getElementById('dock-quick') },
      { node: this.container.querySelector('.env-mode-group'), target: () => document.getElementById('dock-quick') },
      { node: this.btnReset, target: () => document.getElementById('dock-quick') }
    ], () => this._refreshWalkLabel());
    this._dockMq = window.matchMedia(LAYOUT_MQ.dock);
    this._dockMq.addEventListener?.('change', () => { if (!this._dockMq.matches) this._setSheetOpen(false); });
  }

  _setSheetOpen(open) {
    this.sheetOpen = !!open;
    const appNode = document.getElementById('app');
    appNode?.classList.toggle('sheet-open', this.sheetOpen);
    this.btnMobileDrawer?.classList.toggle('active', this.sheetOpen);
    this.btnMobileDrawer?.setAttribute('aria-expanded', String(this.sheetOpen));
    if (this.sheetOpen && this.popoverOpen) this._setPopoverOpen(false);
  }

  _refreshWalkLabel() {
    if (!this.btnWalkLabel) return;
    const inDock = !!this.btnWalk?.closest('#dock-quick');
    this.btnWalkLabel.textContent = this._tourLoading ? 'Loading…' : (inDock ? 'Walkthrough' : 'Guided Tour');
  }

  _setPopoverOpen(open) {
    this.popoverOpen = open;
    this.popover.classList.toggle('hidden', !open);
    this.btnTimePopover.classList.toggle('active', open);
    this.btnTimePopover.setAttribute('aria-expanded', String(open));
  }

  updateState({
    exteriorMode,
    walkthrough,
    tourLoading = false,
    qualityProfile = 'high',
    envMode,
    dateStr = '2026-12-01',
    timeHours = 9.5,
    formattedTime = '09:30',
    timeLabel = 'Morning',
    activeTimePreset = null,
    astroSummary = null
  }) {
    setPressed(this.btnExterior, exteriorMode === 'exterior' && !walkthrough);
    setPressed(this.btnInterior, exteriorMode === 'interior' || walkthrough);
    setPressed(this.btnExplore, !walkthrough);
    setPressed(this.btnWalk, walkthrough || tourLoading);
    this._tourLoading = !!tourLoading;
    this.btnWalk.setAttribute('aria-busy', String(!!tourLoading));
    this._refreshWalkLabel();
    for (const qBtn of this.qualityButtons || []) {
      setPressed(qBtn, qBtn.dataset.quality === qualityProfile);
    }

    setPressed(this.btnDay, envMode === 'day');
    setPressed(this.btnEvening, envMode === 'evening');
    setPressed(this.btnNight, envMode === 'night');
    setPressed(this.popDay, envMode === 'day');
    setPressed(this.popEvening, envMode === 'evening');
    setPressed(this.popNight, envMode === 'night');

    const appNode = document.getElementById('app');
    appNode?.classList.toggle('is-walkthrough', !!walkthrough);
    if (this.modeChipEl) {
      const envLabel = { day: 'Day', evening: 'Evening', night: 'Night' }[envMode] || '';
      const viewLabel = walkthrough
        ? 'Walkthrough'
        : tourLoading
          ? 'Loading tour…'
          : (exteriorMode === 'interior' ? 'Interior' : 'Exterior');
      this.modeChipEl.textContent = envLabel ? `${viewLabel} · ${envLabel}` : viewLabel;
    }

    if (this.pillClockEl) this.pillClockEl.textContent = formattedTime;
    if (this.readoutClockEl) this.readoutClockEl.textContent = formattedTime;
    if (this.readoutPhaseEl) this.readoutPhaseEl.textContent = timeLabel;
    if (this.dateInput && document.activeElement !== this.dateInput) {
      this.dateInput.value = dateStr;
    }
    for (const chip of this.dateChipButtons) {
      setPressed(chip, chip.dataset.dateStr === dateStr);
    }
    if (this.timeSlider && document.activeElement !== this.timeSlider) {
      this.timeSlider.value = String(Number(timeHours).toFixed(2));
    }

    if (astroSummary) {
      if (this.sunMetricsEl) {
        const sunVisStr = astroSummary.sunAltDeg >= 0
          ? `Sun Alt ${astroSummary.sunAltDeg}° · ${astroSummary.sunCompass} (${astroSummary.sunAzDeg}°)`
          : `Sun below horizon (${astroSummary.sunAltDeg}°)`;
        this.sunMetricsEl.textContent = sunVisStr;
      }
      if (this.sunEventsEl) {
        this.sunEventsEl.textContent = `SR ${astroSummary.sunriseClock} · Noon ${astroSummary.solarNoonClock} · SS ${astroSummary.sunsetClock}`;
      }
      if (this.moonMetricsEl) {
        const moonPosStr = astroSummary.moonAltDeg > 0
          ? `Alt ${astroSummary.moonAltDeg}° ${astroSummary.moonCompass}`
          : `Below horizon (Rises ${astroSummary.moonriseClock})`;
        this.moonMetricsEl.textContent = `Moon: ${astroSummary.moonPhaseName} (${astroSummary.moonFractionPct}%) · ${moonPosStr}`;
      }
      if (astroSummary.presetClocks) {
        for (const [pid, clk] of Object.entries(astroSummary.presetClocks)) {
          const el = this.popover.querySelector(`[data-preset-clock="${pid}"]`);
          if (el) el.textContent = clk;
        }
      }
    }

    for (const btn of this.presetButtons) {
      const pid = btn.dataset.presetId;
      const preset = TIME_PRESETS.find((t) => t.id === pid);
      const resolvedClock = astroSummary?.presetClocks?.[pid];
      let targetHrs = preset ? preset.hours : 9.5;
      if (resolvedClock && /^\d{2}:\d{2}$/.test(resolvedClock)) {
        const [rh, rm] = resolvedClock.split(':').map(Number);
        targetHrs = rh + rm / 60;
      }
      const isClose = activeTimePreset ? pid === activeTimePreset : Math.abs(targetHrs - timeHours) < 0.28;
      setPressed(btn, isClose);
    }
  }
}

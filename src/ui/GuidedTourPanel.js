/**
 * Renders the interactive Guided Tour Comic Speech Bubble, Playback Bar,
 * Optional TTS Voice Controls, and Floor-Transition Choice Modal (Take Lift | Take Stairs).
 */
export class GuidedTourPanel {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.el = null;
    this.transportEl = null;
    this._render();
  }

  _render() {
    const appEl = document.getElementById('app') || document.body;

    const prev = document.getElementById('guided-tour-panel');
    if (prev) prev.remove();
    const prevTr = document.getElementById('guided-transport-prompt');
    if (prevTr) prevTr.remove();

    this.el = document.createElement('div');
    this.el.id = 'guided-tour-panel';
    this.el.className = 'guided-tour-panel hidden';
    this.el.innerHTML = `
      <div class="comic-speech-bubble" role="dialog" aria-label="Architectural Guide Narration">
        <div class="bubble-tail" aria-hidden="true"></div>
        <div class="bubble-header">
          <div class="guide-avatar-chip">
            <span class="guide-avatar-dot" aria-hidden="true"></span>
            <span>Rohan · Guide</span>
          </div>
          <span id="gt-progress-chip" class="gt-progress-chip">Location 1 of 12</span>
          <button id="gt-btn-collapse" type="button" class="gt-collapse-btn" aria-expanded="true" aria-controls="gt-dialogue-text" aria-label="Hide guide text" title="Hide or show the guide's words"><span class="gt-collapse-icon" aria-hidden="true">▾</span><span class="gt-collapse-label">Hide text</span></button>
        </div>
        <div id="gt-room-title" class="gt-room-title">Welcome</div>
        <p id="gt-dialogue-text" class="gt-dialogue-text" aria-live="polite">Preparing tour...</p>
        <div class="gt-bubble-footer">
          <span id="gt-next-label" class="gt-next-label">Next: Entrance Foyer</span>
          <div id="gt-tour-mode-tag" class="gt-mode-tag">Complete G+5 Tour</div>
        </div>
      </div>

      <div class="guided-controls-bar glass-panel" role="toolbar" aria-label="Tour controls">
        <button id="gt-btn-restart" type="button" class="ui-btn gt-btn-secondary" title="Restart tour from beginning"><span class="gt-ico" aria-hidden="true">↺</span><span class="gt-lbl">Restart</span></button>
        <button id="gt-btn-pause" type="button" class="ui-btn gt-btn-primary active" aria-pressed="false" title="Pause or resume guided walkthrough"><span class="gt-ico" aria-hidden="true">⏸</span><span class="gt-lbl">Pause</span></button>
        <button id="gt-btn-skip" type="button" class="ui-btn gt-btn-primary" title="Skip to next architectural highlight"><span class="gt-lbl">Next</span><span class="gt-ico" aria-hidden="true">⏭</span></button>
        <div class="divider-v"></div>
        <button id="gt-btn-tts" type="button" class="ui-btn gt-btn-secondary" aria-pressed="false" title="Toggle voice narration (Web Speech API)"><span class="gt-ico" aria-hidden="true">🔇</span><span class="gt-lbl">Voice</span></button>
        <button id="gt-btn-mute" type="button" class="ui-btn" aria-pressed="false" title="Mute narration audio">Mute</button>
        <input id="gt-vol-slider" class="gt-vol-slider" type="range" min="0" max="1" step="0.05" value="0.85" aria-label="Voice narration volume" />
        <div class="divider-v"></div>
        <button id="gt-btn-exit" type="button" class="ui-btn gt-exit-btn" title="Exit guided tour back to Explore"><span class="gt-ico" aria-hidden="true">✕</span><span class="gt-lbl">End Tour</span></button>
      </div>
    `;

    this.transportEl = document.createElement('div');
    this.transportEl.id = 'guided-transport-prompt';
    this.transportEl.className = 'guided-transport-prompt glass-panel hidden';
    this.transportEl.setAttribute('role', 'group');
    this.transportEl.setAttribute('aria-labelledby', 'gt-tr-title');
    // Button labels are fixed plain text "TAKE LIFT" / "TAKE STAIRS"; the planner's variant wording
    // (e.g. "Duplex Stairs", "Main Stairs") is shown as a caption under the label.
    this.transportEl.innerHTML = `
      <div class="gt-tr-eyebrow" id="gt-tr-title">How would you like to move upstairs?</div>
      <div class="gt-tr-buttons">
        <button id="gt-btn-take-lift" type="button" class="gt-tr-btn gt-tr-lift">
          <span class="gt-tr-icon" aria-hidden="true">🛗</span>
          <span class="gt-tr-copy">
            <strong class="gt-tr-label">TAKE LIFT</strong>
            <span id="gt-tr-lift-title" class="gt-tr-variant">Lift</span>
            <small id="gt-tr-lift-sub">Ride panoramic lift car</small>
          </span>
        </button>
        <button id="gt-btn-take-stairs" type="button" class="gt-tr-btn gt-tr-stairs">
          <span class="gt-tr-icon" aria-hidden="true">🪜</span>
          <span class="gt-tr-copy">
            <strong class="gt-tr-label">TAKE STAIRS</strong>
            <span id="gt-tr-stair-title" class="gt-tr-variant">Stairs</span>
            <small id="gt-tr-stair-sub">Walk staircase step by step</small>
          </span>
        </button>
      </div>
      <div id="gt-tr-countdown" class="gt-tr-countdown" aria-live="polite"></div>
    `;

    // The transport prompt lives inside the tour panel so that on phones it stacks naturally above
    // the tour controls (desktop keeps it fixed top-right via CSS).
    this.el.prepend(this.transportEl);
    appEl.appendChild(this.el);

    this.progressEl = this.el.querySelector('#gt-progress-chip');
    this.titleEl = this.el.querySelector('#gt-room-title');
    this.textEl = this.el.querySelector('#gt-dialogue-text');
    this.nextEl = this.el.querySelector('#gt-next-label');
    this.modeEl = this.el.querySelector('#gt-tour-mode-tag');

    this.btnRestart = this.el.querySelector('#gt-btn-restart');
    this.btnPause = this.el.querySelector('#gt-btn-pause');
    this.btnSkip = this.el.querySelector('#gt-btn-skip');
    this.btnTts = this.el.querySelector('#gt-btn-tts');
    this.btnMute = this.el.querySelector('#gt-btn-mute');
    this.volSlider = this.el.querySelector('#gt-vol-slider');
    this.btnExit = this.el.querySelector('#gt-btn-exit');

    this.trTitleEl = this.transportEl.querySelector('#gt-tr-title');
    this.btnLift = this.transportEl.querySelector('#gt-btn-take-lift');
    this.btnStairs = this.transportEl.querySelector('#gt-btn-take-stairs');
    this.trLiftTitle = this.transportEl.querySelector('#gt-tr-lift-title');
    this.trLiftSub = this.transportEl.querySelector('#gt-tr-lift-sub');
    this.trStairTitle = this.transportEl.querySelector('#gt-tr-stair-title');
    this.trStairSub = this.transportEl.querySelector('#gt-tr-stair-sub');
    this.trCountdownEl = this.transportEl.querySelector('#gt-tr-countdown');

    this.btnRestart.addEventListener('click', () => this.callbacks.onRestart?.());
    this.btnPause.addEventListener('click', () => this.callbacks.onTogglePause?.());
    this.btnSkip.addEventListener('click', () => this.callbacks.onSkipNext?.());
    this.btnExit.addEventListener('click', () => this.callbacks.onExit?.());

    this.btnTts.addEventListener('click', () => this.callbacks.onToggleTts?.());
    this.btnMute.addEventListener('click', () => this.callbacks.onToggleMute?.());
    this.volSlider.addEventListener('input', (e) => {
      this.callbacks.onVolumeChange?.(parseFloat(e.target.value));
    });

    this.btnCollapse = this.el.querySelector('#gt-btn-collapse');
    this.btnCollapse?.addEventListener('click', () => this._setCollapsed(!this.el.classList.contains('is-collapsed')));

    this.btnLift.addEventListener('click', () => this.callbacks.onChooseTransport?.('lift'));
    this.btnStairs.addEventListener('click', () => this.callbacks.onChooseTransport?.('stairs'));
  }

  _setCollapsed(collapsed) {
    this.el.classList.toggle('is-collapsed', collapsed);
    this.btnCollapse?.setAttribute('aria-expanded', String(!collapsed));
    this.btnCollapse?.setAttribute('aria-label', collapsed ? 'Show guide text' : 'Hide guide text');
    const lbl = this.btnCollapse?.querySelector('.gt-collapse-label');
    if (lbl) lbl.textContent = collapsed ? 'Show text' : 'Hide text';
  }

  _setBtn(btn, icon, label) {
    if (!btn) return;
    const ico = btn.querySelector('.gt-ico');
    const lbl = btn.querySelector('.gt-lbl');
    if (ico) ico.textContent = icon;
    if (lbl) lbl.textContent = label;
  }

  setVisible(visible) {
    this.el.classList.toggle('hidden', !visible);
    document.getElementById('app')?.classList.toggle('tour-open', !!visible);
    if (!visible) this.hideTransportPrompt();
  }

  updateDialogue({ title, text, index, total, nextLabel, modeLabel, paused, ttsEnabled, muted, volume }) {
    if (this.titleEl) this.titleEl.textContent = title || 'Guided Tour';
    if (this.textEl) this.textEl.textContent = text || '';
    if (this.progressEl) this.progressEl.textContent = `Location ${index} of ${total}`;
    if (this.nextEl) this.nextEl.textContent = nextLabel ? `Next: ${nextLabel}` : 'Tour Highlight';
    if (this.modeEl && modeLabel) this.modeEl.textContent = modeLabel;

    if (this.btnPause) {
      this._setBtn(this.btnPause, paused ? '▶' : '⏸', paused ? 'Resume' : 'Pause');
      this.btnPause.classList.toggle('active', !paused);
      this.btnPause.setAttribute('aria-pressed', String(!!paused));
    }
    if (this.btnTts) {
      this._setBtn(this.btnTts, ttsEnabled ? '🔊' : '🔇', 'Voice');
      this.btnTts.classList.toggle('active', !!ttsEnabled);
      this.btnTts.setAttribute('aria-pressed', String(!!ttsEnabled));
    }
    if (this.btnMute) {
      this.btnMute.textContent = muted ? 'Unmute' : 'Mute';
      this.btnMute.classList.toggle('active', !!muted);
      this.btnMute.setAttribute('aria-pressed', String(!!muted));
    }
    if (this.volSlider && typeof volume === 'number') {
      this.volSlider.value = String(volume);
    }
  }

  showTransportPrompt(spec, autoSecondsLeft = null) {
    const fFrom = spec.fromFloor === 0 ? 'Ground' : `${spec.fromFloor}F`;
    const fTo = `${spec.toFloor}F`;
    this.trTitleEl.textContent = `Moving from ${fFrom} → ${fTo}`;
    const variant = (label, fallback) => String(label || fallback).replace(/^\s*take\s+/i, '');
    this.trLiftTitle.textContent = variant(spec.liftLabel, 'Lift');
    this.trLiftSub.textContent = spec.liftSub || 'Ride panoramic elevator';
    this.trStairTitle.textContent = variant(spec.stairLabel, 'Stairs');
    this.trStairSub.textContent = spec.stairSub || 'Walk staircase naturally';
    // Hide the caption when it would just repeat the main label ("Lift" under "TAKE LIFT").
    this.trLiftTitle.classList.toggle('hidden', /^lift$/i.test(this.trLiftTitle.textContent));
    this.trStairTitle.classList.toggle('hidden', /^stairs$/i.test(this.trStairTitle.textContent));
    this.updateTransportCountdown(autoSecondsLeft, spec.allowDuplexStair);
    this.transportEl.classList.remove('hidden');
    document.getElementById('app')?.classList.add('tour-transport');
  }

  updateTransportCountdown(secondsLeft, isDuplex = false) {
    if (!this.trCountdownEl) return;
    if (secondsLeft == null) {
      this.trCountdownEl.textContent = '';
      return;
    }
    const defLabel = isDuplex ? 'Duplex Stairs' : 'Stairs';
    this.trCountdownEl.textContent = `Choose Lift or Stairs (continuing via ${defLabel} in ${Math.max(0, Math.ceil(secondsLeft))}s)`;
  }

  hideTransportPrompt() {
    this.transportEl.classList.add('hidden');
    document.getElementById('app')?.classList.remove('tour-transport');
  }

  dispose() {
    document.getElementById('app')?.classList.remove('tour-open', 'tour-transport');
    this.el?.remove();
    this.transportEl?.remove();
  }
}

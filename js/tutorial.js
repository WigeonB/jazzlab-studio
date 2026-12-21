// ============================================================================
// JazzLab Studio — Interactive Guided Spotlight Tutorial
// Toggleable floating notes pointing directly to each feature in the UI.
// ============================================================================

export class GuidedTutorial {
  constructor(steps = [], { onToggle } = {}) {
    this.steps = steps;
    this.onToggle = onToggle || null;
    this.active = false;
    this.idx = 0;

    this.overlay = null;
    this.spotlight = null;
    this.card = null;

    this._onResize = () => { if (this.active) this.positionCurrent(); };
    this._onKeyDown = (e) => {
      if (!this.active) return;
      if (e.key === 'Escape') { e.preventDefault(); this.stop(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); this.next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); this.prev(); }
    };
  }

  ensureDom() {
    if (this.overlay) return;
    this.overlay = document.createElement('div');
    this.overlay.id = 'tour-overlay';
    this.overlay.className = 'tour-overlay hidden';

    this.spotlight = document.createElement('div');
    this.spotlight.id = 'tour-spotlight';
    this.spotlight.className = 'tour-spotlight';

    this.card = document.createElement('div');
    this.card.id = 'tour-card';
    this.card.className = 'tour-card';
    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-live', 'polite');

    this.overlay.appendChild(this.spotlight);
    this.overlay.appendChild(this.card);
    document.body.appendChild(this.overlay);

    // Clicking dark area outside card closes tutorial cleanly
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.stop();
    });
  }

  toggle() {
    if (this.active) this.stop();
    else this.start(0);
  }

  start(startIndex = 0) {
    this.ensureDom();
    this.active = true;
    this.idx = Math.max(0, Math.min(this.steps.length - 1, startIndex));
    this.overlay.classList.remove('hidden');
    window.addEventListener('resize', this._onResize);
    window.addEventListener('scroll', this._onResize, true);
    document.addEventListener('keydown', this._onKeyDown);
    if (this.onToggle) this.onToggle(true);
    this.showStep(this.idx);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.overlay?.classList.add('hidden');
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('scroll', this._onResize, true);
    document.removeEventListener('keydown', this._onKeyDown);
    if (this.onToggle) this.onToggle(false);
  }

  next() {
    if (this.idx < this.steps.length - 1) {
      this.showStep(this.idx + 1);
    } else {
      this.stop();
    }
  }

  prev() {
    if (this.idx > 0) {
      this.showStep(this.idx - 1);
    }
  }

  showStep(index) {
    this.idx = index;
    const step = this.steps[this.idx];
    if (!step) return;

    if (typeof step.onEnter === 'function') {
      try { step.onEnter(); } catch { /* ignore */ }
    }

    const total = this.steps.length;
    const pct = Math.round(((this.idx + 1) / total) * 100);
    const isLast = this.idx === total - 1;

    this.card.innerHTML = `
      <div class="tour-head">
        <span class="tour-step-badge">Guía ${this.idx + 1} / ${total}</span>
        <button type="button" class="tour-close" id="tour-btn-close" title="Desactivar tutorial (Esc)">✕</button>
      </div>
      <div class="tour-progress"><div class="tour-progress-bar" style="width:${pct}%"></div></div>
      <h4 class="tour-title">${step.title}</h4>
      <p class="tour-body">${step.body}</p>
      <div class="tour-footer">
        <button type="button" class="btn btn-ghost btn-sm" id="tour-btn-skip">Cerrar</button>
        <div class="tour-nav">
          <button type="button" class="btn btn-secondary btn-sm" id="tour-btn-prev" ${this.idx === 0 ? 'disabled' : ''}>← Anterior</button>
          <button type="button" class="btn btn-primary btn-sm" id="tour-btn-next">${isLast ? 'Finalizar ✓' : 'Siguiente →'}</button>
        </div>
      </div>
    `;

    this.card.querySelector('#tour-btn-close')?.addEventListener('click', () => this.stop());
    this.card.querySelector('#tour-btn-skip')?.addEventListener('click', () => this.stop());
    this.card.querySelector('#tour-btn-prev')?.addEventListener('click', () => this.prev());
    this.card.querySelector('#tour-btn-next')?.addEventListener('click', () => this.next());

    // Position after any tab switch/layout reflow
    requestAnimationFrame(() => this.positionCurrent());
  }

  positionCurrent() {
    if (!this.active || !this.card || !this.spotlight) return;
    const step = this.steps[this.idx];
    const target = step?.selector ? document.querySelector(step.selector) : null;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 6;

    if (target) {
      const rect = target.getBoundingClientRect();
      const visible = rect.width > 0 && rect.height > 0;
      if (visible) {
        if (rect.top < 20 || rect.bottom > vh - 20) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        }
        const r = target.getBoundingClientRect();
        const sl = Math.max(4, r.left - pad);
        const st = Math.max(4, r.top - pad);
        const sw = Math.min(vw - sl - 4, r.width + pad * 2);
        const sh = Math.min(vh - st - 4, r.height + pad * 2);

        this.spotlight.style.display = 'block';
        this.spotlight.style.left = `${sl}px`;
        this.spotlight.style.top = `${st}px`;
        this.spotlight.style.width = `${sw}px`;
        this.spotlight.style.height = `${sh}px`;

        // Smart card placement: try below, then above, then right, then left
        const cw = Math.min(340, vw - 24);
        this.card.style.width = `${cw}px`;
        const ch = this.card.offsetHeight || 190;
        const gap = 14;

        let top, left;
        if (r.bottom + gap + ch <= vh - 12) {
          // Place below
          top = r.bottom + gap;
          left = Math.min(vw - cw - 12, Math.max(12, r.left + r.width / 2 - cw / 2));
        } else if (r.top - gap - ch >= 12) {
          // Place above
          top = r.top - gap - ch;
          left = Math.min(vw - cw - 12, Math.max(12, r.left + r.width / 2 - cw / 2));
        } else if (r.right + gap + cw <= vw - 12) {
          // Place right
          left = r.right + gap;
          top = Math.min(vh - ch - 12, Math.max(12, r.top + r.height / 2 - ch / 2));
        } else if (r.left - gap - cw >= 12) {
          // Place left
          left = r.left - gap - cw;
          top = Math.min(vh - ch - 12, Math.max(12, r.top + r.height / 2 - ch / 2));
        } else {
          // Fallback centered
          left = Math.max(12, (vw - cw) / 2);
          top = Math.max(12, (vh - ch) / 2);
        }

        this.card.style.left = `${left}px`;
        this.card.style.top = `${top}px`;
        return;
      }
    }

    // Center fallback if element isn't visible (e.g. hidden on mobile)
    this.spotlight.style.display = 'none';
    const cw = Math.min(340, vw - 24);
    this.card.style.width = `${cw}px`;
    const ch = this.card.offsetHeight || 190;
    this.card.style.left = `${Math.max(12, (vw - cw) / 2)}px`;
    this.card.style.top = `${Math.max(12, (vh - ch) / 2)}px`;
  }
}

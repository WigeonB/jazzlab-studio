// ============================================================================
// JazzLab Studio — Interactive 3-Octave Jazz Piano Visualizer + Web MIDI Input
// ============================================================================

import {
  parseChord,
  getGuideTones,
  getScaleInfo,
  getRootlessVoicingMidi,
  pcToName,
} from './theory.js';

const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];

export class PianoVisualizer {
  constructor(containerEl, infoEl, callbacks = {}) {
    this.containerEl = containerEl;
    this.infoEl = infoEl;
    // Support either function (legacy) or { onNoteOn, onNoteOff, onSustain }
    if (typeof callbacks === 'function') {
      this.onNoteOn = callbacks;
      this.onNoteOff = null;
      this.onSustain = null;
    } else {
      this.onNoteOn = callbacks.onNoteOn || null;
      this.onNoteOff = callbacks.onNoteOff || null;
      this.onSustain = callbacks.onSustain || null;
    }

    this.startMidi = 48; // C3
    this.endMidi = 83;   // B5 (3 full octaves)

    this.showScale = true;
    this.showGuideTones = true;
    this.showVoicing = true;

    this.currentChordSymbol = null;
    this.useFlats = true;
    this.activeMidiNotes = new Set();
    this.sustainedMidiNotes = new Set();
    this.sustainDown = false;
    this.midiStatusEl = null;
    this.sustainStatusEl = null;

    this.keyElements = new Map();
    this.renderKeyboard();
  }

  renderKeyboard() {
    this.containerEl.innerHTML = '';
    this.keyElements.clear();

    const whiteKeys = [];
    for (let m = this.startMidi; m <= this.endMidi; m++) {
      if (!IS_BLACK[m % 12]) whiteKeys.push(m);
    }

    const totalWhite = whiteKeys.length;
    const whiteWidthPct = 100 / totalWhite;

    const keyboard = document.createElement('div');
    keyboard.className = 'piano-keys';

    // White keys
    whiteKeys.forEach((midi, idx) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.className = 'piano-key white-key';
      key.dataset.midi = midi;
      key.style.left = `${idx * whiteWidthPct}%`;
      key.style.width = `${whiteWidthPct}%`;

      const label = document.createElement('span');
      label.className = 'key-label';
      if (midi % 12 === 0) {
        label.textContent = `C${Math.floor(midi / 12) - 1}`;
      }
      key.appendChild(label);

      const dot = document.createElement('span');
      dot.className = 'key-dot';
      key.appendChild(dot);

      key.addEventListener('mousedown', () => this.triggerPreview(midi));
      key.addEventListener('touchstart', (e) => { e.preventDefault(); this.triggerPreview(midi); }, { passive: false });
      keyboard.appendChild(key);
      this.keyElements.set(midi, key);
    });

    // Black keys positioned between white keys
    let whiteIdx = 0;
    for (let m = this.startMidi; m <= this.endMidi; m++) {
      const pc = m % 12;
      if (!IS_BLACK[pc]) {
        whiteIdx++;
      } else {
        const key = document.createElement('button');
        key.type = 'button';
        key.className = 'piano-key black-key';
        key.dataset.midi = m;
        const bw = whiteWidthPct * 0.62;
        key.style.left = `${whiteIdx * whiteWidthPct - bw / 2}%`;
        key.style.width = `${bw}%`;

        const dot = document.createElement('span');
        dot.className = 'key-dot';
        key.appendChild(dot);

        key.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          this.triggerPreview(m);
        });
        key.addEventListener('touchstart', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.triggerPreview(m);
        }, { passive: false });
        keyboard.appendChild(key);
        this.keyElements.set(m, key);
      }
    }

    this.containerEl.appendChild(keyboard);
  }

  triggerPreview(midi) {
    if (this.onNoteOn) this.onNoteOn(midi, 0.72, false);
    const el = this.keyElements.get(midi);
    if (el) {
      el.classList.add('is-pressed');
      setTimeout(() => {
        el.classList.remove('is-pressed');
        if (this.onNoteOff) this.onNoteOff(midi);
      }, 360);
    }
  }

  setChord(chordSymbol, useFlats = true) {
    this.currentChordSymbol = chordSymbol;
    this.useFlats = useFlats;
    this.updateHighlights();
  }

  updateHighlights() {
    // Clear existing theory classes
    for (const el of this.keyElements.values()) {
      el.classList.remove('is-scale', 'is-guide', 'is-voicing', 'is-root');
      const dot = el.querySelector('.key-dot');
      if (dot) dot.textContent = '';
    }

    const parsed = parseChord(this.currentChordSymbol);
    if (!parsed) {
      if (this.infoEl) {
        this.infoEl.innerHTML = `<span class="muted">Selecciona un acorde o presiona Play para ver notas guía, escala y voicing rootless.</span>`;
      }
      return;
    }

    const guideTones = getGuideTones(parsed, this.useFlats);
    const guidePcs = new Map(guideTones.map(g => [g.pc, g.degree]));
    const scaleInfo = getScaleInfo(parsed, this.useFlats);
    const scaleSet = new Set(scaleInfo ? scaleInfo.pcs : []);
    const voicingNotes = getRootlessVoicingMidi(parsed, 57);
    const voicingSet = new Set(voicingNotes);

    for (let m = this.startMidi; m <= this.endMidi; m++) {
      const pc = m % 12;
      const el = this.keyElements.get(m);
      if (!el) continue;
      const dot = el.querySelector('.key-dot');

      if (this.showScale && scaleSet.has(pc)) {
        el.classList.add('is-scale');
      }
      if (pc === parsed.rootPc) {
        el.classList.add('is-root');
      }
      if (this.showVoicing && voicingSet.has(m)) {
        el.classList.add('is-voicing');
      }
      if (this.showGuideTones && guidePcs.has(pc)) {
        el.classList.add('is-guide');
        if (dot) dot.textContent = guidePcs.get(pc);
      }
    }

    // Update theory info strip
    if (this.infoEl) {
      const guideStr = guideTones.map(g => `<strong>${g.name}</strong> <small>(${g.degree})</small>`).join(' · ');
      const voicingNames = voicingNotes.map(m => pcToName(m % 12, this.useFlats)).join(' – ');
      this.infoEl.innerHTML = `
        <div class="theory-pill"><span class="pill-label">Acorde</span> <strong>${parsed.symbol}</strong></div>
        <div class="theory-pill pill-guide"><span class="pill-label">Guide Tones</span> ${guideStr}</div>
        <div class="theory-pill pill-scale"><span class="pill-label">Escala</span> <strong>${scaleInfo?.name || ''}</strong> <small>(${scaleInfo?.noteNames.join(' ') || ''})</small></div>
        <div class="theory-pill pill-voicing"><span class="pill-label">Voicing Rootless (MI)</span> <strong>${voicingNames}</strong></div>
      `;
    }
  }

  /**
   * Optional Web MIDI API connection for live piano/keyboard input + Sustain Pedal (CC64)
   */
  async initMidi(statusEl, sustainEl = null) {
    this.midiStatusEl = statusEl;
    this.sustainStatusEl = sustainEl;
    if (!navigator.requestMIDIAccess) {
      if (statusEl) statusEl.textContent = 'MIDI: No soportado';
      return;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      const bindInputs = () => {
        let count = 0;
        for (const input of access.inputs.values()) {
          count++;
          input.onmidimessage = (msg) => this.handleMidiMessage(msg);
        }
        if (statusEl) {
          statusEl.textContent = count > 0 ? `MIDI conectado (${count})` : 'MIDI: Sin teclado';
          statusEl.classList.toggle('midi-connected', count > 0);
        }
      };
      bindInputs();
      access.onstatechange = bindInputs;
    } catch {
      if (statusEl) statusEl.textContent = 'MIDI: Sin permiso';
    }
  }

  handleMidiMessage(msg) {
    const [status, data1, data2] = msg.data;
    const cmd = status & 0xf0;

    // Control Change: Sustain / Damper Pedal (CC 64)
    if (cmd === 0xb0 && data1 === 64) {
      const down = data2 >= 64;
      if (down !== this.sustainDown) {
        this.sustainDown = down;
        if (this.sustainStatusEl) {
          this.sustainStatusEl.classList.toggle('sustain-on', down);
        }
        if (!down) {
          for (const m of this.sustainedMidiNotes) {
            if (!this.activeMidiNotes.has(m)) {
              this.keyElements.get(m)?.classList.remove('is-sustained');
            }
          }
          this.sustainedMidiNotes.clear();
        }
        if (this.onSustain) this.onSustain(down);
      }
      return;
    }

    const note = data1;
    const velocity = data2;
    const el = this.keyElements.get(note);

    if (cmd === 0x90 && velocity > 0) {
      this.activeMidiNotes.add(note);
      this.sustainedMidiNotes.delete(note);
      if (el) {
        el.classList.remove('is-sustained');
        el.classList.add('is-midi');
      }
      if (this.onNoteOn) this.onNoteOn(note, velocity / 127, true);
    } else if (cmd === 0x80 || (cmd === 0x90 && velocity === 0)) {
      this.activeMidiNotes.delete(note);
      if (el) {
        el.classList.remove('is-midi');
        if (this.sustainDown) {
          this.sustainedMidiNotes.add(note);
          el.classList.add('is-sustained');
        }
      }
      if (this.onNoteOff) this.onNoteOff(note);
    }
  }
}

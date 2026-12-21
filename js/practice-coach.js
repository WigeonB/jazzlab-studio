// ============================================================================
// JazzLab Studio — Interactive Practice Coach / Exercise Evaluator
// Monitors MIDI / virtual piano input in real time (in-tempo OR free-time!)
// across 4 selectable modes: Chords/Voicings, Guide Tones, Changes, Scales.
// ============================================================================

import { parseChord, getGuideTones, getScaleInfo, pcToName } from './theory.js';

export const COACH_MODES = {
  off:     'Evaluar: Off',
  chords:  'Acordes / Voicings',
  guides:  'Guide Tones (3ª y 7ª)',
  changes: 'Cambios / Solo',
  scales:  'Escalas / Arpegios',
};

export class PracticeCoach {
  constructor() {
    this.mode = 'off'; // 'off' | 'chords' | 'guides' | 'changes' | 'scales'
    this.barResults = new Map(); // barIdx -> { status: 'pass'|'warn'|'miss', score, detail, chordSymbol }
    this.currentBarIdx = -1;
    this.currentChordSymbol = '';
    this.currentUseFlats = true;
    this.currentNotes = []; // [{ midi, pc, beat, ts }]
    this.prevGuideMidis = []; // For voice-leading distance in 'guides' mode
    this.streak = 0;
    this.bestStreak = 0;
    this.totalEvaluated = 0;
    this.passedCount = 0;
    this.scoreSum = 0;
    this.lastFeedback = 'Activa un modo y toca sobre el chart o un ejercicio de 12 tonos.';
    this.lastStatus = 'idle';
    this.onUpdate = null;
  }

  setMode(mode) {
    this.mode = COACH_MODES[mode] ? mode : 'off';
    this.reset();
  }

  reset() {
    this.barResults.clear();
    this.currentBarIdx = -1;
    this.currentChordSymbol = '';
    this.currentNotes = [];
    this.prevGuideMidis = [];
    this.streak = 0;
    this.bestStreak = 0;
    this.totalEvaluated = 0;
    this.passedCount = 0;
    this.scoreSum = 0;
    this.lastStatus = 'idle';
    const hints = {
      off: '',
      chords: 'Toca los acordes (busca incluir 3ª y 7ª en cada cambio). Funciona con Play o a tiempo libre.',
      guides: 'Conecta la 3ª y 7ª de cada acorde buscando conducción de voces suave (≤ 2 semitonos).',
      changes: 'Improvisa sobre la progresión aterrizando en tonos del acorde / guide tones en cada cambio.',
      scales: 'Practica escalas o arpegios limpios cubriendo al menos 4 notas distintas por compás.',
    };
    this.lastFeedback = hints[this.mode] || '';
    this.notify();
  }

  notify() {
    if (this.onUpdate) this.onUpdate(this.getSummary());
  }

  getSummary() {
    const avg = this.totalEvaluated > 0 ? Math.round(this.scoreSum / this.totalEvaluated) : null;
    return {
      mode: this.mode,
      active: this.mode !== 'off',
      avgScore: avg,
      passed: this.passedCount,
      total: this.totalEvaluated,
      streak: this.streak,
      bestStreak: this.bestStreak,
      lastFeedback: this.lastFeedback,
      lastStatus: this.lastStatus,
      barResults: this.barResults,
    };
  }

  /**
   * Called when playback enters a new bar (or user selects a new bar)
   */
  enterBar(barIdx, chordSymbol, useFlats = true, isPlaying = false) {
    if (this.mode === 'off') return;
    if (barIdx === this.currentBarIdx && chordSymbol === this.currentChordSymbol) return;

    // Evaluate the bar we are leaving (if playback was running and we had a valid bar)
    if (isPlaying && this.currentBarIdx >= 0 && this.currentChordSymbol) {
      this.finalizeBar(this.currentBarIdx, this.currentChordSymbol, this.currentUseFlats, this.currentNotes);
    }

    this.currentBarIdx = barIdx;
    this.currentChordSymbol = chordSymbol || '';
    this.currentUseFlats = useFlats;
    this.currentNotes = [];
  }

  /**
   * Called on every MIDI / virtual piano note played
   */
  recordNote(midi, { bar, beat = 0, chordSymbol, useFlats = true, isPlaying = false } = {}) {
    if (this.mode === 'off' || !chordSymbol) return;

    if (bar !== this.currentBarIdx || chordSymbol !== this.currentChordSymbol) {
      if (isPlaying && this.currentBarIdx >= 0 && this.currentChordSymbol) {
        this.finalizeBar(this.currentBarIdx, this.currentChordSymbol, this.currentUseFlats, this.currentNotes);
      }
      this.currentBarIdx = bar;
      this.currentChordSymbol = chordSymbol;
      this.currentUseFlats = useFlats;
      this.currentNotes = [];
    }

    this.currentNotes.push({ midi, pc: midi % 12, beat, ts: performance.now() });

    // Out-of-tempo (paused) instant evaluation: when user plays a voicing or guide tones while paused, give immediate live feedback!
    if (!isPlaying) {
      const recent = this.currentNotes.filter(n => performance.now() - n.ts < 1800);
      const minNotes = this.mode === 'guides' ? 1 : (this.mode === 'chords' ? 2 : 3);
      if (recent.length >= minNotes) {
        const res = this.evaluateNotes(chordSymbol, useFlats, recent);
        if (res) {
          this.barResults.set(bar, { ...res, chordSymbol });
          this.lastFeedback = `Compás ${bar + 1} (${chordSymbol}) → ${res.detail}`;
          this.lastStatus = res.status;
          this.notify();
        }
      }
    }
  }

  /**
   * Flush final bar when playback stops
   */
  flushCurrentBar() {
    if (this.mode === 'off') return;
    if (this.currentBarIdx >= 0 && this.currentChordSymbol && this.currentNotes.length > 0) {
      this.finalizeBar(this.currentBarIdx, this.currentChordSymbol, this.currentUseFlats, this.currentNotes);
      this.currentNotes = [];
    }
  }

  finalizeBar(barIdx, chordSymbol, useFlats, notes) {
    const res = this.evaluateNotes(chordSymbol, useFlats, notes);
    if (!res) return;

    this.barResults.set(barIdx, { ...res, chordSymbol });
    this.totalEvaluated++;
    this.scoreSum += res.score;
    if (res.status === 'pass') {
      this.passedCount++;
      this.streak++;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    } else if (res.status === 'miss') {
      this.streak = 0;
    }

    this.lastFeedback = `Compás ${barIdx + 1} (${chordSymbol}) → ${res.detail}`;
    this.lastStatus = res.status;
    this.notify();
  }

  evaluateNotes(chordSymbol, useFlats, notes) {
    const parsed = parseChord(chordSymbol);
    if (!parsed) return null;

    const guides = getGuideTones(parsed, useFlats); // [{ pc, degree, name }]
    const guidePcs = new Set(guides.map(g => g.pc));
    const scale = getScaleInfo(parsed, useFlats);
    const scalePcs = new Set(scale ? scale.pcs : []);
    const chordPcs = new Set((parsed.quality.intervals || [0, 4, 7, 10]).map(i => (parsed.rootPc + i) % 12));

    if (!notes || notes.length === 0) {
      return {
        status: 'miss',
        score: 0,
        detail: `Sin tocar (Guide tones: ${guides.map(g => g.name).join(' · ')})`,
      };
    }

    const playedPcs = new Set(notes.map(n => n.pc));
    const hitGuides = guides.filter(g => playedPcs.has(g.pc));
    const missingGuides = guides.filter(g => !playedPcs.has(g.pc));
    const inScaleCount = notes.filter(n => scalePcs.has(n.pc) || chordPcs.has(n.pc)).length;
    const inScaleRatio = inScaleCount / notes.length;

    // MODE 1: CHORDS / VOICINGS
    if (this.mode === 'chords') {
      const hasAllGuides = guides.length > 0 && missingGuides.length === 0;
      const hasOneGuide = hitGuides.length > 0;
      const extensions = [...playedPcs].filter(pc => scalePcs.has(pc) && !chordPcs.has(pc));
      const clashes = notes.filter(n => !scalePcs.has(n.pc) && !chordPcs.has(n.pc));

      let score = 0;
      if (hasAllGuides) score += 65;
      else if (hasOneGuide) score += 35;
      if (playedPcs.size >= 3) score += 15;
      if (extensions.length > 0) score += 15;
      score += Math.round(inScaleRatio * 10);
      score -= clashes.length * 18;
      score = Math.max(0, Math.min(100, score));

      if (hasAllGuides && clashes.length === 0) {
        const extTxt = extensions.length ? ` + color (${extensions.map(pc => pcToName(pc, useFlats)).slice(0, 2).join(', ')})` : '';
        return { status: 'pass', score, detail: `✓ Voicing limpio (${hitGuides.map(g => g.name).join(' · ')}${extTxt})` };
      }
      if (clashes.length > 0) {
        const badName = pcToName(clashes[0].pc, useFlats);
        return { status: score >= 50 ? 'warn' : 'miss', score, detail: `Choque con ${badName} · busca ${guides.map(g => g.name).join(' y ')}` };
      }
      if (missingGuides.length > 0) {
        return {
          status: hasOneGuide ? 'warn' : 'miss',
          score,
          detail: `Faltó ${missingGuides.map(g => `${g.name} (${g.degree})`).join(' y ')}`,
        };
      }
      return { status: 'pass', score, detail: '✓ Acorde correcto' };
    }

    // MODE 2: GUIDE TONES & VOICE LEADING
    if (this.mode === 'guides') {
      const guideNotesPlayed = notes.filter(n => guidePcs.has(n.pc));
      if (guideNotesPlayed.length === 0) {
        return {
          status: 'miss',
          score: 15,
          detail: `Sin guide tone · objetivo: ${guides.map(g => `${g.name} (${g.degree})`).join(' o ')}`,
        };
      }
      // Compute minimum semitone movement from previous bar's guide tones
      let smoothBonus = 0;
      let moveTxt = '';
      if (this.prevGuideMidis.length > 0) {
        let minDist = 99;
        for (const cur of guideNotesPlayed) {
          for (const prev of this.prevGuideMidis) {
            const d = Math.abs(cur.midi - prev);
            if (d < minDist) minDist = d;
          }
        }
        if (minDist <= 2) {
          smoothBonus = 20;
          moveTxt = ` · enlace suave (${minDist} st)`;
        } else if (minDist <= 4) {
          smoothBonus = 10;
        }
      }
      this.prevGuideMidis = guideNotesPlayed.map(n => n.midi);

      const score = Math.min(100, (missingGuides.length === 0 ? 85 : 65) + smoothBonus);
      return {
        status: score >= 75 ? 'pass' : 'warn',
        score,
        detail: `✓ Guide tone ${hitGuides.map(g => `${g.name} (${g.degree})`).join(' · ')}${moveTxt}`,
      };
    }

    // MODE 3: CHANGES / SOLO TARGET NOTES
    if (this.mode === 'changes') {
      const landing = notes.slice(0, 2);
      const landedGuide = landing.some(n => guidePcs.has(n.pc));
      const landedChord = landing.some(n => chordPcs.has(n.pc));
      let score = Math.round(inScaleRatio * 55) + (landedGuide ? 45 : landedChord ? 32 : 10);
      score = Math.max(0, Math.min(100, score));

      if (landedGuide && inScaleRatio >= 0.7) {
        return { status: 'pass', score, detail: `✓ Cambio resuelto en guide tone (${hitGuides.map(g => g.name).join(', ')})` };
      }
      if (landedChord && inScaleRatio >= 0.6) {
        return { status: 'pass', score, detail: `✓ Aterrizaste en tono del acorde (${Math.round(inScaleRatio * 100)}% limpio)` };
      }
      return {
        status: score >= 55 ? 'warn' : 'miss',
        score,
        detail: `Resolución débil · apunta a ${guides.map(g => g.name).join(' o ')} al cambiar`,
      };
    }

    // MODE 4: SCALES / ARPEGGIOS
    const distinctValid = new Set(notes.filter(n => scalePcs.has(n.pc) || chordPcs.has(n.pc)).map(n => n.pc));
    const cleanPct = Math.round(inScaleRatio * 100);
    const coverageRatio = Math.min(1, distinctValid.size / 4);
    const score = Math.round(inScaleRatio * 65 + coverageRatio * 35);

    if (cleanPct >= 85 && distinctValid.size >= 4) {
      return { status: 'pass', score, detail: `✓ ${scale?.name || chordSymbol} (${cleanPct}% limpio · ${distinctValid.size} grados)` };
    }
    if (cleanPct < 75) {
      return { status: 'miss', score, detail: `Notas fuera de ${scale?.name || chordSymbol} (${cleanPct}% limpio)` };
    }
    return { status: 'warn', score, detail: `Limpio (${cleanPct}%), cubre más grados (${distinctValid.size}/4)` };
  }
}

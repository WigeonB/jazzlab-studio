// ============================================================================
// JazzLab Studio — Real-Time MIDI Improvisation & Solo Analyzer
// Classifies Guide Tones, Chord Tones, Tensions, Arpeggios, Resolved Chromatic
// Approaches, Phrasing/Space, and Per-Bar Harmonic Connection.
// ============================================================================

import { parseChord, pcToName } from './theory.js';

// Map semitone interval from chord root -> jazz degree label & tension classification
const INTERVAL_LABELS = {
  0:  { deg: '1',   isTension: false },
  1:  { deg: 'b9',  isTension: true  },
  2:  { deg: '9',   isTension: true  },
  3:  { deg: 'b3',  isTension: false },
  4:  { deg: '3',   isTension: false },
  5:  { deg: '11',  isTension: true  },
  6:  { deg: '#11', isTension: true  },
  7:  { deg: '5',   isTension: false },
  8:  { deg: 'b13', isTension: true  },
  9:  { deg: '13',  isTension: true  },
  10: { deg: 'b7',  isTension: false },
  11: { deg: '7',   isTension: false },
};

// Available tasteful tensions per chord category
const AVAILABLE_TENSIONS = {
  maj:       new Set([2, 6, 9]),         // 9, #11, 13
  min:       new Set([2, 5, 9]),         // 9, 11, 13
  halfdim:   new Set([2, 5, 8]),         // 9, 11, b13
  dim:       new Set([2, 5, 8, 11]),     // whole-half dim tensions
  dom:       new Set([2, 6, 9]),         // 9, #11, 13
  'dom-alt': new Set([1, 3, 6, 8]),      // b9, #9, #11, b13
};

export class SoloAnalyzer {
  constructor() {
    this.splitMidi = 60; // Default: Right hand >= C4 (MIDI 60). 0 = full keyboard.
    this.reset();
  }

  reset() {
    this.events = [];          // Chronological solo note events
    this.barStats = new Map(); // barIdx -> { total, guide, chord, tension, scale, approach, outside, chordSymbol }
    this.arpeggioRuns = 0;
    this.resolvedApproaches = 0;
    this.guideResolutions = 0;
    this.phraseCount = 0;
    this.totalRestMs = 0;
    this.sessionStartMs = null;
    this.lastNoteTimeMs = null;
    this.consecChordTones = 0;
    this.uniqueBarsPlayed = new Set();
    this.barsWithGuideTone = new Set();
    this.minMidi = 127;
    this.maxMidi = 0;
  }

  setSplitMidi(midi) {
    this.splitMidi = midi;
  }

  /**
   * Analyze a single note-on played during soloing
   * context: { bar, beat, chordSymbol, useFlats, isPlaying }
   */
  recordNote(midi, velocity, context) {
    // Respect LH/RH split point for pianists
    if (midi < this.splitMidi) return null;

    const now = performance.now();
    if (!this.sessionStartMs) this.sessionStartMs = now;

    // Detect phrase breathing / rests (> 650ms gap = new phrase)
    let isNewPhrase = false;
    if (this.lastNoteTimeMs === null) {
      this.phraseCount = 1;
      isNewPhrase = true;
    } else {
      const gap = now - this.lastNoteTimeMs;
      if (gap >= 650) {
        this.phraseCount++;
        this.totalRestMs += Math.min(gap, 4000);
        isNewPhrase = true;
      }
    }
    this.lastNoteTimeMs = now;

    if (midi < this.minMidi) this.minMidi = midi;
    if (midi > this.maxMidi) this.maxMidi = midi;

    const parsed = parseChord(context.chordSymbol);
    const pc = ((midi % 12) + 12) % 12;
    const noteName = pcToName(pc, context.useFlats ?? true);

    let role = 'scale';
    let degree = '';
    let interval = 0;

    if (parsed) {
      interval = (pc - parsed.rootPc + 12) % 12;
      const guideSet = new Set(parsed.quality.guideTones.map(i => i % 12));
      const chordSet = new Set(parsed.quality.intervals.map(i => i % 12));
      const scaleSet = new Set(parsed.quality.scaleIntervals.map(i => i % 12));
      const tensionSet = AVAILABLE_TENSIONS[parsed.quality.category] || new Set([2, 9]);

      degree = INTERVAL_LABELS[interval]?.deg || '';
      if (parsed.quality.category === 'dom-alt' && interval === 3) degree = '#9';

      if (guideSet.has(interval)) {
        role = 'guide';
      } else if (chordSet.has(interval)) {
        role = 'chord';
      } else if (tensionSet.has(interval)) {
        role = 'tension';
      } else if (scaleSet.has(interval)) {
        role = 'scale';
      } else {
        role = 'outside'; // May be upgraded to 'approach' when next note lands!
      }
    }

    // Retroactively check if the PREVIOUS note was an 'outside' chromatic note resolving by half-step!
    const prev = this.events[this.events.length - 1];
    if (
      prev &&
      prev.role === 'outside' &&
      (role === 'guide' || role === 'chord' || role === 'tension') &&
      Math.abs(midi - prev.midi) === 1 &&
      (now - prev.timestamp) < 900
    ) {
      prev.role = 'approach';
      prev.resolvedTo = noteName;
      this.resolvedApproaches++;
      // Update previous bar stats
      const pStat = this.barStats.get(prev.bar);
      if (pStat && pStat.outside > 0) {
        pStat.outside--;
        pStat.approach++;
      }
    }

    // Detect guide-tone voice-leading resolution across a chord change (half-step or whole-step)
    if (
      prev &&
      prev.role === 'guide' &&
      role === 'guide' &&
      prev.chordSymbol !== context.chordSymbol &&
      Math.abs(midi - prev.midi) <= 2 &&
      Math.abs(midi - prev.midi) >= 1
    ) {
      this.guideResolutions++;
    }

    // Detect melodic arpeggio runs (3+ consecutive distinct chord/guide tones)
    if (role === 'guide' || role === 'chord') {
      if (!prev || prev.midi !== midi) {
        this.consecChordTones++;
        if (this.consecChordTones === 3) {
          this.arpeggioRuns++;
        }
      }
    } else {
      this.consecChordTones = 0;
    }

    const evt = {
      midi,
      pc,
      noteName,
      velocity,
      role,
      degree,
      bar: context.bar ?? 0,
      beat: context.beat ?? 0,
      chordSymbol: context.chordSymbol || '—',
      timestamp: now,
      isNewPhrase,
      resolvedTo: null,
    };

    this.events.push(evt);
    if (this.events.length > 400) this.events.shift();

    // Update per-bar stats
    const bIdx = evt.bar;
    this.uniqueBarsPlayed.add(bIdx);
    if (role === 'guide') this.barsWithGuideTone.add(bIdx);

    if (!this.barStats.has(bIdx)) {
      this.barStats.set(bIdx, {
        bar: bIdx,
        chordSymbol: evt.chordSymbol,
        total: 0, guide: 0, chord: 0, tension: 0, scale: 0, approach: 0, outside: 0,
      });
    }
    const stat = this.barStats.get(bIdx);
    stat.chordSymbol = evt.chordSymbol;
    stat.total++;
    if (stat[role] !== undefined) stat[role]++;

    return evt;
  }

  /**
   * Compute structured musical summary & 0-100 score across 5 jazz improvisation dimensions
   */
  getSummary() {
    const n = this.events.length;
    if (n === 0) {
      return {
        totalNotes: 0,
        overallScore: 0,
        metrics: {
          guideTones: 0,
          harmonicAccuracy: 0,
          tensions: 0,
          vocabulary: 0,
          phrasing: 0,
        },
        counts: { guide: 0, chord: 0, tension: 0, scale: 0, approach: 0, outside: 0 },
        arpeggioRuns: 0,
        resolvedApproaches: 0,
        guideResolutions: 0,
        phraseCount: 0,
        rangeSemitones: 0,
        feedback: ['Toca con tu teclado MIDI (o el piano en pantalla) sobre la progresión para ver el análisis en vivo.'],
      };
    }

    const counts = { guide: 0, chord: 0, tension: 0, scale: 0, approach: 0, outside: 0 };
    for (const e of this.events) {
      if (counts[e.role] !== undefined) counts[e.role]++;
    }

    const barsPlayed = Math.max(1, this.uniqueBarsPlayed.size);
    const guideBarCoverage = this.barsWithGuideTone.size / barsPlayed;
    const guideNoteRatio = counts.guide / n;

    // 1. Guide Tones (0..100): targeting 3rd/7th across bars + smooth resolutions
    const guideTones = Math.min(100, Math.round(
      guideBarCoverage * 65 +
      Math.min(1, guideNoteRatio / 0.28) * 25 +
      Math.min(10, this.guideResolutions * 4)
    ));

    // 2. Harmonic Accuracy (0..100): % of notes inside harmony or resolved chromatically
    const insideCount = n - counts.outside;
    const harmonicAccuracy = Math.round((insideCount / n) * 100);

    // 3. Tensions & Color (0..100): sweet spot is ~12-30% upper extensions (9, 11, 13, alt)
    const tensionRatio = counts.tension / n;
    const tensions = Math.min(100, Math.round(Math.min(1, tensionRatio / 0.22) * 100));

    // 4. Jazz Vocabulary (0..100): arpeggio runs + resolved chromatic approaches
    const vocabPerBar = (this.arpeggioRuns + this.resolvedApproaches * 1.2) / barsPlayed;
    const vocabulary = Math.min(100, Math.round(Math.min(1, vocabPerBar / 0.85) * 100));

    // 5. Phrasing & Space (0..100): balance of breathing rests + melodic range
    const elapsedMs = Math.max(1500, (this.lastNoteTimeMs || performance.now()) - (this.sessionStartMs || performance.now()));
    const restRatio = Math.min(1, this.totalRestMs / elapsedMs);
    const rangeSemitones = this.maxMidi >= this.minMidi ? (this.maxMidi - this.minMidi) : 0;
    // Ideal rest ratio ~15-40%, ideal range >= 12 semitones
    const spaceScore = restRatio < 0.05 ? 35 : restRatio <= 0.45 ? 100 : Math.max(50, 100 - (restRatio - 0.45) * 90);
    const rangeScore = Math.min(100, Math.round((rangeSemitones / 14) * 100));
    const phrasing = Math.round(spaceScore * 0.6 + rangeScore * 0.4);

    const overallScore = Math.round(
      guideTones * 0.28 +
      harmonicAccuracy * 0.24 +
      tensions * 0.16 +
      vocabulary * 0.16 +
      phrasing * 0.16
    );

    // Actionable, musician-grade feedback in Spanish
    const feedback = [];
    if (guideTones >= 75) {
      feedback.push(`Buen control de guide tones (3ª y 7ª presentes en ${Math.round(guideBarCoverage * 100)}% de los compases).`);
    } else if (n >= 8) {
      feedback.push(`Refuerza las notas guía (3ª y 7ª): solo aparecieron en ${Math.round(guideBarCoverage * 100)}% de los compases tocados.`);
    }

    if (this.arpeggioRuns > 0 || this.resolvedApproaches > 0) {
      feedback.push(`Lenguaje detectado: ${this.arpeggioRuns} arpegio(s) y ${this.resolvedApproaches} aproximación(es) cromática(s) resuelta(s).`);
    } else if (n >= 12) {
      feedback.push('Prueba delinear arpegios (1-3-5-7) o aproximar notas del acorde desde un semitono abajo.');
    }

    if (tensions < 40 && n >= 10) {
      feedback.push('Pocas tensiones (9ª, 11ª, 13ª): intenta terminar frases en la 9ª o 13ª para dar más color moderno.');
    }

    if (restRatio < 0.08 && n >= 16) {
      feedback.push('Deja más espacio entre frases: respira 1 o 2 tiempos para que tus ideas tengan más claridad.');
    }

    if (counts.outside / n > 0.22 && n >= 8) {
      feedback.push(`Revisa los compases en rojo en el mapa inferior (${counts.outside} notas fuera sin resolución inmediata).`);
    }

    return {
      totalNotes: n,
      overallScore,
      metrics: { guideTones, harmonicAccuracy, tensions, vocabulary, phrasing },
      counts,
      arpeggioRuns: this.arpeggioRuns,
      resolvedApproaches: this.resolvedApproaches,
      guideResolutions: this.guideResolutions,
      phraseCount: this.phraseCount,
      rangeSemitones,
      feedback: feedback.slice(0, 3),
    };
  }
}

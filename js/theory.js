// ============================================================================
// JazzLab Studio — Music Theory, Chord Parser, Voicings & Harmonic Analyzer
// ============================================================================

export const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const NOTE_NAMES_FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Keys that prefer flats (jazz standard preference)
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

const NOTE_TO_PC = {
  'C': 0, 'B#': 0,
  'C#': 1, 'Db': 1,
  'D': 2,
  'D#': 3, 'Eb': 3,
  'E': 4, 'Fb': 4,
  'F': 5, 'E#': 5,
  'F#': 6, 'Gb': 6,
  'G': 7,
  'G#': 8, 'Ab': 8,
  'A': 9,
  'A#': 10, 'Bb': 10,
  'B': 11, 'Cb': 11,
};

export function prefersFlats(keyName = 'C') {
  return FLAT_KEYS.has(keyName) || keyName.includes('b');
}

export function pcToName(pc, useFlats = true) {
  const n = ((pc % 12) + 12) % 12;
  return useFlats ? NOTE_NAMES_FLAT[n] : NOTE_NAMES_SHARP[n];
}

export function noteNameToPc(name) {
  if (!name) return null;
  const clean = name.trim().replace('♯', '#').replace('♭', 'b');
  return NOTE_TO_PC[clean] ?? null;
}

// Quality definitions: intervals (semitones from root), guide tones [3rd, 7th],
// Bill Evans rootless Type A (3-5-7-9) and Type B (7-9-3-5) offsets, and scale info
export const CHORD_QUALITIES = {
  maj7: {
    label: 'maj7',
    intervals: [0, 4, 7, 11],
    guideTones: [4, 11],
    voicingA: [4, 7, 11, 14],      // 3 - 5 - 7 - 9
    voicingB: [-1, 2, 4, 7],       // 7 - 9 - 3 - 5
    scaleName: 'Mayor (Jónica)',
    scaleIntervals: [0, 2, 4, 5, 7, 9, 11],
    category: 'maj',
  },
  maj9: {
    label: 'maj9',
    intervals: [0, 4, 7, 11, 14],
    guideTones: [4, 11],
    voicingA: [4, 7, 11, 14],
    voicingB: [-1, 2, 4, 7],
    scaleName: 'Mayor / Lidia',
    scaleIntervals: [0, 2, 4, 5, 7, 9, 11],
    category: 'maj',
  },
  maj7s11: {
    label: 'maj7#11',
    intervals: [0, 4, 7, 11, 18],
    guideTones: [4, 11],
    voicingA: [4, 6, 11, 14],
    voicingB: [-1, 2, 4, 6],
    scaleName: 'Lidia',
    scaleIntervals: [0, 2, 4, 6, 7, 9, 11],
    category: 'maj',
  },
  maj6: {
    label: '6',
    intervals: [0, 4, 7, 9],
    guideTones: [4, 9],
    voicingA: [4, 7, 9, 14],
    voicingB: [-3, 2, 4, 7],
    scaleName: 'Mayor (Jónica)',
    scaleIntervals: [0, 2, 4, 5, 7, 9, 11],
    category: 'maj',
  },
  maj: {
    label: '',
    intervals: [0, 4, 7],
    guideTones: [4, 7],
    voicingA: [4, 7, 9, 14],
    voicingB: [-3, 2, 4, 7],
    scaleName: 'Mayor (Jónica)',
    scaleIntervals: [0, 2, 4, 5, 7, 9, 11],
    category: 'maj',
  },
  m7: {
    label: 'm7',
    intervals: [0, 3, 7, 10],
    guideTones: [3, 10],
    voicingA: [3, 7, 10, 14],      // b3 - 5 - b7 - 9
    voicingB: [-2, 2, 3, 7],       // b7 - 9 - b3 - 5
    scaleName: 'Dórica',
    scaleIntervals: [0, 2, 3, 5, 7, 9, 10],
    category: 'min',
  },
  m9: {
    label: 'm9',
    intervals: [0, 3, 7, 10, 14],
    guideTones: [3, 10],
    voicingA: [3, 7, 10, 14],
    voicingB: [-2, 2, 3, 7],
    scaleName: 'Dórica',
    scaleIntervals: [0, 2, 3, 5, 7, 9, 10],
    category: 'min',
  },
  m6: {
    label: 'm6',
    intervals: [0, 3, 7, 9],
    guideTones: [3, 9],
    voicingA: [3, 7, 9, 14],
    voicingB: [-3, 2, 3, 7],
    scaleName: 'Menor Melódica',
    scaleIntervals: [0, 2, 3, 5, 7, 9, 11],
    category: 'min',
  },
  mMaj7: {
    label: 'mMaj7',
    intervals: [0, 3, 7, 11],
    guideTones: [3, 11],
    voicingA: [3, 7, 11, 14],
    voicingB: [-1, 2, 3, 7],
    scaleName: 'Menor Melódica',
    scaleIntervals: [0, 2, 3, 5, 7, 9, 11],
    category: 'min',
  },
  m7b5: {
    label: 'm7b5',
    intervals: [0, 3, 6, 10],
    guideTones: [3, 10],
    voicingA: [3, 6, 10, 14],      // b3 - b5 - b7 - 9 (Locrian #2)
    voicingB: [-2, 0, 3, 6],       // b7 - 1 - b3 - b5
    scaleName: 'Locria ♮2 (o Locria)',
    scaleIntervals: [0, 2, 3, 5, 6, 8, 10],
    category: 'halfdim',
  },
  dim7: {
    label: 'dim7',
    intervals: [0, 3, 6, 9],
    guideTones: [3, 9],
    voicingA: [3, 6, 9, 12],
    voicingB: [-3, 0, 3, 6],
    scaleName: 'Disminuida (Tono-Semitono)',
    scaleIntervals: [0, 2, 3, 5, 6, 8, 9, 11],
    category: 'dim',
  },
  dom7: {
    label: '7',
    intervals: [0, 4, 7, 10],
    guideTones: [4, 10],
    voicingA: [4, 9, 10, 14],      // 3 - 13 - b7 - 9
    voicingB: [-2, 2, 4, 9],       // b7 - 9 - 3 - 13
    scaleName: 'Mixolidia',
    scaleIntervals: [0, 2, 4, 5, 7, 9, 10],
    category: 'dom',
  },
  dom7b9: {
    label: '7b9',
    intervals: [0, 4, 7, 10, 13],
    guideTones: [4, 10],
    voicingA: [4, 8, 10, 13],      // 3 - b13 - b7 - b9
    voicingB: [-2, 1, 4, 8],       // b7 - b9 - 3 - b13
    scaleName: 'Mixolidia b9 b13 / Disminuida ST',
    scaleIntervals: [0, 1, 4, 5, 7, 8, 10],
    category: 'dom-alt',
  },
  dom7alt: {
    label: '7alt',
    intervals: [0, 4, 8, 10, 15],
    guideTones: [4, 10],
    voicingA: [4, 8, 10, 15],      // 3 - b13 - b7 - #9
    voicingB: [-2, 1, 4, 8],       // b7 - b9 - 3 - b13
    scaleName: 'Alterada (Superlocria)',
    scaleIntervals: [0, 1, 3, 4, 6, 8, 10],
    category: 'dom-alt',
  },
  dom7s11: {
    label: '7#11',
    intervals: [0, 4, 6, 10, 14],
    guideTones: [4, 10],
    voicingA: [4, 6, 10, 14],      // 3 - #11 - b7 - 9
    voicingB: [-2, 2, 4, 6],       // b7 - 9 - 3 - #11
    scaleName: 'Lidia Dominante',
    scaleIntervals: [0, 2, 4, 6, 7, 9, 10],
    category: 'dom',
  },
  dom7sus4: {
    label: '7sus4',
    intervals: [0, 5, 7, 10],
    guideTones: [5, 10],
    voicingA: [5, 7, 10, 14],      // 4 - 5 - b7 - 9
    voicingB: [-2, 2, 5, 7],
    scaleName: 'Mixolidia',
    scaleIntervals: [0, 2, 4, 5, 7, 9, 10],
    category: 'dom',
  },
  aug7: {
    label: '7#5',
    intervals: [0, 4, 8, 10],
    guideTones: [4, 10],
    voicingA: [4, 8, 10, 14],
    voicingB: [-2, 2, 4, 8],
    scaleName: 'Tonos Enteros / Alterada',
    scaleIntervals: [0, 2, 4, 6, 8, 10],
    category: 'dom-alt',
  },
};

/**
 * Parse a chord symbol string (e.g. "Dm7", "G7alt", "F#m7b5", "Cmaj7/G", "Bb7#11")
 */
export function parseChord(symbol) {
  if (!symbol || typeof symbol !== 'string') return null;
  const trimmed = symbol.trim();
  if (!trimmed || trimmed === '%' || trimmed === 'NC' || trimmed === 'N.C.') return null;

  // Match root, quality/extensions, optional slash bass
  const match = trimmed.match(/^([A-Ga-g])([#b♯♭]?)(.*?)(?:\/([A-Ga-g][#b♯♭]?))?$/);
  if (!match) return null;

  const rootStr = match[1].toUpperCase() + (match[2] || '').replace('♯', '#').replace('♭', 'b');
  const rawQuality = (match[3] || '').trim();
  const slashStr = match[4] ? match[4][0].toUpperCase() + match[4].slice(1).replace('♯', '#').replace('♭', 'b') : null;

  const rootPc = noteNameToPc(rootStr);
  if (rootPc === null) return null;
  const bassPc = slashStr ? noteNameToPc(slashStr) : rootPc;

  const qualityKey = classifyQuality(rawQuality);
  const quality = CHORD_QUALITIES[qualityKey] || CHORD_QUALITIES.maj7;

  return {
    symbol: trimmed,
    rootStr,
    rootPc,
    bassStr: slashStr,
    bassPc: bassPc ?? rootPc,
    rawQuality,
    qualityKey,
    quality,
  };
}

function classifyQuality(q) {
  const s = q
    .replace(/Δ|△/g, 'maj7')
    .replace(/ø|Ø/g, 'm7b5')
    .replace(/°|o/g, 'dim7')
    .replace(/^-(?!5)/, 'm')
    .replace(/^min/i, 'm')
    .replace(/^M7/, 'maj7')
    .replace(/^M9/, 'maj9');

  if (!s) return 'maj';
  if (/^m(7)?b5|^m7-5|^m9b5/.test(s)) return 'm7b5';
  if (/^dim|^m6b5/.test(s)) return 'dim7';
  if (/^m(maj7|M7|\^7)/i.test(s)) return 'mMaj7';
  if (/^m6/.test(s)) return 'm6';
  if (/^m9|^m11|^m13/.test(s)) return 'm9';
  if (/^m7|^m$/.test(s)) return 'm7';
  if (/^maj7#11|^maj9#11/i.test(s)) return 'maj7s11';
  if (/^maj9|^maj13/i.test(s)) return 'maj9';
  if (/^maj7|^maj/i.test(s)) return 'maj7';
  if (/^6/.test(s)) return 'maj6';
  if (/sus/i.test(s)) return 'dom7sus4';
  if (/alt|#9|b13/i.test(s)) return 'dom7alt';
  if (/b9/i.test(s)) return 'dom7b9';
  if (/#11|b5/i.test(s)) return 'dom7s11';
  if (/#5|\+|aug/i.test(s)) return 'aug7';
  if (/^7|^9|^13|^11/.test(s)) return 'dom7';
  return 'maj7';
}

/**
 * Transpose a chord symbol by N semitones, preserving formatting & smart enharmonic spelling
 */
export function transposeChordSymbol(symbol, semitones, useFlats = true) {
  if (!symbol || semitones === 0) return symbol;
  const trimmed = symbol.trim();
  if (trimmed === '%' || trimmed === 'NC' || trimmed === 'N.C.') return trimmed;

  const match = trimmed.match(/^([A-Ga-g])([#b♯♭]?)(.*?)(?:\/([A-Ga-g][#b♯♭]?))?$/);
  if (!match) return symbol;

  const rootStr = match[1].toUpperCase() + (match[2] || '').replace('♯', '#').replace('♭', 'b');
  const rootPc = noteNameToPc(rootStr);
  if (rootPc === null) return symbol;

  const newRoot = pcToName(rootPc + semitones, useFlats);
  let result = newRoot + (match[3] || '');

  if (match[4]) {
    const bassStr = match[4][0].toUpperCase() + match[4].slice(1).replace('♯', '#').replace('♭', 'b');
    const bassPc = noteNameToPc(bassStr);
    if (bassPc !== null) {
      result += '/' + pcToName(bassPc + semitones, useFlats);
    }
  }
  return result;
}

export function transposeKeyName(keyName, semitones) {
  if (!keyName || semitones === 0) return keyName;
  const isMinor = keyName.endsWith('m');
  const rootPart = isMinor ? keyName.slice(0, -1) : keyName;
  const pc = noteNameToPc(rootPart);
  if (pc === null) return keyName;
  const newPc = ((pc + semitones) % 12 + 12) % 12;
  // Standard jazz key spelling
  const MAJOR_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const MINOR_KEYS = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];
  return isMinor ? MINOR_KEYS[newPc] : MAJOR_KEYS[newPc];
}

/**
 * Compute voice-led Bill Evans rootless voicing in MIDI notes around middle C (C3=48 to G4=67)
 */
export function getRootlessVoicingMidi(parsedChord, prevCenterMidi = 57) {
  if (!parsedChord) return [];
  const { rootPc, quality } = parsedChord;

  // Try Type A and Type B in octave 3 and 4, pick the one closest to prevCenterMidi
  const candidates = [];
  for (const baseOctave of [48, 60]) {
    for (const type of ['A', 'B']) {
      const offsets = type === 'A' ? quality.voicingA : quality.voicingB;
      const notes = offsets.map(o => baseOctave + rootPc + o);
      // Keep notes in piano comping sweet spot (45..72, A2..C5)
      const avg = notes.reduce((a, b) => a + b, 0) / notes.length;
      if (notes[0] >= 44 && notes[notes.length - 1] <= 74) {
        candidates.push({ type, notes, dist: Math.abs(avg - prevCenterMidi), avg });
      }
    }
  }
  if (candidates.length === 0) {
    return quality.voicingA.map(o => 48 + rootPc + o);
  }
  candidates.sort((a, b) => a.dist - b.dist);
  return candidates[0].notes;
}

/**
 * Get guide tones (3rd and 7th) as pitch classes + note names
 */
export function getGuideTones(parsedChord, useFlats = true) {
  if (!parsedChord) return [];
  return parsedChord.quality.guideTones.map(interval => {
    const pc = (parsedChord.rootPc + interval) % 12;
    return {
      pc,
      interval,
      degree: interval === 3 ? 'b3' : interval === 4 ? '3' : interval === 10 ? 'b7' : interval === 11 ? '7' : interval === 9 ? '6' : '4',
      name: pcToName(pc, useFlats),
    };
  });
}

/**
 * Get suggested scale pitch classes & note names
 */
export function getScaleInfo(parsedChord, useFlats = true) {
  if (!parsedChord) return null;
  const pcs = parsedChord.quality.scaleIntervals.map(i => (parsedChord.rootPc + i) % 12);
  return {
    name: `${pcToName(parsedChord.rootPc, useFlats)} ${parsedChord.quality.scaleName}`,
    pcs,
    noteNames: pcs.map(pc => pcToName(pc, useFlats)),
  };
}

/**
 * Harmonic analyzer: detects II-V-I (major & minor), II-V turnarounds, and tritone subs
 * Returns a Map<barIndex, { tag: string, role: string, color: string }>
 */
export function analyzeHarmony(bars, transposeSemitones = 0, useFlats = true) {
  // Flatten to chord events with bar index
  const events = [];
  bars.forEach((bar, barIdx) => {
    (bar.chords || []).forEach((sym, slotIdx) => {
      const transposed = transposeChordSymbol(sym, transposeSemitones, useFlats);
      const parsed = parseChord(transposed);
      if (parsed) {
        events.push({ barIdx, slotIdx, parsed, transposed });
      }
    });
  });

  const annotations = new Map(); // barIdx -> array of badges

  const addBadge = (barIdx, badge) => {
    if (!annotations.has(barIdx)) annotations.set(barIdx, []);
    const list = annotations.get(barIdx);
    if (!list.some(b => b.tag === badge.tag)) list.push(badge);
  };

  for (let i = 0; i < events.length; i++) {
    const cur = events[i];
    const next = events[i + 1];
    const next2 = events[i + 2];

    // Check Major II-V-I: m7 -> dom7 (down P5 / up P4) -> maj (down P5 / up P4)
    if (
      cur.parsed.quality.category === 'min' &&
      next &&
      (next.parsed.quality.category === 'dom' || next.parsed.quality.category === 'dom-alt') &&
      (next.parsed.rootPc - cur.parsed.rootPc + 12) % 12 === 5
    ) {
      if (
        next2 &&
        next2.parsed.quality.category === 'maj' &&
        (next2.parsed.rootPc - next.parsed.rootPc + 12) % 12 === 5
      ) {
        const keyLabel = pcToName(next2.parsed.rootPc, useFlats);
        addBadge(cur.barIdx, { tag: `II-V-I → ${keyLabel}`, role: 'ii', color: 'emerald' });
        addBadge(next.barIdx, { tag: `V7 → ${keyLabel}`, role: 'V', color: 'amber' });
        addBadge(next2.barIdx, { tag: `I (${keyLabel})`, role: 'I', color: 'sky' });
        continue;
      } else {
        const target = pcToName((next.parsed.rootPc + 5) % 12, useFlats);
        addBadge(cur.barIdx, { tag: `II-V → ${target}`, role: 'ii', color: 'emerald' });
      }
    }

    // Check Minor iiø - V7alt - i
    if (
      cur.parsed.quality.category === 'halfdim' &&
      next &&
      (next.parsed.quality.category === 'dom' || next.parsed.quality.category === 'dom-alt') &&
      (next.parsed.rootPc - cur.parsed.rootPc + 12) % 12 === 5
    ) {
      const targetPc = (next.parsed.rootPc + 5) % 12;
      const targetLabel = pcToName(targetPc, useFlats) + 'm';
      if (next2 && next2.parsed.quality.category === 'min' && next2.parsed.rootPc === targetPc) {
        addBadge(cur.barIdx, { tag: `iiø-V-i → ${targetLabel}`, role: 'iiø', color: 'violet' });
        addBadge(next.barIdx, { tag: `V7alt → ${targetLabel}`, role: 'V', color: 'rose' });
        addBadge(next2.barIdx, { tag: `i (${targetLabel})`, role: 'i', color: 'indigo' });
      } else {
        addBadge(cur.barIdx, { tag: `iiø-V → ${targetLabel}`, role: 'iiø', color: 'violet' });
      }
    }

    // Check Tritone Substitution: dom7 resolving down by half-step
    if (
      (cur.parsed.quality.category === 'dom' || cur.parsed.quality.category === 'dom-alt') &&
      next &&
      (cur.parsed.rootPc - next.parsed.rootPc + 12) % 12 === 1
    ) {
      addBadge(cur.barIdx, { tag: `SubV7 → ${pcToName(next.parsed.rootPc, useFlats)}`, role: 'subV', color: 'rose' });
    }
  }

  return annotations;
}

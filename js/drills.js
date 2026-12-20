// ============================================================================
// JazzLab Studio — Shedding Lab (12-Key Drill Generator) & Smart Reharmonizer
// ============================================================================

import {
  parseChord,
  pcToName,
  prefersFlats,
  transposeChordSymbol,
  noteNameToPc,
} from './theory.js';

/**
 * Generate a 12-key practice progression on demand (Shedding Lab)
 */
export function generateDrillSong({
  pattern = 'ii-v-i-maj',
  cycle = 'fourths',
  startKey = 'C',
  tempo = 128,
  style = 'swing',
}) {
  const startPc = noteNameToPc(startKey) ?? 0;

  // Build key root sequence (up to 12 keys depending on cycle)
  const keyOffsets = [];
  if (cycle === 'fourths') {
    for (let i = 0; i < 12; i++) keyOffsets.push((startPc + i * 5) % 12);
  } else if (cycle === 'chromatic') {
    for (let i = 0; i < 12; i++) keyOffsets.push((startPc + i) % 12);
  } else if (cycle === 'whole-tone') {
    for (let i = 0; i < 6; i++) keyOffsets.push((startPc + i * 2) % 12);
  } else if (cycle === 'major-thirds') {
    // Classic Coltrane Giant Steps cycle (3 keys x 2 passes)
    for (let i = 0; i < 6; i++) keyOffsets.push((startPc + i * 4) % 12);
  } else {
    // Random 12 keys
    const all = Array.from({ length: 12 }, (_, i) => i);
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    keyOffsets.push(...all);
  }

  const patternTemplates = {
    'ii-v-i-maj': {
      name: 'II-V-I Mayor',
      bars: [['Dm7'], ['G7'], ['Cmaj7'], ['Cmaj7']],
    },
    'ii-v-i-min': {
      name: 'iiø-V7alt-i Menor',
      bars: [['Dm7b5'], ['G7alt'], ['Cm7'], ['Cm7']],
    },
    'turnaround': {
      name: 'Turnaround I-VI-II-V',
      bars: [['Cmaj7', 'A7alt'], ['Dm7', 'G7b9']],
    },
    'backdoor': {
      name: 'Backdoor IVm-bVII7-I',
      bars: [['Fm7'], ['Bb7'], ['Cmaj7'], ['Cmaj7']],
    },
    'coltrane': {
      name: 'Coltrane Matrix (3ras Mayores)',
      bars: [['Cmaj7', 'Eb7'], ['Abmaj7', 'B7'], ['Emaj7', 'G7'], ['Cmaj7']],
    },
    'dominants': {
      name: 'Cadena de Dominantes (7alt)',
      bars: [['C7'], ['C7alt']],
    },
  };

  const tpl = patternTemplates[pattern] || patternTemplates['ii-v-i-maj'];
  const bars = [];

  keyOffsets.forEach((rootPc, idx) => {
    const keyName = pcToName(rootPc, true);
    const useFlats = prefersFlats(keyName);
    tpl.bars.forEach((slotChords, barOffset) => {
      const transposed = slotChords.map(c => transposeChordSymbol(c, rootPc, useFlats));
      const barObj = { chords: transposed };
      if (barOffset === 0 && idx % 2 === 0) {
        barObj.section = String.fromCharCode(65 + (Math.floor(idx / 2) % 6));
      }
      if (barOffset === 0) {
        barObj.cue = `Tono: ${keyName}`;
      }
      bars.push(barObj);
    });
  });

  const cycleLabels = {
    fourths: 'Ciclo de 4tas',
    chromatic: 'Cromático',
    'whole-tone': 'Tonos enteros',
    'major-thirds': '3ras Mayores',
    random: 'Aleatorio',
  };

  return {
    id: `drill-${Date.now()}`,
    title: `Ejercicio: ${tpl.name}`,
    composer: `Shedding Lab · ${cycleLabels[cycle] || cycle}`,
    key: startKey,
    style,
    tempo,
    timeSignature: style === 'jazz-waltz' ? 3 : style === 'jazz-5-4' ? 5 : style === 'soul-6-8' ? 6 : style === 'jazz-7-8' ? 7 : 4,
    bars,
  };
}

/**
 * Suggest authentic jazz reharmonizations for a single chord in context
 */
export function getReharmSuggestions(chordSymbol, nextChordSymbol = null, useFlats = true) {
  const parsed = parseChord(chordSymbol);
  if (!parsed) return [];

  const root = parsed.rootPc;
  const cat = parsed.quality.category;
  const n = (pc) => pcToName(pc, useFlats);
  const suggestions = [];

  if (cat === 'dom' || cat === 'dom-alt') {
    const tritone = (root + 6) % 12;
    const relII = (root + 7) % 12;
    const tritoneII = (tritone + 7) % 12;
    suggestions.push({
      label: 'Sustitución tritonal',
      chords: [`${n(tritone)}7#11`],
      desc: 'Comparte las mismas guide tones (3ª y 7ª invertidas)',
    });
    suggestions.push({
      label: 'Dominante alterado',
      chords: [`${n(root)}7alt`],
      desc: 'Tensiones b9, #9, b13 para mayor tensión armónica',
    });
    suggestions.push({
      label: 'Dividir en II-V',
      chords: [`${n(relII)}m7`, `${n(root)}7b9`],
      desc: 'Añade el ii7 antes del dominante en el mismo compás',
    });
    suggestions.push({
      label: 'II-V Tritonal',
      chords: [`${n(tritoneII)}m7`, `${n(tritone)}7`],
      desc: 'Movimiento cromático descendente hacia la resolución',
    });
    suggestions.push({
      label: 'Sus4 (Herbie / Modal)',
      chords: [`${n(root)}7sus4`],
      desc: 'Sonido abierto y moderno sin 3ª',
    });
  } else if (cat === 'maj') {
    const relVI = (root + 9) % 12;
    const relIII = (root + 4) % 12;
    const bVI = (root + 8) % 12;
    suggestions.push({
      label: 'Lidio (maj7#11)',
      chords: [`${n(root)}maj7#11`],
      desc: 'Color moderno luminoso con #11',
    });
    suggestions.push({
      label: 'Relativo menor (vi7)',
      chords: [`${n(relVI)}m7`],
      desc: 'Sustitución diatónica suave',
    });
    suggestions.push({
      label: 'iii7 (sin fundamental)',
      chords: [`${n(relIII)}m7`],
      desc: 'Efecto de maj9 sin raíz en el bajo',
    });
    suggestions.push({
      label: 'Coltrane Jump (bVI)',
      chords: [`${n(root)}maj7`, `${n(bVI)}maj7`],
      desc: 'Salto cromático por tercera mayor',
    });
  } else if (cat === 'min') {
    const relMaj = (root + 3) % 12;
    const domV = (root + 5) % 12;
    suggestions.push({
      label: 'Menor Melódica (mMaj7)',
      chords: [`${n(root)}mMaj7`],
      desc: 'Color cinematográfico / jazz moderno',
    });
    suggestions.push({
      label: 'Relativo Mayor (bIIImaj7)',
      chords: [`${n(relMaj)}maj7`],
      desc: 'Mismas notas superiores que el acorde menor 7',
    });
    suggestions.push({
      label: 'Agregar V7 en el compás',
      chords: [`${n(root)}m7`, `${n(domV)}7`],
      desc: 'Convierte un compás estático en II-V',
    });
  } else if (cat === 'halfdim') {
    const relMin = (root + 3) % 12;
    suggestions.push({
      label: 'Menor 6 (inversión)',
      chords: [`${n(relMin)}m6`],
      desc: 'Mismo sonido armónico con color más cálido',
    });
  }

  // Chromatic passing diminished toward next chord if available
  if (nextChordSymbol) {
    const nextParsed = parseChord(nextChordSymbol);
    if (nextParsed && nextParsed.rootPc !== root) {
      const dimPc = (nextParsed.rootPc + 11) % 12;
      suggestions.push({
        label: 'Disminuido de paso',
        chords: [chordSymbol, `${n(dimPc)}dim7`],
        desc: `Conecta cromáticamente hacia ${nextChordSymbol}`,
      });
    }
  }

  return suggestions.slice(0, 5);
}

// ============================================================================
// JazzLab Studio — Pure-JS Standard MIDI File (SMF Type 1) Multitrack Exporter
// Exports Bass (Ch 1), Piano (Ch 2), Guitar (Ch 3), and Drums (Ch 10) for DAWs
// like Ableton Live, Logic Pro, FL Studio, or Reaper.
// ============================================================================

import {
  parseChord,
  transposeChordSymbol,
  transposeKeyName,
  prefersFlats,
  getRootlessVoicingMidi,
} from './theory.js';

const TPQ = 480; // Ticks per quarter note (pro DAW resolution)

function writeVarLen(value) {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function writeUint32(n) {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function writeUint16(n) {
  return [(n >>> 8) & 0xff, n & 0xff];
}

function asciiBytes(str) {
  return Array.from(str).map(c => c.charCodeAt(0) & 0x7f);
}

function buildTrackChunk(events, trackName) {
  // Sort by absolute tick (note-off before note-on on same tick)
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body = [];

  // Track Name meta event (0xFF 0x03)
  const nameBytes = asciiBytes(trackName);
  body.push(0x00, 0xff, 0x03, nameBytes.length, ...nameBytes);

  let prevTick = 0;
  for (const ev of sorted) {
    const delta = Math.max(0, Math.round(ev.tick - prevTick));
    prevTick = ev.tick;
    body.push(...writeVarLen(delta), ...ev.bytes);
  }

  // End of Track (0xFF 0x2F 0x00)
  body.push(0x00, 0xff, 0x2f, 0x00);

  return [...asciiBytes('MTrk'), ...writeUint32(body.length), ...body];
}

function addNote(list, channel, pitch, velocity, startTick, durTicks) {
  const p = Math.max(0, Math.min(127, Math.round(pitch)));
  const v = Math.max(1, Math.min(127, Math.round(velocity)));
  const s = Math.max(0, Math.round(startTick));
  const e = Math.max(s + 10, Math.round(startTick + durTicks));
  list.push({ tick: s, order: 2, bytes: [0x90 | (channel & 0x0f), p, v] });
  list.push({ tick: e, order: 1, bytes: [0x80 | (channel & 0x0f), p, 0] });
}

/**
 * Export the current song as a downloadable .mid file (Type 1, 5 tracks: Meta + Bass + Piano + Guitar + Drums)
 */
export function exportSongToMidiBlob(song, options = {}) {
  const tempo = options.tempo || song.tempo || 130;
  const transpose = options.transpose || 0;
  const style = options.style || song.style || 'swing';
  const swingRatio = options.swingRatio ?? 0.66;
  const choruses = Math.max(1, Math.min(8, options.choruses || 2));
  const timeSig = style === 'jazz-waltz' ? 3 : style === 'jazz-5-4' ? 5 : style === 'soul-6-8' ? 6 : style === 'jazz-7-8' ? 7 : (song.timeSignature || 4);
  const tsDenomPow = (timeSig === 6 || timeSig === 7) ? 3 : 2; // 2^3=8, 2^2=4

  const effectiveKey = transposeKeyName(song.key || 'C', transpose);
  const useFlats = prefersFlats(effectiveKey);

  // Meta Track (Tempo + Time Signature)
  const microPerBeat = Math.round(60000000 / Math.max(40, Math.min(300, tempo)));
  const metaEvents = [
    { tick: 0, order: 0, bytes: [0xff, 0x51, 0x03, (microPerBeat >> 16) & 0xff, (microPerBeat >> 8) & 0xff, microPerBeat & 0xff] },
    { tick: 0, order: 0, bytes: [0xff, 0x58, 0x04, timeSig, tsDenomPow, 24, 8] },
  ];

  const bassEv = [{ tick: 0, order: 0, bytes: [0xc0, 32] }];   // Ch 0: Acoustic Bass (GM 32)
  const pianoEv = [{ tick: 0, order: 0, bytes: [0xc1, 0] }];   // Ch 1: Acoustic Grand (GM 0)
  const guitarEv = [{ tick: 0, order: 0, bytes: [0xc2, 26] }]; // Ch 2: Jazz Guitar (GM 26)
  const drumEv = [];                                           // Ch 9: GM Drums

  // Build bar order (simple unroll matching audio.js)
  const bars = song.bars || [];
  let barCursor = 0;
  let lastVoicingCenter = 57;

  const isSwing = style === 'swing' || style === 'up-swing' || style === 'two-feel' || style === 'jazz-waltz' || style === 'jazz-5-4';
  const swTick = Math.round(TPQ * (isSwing ? swingRatio : 0.5));

  for (let ch = 0; ch < choruses; ch++) {
    for (let bIdx = 0; bIdx < bars.length; bIdx++) {
      const bar = bars[bIdx];
      const nextBar = bars[(bIdx + 1) % bars.length];
      const barStartTick = barCursor * timeSig * TPQ;
      const chords = (bar.chords || []).map(c => transposeChordSymbol(c, transpose, useFlats));
      const twoChords = chords.length >= 2;

      for (let beat = 0; beat < timeSig; beat++) {
        const t = barStartTick + beat * TPQ;
        const sym = twoChords && beat >= Math.floor(timeSig / 2) ? chords[1] : chords[0];
        const parsed = parseChord(sym);

        // --- DRUMS (GM Ch 9: Kick=36, Snare=38, CrossStick=37, HHClosed=42, HHPedal=44, Ride=51) ---
        if (style === 'bossa' || style === 'samba') {
          addNote(drumEv, 9, 42, 68, t, 120);
          addNote(drumEv, 9, 42, 48, t + TPQ * 0.5, 100);
          if (beat === 0 || beat === 2) addNote(drumEv, 9, 36, 86, t, 180);
          if (beat === 1 || beat === 3) addNote(drumEv, 9, 36, 62, t + TPQ * 0.5, 160);
          const odd = bIdx % 2 === 1;
          if ((!odd && (beat === 0 || beat === 3)) || (odd && beat === 2)) addNote(drumEv, 9, 37, 78, t, 120);
          if ((!odd && beat === 1) || (odd && beat === 0)) addNote(drumEv, 9, 37, 74, t + TPQ * 0.5, 120);
        } else if (style === 'soul-6-8') {
          addNote(drumEv, 9, 42, beat === 0 || beat === 3 ? 78 : 52, t, 140);
          if (beat === 0) addNote(drumEv, 9, 36, 98, t, 200);
          if (beat === 2 || beat === 5) addNote(drumEv, 9, 36, 72, t, 180);
          if (beat === 3) addNote(drumEv, 9, 38, 102, t, 220);
        } else if (style === 'funk-jazz') {
          addNote(drumEv, 9, 42, 76, t, 120);
          addNote(drumEv, 9, 42, 54, t + TPQ * 0.5, 120);
          if (beat === 0 || beat === 2) addNote(drumEv, 9, 36, 95, t, 180);
          if (beat === 1 || beat === 3) addNote(drumEv, 9, 38, 98, t, 200);
        } else {
          // Swing / Waltz / 5-4 / 7-8 / Latin
          addNote(drumEv, 9, 51, beat === 0 ? 86 : 70, t, 260);
          if (beat === 1 || beat === 3) {
            addNote(drumEv, 9, 51, 62, t + swTick, 180);
            addNote(drumEv, 9, 44, 72, t, 140);
          }
          if (beat === 0) addNote(drumEv, 9, 36, 56, t, 180);
        }

        if (!parsed) continue;
        const rootMidi = parsed.bassPc >= 4 ? 24 + parsed.bassPc : 36 + parsed.bassPc;
        const third = parsed.quality.intervals[1] ?? 4;
        const fifth = parsed.quality.intervals[2] ?? 7;

        // --- BASS (Ch 0) ---
        let bNote = rootMidi;
        if (beat === 1) bNote = rootMidi + third;
        else if (beat === 2) bNote = rootMidi + fifth;
        else if (beat === timeSig - 1) {
          const nextSym = transposeChordSymbol(nextBar?.chords?.[0] || sym, transpose, useFlats);
          const nextParsed = parseChord(nextSym);
          const target = nextParsed ? (nextParsed.bassPc >= 4 ? 24 + nextParsed.bassPc : 36 + nextParsed.bassPc) : rootMidi;
          bNote = target > bNote ? target - 1 : target + 1;
        }
        while (bNote > 47) bNote -= 12;
        while (bNote < 28) bNote += 12;

        if (style === 'two-feel' || style === 'ballad') {
          if (beat === 0 || beat === 2) addNote(bassEv, 0, bNote, 88, t, TPQ * 1.85);
        } else {
          addNote(bassEv, 0, bNote, beat === 0 ? 94 : 80, t, TPQ * 0.92);
        }

        // --- PIANO (Ch 1) & GUITAR (Ch 2) ---
        const voicing = getRootlessVoicingMidi(parsed, lastVoicingCenter);
        if (voicing.length) {
          lastVoicingCenter = voicing.reduce((a, b) => a + b, 0) / voicing.length;
          if (beat === 0) {
            voicing.forEach((n, i) => addNote(pianoEv, 1, n, 76, t + i * 8, TPQ * 0.9));
          } else if (beat === 1 && !twoChords) {
            voicing.forEach((n, i) => addNote(pianoEv, 1, n, 68, t + swTick + i * 8, TPQ * 1.1));
          } else if (twoChords && beat === Math.floor(timeSig / 2)) {
            voicing.forEach((n, i) => addNote(pianoEv, 1, n, 74, t + i * 8, TPQ * 1.1));
          }
          // Freddie Green guitar comping
          const gShell = voicing.slice(0, 3);
          gShell.forEach((n, i) => addNote(guitarEv, 2, n, beat % 2 === 1 ? 74 : 60, t + i * 6, TPQ * 0.55));
        }
      }
      barCursor++;
    }
  }

  const tracks = [
    buildTrackChunk(metaEvents, song.title || 'JazzLab'),
    buildTrackChunk(bassEv, 'Bass'),
    buildTrackChunk(pianoEv, 'Piano Comp'),
    buildTrackChunk(guitarEv, 'Jazz Guitar'),
    buildTrackChunk(drumEv, 'Drums'),
  ];

  // Header Chunk: MThd, length 6, format 1, numTracks, division TPQ
  const header = [
    ...asciiBytes('MThd'),
    ...writeUint32(6),
    ...writeUint16(1),
    ...writeUint16(tracks.length),
    ...writeUint16(TPQ),
  ];

  const allBytes = new Uint8Array(header.length + tracks.reduce((a, t) => a + t.length, 0));
  let offset = 0;
  allBytes.set(header, offset);
  offset += header.length;
  for (const tr of tracks) {
    allBytes.set(tr, offset);
    offset += tr.length;
  }

  return new Blob([allBytes], { type: 'audio/midi' });
}

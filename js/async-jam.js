// ============================================================================
// JazzLab Studio — Asynchronous Remote Jam Engine (MIDI Sync + URL & File Share)
// Zero-latency remote jazz sessions: record chorus turns or Trading 4s/8s,
// play back synced to any tempo with live piano visualization, and share via URL.
// ============================================================================

const TAKE_COLORS = ['#d9a05b', '#4eb883', '#60a5fa', '#e879f9', '#f87171', '#fbbf24'];

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64) {
  let s = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export class AsyncJamManager {
  constructor() {
    this.mode = 'chorus'; // 'chorus' | 'trade4' | 'trade8'
    this.takes = [];      // [{ id, author, instrument, color, chorus, slot, muted, notes: [[bar, beatFrac, midi, vel, dur], ...] }]
    this.isRecording = false;
    this.activeRec = null;
    this.openNotes = new Map(); // midi -> { bar, beatFrac, vel, startAbsBeat }
    this.onChange = null;
  }

  notify() {
    if (this.onChange) this.onChange(this.getState());
  }

  getState() {
    return {
      mode: this.mode,
      takes: this.takes,
      isRecording: this.isRecording,
      activeRec: this.activeRec,
    };
  }

  setMode(mode) {
    if (['chorus', 'trade4', 'trade8'].includes(mode)) {
      this.mode = mode;
      this.notify();
    }
  }

  getNextSuggestedTurn() {
    if (this.mode === 'chorus') {
      const used = this.takes.map(t => t.chorus || 1);
      const next = used.length ? Math.max(...used) + 1 : 1;
      return { chorus: next, slot: 'all' };
    }
    // Trading 4s / 8s: alternate A (bars 1-4) and B (bars 5-8)
    const hasA = this.takes.some(t => t.slot === 'A');
    const hasB = this.takes.some(t => t.slot === 'B');
    if (!hasA) return { chorus: 0, slot: 'A' };
    if (!hasB) return { chorus: 0, slot: 'B' };
    return { chorus: 0, slot: this.takes.length % 2 === 0 ? 'A' : 'B' };
  }

  startRecording({ author = 'Músico', instrument = 'piano', chorus = 1, slot = 'all' } = {}) {
    this.openNotes.clear();
    const color = TAKE_COLORS[this.takes.length % TAKE_COLORS.length];
    this.activeRec = {
      id: 'take-' + Date.now().toString(36),
      author: (author || 'Músico').trim().slice(0, 24),
      instrument,
      color,
      chorus: this.mode === 'chorus' ? Math.max(1, parseInt(chorus, 10) || 1) : 0,
      slot: this.mode === 'chorus' ? 'all' : (slot === 'B' ? 'B' : 'A'),
      muted: false,
      notes: [],
    };
    this.isRecording = true;
    this.notify();
  }

  /**
   * Check whether a given chorus / bar belongs to a take's active window
   */
  isTakeActiveAt(take, chorus, absBar) {
    if (take.muted) return false;
    if (this.mode === 'chorus' || take.slot === 'all') {
      return take.chorus === 0 || take.chorus === chorus;
    }
    const span = this.mode === 'trade4' ? 4 : 8;
    const isFirstHalf = (absBar % (span * 2)) < span;
    return take.slot === 'A' ? isFirstHalf : !isFirstHalf;
  }

  recordNoteOn(midi, velocity, transport) {
    if (!this.isRecording || !this.activeRec || !transport || transport.inCountIn || transport.inIntro) return;
    // In chorus mode, auto-latch the chorus if user starts playing on a specific chorus
    const { bar, beat, subBeat, absBeat, chorus, absBar } = transport;
    if (this.mode === 'chorus' && this.activeRec.notes.length === 0 && chorus >= 1) {
      this.activeRec.chorus = chorus;
    }
    // If trading mode, only record inside the musician's chosen slot (A or B)
    if (this.mode !== 'chorus') {
      const span = this.mode === 'trade4' ? 4 : 8;
      const isFirstHalf = (absBar % (span * 2)) < span;
      if ((this.activeRec.slot === 'A' && !isFirstHalf) || (this.activeRec.slot === 'B' && isFirstHalf)) {
        return;
      }
    } else if (chorus !== this.activeRec.chorus) {
      return;
    }

    const beatFrac = Math.round((beat + Math.min(0.95, Math.max(0, subBeat))) * 100) / 100;
    const velInt = Math.round(Math.min(127, Math.max(20, (velocity || 0.72) * 127)));
    this.openNotes.set(midi, { bar, beatFrac, vel: velInt, startAbsBeat: absBeat });
  }

  recordNoteOff(midi, transport) {
    if (!this.isRecording || !this.activeRec) return;
    const open = this.openNotes.get(midi);
    if (!open) return;
    this.openNotes.delete(midi);
    const endAbsBeat = transport ? transport.absBeat : open.startAbsBeat + 0.5;
    const dur = Math.round(Math.max(0.15, Math.min(8, endAbsBeat - open.startAbsBeat)) * 100) / 100;
    this.activeRec.notes.push([open.bar, open.beatFrac, midi, open.vel, dur]);
  }

  stopRecording(discardIfEmpty = true) {
    if (!this.isRecording || !this.activeRec) return null;
    // Close any still-held notes with a clean default duration
    for (const [midi, open] of this.openNotes.entries()) {
      this.activeRec.notes.push([open.bar, open.beatFrac, midi, open.vel, 0.75]);
    }
    this.openNotes.clear();
    this.isRecording = false;

    const finished = this.activeRec;
    this.activeRec = null;

    if (discardIfEmpty && finished.notes.length === 0) {
      this.notify();
      return null;
    }

    finished.notes.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    this.takes.push(finished);
    this.notify();
    return finished;
  }

  toggleMute(takeId) {
    const t = this.takes.find(x => x.id === takeId);
    if (t) {
      t.muted = !t.muted;
      this.notify();
    }
  }

  deleteTake(takeId) {
    this.takes = this.takes.filter(x => x.id !== takeId);
    this.notify();
  }

  clearAll() {
    this.stopRecording(true);
    this.takes = [];
    this.notify();
  }

  /**
   * Called from JazzAudioEngine lookahead scheduler on every beat.
   * Schedules all matching remote musicians' MIDI notes with sample accuracy!
   */
  scheduleBeat(info, audio, onVisualNote) {
    if (!this.takes.length) return;
    const { time, beatDur, chorus, bar, beat, absBar } = info;
    const now = audio.ctx ? audio.ctx.currentTime : 0;

    for (const take of this.takes) {
      if (!this.isTakeActiveAt(take, chorus, absBar)) continue;
      for (let i = 0; i < take.notes.length; i++) {
        const [nBar, nBeatFrac, midi, vel, durBeats] = take.notes[i];
        if (nBar !== bar) continue;
        if (Math.floor(nBeatFrac) !== beat) continue;

        const subOffset = (nBeatFrac - beat) * beatDur;
        const noteTime = time + subOffset;
        const durSec = Math.max(0.12, durBeats * beatDur);
        const velNorm = Math.min(1, Math.max(0.15, vel / 127));

        audio.playJamNote(take.instrument, noteTime, midi, durSec, velNorm);

        if (onVisualNote) {
          const delayMs = Math.max(0, (noteTime - now) * 1000);
          const offDelayMs = delayMs + Math.min(2500, durSec * 1000);
          setTimeout(() => onVisualNote(midi, true, take.color), delayMs);
          setTimeout(() => onVisualNote(midi, false, take.color), offDelayMs);
        }
      }
    }
  }

  /**
   * Encode song + current settings + all remote takes into a compact #jam=... URL hash
   */
  encodeToHash(song, meta) {
    const payload = {
      v: 1,
      m: this.mode,
      s: {
        t: song.title,
        c: song.composer || '',
        k: song.key || 'C',
        ts: song.timeSig || 4,
        st: meta.style || song.style || 'swing',
        bpm: meta.tempo || song.tempo || 128,
        tr: meta.transpose || 0,
        b: song.bars,
        sec: song.sections || {},
        cu: song.cues || {},
      },
      tk: this.takes.map(t => ({
        a: t.author,
        i: t.instrument,
        cl: t.color,
        ch: t.chorus,
        sl: t.slot,
        n: t.notes,
      })),
    };
    return '#jam=' + toBase64Url(JSON.stringify(payload));
  }

  /**
   * Decode a #jam=... hash (or full URL) into { song, meta, mode, takes }
   */
  static decodeFromHash(hashStr) {
    if (!hashStr) return null;
    const idx = hashStr.indexOf('#jam=');
    if (idx === -1) return null;
    const raw = hashStr.slice(idx + 5);
    if (!raw) return null;
    const data = JSON.parse(fromBase64Url(raw));
    if (!data || !data.s || !Array.isArray(data.s.b)) return null;

    const song = {
      id: 'jam-' + Date.now().toString(36),
      title: data.s.t || 'Jam Remoto',
      composer: data.s.c || 'Sesión Compartida',
      key: data.s.k || 'C',
      style: data.s.st || 'swing',
      tempo: data.s.bpm || 128,
      timeSig: data.s.ts || 4,
      bars: data.s.b,
      sections: data.s.sec || {},
      cues: data.s.cu || {},
    };
    const takes = (data.tk || []).map((t, i) => ({
      id: 'take-' + i + '-' + Date.now().toString(36),
      author: t.a || `Músico ${i + 1}`,
      instrument: t.i || 'piano',
      color: t.cl || TAKE_COLORS[i % TAKE_COLORS.length],
      chorus: typeof t.ch === 'number' ? t.ch : 1,
      slot: t.sl || 'all',
      muted: false,
      notes: Array.isArray(t.n) ? t.n : [],
    }));
    return {
      song,
      meta: { style: song.style, tempo: song.tempo, transpose: data.s.tr || 0 },
      mode: data.m || 'chorus',
      takes,
    };
  }

  exportJsonBlob(song, meta) {
    const obj = {
      format: 'jazzlab-async-jam-v1',
      createdAt: new Date().toISOString(),
      mode: this.mode,
      song,
      meta,
      takes: this.takes,
    };
    return new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  }

  loadTakes(mode, takes) {
    this.stopRecording(true);
    this.mode = mode || 'chorus';
    this.takes = (takes || []).map((t, i) => ({
      ...t,
      id: t.id || ('take-' + i + '-' + Date.now().toString(36)),
      color: t.color || TAKE_COLORS[i % TAKE_COLORS.length],
      muted: Boolean(t.muted),
    }));
    this.notify();
  }
}

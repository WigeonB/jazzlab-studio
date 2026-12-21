// ============================================================================
// JazzLab Studio — Full Studio-Sampled Jazz Quartet Engine
// Real Piano (Grand/Rhodes) + Real Bass (Upright/Electric) + Real Jazz Guitar
// + Real Pearl Master Studio Acoustic Drums + Section Dynamics + Dual Styles
// ============================================================================

import {
  parseChord,
  transposeChordSymbol,
  getRootlessVoicingMidi,
  prefersFlats,
  transposeKeyName,
} from './theory.js';

export const RHYTHM_STYLES = [
  { id: 'swing',      label: 'Medium Swing',            defaultTimeSig: 4 },
  { id: 'up-swing',   label: 'Up-Tempo / Bebop',        defaultTimeSig: 4 },
  { id: 'two-feel',   label: 'Two-Feel Swing',          defaultTimeSig: 4 },
  { id: 'ballad',     label: 'Jazz Ballad',             defaultTimeSig: 4 },
  { id: 'jazz-waltz', label: 'Jazz Waltz (3/4)',        defaultTimeSig: 3 },
  { id: 'bossa',      label: 'Bossa Nova',              defaultTimeSig: 4 },
  { id: 'samba',      label: 'Jazz Samba',              defaultTimeSig: 4 },
  { id: 'afro-cuban', label: 'Afro-Cuban / Latin',      defaultTimeSig: 4 },
  { id: 'even-8ths',  label: 'Modern Jazz (Even 8ths)', defaultTimeSig: 4 },
  { id: 'funk-jazz',  label: 'Jazz-Funk / Soul Jazz',   defaultTimeSig: 4 },
  { id: 'soul-6-8',   label: 'Soul / Neo-Soul (6/8)',   defaultTimeSig: 6 },
  { id: 'jazz-5-4',   label: 'Jazz 5/4 (Take Five 3+2)', defaultTimeSig: 5 },
  { id: 'jazz-7-8',   label: 'Modern Jazz 7/8 (2+2+3)',  defaultTimeSig: 7 },
];

const PEARL_BASE = 'https://cdn.jsdelivr.net/gh/oramics/sampled@master/DRUMS/pearl-master-studio/samples/';
const TONE_BASE  = 'https://cdn.jsdelivr.net/gh/Tonejs/audio@master/drum-samples/acoustic-kit/';
const BONGO_BASE = 'https://cdn.jsdelivr.net/gh/Tonejs/audio@master/drum-samples/Bongos/';
const HAND_BASE  = 'https://cdn.jsdelivr.net/gh/tidalcycles/Dirt-Samples@master/hand/';
const DRUM_URLS = {
  kick:     TONE_BASE  + 'kick.mp3',
  snare1:   TONE_BASE  + 'snare.mp3',
  snare2:   PEARL_BASE + 'snare-03.wav',
  hihat:    PEARL_BASE + 'hihat-closed.wav', // Warm acoustic jazz hi-hat foot chick
  hhopen:   PEARL_BASE + 'hihat-open.wav',
  ride1:    PEARL_BASE + 'ride-01.wav',
  ride2:    PEARL_BASE + 'ride-02.wav',
  tom1:     TONE_BASE  + 'tom1.mp3',
  crash:    PEARL_BASE + 'splash-01.wav',
  congaHi:  BONGO_BASE + 'tom1.mp3',
  congaLow: BONGO_BASE + 'tom3.mp3',
  handSlap: HAND_BASE  + 'hand3-mono.wav',
};

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class JazzAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.bassGain = null;
    this.pianoGain = null;
    this.guitarGain = null;
    this.drumsGain = null;
    this.metroGain = null;
    this.reverbSend = null;
    this.noiseBuffer = null;

    // Sampled instruments (smplr + real acoustic drum AudioBuffers)
    this.smplrModule = null;
    this.pianoSampler = null;
    this.bassSampler = null;
    this.guitarSampler = null;
    this.drumBuffers = {};

    this.pianoSoundType = 'grand';    // 'grand' | 'rhodes'
    this.bassSoundType = 'upright';   // 'upright' | 'electric'
    this.guitarSoundType = 'jazz';    // 'jazz' | 'nylon'
    this.drumStickMode = 'auto';      // 'auto' | 'brushes' | 'sticks'

    this.samplesLoaded = false;
    this.samplesLoading = false;
    this.drumsLoaded = false;
    this.onSoundStatus = null;

    // Live MIDI player state (low-latency Note-On / Note-Off + Sustain Pedal CC64)
    this.latencyMode = 'ultra'; // 'ultra' (0.004) | 'interactive' | 'balanced' (0.03) | 'playback'
    this.midiMonitorEnabled = true;
    this.livePianoGain = null;
    this.liveVoices = new Map(); // midi -> stopFn
    this.heldNotes = new Set();
    this.sustainedNotes = new Set();
    this.sustainDown = false;
    this.onLatencyInfo = null; // (msText)

    this.isPlaying = false;
    this.schedulerTimer = null;
    this.endingTimeout = null;

    // Song & musical state
    this.song = null;
    this.tempo = 132;
    this.style = 'swing';
    this.swingRatio = 0.66;
    this.transpose = 0;

    // Dual-style alternation
    this.altStyle = 'bossa';
    this.altMode = 'off'; // 'off' | 'section' | 'chorus' | '4bars' | '8bars'

    // Chorus limit (0 = infinite)
    this.maxChoruses = 0;

    // Band dynamics mode: 'head-waves' | 'waves' (up & down) | 'random' | 'manual' | 'off'
    this.dynamicsMode = 'head-waves';
    this.manualDynamicLevel = 2; // 1=Soft, 2=Medium, 3=Intense
    this.currentChorusLevel = 2; // Resolved level for the current chorus (1, 2, or 3)
    this.lastSectionName = null;

    // Mixer volumes (0..1) and mutes
    this.volumes = { master: 0.88, bass: 0.90, piano: 0.65, guitar: 0.82, drums: 0.78, metro: 0.45 };
    this.mutes = { bass: false, piano: false, guitar: true, drums: false }; // Click G in mixer to enable guitar
    this.metroMode = 'off';

    // Practice tools state
    this.countInEnabled = true;
    this.loopEnabled = false;
    this.loopStart = 0;
    this.loopEnd = 3;

    this.silentMode = 'off';
    this.silentBarCounter = 0;
    this.currentBarSilent = false;
    this.totalScheduledBeats = 0;
    this.lastBeatSnap = null;

    // Trading Fours / Eights mode ('off' | '4s' | '8s')
    this.tradingMode = 'off';
    this.currentBarDrumSolo = false;
    this.tradingStatusText = '';

    this.tempoTrainer = { enabled: false, step: 4, everyChoruses: 2, maxTempo: 240 };
    this.autoTranspose = { enabled: false, step: 5 };

    // Internal playback cursor
    this.introOrder = [];  // Intro bars (played ONCE before Chorus 1, skipped on repeats!)
    this.chorusOrder = []; // Main form bar indices for every chorus
    this.inIntro = false;
    this.playOrder = [];   // Active sequence (introOrder during intro, then chorusOrder)
    this.orderPos = 0;
    this.currentBar = 0;
    this.currentBeat = 0;
    this.inCountIn = false;
    this.countInBeat = 0;
    this.chorusCount = 1;
    this.nextBeatTime = 0;
    this.lastVoicingCenter = 57;
    this.lastGuitarCenter = 56;
    this.lastBassMidi = 40;
    this.rideToggle = false;

    // Per-bar organic pattern state (re-rolled at beat 0 of every bar for natural variety!)
    this.barPlan = {
      bassContour: 0,    // 0..4 walking bass contour
      bassGhost: false,  // Ray Brown skip-note ghost pluck
      pianoPattern: 0,   // 0..5 comping rhythm variation
      guitarMode: 0,     // 0=Freddie Green, 1=Syncopated comping
      ridePattern: 0,    // 0..3 ride phrasing variation
      fillType: 0,       // 0..2 turnaround fill variation
    };

    this.onBeat = null;
    this.onStop = null;
    this.onScheduleBeat = null;
    this.lastBeatSnap = null;
    this.totalScheduledBeats = 0;
  }

  getLatencyHintValue() {
    if (this.latencyMode === 'ultra') return 0.004;
    if (this.latencyMode === 'balanced') return 0.03;
    if (this.latencyMode === 'playback') return 'playback';
    return 'interactive';
  }

  getMeasuredLatencyMs() {
    if (!this.ctx) return null;
    const base = this.ctx.baseLatency || 0;
    const out = this.ctx.outputLatency || 0;
    return Math.round((base + out) * 1000);
  }

  async setLatencyMode(mode) {
    this.latencyMode = mode;
    if (!this.ctx) return;
    const wasPlaying = this.isPlaying;
    this.stop(true);
    this.releaseAllLiveNotes();
    try { await this.ctx.close(); } catch { /* ignore */ }
    this.ctx = null;
    this.pianoSampler = null;
    this.bassSampler = null;
    this.guitarSampler = null;
    this.drumBuffers = {};
    this.samplesLoaded = false;
    this.drumsLoaded = false;
    this.ensureContext();
    await this.loadRealInstruments();
    if (wasPlaying) this.start();
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      try {
        this.ctx = new AudioCtx({ latencyHint: this.getLatencyHintValue() });
      } catch {
        this.ctx = new AudioCtx();
      }

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volumes.master;

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 18;
      comp.ratio.value = 3.0;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;

      // Subtle analog warmth tilt (tames harsh digital fizz above 7.5 kHz)
      const masterWarmth = this.ctx.createBiquadFilter();
      masterWarmth.type = 'highshelf';
      masterWarmth.frequency.value = 7500;
      masterWarmth.gain.value = -2.5;

      // Jazz club room reverb
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this.createRoomImpulse(0.9, 2.5);
      const reverbFilter = this.ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.value = 2600;
      const reverbReturn = this.ctx.createGain();
      reverbReturn.gain.value = 0.24;

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 1.0;
      this.reverbSend.connect(convolver);
      convolver.connect(reverbFilter);
      reverbFilter.connect(reverbReturn);
      reverbReturn.connect(comp);

      this.masterGain.connect(comp);
      comp.connect(masterWarmth);
      masterWarmth.connect(this.ctx.destination);

      // Bass bus: centered with warm woody low-shelf + finger-pluck midrange presence
      this.bassGain = this.ctx.createGain();
      const bassLowShelf = this.ctx.createBiquadFilter();
      bassLowShelf.type = 'lowshelf';
      bassLowShelf.frequency.value = 135;
      bassLowShelf.gain.value = 5.0;
      const bassWood = this.ctx.createBiquadFilter();
      bassWood.type = 'peaking';
      bassWood.frequency.value = 720;
      bassWood.Q.value = 1.2;
      bassWood.gain.value = 2.5;
      this.bassGain.connect(bassLowShelf);
      bassLowShelf.connect(bassWood);
      bassWood.connect(this.masterGain);

      // Piano bus: panned slightly left (-0.22) + warm jazz club room send
      this.pianoGain = this.ctx.createGain();
      const pianoPan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (pianoPan) {
        pianoPan.pan.value = -0.22;
        this.pianoGain.connect(pianoPan);
        pianoPan.connect(this.masterGain);
      } else {
        this.pianoGain.connect(this.masterGain);
      }
      const pianoRev = this.ctx.createGain();
      pianoRev.gain.value = 0.34;
      this.pianoGain.connect(pianoRev);
      pianoRev.connect(this.reverbSend);

      // Guitar bus: clean warm jazz hollow-body tone (no harsh clipping!) panned slightly right
      this.guitarGain = this.ctx.createGain();
      const guitarPreamp = this.ctx.createGain();
      guitarPreamp.gain.value = 1.25;
      const guitarBody = this.ctx.createBiquadFilter();
      guitarBody.type = 'peaking';
      guitarBody.frequency.value = 260;
      guitarBody.Q.value = 0.9;
      guitarBody.gain.value = 2.8;
      const guitarWarm = this.ctx.createBiquadFilter();
      guitarWarm.type = 'lowpass';
      guitarWarm.frequency.value = 2600;
      const guitarPan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;

      this.guitarGain.connect(guitarPreamp);
      guitarPreamp.connect(guitarBody);
      guitarBody.connect(guitarWarm);
      if (guitarPan) {
        guitarPan.pan.value = 0.30;
        guitarWarm.connect(guitarPan);
        guitarPan.connect(this.masterGain);
      } else {
        guitarWarm.connect(this.masterGain);
      }
      const guitarRev = this.ctx.createGain();
      guitarRev.gain.value = 0.26;
      guitarWarm.connect(guitarRev);
      guitarRev.connect(this.reverbSend);

      // Drums bus + warm room send
      this.drumsGain = this.ctx.createGain();
      this.drumsGain.connect(this.masterGain);
      const drumsRev = this.ctx.createGain();
      drumsRev.gain.value = 0.32;
      this.drumsGain.connect(drumsRev);
      drumsRev.connect(this.reverbSend);

      this.metroGain = this.ctx.createGain();
      this.metroGain.connect(this.masterGain);

      // Dedicated live-MIDI piano bus (so muting Piano Comp NEVER mutes your own MIDI keyboard!)
      this.livePianoGain = this.ctx.createGain();
      this.livePianoGain.gain.value = 0.95;
      this.livePianoGain.connect(this.masterGain);

      this.applyMixer();
      this.noiseBuffer = this.createNoiseBuffer();
      if (this.onLatencyInfo) {
        const ms = this.getMeasuredLatencyMs();
        this.onLatencyInfo(ms !== null ? `~${ms} ms` : '—');
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  /**
   * Load ALL real studio-sampled instruments:
   * Grand Piano / Rhodes + Upright / Electric Bass + Jazz / Nylon Guitar + Pearl Master Studio Drums
   */
  async loadRealInstruments(opts = {}) {
    const nextPiano = opts.piano ?? this.pianoSoundType;
    const nextBass = opts.bass ?? this.bassSoundType;
    const nextGuitar = opts.guitar ?? this.guitarSoundType;

    const pianoChanged = nextPiano !== this.pianoSoundType || !this.pianoSampler;
    const bassChanged = nextBass !== this.bassSoundType || !this.bassSampler;
    const guitarChanged = nextGuitar !== this.guitarSoundType || !this.guitarSampler;

    this.pianoSoundType = nextPiano;
    this.bassSoundType = nextBass;
    this.guitarSoundType = nextGuitar;

    this.ensureContext();
    if (this.samplesLoading) return;
    this.samplesLoading = true;
    this.notifySoundStatus('Cargando banda HD (Piano, Bajo, Guitarra, Batería)...', false);

    try {
      if (!this.smplrModule) {
        const smplrCdns = [
          'https://cdn.jsdelivr.net/npm/smplr@0.15.1/+esm',
          'https://esm.sh/smplr@0.15.1',
          'https://unpkg.com/smplr@0.15.1/dist/index.mjs',
        ];
        let lastErr = null;
        for (const url of smplrCdns) {
          try {
            this.smplrModule = await import(url);
            if (this.smplrModule?.SplendidGrandPiano) break;
          } catch (e) {
            lastErr = e;
            console.warn(`CDN smplr falló (${url}):`, e);
          }
        }
        if (!this.smplrModule) {
          throw lastErr || new Error('No se pudo cargar smplr desde ningún CDN');
        }
      }
      const { SplendidGrandPiano, ElectricPiano, Smolken, Soundfont } = this.smplrModule;

      const tasks = [];

      // 1. Piano / Real Wurlitzer Electric Piano / Hammond Organ
      if (pianoChanged) {
        tasks.push((async () => {
          if (this.pianoSoundType === 'rhodes') {
            try {
              const ep = new ElectricPiano(this.ctx, {
                instrument: 'WurlitzerEP200',
                destination: this.pianoGain,
                volume: 108,
              });
              await ep.load;
              this.pianoSampler = ep;
            } catch {
              const ep = new Soundfont(this.ctx, {
                instrument: 'electric_piano_1',
                kit: 'MusyngKite',
                destination: this.pianoGain,
                volume: 110,
              });
              await ep.load;
              this.pianoSampler = ep;
            }
          } else if (this.pianoSoundType === 'organ') {
            const org = new Soundfont(this.ctx, {
              instrument: 'percussive_organ',
              kit: 'MusyngKite',
              destination: this.pianoGain,
              volume: 96,
            });
            await org.load;
            this.pianoSampler = org;
          } else {
            try {
              const gp = new SplendidGrandPiano(this.ctx, {
                destination: this.pianoGain,
                volume: 108,
                decayTime: 0.14,
              });
              await gp.load;
              this.pianoSampler = gp;
            } catch (e) {
              console.warn('SplendidGrandPiano fallback to Soundfont acoustic_grand_piano:', e);
              const gp = new Soundfont(this.ctx, {
                instrument: 'acoustic_grand_piano',
                kit: 'MusyngKite',
                destination: this.pianoGain,
                volume: 110,
              });
              await gp.load;
              this.pianoSampler = gp;
            }
          }
        })());
      }

      // 2. Bass: Real Multi-Sampled Smolken Double Bass (Pizzicato) or Electric Finger Bass
      if (bassChanged) {
        tasks.push((async () => {
          if (this.bassSoundType === 'upright' && Smolken) {
            try {
              const sm = new Smolken(this.ctx, {
                instrument: 'Pizzicato',
                destination: this.bassGain,
                volume: 122,
              });
              await sm.load;
              this.bassSampler = sm;
              return;
            } catch (e) {
              console.warn('Smolken fallback to Soundfont acoustic_bass:', e);
            }
          }
          const instName = this.bassSoundType === 'electric' ? 'electric_bass_finger' : 'acoustic_bass';
          const b = new Soundfont(this.ctx, {
            instrument: instName,
            kit: 'MusyngKite',
            destination: this.bassGain,
            volume: 124,
          });
          await b.load;
          this.bassSampler = b;
        })());
      }

      // 3. Guitar: Clean Warm Jazz Guitar or Nylon Guitar (no harsh overdrive)
      if (guitarChanged) {
        tasks.push((async () => {
          const instName = this.guitarSoundType === 'nylon' ? 'acoustic_guitar_nylon' : 'electric_guitar_jazz';
          const g = new Soundfont(this.ctx, {
            instrument: instName,
            kit: 'MusyngKite',
            destination: this.guitarGain,
            volume: 105,
          });
          await g.load;
          this.guitarSampler = g;
        })());
      }

      // 4. Pearl Master Studio Real Acoustic Drums
      if (!this.drumsLoaded) {
        tasks.push(this.loadAcousticDrumKit());
      }

      const results = await Promise.allSettled(tasks);
      const anyFailed = results.some((r) => r.status === 'rejected');
      results.forEach((r) => {
        if (r.status === 'rejected') console.warn('Muestra HD falló:', r.reason);
      });

      const allReady = !!(this.pianoSampler && this.bassSampler && this.guitarSampler && this.drumsLoaded);
      const someReady = !!(this.pianoSampler || this.bassSampler || this.drumsLoaded);
      this.samplesLoaded = allReady;

      if (allReady) {
        this.notifySoundStatus('Audio HD: Banda Completa Real ✓', true);
      } else if (someReady) {
        this.notifySoundStatus('Audio HD parcial — clic para reintentar', false);
        if (!opts._retried) {
          setTimeout(() => this.loadRealInstruments({ _retried: true }), 2200);
        }
      } else {
        this.notifySoundStatus('Sin conexión HD — clic para reintentar', false);
      }
    } catch (err) {
      console.warn('Error cargando muestras HD:', err);
      // Still try to load acoustic drums from jsDelivr even if smplr failed
      if (!this.drumsLoaded) {
        await this.loadAcousticDrumKit().catch(() => {});
      }
      this.notifySoundStatus('Sin conexión HD — clic para reintentar', false);
    } finally {
      this.samplesLoading = false;
    }
  }

  async loadAcousticDrumKit() {
    const entries = Object.entries(DRUM_URLS);
    await Promise.all(entries.map(async ([key, url]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const arrBuf = await res.arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(arrBuf);
        this.drumBuffers[key] = this.normalizeDrumBuffer(decoded);
      } catch { /* fallback to synth for this piece */ }
    }));
    this.drumsLoaded = Object.keys(this.drumBuffers).length >= 4;
  }

  /**
   * Trim leading silence (for razor-sharp rhythmic timing) and peak-normalize
   * every drum sample so kick, snare, hi-hat, and ride have consistent punch!
   */
  normalizeDrumBuffer(buf) {
    const channels = buf.numberOfChannels;
    const len = buf.length;
    let firstIdx = 0;
    let peak = 0;

    for (let ch = 0; ch < channels; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const abs = Math.abs(data[i]);
        if (abs > peak) peak = abs;
      }
    }
    if (peak < 0.0001) return buf;

    const threshold = peak * 0.02;
    outer: for (let i = 0; i < len; i++) {
      for (let ch = 0; ch < channels; ch++) {
        if (Math.abs(buf.getChannelData(ch)[i]) >= threshold) {
          firstIdx = Math.max(0, i - 12); // keep tiny 0.25ms natural attack ramp
          break outer;
        }
      }
    }

    const newLen = Math.max(1, len - firstIdx);
    const out = this.ctx.createBuffer(channels, newLen, buf.sampleRate);
    const scale = 0.82 / peak;
    const fadeInSamples = Math.min(Math.floor(buf.sampleRate * 0.003), Math.floor(newLen / 4));
    const fadeOutSamples = Math.min(Math.floor(buf.sampleRate * 0.005), Math.floor(newLen / 4));

    for (let ch = 0; ch < channels; ch++) {
      const src = buf.getChannelData(ch);
      const dst = out.getChannelData(ch);
      for (let i = 0; i < newLen; i++) {
        let s = src[i + firstIdx] * scale;
        if (i < fadeInSamples) s *= i / fadeInSamples;
        else if (i > newLen - fadeOutSamples) s *= (newLen - i) / fadeOutSamples;
        dst[i] = s;
      }
    }
    return out;
  }

  notifySoundStatus(text, isReady) {
    if (this.onSoundStatus) this.onSoundStatus(text, isReady);
  }

  createRoomImpulse(durationSec = 0.9, decay = 2.5) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const impulse = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return impulse;
  }

  createNoiseBuffer() {
    const length = this.ctx.sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  applyMixer() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.volumes.master, now, 0.02);
    this.bassGain.gain.setTargetAtTime(this.mutes.bass ? 0 : this.volumes.bass, now, 0.02);
    // Keep pianoGain open so live MIDI keyboard remains audible even when Piano Comp is muted
    // (schedulePiano already skips comping notes whenever this.mutes.piano is true!)
    this.pianoGain.gain.setTargetAtTime(this.mutes.piano ? 0.90 : this.volumes.piano, now, 0.02);
    this.guitarGain.gain.setTargetAtTime(this.mutes.guitar ? 0 : this.volumes.guitar, now, 0.02);
    this.drumsGain.gain.setTargetAtTime(this.mutes.drums ? 0 : this.volumes.drums, now, 0.02);
    this.metroGain.gain.setTargetAtTime(this.volumes.metro, now, 0.02);
  }

  setVolume(track, val) {
    this.volumes[track] = val;
    this.applyMixer();
  }

  setMute(track, muted) {
    this.mutes[track] = muted;
    this.applyMixer();
  }

  loadSong(song) {
    this.song = song;
    this.tempo = song.tempo || 130;
    this.style = song.style || 'swing';
    this.buildFormOrders(song.bars || []);
    this.inIntro = this.introOrder.length > 0;
    this.playOrder = this.inIntro ? this.introOrder : this.chorusOrder;
    this.orderPos = 0;
    this.currentBar = this.playOrder[0] ?? 0;
    this.currentBeat = 0;
    this.loopStart = 0;
    this.loopEnd = Math.min(3, Math.max(0, song.bars.length - 1));
  }

  /**
   * Separate leading Intro section (*i / I / INTRO) from the main repeatable form,
   * then unroll repeats (|: :|) and 1st/2nd endings (1. / 2.) on the main form.
   */
  buildFormOrders(bars) {
    this.introOrder = [];
    this.chorusOrder = [];
    if (!bars || bars.length === 0) return;

    // Detect if the tune starts with an Intro section (section === 'I' or 'INTRO')
    let mainStartIdx = 0;
    const firstSec = (bars[0].section || '').toUpperCase();
    if (firstSec === 'I' || firstSec === 'INTRO') {
      // Find where the main form begins (next section marker like A/B/V or a repeatStart bar)
      for (let i = 1; i < bars.length; i++) {
        const sec = (bars[i].section || '').toUpperCase();
        if ((sec && sec !== 'I' && sec !== 'INTRO') || bars[i].repeatStart) {
          mainStartIdx = i;
          break;
        }
      }
      if (mainStartIdx > 0) {
        for (let i = 0; i < mainStartIdx; i++) {
          this.introOrder.push(i);
        }
      }
    }

    this.chorusOrder = this.buildPlayOrder(bars, mainStartIdx);
  }

  /**
   * Unroll repeat barlines (repeatStart / repeatEnd) and 1st/2nd endings (ending: 1, 2)
   * starting from `startIdx` into an ordered sequence of bar indices for one complete chorus.
   */
  buildPlayOrder(bars, startIdx = 0) {
    if (!bars || bars.length === 0) return [];
    const order = [];
    const maxSteps = bars.length * 4;
    let i = startIdx;
    let repeatStart = startIdx;
    const repeatedEnds = new Set();
    let inSecondPass = false;

    while (i < bars.length && order.length < maxSteps) {
      const bar = bars[i];
      if (bar.repeatStart) {
        repeatStart = i;
      }

      if (inSecondPass && bar.ending === 1) {
        i++;
        continue;
      }

      order.push(i);

      if (bar.repeatEnd && !repeatedEnds.has(i)) {
        repeatedEnds.add(i);
        inSecondPass = true;
        i = repeatStart;
        continue;
      }

      if (inSecondPass && bar.ending === 2 && (!bars[i + 1] || bars[i + 1].ending !== 2)) {
        inSecondPass = false;
      }

      i++;
    }
    return order.length > 0 ? order : bars.slice(startIdx).map((_, idx) => startIdx + idx);
  }

  jumpToBar(barIdx) {
    this.currentBar = barIdx;
    this.currentBeat = 0;
    const introPos = this.introOrder.indexOf(barIdx);
    if (introPos !== -1) {
      this.inIntro = true;
      this.playOrder = this.introOrder;
      this.orderPos = introPos;
      return;
    }
    const chorusPos = this.chorusOrder.indexOf(barIdx);
    if (chorusPos !== -1) {
      this.inIntro = false;
      this.playOrder = this.chorusOrder;
      this.orderPos = chorusPos;
    }
  }

  async start(startBar = null) {
    if (!this.song || !this.song.bars.length) return;
    this.ensureContext();
    this.stop(false);

    // Wait for real studio samples to finish loading so the toy fallback synth NEVER plays!
    if (!this.samplesLoaded) {
      await this.loadRealInstruments();
    }
    if (!this.song) return;

    this.buildFormOrders(this.song.bars);
    this.isPlaying = true;
    this.chorusCount = 1;
    this.currentChorusLevel = this.resolveInitialChorusLevel();
    this.silentBarCounter = 0;
    this.currentBarSilent = false;
    this.totalScheduledBeats = 0;
    this.lastBeatSnap = null;
    this.lastVoicingCenter = 57;
    this.lastGuitarCenter = 56;
    this.lastSectionName = null;

    if (this.loopEnabled) {
      this.inIntro = false;
      this.currentBar = startBar !== null ? startBar : this.loopStart;
      this.orderPos = 0;
    } else if (startBar !== null) {
      this.jumpToBar(startBar);
    } else {
      this.inIntro = this.introOrder.length > 0;
      this.playOrder = this.inIntro ? this.introOrder : this.chorusOrder;
      this.orderPos = 0;
      this.currentBar = this.playOrder[0] ?? 0;
    }
    this.currentBeat = 0;

    if (this.countInEnabled) {
      this.inCountIn = true;
      this.countInBeat = 0;
    } else {
      this.inCountIn = false;
    }

    this.nextBeatTime = this.ctx.currentTime + 0.08;
    this.schedulerTimer = setInterval(() => this.scheduler(), 25);
  }

  stop(notify = true) {
    this.isPlaying = false;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.endingTimeout) {
      clearTimeout(this.endingTimeout);
      this.endingTimeout = null;
    }
    for (const s of [this.pianoSampler, this.bassSampler, this.guitarSampler]) {
      if (s?.stop) {
        try { s.stop(); } catch { /* ignore */ }
      }
    }
    if (notify && this.onStop) {
      this.onStop();
    }
  }

  // ==========================================================================
  // Section Dynamics & Dual-Style Resolver
  // ==========================================================================

  getSectionAtBar(barIdx) {
    const bars = this.song?.bars || [];
    for (let i = barIdx; i >= 0; i--) {
      if (bars[i]?.section) return bars[i].section.toUpperCase();
    }
    return 'A';
  }

  resolveInitialChorusLevel() {
    if (this.dynamicsMode === 'manual') return this.manualDynamicLevel;
    if (this.dynamicsMode === 'off') return 2;
    if (this.dynamicsMode === 'head-waves') return 2; // Chorus 1 (Head) in Medium (2)
    if (this.dynamicsMode === 'random') return Math.random() < 0.55 ? 1 : 2;
    // 'waves': start Soft (1) -> Medium (2) -> Intense (3) -> Soft (1) -> ...
    return 1;
  }

  resolveNextChorusLevel() {
    if (this.dynamicsMode === 'manual') return this.manualDynamicLevel;
    if (this.dynamicsMode === 'off') return 2;
    if (this.dynamicsMode === 'head-waves') {
      // Chorus 1 = Medium (2); from Chorus 2 onward = Soft (1) -> Medium (2) -> Intense (3) -> Medium (2) -> Soft (1) ...
      if (this.chorusCount <= 1) return 2;
      const soloWaves = [1, 2, 3, 2];
      return soloWaves[(this.chorusCount - 2) % soloWaves.length];
    }
    if (this.dynamicsMode === 'random') {
      // Musical random: always changes level, and never plays Intense (3) twice in a row!
      const prev = this.currentChorusLevel;
      const pool = prev === 3 ? [1, 2] : [1, 2, 3].filter(x => x !== prev);
      return pool[Math.floor(Math.random() * pool.length)];
    }
    // 'waves' (Up & Down breathing arc): 1 (Suave) -> 2 (Medio) -> 3 (Intenso) -> 1 (Suave) -> 2 (Medio) -> 1 (Suave) -> 3 (Intenso)
    const wavePattern = [1, 2, 3, 1, 2, 1, 3, 2];
    return wavePattern[(this.chorusCount - 1) % wavePattern.length];
  }

  /**
   * Computes active style (handling dual-style alternation) and breathing per-chorus dynamics
   */
  getMusicalContext(barIdx) {
    const section = this.getSectionAtBar(barIdx);

    // 1. Determine base style (dual-style alternation)
    let activeStyle = this.style;
    if (this.altMode !== 'off' && this.altStyle) {
      if (this.altMode === 'section') {
        activeStyle = section === 'A' ? this.style : this.altStyle;
      } else if (this.altMode === 'chorus') {
        activeStyle = this.chorusCount % 2 === 1 ? this.style : this.altStyle;
      } else if (this.altMode === '4bars') {
        activeStyle = Math.floor(barIdx / 4) % 2 === 0 ? this.style : this.altStyle;
      } else if (this.altMode === '8bars') {
        activeStyle = Math.floor(barIdx / 8) % 2 === 0 ? this.style : this.altStyle;
      }
    }

    // 2. Breathing dynamics (1=Soft/Down, 2=Medium, 3=Intense/Up)
    const lvl = this.dynamicsMode === 'manual'
      ? this.manualDynamicLevel
      : (this.dynamicsMode === 'off' ? 2 : this.currentChorusLevel);

    let energy = 0.96;
    let bassMode = 'normal';
    let dynamicLabel = 'Medio · Walking';

    if (lvl === 1) {
      energy = 0.72;
      if (activeStyle === 'swing') {
        bassMode = 'two-feel';
        dynamicLabel = '↓ Suave · Two-Feel (Escobillas)';
      } else {
        dynamicLabel = '↓ Suave · Íntimo';
      }
    } else if (lvl === 2) {
      energy = 0.96;
      if (activeStyle === 'swing' || activeStyle === 'two-feel') {
        bassMode = 'walking';
        dynamicLabel = '→ Medio · Walking Bass';
      } else {
        dynamicLabel = '→ Medio · Groove';
      }
    } else {
      energy = 1.16;
      if (activeStyle === 'swing' || activeStyle === 'two-feel') {
        bassMode = 'walking';
      }
      dynamicLabel = '↑ Intenso · Banda Arriba';
    }

    const totalSteps = this.loopEnabled
      ? (this.loopEnd - this.loopStart + 1)
      : (this.playOrder.length || this.song?.bars?.length || 16);
    const curStep = this.loopEnabled ? (barIdx - this.loopStart) : this.orderPos;
    const isPhraseEnd = ((curStep + 1) % 8 === 0) || (curStep === totalSteps - 1);
    const isChorusEnd = curStep === totalSteps - 1;

    return { section, activeStyle, energy, drumLevel: lvl, bassMode, dynamicLabel, isPhraseEnd, isChorusEnd };
  }

  // ==========================================================================
  // Lookahead Scheduler
  // ==========================================================================
  scheduler() {
    if (!this.isPlaying || !this.ctx) return;
    const lookahead = 0.14;
    while (this.nextBeatTime < this.ctx.currentTime + lookahead) {
      if (!this.isPlaying) break;
      this.scheduleCurrentBeat(this.nextBeatTime);
      this.advanceBeat();
    }
  }

  getTimeSig() {
    if (this.style === 'jazz-5-4') return 5;
    if (this.style === 'soul-6-8') return 6;
    if (this.style === 'jazz-7-8') return 7;
    if (this.style === 'jazz-waltz') return 3;
    return this.song?.timeSignature || 4;
  }

  getBeatDuration() {
    return 60.0 / Math.max(40, Math.min(300, this.tempo));
  }

  getChordAt(barIdx, beatIdx) {
    const bars = this.song.bars;
    const bar = bars[barIdx % bars.length];
    if (!bar || !bar.chords || bar.chords.length === 0) return null;
    const timeSig = this.getTimeSig();
    let sym = bar.chords[0];
    if (bar.chords.length >= 2 && beatIdx >= Math.floor(timeSig / 2)) {
      sym = bar.chords[1];
    }
    const effectiveKey = transposeKeyName(this.song.key || 'C', this.transpose);
    const useFlats = prefersFlats(effectiveKey);
    const transposed = transposeChordSymbol(sym, this.transpose, useFlats);
    return { symbol: transposed, parsed: parseChord(transposed) };
  }

  getNextChordRootPc(barIdx, beatIdx) {
    const timeSig = this.getTimeSig();
    const bars = this.song.bars;
    const bar = bars[barIdx];
    if (bar.chords.length >= 2 && beatIdx < Math.floor(timeSig / 2)) {
      const next = this.getChordAt(barIdx, Math.floor(timeSig / 2));
      return next?.parsed?.bassPc ?? null;
    }
    let nextBar;
    if (this.loopEnabled) {
      nextBar = barIdx + 1;
      if (nextBar > this.loopEnd) nextBar = this.loopStart;
    } else if (this.playOrder.length > 0) {
      if (this.orderPos + 1 < this.playOrder.length) {
        nextBar = this.playOrder[this.orderPos + 1];
      } else {
        // End of intro leads into bar 0 of chorusOrder; end of chorus wraps to bar 0 of chorusOrder!
        nextBar = this.chorusOrder[0] ?? 0;
      }
    } else {
      nextBar = (barIdx + 1) % bars.length;
    }
    const next = this.getChordAt(nextBar, 0);
    return next?.parsed?.bassPc ?? null;
  }

  rollBarPlan(mctx) {
    // Pick fresh organic variations for this bar so no two bars feel robotic!
    const prevBass = this.barPlan.bassContour;
    const bassChoices = [0, 1, 2, 3, 4].filter(c => c !== prevBass);
    const prevPiano = this.barPlan.pianoPattern;
    const pianoChoices = [0, 1, 2, 3, 4, 5].filter(p => p !== prevPiano);

    this.barPlan = {
      bassContour: bassChoices[Math.floor(Math.random() * bassChoices.length)],
      bassGhost: mctx.drumLevel >= 2 && Math.random() < 0.36,
      pianoPattern: mctx.drumLevel === 1
        ? (Math.random() < 0.5 ? 2 : 5) // Spacious Bill Evans / conversational when Soft
        : pianoChoices[Math.floor(Math.random() * pianoChoices.length)],
      guitarMode: (this.mutes.piano || mctx.drumLevel >= 3) && Math.random() < 0.5 ? 1 : 0,
      ridePattern: Math.floor(Math.random() * 4),
      fillType: Math.floor(Math.random() * 3),
    };
  }

  evaluateSilentBar() {
    // Evaluate Trading Fours / Eights (4 bars full band / 4 bars drum solo)
    if (this.tradingMode === '4s' || this.tradingMode === '8s') {
      const span = this.tradingMode === '4s' ? 4 : 8;
      const posInCycle = this.silentBarCounter % (span * 2);
      this.currentBarDrumSolo = posInCycle >= span;
      const barInTurn = (posInCycle % span) + 1;
      this.tradingStatusText = this.currentBarDrumSolo
        ? `Solo de Batería (${barInTurn}/${span})`
        : `Tu turno (${barInTurn}/${span})`;
    } else {
      this.currentBarDrumSolo = false;
      this.tradingStatusText = '';
    }

    if (this.silentMode === 'off') {
      this.currentBarSilent = false;
      return;
    }
    const c = this.silentBarCounter;
    if (this.silentMode === '3on1off') this.currentBarSilent = (c % 4) === 3;
    else if (this.silentMode === '2on2off') this.currentBarSilent = (c % 4) >= 2;
    else if (this.silentMode === '4on4off') this.currentBarSilent = (c % 8) >= 4;
    else if (this.silentMode === 'random') this.currentBarSilent = c > 0 && Math.random() < 0.3;
  }

  scheduleCurrentBeat(time) {
    const beatDur = this.getBeatDuration();
    const timeSig = this.getTimeSig();

    if (this.inCountIn) {
      const accent = this.countInBeat === 0;
      this.playWoodblock(time, accent ? 1400 : 950, accent ? 0.5 : 0.35);
      const beatSnap = this.countInBeat;
      const barSnap = this.currentBar;
      this.queueUiCallback(time, {
        bar: barSnap,
        beat: beatSnap,
        inCountIn: true,
        chorus: this.chorusCount,
        maxChoruses: this.maxChoruses,
        chordSymbol: this.getChordAt(barSnap, 0)?.symbol || '',
        isSilent: false,
        tempo: this.tempo,
        transpose: this.transpose,
        activeStyle: this.style,
        dynamicLabel: 'Count-in',
      });
      return;
    }

    const mctx = this.getMusicalContext(this.currentBar);

    if (this.currentBeat === 0) {
      const wasDrumSolo = this.currentBarDrumSolo;
      this.evaluateSilentBar();
      this.rollBarPlan(mctx);
      // Crash + kick resolution when drummer hands the solo back to you in Trading 4s / 8s!
      if (wasDrumSolo && !this.currentBarDrumSolo && !this.currentBarSilent && !this.mutes.drums) {
        this.playCrash(time, 0.36 * mctx.energy);
        this.playKick(time, 0.44 * mctx.energy);
      }
      // Crash/splash accent on bar 1 of a new chorus ONLY when lifting into Medium/Intense (not when dropping to Soft!)
      if (
        !this.currentBarSilent &&
        this.dynamicsMode !== 'off' &&
        this.currentBar === 0 &&
        this.chorusCount > 1 &&
        mctx.drumLevel >= 2 &&
        this.drumStickMode !== 'brushes'
      ) {
        this.playCrash(time, 0.32 * mctx.energy);
      }
      this.lastSectionName = mctx.section;
    }

    // Track exact beat snapshot for sample-accurate Async Jam MIDI recording & playback
    this.lastBeatSnap = {
      time,
      beatDur,
      timeSig,
      bar: this.currentBar,
      beat: this.currentBeat,
      chorus: this.chorusCount,
      absBar: this.silentBarCounter,
      absBeat: this.totalScheduledBeats,
      inCountIn: false,
      inIntro: this.inIntro,
    };
    this.totalScheduledBeats++;

    if (this.onScheduleBeat && !this.inIntro) {
      this.onScheduleBeat(this.lastBeatSnap);
    }

    const chordInfo = this.getChordAt(this.currentBar, this.currentBeat);
    const nextRootPc = this.getNextChordRootPc(this.currentBar, this.currentBeat);
    const isSilent = this.currentBarSilent;

    this.scheduleMetronome(time, this.currentBeat);

    if (!isSilent) {
      if (this.currentBarDrumSolo) {
        // Trading Fours / Eights: band drops out, drummer takes a musical solo!
        this.scheduleDrumSoloBeat(time, this.currentBeat, beatDur, timeSig, mctx);
      } else {
        this.scheduleDrums(time, this.currentBeat, beatDur, timeSig, mctx);
        if (chordInfo?.parsed) {
          this.scheduleBass(time, this.currentBeat, beatDur, timeSig, chordInfo.parsed, nextRootPc, mctx);
          this.schedulePiano(time, this.currentBeat, beatDur, timeSig, chordInfo.parsed, mctx);
          this.scheduleGuitar(time, this.currentBeat, beatDur, timeSig, chordInfo.parsed, mctx);
        }
      }
    }

    this.queueUiCallback(time, {
      bar: this.currentBar,
      beat: this.currentBeat,
      inCountIn: false,
      inIntro: this.inIntro,
      chorus: this.chorusCount,
      maxChoruses: this.maxChoruses,
      chordSymbol: chordInfo?.symbol || '',
      isSilent,
      isDrumSolo: this.currentBarDrumSolo,
      tradingStatusText: this.tradingStatusText,
      tempo: this.tempo,
      transpose: this.transpose,
      activeStyle: mctx.activeStyle,
      dynamicLabel: this.inIntro ? 'Intro' : mctx.dynamicLabel,
    });
  }

  /**
   * Play a tasteful final tonic ending chord when maxChoruses is reached
   */
  scheduleEndingHit(time) {
    const headBar = this.chorusOrder[0] ?? 0;
    const firstChord = this.getChordAt(headBar, 0);
    if (firstChord?.parsed) {
      const parsed = firstChord.parsed;
      const rootMidi = parsed.bassPc >= 4 ? 24 + parsed.bassPc : 36 + parsed.bassPc;
      const voicing = getRootlessVoicingMidi(parsed, this.lastVoicingCenter);
      if (!this.mutes.bass) this.triggerBass(time, rootMidi, 2.4, 0.92);
      if (!this.mutes.piano) this.triggerPianoChord(time, voicing, 2.4, 0.72, true);
      if (!this.mutes.guitar) this.triggerGuitarChord(time, voicing, 2.2, 0.65, true);
    }
    if (!this.mutes.drums) {
      this.playKick(time, 0.45);
      this.playCrash(time, 0.42);
    }
  }

  queueUiCallback(audioTime, payload) {
    if (!this.onBeat || !this.ctx) return;
    const delayMs = Math.max(0, (audioTime - this.ctx.currentTime) * 1000);
    setTimeout(() => {
      if (this.isPlaying && this.onBeat) {
        this.onBeat(payload);
      }
    }, delayMs);
  }

  advanceBeat() {
    const timeSig = this.getTimeSig();
    this.nextBeatTime += this.getBeatDuration();

    if (this.inCountIn) {
      this.countInBeat++;
      if (this.countInBeat >= timeSig) {
        this.inCountIn = false;
        this.countInBeat = 0;
      }
      return;
    }

    this.currentBeat++;
    if (this.currentBeat >= timeSig) {
      this.currentBeat = 0;
      this.silentBarCounter++;

      if (this.loopEnabled) {
        this.currentBar++;
        if (this.currentBar > this.loopEnd) {
          this.currentBar = this.loopStart;
          this.chorusCount++;
          this.handleChorusWrap();
        }
      } else {
        this.orderPos++;
        if (this.orderPos >= this.playOrder.length) {
          if (this.inIntro) {
            // Finished the Intro! Flow seamlessly into Chorus 1 (main form) — Intro will NEVER repeat!
            this.inIntro = false;
            this.playOrder = this.chorusOrder;
            this.orderPos = 0;
            this.currentBar = this.playOrder[0] ?? 0;
            return;
          }

          // Check if we reached the user's chosen number of choruses!
          if (this.maxChoruses > 0 && this.chorusCount >= this.maxChoruses) {
            const endTime = this.nextBeatTime;
            this.scheduleEndingHit(endTime);
            this.isPlaying = false;
            if (this.schedulerTimer) {
              clearInterval(this.schedulerTimer);
              this.schedulerTimer = null;
            }
            const stopDelay = Math.max(300, (endTime - this.ctx.currentTime) * 1000 + 2200);
            this.endingTimeout = setTimeout(() => {
              if (this.onStop) this.onStop();
            }, stopDelay);
            return;
          }
          this.orderPos = 0;
          this.chorusCount++;
          this.handleChorusWrap();
        }
        this.currentBar = this.playOrder[this.orderPos] ?? 0;
      }
    }
  }

  handleChorusWrap() {
    this.currentChorusLevel = this.resolveNextChorusLevel();
    if (
      this.tempoTrainer.enabled &&
      (this.chorusCount - 1) % this.tempoTrainer.everyChoruses === 0
    ) {
      this.tempo = Math.min(this.tempoTrainer.maxTempo, this.tempo + this.tempoTrainer.step);
    }
    if (this.autoTranspose.enabled) {
      this.transpose = (this.transpose + this.autoTranspose.step) % 12;
    }
  }

  // ==========================================================================
  // Instrument Pattern Generators (Respecting Active Style & Section Dynamics)
  // ==========================================================================

  scheduleMetronome(time, beat) {
    if (this.metroMode === 'off') return;
    const is68 = this.getTimeSig() === 6;
    if (this.metroMode === '2and4') {
      if (is68 && beat === 3) this.playWoodblock(time, 1250, 0.42);
      else if (!is68 && (beat === 1 || beat === 3)) this.playWoodblock(time, 1250, 0.42);
    } else if (this.metroMode === 'all') {
      const accent = beat === 0 || (is68 && beat === 3);
      this.playWoodblock(time, accent ? 1500 : 980, accent ? 0.46 : 0.28);
    } else if (this.metroMode === 'beat1' && beat === 0) {
      this.playWoodblock(time, 1500, 0.48);
    }
  }

  scheduleBass(time, beat, beatDur, timeSig, parsed, nextRootPc, mctx) {
    if (this.mutes.bass) return;
    const style = mctx.activeStyle;
    const e = mctx.energy;
    const bassPc = parsed.bassPc;
    const rootMidi = bassPc >= 4 ? 24 + bassPc : 36 + bassPc;
    const fifthMidi = rootMidi + 7 <= 47 ? rootMidi + 7 : rootMidi - 5;
    const bar = this.song.bars[this.currentBar];
    const twoChordsInBar = bar.chords.length >= 2;
    const intervals = parsed.quality.intervals;
    const third = intervals[1] ?? 4;
    const fifth = intervals[2] ?? 7;

    if (style === 'bossa' || style === 'samba') {
      const durMult = style === 'samba' ? 0.78 : 1.25;
      if (beat === 0) this.triggerBass(time, rootMidi, beatDur * durMult, 0.88 * e);
      else if (beat === 1) this.triggerBass(time + beatDur * 0.5, fifthMidi, beatDur * 0.45, 0.72 * e);
      else if (beat === 2) this.triggerBass(time, twoChordsInBar ? rootMidi : fifthMidi, beatDur * durMult, 0.84 * e);
      else if (beat === 3) {
        const approach = nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : rootMidi;
        this.triggerBass(time + beatDur * 0.5, approach, beatDur * 0.45, 0.72 * e);
      }
      return;
    }

    if (style === 'afro-cuban') {
      // AUTHENTIC CUBAN TUMBAO BASS (Anticipated on Beat 4 — never heavy on beat 1!)
      // Beat 1 only on very first bar of tune; thereafter: 2& (5th) -> 4 (Next bar's Root, rings across beat 1!)
      if (beat === 0 && this.currentBar === 0 && this.chorusCount === 1) {
        this.triggerBass(time, rootMidi, beatDur * 1.1, 0.86 * e);
      } else if (beat === 1) {
        const midNote = twoChordsInBar ? rootMidi : fifthMidi;
        this.triggerBass(time + beatDur * 0.5, midNote, beatDur * 1.15, 0.84 * e);
      } else if (beat === 2 && twoChordsInBar) {
        this.triggerBass(time, rootMidi, beatDur * 0.85, 0.84 * e);
      } else if (beat === 3) {
        const nextMidi = nextRootPc !== null ? (nextRootPc >= 4 ? 24 + nextRootPc : 36 + nextRootPc) : rootMidi;
        this.triggerBass(time, nextMidi, beatDur * 1.45, 0.90 * e);
      }
      return;
    }

    if (style === 'soul-6-8') {
      // Deep 6/8 Soul / Motown / Gospel-Jazz bass (1-2-3, 4-5-6)
      if (beat === 0) {
        this.triggerBass(time, rootMidi, beatDur * 1.95, 0.92 * e);
      } else if (beat === 2) {
        const pickup = twoChordsInBar ? rootMidi + third : fifthMidi;
        this.triggerBass(time, pickup, beatDur * 0.92, 0.74 * e);
      } else if (beat === 3) {
        const note = twoChordsInBar ? rootMidi : fifthMidi;
        this.triggerBass(time, note, beatDur * 1.9, 0.86 * e);
      } else if (beat === 5) {
        const approach = nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : rootMidi + third;
        this.triggerBass(time, approach, beatDur * 0.92, 0.78 * e);
      }
      return;
    }

    if (style === 'funk-jazz') {
      if (beat === 0) {
        this.triggerBass(time, rootMidi, beatDur * 0.65, 0.90 * e);
        this.triggerBass(time + beatDur * 0.75, rootMidi + 12, beatDur * 0.25, 0.68 * e);
      } else if (beat === 1) {
        this.triggerBass(time + beatDur * 0.5, fifthMidi, beatDur * 0.45, 0.76 * e);
      } else if (beat === 2) {
        this.triggerBass(time, twoChordsInBar ? rootMidi : rootMidi + third, beatDur * 0.6, 0.84 * e);
      } else if (beat === 3) {
        const approach = nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : fifthMidi;
        this.triggerBass(time + beatDur * 0.5, approach, beatDur * 0.45, 0.76 * e);
      }
      return;
    }

    if (style === 'ballad' || style === 'two-feel' || mctx.bassMode === 'two-feel') {
      if (beat === 0) {
        this.triggerBass(time, rootMidi, beatDur * 1.85, 0.84 * e);
      } else if (beat === 2) {
        const note = twoChordsInBar
          ? rootMidi
          : (nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : fifthMidi);
        this.triggerBass(time, note, beatDur * 1.85, 0.78 * e);
      }
      return;
    }

    if (style === 'even-8ths') {
      if (beat === 0) this.triggerBass(time, rootMidi, beatDur * 1.35, 0.85 * e);
      else if (beat === 1) this.triggerBass(time + beatDur * 0.5, fifthMidi, beatDur * 0.9, 0.72 * e);
      else if (beat === 2 && twoChordsInBar) this.triggerBass(time, rootMidi, beatDur * 1.4, 0.82 * e);
      else if (beat === 3) {
        const approach = nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : rootMidi + third;
        this.triggerBass(time, approach, beatDur * 0.9, 0.75 * e);
      }
      return;
    }

    if (style === 'jazz-5-4') {
      // Classic 5/4 Jazz Bass (Take Five 3+2): Root on 1, 5th on 3, Root/3rd on 4, approach on 5
      if (beat === 0) this.triggerBass(time, rootMidi, beatDur * 1.4, 0.90 * e);
      else if (beat === 2) this.triggerBass(time, fifthMidi, beatDur * 0.95, 0.80 * e);
      else if (beat === 3) this.triggerBass(time, twoChordsInBar ? rootMidi : (rootMidi + third), beatDur * 0.95, 0.84 * e);
      else if (beat === 4) {
        const app = nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : fifthMidi;
        this.triggerBass(time, app, beatDur * 0.9, 0.78 * e);
      }
      return;
    }

    if (style === 'jazz-7-8') {
      // Modern 7/8 Jazz Bass (2+2+3): Root on 1, 5th on 3, 3rd on 5, approach on 7
      if (beat === 0) this.triggerBass(time, rootMidi, beatDur * 1.85, 0.90 * e);
      else if (beat === 2) this.triggerBass(time, fifthMidi, beatDur * 1.8, 0.82 * e);
      else if (beat === 4) this.triggerBass(time, twoChordsInBar ? rootMidi : (rootMidi + third), beatDur * 1.8, 0.84 * e);
      else if (beat === 6) {
        const app = nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : fifthMidi;
        this.triggerBass(time, app, beatDur * 0.9, 0.78 * e);
      }
      return;
    }

    if (style === 'jazz-waltz') {
      let midi = rootMidi;
      if (beat === 0) midi = rootMidi;
      else if (beat === 1) midi = rootMidi + third;
      else midi = nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : fifthMidi;
      while (midi > 47) midi -= 12;
      while (midi < 28) midi += 12;
      this.triggerBass(time, midi, beatDur * 0.92, (beat === 0 ? 0.88 : 0.76) * e);
      return;
    }

    // WALKING BASS (Swing / Up-Swing / Dynamic Walking) — 5 Organic Contours + Ray Brown Ghost Plucks!
    const scaleInts = parsed.quality.scaleIntervals || [0, 2, 4, 5, 7, 9, 11];
    const second = scaleInts[1] ?? 2;
    const sixth = scaleInts[5] ?? 9;
    const seventh = intervals[3] ?? (scaleInts[6] ?? 10);
    const contour = this.barPlan.bassContour;
    const swingOff = beatDur * this.swingRatio;

    let midi = rootMidi;
    if (twoChordsInBar) {
      const half = Math.floor(timeSig / 2);
      const localBeat = beat % half;
      midi = localBeat === 0
        ? rootMidi
        : (nextRootPc !== null ? this.nearestApproach(rootMidi, nextRootPc) : rootMidi + fifth);
    } else {
      if (beat === 0) {
        midi = rootMidi;
      } else if (beat === 1) {
        if (contour === 0) midi = rootMidi + third;               // Chordal: 1 -> 3 -> 5
        else if (contour === 1) midi = rootMidi + second;         // Stepwise up: 1 -> 2 -> 3
        else if (contour === 2) midi = rootMidi - (12 - seventh); // Stepwise down: 1 -> b7 -> 6
        else if (contour === 3) midi = rootMidi + fifth;          // Arpeggio: 1 -> 5 -> 3
        else midi = rootMidi + third;                             // Enclosure: 1 -> 3 -> 4/b5
      } else if (beat === 2) {
        if (contour === 0) midi = rootMidi + fifth;
        else if (contour === 1) midi = rootMidi + third;
        else if (contour === 2) midi = rootMidi - (12 - sixth);
        else if (contour === 3) midi = rootMidi + (Math.random() < 0.5 ? third : 12);
        else midi = rootMidi + (scaleInts[3] ?? 5);
      } else {
        midi = nextRootPc !== null ? this.nearestApproach(this.lastBassMidi, nextRootPc) : rootMidi + fifth;
      }
    }

    while (midi > 47) midi -= 12;
    while (midi < 28) midi += 12;
    this.lastBassMidi = midi;

    // Real bassist micro-pocket (lays 4–9ms relaxed behind the ride)
    const pocket = 0.004 + Math.random() * 0.006;
    const vel = (beat === 0 ? 0.90 : beat === 2 ? 0.82 : 0.75) * e;
    this.triggerBass(time + pocket, midi, beatDur * 0.94, vel);

    // Ray Brown / Paul Chambers muted "skip-note" ghost pluck right before beat 1 or beat 3!
    if (this.barPlan.bassGhost && (beat === 1 || beat === 3)) {
      this.triggerBass(time + swingOff + pocket, midi, beatDur * 0.22, vel * 0.42);
    }
  }

  nearestApproach(fromMidi, targetPc) {
    let bestTarget = 36 + targetPc;
    let bestDist = 99;
    for (const oct of [24, 36, 48]) {
      const cand = oct + targetPc;
      const d = Math.abs(cand - fromMidi);
      if (d < bestDist && cand >= 28 && cand <= 48) {
        bestDist = d;
        bestTarget = cand;
      }
    }
    return fromMidi < bestTarget ? bestTarget - 1 : bestTarget + 1;
  }

  schedulePiano(time, beat, beatDur, timeSig, parsed, mctx) {
    if (this.mutes.piano) return;
    const style = mctx.activeStyle;
    const e = mctx.energy;
    const voicing = getRootlessVoicingMidi(parsed, this.lastVoicingCenter);
    if (!voicing.length) return;
    this.lastVoicingCenter = voicing.reduce((a, b) => a + b, 0) / voicing.length;

    const bar = this.song.bars[this.currentBar];
    const twoChords = bar.chords.length >= 2;
    const swingOffset = beatDur * this.swingRatio;

    if (style === 'bossa' || style === 'samba') {
      if (beat === 0) this.triggerPianoChord(time, voicing, beatDur * 0.95, 0.60 * e);
      else if (beat === 1) this.triggerPianoChord(time + beatDur * 0.5, voicing, beatDur * 0.65, 0.50 * e);
      else if (beat === 2 && twoChords) this.triggerPianoChord(time, voicing, beatDur * 0.95, 0.56 * e);
      else if (beat === 3) this.triggerPianoChord(time, voicing, beatDur * 0.5, 0.46 * e);
      return;
    }

    if (style === 'afro-cuban') {
      // AUTHENTIC CUBAN PIANO MONTUNO (Broken thumb-vs-upper-voicing guajeo!)
      const low = [voicing[0]];
      const upper = voicing.length > 1 ? voicing.slice(1) : voicing;
      if (beat === 0) {
        this.triggerPianoChord(time, low, beatDur * 0.42, 0.56 * e, false);
        this.triggerPianoChord(time + beatDur * 0.5, upper, beatDur * 0.72, 0.58 * e, false);
      } else if (beat === 1) {
        this.triggerPianoChord(time + beatDur * 0.5, low, beatDur * 0.42, 0.52 * e, false);
      } else if (beat === 2) {
        this.triggerPianoChord(time, upper, beatDur * 0.45, 0.56 * e, false);
        this.triggerPianoChord(time + beatDur * 0.5, low, beatDur * 0.42, 0.50 * e, false);
      } else {
        this.triggerPianoChord(time + beatDur * 0.5, upper, beatDur * 0.65, 0.58 * e, false);
      }
      return;
    }

    if (style === 'soul-6-8') {
      // Lush 6/8 Soul / Gospel-Jazz rolled voicings (1-2-3, 4-5-6)
      if (beat === 0) {
        this.triggerPianoChord(time, voicing, beatDur * 2.6, 0.62 * e, true);
      } else if (beat === 2) {
        this.triggerPianoChord(time, voicing, beatDur * 0.85, 0.46 * e, false);
      } else if (beat === 3) {
        this.triggerPianoChord(time, voicing, beatDur * (twoChords ? 2.5 : 2.1), 0.58 * e, true);
      } else if (beat === 5 && mctx.drumLevel >= 2) {
        this.triggerPianoChord(time, voicing, beatDur * 0.8, 0.48 * e, false);
      }
      return;
    }

    if (style === 'funk-jazz') {
      if (beat === 0) this.triggerPianoChord(time, voicing, beatDur * 0.45, 0.62 * e);
      else if (beat === 1) this.triggerPianoChord(time + beatDur * 0.75, voicing, beatDur * 0.35, 0.52 * e);
      else if (beat === 2) this.triggerPianoChord(time + beatDur * 0.5, voicing, beatDur * 0.55, 0.56 * e);
      return;
    }

    if (style === 'ballad') {
      if (beat === 0 || (twoChords && beat === Math.floor(timeSig / 2))) {
        this.triggerPianoChord(time, voicing, beatDur * (twoChords ? 1.9 : 3.6), 0.54 * e, true);
      }
      return;
    }

    if (style === 'even-8ths') {
      if (beat === 0) this.triggerPianoChord(time, voicing, beatDur * 1.4, 0.55 * e, true);
      else if (beat === 1) this.triggerPianoChord(time + beatDur * 0.5, voicing, beatDur * 1.2, 0.46 * e);
      else if (beat === 2 && twoChords) this.triggerPianoChord(time, voicing, beatDur * 1.5, 0.52 * e);
      return;
    }

    if (style === 'jazz-5-4') {
      // Classic Dave Brubeck / Take Five 3+2 Piano Comping (1, 2&, 4)
      if (beat === 0) this.triggerPianoChord(time, voicing, beatDur * 1.35, 0.58 * e, false);
      else if (beat === 1) this.triggerPianoChord(time + swingOffset, voicing, beatDur * 0.9, 0.48 * e, false);
      else if (beat === 3) this.triggerPianoChord(time, voicing, beatDur * 1.4, 0.56 * e, false);
      return;
    }

    if (style === 'jazz-7-8') {
      // Modern 7/8 (2+2+3) Piano Comping (1, 3, 5)
      if (beat === 0) this.triggerPianoChord(time, voicing, beatDur * 1.7, 0.56 * e, true);
      else if (beat === 2) this.triggerPianoChord(time, voicing, beatDur * 1.6, 0.48 * e, false);
      else if (beat === 4) this.triggerPianoChord(time, voicing, beatDur * 2.2, 0.54 * e, true);
      return;
    }

    if (style === 'jazz-waltz') {
      if (beat === 0) this.triggerPianoChord(time, voicing, beatDur * 1.1, 0.56 * e);
      else if (beat === 1) this.triggerPianoChord(time + swingOffset, voicing, beatDur * 0.9, 0.45 * e);
      return;
    }

    if (style === 'up-swing') {
      if (beat === 0) this.triggerPianoChord(time, voicing, beatDur * 0.5, 0.54 * e);
      else if (beat === 2 && twoChords) this.triggerPianoChord(time, voicing, beatDur * 0.5, 0.50 * e);
      else if (beat === 1 && Math.random() < 0.65) this.triggerPianoChord(time + swingOffset, voicing, beatDur * 0.6, 0.46 * e);
      return;
    }

    // SWING & TWO-FEEL COMPING — 6 Organic Jazz Comping Patterns!
    const pPat = this.barPlan.pianoPattern;
    const useShell = mctx.drumLevel === 1 ? voicing.slice(0, 3) : voicing;

    if (twoChords) {
      if (beat === 0 || beat === Math.floor(timeSig / 2)) {
        const push = (pPat % 2 === 1 && beat > 0) ? -beatDur * (1 - this.swingRatio) : 0;
        this.triggerPianoChord(Math.max(time, time + push), useShell, beatDur * 1.15, 0.55 * e, pPat === 2);
      }
      return;
    }

    if (pPat === 0) {
      // Pattern 0: Classic Charleston (1, 2&)
      if (beat === 0) this.triggerPianoChord(time, useShell, beatDur * 0.82, 0.56 * e);
      else if (beat === 1) this.triggerPianoChord(time + swingOffset, useShell, beatDur * 1.2, 0.52 * e);
    } else if (pPat === 1) {
      // Pattern 1: Wynton Kelly anticipation (1&, 3, 4&)
      if (beat === 0) this.triggerPianoChord(time + swingOffset, useShell, beatDur * 0.75, 0.52 * e);
      else if (beat === 2) this.triggerPianoChord(time, useShell, beatDur * 0.85, 0.54 * e);
      else if (beat === 3) this.triggerPianoChord(time + swingOffset, useShell, beatDur * 0.55, 0.44 * e);
    } else if (pPat === 2) {
      // Pattern 2: Bill Evans spacious rolled voicings (1 sustained, gentle 3&)
      if (beat === 0) this.triggerPianoChord(time, useShell, beatDur * 2.1, 0.52 * e, true);
      else if (beat === 2) this.triggerPianoChord(time + swingOffset, useShell, beatDur * 1.1, 0.44 * e, true);
    } else if (pPat === 3) {
      // Pattern 3: Syncopated Bebop (leaving beat 1 open! 2&, 4&)
      if (beat === 1) this.triggerPianoChord(time + swingOffset, useShell, beatDur * 0.95, 0.54 * e);
      else if (beat === 3) this.triggerPianoChord(time + swingOffset, useShell, beatDur * 0.65, 0.48 * e);
    } else if (pPat === 4) {
      // Pattern 4: Dotted-quarter push (1, 2&, 4)
      if (beat === 0) this.triggerPianoChord(time, useShell, beatDur * 0.7, 0.56 * e);
      else if (beat === 1) this.triggerPianoChord(time + swingOffset, useShell, beatDur * 0.75, 0.50 * e);
      else if (beat === 3) this.triggerPianoChord(time, useShell, beatDur * 0.65, 0.46 * e);
    } else {
      // Pattern 5: Conversational sparse comping (lets the soloist breathe!)
      if (beat === 1) this.triggerPianoChord(time, useShell, beatDur * 1.35, 0.48 * e, true);
      else if (beat === 3 && Math.random() < 0.5) this.triggerPianoChord(time + swingOffset, useShell, beatDur * 0.5, 0.40 * e);
    }
  }

  /**
   * Build authentic open/shell guitar voicing (3-note Freddie Green / Drop-2 spread on strings D-G-B-E)
   * instead of tight piano clusters!
   */
  getGuitarShellVoicing(parsed) {
    const root = 48 + parsed.rootPc; // C3..B3 range
    const [g3, g7] = parsed.quality.guideTones; // 3rd and 7th intervals
    // Classic jazz guitar 3-note shell: Root (or 5th) + 7th + 3rd (spread across an octave+, warm & clear!)
    let n1 = root;
    while (n1 > 55) n1 -= 12; // keep low string E2(40)..G3(55)
    let n2 = n1 + g7;
    if (n2 - n1 < 7) n2 += 12;
    let n3 = n1 + g3 + 12; // 10th above root!
    // Keep in sweet guitar comping register (45..69)
    while (n3 > 71) { n1 -= 12; n2 -= 12; n3 -= 12; }
    while (n1 < 43) { n1 += 12; n2 += 12; n3 += 12; }
    return [n1, n2, n3].sort((a, b) => a - b);
  }

  /**
   * Jazz Guitar Comping (Open Guitar Shell Voicings — warm & natural!)
   */
  scheduleGuitar(time, beat, beatDur, timeSig, parsed, mctx) {
    if (this.mutes.guitar) return;
    const style = mctx.activeStyle;
    const e = mctx.energy;
    const gVoicing = this.getGuitarShellVoicing(parsed);
    if (!gVoicing.length) return;
    const bar = this.song.bars[this.currentBar];
    const twoChords = bar.chords.length >= 2;

    if (style === 'bossa' || style === 'samba') {
      // Authentic 2-bar João Gilberto Bossa / Samba guitar comping!
      const isOddBar = this.currentBar % 2 === 1;
      if (!isOddBar) {
        if (beat === 0) this.triggerGuitarChord(time, gVoicing, beatDur * 0.78, 0.76 * e, true);
        else if (beat === 1) this.triggerGuitarChord(time + beatDur * 0.5, gVoicing, beatDur * 0.65, 0.68 * e, true);
        else if (beat === 3) this.triggerGuitarChord(time, gVoicing, beatDur * 0.55, 0.70 * e, true);
      } else {
        if (beat === 0) this.triggerGuitarChord(time + beatDur * 0.5, gVoicing, beatDur * 0.65, 0.70 * e, true);
        else if (beat === 2) this.triggerGuitarChord(time, gVoicing, beatDur * 0.72, 0.74 * e, true);
        else if (beat === 3) this.triggerGuitarChord(time + beatDur * 0.5, gVoicing, beatDur * 0.45, 0.65 * e);
      }
      return;
    }

    if (style === 'ballad') {
      if (beat === 0 || (twoChords && beat === Math.floor(timeSig / 2))) {
        this.triggerGuitarChord(time, gVoicing, beatDur * 2.4, 0.68 * e, true);
      }
      return;
    }

    if (style === 'soul-6-8') {
      if (beat === 0) {
        this.triggerGuitarChord(time, gVoicing, beatDur * 1.8, 0.72 * e, true);
      } else if (beat === 1 || beat === 2) {
        const noteIdx = beat === 1 ? 1 : Math.min(2, gVoicing.length - 1);
        this.triggerGuitarChord(time, [gVoicing[noteIdx]], beatDur * 0.85, 0.60 * e, false);
      } else if (beat === 3) {
        this.triggerGuitarChord(time, gVoicing, beatDur * 1.5, 0.76 * e, true);
      } else if (beat === 4 || beat === 5) {
        const noteIdx = beat === 4 ? Math.min(2, gVoicing.length - 1) : 0;
        this.triggerGuitarChord(time, [gVoicing[noteIdx]], beatDur * 0.8, 0.58 * e, false);
      }
      return;
    }

    if (style === 'funk-jazz' || style === 'afro-cuban') {
      if (beat === 0) this.triggerGuitarChord(time, gVoicing, beatDur * 0.35, 0.76 * e);
      else if (beat === 1) this.triggerGuitarChord(time + beatDur * 0.5, gVoicing, beatDur * 0.35, 0.68 * e);
      else if (beat === 3) this.triggerGuitarChord(time, gVoicing, beatDur * 0.35, 0.70 * e);
      return;
    }

    // SWING / TWO-FEEL / WALTZ: Alternates between warm Freddie Green & Jim Hall syncopated comping!
    const swingOff = beatDur * this.swingRatio;
    if (this.barPlan.guitarMode === 1 && !twoChords) {
      if (beat === 0) this.triggerGuitarChord(time, gVoicing, beatDur * 0.85, 0.70 * e, true);
      else if (beat === 1) this.triggerGuitarChord(time + swingOff, gVoicing, beatDur * 0.95, 0.66 * e, true);
      else if (beat === 3 && Math.random() < 0.55) this.triggerGuitarChord(time + swingOff, gVoicing, beatDur * 0.45, 0.60 * e, false);
    } else {
      const vel = (beat === 1 || beat === 3 ? 0.74 : 0.60) * e;
      this.triggerGuitarChord(time, gVoicing, beatDur * 0.42, vel, true);
    }
  }

  scheduleDrums(time, beat, beatDur, timeSig, mctx) {
    if (this.mutes.drums) return;
    const style = mctx.activeStyle;
    const e = mctx.energy;
    const lvl = mctx.drumLevel; // 1=Soft, 2=Medium, 3=Intense, 4=Climax
    const swingOff = beatDur * this.swingRatio;
    const useBrushes =
      this.drumStickMode === 'brushes' ||
      style === 'ballad' ||
      (this.drumStickMode === 'auto' && lvl === 1 && (style === 'swing' || style === 'two-feel' || style === 'jazz-waltz'));

    const isFillBeat = !useBrushes && (
      (mctx.isChorusEnd && lvl >= 2 && beat === timeSig - 1) ||
      (mctx.isPhraseEnd && lvl >= 3 && beat === timeSig - 1)
    );

    // 3 Varied Jazz/Latin Turnaround Fills on the last beat of a chorus or 8-bar phrase (sticks only)
    if (isFillBeat) {
      const sub = style === 'bossa' || style === 'samba' || style === 'funk-jazz' || style === 'even-8ths' || style === 'cumbia' || style === 'merengue'
        ? beatDur * 0.5
        : swingOff;
      const ft = this.barPlan.fillType;
      if (ft === 0) {
        // Fill 1: Classic Snare -> Tom -> Snare+Kick triplet roll
        this.playSnare(time, 0.42 * e);
        this.playTom(time + sub * 0.55, 0.44 * e);
        this.playSnare(time + sub, 0.50 * e);
        if (lvl >= 3) this.playKick(time + sub, 0.44 * e);
      } else if (ft === 1) {
        // Fill 2: Syncopated Snare & Kick jazz call-and-response
        this.playSnare(time, 0.48 * e);
        this.playKick(time + sub * 0.65, 0.46 * e);
        this.playTom(time + sub, 0.44 * e);
      } else {
        // Fill 3: Open Hi-Hat sizzle + crisp snare pickup
        this.playOpenHiHat(time, 0.34 * e);
        this.playSnare(time + sub * 0.5, 0.38 * e);
        this.playSnare(time + sub, 0.52 * e);
      }
      return;
    }

    if (style === 'bossa') {
      // Pure Bossa Nova: hi-hat/shaker + surdo kick + cross-stick clave (no random ride)
      this.playHiHat(time, (lvl === 1 ? 0.14 : 0.24) * e);
      if (lvl >= 2) this.playHiHat(time + beatDur * 0.5, 0.15 * e);
      if (lvl >= 3 && beat === 3) this.playOpenHiHat(time + beatDur * 0.5, 0.18 * e);
      if (beat === 0 || beat === 2) this.playKick(time, 0.46 * e);
      if (beat === 1 || beat === 3) this.playKick(time + beatDur * 0.5, 0.30 * e);
      const isOddBar = this.currentBar % 2 === 1;
      if (!isOddBar && beat === 0) this.playRimshot(time, 0.38 * e);
      if (!isOddBar && beat === 1) this.playRimshot(time + beatDur * 0.5, 0.36 * e);
      if (!isOddBar && beat === 3) this.playRimshot(time, 0.36 * e);
      if (isOddBar && beat === 0) this.playRimshot(time + beatDur * 0.5, 0.36 * e);
      if (isOddBar && beat === 2) this.playRimshot(time, 0.38 * e);
      return;
    }

    if (style === 'samba') {
      // Pure Jazz Samba: crisp hi-hat/shaker + surdo + rimshot (no random ride)
      this.playHiHat(time, 0.24 * e);
      this.playHiHat(time + beatDur * 0.5, 0.20 * e);
      if (lvl >= 2) this.playHiHat(time + beatDur * 0.75, 0.14 * e);
      if (beat === 0 || beat === 2) this.playKick(time, 0.52 * e);
      if (beat === 1 || beat === 3) {
        this.playKick(time + beatDur * 0.75, 0.38 * e);
        this.playRimshot(time + beatDur * 0.5, 0.34 * e);
      }
      if (beat === 0) this.playRimshot(time, 0.36 * e);
      if (lvl >= 3 && beat === 2) this.playSnare(time + beatDur * 0.5, 0.22 * e);
      return;
    }

    if (style === 'afro-cuban') {
      // AUTHENTIC AFRO-CUBAN / LATIN JAZZ:
      // 1. 2-bar 3-2 Son Clave on acoustic cross-stick (Bar 1: 1, 2&, 4 | Bar 2: 2, 3)
      // 2. Real Conga Tumbao: soft heel (1, 3), crisp Slap (2), two Open tones (4, 4&) -> "(t)-PA-(t)-DUM-DUM!"
      // 3. Tumbao Kick locked to bass (2&, 4) + Ride/Hi-hat cáscara feel
      if (useBrushes) {
        this.playBrushSwish(time, beatDur * 0.85, 0.16 * e);
      } else if (lvl >= 3) {
        // Ride bell / cáscara drive when Intense
        this.playRide(time, (beat === 0 || beat === 2 ? 0.34 : 0.26) * e);
        if (beat === 0 || beat === 1 || beat === 2) this.playRide(time + beatDur * 0.5, 0.20 * e);
      } else {
        this.playHiHat(time, 0.22 * e);
        if (lvl >= 2) this.playHiHat(time + beatDur * 0.5, 0.15 * e);
      }

      // Conga Tumbao (Martillo): heel(1), Slap(2), heel(3), Open(4), Open(4&)
      if (beat === 0 || beat === 2) {
        this.playCongaHi(time, 0.24 * e);
      } else if (beat === 1) {
        this.playHandSlap(time, 0.56 * e);                      // PA! (Conga slap on 2)
        this.playKick(time + beatDur * 0.5, 0.42 * e);          // Kick locked to bass tumbao (2&)
      } else {
        this.playCongaLow(time, 0.62 * e);                      // DUM (Open conga on 4)
        this.playCongaLow(time + beatDur * 0.5, 0.56 * e);      // DUM (Open conga on 4&)
        this.playKick(time, 0.46 * e);                          // Kick locked to bass tumbao (4)
      }

      // 3-2 Son Clave on acoustic cross-stick
      const isOdd = this.currentBar % 2 === 1;
      if (!isOdd) {
        if (beat === 0) this.playRimshot(time, 0.44 * e);
        if (beat === 1) this.playRimshot(time + beatDur * 0.5, 0.44 * e);
        if (beat === 3) this.playRimshot(time, 0.42 * e);
      } else {
        if (beat === 1) this.playRimshot(time, 0.44 * e);
        if (beat === 2) this.playRimshot(time, 0.44 * e);
      }
      return;
    }

    if (style === 'soul-6-8') {
      // Authentic 6/8 Soul / Slow Jam / Gospel-Jazz groove (ONE-two-three, FOUR-five-six)
      if (useBrushes) {
        this.playBrushSwish(time, beatDur * 0.9, (beat === 0 || beat === 3 ? 0.24 : 0.14) * e);
        if (beat === 3) this.playSnare(time, 0.36 * e);
        if (beat === 0) this.playKick(time, 0.44 * e);
        if (beat === 2 || beat === 5) this.playKick(time, 0.24 * e);
        return;
      }

      // Hi-hat (or Ride on Intense) driving all 6 eighth notes
      if (lvl >= 3) {
        this.playRide(time, (beat === 0 || beat === 3 ? 0.40 : 0.24) * e);
        if (beat === 5) this.playOpenHiHat(time, 0.24 * e);
      } else {
        this.playHiHat(time, (beat === 0 || beat === 3 ? 0.34 : 0.20) * e);
        if (lvl === 2 && beat === 5) this.playOpenHiHat(time, 0.18 * e);
      }

      // Soulful Kick: deep on 1, pickup on 3 and 6
      if (beat === 0) this.playKick(time, 0.68 * e);
      if (beat === 2 && lvl >= 2) this.playKick(time, 0.42 * e);
      if (beat === 5) this.playKick(time, 0.46 * e);

      // Signature Soul Backbeat: UNMISTAKABLE Snare on Beat 4 (index 3) at all levels!
      if (beat === 3) {
        this.playSnare(time, (lvl === 1 ? 0.46 : 0.72) * e);
      }
      // Subtle ghost snare on beat 5 (index 4) when Medium/Intense
      if (lvl >= 2 && beat === 4) {
        this.playSnare(time, 0.18 * e);
      }
      return;
    }

    if (style === 'funk-jazz') {
      // Tight pocket Jazz-Funk: crisp 8th hi-hat + PUNCHY SNARE ON 2 & 4 ALWAYS!
      this.playHiHat(time, 0.32 * e);
      this.playHiHat(time + beatDur * 0.5, 0.20 * e);
      if (lvl >= 2 && beat === 3) this.playOpenHiHat(time + beatDur * 0.5, 0.24 * e);
      if (beat === 0) this.playKick(time, 0.68 * e);
      if (beat === 1 || beat === 3) {
        this.playSnare(time, (lvl === 1 ? 0.48 : 0.72) * e);
      }
      if (beat === 2) {
        this.playKick(time, 0.50 * e);
        if (lvl >= 2) this.playKick(time + beatDur * 0.5, 0.56 * e);
      }
      if (lvl >= 2 && beat === 1) this.playSnare(time + beatDur * 0.75, 0.22 * e);
      return;
    }

    if (style === 'even-8ths') {
      if (useBrushes) {
        this.playBrushSwish(time, beatDur * 0.9, 0.18 * e);
      } else {
        this.playRide(time, 0.34 * e);
        if (lvl >= 2) this.playRide(time + beatDur * 0.5, 0.22 * e);
      }
      if (beat === 0) this.playKick(time, 0.44 * e);
      if (beat === 1) this.playSnare(time + beatDur * 0.5, 0.40 * e);
      if (beat === 2) this.playKick(time + beatDur * 0.5, 0.40 * e);
      if (beat === 3) this.playSnare(time, (lvl === 1 ? 0.36 : 0.52) * e);
      return;
    }

    if (style === 'ballad') {
      // PURE BRUSHES ONLY — ZERO RIDE EVER
      this.playBrushSwish(time, beatDur * 0.95, (beat === 1 || beat === 3 ? 0.22 : 0.13) * e);
      if (beat === 1 || beat === 3) {
        this.playHiHat(time, 0.14 * e);
        if (lvl >= 2) this.playBrushTap(time + swingOff, 0.14 * e);
      }
      if (beat === 0) this.playKick(time, 0.12 * e);
      return;
    }

    if (style === 'jazz-5-4') {
      // Classic Joe Morello 5/4 Jazz Ride (3+2: 1, 2, 2&, 3, 4, 4&, 5) + Hi-Hat on 2 & 5 + Snare on 4
      if (useBrushes) {
        this.playBrushSwish(time, beatDur * 0.9, (beat === 0 || beat === 3 ? 0.22 : 0.13) * e);
      } else {
        this.playRide(time, (beat === 0 || beat === 3 ? 0.42 : 0.30) * e);
        if (beat === 1 || beat === 3) this.playRide(time + swingOff, 0.26 * e);
      }
      if (beat === 1 || beat === 4) this.playHiHat(time, 0.32 * e);
      if (beat === 0) this.playKick(time, 0.32 * e);
      if (beat === 3) this.playSnare(time, (lvl === 1 ? 0.32 : 0.46) * e);
      return;
    }

    if (style === 'jazz-7-8') {
      // Modern 7/8 Jazz Groove (2+2+3): Ride/HH on 1..7 accenting 1, 3, 5 + Kick on 1 & 5 + Snare on 3 & 6
      const accent = beat === 0 || beat === 2 || beat === 4;
      if (useBrushes) {
        this.playBrushSwish(time, beatDur * 0.85, (accent ? 0.22 : 0.12) * e);
      } else {
        this.playRide(time, (accent ? 0.40 : 0.24) * e);
      }
      if (beat === 0 || beat === 4) this.playKick(time, 0.46 * e);
      if (beat === 2 || beat === 5) this.playSnare(time, (lvl === 1 ? 0.34 : 0.48) * e);
      if (beat === 3 || beat === 6) this.playHiHat(time, 0.28 * e);
      return;
    }

    if (style === 'jazz-waltz') {
      if (useBrushes) {
        // Pure 3/4 Brushes — ZERO RIDE
        this.playBrushSwish(time, beatDur * 0.88, (beat === 0 ? 0.20 : 0.14) * e);
        if (beat === 0 || beat === 2) this.playBrushTap(time + swingOff, 0.13 * e);
      } else {
        this.playRide(time, (beat === 0 ? 0.44 : 0.32) * e);
        if (beat === 0 || beat === 2) this.playRide(time + swingOff, 0.28 * e);
      }
      if (beat === 1) this.playHiHat(time, 0.30 * e);
      if (beat === 0) this.playKick(time, 0.22 * e);
      if (!useBrushes && lvl >= 3 && beat === 2 && Math.random() < 0.45) {
        this.playSnare(time + swingOff, 0.24 * e);
      }
      return;
    }

    // SWING, UP-SWING & TWO-FEEL
    if (useBrushes) {
      // PURE JAZZ BRUSHES — ZERO RIDE CYMBAL!
      // Smooth stir on 1 & 3, crisp brush accent + swung tap on 2 & 4, gentle hi-hat on 2 & 4
      this.playBrushSwish(time, beatDur * 0.92, (beat === 1 || beat === 3 ? 0.24 : 0.14) * e);
      if (beat === 1 || beat === 3) {
        this.playBrushTap(time, 0.18 * e);
        this.playBrushTap(time + swingOff, 0.15 * e);
        this.playHiHat(time, 0.20 * e);
      }
      if (beat === 0) this.playKick(time, 0.12 * e);
      return;
    }

    // STICKS ON RIDE — 4 Organic Jazz Ride Variations + Conversational Snare/Kick Comping!
    const rPat = this.barPlan.ridePattern;
    const isRideSkipBeat =
      (rPat === 0 && (beat === 1 || beat === 3)) ||                       // Standard: 1, 2, 2&, 3, 4, 4&
      (rPat === 1 && (beat === 0 || beat === 1 || beat === 3)) ||         // Driving: 1, 1&, 2, 2&, 3, 4, 4&
      (rPat === 2 && beat === 3) ||                                       // Open Philly Joe pocket: 1, 2, 3, 4, 4&
      (rPat === 3 && (beat === 1 || beat === 2));                         // Anticipated: 1, 2, 2&, 3, 3&, 4

    const rideVelBase = (beat === 0 || beat === 2 ? 0.40 : 0.32) * e;
    this.playRide(time, rideVelBase);
    if (isRideSkipBeat) {
      this.playRide(time + swingOff, rideVelBase * 0.72);
    }
    if (beat === 1 || beat === 3) {
      this.playHiHat(time, (lvl >= 3 ? 0.44 : 0.36) * e);
    }
    if (beat === 0 || beat === 2) {
      this.playKick(time, (lvl >= 3 ? 0.28 : 0.22) * e);
    }

    // Conversational Snare & Kick Comping (humanized micro-timing!)
    if (lvl <= 2) {
      if (beat === 3 && Math.random() < 0.46) this.playSnare(time + swingOff, 0.34 * e);
      if (beat === 1 && Math.random() < 0.28) this.playSnare(time + swingOff, 0.28 * e);
    } else {
      if (beat === 1 && Math.random() < 0.50) this.playSnare(time + swingOff, 0.42 * e);
      if (beat === 2 && Math.random() < 0.36) this.playSnare(time, 0.36 * e);
      if (beat === 3 && Math.random() < 0.66) {
        this.playSnare(time + swingOff, 0.48 * e);
        if (Math.random() < 0.52) this.playKick(time + swingOff, 0.44 * e);
      }
    }
  }

  /**
   * Expressive Jazz Drum Solo generator for Trading Fours / Trading Eights!
   * Keeps hi-hat foot time on 2 & 4 so the soloist never loses the form while drums improvise!
   */
  scheduleDrumSoloBeat(time, beat, beatDur, timeSig, mctx) {
    if (this.mutes.drums) return;
    const e = Math.max(0.95, mctx.energy);
    const swingOff = beatDur * this.swingRatio;
    const span = this.tradingMode === '8s' ? 8 : 4;
    const barInSolo = (this.silentBarCounter % span) + 1; // 1..4 or 1..8
    const isFinalBar = barInSolo === span;

    // Keep crisp hi-hat foot chick on 2 & 4 so the soloist never loses the form!
    if (beat === 1 || beat === 3) {
      this.playHiHat(time, 0.36 * e);
    }

    // Conversational melodic drum solo phrases (builds intensity on the final bar before handing back!)
    const r = Math.random();
    if (beat === 0) {
      if (isFinalBar) {
        this.playSnare(time, 0.52 * e);
        this.playKick(time, 0.50 * e);
        this.playTom(time + swingOff, 0.48 * e);
      } else if (r < 0.5) {
        this.playSnare(time, 0.46 * e);
        this.playTom(time + swingOff, 0.42 * e);
      } else {
        this.playKick(time, 0.50 * e);
        this.playSnare(time + swingOff, 0.40 * e);
      }
    } else if (beat === 1) {
      if (isFinalBar || r < 0.6) {
        this.playSnare(time, 0.42 * e);
        this.playSnare(time + swingOff, 0.48 * e);
      } else {
        this.playTom(time + swingOff, 0.44 * e);
      }
    } else if (beat === 2) {
      if (isFinalBar) {
        this.playTom(time, 0.52 * e);
        this.playSnare(time + beatDur * 0.33, 0.48 * e);
        this.playTom(time + beatDur * 0.66, 0.52 * e);
      } else if (r < 0.55) {
        this.playTom(time, 0.46 * e);
        this.playKick(time + swingOff, 0.44 * e);
      } else {
        this.playRide(time, 0.44 * e);
        this.playSnare(time + swingOff, 0.46 * e);
      }
    } else {
      // Beat 4 (or last beat): triplet turnaround pickup (extra fiery on the last bar!)
      this.playSnare(time, (isFinalBar ? 0.52 : 0.42) * e);
      this.playTom(time + beatDur * 0.33, (isFinalBar ? 0.52 : 0.44) * e);
      this.playSnare(time + beatDur * 0.66, (isFinalBar ? 0.60 : 0.50) * e);
      this.playKick(time + beatDur * 0.66, (isFinalBar ? 0.56 : 0.44) * e);
    }
  }

  /**
   * Returns current sample-accurate transport position for Async Remote Jam recording
   */
  getTransportPosition() {
    if (!this.isPlaying || !this.lastBeatSnap || !this.ctx) return null;
    const s = this.lastBeatSnap;
    const elapsed = this.ctx.currentTime - s.time;
    const subBeat = Math.max(0, Math.min(0.98, elapsed / s.beatDur));
    return {
      ...s,
      subBeat,
      absBeat: s.absBeat + subBeat,
    };
  }

  /**
   * Plays a recorded remote musician's MIDI note synced to Web Audio time
   */
  playJamNote(instrument, time, midi, duration, velocity = 0.78) {
    this.ensureContext();
    const vel = Math.round(Math.min(127, Math.max(22, velocity * 112)));
    const dur = Math.max(0.14, duration);
    if (instrument === 'bass' && this.bassSampler) {
      this.bassSampler.start({ note: midi, time, duration: dur, velocity: vel });
    } else if (instrument === 'guitar' && this.guitarSampler) {
      this.guitarSampler.start({ note: midi, time, duration: dur, velocity: vel });
    } else if (this.pianoSampler) {
      this.pianoSampler.start({
        note: midi,
        time,
        duration: dur,
        velocity: vel,
        destination: this.livePianoGain || this.masterGain,
      });
    } else {
      this.playSynthPianoNote(time, midi, dur, velocity * 0.55, this.livePianoGain || this.masterGain);
    }
  }

  // ==========================================================================
  // Real Sampled Instrument Triggers (with Automatic Fallback)
  // ==========================================================================

  triggerBass(time, midi, duration, velocity = 0.85) {
    if (this.bassSampler) {
      this.bassSampler.start({
        note: midi,
        time,
        duration: Math.max(0.16, duration),
        velocity: Math.round(Math.min(127, Math.max(25, velocity * 118))),
      });
    } else {
      this.playSynthBass(time, midi, duration, velocity);
    }
  }

  triggerPianoChord(time, midiNotes, duration, velocity = 0.55, arpeggiate = false) {
    // Organic finger roll + subtle top-voice emphasis (like a real jazz pianist's hand!)
    midiNotes.forEach((midi, i) => {
      const fingerSpread = arpeggiate ? (i * 0.024 + Math.random() * 0.005) : (i * 0.007 + Math.random() * 0.004);
      const isTopVoice = i === midiNotes.length - 1;
      const voiceVel = velocity * (isTopVoice ? 1.08 : 0.94 + Math.random() * 0.08);
      if (this.pianoSampler) {
        this.pianoSampler.start({
          note: midi,
          time: time + fingerSpread,
          duration: Math.max(0.18, duration),
          velocity: Math.round(Math.min(127, Math.max(22, voiceVel * 96))),
        });
      } else {
        this.playSynthPianoNote(time + fingerSpread, midi, duration, voiceVel * 0.42, this.pianoGain);
      }
    });
  }

  triggerGuitarChord(time, midiNotes, duration, velocity = 0.7, strum = true) {
    midiNotes.forEach((midi, i) => {
      const offset = strum ? (i * 0.012 + Math.random() * 0.003) : (i * 0.004);
      if (this.guitarSampler) {
        this.guitarSampler.start({
          note: midi,
          time: time + offset,
          duration: Math.max(0.18, duration),
          velocity: Math.round(Math.min(96, Math.max(38, velocity * 88))),
        });
      } else {
        this.playSynthPianoNote(time + offset, midi, duration * 0.7, velocity * 0.35, this.guitarGain);
      }
    });
  }

  // ==========================================================================
  // Low-Latency Live MIDI / Piano Note-On, Note-Off & Sustain Pedal (CC64)
  // ==========================================================================

  liveNoteOn(midi, velocity = 0.72) {
    if (!this.midiMonitorEnabled) return;
    this.ensureContext();
    if (!this.samplesLoaded && !this.samplesLoading) {
      this.loadRealInstruments();
    }

    // Re-strike: cleanly stop any existing voice on this same pitch
    this.stopLiveVoice(midi);
    this.heldNotes.add(midi);
    this.sustainedNotes.delete(midi);

    if (this.pianoSampler) {
      // Omit fixed duration and use unique live stopId so Note-Off / Sustain Pedal controls release 100%!
      const stopId = `live-${midi}`;
      const stopFn = this.pianoSampler.start({
        note: midi,
        stopId,
        velocity: Math.round(Math.min(127, Math.max(20, velocity * 112))),
      });
      this.liveVoices.set(midi, { stopFn, stopId });
    } else {
      const stopFn = this.playLiveSynthNote(midi, velocity);
      this.liveVoices.set(midi, { stopFn, stopId: null });
    }
  }

  liveNoteOff(midi) {
    this.heldNotes.delete(midi);
    if (this.sustainDown) {
      // Keep ringing until sustain pedal (CC64) is released!
      this.sustainedNotes.add(midi);
      return;
    }
    this.stopLiveVoice(midi);
  }

  setSustainPedal(isDown) {
    const wasDown = this.sustainDown;
    this.sustainDown = Boolean(isDown);
    if (wasDown && !this.sustainDown) {
      // Pedal lifted: release all notes that are no longer physically held!
      for (const midi of this.sustainedNotes) {
        if (!this.heldNotes.has(midi)) {
          this.stopLiveVoice(midi);
        }
      }
      this.sustainedNotes.clear();
    }
  }

  stopLiveVoice(midi) {
    const voice = this.liveVoices.get(midi);
    if (!voice) return;
    const now = this.ctx ? this.ctx.currentTime : undefined;
    if (typeof voice.stopFn === 'function') {
      try { voice.stopFn(now); } catch { /* ignore */ }
    }
    if (voice.stopId && this.pianoSampler?.stop) {
      try { this.pianoSampler.stop(voice.stopId); } catch { /* ignore */ }
    }
    this.liveVoices.delete(midi);
  }

  releaseAllLiveNotes() {
    for (const midi of Array.from(this.liveVoices.keys())) {
      this.stopLiveVoice(midi);
    }
    this.heldNotes.clear();
    this.sustainedNotes.clear();
    this.sustainDown = false;
  }

  playLiveSynthNote(midi, velocity = 0.7) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const freq = midiToFreq(midi);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(velocity * 0.32, now + 0.006);
    env.gain.exponentialRampToValueAtTime(velocity * 0.14, now + 0.4);
    osc.connect(env);
    env.connect(this.livePianoGain || this.masterGain);
    osc.start(now);
    return () => {
      const t = ctx.currentTime;
      env.gain.cancelScheduledValues(t);
      env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      try { osc.stop(t + 0.09); } catch { /* ignore */ }
    };
  }

  playPreviewNote(midi, velocity = 0.7) {
    this.liveNoteOn(midi, velocity);
    setTimeout(() => this.liveNoteOff(midi), 650);
  }

  // ==========================================================================
  // Real Acoustic Drum Sample Players (Pearl Master Studio + Humanization)
  // ==========================================================================

  playDrumSample(bufferKey, time, volume = 0.4, pitchJitter = 0.015, pan = 0) {
    const buf = this.drumBuffers[bufferKey];
    if (!buf || !this.ctx) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 + (Math.random() - 0.5) * 2 * pitchJitter;

    const gain = this.ctx.createGain();
    const velJitter = 0.93 + Math.random() * 0.14;
    gain.gain.setValueAtTime(Math.min(1.2, Math.max(0.02, volume * velJitter)), time);

    src.connect(gain);
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(this.drumsGain);
    } else {
      gain.connect(this.drumsGain);
    }
    const jitter = bufferKey === 'kick' ? 0 : (Math.random() - 0.5) * 0.006;
    src.start(Math.max(this.ctx.currentTime, time + jitter));
    return true;
  }

  playRide(time, velocity = 0.36) {
    this.rideToggle = !this.rideToggle;
    const key = this.rideToggle ? 'ride1' : 'ride2';
    if (this.playDrumSample(key, time, velocity * 0.75, 0.016, 0.34)) return;
    this.playSynthHiHat(time, velocity * 0.5, 0.35);
  }

  playHiHat(time, velocity = 0.3) {
    if (this.playDrumSample('hihat', time, velocity * 0.85, 0.018, -0.28)) return;
    this.playSynthHiHat(time, velocity, 0.05);
  }

  playOpenHiHat(time, velocity = 0.25) {
    if (this.playDrumSample('hhopen', time, velocity * 0.7, 0.015, -0.28)) return;
    this.playSynthHiHat(time, velocity, 0.22);
  }

  playTom(time, velocity = 0.35) {
    if (this.playDrumSample('tom1', time, velocity * 0.8, 0.02, -0.16)) return;
    this.playSynthKick(time, velocity * 0.8);
  }

  playKick(time, velocity = 0.4) {
    if (this.playDrumSample('kick', time, velocity * 0.95, 0.01, 0)) return;
    this.playSynthKick(time, velocity);
  }

  playSnare(time, velocity = 0.5) {
    if (this.playDrumSample('snare1', time, velocity * 0.95, 0.018, -0.06)) return;
    if (this.playDrumSample('snare2', time, velocity * 0.9, 0.018, -0.06)) return;
    this.playSynthHiHat(time, velocity * 0.7, 0.14);
  }

  // Real Latin Hand Drums (Congas / Llamador / Tambora Hembra / Macho Slap)
  playCongaHi(time, velocity = 0.5) {
    if (this.playDrumSample('congaHi', time, velocity * 0.9, 0.02, -0.22)) return;
    this.playTom(time, velocity * 0.7);
  }

  playCongaLow(time, velocity = 0.55) {
    if (this.playDrumSample('congaLow', time, velocity * 0.95, 0.015, 0.16)) return;
    this.playKick(time, velocity * 0.7);
  }

  playHandSlap(time, velocity = 0.55) {
    if (this.playDrumSample('handSlap', time, velocity * 0.9, 0.02, -0.12)) return;
    this.playSnare(time, velocity * 0.6);
  }

  playGuira(time, duration = 0.22, velocity = 0.30) {
    // Bright metallic Dominican Güira brush scrape (distinct from woody Cumbia guacharaca)
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(6800, time);
    hp.frequency.linearRampToValueAtTime(8400, time + duration);
    hp.Q.value = 1.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(velocity, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    noise.connect(hp);
    hp.connect(env);
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = 0.32;
      env.connect(panner);
      panner.connect(this.drumsGain);
    } else {
      env.connect(this.drumsGain);
    }
    noise.start(time);
    noise.stop(time + duration + 0.02);
  }

  playGuiro(time, duration = 0.25, velocity = 0.32) {
    // Crisp Colombian Cumbia Güiro / Guacharaca textured scrape
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400, time);
    bp.frequency.linearRampToValueAtTime(5200, time + duration);
    bp.Q.value = 3.2;

    // Rapid notch/AM texture simulating guiro ridges
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    const ridges = Math.max(3, Math.floor(duration * 36));
    const step = duration / ridges;
    for (let i = 0; i < ridges; i++) {
      const t = time + i * step;
      env.gain.linearRampToValueAtTime(velocity, t + step * 0.35);
      env.gain.linearRampToValueAtTime(velocity * 0.22, t + step * 0.95);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.015);

    noise.connect(bp);
    bp.connect(env);
    env.connect(this.drumsGain);
    noise.start(time);
    noise.stop(time + duration + 0.025);
  }

  playCrash(time, velocity = 0.32) {
    if (this.playDrumSample('crash', time, velocity * 0.6, 0.01)) return;
    this.playSynthHiHat(time, velocity * 0.5, 0.65);
  }

  // Warm acoustic cross-stick / rimshot (natural woody pitch, no harsh synthetic tick!)
  playRimshot(time, velocity = 0.36) {
    const buf = this.drumBuffers.snare2 || this.drumBuffers.snare1;
    if (buf && this.ctx) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1.18 + (Math.random() - 0.5) * 0.04;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1150, time);
      bp.Q.value = 1.1;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(Math.min(0.85, velocity * 0.8), time + 0.004);
      env.gain.exponentialRampToValueAtTime(0.001, time + 0.11);

      src.connect(bp);
      bp.connect(env);
      env.connect(this.drumsGain);
      src.start(time);
      src.stop(time + 0.12);
      return;
    }
    this.playSynthHiHat(time, velocity * 0.4, 0.04);
  }

  playBrushSwish(time, duration, velocity = 0.16) {
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3000, time);
    bp.Q.value = 0.65;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(velocity, time + duration * 0.30);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    noise.connect(bp);
    bp.connect(env);
    env.connect(this.drumsGain);
    noise.start(time);
    noise.stop(time + duration + 0.02);
  }

  playBrushTap(time, velocity = 0.14) {
    // Soft velvety brush accent (no sharp 5ms static tick!)
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600, time);
    bp.Q.value = 0.85;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(velocity, time + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
    noise.connect(bp);
    bp.connect(env);
    env.connect(this.drumsGain);
    noise.start(time);
    noise.stop(time + 0.14);
  }

  playWoodblock(time, freq = 1100, velocity = 0.4) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, time + 0.03);
    const env = ctx.createGain();
    env.gain.setValueAtTime(velocity, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    osc.connect(env);
    env.connect(this.metroGain);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  playSynthHiHat(time, velocity, decay) {
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6600, time);
    const env = ctx.createGain();
    env.gain.setValueAtTime(velocity, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    noise.connect(hp);
    hp.connect(env);
    env.connect(this.drumsGain);
    noise.start(time);
    noise.stop(time + decay + 0.02);
  }

  playSynthKick(time, velocity) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.09);
    const env = ctx.createGain();
    env.gain.setValueAtTime(velocity, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    osc.connect(env);
    env.connect(this.drumsGain);
    osc.start(time);
    osc.stop(time + 0.18);
  }

  playSynthBass(time, midi, duration, velocity = 0.8) {
    const ctx = this.ctx;
    const freq = midiToFreq(midi);
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(velocity * 0.55, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.06);
    osc1.connect(env);
    env.connect(this.bassGain);
    osc1.start(time);
    osc1.stop(time + duration + 0.08);
  }

  playSynthPianoNote(time, midi, duration, velocity, dest) {
    const ctx = this.ctx;
    const freq = midiToFreq(midi);
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(velocity, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.12);
    osc1.connect(env);
    env.connect(dest);
    osc1.start(time);
    osc1.stop(time + duration + 0.15);
  }
}

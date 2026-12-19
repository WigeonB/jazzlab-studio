// ============================================================================
// JazzLab Studio — Main Application Controller
// ============================================================================

import { DEFAULT_SONGS } from './standards.js';
import {
  parseChord,
  getGuideTones,
  transposeChordSymbol,
  transposeKeyName,
  prefersFlats,
  analyzeHarmony,
} from './theory.js';
import { parseIRealInput } from './ireal.js';
import { JazzAudioEngine } from './audio.js?v=3';
import { PianoVisualizer } from './piano.js';
import { PracticeRecorder } from './recorder.js';
import { SoloAnalyzer } from './solo-analyzer.js';

const STORAGE_KEY = 'jazzlab_studio_songs_v1';

// State
let songs = loadSongs();
let activeSongId = songs[0]?.id || null;
let selectedBarIdx = 0;
let activeChordSymbol = '';
let activeBeatIdx = 0;
let showHarmony = true;
let editingSongId = null;
let activeView = 'chart'; // 'chart' | 'solo'
let pcKeysEnabled = false;

// Core engines
const audio = new JazzAudioEngine();
const recorder = new PracticeRecorder();
const soloAnalyzer = new SoloAnalyzer();
const piano = new PianoVisualizer(
  document.getElementById('piano-container'),
  document.getElementById('theory-info'),
  {
    onNoteOn: (midi, vel) => handlePlayedNote(midi, vel),
    onNoteOff: (midi) => audio.liveNoteOff(midi),
    onSustain: (down) => audio.setSustainPedal(down),
  }
);

// DOM references
const el = {
  songList: document.getElementById('song-list'),
  songSearch: document.getElementById('song-search'),
  songTitle: document.getElementById('song-title'),
  songSubtitle: document.getElementById('song-subtitle'),
  chordChart: document.getElementById('chord-chart'),
  silentBanner: document.getElementById('silent-banner'),

  btnPlay: document.getElementById('btn-play'),
  playIcon: document.getElementById('play-icon'),
  playLabel: document.getElementById('play-label'),
  beatDots: document.getElementById('beat-dots'),
  statusBadge: document.getElementById('status-badge'),

  tempoInput: document.getElementById('tempo-input'),
  tempoDown: document.getElementById('tempo-down'),
  tempoUp: document.getElementById('tempo-up'),
  styleSelect: document.getElementById('style-select'),
  transposeDown: document.getElementById('transpose-down'),
  transposeUp: document.getElementById('transpose-up'),
  keyBadge: document.getElementById('key-badge'),
  btnMutePianoQuick: document.getElementById('btn-mute-piano-quick'),
  quickPianoState: document.getElementById('quick-piano-state'),

  toggleHarmony: document.getElementById('toggle-harmony'),
  toggleCountIn: document.getElementById('toggle-countin'),
  toggleGuide: document.getElementById('toggle-guide'),
  toggleScale: document.getElementById('toggle-scale'),
  toggleVoicing: document.getElementById('toggle-voicing'),
  midiStatus: document.getElementById('midi-status'),
  sustainStatus: document.getElementById('sustain-status'),
  latencySelect: document.getElementById('latency-select'),
  latencyReadout: document.getElementById('latency-readout'),
  midiMonitorToggle: document.getElementById('midi-monitor-toggle'),
  btnMidiAudioQuick: document.getElementById('btn-midi-audio-quick'),

  metroMode: document.getElementById('metro-mode'),
  swingSlider: document.getElementById('swing-slider'),
  soundStatus: document.getElementById('sound-status'),
  pianoSoundSelect: document.getElementById('piano-sound-select'),
  bassSoundSelect: document.getElementById('bass-sound-select'),
  guitarSoundSelect: document.getElementById('guitar-sound-select'),
  drumStickSelect: document.getElementById('drum-stick-select'),
  chorusLimit: document.getElementById('chorus-limit'),
  dynamicsMode: document.getElementById('dynamics-mode'),
  dynButtons: document.querySelectorAll('.dyn-btn'),
  altMode: document.getElementById('alt-mode'),
  altStyle: document.getElementById('alt-style'),
  btnResetLibrary: document.getElementById('btn-reset-library'),

  loopEnabled: document.getElementById('loop-enabled'),
  loopStart: document.getElementById('loop-start'),
  loopEnd: document.getElementById('loop-end'),
  silentMode: document.getElementById('silent-mode'),
  trainerEnabled: document.getElementById('trainer-enabled'),
  trainerStep: document.getElementById('trainer-step'),
  trainerChorus: document.getElementById('trainer-chorus'),
  autoTransposeEnabled: document.getElementById('autotranspose-enabled'),
  autoTransposeStep: document.getElementById('autotranspose-step'),

  btnRecord: document.getElementById('btn-record'),
  recTimer: document.getElementById('rec-timer'),
  recError: document.getElementById('rec-error'),
  recordingsList: document.getElementById('recordings-list'),

  btnNewSong: document.getElementById('btn-new-song'),
  btnEditSong: document.getElementById('btn-edit-song'),
  btnDeleteSong: document.getElementById('btn-delete-song'),
  btnImportIReal: document.getElementById('btn-import-ireal'),

  editorModal: document.getElementById('editor-modal'),
  editorModalTitle: document.getElementById('editor-modal-title'),
  edTitle: document.getElementById('ed-title'),
  edComposer: document.getElementById('ed-composer'),
  edKey: document.getElementById('ed-key'),
  edTempo: document.getElementById('ed-tempo'),
  edStyle: document.getElementById('ed-style'),
  edTimeSig: document.getElementById('ed-timesig'),
  edChords: document.getElementById('ed-chords'),
  btnSaveSong: document.getElementById('btn-save-song'),

  irealModal: document.getElementById('ireal-modal'),
  irealFile: document.getElementById('ireal-file'),
  irealInput: document.getElementById('ireal-input'),
  irealPreview: document.getElementById('ireal-preview'),
  btnConfirmIReal: document.getElementById('btn-confirm-ireal'),

  // Views & Solo Lab
  viewChart: document.getElementById('view-chart'),
  viewSolo: document.getElementById('view-solo'),
  tabChart: document.getElementById('tab-chart'),
  tabSolo: document.getElementById('tab-solo'),
  soloLiveDot: document.getElementById('solo-live-dot'),
  soloCurChord: document.getElementById('solo-cur-chord'),
  soloCurGuides: document.getElementById('solo-cur-guides'),
  soloNextChord: document.getElementById('solo-next-chord'),
  soloNextGuides: document.getElementById('solo-next-guides'),
  soloScoreVal: document.getElementById('solo-score-val'),
  soloNotesCount: document.getElementById('solo-notes-count'),
  soloSplitSelect: document.getElementById('solo-split-select'),
  togglePcKeys: document.getElementById('toggle-pc-keys'),
  btnResetSolo: document.getElementById('btn-reset-solo'),
  soloRibbon: document.getElementById('solo-ribbon'),
  soloFeedback: document.getElementById('solo-feedback'),
  soloHeatmap: document.getElementById('solo-heatmap'),
  mGuideBar: document.getElementById('m-guide-bar'),
  mGuideVal: document.getElementById('m-guide-val'),
  mHarmBar: document.getElementById('m-harm-bar'),
  mHarmVal: document.getElementById('m-harm-val'),
  mTensBar: document.getElementById('m-tens-bar'),
  mTensVal: document.getElementById('m-tens-val'),
  mVocabBar: document.getElementById('m-vocab-bar'),
  mVocabVal: document.getElementById('m-vocab-val'),
  mPhraseBar: document.getElementById('m-phrase-bar'),
  mPhraseVal: document.getElementById('m-phrase-val'),
  cArps: document.getElementById('c-arps'),
  cApproaches: document.getElementById('c-approaches'),
  cResolutions: document.getElementById('c-resolutions'),
  cPhrases: document.getElementById('c-phrases'),

  // Theme, Share, Mobile Nav & Toast
  appShell: document.querySelector('.app-shell'),
  btnThemeToggle: document.getElementById('btn-theme-toggle'),
  btnShareApp: document.getElementById('btn-share-app'),
  mobileNavBtns: document.querySelectorAll('.mnav-btn'),
  toast: document.getElementById('toast'),
};

// ============================================================================
// Persistence
// ============================================================================
function loadSongs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch { /* fallback */ }
  return structuredClone(DEFAULT_SONGS);
}

function saveSongs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(songs));
  } catch { /* ignore quota */ }
}

function getActiveSong() {
  return songs.find(s => s.id === activeSongId) || songs[0];
}

// ============================================================================
// Rendering
// ============================================================================
function renderSongList() {
  const q = (el.songSearch.value || '').trim().toLowerCase();
  el.songList.innerHTML = '';

  const filtered = songs.filter(s =>
    s.title.toLowerCase().includes(q) ||
    (s.composer || '').toLowerCase().includes(q) ||
    (s.style || '').toLowerCase().includes(q)
  );

  for (const song of filtered) {
    const btn = document.createElement('button');
    btn.className = `song-item ${song.id === activeSongId ? 'active' : ''}`;
    btn.innerHTML = `
      <div class="song-item-title">${escapeHtml(song.title)}</div>
      <div class="song-item-meta">
        <span>${escapeHtml(song.key)} · ${song.style}</span>
        <span>${song.tempo} BPM</span>
      </div>
    `;
    btn.addEventListener('click', () => {
      selectSong(song.id);
      if (window.innerWidth <= 920) setMobileTab('chart');
    });
    el.songList.appendChild(btn);
  }
}

function selectSong(id) {
  audio.stop();
  activeSongId = id;
  selectedBarIdx = 0;
  audio.transpose = 0;

  const song = getActiveSong();
  if (!song) return;

  audio.loadSong(song);
  el.tempoInput.value = audio.tempo;
  el.styleSelect.value = audio.style;
  el.loopStart.max = song.bars.length;
  el.loopEnd.max = song.bars.length;
  el.loopStart.value = 1;
  el.loopEnd.value = Math.min(4, song.bars.length);
  audio.loopStart = 0;
  audio.loopEnd = Math.min(3, song.bars.length - 1);

  updateBeatDotsCount(song.timeSignature || 4);
  soloAnalyzer.reset();
  renderSongList();
  renderChart();
  inspectBar(0);
  renderSoloDashboard();
}

function updateBeatDotsCount(timeSig) {
  el.beatDots.innerHTML = '';
  for (let i = 0; i < timeSig; i++) {
    const dot = document.createElement('span');
    dot.className = 'beat-dot';
    dot.dataset.beat = i;
    dot.textContent = i + 1;
    el.beatDots.appendChild(dot);
  }
}

function renderChart(playingBar = -1, playingBeat = -1, isSilent = false) {
  const song = getActiveSong();
  if (!song) return;

  const effectiveKey = transposeKeyName(song.key || 'C', audio.transpose);
  const useFlats = prefersFlats(effectiveKey);
  el.keyBadge.textContent = effectiveKey;
  el.songTitle.textContent = song.title;
  const tsDenom = (song.timeSignature === 6) ? 8 : 4;
  el.songSubtitle.textContent = `${song.composer || ''} · ${song.bars.length} compases · ${song.timeSignature || 4}/${tsDenom}` +
    (audio.isPlaying ? ` · Chorus ${audio.chorusCount}` : '');

  const harmonyMap = showHarmony ? analyzeHarmony(song.bars, audio.transpose, useFlats) : new Map();

  el.chordChart.innerHTML = '';
  const timeSig = song.timeSignature || 4;

  song.bars.forEach((bar, idx) => {
    const cell = document.createElement('div');
    cell.className = 'bar-cell';
    cell.dataset.bar = idx;

    if (idx === selectedBarIdx) cell.classList.add('is-selected');
    if (bar.repeatStart) cell.classList.add('repeat-start');
    if (bar.repeatEnd) cell.classList.add('repeat-end');
    if (bar.ending) cell.classList.add('has-ending');
    if (audio.loopEnabled && idx >= audio.loopStart && idx <= audio.loopEnd) {
      cell.classList.add('in-loop');
    }
    if (idx === playingBar) {
      cell.classList.add('is-playing');
      if (isSilent) cell.classList.add('is-silent');
    }

    const chords = (bar.chords || []).map(c => transposeChordSymbol(c, audio.transpose, useFlats));
    const twoInBar = chords.length >= 2;
    const activeSlot = idx === playingBar
      ? (twoInBar && playingBeat >= Math.floor(timeSig / 2) ? 1 : 0)
      : -1;

    const badges = harmonyMap.get(idx) || [];
    const badgesHtml = badges
      .slice(0, 2)
      .map(b => `<span class="harm-badge harm-${b.color}">${escapeHtml(b.tag)}</span>`)
      .join('');

    const isIntroTag = bar.section && (bar.section.toUpperCase() === 'I' || bar.section.toUpperCase() === 'INTRO');
    const sectionHtml = bar.section
      ? `<span class="section-tag ${isIntroTag ? 'section-intro' : ''}">${isIntroTag ? 'INTRO' : escapeHtml(bar.section)}</span>`
      : '';

    const leftTags = [
      bar.repeatStart ? `<span class="repeat-tag" title="Inicio de repetición">|:</span>` : '',
      sectionHtml,
      bar.ending ? `<span class="ending-tag" title="Casilla ${bar.ending}ª vez">${bar.ending}.</span>` : '',
    ].filter(Boolean).join(' ');

    const rightTags = [
      `<span>${idx + 1}</span>`,
      bar.repeatEnd ? `<span class="repeat-tag" title="Fin de repetición">:|</span>` : '',
    ].filter(Boolean).join(' ');

    cell.innerHTML = `
      <div class="bar-top">
        <span class="bar-top-left">${leftTags}</span>
        <span class="bar-top-right">${rightTags}</span>
      </div>
      <div class="bar-chords">
        ${chords.map((c, sIdx) => `
          <span class="chord-sym ${twoInBar ? 'two-in-bar' : ''} ${sIdx === activeSlot ? 'active-slot' : ''}">
            ${escapeHtml(c)}
          </span>
        `).join('')}
      </div>
      <div class="bar-badges">${badgesHtml}</div>
    `;

    cell.addEventListener('click', (e) => {
      if (e.shiftKey) {
        // Quick loop end selection!
        audio.loopEnabled = true;
        el.loopEnabled.checked = true;
        audio.loopStart = Math.min(selectedBarIdx, idx);
        audio.loopEnd = Math.max(selectedBarIdx, idx);
        el.loopStart.value = audio.loopStart + 1;
        el.loopEnd.value = audio.loopEnd + 1;
        renderChart(playingBar, playingBeat, isSilent);
        return;
      }
      selectedBarIdx = idx;
      inspectBar(idx);
      if (audio.isPlaying) {
        audio.jumpToBar(idx);
      } else {
        renderChart();
      }
    });

    el.chordChart.appendChild(cell);
  });
}

function inspectBar(barIdx, chordSymbolOverride = null) {
  const song = getActiveSong();
  if (!song || !song.bars[barIdx]) return;
  const effectiveKey = transposeKeyName(song.key || 'C', audio.transpose);
  const useFlats = prefersFlats(effectiveKey);
  const sym = chordSymbolOverride ||
    transposeChordSymbol(song.bars[barIdx].chords[0] || '', audio.transpose, useFlats);
  activeChordSymbol = sym;
  piano.setChord(sym, useFlats);
  updateSoloChordStage(barIdx, sym, useFlats);
}

// ============================================================================
// Solo Lab (Real-Time MIDI / Piano Improvisation Analysis)
// ============================================================================
let soloRafPending = false;
function handlePlayedNote(midi, velocity = 0.72) {
  // 1. Fire audio FIRST with zero DOM blocking for minimum latency!
  audio.liveNoteOn(midi, velocity);

  // 2. Analyze note in memory
  const song = getActiveSong();
  if (!song) return;
  const effectiveKey = transposeKeyName(song.key || 'C', audio.transpose);
  const useFlats = prefersFlats(effectiveKey);
  const evt = soloAnalyzer.recordNote(midi, velocity, {
    bar: selectedBarIdx,
    beat: activeBeatIdx,
    chordSymbol: activeChordSymbol,
    useFlats,
    isPlaying: audio.isPlaying,
  });

  // 3. Batch DOM update onto next animation frame so MIDI stays snappy
  if (evt && !soloRafPending) {
    soloRafPending = true;
    requestAnimationFrame(() => {
      soloRafPending = false;
      el.soloLiveDot?.classList.add('live');
      if (activeView === 'solo') renderSoloDashboard();
    });
  }
}

function updateSoloChordStage(barIdx, curSym, useFlats) {
  const song = getActiveSong();
  if (!song || !el.soloCurChord) return;
  const curParsed = parseChord(curSym);
  const curGuides = curParsed ? getGuideTones(curParsed, useFlats).map(g => `${g.name} (${g.degree})`).join(' · ') : '—';
  el.soloCurChord.textContent = curSym || '—';
  el.soloCurGuides.textContent = `Guide tones: ${curGuides}`;

  // Preview next bar's chord
  const nextBarIdx = (barIdx + 1) % song.bars.length;
  const nextRaw = song.bars[nextBarIdx]?.chords?.[0] || '';
  const nextSym = transposeChordSymbol(nextRaw, audio.transpose, useFlats);
  const nextParsed = parseChord(nextSym);
  const nextGuides = nextParsed ? getGuideTones(nextParsed, useFlats).map(g => `${g.name} (${g.degree})`).join(' · ') : '—';
  el.soloNextChord.textContent = nextSym || '—';
  el.soloNextGuides.textContent = nextGuides;
}

function renderSoloDashboard() {
  if (!el.soloScoreVal) return;
  const sum = soloAnalyzer.getSummary();

  el.soloScoreVal.textContent = sum.totalNotes > 0 ? String(sum.overallScore) : '—';
  el.soloNotesCount.textContent = `${sum.totalNotes} notas analizadas`;

  const setMeter = (barEl, valEl, val) => {
    if (barEl) barEl.style.width = `${val}%`;
    if (valEl) valEl.textContent = `${val}%`;
  };
  setMeter(el.mGuideBar, el.mGuideVal, sum.metrics.guideTones);
  setMeter(el.mHarmBar, el.mHarmVal, sum.metrics.harmonicAccuracy);
  setMeter(el.mTensBar, el.mTensVal, sum.metrics.tensions);
  setMeter(el.mVocabBar, el.mVocabVal, sum.metrics.vocabulary);
  setMeter(el.mPhraseBar, el.mPhraseVal, sum.metrics.phrasing);

  el.cArps.textContent = String(sum.arpeggioRuns);
  el.cApproaches.textContent = String(sum.resolvedApproaches);
  el.cResolutions.textContent = String(sum.guideResolutions);
  el.cPhrases.textContent = String(sum.phraseCount);

  // Feedback list
  el.soloFeedback.innerHTML = sum.feedback
    .map(line => `<li>${escapeHtml(line)}</li>`)
    .join('');

  // Live note ribbon (last 28 notes)
  if (soloAnalyzer.events.length === 0) {
    el.soloRibbon.innerHTML = `<span class="muted">Conecta tu teclado MIDI, haz clic en el piano inferior o activa "Teclado PC (A–K)" y solea sobre la progresión.</span>`;
  } else {
    const recent = soloAnalyzer.events.slice(-28);
    el.soloRibbon.innerHTML = recent.map(ev => {
      const sub = ev.role === 'approach' ? `→${ev.resolvedTo}` : (ev.degree || ev.role);
      return `<div class="note-chip role-${ev.role}" title="${escapeHtml(ev.chordSymbol)} · Compás ${ev.bar + 1}"><strong>${escapeHtml(ev.noteName)}</strong><small>${escapeHtml(sub)}</small></div>`;
    }).join('');
    el.soloRibbon.scrollLeft = el.soloRibbon.scrollWidth;
  }

  // Per-bar harmonic heatmap
  const song = getActiveSong();
  if (song && el.soloHeatmap) {
    const effectiveKey = transposeKeyName(song.key || 'C', audio.transpose);
    const useFlats = prefersFlats(effectiveKey);
    el.soloHeatmap.innerHTML = song.bars.map((bar, idx) => {
      const st = soloAnalyzer.barStats.get(idx);
      const ch = transposeChordSymbol(bar.chords[0] || '', audio.transpose, useFlats);
      let cls = 'hm-cell';
      let tip = `Compás ${idx + 1} (${ch}): sin notas`;
      if (st && st.total > 0) {
        const outRatio = st.outside / st.total;
        if (outRatio > 0.35) cls += ' hm-warn';
        else if (st.guide > 0 || st.tension > 0) cls += ' hm-good';
        else cls += ' hm-mid';
        tip = `Compás ${idx + 1} (${ch}): ${st.total} notas · ${st.guide} guide · ${st.tension} tens · ${st.outside} fuera`;
      }
      return `<div class="${cls}" title="${escapeHtml(tip)}">${idx + 1}</div>`;
    }).join('');
  }
}

function setActiveView(view) {
  activeView = view;
  const isSolo = view === 'solo';
  el.viewChart.classList.toggle('hidden', isSolo);
  el.viewSolo.classList.toggle('hidden', !isSolo);
  el.tabChart.classList.toggle('active', !isSolo);
  el.tabSolo.classList.toggle('active', isSolo);
  el.tabChart.setAttribute('aria-selected', String(!isSolo));
  el.tabSolo.setAttribute('aria-selected', String(isSolo));
  if (isSolo) renderSoloDashboard();
}

el.tabChart?.addEventListener('click', () => setActiveView('chart'));
el.tabSolo?.addEventListener('click', () => setActiveView('solo'));
el.soloSplitSelect?.addEventListener('change', () => {
  soloAnalyzer.setSplitMidi(parseInt(el.soloSplitSelect.value, 10) || 0);
});
el.togglePcKeys?.addEventListener('change', () => {
  pcKeysEnabled = el.togglePcKeys.checked;
});
el.btnResetSolo?.addEventListener('click', () => {
  soloAnalyzer.reset();
  el.soloLiveDot?.classList.remove('live');
  renderSoloDashboard();
});

// ============================================================================
// Theme Toggle (Dark Studio / Real Book Paper), Share & Mobile Navigation
// ============================================================================
let toastTimer = null;
function showToast(msg) {
  if (!el.toast) return;
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2400);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f3efe6' : '#0e0f11');
  try { localStorage.setItem('jazzlab_theme', theme); } catch { /* ignore */ }
}

const savedTheme = (() => { try { return localStorage.getItem('jazzlab_theme'); } catch { return null; } })();
if (savedTheme === 'light' || savedTheme === 'dark') applyTheme(savedTheme);

el.btnThemeToggle?.addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = cur === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  showToast(next === 'light' ? 'Tema: Papel Real Book' : 'Tema: Estudio Oscuro');
});

el.btnShareApp?.addEventListener('click', async () => {
  const url = window.location.href;
  try {
    if (navigator.share) {
      await navigator.share({ title: 'JazzLab Studio', text: 'Practica jazz, estándares e improvisación en vivo:', url });
      return;
    }
    await navigator.clipboard.writeText(url);
    showToast('Enlace copiado para compartir');
  } catch {
    showToast(url);
  }
});

function setMobileTab(tab) {
  if (el.appShell) el.appShell.setAttribute('data-mobile-tab', tab);
  el.mobileNavBtns.forEach(b => b.classList.toggle('active', b.dataset.mtab === tab));
  if (tab === 'chart') setActiveView('chart');
  else if (tab === 'solo') setActiveView('solo');
}

el.mobileNavBtns.forEach(btn => {
  btn.addEventListener('click', () => setMobileTab(btn.dataset.mtab));
});

// ============================================================================
// Audio Engine Callbacks
// ============================================================================
audio.onBeat = ({ bar, beat, inCountIn, chorus, maxChoruses, chordSymbol, isSilent, tempo, activeStyle, dynamicLabel }) => {
  if (parseInt(el.tempoInput.value, 10) !== tempo) {
    el.tempoInput.value = tempo;
  }

  const dots = el.beatDots.querySelectorAll('.beat-dot');
  dots.forEach((d, i) => {
    d.classList.toggle('active', !inCountIn && i === beat);
    d.classList.toggle('countin', inCountIn && i === beat);
  });

  if (inCountIn) {
    el.statusBadge.textContent = `Count-in (${beat + 1})...`;
    el.silentBanner.classList.add('hidden');
  } else {
    const chorusStr = maxChoruses > 0 ? `${chorus}/${maxChoruses}` : `${chorus}`;
    const styleNote = audio.altMode !== 'off' ? ` · ${activeStyle}` : '';
    el.statusBadge.textContent = isSilent
      ? `Compás ${bar + 1} · MUDO`
      : `Vuelta ${chorusStr} · ${dynamicLabel || ''}${styleNote}`;
    const curLvl = audio.dynamicsMode === 'manual' ? audio.manualDynamicLevel : (audio.dynamicsMode === 'off' ? 2 : audio.currentChorusLevel);
    el.dynButtons.forEach(b => b.classList.toggle('active', parseInt(b.dataset.lvl, 10) === curLvl));
    el.silentBanner.classList.toggle('hidden', !isSilent);
    selectedBarIdx = bar;
    activeBeatIdx = beat;
    if (activeView === 'chart') renderChart(bar, beat, isSilent);
    inspectBar(bar, chordSymbol);
  }
};

audio.onStop = () => {
  el.btnPlay.classList.remove('playing');
  el.playIcon.textContent = '▶';
  el.playLabel.textContent = 'Play';
  el.statusBadge.textContent = 'Listo';
  el.silentBanner.classList.add('hidden');
  el.beatDots.querySelectorAll('.beat-dot').forEach(d => d.classList.remove('active', 'countin'));
  renderChart();
};

function togglePlay() {
  if (audio.isPlaying) {
    audio.stop();
  } else {
    el.btnPlay.classList.add('playing');
    el.playIcon.textContent = '■';
    el.playLabel.textContent = 'Stop';
    audio.start();
  }
}

// ============================================================================
// UI Event Bindings
// ============================================================================
el.btnPlay.addEventListener('click', togglePlay);
el.songSearch.addEventListener('input', renderSongList);

// Tempo
function setTempo(val) {
  const clamped = Math.max(40, Math.min(280, Math.round(val)));
  audio.tempo = clamped;
  el.tempoInput.value = clamped;
}
el.tempoInput.addEventListener('change', () => setTempo(parseInt(el.tempoInput.value, 10) || 120));
el.tempoDown.addEventListener('click', () => setTempo(audio.tempo - 5));
el.tempoUp.addEventListener('click', () => setTempo(audio.tempo + 5));

// Style & Swing
el.styleSelect.addEventListener('change', () => {
  audio.style = el.styleSelect.value;
  updateBeatDotsCount(audio.getTimeSig());
});
el.swingSlider.addEventListener('input', () => {
  audio.swingRatio = parseFloat(el.swingSlider.value);
});

// Sound Engine Status & Piano Voice Switch (Grand Piano / Fender Rhodes)
audio.onSoundStatus = (text, isReady) => {
  if (!el.soundStatus) return;
  el.soundStatus.textContent = text;
  el.soundStatus.classList.toggle('midi-connected', isReady);
};

el.pianoSoundSelect.addEventListener('change', () => {
  audio.loadRealInstruments({ piano: el.pianoSoundSelect.value });
});
el.bassSoundSelect.addEventListener('change', () => {
  audio.loadRealInstruments({ bass: el.bassSoundSelect.value });
});
el.guitarSoundSelect.addEventListener('change', () => {
  audio.loadRealInstruments({ guitar: el.guitarSoundSelect.value });
});
el.drumStickSelect.addEventListener('change', () => {
  audio.drumStickMode = el.drumStickSelect.value;
});

audio.onLatencyInfo = (msText) => {
  if (el.latencyReadout) el.latencyReadout.textContent = `Latencia: ${msText}`;
};

el.latencySelect?.addEventListener('change', () => {
  audio.setLatencyMode(el.latencySelect.value);
});

function setMidiMonitor(enabled, notify = false) {
  audio.midiMonitorEnabled = Boolean(enabled);
  if (!audio.midiMonitorEnabled) audio.releaseAllLiveNotes();
  if (el.midiMonitorToggle) el.midiMonitorToggle.checked = audio.midiMonitorEnabled;
  if (el.btnMidiAudioQuick) {
    el.btnMidiAudioQuick.classList.toggle('is-muted', !audio.midiMonitorEnabled);
    el.btnMidiAudioQuick.innerHTML = audio.midiMonitorEnabled
      ? 'Audio MIDI: <strong>ON</strong>'
      : 'Audio MIDI: <strong>OFF (DAW)</strong>';
  }
  try { localStorage.setItem('jazzlab_midi_monitor', audio.midiMonitorEnabled ? '1' : '0'); } catch { /* ignore */ }
  if (notify) {
    showToast(audio.midiMonitorEnabled
      ? 'Sonido MIDI interno activado'
      : 'Audio MIDI silenciado (solo backing + análisis para usar con Ableton/VST)');
  }
}

const savedMidiMon = (() => { try { return localStorage.getItem('jazzlab_midi_monitor'); } catch { return null; } })();
if (savedMidiMon === '0') setMidiMonitor(false, false);

el.midiMonitorToggle?.addEventListener('change', () => {
  setMidiMonitor(el.midiMonitorToggle.checked, true);
});

el.btnMidiAudioQuick?.addEventListener('click', () => {
  setMidiMonitor(!audio.midiMonitorEnabled, true);
});

el.chorusLimit.addEventListener('change', () => {
  audio.maxChoruses = parseInt(el.chorusLimit.value, 10) || 0;
});

el.dynamicsMode.addEventListener('change', () => {
  audio.dynamicsMode = el.dynamicsMode.value;
});

el.dynButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const lvl = parseInt(btn.dataset.lvl, 10) || 2;
    audio.manualDynamicLevel = lvl;
    audio.currentChorusLevel = lvl;
    audio.dynamicsMode = 'manual';
    el.dynamicsMode.value = 'manual';
    el.dynButtons.forEach(b => b.classList.toggle('active', b === btn));
  });
});

el.altMode.addEventListener('change', () => {
  audio.altMode = el.altMode.value;
});
el.altStyle.addEventListener('change', () => {
  audio.altStyle = el.altStyle.value;
});

el.btnResetLibrary.addEventListener('click', () => {
  if (!confirm('¿Restaurar la biblioteca base (elimina los temas importados anteriormente)?')) return;
  songs = structuredClone(DEFAULT_SONGS);
  saveSongs();
  el.irealModal.classList.add('hidden');
  selectSong(songs[0].id);
});

// Transposition
function shiftTranspose(delta) {
  audio.transpose = ((audio.transpose + delta) % 12 + 12) % 12;
  renderChart();
  inspectBar(selectedBarIdx);
}
el.transposeDown.addEventListener('click', () => shiftTranspose(-1));
el.transposeUp.addEventListener('click', () => shiftTranspose(1));
el.keyBadge.addEventListener('click', () => {
  audio.transpose = 0;
  renderChart();
  inspectBar(selectedBarIdx);
});

// Quick Piano Mute (for pianist trio practice!)
function syncPianoMuteUI() {
  const muted = audio.mutes.piano;
  el.btnMutePianoQuick.classList.toggle('piano-muted', muted);
  el.quickPianoState.textContent = muted ? 'OFF (Tú tocas)' : 'ON';
  const mixerBtn = document.querySelector('.mute-btn[data-track="piano"]');
  if (mixerBtn) mixerBtn.classList.toggle('muted', muted);
}
el.btnMutePianoQuick.addEventListener('click', () => {
  audio.setMute('piano', !audio.mutes.piano);
  syncPianoMuteUI();
});

// Mixer sliders & mutes (including Master Volume with live % readout & persistence)
const masterSlider = document.getElementById('master-volume-slider');
const masterPct = document.getElementById('master-vol-pct');
const savedMaster = (() => { try { return parseFloat(localStorage.getItem('jazzlab_master_vol')); } catch { return NaN; } })();
if (Number.isFinite(savedMaster) && savedMaster >= 0 && savedMaster <= 1 && masterSlider) {
  masterSlider.value = String(savedMaster);
  audio.setVolume('master', savedMaster);
  if (masterPct) masterPct.textContent = `${Math.round(savedMaster * 100)}%`;
}

document.querySelectorAll('.mixer-slider').forEach(slider => {
  slider.addEventListener('input', () => {
    const val = parseFloat(slider.value);
    audio.setVolume(slider.dataset.track, val);
    if (slider.dataset.track === 'master') {
      if (masterPct) masterPct.textContent = `${Math.round(val * 100)}%`;
      try { localStorage.setItem('jazzlab_master_vol', String(val)); } catch { /* ignore */ }
    }
  });
});

document.querySelectorAll('.mute-btn[data-track]').forEach(btn => {
  btn.addEventListener('click', () => {
    const track = btn.dataset.track;
    const next = !audio.mutes[track];
    audio.setMute(track, next);
    btn.classList.toggle('muted', next);
    if (track === 'piano') syncPianoMuteUI();
  });
});

el.metroMode.addEventListener('change', () => {
  audio.metroMode = el.metroMode.value;
});

// Chart & Piano toggles
el.toggleHarmony.addEventListener('change', () => {
  showHarmony = el.toggleHarmony.checked;
  renderChart();
});
el.toggleCountIn.addEventListener('change', () => {
  audio.countInEnabled = el.toggleCountIn.checked;
});
el.toggleGuide.addEventListener('change', () => {
  piano.showGuideTones = el.toggleGuide.checked;
  piano.updateHighlights();
});
el.toggleScale.addEventListener('change', () => {
  piano.showScale = el.toggleScale.checked;
  piano.updateHighlights();
});
el.toggleVoicing.addEventListener('change', () => {
  piano.showVoicing = el.toggleVoicing.checked;
  piano.updateHighlights();
});

// Practice Tools
function syncLoop() {
  const song = getActiveSong();
  const max = song ? song.bars.length : 1;
  let s = Math.max(1, Math.min(max, parseInt(el.loopStart.value, 10) || 1));
  let e = Math.max(s, Math.min(max, parseInt(el.loopEnd.value, 10) || s));
  el.loopStart.value = s;
  el.loopEnd.value = e;
  audio.loopEnabled = el.loopEnabled.checked;
  audio.loopStart = s - 1;
  audio.loopEnd = e - 1;
  renderChart();
}
el.loopEnabled.addEventListener('change', syncLoop);
el.loopStart.addEventListener('change', syncLoop);
el.loopEnd.addEventListener('change', syncLoop);

el.silentMode.addEventListener('change', () => {
  audio.silentMode = el.silentMode.value;
});

function syncTrainer() {
  audio.tempoTrainer.enabled = el.trainerEnabled.checked;
  audio.tempoTrainer.step = parseInt(el.trainerStep.value, 10) || 4;
  audio.tempoTrainer.everyChoruses = parseInt(el.trainerChorus.value, 10) || 2;
}
el.trainerEnabled.addEventListener('change', syncTrainer);
el.trainerStep.addEventListener('change', syncTrainer);
el.trainerChorus.addEventListener('change', syncTrainer);

function syncAutoTranspose() {
  audio.autoTranspose.enabled = el.autoTransposeEnabled.checked;
  audio.autoTranspose.step = parseInt(el.autoTransposeStep.value, 10) || 5;
}
el.autoTransposeEnabled.addEventListener('change', syncAutoTranspose);
el.autoTransposeStep.addEventListener('change', syncAutoTranspose);

// ============================================================================
// Microphone Recorder
// ============================================================================
el.btnRecord.addEventListener('click', async () => {
  el.recError.classList.add('hidden');
  const started = await recorder.toggle(
    (timeStr) => { el.recTimer.textContent = timeStr; },
    (_item, list) => {
      el.btnRecord.classList.remove('recording');
      el.btnRecord.textContent = '● Grabar';
      el.recTimer.textContent = '00:00';
      renderRecordings(list);
    },
    (errMsg) => {
      el.recError.textContent = errMsg;
      el.recError.classList.remove('hidden');
    }
  );
  if (started) {
    el.btnRecord.classList.add('recording');
    el.btnRecord.textContent = '■ Detener';
  }
});

function renderRecordings(list) {
  el.recordingsList.innerHTML = '';
  for (const rec of list) {
    const div = document.createElement('div');
    div.className = 'rec-item';
    div.innerHTML = `
      <div class="rec-item-top">
        <strong>${escapeHtml(rec.name)}</strong>
        <a class="rec-dl" href="${rec.url}" download="${rec.id}.webm">Descargar</a>
      </div>
      <audio controls src="${rec.url}"></audio>
    `;
    el.recordingsList.appendChild(div);
  }
}

// ============================================================================
// Chart Editor Modal
// ============================================================================
function barsToEditorText(bars) {
  const lines = [];
  let row = [];
  bars.forEach((bar, i) => {
    const startRep = bar.repeatStart ? '|: ' : '';
    const sec = bar.section ? `[${bar.section}] ` : '';
    const endTag = bar.ending ? `[${bar.ending}.] ` : '';
    const endRep = bar.repeatEnd ? ' :|' : '';
    row.push(startRep + sec + endTag + bar.chords.join(' ') + endRep);
    if (row.length === 4 || i === bars.length - 1) {
      lines.push(row.join(' | '));
      row = [];
    }
  });
  return lines.join('\n');
}

function editorTextToBars(text) {
  // Normalize |: and :| markers so splitting by | preserves repeat flags
  const prepared = text
    .replace(/\|:/g, ' | __REP_START__ ')
    .replace(/:\|/g, ' __REP_END__ | ')
    .replace(/\n+/g, ' | ');

  const tokens = prepared
    .split('|')
    .map(t => t.trim())
    .filter(Boolean);

  const bars = [];
  for (const tok of tokens) {
    let rest = tok;
    const repeatStart = rest.includes('__REP_START__');
    const repeatEnd = rest.includes('__REP_END__');
    rest = rest.replace(/__REP_START__|__REP_END__/g, '').trim();

    let section = null;
    let ending = null;
    const secMatch = rest.match(/\[([A-Za-z]+)\]/);
    if (secMatch) {
      section = secMatch[1].toUpperCase();
      rest = rest.replace(secMatch[0], '').trim();
    }
    const endMatch = rest.match(/\[(\d)\.\]/);
    if (endMatch) {
      ending = parseInt(endMatch[1], 10);
      rest = rest.replace(endMatch[0], '').trim();
    }

    const chords = rest.split(/\s+/).filter(Boolean).slice(0, 2);
    if (chords.length > 0) {
      const bar = { chords };
      if (section) bar.section = section;
      if (ending) bar.ending = ending;
      if (repeatStart) bar.repeatStart = true;
      if (repeatEnd) bar.repeatEnd = true;
      bars.push(bar);
    }
  }
  return bars;
}

function openEditor(song = null) {
  editingSongId = song ? song.id : null;
  el.editorModalTitle.textContent = song ? 'Editar Progresión' : 'Nuevo Tema';
  el.edTitle.value = song ? song.title : '';
  el.edComposer.value = song ? (song.composer || '') : '';
  el.edKey.value = song ? song.key : 'C';
  el.edTempo.value = song ? song.tempo : 130;
  el.edStyle.value = song ? song.style : 'swing';
  el.edTimeSig.value = song ? String(song.timeSignature || 4) : '4';
  el.edChords.value = song
    ? barsToEditorText(song.bars)
    : '[A] Dm7 | G7 | Cmaj7 | A7alt\nDm7 | G7 | Cmaj7 | Cmaj7';
  el.editorModal.classList.remove('hidden');
}

el.btnNewSong.addEventListener('click', () => openEditor(null));
el.btnEditSong.addEventListener('click', () => openEditor(getActiveSong()));
el.btnDeleteSong.addEventListener('click', () => {
  if (songs.length <= 1) return;
  const cur = getActiveSong();
  if (!confirm(`¿Eliminar "${cur.title}" de tu biblioteca?`)) return;
  songs = songs.filter(s => s.id !== cur.id);
  saveSongs();
  selectSong(songs[0].id);
});

el.btnSaveSong.addEventListener('click', () => {
  const title = el.edTitle.value.trim() || 'Sin Título';
  const bars = editorTextToBars(el.edChords.value);
  if (bars.length === 0) {
    alert('Escribe al menos un compás con acordes (ej. Dm7 | G7 | Cmaj7).');
    return;
  }
  const songObj = {
    id: editingSongId || `custom-${Date.now()}`,
    title,
    composer: el.edComposer.value.trim() || 'Personalizado',
    key: el.edKey.value.trim() || 'C',
    tempo: parseInt(el.edTempo.value, 10) || 130,
    style: el.edStyle.value,
    timeSignature: parseInt(el.edTimeSig.value, 10) || 4,
    bars,
  };

  if (editingSongId) {
    songs = songs.map(s => (s.id === editingSongId ? songObj : s));
  } else {
    songs.unshift(songObj);
  }
  saveSongs();
  el.editorModal.classList.add('hidden');
  selectSong(songObj.id);
});

// ============================================================================
// iReal Pro Importer Modal
// ============================================================================
el.btnImportIReal.addEventListener('click', () => {
  el.irealInput.value = '';
  el.irealPreview.textContent = '';
  el.irealModal.classList.remove('hidden');
});

el.irealFile.addEventListener('change', async () => {
  const file = el.irealFile.files?.[0];
  if (!file) return;
  const text = await file.text();
  el.irealInput.value = text;
  updateIRealPreview();
});

el.irealInput.addEventListener('input', updateIRealPreview);

function updateIRealPreview() {
  const parsed = parseIRealInput(el.irealInput.value);
  if (parsed.length > 0) {
    el.irealPreview.textContent = `✓ Detectados ${parsed.length} tema(s): ${parsed.slice(0, 4).map(s => s.title).join(', ')}${parsed.length > 4 ? '...' : ''}`;
  } else {
    el.irealPreview.textContent = '';
  }
}

el.btnConfirmIReal.addEventListener('click', () => {
  const imported = parseIRealInput(el.irealInput.value);
  if (imported.length === 0) {
    alert('No se detectó ningún enlace válido de iReal Pro (irealb://...).');
    return;
  }
  songs = [...imported, ...songs];
  saveSongs();
  el.irealModal.classList.add('hidden');
  selectSong(imported[0].id);
});

// Close modals
document.querySelectorAll('[data-close]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.close)?.classList.add('hidden');
  });
});

// ============================================================================
// Keyboard Shortcuts + Optional PC Keyboard Playing (A-K = C4-C5)
// ============================================================================
const PC_KEY_TO_MIDI = {
  KeyA: 60, KeyW: 61, KeyS: 62, KeyE: 63, KeyD: 64, KeyF: 65,
  KeyT: 66, KeyG: 67, KeyY: 68, KeyH: 69, KeyU: 70, KeyJ: 71, KeyK: 72,
};

window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (pcKeysEnabled && !e.repeat && PC_KEY_TO_MIDI[e.code] !== undefined) {
    e.preventDefault();
    piano.triggerPreview(PC_KEY_TO_MIDI[e.code]);
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    togglePlay();
  } else if (e.code === 'ArrowRight') {
    e.preventDefault();
    setTempo(audio.tempo + 2);
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault();
    setTempo(audio.tempo - 2);
  }
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// Init
// ============================================================================
piano.initMidi(el.midiStatus, el.sustainStatus);
if (songs.length > 0) {
  selectSong(songs[0].id);
}

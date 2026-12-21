// ============================================================================
// JazzLab Studio — Main Application Controller
// ============================================================================

import { DEFAULT_SONGS } from './standards.js?v=4';
import {
  parseChord,
  getGuideTones,
  transposeChordSymbol,
  transposeKeyName,
  prefersFlats,
  analyzeHarmony,
} from './theory.js';
import { parseIRealInput } from './ireal.js';
import { JazzAudioEngine } from './audio.js?v=7';
import { PianoVisualizer } from './piano.js?v=4';
import { PracticeRecorder } from './recorder.js';
import { SoloAnalyzer } from './solo-analyzer.js';
import { exportSongToMidiBlob } from './midi-export.js?v=4';
import { generateDrillSong, getReharmSuggestions } from './drills.js?v=4';
import { AsyncJamManager } from './async-jam.js?v=7';
import { GuidedTutorial } from './tutorial.js?v=8';
import { PracticeCoach } from './practice-coach.js?v=9';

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
let blindMode = 'off'; // 'off' | 'half' | 'all'
let handsFreeMidi = false;
let popoverBarIdx = -1;

// Core engines
const audio = new JazzAudioEngine();
const recorder = new PracticeRecorder();
const soloAnalyzer = new SoloAnalyzer();
const asyncJam = new AsyncJamManager();
const practiceCoach = new PracticeCoach();
const piano = new PianoVisualizer(
  document.getElementById('piano-container'),
  document.getElementById('theory-info'),
  {
    onNoteOn: (midi, vel) => handlePlayedNote(midi, vel),
    onNoteOff: (midi) => {
      audio.liveNoteOff(midi);
      if (asyncJam.isRecording) asyncJam.recordNoteOff(midi, audio.getTransportPosition());
    },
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
  tradingBanner: document.getElementById('trading-banner'),
  blindModeSelect: document.getElementById('blind-mode-select'),
  btnExportMidi: document.getElementById('btn-export-midi'),
  btnDrills: document.getElementById('btn-drills'),
  drillsModal: document.getElementById('drills-modal'),
  drillPattern: document.getElementById('drill-pattern'),
  drillCycle: document.getElementById('drill-cycle'),
  drillKey: document.getElementById('drill-key'),
  drillTempo: document.getElementById('drill-tempo'),
  drillCoachMode: document.getElementById('drill-coach-mode'),
  btnGenerateDrill: document.getElementById('btn-generate-drill'),
  coachModeSelect: document.getElementById('coach-mode-select'),
  coachBar: document.getElementById('coach-bar'),
  coachScoreVal: document.getElementById('coach-score-val'),
  coachPassedVal: document.getElementById('coach-passed-val'),
  coachStreakVal: document.getElementById('coach-streak-val'),
  coachFeedback: document.getElementById('coach-feedback'),
  btnCoachReset: document.getElementById('btn-coach-reset'),
  btnCoachClose: document.getElementById('btn-coach-close'),
  tradingMode: document.getElementById('trading-mode'),
  tradingQuickSelect: document.getElementById('trading-quick-select'),
  btnOpenJam: document.getElementById('btn-open-jam'),
  btnTutorial: document.getElementById('btn-tutorial'),
  jamCountBadge: document.getElementById('jam-count-badge'),
  jamPanel: document.getElementById('jam-panel'),
  btnCloseJam: document.getElementById('btn-close-jam'),
  jamModeSelect: document.getElementById('jam-mode-select'),
  btnJamShare: document.getElementById('btn-jam-share'),
  btnJamExport: document.getElementById('btn-jam-export'),
  btnJamImport: document.getElementById('btn-jam-import'),
  jamFileInput: document.getElementById('jam-file-input'),
  jamAuthorInput: document.getElementById('jam-author-input'),
  jamInstSelect: document.getElementById('jam-inst-select'),
  jamTurnSelect: document.getElementById('jam-turn-select'),
  btnJamRec: document.getElementById('btn-jam-rec'),
  jamRecStatus: document.getElementById('jam-rec-status'),
  jamTakesList: document.getElementById('jam-takes-list'),
  handsFreeMidiToggle: document.getElementById('handsfree-midi-toggle'),
  barPopover: document.getElementById('bar-popover'),
  popBarTitle: document.getElementById('pop-bar-title'),
  popCueInput: document.getElementById('pop-cue-input'),
  btnSaveCue: document.getElementById('btn-save-cue'),
  popReharmList: document.getElementById('pop-reharm-list'),
  btnClosePopover: document.getElementById('btn-close-popover'),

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
  const tsDenom = (song.timeSignature === 6 || song.timeSignature === 7) ? 8 : 4;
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
    if (blindMode === 'all' || (blindMode === 'half' && idx % 2 === 1)) {
      cell.classList.add('is-blind');
    }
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
      `<button type="button" class="bar-more-btn" title="Rearmonizar / Nota de ensayo">⋯</button>`,
      `<span>${idx + 1}</span>`,
      bar.repeatEnd ? `<span class="repeat-tag" title="Fin de repetición">:|</span>` : '',
    ].filter(Boolean).join(' ');

    const cueHtml = bar.cue ? `<div class="bar-cue">${escapeHtml(bar.cue)}</div>` : '';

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
      ${cueHtml}
      <div class="bar-badges">${badgesHtml}</div>
    `;

    cell.querySelector('.bar-more-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openBarPopover(idx, e.clientX, e.clientY);
    });

    cell.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openBarPopover(idx, e.clientX, e.clientY);
    });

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
  if (typeof applyCoachBadgesToChart === 'function' && practiceCoach.mode !== 'off') {
    applyCoachBadgesToChart(practiceCoach.getSummary());
  }
}

function autoScrollToActiveBar(barIdx) {
  const wrapper = el.viewChart;
  if (!wrapper || wrapper.classList.contains('hidden')) return;
  const activeCell = el.chordChart?.querySelector(`.bar-cell[data-bar="${barIdx}"]`);
  if (!activeCell) return;

  const wRect = wrapper.getBoundingClientRect();
  const cRect = activeCell.getBoundingClientRect();
  // Look-ahead margin: scroll smoothly BEFORE reaching the very last visible row so you can read the next line!
  const lookAhead = Math.min(wRect.height * 0.35, cRect.height * 1.35);
  const nearBottom = cRect.bottom > wRect.bottom - lookAhead;
  const aboveTop = cRect.top < wRect.top + 8;

  if (nearBottom || aboveTop) {
    const targetTop = Math.max(0, wrapper.scrollTop + (cRect.top - wRect.top) - 20);
    wrapper.scrollTo({ top: targetTop, behavior: 'smooth' });
  }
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
  // Hands-free MIDI control on lowest 3 keys of an 88-key piano (A0=21, Bb0=22, B0=23)
  if (handsFreeMidi && midi >= 21 && midi <= 23) {
    if (midi === 21) {
      togglePlay();
      showToast(audio.isPlaying ? 'MIDI A0: Play' : 'MIDI A0: Stop');
    } else if (midi === 22) {
      soloAnalyzer.reset();
      el.soloLiveDot?.classList.remove('live');
      renderSoloDashboard();
      showToast('MIDI Bb0: Solo Lab reiniciado');
    } else if (midi === 23) {
      const nextLvl = (audio.manualDynamicLevel % 3) + 1;
      audio.manualDynamicLevel = nextLvl;
      audio.currentChorusLevel = nextLvl;
      audio.dynamicsMode = 'manual';
      el.dynamicsMode.value = 'manual';
      el.dynButtons.forEach(b => b.classList.toggle('active', parseInt(b.dataset.lvl, 10) === nextLvl));
      showToast(`MIDI B0: Dinámica ${nextLvl === 1 ? 'Suave' : nextLvl === 2 ? 'Medio' : 'Intenso'}`);
    }
    return;
  }

  // 1. Fire audio FIRST with zero DOM blocking for minimum latency!
  audio.liveNoteOn(midi, velocity);
  if (asyncJam.isRecording) {
    asyncJam.recordNoteOn(midi, velocity, audio.getTransportPosition());
  }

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

  if (practiceCoach.mode !== 'off') {
    practiceCoach.recordNote(midi, {
      bar: selectedBarIdx,
      beat: activeBeatIdx,
      chordSymbol: activeChordSymbol,
      useFlats,
      isPlaying: audio.isPlaying,
    });
  }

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

function encodeSongToHash(song) {
  const payload = {
    t: song.title, c: song.composer, k: song.key, s: audio.style,
    bpm: audio.tempo, ts: song.timeSignature || 4,
    b: song.bars.map(b => {
      const o = { c: b.chords };
      if (b.section) o.s = b.section;
      if (b.cue) o.q = b.cue;
      if (b.repeatStart) o.rs = 1;
      if (b.repeatEnd) o.re = 1;
      if (b.ending) o.e = b.ending;
      return o;
    }),
  };
  const json = JSON.stringify(payload);
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeSongFromHash(hashStr) {
  try {
    const b64 = hashStr.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(b64)));
    const p = JSON.parse(json);
    if (!p || !Array.isArray(p.b) || p.b.length === 0) return null;
    return {
      id: `shared-${Date.now()}`,
      title: p.t || 'Arreglo Compartido',
      composer: p.c || 'Compartido por enlace',
      key: p.k || 'C',
      style: p.s || 'swing',
      tempo: p.bpm || 130,
      timeSignature: p.ts || 4,
      bars: p.b.map(x => {
        const bar = { chords: x.c || ['Cmaj7'] };
        if (x.s) bar.section = x.s;
        if (x.q) bar.cue = x.q;
        if (x.rs) bar.repeatStart = true;
        if (x.re) bar.repeatEnd = true;
        if (x.e) bar.ending = x.e;
        return bar;
      }),
    };
  } catch { return null; }
}

el.btnShareApp?.addEventListener('click', async () => {
  const song = getActiveSong();
  const base = window.location.origin + window.location.pathname;
  const url = song ? `${base}#song=${encodeSongToHash(song)}` : window.location.href;
  try {
    if (navigator.share) {
      await navigator.share({ title: `JazzLab — ${song?.title || 'Estudio'}`, text: 'Abre este arreglo en JazzLab Studio:', url });
      return;
    }
    await navigator.clipboard.writeText(url);
    showToast(`Enlace de "${song?.title || 'JazzLab'}" copiado para compartir`);
  } catch {
    showToast('Enlace listo en la barra de direcciones');
    window.location.hash = song ? `song=${encodeSongToHash(song)}` : '';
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
audio.onBeat = ({ bar, beat, inCountIn, chorus, maxChoruses, chordSymbol, isSilent, isDrumSolo, tradingStatusText, tempo, activeStyle, dynamicLabel }) => {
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
    el.tradingBanner?.classList.add('hidden');
  } else {
    const chorusStr = maxChoruses > 0 ? `${chorus}/${maxChoruses}` : `${chorus}`;
    const styleNote = audio.altMode !== 'off' ? ` · ${activeStyle}` : '';
    el.statusBadge.textContent = isSilent
      ? `Compás ${bar + 1} · MUDO`
      : `Vuelta ${chorusStr} · ${dynamicLabel || ''}${styleNote}`;
    const curLvl = audio.dynamicsMode === 'manual' ? audio.manualDynamicLevel : (audio.dynamicsMode === 'off' ? 2 : audio.currentChorusLevel);
    el.dynButtons.forEach(b => b.classList.toggle('active', parseInt(b.dataset.lvl, 10) === curLvl));
    if (practiceCoach.mode !== 'off') {
      const s = getActiveSong();
      const useF = prefersFlats(transposeKeyName(s?.key || 'C', audio.transpose));
      practiceCoach.enterBar(bar, chordSymbol, useF, true);
    }
    el.silentBanner.classList.toggle('hidden', !isSilent);
    if (el.tradingBanner) {
      if (tradingStatusText) {
        el.tradingBanner.textContent = tradingStatusText;
        el.tradingBanner.classList.toggle('drum-solo', Boolean(isDrumSolo));
        el.tradingBanner.classList.remove('hidden');
      } else {
        el.tradingBanner.classList.add('hidden');
      }
    }
    selectedBarIdx = bar;
    activeBeatIdx = beat;
    if (activeView === 'chart') {
      renderChart(bar, beat, isSilent);
      if (beat === 0) autoScrollToActiveBar(bar);
    }
    inspectBar(bar, chordSymbol);
  }
};

audio.onStop = () => {
  practiceCoach.flushCurrentBar();
  if (asyncJam.isRecording) {
    const saved = asyncJam.stopRecording(true);
    if (saved) showToast(`Toma guardada: ${saved.author} (${saved.notes.length} notas)`);
  }
  el.btnPlay.classList.remove('playing');
  el.playIcon.textContent = '▶';
  el.playLabel.textContent = 'Play';
  el.statusBadge.textContent = 'Listo';
  el.silentBanner.classList.add('hidden');
  el.tradingBanner?.classList.add('hidden');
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
  el.soundStatus.style.cursor = isReady ? 'default' : 'pointer';
  el.soundStatus.title = isReady ? 'Instrumentos HD cargados' : 'Haz clic para reintentar la carga de muestras HD';
};

if (el.soundStatus) {
  el.soundStatus.addEventListener('click', () => {
    if (!audio.samplesLoaded && !audio.samplesLoading) {
      audio.loadRealInstruments();
    }
  });
}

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
  if (!audio.isPlaying) {
    audio.currentChorusLevel = audio.resolveInitialChorusLevel();
    el.dynButtons.forEach(b => b.classList.toggle('active', parseInt(b.dataset.lvl, 10) === audio.currentChorusLevel));
  }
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
// Blind Mode, Multitrack MIDI Export, Trading, Shedding Lab, Bar Popover & Hands-Free
// ============================================================================
el.blindModeSelect?.addEventListener('change', () => {
  blindMode = el.blindModeSelect.value;
  renderChart();
});

function setTradingMode(val) {
  audio.tradingMode = val;
  if (el.tradingMode) el.tradingMode.value = val;
  if (el.tradingQuickSelect) el.tradingQuickSelect.value = val;
  if (val === 'off') el.tradingBanner?.classList.add('hidden');
  else showToast(`Trading ${val === '4s' ? 'Fours (4+4)' : 'Eights (8+8)'} activado`);
}

el.tradingMode?.addEventListener('change', () => setTradingMode(el.tradingMode.value));
el.tradingQuickSelect?.addEventListener('change', () => setTradingMode(el.tradingQuickSelect.value));

// ============================================================================
// Async Remote Jam UI & Synced Playback
// ============================================================================
audio.onScheduleBeat = (info) => {
  asyncJam.scheduleBeat(info, audio, (midi, isOn) => {
    const keyEl = piano.keyElements?.get(midi);
    if (keyEl) keyEl.classList.toggle('is-midi', isOn);
  });
};

function updateJamTurnOptions() {
  if (!el.jamTurnSelect) return;
  const sug = asyncJam.getNextSuggestedTurn();
  if (asyncJam.mode === 'chorus') {
    const maxCh = Math.max(4, sug.chorus + 1);
    el.jamTurnSelect.innerHTML = Array.from({ length: maxCh }, (_, i) =>
      `<option value="${i + 1}">Chorus ${i + 1}</option>`
    ).join('');
    el.jamTurnSelect.value = String(sug.chorus);
  } else {
    const span = asyncJam.mode === 'trade4' ? 4 : 8;
    el.jamTurnSelect.innerHTML = `
      <option value="A">Bloque A (compases 1–${span})</option>
      <option value="B">Bloque B (compases ${span + 1}–${span * 2})</option>
    `;
    el.jamTurnSelect.value = sug.slot;
  }
}

function renderJamPanel() {
  if (el.jamCountBadge) {
    el.jamCountBadge.textContent = String(asyncJam.takes.length);
    el.jamCountBadge.classList.toggle('hidden', asyncJam.takes.length === 0);
  }
  if (el.jamModeSelect) el.jamModeSelect.value = asyncJam.mode;
  if (el.btnJamRec) {
    el.btnJamRec.classList.toggle('recording', asyncJam.isRecording);
    el.btnJamRec.textContent = asyncJam.isRecording ? '■ Detener y guardar toma' : '● Grabar mi turno';
  }
  if (el.jamRecStatus) {
    if (asyncJam.isRecording && asyncJam.activeRec) {
      const turnTxt = asyncJam.mode === 'chorus'
        ? `Chorus ${asyncJam.activeRec.chorus}`
        : `Bloque ${asyncJam.activeRec.slot}`;
      el.jamRecStatus.textContent = `Grabando a ${asyncJam.activeRec.author} (${turnTxt})...`;
    } else {
      el.jamRecStatus.textContent = asyncJam.takes.length
        ? `${asyncJam.takes.length} toma(s) sincronizadas · Pulsa Play para escuchar el Jam`
        : 'Conecta MIDI o usa el piano en pantalla';
    }
  }
  if (!el.jamTakesList) return;
  if (!asyncJam.takes.length) {
    el.jamTakesList.innerHTML = '<div class="jam-empty muted">Aún no hay tomas grabadas. Pulsa «Grabar mi turno», improvisa sobre el backing track y comparte el enlace con otro músico.</div>';
    return;
  }
  const instLabels = { piano: 'Piano', guitar: 'Guitarra', bass: 'Bajo' };
  el.jamTakesList.innerHTML = asyncJam.takes.map(t => {
    const turnLabel = t.slot === 'all' ? `Chorus ${t.chorus}` : `Bloque ${t.slot}`;
    return `
      <div class="jam-take-chip ${t.muted ? 'is-muted' : ''}">
        <span class="jam-take-dot" style="background:${t.color}"></span>
        <div class="jam-take-meta">
          <strong>${escapeHtml(t.author)}</strong>
          <span>${instLabels[t.instrument] || t.instrument} · ${turnLabel} · ${t.notes.length} notas</span>
        </div>
        <button type="button" class="jam-take-btn" data-jam-mute="${t.id}" title="${t.muted ? 'Activar' : 'Silenciar'}">${t.muted ? 'Mute' : 'On'}</button>
        <button type="button" class="jam-take-btn" data-jam-del="${t.id}" title="Eliminar toma">✕</button>
      </div>
    `;
  }).join('');

  el.jamTakesList.querySelectorAll('[data-jam-mute]').forEach(btn => {
    btn.addEventListener('click', () => asyncJam.toggleMute(btn.dataset.jamMute));
  });
  el.jamTakesList.querySelectorAll('[data-jam-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      asyncJam.deleteTake(btn.dataset.jamDel);
      updateJamTurnOptions();
    });
  });
}

asyncJam.onChange = () => renderJamPanel();

el.btnOpenJam?.addEventListener('click', () => {
  el.jamPanel?.classList.toggle('hidden');
  updateJamTurnOptions();
  renderJamPanel();
});
el.btnCloseJam?.addEventListener('click', () => el.jamPanel?.classList.add('hidden'));

el.jamModeSelect?.addEventListener('change', () => {
  asyncJam.setMode(el.jamModeSelect.value);
  updateJamTurnOptions();
});

el.btnJamRec?.addEventListener('click', () => {
  if (asyncJam.isRecording) {
    const saved = asyncJam.stopRecording(true);
    if (audio.isPlaying) audio.stop(false);
    updateJamTurnOptions();
    if (saved) showToast(`Toma guardada: ${saved.author} (${saved.notes.length} notas)`);
    else showToast('No se grabaron notas en esta toma');
    return;
  }
  const author = (el.jamAuthorInput?.value || '').trim() || `Músico ${asyncJam.takes.length + 1}`;
  const instrument = el.jamInstSelect?.value || 'piano';
  const turnVal = el.jamTurnSelect?.value || '1';
  const isChorus = asyncJam.mode === 'chorus';
  asyncJam.startRecording({
    author,
    instrument,
    chorus: isChorus ? parseInt(turnVal, 10) || 1 : 0,
    slot: isChorus ? 'all' : turnVal,
  });
  // Auto-start playback so recording is synced to the backing track!
  if (!audio.isPlaying) {
    audio.start();
    el.btnPlay.classList.add('playing');
    el.playIcon.textContent = '■';
    el.playLabel.textContent = 'Stop';
  }
});

el.btnJamShare?.addEventListener('click', async () => {
  const song = getActiveSong();
  if (!song) return;
  if (!asyncJam.takes.length) {
    showToast('Graba al menos una toma antes de compartir el enlace de Jam');
    return;
  }
  const hash = asyncJam.encodeToHash(song, {
    style: audio.style,
    tempo: audio.tempo,
    transpose: audio.transpose,
  });
  const url = `${window.location.origin}${window.location.pathname}${hash}`;
  if (url.length > 14000) {
    showToast('Sesión muy larga para enlace URL — usa «Guardar» (.jazzjam) para compartirla');
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast(`Enlace de Jam copiado (${asyncJam.takes.length} toma(s)) — pégalo en WhatsApp o Discord`);
  } catch {
    window.location.hash = hash;
    showToast('Enlace de Jam listo en la barra de direcciones');
  }
});

el.btnJamExport?.addEventListener('click', () => {
  const song = getActiveSong();
  if (!song) return;
  const blob = asyncJam.exportJsonBlob(song, {
    style: audio.style,
    tempo: audio.tempo,
    transpose: audio.transpose,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${song.title.replace(/[^a-z0-9]/gi, '_')}.jazzjam`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('Sesión .jazzjam descargada');
});

el.btnJamImport?.addEventListener('click', () => el.jamFileInput?.click());
el.jamFileInput?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data?.song?.bars) throw new Error('Formato inválido');
    const imported = { ...data.song, id: 'jam-' + Date.now().toString(36) };
    songs.unshift(imported);
    saveSongs();
    selectSong(imported.id);
    if (data.meta?.tempo) { audio.tempo = data.meta.tempo; el.tempoInput.value = data.meta.tempo; }
    if (data.meta?.style) { audio.style = data.meta.style; el.styleSelect.value = data.meta.style; }
    if (typeof data.meta?.transpose === 'number') { audio.transpose = data.meta.transpose; renderChart(); }
    asyncJam.loadTakes(data.mode || 'chorus', data.takes || []);
    el.jamPanel?.classList.remove('hidden');
    updateJamTurnOptions();
    showToast(`Jam cargado: ${imported.title} (${asyncJam.takes.length} tomas)`);
  } catch {
    showToast('No se pudo leer el archivo .jazzjam');
  }
  e.target.value = '';
});

el.handsFreeMidiToggle?.addEventListener('change', () => {
  handsFreeMidi = el.handsFreeMidiToggle.checked;
  if (handsFreeMidi) showToast('Manos libres activo: A0=Play/Stop · Bb0=Reset Solo · B0=Dinámica');
});

el.btnExportMidi?.addEventListener('click', () => {
  const song = getActiveSong();
  if (!song) return;
  const blob = exportSongToMidiBlob(song, {
    tempo: audio.tempo,
    transpose: audio.transpose,
    style: audio.style,
    swingRatio: audio.swingRatio,
    choruses: audio.maxChoruses > 0 ? audio.maxChoruses : 2,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(song.title || 'jazzlab').replace(/[^a-z0-9_-]+/gi, '_')}.mid`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('MIDI multipista descargado (arrástralo a Ableton)');
});

// Shedding Lab (12-Key Drill Generator)
el.btnDrills?.addEventListener('click', () => {
  el.drillsModal?.classList.remove('hidden');
});

el.btnGenerateDrill?.addEventListener('click', () => {
  const drill = generateDrillSong({
    pattern: el.drillPattern.value,
    cycle: el.drillCycle.value,
    startKey: el.drillKey.value,
    tempo: parseInt(el.drillTempo.value, 10) || 124,
    style: audio.style,
  });
  songs.unshift(drill);
  saveSongs();
  el.drillsModal?.classList.add('hidden');
  selectSong(drill.id);
  const chosenCoach = el.drillCoachMode?.value || 'off';
  setCoachMode(chosenCoach);
  showToast(`Ejercicio generado: ${drill.title}`);
});

// ============================================================================
// Live Practice Coach / Exercise Evaluator UI
// ============================================================================
function renderCoachUi(summary) {
  if (!el.coachBar) return;
  el.coachBar.classList.toggle('hidden', !summary.active);
  if (el.coachModeSelect) el.coachModeSelect.value = summary.mode;
  if (el.coachScoreVal) el.coachScoreVal.textContent = summary.avgScore !== null ? `${summary.avgScore}%` : '—';
  if (el.coachPassedVal) el.coachPassedVal.textContent = `${summary.passed}/${summary.total}`;
  if (el.coachStreakVal) el.coachStreakVal.textContent = String(summary.streak);
  if (el.coachFeedback) {
    el.coachFeedback.textContent = summary.lastFeedback;
    el.coachFeedback.classList.remove('is-pass', 'is-warn', 'is-miss');
    if (summary.lastStatus === 'pass') el.coachFeedback.classList.add('is-pass');
    else if (summary.lastStatus === 'warn') el.coachFeedback.classList.add('is-warn');
    else if (summary.lastStatus === 'miss') el.coachFeedback.classList.add('is-miss');
  }

  // Paint live pass / warn / miss badges onto evaluated chart bars
  applyCoachBadgesToChart(summary);
}

function applyCoachBadgesToChart(summary) {
  const cells = el.chordChart?.querySelectorAll('.bar-cell');
  if (!cells) return;
  cells.forEach((cell) => {
    const idx = parseInt(cell.dataset.bar, 10);
    const res = summary.active ? summary.barResults.get(idx) : null;
    cell.classList.remove('coach-pass', 'coach-warn', 'coach-miss');
    let badge = cell.querySelector('.coach-bar-badge');
    if (res) {
      cell.classList.add(`coach-${res.status}`);
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'coach-bar-badge';
        cell.appendChild(badge);
      }
      badge.textContent = res.status === 'pass' ? '✓' : res.status === 'warn' ? '~' : '✕';
      badge.title = res.detail;
    } else if (badge) {
      badge.remove();
    }
  });
}

function setCoachMode(mode) {
  practiceCoach.setMode(mode);
  renderCoachUi(practiceCoach.getSummary());
}

practiceCoach.onUpdate = (summary) => renderCoachUi(summary);
el.coachModeSelect?.addEventListener('change', () => setCoachMode(el.coachModeSelect.value));
el.btnCoachReset?.addEventListener('click', () => practiceCoach.reset());
el.btnCoachClose?.addEventListener('click', () => setCoachMode('off'));

// Floating Bar Popover (Reharmonize + Rehearsal Cue)
function openBarPopover(barIdx, clientX, clientY) {
  const song = getActiveSong();
  if (!song || !song.bars[barIdx] || !el.barPopover) return;
  popoverBarIdx = barIdx;
  const bar = song.bars[barIdx];
  const effectiveKey = transposeKeyName(song.key || 'C', audio.transpose);
  const useFlats = prefersFlats(effectiveKey);
  const curChord = transposeChordSymbol(bar.chords[0] || '', audio.transpose, useFlats);
  const nextBar = song.bars[(barIdx + 1) % song.bars.length];
  const nextChord = transposeChordSymbol(nextBar?.chords?.[0] || '', audio.transpose, useFlats);

  el.popBarTitle.textContent = `Compás ${barIdx + 1} · ${curChord}`;
  el.popCueInput.value = bar.cue || '';

  const suggestions = getReharmSuggestions(curChord, nextChord, useFlats);
  let html = suggestions.map((s, i) => `
    <button type="button" class="reharm-opt" data-reharm-idx="${i}">
      <div class="reharm-opt-top">
        <strong>${escapeHtml(s.label)}</strong>
        <span class="reharm-opt-chords">${escapeHtml(s.chords.join('  '))}</span>
      </div>
      <small>${escapeHtml(s.desc)}</small>
    </button>
  `).join('');

  if (bar.origChords) {
    html += `
      <button type="button" class="reharm-opt" data-reharm-restore="1">
        <div class="reharm-opt-top">
          <strong>Restaurar original</strong>
          <span class="reharm-opt-chords">${escapeHtml(bar.origChords.join('  '))}</span>
        </div>
      </button>
    `;
  }
  el.popReharmList.innerHTML = html || '<span class="muted">Sin sugerencias para este acorde.</span>';

  el.popReharmList.querySelectorAll('[data-reharm-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sug = suggestions[parseInt(btn.dataset.reharmIdx, 10)];
      if (!sug) return;
      if (!bar.origChords) bar.origChords = [...bar.chords];
      // Store untransposed relative to song key if transposed
      bar.chords = sug.chords.map(c => transposeChordSymbol(c, -audio.transpose, prefersFlats(song.key || 'C')));
      saveSongs();
      renderChart();
      inspectBar(barIdx);
      closeBarPopover();
      showToast(`Compás ${barIdx + 1}: ${sug.label}`);
    });
  });

  el.popReharmList.querySelector('[data-reharm-restore]')?.addEventListener('click', () => {
    if (bar.origChords) {
      bar.chords = [...bar.origChords];
      delete bar.origChords;
      saveSongs();
      renderChart();
      inspectBar(barIdx);
      closeBarPopover();
      showToast(`Compás ${barIdx + 1} restaurado`);
    }
  });

  el.barPopover.classList.remove('hidden');
  const pw = el.barPopover.offsetWidth || 300;
  const ph = el.barPopover.offsetHeight || 280;
  const x = Math.min(window.innerWidth - pw - 12, Math.max(12, clientX));
  const y = Math.min(window.innerHeight - ph - 12, Math.max(12, clientY));
  el.barPopover.style.left = `${x}px`;
  el.barPopover.style.top = `${y}px`;
}

function closeBarPopover() {
  el.barPopover?.classList.add('hidden');
  popoverBarIdx = -1;
}

el.btnClosePopover?.addEventListener('click', closeBarPopover);
el.btnSaveCue?.addEventListener('click', () => {
  const song = getActiveSong();
  if (!song || popoverBarIdx < 0 || !song.bars[popoverBarIdx]) return;
  const val = el.popCueInput.value.trim();
  if (val) song.bars[popoverBarIdx].cue = val;
  else delete song.bars[popoverBarIdx].cue;
  saveSongs();
  renderChart();
  closeBarPopover();
});

document.addEventListener('click', (e) => {
  if (popoverBarIdx >= 0 && el.barPopover && !el.barPopover.contains(e.target) && !e.target.closest('.bar-more-btn')) {
    closeBarPopover();
  }
});

// ============================================================================
// Interactive Guided Tutorial (Toggleable Spotlight Notes)
// ============================================================================
const tutorial = new GuidedTutorial([
  {
    selector: '.transport-bar',
    title: 'Transporte, Pulso y Estilo',
    body: 'Controla Play/Stop (tecla Espacio), BPM, ritmo (Swing, Bossa, Latin, 5/4, 7/8...), tonalidad, límite de vueltas y el botón rápido «Piano Comp» para silenciar el piano del trío cuando tocas tú.',
    onEnter: () => setActiveView('chart'),
  },
  {
    selector: '#coach-mode-select',
    title: 'Evaluador de Ejercicios en Vivo',
    body: 'Elige qué quieres que JazzLab monitoree mientras tocas por MIDI (o en el piano): Acordes/Voicings, Guide Tones (3ª y 7ª), Cambios de Solo o Escalas. Marca cada compás en verde, ámbar o rojo con feedback instantáneo.',
  },
  {
    selector: '.sidebar-actions',
    title: 'Biblioteca, iReal Pro y Ejercicios en 12 Tonos',
    body: 'Crea tus propios charts con «Nuevo», importa temas o playlists de iReal Pro con «iReal», o genera rutinas automáticas (II-V-I, Coltrane, Backdoor) en las 12 tonalidades desde «Ejercicios».',
  },
  {
    selector: '#chord-chart',
    title: 'Chart Interactivo, Rearmonización y Notas',
    body: 'Haz clic en cualquier compás para ver su escala y voicing. Usa clic derecho (o el botón ⋯ de cada compás) para escribir notas de ensayo o probar rearmonizaciones en 1 clic. Usa Shift + clic para crear un loop.',
  },
  {
    selector: '#blind-mode-select',
    title: 'Modo Sin Mirar (Entrenamiento Auditivo)',
    body: 'Oculta el 50% o el 100% de los acordes para entrenar tu oído y memoria armónica. Si te pierdes en un compás, pasa el cursor por encima para espiarlo temporalmente.',
  },
  {
    selector: '#trading-quick-select',
    title: 'Trading Fours & Eights con la Batería',
    body: 'Alterna automáticamente 4 u 8 compases tocando con la banda y 4 u 8 compases de solo de batería (manteniendo el hi-hat en 2 y 4) para practicar conversación rítmica.',
  },
  {
    selector: '#btn-open-jam',
    title: 'Jam Remoto Asíncrono',
    body: 'Abre el estudio de Jam para grabar tu turno MIDI sincronizado al pulso (por Chorus o Trading 4s/8s) y copiar un enlace listo para WhatsApp o Discord para que otros músicos graben su turno encima.',
  },
  {
    selector: '#btn-export-midi',
    title: 'Exportar MIDI Multipista (.mid)',
    body: 'Descarga el acompañamiento completo en un archivo .mid con 4 pistas separadas (Contrabajo, Piano, Guitarra y Batería) listo para arrastrar directo a Ableton u otro DAW.',
  },
  {
    selector: '#tab-solo',
    title: 'Solo Lab (Análisis MIDI en Vivo)',
    body: 'Cambia a esta pestaña y toca con tu teclado MIDI para analizar en tiempo real tus Guide Tones (3ª y 7ª), tensiones, arpegios, ritmo y ver un mapa de calor armónico compás por compás.',
  },
  {
    selector: '#btn-midi-audio-quick',
    title: 'Audio MIDI (Ableton / VST) y Sustain',
    body: 'Si tocas usando tus propios plugins en Ableton o el sonido de tu piano digital, apaga «Audio MIDI» para que no suene doble mientras JazzLab sigue analizando tus notas y grabando tus Jams.',
  },
  {
    selector: '#dynamics-mode',
    title: 'Dinámica de Banda y Herramientas de Práctica',
    body: 'Configura «Head Medio → Solo en olas» para que el tema respire cada vuelta, alterna entre 2 estilos, activa compases mudos para tu pulso interno o sube el tempo y transpone automáticamente.',
  },
  {
    selector: '.piano-dock',
    title: 'Piano Virtual Interactivo',
    body: 'Muestra en tiempo real los Guide Tones (3ª y 7ª), la escala recomendada, voicings rootless y las teclas que tocas por MIDI (o las que grabaron tus amigos en un Jam Remoto).',
  },
], {
  onToggle: (isActive) => {
    el.btnTutorial?.classList.toggle('is-active', isActive);
    if (el.btnTutorial) el.btnTutorial.textContent = isActive ? '✕ Salir Guía' : '? Tutorial';
  },
});

el.btnTutorial?.addEventListener('click', () => tutorial.toggle());

// ============================================================================
// Init (including URL #song=... shared arrangement loader!)
// ============================================================================
piano.initMidi(el.midiStatus, el.sustainStatus);
if (window.location.hash.startsWith('#jam=')) {
  try {
    const jamData = AsyncJamManager.decodeFromHash(window.location.hash);
    if (jamData?.song) {
      songs.unshift(jamData.song);
      saveSongs();
      selectSong(jamData.song.id);
      if (jamData.meta?.transpose) { audio.transpose = jamData.meta.transpose; renderChart(); }
      asyncJam.loadTakes(jamData.mode, jamData.takes);
      el.jamPanel?.classList.remove('hidden');
      updateJamTurnOptions();
      showToast(`Jam Remoto cargado: ${jamData.song.title} (${jamData.takes.length} toma(s))`);
    } else if (songs.length > 0) {
      selectSong(songs[0].id);
    }
  } catch {
    if (songs.length > 0) selectSong(songs[0].id);
  }
} else if (window.location.hash.startsWith('#song=')) {
  const shared = decodeSongFromHash(window.location.hash.slice(6));
  if (shared) {
    songs.unshift(shared);
    saveSongs();
    selectSong(shared.id);
    showToast(`Arreglo compartido cargado: ${shared.title}`);
  } else if (songs.length > 0) {
    selectSong(songs[0].id);
  }
} else if (songs.length > 0) {
  selectSong(songs[0].id);
}

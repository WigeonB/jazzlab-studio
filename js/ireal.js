// ============================================================================
// JazzLab Studio — iReal Pro (irealb://) URL & Playlist Decoder
// Faithful implementation of iReal Pro 1r34LbKcu7 obfusc50 + chart parser
// ============================================================================

const MAGIC_PREFIX = '1r34LbKcu7';

/**
 * Unobfuscate iReal Pro 50-char block scrambled chord body
 */
function unobfuscate(str) {
  let s = str;
  let r = '';
  while (s.length > 50) {
    const p = s.substring(0, 50);
    s = s.substring(50);
    if (s.length < 2) {
      r += p;
    } else {
      r += obfusc50(p);
    }
  }
  r += s;
  return r;
}

function obfusc50(s) {
  const arr = s.split('');
  // Swap 0..4 with 49..45
  for (let i = 0; i < 5; i++) {
    const tmp = arr[i];
    arr[i] = arr[49 - i];
    arr[49 - i] = tmp;
  }
  // Swap 10..23 with 39..26
  for (let i = 10; i < 24; i++) {
    const tmp = arr[i];
    arr[i] = arr[49 - i];
    arr[49 - i] = tmp;
  }
  return arr.join('');
}

function mapIRealStyle(styleStr = '') {
  const s = styleStr.toLowerCase();
  if (s.includes('6/8') || (s.includes('soul') && s.includes('slow'))) return 'soul-6-8';
  if (s.includes('waltz') || s.includes('3/4')) return 'jazz-waltz';
  if (s.includes('samba')) return 'samba';
  if (s.includes('bossa')) return 'bossa';
  if (s.includes('afro') || s.includes('latin') || s.includes('salsa') || s.includes('mambo') || s.includes('bolero') || s.includes('cha')) return 'afro-cuban';
  if (s.includes('ballad') || s.includes('slow')) return 'ballad';
  if (s.includes('funk') || s.includes('rock') || s.includes('soul') || s.includes('pop') || s.includes('r&b')) return 'funk-jazz';
  if (s.includes('even') || s.includes('ecm') || s.includes('straight')) return 'even-8ths';
  if (s.includes('up') || s.includes('fast') || s.includes('bebop') || s.includes('burn')) return 'up-swing';
  if (s.includes('two') || s.includes('2 feel') || s.includes('dixie') || s.includes('gypsy')) return 'two-feel';
  return 'swing';
}

function normalizeIRealChord(token, lastChord = 'Cmaj7') {
  if (!token) return null;
  let c = token.trim();
  if (!c) return null;

  // Handle slash bass continuation like W/G (previous chord over new bass)
  if (/^W\/[A-G][b#]?$/.test(c)) {
    const base = lastChord.split('/')[0];
    return base + c.slice(1);
  }

  // Ignore non-chord markers
  if (/^(p|n|x|r|W|Q|S|U|f|l|s|Y+|N\d|\*[A-Za-z]|T\d\d)$/.test(c)) return null;

  // Strip stray leading/trailing control chars
  c = c.replace(/^(\*[A-Za-z]|T\d\d|N\d|[QSUflsY,])+/, '');
  c = c.replace(/[,QSUflsY]+$/, '');
  if (!c) return null;

  // Convert iReal chord notation to standard readable jazz notation
  // Order matters: -^7 -> mMaj7 before - -> m and ^7 -> maj7
  c = c
    .replace(/-\^7/g, 'mMaj7')
    .replace(/-\^9/g, 'mMaj7')
    .replace(/\^7/g, 'maj7')
    .replace(/\^9/g, 'maj9')
    .replace(/\^13/g, 'maj13')
    .replace(/\^/g, 'maj7')
    .replace(/h7/g, 'm7b5')
    .replace(/h9/g, 'm7b5')
    .replace(/h/g, 'm7b5')
    .replace(/o7/g, 'dim7')
    .replace(/o/g, 'dim7')
    .replace(/-/g, 'm')
    .replace(/t/g, 'sus')
    .replace(/add/g, '');

  // Must start with valid note letter A-G
  if (!/^[A-G]([b#])?/.test(c)) return null;
  return c;
}

function parseChordProgression(raw) {
  let body = raw || '';

  // 1. Unobfuscate if magic prefix is present
  if (body.startsWith(MAGIC_PREFIX)) {
    body = unobfuscate(body.slice(MAGIC_PREFIX.length));
  }

  // 2. Expand iReal Pro shorthand tokens (case-sensitive!)
  body = body
    .replace(/Kcl/g, '| x ')
    .replace(/LZ/g, ' | ')
    .replace(/XyQ/g, '   ');

  // 3. Detect time signature (T44 -> 4, T34 -> 3, T68 -> 3, etc.)
  let timeSignature = 4;
  const tsMatch = body.match(/T(\d)(\d)/);
  if (tsMatch) {
    const num = parseInt(tsMatch[1], 10);
    if (num === 3 || num === 6) timeSignature = 3;
    else if (num >= 2 && num <= 7) timeSignature = num;
  }

  // 4. Remove text annotations <...> and alternate chords in parentheses (...)
  body = body
    .replace(/<[^>]*>/g, ' ')
    .replace(/\([^)]*\)/g, ' ');

  // 5. Tokenize preserving barline delimiters: | [ ] { } Z
  const tokens = body.split(/([\|\[\]\{\}Z])/);
  const bars = [];
  let pendingSection = null;
  let pendingRepeatStart = false;
  let activeEnding = null; // 1, 2, 3 while inside a volta bracket
  let lastChords = ['Cmaj7'];

  for (const rawTok of tokens) {
    if (!rawTok) continue;

    // Handle barline delimiters
    if (/^[\|\[\]\{\}Z]$/.test(rawTok)) {
      if (rawTok === '{') {
        pendingRepeatStart = true;
        activeEnding = null;
      } else if (rawTok === '}') {
        if (bars.length > 0) {
          bars[bars.length - 1].repeatEnd = true;
        }
        activeEnding = null;
      } else if (rawTok === '[' || rawTok === 'Z') {
        activeEnding = null;
      }
      continue;
    }

    let text = rawTok.trim();
    if (!text) continue;

    // Extract section marker (*A, *B, *C, *D, *V, *i)
    const secMatch = text.match(/\*([A-Za-z])/);
    if (secMatch) {
      pendingSection = secMatch[1].toUpperCase();
      if (activeEnding === 2 || activeEnding === 3) activeEnding = null;
    }

    // Extract volta ending marker (N1, N2, N3)
    const endMatch = text.match(/N(\d)/);
    if (endMatch) {
      activeEnding = parseInt(endMatch[1], 10);
    }

    // Remove control codes
    text = text
      .replace(/\*[A-Za-z]/g, ' ')
      .replace(/T\d\d/g, ' ')
      .replace(/N\d/g, ' ')
      .replace(/Y+/g, ' ')
      .replace(/[QSUfls,]/g, ' ')
      .trim();

    if (!text) continue;

    const attachMeta = (barObj, isFirstInSeg = true) => {
      if (isFirstInSeg && pendingSection) {
        barObj.section = pendingSection;
        pendingSection = null;
      }
      if (isFirstInSeg && pendingRepeatStart) {
        barObj.repeatStart = true;
        pendingRepeatStart = false;
      }
      if (activeEnding) {
        barObj.ending = activeEnding;
      }
      return barObj;
    };

    // Single-bar repeat: 'x'
    if (text === 'x') {
      bars.push(attachMeta({ chords: [...lastChords] }, true));
      continue;
    }

    // Two-bar repeat: 'r'
    if (text === 'r') {
      const prev2 = bars.length >= 2 ? bars[bars.length - 2].chords : [...lastChords];
      const prev1 = bars.length >= 1 ? bars[bars.length - 1].chords : [...lastChords];
      bars.push(attachMeta({ chords: [...prev2] }, true));
      bars.push(attachMeta({ chords: [...prev1] }, false));
      lastChords = [...prev1];
      continue;
    }

    // Extract chords in this measure
    const rawChordTokens = text.split(/\s+/).filter(Boolean);
    const chords = [];
    for (const tok of rawChordTokens) {
      if (tok === 'n') {
        chords.push('NC');
        continue;
      }
      const norm = normalizeIRealChord(tok, lastChords[lastChords.length - 1]);
      if (norm) {
        chords.push(norm);
        lastChords = [norm];
      }
    }

    if (chords.length > 0) {
      if (chords.length <= 2) {
        bars.push(attachMeta({ chords }, true));
        lastChords = chords;
      } else {
        for (let i = 0; i < chords.length; i += 2) {
          const slice = chords.slice(i, i + 2);
          bars.push(attachMeta({ chords: slice }, i === 0));
          lastChords = slice;
        }
      }
    }
  }

  return { bars, timeSignature };
}

/**
 * Parse an irealb:// URL or an HTML string containing an irealb:// link.
 * Returns an array of song objects compatible with JazzLab Studio.
 */
export function parseIRealInput(input) {
  if (!input || !input.trim()) return [];
  let url = input.trim();

  // Extract irealb:// or irealbook:// from pasted HTML if present
  const hrefMatch = url.match(/ireal(?:b|book):\/\/[^"'\s<>]+/i);
  if (hrefMatch) {
    url = hrefMatch[0];
  }

  url = url.replace(/^ireal(?:b|book):\/\//i, '');
  let decoded;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    decoded = url;
  }

  // Playlist songs are separated by ===
  const rawSongs = decoded.split('===');
  const songs = [];

  for (const rawSong of rawSongs) {
    const parts = rawSong.split('=');
    if (parts.length < 7) continue;

    const title = (parts[0] || 'Tema Importado').trim();
    const composer = (parts[1] || 'iReal Pro').trim();
    const styleStr = (parts[3] || 'Medium Swing').trim();
    const keyRaw = (parts[4] || 'C').trim().replace('-', 'm');
    const progressionRaw = parts[6] || '';
    const tempoRaw = parseInt(parts[8], 10);

    const { bars, timeSignature } = parseChordProgression(progressionRaw);
    if (bars.length === 0) continue;

    let style = mapIRealStyle(styleStr);
    if (timeSignature === 3 && style === 'swing') {
      style = 'jazz-waltz';
    }

    songs.push({
      id: `ireal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      composer: composer || styleStr,
      key: keyRaw || 'C',
      style,
      tempo: Number.isFinite(tempoRaw) && tempoRaw >= 40 && tempoRaw <= 300 ? tempoRaw : 130,
      timeSignature,
      bars,
    });
  }

  return songs;
}

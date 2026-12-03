"use strict";

// コード解析・ボイシング計算・度数ユーティリティなど、DOMに依存しない純粋なロジック。
// ブラウザでは <script> で読み込んでグローバルスコープの関数/定数として使う。
// Node（ユニットテスト実行時）では CommonJS として require できるよう、末尾でexportする。

// ---------- 音名・コード品質の定義 ----------

const NOTE_PC = { C:0, D:2, E:4, F:5, G:7, A:9, B:11 };

// 各コードクオリティの構成音（ルートからの半音数とラベル）
const QUALITIES = {
  maj:        [[0,"R"],[4,"3"],[7,"5"]],
  min:        [[0,"R"],[3,"♭3"],[7,"5"]],
  dim:        [[0,"R"],[3,"♭3"],[6,"♭5"]],
  aug:        [[0,"R"],[4,"3"],[8,"♯5"]],
  maj7:       [[0,"R"],[4,"3"],[7,"5"],[11,"7"]],
  maj9:       [[0,"R"],[4,"3"],[7,"5"],[11,"7"],[2,"9"]],
  maj6:       [[0,"R"],[4,"3"],[7,"5"],[9,"6"]],
  maj69:      [[0,"R"],[4,"3"],[7,"5"],[9,"6"],[2,"9"]],
  min7:       [[0,"R"],[3,"♭3"],[7,"5"],[10,"♭7"]],
  min9:       [[0,"R"],[3,"♭3"],[7,"5"],[10,"♭7"],[2,"9"]],
  min11:      [[0,"R"],[3,"♭3"],[7,"5"],[10,"♭7"],[2,"9"],[5,"11"]],
  min6:       [[0,"R"],[3,"♭3"],[7,"5"],[9,"6"]],
  min7b5:     [[0,"R"],[3,"♭3"],[6,"♭5"],[10,"♭7"]],
  dim7:       [[0,"R"],[3,"♭3"],[6,"♭5"],[9,"♭♭7"]],
  dom7:       [[0,"R"],[4,"3"],[7,"5"],[10,"♭7"]],
  dom9:       [[0,"R"],[4,"3"],[7,"5"],[10,"♭7"],[2,"9"]],
  dom11:      [[0,"R"],[4,"3"],[7,"5"],[10,"♭7"],[2,"9"],[5,"11"]],
  dom13:      [[0,"R"],[4,"3"],[7,"5"],[10,"♭7"],[9,"13"]],
  sus4:       [[0,"R"],[5,"4"],[7,"5"]],
  dom7sus4:   [[0,"R"],[5,"4"],[7,"5"],[10,"♭7"]],
  add9:       [[0,"R"],[4,"3"],[7,"5"],[2,"9"]],
};

// クオリティ表記 → 正規名（大文字小文字を区別。M7とm7のような曖昧さに対応するため）
const EXACT_ALIAS = {
  "": "maj",
  "maj7": "maj7", "Maj7": "maj7", "MAJ7": "maj7", "ma7": "maj7", "M7": "maj7", "Δ": "maj7", "Δ7": "maj7",
  "maj9": "maj9", "M9": "maj9", "Δ9": "maj9",
  "maj6": "maj6", "6": "maj6",
  "6/9": "maj69", "69": "maj69", "maj69": "maj69",
  "m": "min", "min": "min", "-": "min",
  "m7": "min7", "min7": "min7", "-7": "min7",
  "m9": "min9", "min9": "min9", "-9": "min9",
  "m11": "min11", "min11": "min11", "-11": "min11",
  "m6": "min6", "min6": "min6", "-6": "min6",
  "m7b5": "min7b5", "m7♭5": "min7b5", "min7b5": "min7b5", "ø": "min7b5", "ø7": "min7b5", "-7b5": "min7b5",
  "dim7": "dim7", "o7": "dim7", "°7": "dim7",
  "dim": "dim", "o": "dim", "°": "dim",
  "aug": "aug", "+": "aug",
  "7": "dom7",
  "9": "dom9",
  "11": "dom11",
  "13": "dom13",
  "sus4": "sus4", "sus": "sus4",
  "7sus4": "dom7sus4", "7sus": "dom7sus4",
  "add9": "add9",
};

// 大文字小文字を無視した補助マッチ（曖昧な m/M 系は含めない）
const FALLBACK_ALIAS = {
  "maj7": "maj7", "maj9": "maj9", "maj6": "maj6",
  "min7": "min7", "min9": "min9", "min11": "min11", "min6": "min6", "min7b5": "min7b5",
  "dim7": "dim7", "dim": "dim", "aug": "aug",
  "sus4": "sus4", "7sus4": "dom7sus4", "add9": "add9",
};

// コード名の末尾に @6 / @5 / @4 を付けると、そのコードだけルートの弦を個別指定できる
const STRING_SUFFIX_TO_INDEX = { "6": 0, "5": 1, "4": 2 };

// 度数ラベル（"R"/"♭3"など）から臨時記号を除いた素の度数（"1"/"3"...）を取り出す
function bareDegree(label) {
  if (label === "R") return "1";
  return label.replace(/[♭♯]/g, "");
}

// コードの構成音から指定した度数（"1"/"3"/"5"/"7"）に一致する音を探す
function findToneForDegree(chord, degree) {
  for (const [semi, label] of chord.intervals) {
    if (bareDegree(label) === degree) {
      return { pc: (chord.rootPc + semi) % 12, label };
    }
  }
  return null;
}

// メロディの再生順（例: "1,3,5,7"）をパースする。無効な入力はデフォルトにフォールバック
function parseMelodyOrder(text) {
  const allowed = new Set(["1", "3", "5", "7"]);
  const tokens = text.split(/[,\s]+/).map((t) => t.trim()).filter((t) => allowed.has(t));
  return tokens.length ? tokens : ["1", "3", "5", "7"];
}

// ピッチクラスをメロディ用のオクターブ（コード伴奏より高い音域）の周波数に変換する
function pcToFreq(pc, octave) {
  const semitoneFromA4 = (pc - 9) + (octave - 4) * 12;
  return 440 * Math.pow(2, semitoneFromA4 / 12);
}

// 配列をシャッフルした新しい配列を返す（Fisher-Yates）
function shuffleArray(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function parseChord(token) {
  let raw = token.trim();
  if (!raw) return null;

  let rootStringOverride = null;
  const posMatch = raw.match(/@([456])\s*$/);
  if (posMatch) {
    rootStringOverride = STRING_SUFFIX_TO_INDEX[posMatch[1]];
    raw = raw.slice(0, posMatch.index).trim();
  }

  const m = raw.match(/^([A-Ga-g])([#♯b♭]?)(.*)$/);
  if (!m) return null;
  const rootLetter = m[1].toUpperCase();
  const accRaw = m[2];
  const rest = m[3].trim();
  const acc = accRaw === "♯" ? "#" : accRaw === "♭" ? "b" : accRaw;

  let rootPc = NOTE_PC[rootLetter];
  if (acc === "#") rootPc = (rootPc + 1) % 12;
  if (acc === "b") rootPc = (rootPc + 11) % 12;

  let qualityKey = EXACT_ALIAS[rest];
  if (!qualityKey) qualityKey = FALLBACK_ALIAS[rest.toLowerCase()];
  if (!qualityKey) {
    // 最終手段のヒューリスティック
    if (/^m/.test(rest) && !/^maj/i.test(rest)) qualityKey = rest.includes("7") ? "min7" : "min";
    else if (rest.includes("7")) qualityKey = "dom7";
    else qualityKey = "maj";
  }

  return {
    label: rootLetter + acc + rest,
    rootPc,
    qualityKey,
    intervals: QUALITIES[qualityKey],
    rootStringOverride,
  };
}

function parseProgression(text) {
  const raw = text.trim();
  if (!raw) return { chords: [], bad: [] };
  let tokens = raw.includes("|") ? raw.split("|") : raw.split(/[\s,]+/);
  tokens = tokens.map((t) => t.trim()).filter((t) => t.length > 0);
  const chords = [];
  const bad = [];
  for (const t of tokens) {
    const c = parseChord(t);
    if (c) chords.push(c);
    else bad.push(t);
  }
  return { chords, bad };
}

// ---------- フレットボード / ダイアグラム ----------

// string index 0 = 6弦(低いE) ... 5 = 1弦(高いe)
const STRINGS = [
  { openPc: 4, openFreq: 82.407 },
  { openPc: 9, openFreq: 110.0 },
  { openPc: 2, openFreq: 146.832 },
  { openPc: 7, openFreq: 195.998 },
  { openPc: 11, openFreq: 246.942 },
  { openPc: 4, openFreq: 329.628 },
];
const WINDOW_SIZE = 5;

function computeVoicing(chord, rootStringIndex) {
  const anchorFret = ((chord.rootPc - STRINGS[rootStringIndex].openPc) % 12 + 12) % 12;
  const toneSet = chord.intervals.map(([semi, label]) => ({
    pc: (chord.rootPc + semi) % 12,
    label,
  }));
  const voicing = STRINGS.map((str) => {
    for (let f = anchorFret; f < anchorFret + WINDOW_SIZE; f++) {
      const pc = (str.openPc + f) % 12;
      const tone = toneSet.find((t) => t.pc === pc);
      if (tone) {
        return { fret: f, label: tone.label, freq: str.openFreq * Math.pow(2, f / 12) };
      }
    }
    return { fret: null, label: null, freq: null };
  });
  return { anchorFret, voicing };
}

function colorForLabel(label) {
  if (!label) return "#999";
  if (label === "R") return "#ff5a5f";
  const bare = label.replace("♭", "").replace("♯", "");
  if (bare === "3") return "#3b82f6";
  if (bare === "5") return "#22c55e";
  if (label.includes("7")) return "#a855f7";
  return "#f59e0b";
}

function renderDiagram(svgEl, voicingResult) {
  const { anchorFret, voicing } = voicingResult;
  const svgW = 220, svgH = 260;
  const marginX = 42, marginY = 36;
  const stringGap = (svgW - marginX * 2 - 10) / (STRINGS.length - 1);
  const fretGap = (svgH - marginY * 2 - 20) / WINDOW_SIZE;

  let parts = [];
  // フレット番号ラベル
  if (anchorFret > 0) {
    parts.push(`<text x="8" y="${marginY + fretGap * 0.6}" font-size="12" fill="#555">${anchorFret}fr</text>`);
  }
  // 弦（縦線）
  for (let i = 0; i < STRINGS.length; i++) {
    const x = marginX + i * stringGap;
    parts.push(`<line x1="${x}" y1="${marginY}" x2="${x}" y2="${marginY + fretGap * WINDOW_SIZE}" stroke="#222" stroke-width="1.5"/>`);
  }
  // フレット（横線）
  for (let j = 0; j <= WINDOW_SIZE; j++) {
    const y = marginY + j * fretGap;
    const isNut = anchorFret === 0 && j === 0;
    parts.push(`<line x1="${marginX}" y1="${y}" x2="${svgW - marginX}" y2="${y}" stroke="#222" stroke-width="${isNut ? 4 : 1}"/>`);
  }
  // 各弦の音
  voicing.forEach((v, i) => {
    const x = marginX + i * stringGap;
    if (v.fret === null) {
      parts.push(`<text x="${x}" y="${marginY - 14}" font-size="13" text-anchor="middle" fill="#999">×</text>`);
      return;
    }
    const y = marginY + (v.fret - anchorFret + 0.5) * fretGap;
    const color = colorForLabel(v.label);
    parts.push(`<circle cx="${x}" cy="${y}" r="12" fill="${color}"/>`);
    parts.push(`<text x="${x}" y="${y + 4}" font-size="10" text-anchor="middle" fill="#fff" font-weight="700">${v.label}</text>`);
  });

  svgEl.innerHTML = parts.join("\n");
}

// ---------- 文字列エスケープ（プリセット名表示用） ----------

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    NOTE_PC, QUALITIES, EXACT_ALIAS, FALLBACK_ALIAS, STRING_SUFFIX_TO_INDEX,
    bareDegree, findToneForDegree, parseMelodyOrder, pcToFreq, shuffleArray,
    parseChord, parseProgression,
    STRINGS, WINDOW_SIZE, computeVoicing, colorForLabel, renderDiagram,
    escapeHtml,
  };
}

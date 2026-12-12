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

// ---------- 度数当てドリル用ユーティリティ ----------

// ピッチクラス(0-11) → 音名表示（#表記で統一）
const PC_TO_NOTE_NAME = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

// ルートからの半音数(0-11) → 度数ラベル。既存のコード品質表記(♭3,♯5,♭7等)と表記を揃える
const DEGREE_LABELS = ["1", "♭2", "2", "♭3", "3", "4", "♭5", "5", "♯5", "6", "♭7", "7"];

// 指板上の位置(弦番号0-5, フレット番号)が鳴らすピッチクラスを返す
function pitchClassAtPosition(stringIndex, fret) {
  return (STRINGS[stringIndex].openPc + fret) % 12;
}

// ルートのピッチクラスから見た、別のピッチクラスの度数ラベルを返す
function degreeForPitchClass(rootPc, pc) {
  return DEGREE_LABELS[((pc - rootPc) % 12 + 12) % 12];
}

// 指板上の位置が、指定したルートから見て何度かを返す
function degreeAtPosition(rootPc, stringIndex, fret) {
  return degreeForPitchClass(rootPc, pitchClassAtPosition(stringIndex, fret));
}

// 指板上の位置(弦番号0-5, フレット番号)が鳴らす周波数を返す
function freqAtPosition(stringIndex, fret) {
  return STRINGS[stringIndex].openFreq * Math.pow(2, fret / 12);
}

// 出題対象の弦の中からランダムに1箇所を選ぶ（stringIndices: 出題対象の弦番号の配列、fretMinを省略すると0〜numFretsの範囲）
function pickRandomPosition(stringIndices, numFrets, fretMin = 0) {
  const stringIndex = stringIndices[Math.floor(Math.random() * stringIndices.length)];
  const fret = fretMin + Math.floor(Math.random() * (numFrets - fretMin + 1));
  return { stringIndex, fret };
}

// 出題する度数をランダムに1つ選ぶ
function pickRandomDegree() {
  return DEGREE_LABELS[Math.floor(Math.random() * DEGREE_LABELS.length)];
}

// 指板全体を横向き（1弦が上、6弦が下。タブ譜と同じ並び）で描画するためのレイアウト計算
const FRET_COUNT = 12;
const FRET_MARKERS = [3, 5, 7, 9, 12];
function fretboardLayout(numFrets) {
  const marginX = 34, marginY = 20;
  const fretGap = 42, stringGap = 30;
  return {
    marginX, marginY, fretGap, stringGap,
    width: marginX * 2 + fretGap * numFrets,
    height: marginY * 2 + stringGap * (STRINGS.length - 1) + 20,
  };
}

// 弦番号・フレット番号 → SVG座標（1弦が上、6弦が下になるよう行を反転）
function fretboardPointFor(stringIndex, fret, layout) {
  const row = (STRINGS.length - 1) - stringIndex;
  return { x: layout.marginX + fret * layout.fretGap, y: layout.marginY + row * layout.stringGap };
}

// クリック/タップされたSVG座標から、最も近い「弦番号・フレット番号」の格子点を求める
function nearestFretboardPosition(x, y, layout, numFrets) {
  let fret = Math.round((x - layout.marginX) / layout.fretGap);
  fret = Math.max(0, Math.min(numFrets, fret));
  let row = Math.round((y - layout.marginY) / layout.stringGap);
  row = Math.max(0, Math.min(STRINGS.length - 1, row));
  return { stringIndex: (STRINGS.length - 1) - row, fret };
}

function renderFretboard(svgEl, { numFrets = FRET_COUNT, activeStringIndices, highlight } = {}) {
  const layout = fretboardLayout(numFrets);
  const active = new Set(activeStringIndices || STRINGS.map((_, i) => i));
  let parts = [];

  // 弦（横線）。出題対象外の弦は薄く表示
  for (let s = 0; s < STRINGS.length; s++) {
    const { y } = fretboardPointFor(s, 0, layout);
    const isActive = active.has(s);
    parts.push(`<line x1="${layout.marginX}" y1="${y}" x2="${layout.marginX + numFrets * layout.fretGap}" y2="${y}" stroke="${isActive ? "#222" : "#ddd"}" stroke-width="1.5"/>`);
  }
  // フレット（縦線）。0フレット（ナット）は太く
  for (let f = 0; f <= numFrets; f++) {
    const x = layout.marginX + f * layout.fretGap;
    parts.push(`<line x1="${x}" y1="${layout.marginY}" x2="${x}" y2="${layout.marginY + layout.stringGap * (STRINGS.length - 1)}" stroke="#222" stroke-width="${f === 0 ? 4 : 1}"/>`);
  }
  // フレット番号（インレイの目印）
  for (const f of FRET_MARKERS) {
    if (f > numFrets) continue;
    const x = layout.marginX + f * layout.fretGap;
    parts.push(`<text x="${x}" y="${layout.height - 2}" font-size="11" text-anchor="middle" fill="#666">${f}</text>`);
  }
  // ハイライト（出題中の音、または回答結果）
  if (highlight) {
    const { x, y } = fretboardPointFor(highlight.stringIndex, highlight.fret, layout);
    parts.push(`<circle cx="${x}" cy="${y}" r="13" fill="${highlight.color || "#ff5a5f"}"/>`);
    if (highlight.label) {
      parts.push(`<text x="${x}" y="${y + 4}" font-size="11" text-anchor="middle" fill="#fff" font-weight="700">${highlight.label}</text>`);
    }
  }

  svgEl.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
  svgEl.innerHTML = parts.join("\n");
}

// ---------- CAGEDシステム ----------

// 各CAGED形の、開放コード時の構成（弦index0=6弦...5=1弦）。
// nullはミュート弦。offsetは形の基準フレットからの相対フレット、labelは度数（R/3/5）。
// 開放C/A/G/E/Dコードの実音から算出した値（メジャートライアドのみ対応）。
const CAGED_SHAPES = {
  E: [
    { offset: 0, label: "R" }, { offset: 2, label: "5" }, { offset: 2, label: "R" },
    { offset: 1, label: "3" }, { offset: 0, label: "5" }, { offset: 0, label: "R" },
  ],
  A: [
    null, { offset: 0, label: "R" }, { offset: 2, label: "5" },
    { offset: 2, label: "R" }, { offset: 2, label: "3" }, { offset: 0, label: "5" },
  ],
  G: [
    { offset: 3, label: "R" }, { offset: 2, label: "3" }, { offset: 0, label: "5" },
    { offset: 0, label: "R" }, { offset: 0, label: "3" }, { offset: 3, label: "R" },
  ],
  D: [
    null, null, { offset: 0, label: "R" },
    { offset: 2, label: "5" }, { offset: 3, label: "R" }, { offset: 2, label: "3" },
  ],
  C: [
    null, { offset: 3, label: "R" }, { offset: 2, label: "3" },
    { offset: 0, label: "5" }, { offset: 1, label: "R" }, { offset: 0, label: "3" },
  ],
};

// 指板を上がるときの出現順（CAGEDの名前の由来そのもの）
const CAGED_SHAPE_ORDER = ["C", "A", "G", "E", "D"];

const CAGED_SHAPE_COLOR = { C: "#ff5a5f", A: "#4fb3ff", G: "#22c55e", E: "#a855f7", D: "#f59e0b" };

// その形が構成音を持つフレット範囲（基準フレットからの相対オフセットのmin/max）
function cagedShapeSpan(shapeKey) {
  let min = Infinity, max = -Infinity;
  for (const entry of CAGED_SHAPES[shapeKey]) {
    if (!entry) continue;
    if (entry.offset < min) min = entry.offset;
    if (entry.offset > max) max = entry.offset;
  }
  return { min, max };
}

// 指定したroot（pitch class）でその形を弾くときの基準フレット（0〜11）
function cagedShapeBaseFret(shapeKey, rootPc) {
  const def = CAGED_SHAPES[shapeKey];
  const idx = def.findIndex((e) => e !== null);
  const entry = def[idx];
  return ((rootPc - STRINGS[idx].openPc - entry.offset) % 12 + 12) % 12;
}

// 形当てクイズ用：renderDiagramにそのまま渡せる形のダイアグラムデータ
function cagedShapeDiagramData(shapeKey, rootPc, cycle = 0) {
  const def = CAGED_SHAPES[shapeKey];
  const span = cagedShapeSpan(shapeKey);
  const base = cagedShapeBaseFret(shapeKey, rootPc) + cycle * 12;
  const voicing = def.map((entry, i) => {
    if (!entry) return { fret: null, label: null, freq: null };
    const fret = base + entry.offset;
    return { fret, label: entry.label, freq: STRINGS[i].openFreq * Math.pow(2, fret / 12) };
  });
  return { anchorFret: base + span.min, voicing, base, span };
}

// 指定したrootについて、指定フレット数以内に収まる全CAGED形の出現位置を、基準フレット昇順で返す
function cagedMapInstances(rootPc, numFrets) {
  const instances = [];
  for (const shapeKey of CAGED_SHAPE_ORDER) {
    const base0 = cagedShapeBaseFret(shapeKey, rootPc);
    const span = cagedShapeSpan(shapeKey);
    for (let cycle = 0; base0 + cycle * 12 <= numFrets; cycle++) {
      instances.push({ shape: shapeKey, base: base0 + cycle * 12, span });
    }
  }
  instances.sort((a, b) => a.base - b.base);
  return instances;
}

// マップドリル用：ある形の出現位置の「代表フレット」（範囲の中央）
function cagedShapeCenterFret(instance) {
  return instance.base + Math.round((instance.span.min + instance.span.max) / 2);
}

// 指板全体マップの描画（CAGED各形の範囲を帯で表示する／出題時は位置だけをハイライトする）
function renderCagedMap(svgEl, { numFrets = 15, instances, highlightFret } = {}) {
  const layout = fretboardLayout(numFrets);
  const topPad = 20;
  const top = layout.marginY + topPad;
  const bottom = top + layout.stringGap * (STRINGS.length - 1);
  let parts = [];

  for (let s = 0; s < STRINGS.length; s++) {
    const y = top + s * layout.stringGap;
    parts.push(`<line x1="${layout.marginX}" y1="${y}" x2="${layout.marginX + numFrets * layout.fretGap}" y2="${y}" stroke="#222" stroke-width="1.5"/>`);
  }
  for (let f = 0; f <= numFrets; f++) {
    const x = layout.marginX + f * layout.fretGap;
    parts.push(`<line x1="${x}" y1="${top}" x2="${x}" y2="${bottom}" stroke="#222" stroke-width="${f === 0 ? 4 : 1}"/>`);
  }
  for (const f of FRET_MARKERS) {
    if (f > numFrets) continue;
    const x = layout.marginX + f * layout.fretGap;
    parts.push(`<text x="${x}" y="${bottom + 18}" font-size="11" text-anchor="middle" fill="#666">${f}</text>`);
  }

  if (instances) {
    instances.forEach((inst) => {
      const color = CAGED_SHAPE_COLOR[inst.shape];
      const x0 = layout.marginX + (inst.base + inst.span.min - 0.5) * layout.fretGap;
      const x1 = layout.marginX + (inst.base + inst.span.max + 0.5) * layout.fretGap;
      parts.push(`<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${bottom - top}" fill="${color}" opacity="0.16" stroke="${color}" stroke-width="2"/>`);
      parts.push(`<text x="${(x0 + x1) / 2}" y="${top - 6}" font-size="14" font-weight="700" text-anchor="middle" fill="${color}">${inst.shape}</text>`);
    });
  }

  if (highlightFret != null) {
    const x0 = layout.marginX + (highlightFret - 0.5) * layout.fretGap;
    const x1 = layout.marginX + (highlightFret + 0.5) * layout.fretGap;
    parts.push(`<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${bottom - top}" fill="#4fb3ff" opacity="0.35"/>`);
    parts.push(`<text x="${(x0 + x1) / 2}" y="${top - 6}" font-size="16" font-weight="700" text-anchor="middle" fill="#4fb3ff">?</text>`);
  }

  svgEl.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height + topPad + 18}`);
  svgEl.innerHTML = parts.join("\n");
}

// 指定したCAGED形・ルートの範囲内にある全メジャースケール構成音を弦ごとに返す
// （既存のdegreeAtPositionで範囲内を走査し、臨時記号なしの度数だけを残すだけでよい＝新しい生データは不要）
function cagedShapeScaleTones(shapeKey, rootPc, cycle = 0) {
  const def = CAGED_SHAPES[shapeKey];
  const span = cagedShapeSpan(shapeKey);
  const base = cagedShapeBaseFret(shapeKey, rootPc) + cycle * 12;
  const perString = STRINGS.map((str, i) => {
    const tones = [];
    for (let offset = span.min; offset <= span.max; offset++) {
      const label = degreeAtPosition(rootPc, i, base + offset);
      if (label.includes("♭") || label.includes("♯")) continue; // メジャースケール外の音は除外
      tones.push({ fret: base + offset, offset, label, isChordTone: !!(def[i] && def[i].offset === offset) });
    }
    return tones;
  });
  return { base, span, perString };
}

// スケール重ね合わせ図の描画。reveal=falseの間はhighlightの1音だけを「？」で表示し、
// reveal=trueで範囲内の全スケール音を表示する（コードトーンは大きく強調）
function renderCagedScale(svgEl, { base, span, perString, shapeKey, highlight, reveal = true } = {}) {
  const svgW = 220, svgH = 260;
  const marginX = 42, marginY = 36;
  const windowSize = span.max - span.min + 1;
  const stringGap = (svgW - marginX * 2 - 10) / (STRINGS.length - 1);
  const fretGap = (svgH - marginY * 2 - 20) / windowSize;
  const anchorFret = base + span.min;

  let parts = [];
  if (anchorFret > 0) {
    parts.push(`<text x="8" y="${marginY + fretGap * 0.6}" font-size="12" fill="#555">${anchorFret}fr</text>`);
  }
  for (let i = 0; i < STRINGS.length; i++) {
    const x = marginX + i * stringGap;
    parts.push(`<line x1="${x}" y1="${marginY}" x2="${x}" y2="${marginY + fretGap * windowSize}" stroke="#222" stroke-width="1.5"/>`);
  }
  for (let j = 0; j <= windowSize; j++) {
    const y = marginY + j * fretGap;
    const isNut = anchorFret === 0 && j === 0;
    parts.push(`<line x1="${marginX}" y1="${y}" x2="${svgW - marginX}" y2="${y}" stroke="#222" stroke-width="${isNut ? 4 : 1}"/>`);
  }

  perString.forEach((tones, i) => {
    const x = marginX + i * stringGap;
    tones.forEach((t) => {
      const isHighlight = !!(highlight && highlight.stringIndex === i && highlight.fret === t.fret);
      if (!reveal && !isHighlight) return;
      const y = marginY + (t.offset - span.min + 0.5) * fretGap;
      if (isHighlight && !reveal) {
        parts.push(`<circle cx="${x}" cy="${y}" r="13" fill="#4fb3ff"/>`);
        parts.push(`<text x="${x}" y="${y + 4}" font-size="13" text-anchor="middle" fill="#fff" font-weight="700">?</text>`);
        return;
      }
      const color = t.isChordTone ? CAGED_SHAPE_COLOR[shapeKey] : "#9aa4af";
      const r = t.isChordTone ? 12 : 9;
      const ring = isHighlight ? ` stroke="#fff" stroke-width="2"` : "";
      parts.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"${ring}/>`);
      parts.push(`<text x="${x}" y="${y + 4}" font-size="${t.isChordTone ? 10 : 9}" text-anchor="middle" fill="#fff" font-weight="700">${t.label}</text>`);
    });
  });

  svgEl.setAttribute("viewBox", `0 0 ${svgW} ${svgH}`);
  svgEl.innerHTML = parts.join("\n");
}

// 指定した基準フレット（今いる位置の中心）に一番近いCAGED形の出現位置を返す
// （進行追従ドリル用：コードが変わるごとに、直前の位置から一番近い形を選ぶために使う）
function cagedNearestInstance(rootPc, referenceFret, numFrets = 30) {
  const instances = cagedMapInstances(rootPc, numFrets);
  let best = null, bestDist = Infinity;
  for (const inst of instances) {
    const dist = Math.abs(cagedShapeCenterFret(inst) - referenceFret);
    if (dist < bestDist) { bestDist = dist; best = inst; }
  }
  return best;
}

// ---------- リズムドリル（2-4フィール）用 ----------

// 1バー内の拍インデックス（0始まり）が、4拍子における裏拍（2拍目・4拍目）かどうか
function isBackbeat(beatIndexInBar, beatsPerBar = 4) {
  return beatIndexInBar % 2 === 1 && beatIndexInBar < beatsPerBar;
}

// タップ時刻（秒）に最も近い拍時刻を beatTimes（秒の配列）から探し、
// そのインデックスと差分（ms。タップが遅れていれば正、早ければ負）を返す
function nearestBeatTime(tapTime, beatTimes) {
  if (!beatTimes || !beatTimes.length) return null;
  let bestIdx = 0, bestDist = Infinity;
  for (let i = 0; i < beatTimes.length; i++) {
    const dist = Math.abs(beatTimes[i] - tapTime);
    if (dist < bestDist) { bestDist = dist; bestIdx = i; }
  }
  return { index: bestIdx, deltaMs: (tapTime - beatTimes[bestIdx]) * 1000 };
}

// ズレ（ms）からタイミング判定を返す。
// |delta| <= toleranceMs: "perfect" / <= toleranceMs*3: 早ければ"early"・遅ければ"late" / それ以上: "miss"
function judgeTapDelta(deltaMs, toleranceMs = 40) {
  const abs = Math.abs(deltaMs);
  if (abs <= toleranceMs) return "perfect";
  if (abs <= toleranceMs * 3) return deltaMs < 0 ? "early" : "late";
  return "miss";
}

// 判定結果の配列（{deltaMs, judge}）から、判定ごとの件数・平均ズレを集計する
// （missは平均ズレの計算から除く：タイミングを外した=ズレの大小を測れていないため）
function summarizeTapResults(results) {
  const counts = { perfect: 0, early: 0, late: 0, miss: 0 };
  let sum = 0, judged = 0;
  for (const r of results) {
    counts[r.judge] = (counts[r.judge] || 0) + 1;
    if (r.judge !== "miss") { sum += r.deltaMs; judged++; }
  }
  return { counts, total: results.length, avgDeltaMs: judged ? sum / judged : null };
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
    PC_TO_NOTE_NAME, DEGREE_LABELS, pitchClassAtPosition, degreeForPitchClass, degreeAtPosition,
    freqAtPosition,
    pickRandomPosition, pickRandomDegree,
    FRET_COUNT, FRET_MARKERS, fretboardLayout, fretboardPointFor, nearestFretboardPosition, renderFretboard,
    CAGED_SHAPES, CAGED_SHAPE_ORDER, CAGED_SHAPE_COLOR,
    cagedShapeSpan, cagedShapeBaseFret, cagedShapeDiagramData, cagedMapInstances, cagedShapeCenterFret, renderCagedMap,
    cagedShapeScaleTones, renderCagedScale,
    cagedNearestInstance,
    isBackbeat, nearestBeatTime, judgeTapDelta, summarizeTapResults,
  };
}

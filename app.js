"use strict";

// コード解析・ボイシング計算などの純粋なロジックは logic.js に分離している。
// （index.html で logic.js → app.js の順に読み込み、同じグローバルスコープで共有する）

// ---------- オーディオ ----------

class AudioEngine {
  constructor() {
    this.ctx = null;
  }
  ensureCtx() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }
  playClick(time, accent) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = accent ? 1500 : 1000;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.35 : 0.18, time + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.03);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.04);
  }
  playChord(voicing, time, duration) {
    const ctx = this.ctx;
    voicing.forEach((v) => {
      if (v.fret === null) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = v.freq;
      const sustainEnd = time + Math.max(0.05, duration - 0.15);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.1, time + 0.03);
      gain.gain.setValueAtTime(0.1, sustainEnd);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration - 0.02);
      osc.connect(gain).connect(ctx.destination);
      osc.start(time);
      osc.stop(time + duration);
    });
  }
  // ピアノ風：倍音を重ねた減衰音（アタックは速く、高次倍音ほど早く減衰させる）
  playMelody(freq, time, duration) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.4;
    out.connect(ctx.destination);
    const partials = [
      [1, 1.0], [2, 0.5], [3, 0.28], [4, 0.14], [5, 0.09], [6, 0.05],
    ];
    partials.forEach(([mult, amp], i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq * mult;
      const decay = Math.max(0.12, duration - i * 0.03);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(amp, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
      osc.connect(gain).connect(out);
      osc.start(time);
      osc.stop(time + decay + 0.02);
    });
  }
}

// ---------- アプリ本体 / スケジューラ ----------

const engine = new AudioEngine();

const progressionInput = document.getElementById("progressionInput");
const bpmInput = document.getElementById("bpmInput");
const beatsInput = document.getElementById("beatsInput");
const positionSelect = document.getElementById("positionSelect");
const melodyOrderInput = document.getElementById("melodyOrderInput");
const melodyRandomCheckbox = document.getElementById("melodyRandomCheckbox");
const presetNameInput = document.getElementById("presetNameInput");
const presetSelect = document.getElementById("presetSelect");
const presetSaveBtn = document.getElementById("presetSaveBtn");
const presetLoadBtn = document.getElementById("presetLoadBtn");
const presetDeleteBtn = document.getElementById("presetDeleteBtn");
const presetMessage = document.getElementById("presetMessage");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const parseWarning = document.getElementById("parseWarning");
const countdownEl = document.getElementById("countdown");
const chordNameEl = document.getElementById("chordName");
const positionInfoEl = document.getElementById("positionInfo");
const melodyInfoEl = document.getElementById("melodyInfo");
const melodyOrderInfoEl = document.getElementById("melodyOrderInfo");
const barInfoEl = document.getElementById("barInfo");
const beatDotsEl = document.getElementById("beatDots");
const diagramEl = document.getElementById("diagram");

let state = null; // 再生中の状態をまとめて保持
let timerId = null;
let rafId = null;
let lastDisplayedChord = null;

const STRING_LABELS = ["6弦ルート", "5弦ルート", "4弦ルート"];

function getRootStringIndex() {
  return parseInt(positionSelect.value, 10);
}

// コードに @6/@5/@4 の個別指定があればそれを優先し、なければ共通のデフォルトを使う
function effectiveRootStringIndex(chord) {
  return chord.rootStringOverride != null ? chord.rootStringOverride : getRootStringIndex();
}

// ---------- プリセット保存（localStorage） ----------

const PRESET_STORAGE_KEY = "jazzGuitarPresets";

function loadPresets() {
  try {
    return JSON.parse(localStorage.getItem(PRESET_STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function savePresetsToStorage(presets) {
  localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(presets));
}

function refreshPresetSelect() {
  const presets = loadPresets();
  const names = Object.keys(presets).sort();
  const current = presetSelect.value;
  presetSelect.innerHTML = '<option value="">（なし）</option>' +
    names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if (names.includes(current)) presetSelect.value = current;
}

function savePreset() {
  const name = presetNameInput.value.trim();
  if (!name) {
    presetMessage.textContent = "プリセット名を入力してください。";
    return;
  }
  const presets = loadPresets();
  presets[name] = {
    progression: progressionInput.value,
    bpm: bpmInput.value,
    beats: beatsInput.value,
    rootString: positionSelect.value,
    melodyOrder: melodyOrderInput.value,
    melodyRandom: melodyRandomCheckbox.checked,
  };
  savePresetsToStorage(presets);
  refreshPresetSelect();
  presetSelect.value = name;
  presetMessage.textContent = `「${name}」を保存しました。`;
}

function loadPreset() {
  const name = presetSelect.value;
  if (!name) {
    presetMessage.textContent = "読み込むプリセットを選択してください。";
    return;
  }
  const presets = loadPresets();
  const p = presets[name];
  if (!p) return;
  progressionInput.value = p.progression;
  bpmInput.value = p.bpm;
  beatsInput.value = p.beats;
  positionSelect.value = p.rootString;
  melodyOrderInput.value = p.melodyOrder;
  melodyRandomCheckbox.checked = !!p.melodyRandom;
  presetNameInput.value = name;
  presetMessage.textContent = `「${name}」を読み込みました。`;
  refreshStaticPreview();
}

function deletePreset() {
  const name = presetSelect.value;
  if (!name) {
    presetMessage.textContent = "削除するプリセットを選択してください。";
    return;
  }
  const presets = loadPresets();
  delete presets[name];
  savePresetsToStorage(presets);
  refreshPresetSelect();
  presetMessage.textContent = `「${name}」を削除しました。`;
}

function buildBeatDots(count) {
  beatDotsEl.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const d = document.createElement("div");
    d.className = "beatDot" + (i === 0 ? " down" : "");
    beatDotsEl.appendChild(d);
  }
}

function flashBeatDot(index) {
  const dots = beatDotsEl.children;
  for (let i = 0; i < dots.length; i++) {
    dots[i].classList.toggle("active", i === index);
  }
}

function scheduler() {
  const ctx = engine.ctx;
  while (state.nextNoteTime < ctx.currentTime + 0.12) {
    scheduleNote(state.nextNoteTime);
    state.nextNoteTime += state.secondsPerBeat;
  }
}

function scheduleNote(time) {
  if (state.phase === "countin") {
    const beatIdxInBar = state.beatsPerChord - state.countInRemaining;
    engine.playClick(time, beatIdxInBar === 0);
    state.events.push({ time, type: "countin", value: state.countInRemaining });
    state.countInRemaining--;
    if (state.countInRemaining <= 0) {
      state.phase = "playing";
      state.beatCounter = 0;
    }
    return;
  }
  const isDownbeat = state.beatCounter === 0;
  engine.playClick(time, isDownbeat);

  const chord = state.chords[state.chordIdx];
  const degree = state.melodyOrder[state.melodyIndex % state.melodyOrder.length];
  state.melodyIndex++;
  const melodyTone = findToneForDegree(chord, degree);
  if (melodyTone) {
    engine.playMelody(pcToFreq(melodyTone.pc, 5), time, state.secondsPerBeat * 0.85);
  }
  const melodyLabel = melodyTone ? melodyTone.label : null;

  // 最後のコードの終盤（残り2拍）では、今鳴っている順番ではなく次の周の順番を予告表示する
  const isLastChord = state.chordIdx === state.chords.length - 1;
  const previewThreshold = Math.max(0, state.beatsPerChord - 2);
  const showPreview = state.melodyRandomEnabled && isLastChord && state.beatCounter >= previewThreshold;
  let melodyOrderSnapshot = null;
  let melodyOrderPreview = false;
  if (state.melodyRandomEnabled) {
    if (showPreview) {
      if (!state.nextMelodyOrder) state.nextMelodyOrder = shuffleArray(state.baseMelodyOrder);
      melodyOrderSnapshot = state.nextMelodyOrder.join(",");
      melodyOrderPreview = true;
    } else {
      melodyOrderSnapshot = state.melodyOrder.join(",");
    }
  }

  if (isDownbeat) {
    const rootStringIndex = effectiveRootStringIndex(chord);
    const voicingResult = computeVoicing(chord, rootStringIndex);
    engine.playChord(voicingResult.voicing, time, state.secondsPerBeat * state.beatsPerChord * 0.95);
    state.events.push({ time, type: "chord", chordIdx: state.chordIdx, beat: state.beatCounter, voicingResult, rootStringIndex, melodyLabel, melodyOrderSnapshot, melodyOrderPreview });
  } else {
    state.events.push({ time, type: "beat", chordIdx: state.chordIdx, beat: state.beatCounter, melodyLabel, melodyOrderSnapshot, melodyOrderPreview });
  }
  state.beatCounter++;
  if (state.beatCounter >= state.beatsPerChord) {
    state.beatCounter = 0;
    state.chordIdx = (state.chordIdx + 1) % state.chords.length;
    if (state.chordIdx === 0 && state.melodyRandomEnabled) {
      // コード進行が一周したので、予告表示していた（なければ新たにシャッフルした）順番を本番にする
      state.melodyOrder = state.nextMelodyOrder || shuffleArray(state.baseMelodyOrder);
      state.nextMelodyOrder = null;
    }
  }
}

function applyEvent(ev) {
  if (ev.type === "countin") {
    countdownEl.textContent = ev.value > 0 ? ev.value : "";
    chordNameEl.textContent = "準備...";
    barInfoEl.textContent = "";
    flashBeatDot(-1);
    return;
  }
  countdownEl.textContent = "";
  const chord = state.chords[ev.chordIdx];
  chordNameEl.textContent = chord.label;
  barInfoEl.textContent = `${ev.chordIdx + 1} / ${state.chords.length}`;
  flashBeatDot(ev.beat);
  melodyInfoEl.textContent = ev.melodyLabel ? `メロディ: ${ev.melodyLabel}` : "";
  melodyOrderInfoEl.textContent = ev.melodyOrderSnapshot
    ? (ev.melodyOrderPreview ? `次の順番: ${ev.melodyOrderSnapshot}` : `順番: ${ev.melodyOrderSnapshot}`)
    : "";
  if (ev.type === "chord") {
    lastDisplayedChord = chord;
    positionInfoEl.textContent = STRING_LABELS[ev.rootStringIndex] + (chord.rootStringOverride != null ? "（個別指定）" : "");
    renderDiagram(diagramEl, ev.voicingResult);
  }
}

function refreshStaticPreview() {
  if (state) return; // 再生中はスケジューラ側の表示を優先する
  const { chords } = parseProgression(progressionInput.value);
  if (!chords.length) return;
  lastDisplayedChord = chords[0];
  const rootStringIndex = effectiveRootStringIndex(chords[0]);
  chordNameEl.textContent = chords[0].label;
  barInfoEl.textContent = `1 / ${chords.length}`;
  positionInfoEl.textContent = STRING_LABELS[rootStringIndex] + (chords[0].rootStringOverride != null ? "（個別指定）" : "");
  renderDiagram(diagramEl, computeVoicing(chords[0], rootStringIndex));
}

function drawLoop() {
  if (!state) return;
  const now = engine.ctx.currentTime;
  while (state.events.length && state.events[0].time <= now) {
    applyEvent(state.events.shift());
  }
  rafId = requestAnimationFrame(drawLoop);
}

function startPlayback() {
  const ctx = engine.ensureCtx();
  const { chords, bad } = parseProgression(progressionInput.value);
  if (bad && bad.length) {
    parseWarning.textContent = `認識できなかったコード: ${bad.join(", ")}（無視して再生します）`;
  } else {
    parseWarning.textContent = "";
  }
  if (!chords.length) {
    parseWarning.textContent = "コード進行を入力してください。";
    return;
  }
  const bpm = Math.min(300, Math.max(40, parseInt(bpmInput.value, 10) || 120));
  const beatsPerChord = Math.min(8, Math.max(1, parseInt(beatsInput.value, 10) || 4));
  const baseMelodyOrder = parseMelodyOrder(melodyOrderInput.value);
  const melodyRandomEnabled = melodyRandomCheckbox.checked;
  const melodyOrder = melodyRandomEnabled ? shuffleArray(baseMelodyOrder) : baseMelodyOrder;

  buildBeatDots(beatsPerChord);

  state = {
    chords,
    bpm,
    beatsPerChord,
    secondsPerBeat: 60 / bpm,
    nextNoteTime: ctx.currentTime + 0.1,
    phase: "countin",
    countInRemaining: beatsPerChord,
    beatCounter: 0,
    chordIdx: 0,
    baseMelodyOrder,
    melodyRandomEnabled,
    melodyOrder,
    nextMelodyOrder: null,
    melodyIndex: 0,
    events: [],
  };

  startBtn.disabled = true;
  stopBtn.disabled = false;
  progressionInput.disabled = true;
  bpmInput.disabled = true;
  beatsInput.disabled = true;
  melodyOrderInput.disabled = true;
  melodyRandomCheckbox.disabled = true;
  presetNameInput.disabled = true;
  presetSelect.disabled = true;
  presetSaveBtn.disabled = true;
  presetLoadBtn.disabled = true;
  presetDeleteBtn.disabled = true;

  timerId = setInterval(scheduler, 25);
  rafId = requestAnimationFrame(drawLoop);
}

function stopPlayback() {
  if (timerId) clearInterval(timerId);
  if (rafId) cancelAnimationFrame(rafId);
  timerId = null;
  rafId = null;
  state = null;
  startBtn.disabled = false;
  stopBtn.disabled = true;
  progressionInput.disabled = false;
  bpmInput.disabled = false;
  beatsInput.disabled = false;
  melodyOrderInput.disabled = false;
  melodyRandomCheckbox.disabled = false;
  presetNameInput.disabled = false;
  presetSelect.disabled = false;
  presetSaveBtn.disabled = false;
  presetLoadBtn.disabled = false;
  presetDeleteBtn.disabled = false;
  countdownEl.textContent = "";
  melodyInfoEl.textContent = "";
  melodyOrderInfoEl.textContent = "";
  flashBeatDot(-1);
  refreshStaticPreview();
}

startBtn.addEventListener("click", startPlayback);
stopBtn.addEventListener("click", stopPlayback);
positionSelect.addEventListener("change", refreshStaticPreview);
progressionInput.addEventListener("input", refreshStaticPreview);
presetSaveBtn.addEventListener("click", savePreset);
presetLoadBtn.addEventListener("click", loadPreset);
presetDeleteBtn.addEventListener("click", deletePreset);

buildBeatDots(4);
refreshStaticPreview();
refreshPresetSelect();

"use strict";

// 2-4リズムドリルのDOM/イベント部分。タイミング判定などの純粋ロジックはlogic.jsにある。

const modePicker = document.getElementById("modePicker");
const bpmInput = document.getElementById("bpmInput");
const hideDownbeatCheckbox = document.getElementById("hideDownbeatCheckbox");
const toleranceInput = document.getElementById("toleranceInput");
const metronomeOptionsRow = document.getElementById("metronomeOptionsRow");
const tapOptionsRow = document.getElementById("tapOptionsRow");
const metronomeHelp = document.getElementById("metronomeHelp");
const tapHelp = document.getElementById("tapHelp");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const resetStatsBtn = document.getElementById("resetStatsBtn");
const beatDotsEl = document.getElementById("beatDots");
const metronomeStage = document.getElementById("metronomeStage");
const tapStage = document.getElementById("tapStage");
const tapBtn = document.getElementById("tapBtn");
const judgeDisplay = document.getElementById("judgeDisplay");
const deltaDisplay = document.getElementById("deltaDisplay");
const historyRow = document.getElementById("historyRow");
const statTotal = document.getElementById("statTotal");
const statAvg = document.getElementById("statAvg");
const statsPanel = document.getElementById("statsPanel");
const judgeStatsTable = document.getElementById("judgeStatsTable");

const BEATS_PER_BAR = 4;
const BEAT_LOG_MAX = 32;
const JUDGE_LABELS = { perfect: "Perfect", early: "早い", late: "遅い", miss: "Miss" };

let mode = "metronome";
let state = null; // 再生中のスケジューラ状態（停止中はnull）
let timerId = null;
let rafId = null;
let tapResults = [];

// 音声エンジン（app.js/degree-drill.jsと同様にAudioContextを1つだけ使う）
class AudioEngine {
  constructor() { this.ctx = null; }
  ensureCtx() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }
  playClick(time, { accent = false, mute = false } = {}) {
    if (mute) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = accent ? 1600 : 900;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.4 : 0.15, time + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.05);
  }
  playTapFeedback(time, ok) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = ok ? 1200 : 400;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.18, time + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.07);
  }
}
const engine = new AudioEngine();

function buildBeatDots() {
  beatDotsEl.innerHTML = "";
  for (let i = 0; i < BEATS_PER_BAR; i++) {
    const d = document.createElement("div");
    d.className = "beatDot " + (isBackbeat(i, BEATS_PER_BAR) ? "back" : "down");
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
    scheduleBeat(state.nextNoteTime);
    state.nextNoteTime += state.secondsPerBeat;
  }
}

function scheduleBeat(time) {
  const beatIndexInBar = state.beatCounter % BEATS_PER_BAR;
  const back = isBackbeat(beatIndexInBar, BEATS_PER_BAR);

  if (mode === "metronome") {
    engine.playClick(time, back ? { accent: true } : { mute: state.hideDownbeat });
  } else {
    // タップドリル：1・3拍（表拍）だけ鳴らす。2・4拍は完全に無音で、ユーザーが感じて叩く対象にする
    if (!back) engine.playClick(time, { accent: false });
    state.beatLog.push({ time, isBackbeat: back, judged: false });
    if (state.beatLog.length > BEAT_LOG_MAX) state.beatLog.shift();
  }

  state.events.push({ time, beatIndexInBar });
  state.beatCounter++;
}

function drawLoop() {
  if (!state) return;
  const now = engine.ctx.currentTime;
  while (state.events.length && state.events[0].time <= now) {
    flashBeatDot(state.events.shift().beatIndexInBar);
  }
  rafId = requestAnimationFrame(drawLoop);
}

function currentTolerance() {
  return Math.min(150, Math.max(10, parseInt(toleranceInput.value, 10) || 40));
}

function handleTap() {
  if (!state || mode !== "tap") return;
  const ctx = engine.ctx;
  const tapTime = ctx.currentTime;
  const candidates = state.beatLog.filter((b) => b.isBackbeat && !b.judged);
  const nearest = nearestBeatTime(tapTime, candidates.map((b) => b.time));
  if (!nearest) return;
  candidates[nearest.index].judged = true;
  const judge = judgeTapDelta(nearest.deltaMs, currentTolerance());
  tapResults.push({ deltaMs: nearest.deltaMs, judge });
  engine.playTapFeedback(ctx.currentTime, judge === "perfect");
  showJudge(judge, nearest.deltaMs);
  updateTapStats();
}

function showJudge(judge, deltaMs) {
  judgeDisplay.textContent = JUDGE_LABELS[judge];
  judgeDisplay.className = judge;
  deltaDisplay.textContent =
    judge === "miss" ? "" : `${deltaMs >= 0 ? "+" : ""}${Math.round(deltaMs)}ms（${deltaMs >= 0 ? "遅れ" : "早い"}）`;
  const chip = document.createElement("span");
  chip.className = "historyChip " + judge;
  chip.textContent = JUDGE_LABELS[judge];
  historyRow.appendChild(chip);
  while (historyRow.children.length > 16) historyRow.removeChild(historyRow.firstChild);
}

function updateTapStats() {
  const summary = summarizeTapResults(tapResults);
  statTotal.textContent = String(summary.total);
  statAvg.textContent =
    summary.avgDeltaMs === null ? "-" : `${summary.avgDeltaMs >= 0 ? "+" : ""}${Math.round(summary.avgDeltaMs)}ms`;
  judgeStatsTable.innerHTML =
    "<tr><th>判定</th><th>件数</th></tr>" +
    Object.entries(summary.counts).map(([k, v]) => `<tr><td>${JUDGE_LABELS[k]}</td><td>${v}</td></tr>`).join("");
  statsPanel.style.display = summary.total ? "block" : "none";
}

function resetStats() {
  tapResults = [];
  historyRow.innerHTML = "";
  judgeDisplay.textContent = "";
  judgeDisplay.className = "";
  deltaDisplay.textContent = "";
  updateTapStats();
}

function startPlayback() {
  const ctx = engine.ensureCtx();
  const bpm = Math.min(240, Math.max(40, parseInt(bpmInput.value, 10) || 80));
  bpmInput.value = bpm;

  state = {
    secondsPerBeat: 60 / bpm,
    nextNoteTime: ctx.currentTime + 0.1,
    beatCounter: 0,
    hideDownbeat: hideDownbeatCheckbox.checked,
    events: [],
    beatLog: [],
  };

  startBtn.disabled = true;
  stopBtn.disabled = false;
  bpmInput.disabled = true;
  hideDownbeatCheckbox.disabled = true;
  toleranceInput.disabled = true;
  [...modePicker.children].forEach((b) => { b.disabled = true; });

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
  bpmInput.disabled = false;
  hideDownbeatCheckbox.disabled = false;
  toleranceInput.disabled = false;
  [...modePicker.children].forEach((b) => { b.disabled = false; });
  flashBeatDot(-1);
}

function setMode(newMode) {
  if (state) stopPlayback();
  mode = newMode;
  [...modePicker.children].forEach((btn) => btn.classList.toggle("active", btn.dataset.mode === mode));
  metronomeOptionsRow.style.display = mode === "metronome" ? "flex" : "none";
  tapOptionsRow.style.display = mode === "tap" ? "flex" : "none";
  metronomeHelp.style.display = mode === "metronome" ? "block" : "none";
  tapHelp.style.display = mode === "tap" ? "block" : "none";
  metronomeStage.style.display = mode === "metronome" ? "block" : "none";
  tapStage.style.display = mode === "tap" ? "flex" : "none";
}

[...modePicker.children].forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});
startBtn.addEventListener("click", startPlayback);
stopBtn.addEventListener("click", stopPlayback);
resetStatsBtn.addEventListener("click", resetStats);
tapBtn.addEventListener("click", handleTap);
document.addEventListener("keydown", (e) => {
  if (e.code === "Space" && mode === "tap") {
    e.preventDefault();
    handleTap();
  }
});

// 最初のユーザー操作でAudioContextを有効化（iOS Safari対策含む。degree-drill.jsと同じ方式）
function unlockAudio() {
  const ctx = engine.ensureCtx();
  const buffer = ctx.createBuffer(1, 1, 22050);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start(0);
}
["pointerdown", "touchend", "click"].forEach((evt) => {
  document.addEventListener(evt, unlockAudio, { once: true });
});

buildBeatDots();
setMode("metronome");
updateTapStats();

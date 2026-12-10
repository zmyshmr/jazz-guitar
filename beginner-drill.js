"use strict";

// 初心者モードのDOM/イベント部分。純粋ロジックはlogic.jsにある。
// 度数当てドリルと違い、ルートからの相対的な「度数」ではなく、絶対的な音名（C/C♯/D...）を当てる。
// レベルを上げるごとに、出題する弦・フレット範囲を広げていく。

const LEVELS = [
  {
    title: "レベル1：開放弦を覚える",
    desc: "6本の開放弦（0フレット）の音名だけを当てます。まずはここから。",
    strings: [0, 1, 2, 3, 4, 5],
    fretMin: 0,
    fretMax: 0,
    displayFrets: 3,
  },
  {
    title: "レベル2：低音弦の低いフレット",
    desc: "6弦・5弦だけ、0〜5フレットの音名を当てます。",
    strings: [0, 1],
    fretMin: 0,
    fretMax: 5,
    displayFrets: 5,
  },
  {
    title: "レベル3：全弦の低いフレット",
    desc: "6本全部の弦で、0〜5フレットの音名を当てます。",
    strings: [0, 1, 2, 3, 4, 5],
    fretMin: 0,
    fretMax: 5,
    displayFrets: 5,
  },
  {
    title: "レベル4：全弦の高いフレット",
    desc: "6本全部の弦で、6〜12フレットの音名を当てます。",
    strings: [0, 1, 2, 3, 4, 5],
    fretMin: 6,
    fretMax: 12,
    displayFrets: 12,
  },
];

const levelPicker = document.getElementById("levelPicker");
const nextBtn = document.getElementById("nextBtn");
const resetScoreBtn = document.getElementById("resetScoreBtn");
const levelTitle = document.getElementById("levelTitle");
const levelDesc = document.getElementById("levelDesc");
const questionInfo = document.getElementById("questionInfo");
const fretboardSvg = document.getElementById("fretboard");
const noteAnswers = document.getElementById("noteAnswers");
const feedback = document.getElementById("feedback");
const scoreCorrectEl = document.getElementById("scoreCorrect");
const scoreTotalEl = document.getElementById("scoreTotal");
const scoreStreakEl = document.getElementById("scoreStreak");
const levelStatsTable = document.getElementById("levelStatsTable");

let levelIndex = 0;
let current = null; // {stringIndex, fret}
let awaitingNext = false;

// 出題音の再生（degree-drill.jsと同じ、倍音を重ねたピアノ風の減衰音）
let audioCtx = null;
function ensureAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

function playTone(freq, duration = 0.6) {
  const ctx = ensureAudioCtx();
  const time = ctx.currentTime;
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

const stats = {
  total: 0,
  correct: 0,
  streak: 0,
  perLevel: LEVELS.map(() => ({ correct: 0, total: 0 })),
};

function buildLevelPicker() {
  [...levelPicker.children].forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.level) === levelIndex);
  });
}

function buildNoteAnswers() {
  noteAnswers.innerHTML = "";
  PC_TO_NOTE_NAME.forEach((name) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip noteBtn";
    btn.textContent = name;
    btn.addEventListener("click", () => handleAnswer(name));
    noteAnswers.appendChild(btn);
  });
}

function setLevel(idx) {
  levelIndex = idx;
  buildLevelPicker();
  const level = LEVELS[levelIndex];
  levelTitle.textContent = level.title;
  levelDesc.textContent = level.desc;
  newQuestion();
}

function newQuestion() {
  awaitingNext = false;
  feedback.textContent = "";
  feedback.className = "";
  const level = LEVELS[levelIndex];
  current = pickRandomPosition(level.strings, level.fretMax, level.fretMin);
  questionInfo.textContent = "この音の名前は？";
  renderFretboard(fretboardSvg, {
    numFrets: level.displayFrets,
    activeStringIndices: level.strings,
    highlight: { stringIndex: current.stringIndex, fret: current.fret, color: "#4fb3ff" },
  });
  playTone(freqAtPosition(current.stringIndex, current.fret));
}

function recordResult(isRight) {
  stats.total++;
  if (isRight) {
    stats.correct++;
    stats.streak++;
  } else {
    stats.streak = 0;
  }
  const levelStats = stats.perLevel[levelIndex];
  levelStats.total++;
  if (isRight) levelStats.correct++;
  updateScoreUI();
  updateLevelStatsTable();
}

function showFeedback(isRight, text) {
  feedback.textContent = text;
  feedback.className = isRight ? "ok" : "ng";
}

function handleAnswer(chosenName) {
  if (awaitingNext) return;
  awaitingNext = true;
  const level = LEVELS[levelIndex];
  const correct = PC_TO_NOTE_NAME[pitchClassAtPosition(current.stringIndex, current.fret)];
  const isRight = chosenName === correct;
  recordResult(isRight);
  showFeedback(isRight, isRight ? "正解！" : `不正解。正解は ${correct} でした`);
  renderFretboard(fretboardSvg, {
    numFrets: level.displayFrets,
    activeStringIndices: level.strings,
    highlight: {
      stringIndex: current.stringIndex,
      fret: current.fret,
      color: isRight ? "#22c55e" : "#ef4444",
      label: correct,
    },
  });
  setTimeout(newQuestion, isRight ? 900 : 2000);
}

function updateScoreUI() {
  scoreCorrectEl.textContent = String(stats.correct);
  scoreTotalEl.textContent = String(stats.total);
  scoreStreakEl.textContent = String(stats.streak);
}

function updateLevelStatsTable() {
  const rows = LEVELS.map((level, i) => {
    const s = stats.perLevel[i];
    const pct = s.total ? Math.round((s.correct / s.total) * 100) : null;
    return `<tr><td>${level.title}</td><td>${s.correct}/${s.total}</td><td>${pct === null ? "-" : pct + "%"}</td></tr>`;
  }).join("");
  levelStatsTable.innerHTML = `<tr><th>レベル</th><th>正解/出題</th><th>正答率</th></tr>${rows}`;
}

function resetScore() {
  stats.total = 0;
  stats.correct = 0;
  stats.streak = 0;
  stats.perLevel = LEVELS.map(() => ({ correct: 0, total: 0 }));
  updateScoreUI();
  updateLevelStatsTable();
}

[...levelPicker.children].forEach((btn) => {
  btn.addEventListener("click", () => setLevel(Number(btn.dataset.level)));
});
nextBtn.addEventListener("click", newQuestion);
resetScoreBtn.addEventListener("click", resetScore);
// 最初のユーザー操作でAudioContextを有効化（degree-drill.jsと同じ対策。iOS Safariはresume()だけでは不十分なため、
// 無音バッファを1回再生して確実にアンロックする）
function unlockAudio() {
  const ctx = ensureAudioCtx();
  const buffer = ctx.createBuffer(1, 1, 22050);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start(0);
}
["pointerdown", "touchend", "click"].forEach((evt) => {
  document.addEventListener(evt, unlockAudio, { once: true });
});

buildNoteAnswers();
updateScoreUI();
updateLevelStatsTable();
setLevel(0);

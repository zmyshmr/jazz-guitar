"use strict";

// CAGED進行追従ドリルのDOM/イベント部分。純粋ロジック（CAGED形の計算・描画）はlogic.jsにある。

const START_REFERENCE_FRET = 5; // 1つ目のコードの形を選ぶときの基準（適当な中間ポジション）
const SEARCH_NUM_FRETS = 30;

const progressionInput = document.getElementById("progressionInput");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const resetScoreBtn = document.getElementById("resetScoreBtn");
const parseWarning = document.getElementById("parseWarning");

const placeholder = document.getElementById("placeholder");
const runningArea = document.getElementById("runningArea");
const chordInfo = document.getElementById("chordInfo");
const chordNameEl = document.getElementById("chordName");
const progressionDiagramSvg = document.getElementById("progressionDiagram");
const questionEl = document.getElementById("question");
const shapeAnswers = document.getElementById("shapeAnswers");
const feedbackEl = document.getElementById("feedback");
const nextChordBtn = document.getElementById("nextChordBtn");
const scoreCorrectEl = document.getElementById("scoreCorrect");
const scoreTotalEl = document.getElementById("scoreTotal");
const scoreStreakEl = document.getElementById("scoreStreak");
const statsTable = document.getElementById("statsTable");

let running = false;
let chords = []; // パース済みのコード進行（品質は無視し、rootPcのみ使う）
let idx = 0; // 現在のコードのインデックス
let lap = 1; // 進行を何周目か
let currentInstance = null; // 現在地（{ shape, base, span }）
let awaitingAnswer = false;
let pendingNextIdx = null;

function freshShapeStats() {
  const s = {};
  CAGED_SHAPE_ORDER.forEach((k) => { s[k] = { correct: 0, total: 0 }; });
  return s;
}
const stats = { total: 0, correct: 0, streak: 0, perShape: freshShapeStats() };

function buildShapeAnswers() {
  shapeAnswers.innerHTML = "";
  CAGED_SHAPE_ORDER.forEach((shapeKey) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip shapeBtn";
    btn.textContent = shapeKey;
    btn.style.borderColor = CAGED_SHAPE_COLOR[shapeKey];
    btn.addEventListener("click", () => handleAnswer(shapeKey));
    shapeAnswers.appendChild(btn);
  });
}

function showInstance(chordIndex, instance) {
  currentInstance = instance;
  const chord = chords[chordIndex];
  const base0 = cagedShapeBaseFret(instance.shape, chord.rootPc);
  const cycle = Math.round((instance.base - base0) / 12);
  chordInfo.textContent = `${lap}周目 ${chordIndex + 1}/${chords.length}コード目（ルート: ${PC_TO_NOTE_NAME[chord.rootPc]}）`;
  chordNameEl.textContent = `${chord.label} → ${instance.shape}形`;
  renderDiagram(progressionDiagramSvg, cagedShapeDiagramData(instance.shape, chord.rootPc, cycle));
}

function startDrill() {
  const { chords: parsed, bad } = parseProgression(progressionInput.value);
  if (bad && bad.length) {
    parseWarning.textContent = `認識できなかったコード: ${bad.join(", ")}（無視します）`;
  } else {
    parseWarning.textContent = "";
  }
  if (!parsed.length) {
    parseWarning.textContent = "コード進行を入力してください。";
    return;
  }

  chords = parsed;
  idx = 0;
  lap = 1;
  awaitingAnswer = false;
  running = true;
  startBtn.disabled = true;
  stopBtn.disabled = false;
  placeholder.classList.add("hidden");
  runningArea.classList.remove("hidden");
  feedbackEl.textContent = "";
  feedbackEl.className = "feedback";
  questionEl.textContent = "";
  nextChordBtn.disabled = false;

  const firstInstance = cagedNearestInstance(chords[0].rootPc, START_REFERENCE_FRET, SEARCH_NUM_FRETS);
  showInstance(0, firstInstance);
}

function stopDrill() {
  running = false;
  startBtn.disabled = false;
  stopBtn.disabled = true;
  placeholder.classList.remove("hidden");
  runningArea.classList.add("hidden");
}

function askNextChord() {
  if (!running || awaitingAnswer) return;
  pendingNextIdx = (idx + 1) % chords.length;
  awaitingAnswer = true;
  nextChordBtn.disabled = true;
  feedbackEl.textContent = "";
  feedbackEl.className = "feedback";
  const nextChord = chords[pendingNextIdx];
  questionEl.textContent = `次のコード: ${nextChord.label}（ルート: ${PC_TO_NOTE_NAME[nextChord.rootPc]}）。一番近い形は？`;
}

function recordResult(isRight, shapeKey) {
  stats.total++;
  if (isRight) { stats.correct++; stats.streak++; } else { stats.streak = 0; }
  stats.perShape[shapeKey].total++;
  if (isRight) stats.perShape[shapeKey].correct++;
  updateScoreUI();
  updateStatsTable();
}

function handleAnswer(answerKey) {
  if (!running || !awaitingAnswer) return;
  const nextChord = chords[pendingNextIdx];
  const correct = cagedNearestInstance(nextChord.rootPc, cagedShapeCenterFret(currentInstance), SEARCH_NUM_FRETS);
  const isRight = answerKey === correct.shape;
  recordResult(isRight, correct.shape);
  feedbackEl.textContent = isRight ? "正解！" : `不正解。正解は ${correct.shape} 形でした`;
  feedbackEl.className = "feedback " + (isRight ? "ok" : "ng");

  if (pendingNextIdx === 0) lap++;
  idx = pendingNextIdx;
  showInstance(idx, correct);

  awaitingAnswer = false;
  questionEl.textContent = "";
  nextChordBtn.disabled = false;
}

function updateScoreUI() {
  scoreCorrectEl.textContent = String(stats.correct);
  scoreTotalEl.textContent = String(stats.total);
  scoreStreakEl.textContent = String(stats.streak);
}

function updateStatsTable() {
  const rows = CAGED_SHAPE_ORDER.map((shapeKey) => {
    const s = stats.perShape[shapeKey];
    const pct = s.total ? Math.round((s.correct / s.total) * 100) : null;
    return `<tr><td>${shapeKey}形</td><td>${s.correct}/${s.total}</td><td>${pct === null ? "-" : pct + "%"}</td></tr>`;
  }).join("");
  statsTable.innerHTML = `<tr><th>形</th><th>正解/出題</th><th>正答率</th></tr>${rows}`;
}

function resetScore() {
  stats.total = 0; stats.correct = 0; stats.streak = 0;
  stats.perShape = freshShapeStats();
  updateScoreUI();
  updateStatsTable();
}

startBtn.addEventListener("click", startDrill);
stopBtn.addEventListener("click", stopDrill);
nextChordBtn.addEventListener("click", askNextChord);
resetScoreBtn.addEventListener("click", resetScore);

buildShapeAnswers();
updateScoreUI();
updateStatsTable();

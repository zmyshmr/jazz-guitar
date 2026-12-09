"use strict";

// CAGEDドリルのDOM/イベント部分。純粋ロジック（CAGED形の定義・計算・描画）はlogic.jsにある。

const MAP_NUM_FRETS = 15;

const rootPicker = document.getElementById("rootPicker");
const modePicker = document.getElementById("modePicker");
const nextBtn = document.getElementById("nextBtn");
const resetScoreBtn = document.getElementById("resetScoreBtn");

const diagramStage = document.getElementById("diagramStage");
const diagramInfo = document.getElementById("diagramInfo");
const diagramQuestion = document.getElementById("diagramQuestion");
const shapeDiagramSvg = document.getElementById("shapeDiagram");
const shapeAnswersDiagram = document.getElementById("shapeAnswersDiagram");
const diagramFeedback = document.getElementById("diagramFeedback");
const diagramScoreCorrectEl = document.getElementById("diagramScoreCorrect");
const diagramScoreTotalEl = document.getElementById("diagramScoreTotal");
const diagramScoreStreakEl = document.getElementById("diagramScoreStreak");
const diagramStatsPanel = document.getElementById("diagramStatsPanel");
const diagramStatsTable = document.getElementById("diagramStatsTable");

const mapStage = document.getElementById("mapStage");
const mapInfo = document.getElementById("mapInfo");
const mapQuestion = document.getElementById("mapQuestion");
const cagedMapSvg = document.getElementById("cagedMap");
const shapeAnswersMap = document.getElementById("shapeAnswersMap");
const mapFeedback = document.getElementById("mapFeedback");
const mapScoreCorrectEl = document.getElementById("mapScoreCorrect");
const mapScoreTotalEl = document.getElementById("mapScoreTotal");
const mapScoreStreakEl = document.getElementById("mapScoreStreak");
const mapStatsPanel = document.getElementById("mapStatsPanel");
const mapStatsTable = document.getElementById("mapStatsTable");
const mapLegend = document.getElementById("mapLegend");

const scaleStage = document.getElementById("scaleStage");
const scaleInfo = document.getElementById("scaleInfo");
const scaleQuestion = document.getElementById("scaleQuestion");
const cagedScaleSvg = document.getElementById("cagedScale");
const degreeAnswersScale = document.getElementById("degreeAnswersScale");
const scaleFeedback = document.getElementById("scaleFeedback");
const scaleScoreCorrectEl = document.getElementById("scaleScoreCorrect");
const scaleScoreTotalEl = document.getElementById("scaleScoreTotal");
const scaleScoreStreakEl = document.getElementById("scaleScoreStreak");
const scaleStatsPanel = document.getElementById("scaleStatsPanel");
const scaleStatsTable = document.getElementById("scaleStatsTable");

const SCALE_DEGREES = ["1", "2", "3", "4", "5", "6", "7"];

let rootPc = 0; // C
let mode = "diagram";
let awaitingNext = false;
let currentDiagram = null; // { shapeKey, cycle }
let currentMap = null; // { instances, inst, centerFret }
let currentScale = null; // { shapeKey, base, span, perString, tone }

function freshShapeStats() {
  const s = {};
  CAGED_SHAPE_ORDER.forEach((k) => { s[k] = { correct: 0, total: 0 }; });
  return s;
}

const statsDiagram = { total: 0, correct: 0, streak: 0, perShape: freshShapeStats() };
const statsMap = { total: 0, correct: 0, streak: 0, perShape: freshShapeStats() };
const statsScale = { total: 0, correct: 0, streak: 0, perShape: freshShapeStats() };

function buildRootPicker() {
  rootPicker.innerHTML = "";
  PC_TO_NOTE_NAME.forEach((name, pc) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip" + (pc === rootPc ? " active" : "");
    btn.textContent = name;
    btn.addEventListener("click", () => {
      rootPc = pc;
      buildRootPicker();
      newQuestion();
    });
    rootPicker.appendChild(btn);
  });
}

function buildShapeAnswers(container, onAnswer) {
  container.innerHTML = "";
  CAGED_SHAPE_ORDER.forEach((shapeKey) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip shapeBtn";
    btn.textContent = shapeKey;
    btn.style.borderColor = CAGED_SHAPE_COLOR[shapeKey];
    btn.addEventListener("click", () => onAnswer(shapeKey));
    container.appendChild(btn);
  });
}

function buildDegreeAnswers(container, onAnswer) {
  container.innerHTML = "";
  SCALE_DEGREES.forEach((degree) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip shapeBtn";
    btn.textContent = degree;
    btn.addEventListener("click", () => onAnswer(degree));
    container.appendChild(btn);
  });
}

function buildMapLegend() {
  mapLegend.innerHTML = CAGED_SHAPE_ORDER.map((shapeKey) =>
    `<span><span class="dot" style="background:${CAGED_SHAPE_COLOR[shapeKey]}"></span>${shapeKey}形</span>`
  ).join("");
}

function setMode(newMode) {
  mode = newMode;
  [...modePicker.children].forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  });
  diagramStage.classList.toggle("hidden", mode !== "diagram");
  diagramStatsPanel.classList.toggle("hidden", mode !== "diagram");
  mapStage.classList.toggle("hidden", mode !== "map");
  mapStatsPanel.classList.toggle("hidden", mode !== "map");
  scaleStage.classList.toggle("hidden", mode !== "scale");
  scaleStatsPanel.classList.toggle("hidden", mode !== "scale");
  newQuestion();
}

function newQuestion() {
  if (mode === "diagram") newDiagramQuestion();
  else if (mode === "map") newMapQuestion();
  else newScaleQuestion();
}

// ---------- 形当てクイズ ----------

function newDiagramQuestion() {
  awaitingNext = false;
  diagramFeedback.textContent = "";
  diagramFeedback.className = "feedback";
  diagramInfo.textContent = `ルート: ${PC_TO_NOTE_NAME[rootPc]}`;
  diagramQuestion.textContent = "このダイアグラムはCAGEDのどの形？";

  const shapeKey = CAGED_SHAPE_ORDER[Math.floor(Math.random() * CAGED_SHAPE_ORDER.length)];
  const base0 = cagedShapeBaseFret(shapeKey, rootPc);
  const span = cagedShapeSpan(shapeKey);
  const cycle = (base0 + 12 + span.max <= 15 && Math.random() < 0.5) ? 1 : 0;
  currentDiagram = { shapeKey, cycle };
  renderDiagram(shapeDiagramSvg, cagedShapeDiagramData(shapeKey, rootPc, cycle));
}

function recordDiagramResult(isRight, shapeKey) {
  statsDiagram.total++;
  if (isRight) { statsDiagram.correct++; statsDiagram.streak++; } else { statsDiagram.streak = 0; }
  statsDiagram.perShape[shapeKey].total++;
  if (isRight) statsDiagram.perShape[shapeKey].correct++;
  updateDiagramScoreUI();
  updateDiagramStatsTable();
}

function handleDiagramAnswer(answerKey) {
  if (mode !== "diagram" || awaitingNext) return;
  awaitingNext = true;
  const isRight = answerKey === currentDiagram.shapeKey;
  recordDiagramResult(isRight, currentDiagram.shapeKey);
  diagramFeedback.textContent = isRight ? "正解！" : `不正解。正解は ${currentDiagram.shapeKey} 形でした`;
  diagramFeedback.className = "feedback " + (isRight ? "ok" : "ng");
  setTimeout(newDiagramQuestion, isRight ? 900 : 1800);
}

function updateDiagramScoreUI() {
  diagramScoreCorrectEl.textContent = String(statsDiagram.correct);
  diagramScoreTotalEl.textContent = String(statsDiagram.total);
  diagramScoreStreakEl.textContent = String(statsDiagram.streak);
}

function updateDiagramStatsTable() {
  const rows = CAGED_SHAPE_ORDER.map((shapeKey) => {
    const s = statsDiagram.perShape[shapeKey];
    const pct = s.total ? Math.round((s.correct / s.total) * 100) : null;
    return `<tr><td>${shapeKey}形</td><td>${s.correct}/${s.total}</td><td>${pct === null ? "-" : pct + "%"}</td></tr>`;
  }).join("");
  diagramStatsTable.innerHTML = `<tr><th>形</th><th>正解/出題</th><th>正答率</th></tr>${rows}`;
}

// ---------- 位置当てクイズ ----------

function newMapQuestion() {
  awaitingNext = false;
  mapFeedback.textContent = "";
  mapFeedback.className = "feedback";
  mapInfo.textContent = `ルート: ${PC_TO_NOTE_NAME[rootPc]}`;

  const instances = cagedMapInstances(rootPc, MAP_NUM_FRETS);
  const validInstances = instances.filter((inst) => inst.base + inst.span.max <= MAP_NUM_FRETS);
  const inst = validInstances[Math.floor(Math.random() * validInstances.length)];
  const centerFret = cagedShapeCenterFret(inst);
  currentMap = { instances, inst, centerFret };

  mapQuestion.textContent = `${centerFret}フレット付近はCAGEDのどの形の範囲？`;
  renderCagedMap(cagedMapSvg, { numFrets: MAP_NUM_FRETS, highlightFret: centerFret });
}

function recordMapResult(isRight, shapeKey) {
  statsMap.total++;
  if (isRight) { statsMap.correct++; statsMap.streak++; } else { statsMap.streak = 0; }
  statsMap.perShape[shapeKey].total++;
  if (isRight) statsMap.perShape[shapeKey].correct++;
  updateMapScoreUI();
  updateMapStatsTable();
}

function handleMapAnswer(answerKey) {
  if (mode !== "map" || awaitingNext) return;
  awaitingNext = true;
  const isRight = answerKey === currentMap.inst.shape;
  recordMapResult(isRight, currentMap.inst.shape);
  mapFeedback.textContent = isRight ? "正解！" : `不正解。正解は ${currentMap.inst.shape} 形でした`;
  mapFeedback.className = "feedback " + (isRight ? "ok" : "ng");
  renderCagedMap(cagedMapSvg, {
    numFrets: MAP_NUM_FRETS,
    instances: currentMap.instances,
    highlightFret: currentMap.centerFret,
  });
  setTimeout(newMapQuestion, isRight ? 1200 : 2400);
}

function updateMapScoreUI() {
  mapScoreCorrectEl.textContent = String(statsMap.correct);
  mapScoreTotalEl.textContent = String(statsMap.total);
  mapScoreStreakEl.textContent = String(statsMap.streak);
}

function updateMapStatsTable() {
  const rows = CAGED_SHAPE_ORDER.map((shapeKey) => {
    const s = statsMap.perShape[shapeKey];
    const pct = s.total ? Math.round((s.correct / s.total) * 100) : null;
    return `<tr><td>${shapeKey}形</td><td>${s.correct}/${s.total}</td><td>${pct === null ? "-" : pct + "%"}</td></tr>`;
  }).join("");
  mapStatsTable.innerHTML = `<tr><th>形</th><th>正解/出題</th><th>正答率</th></tr>${rows}`;
}

// ---------- スケール重ね合わせ ----------

function newScaleQuestion() {
  awaitingNext = false;
  scaleFeedback.textContent = "";
  scaleFeedback.className = "feedback";

  const shapeKey = CAGED_SHAPE_ORDER[Math.floor(Math.random() * CAGED_SHAPE_ORDER.length)];
  const base0 = cagedShapeBaseFret(shapeKey, rootPc);
  const span = cagedShapeSpan(shapeKey);
  const cycle = (base0 + 12 + span.max <= 15 && Math.random() < 0.5) ? 1 : 0;
  const { base, perString } = cagedShapeScaleTones(shapeKey, rootPc, cycle);

  const candidates = [];
  perString.forEach((tones, stringIndex) => {
    tones.forEach((t) => candidates.push({ stringIndex, ...t }));
  });
  const tone = candidates[Math.floor(Math.random() * candidates.length)];
  currentScale = { shapeKey, base, span, perString, tone };

  scaleInfo.textContent = `ルート: ${PC_TO_NOTE_NAME[rootPc]} / 現在の形: ${shapeKey}形`;
  scaleQuestion.textContent = "ハイライトされた音は、この形の中で何度？";
  renderCagedScale(cagedScaleSvg, {
    base, span, perString, shapeKey,
    highlight: { stringIndex: tone.stringIndex, fret: tone.fret },
    reveal: false,
  });
}

function recordScaleResult(isRight, shapeKey) {
  statsScale.total++;
  if (isRight) { statsScale.correct++; statsScale.streak++; } else { statsScale.streak = 0; }
  statsScale.perShape[shapeKey].total++;
  if (isRight) statsScale.perShape[shapeKey].correct++;
  updateScaleScoreUI();
  updateScaleStatsTable();
}

function handleScaleAnswer(answerDegree) {
  if (mode !== "scale" || awaitingNext) return;
  awaitingNext = true;
  const isRight = answerDegree === currentScale.tone.label;
  recordScaleResult(isRight, currentScale.shapeKey);
  scaleFeedback.textContent = isRight ? "正解！" : `不正解。正解は ${currentScale.tone.label} 度でした`;
  scaleFeedback.className = "feedback " + (isRight ? "ok" : "ng");
  renderCagedScale(cagedScaleSvg, {
    base: currentScale.base, span: currentScale.span, perString: currentScale.perString, shapeKey: currentScale.shapeKey,
    highlight: { stringIndex: currentScale.tone.stringIndex, fret: currentScale.tone.fret },
    reveal: true,
  });
  setTimeout(newScaleQuestion, isRight ? 1200 : 2400);
}

function updateScaleScoreUI() {
  scaleScoreCorrectEl.textContent = String(statsScale.correct);
  scaleScoreTotalEl.textContent = String(statsScale.total);
  scaleScoreStreakEl.textContent = String(statsScale.streak);
}

function updateScaleStatsTable() {
  const rows = CAGED_SHAPE_ORDER.map((shapeKey) => {
    const s = statsScale.perShape[shapeKey];
    const pct = s.total ? Math.round((s.correct / s.total) * 100) : null;
    return `<tr><td>${shapeKey}形</td><td>${s.correct}/${s.total}</td><td>${pct === null ? "-" : pct + "%"}</td></tr>`;
  }).join("");
  scaleStatsTable.innerHTML = `<tr><th>形</th><th>正解/出題</th><th>正答率</th></tr>${rows}`;
}

function resetScore() {
  if (mode === "diagram") {
    statsDiagram.total = 0; statsDiagram.correct = 0; statsDiagram.streak = 0;
    statsDiagram.perShape = freshShapeStats();
    updateDiagramScoreUI();
    updateDiagramStatsTable();
  } else if (mode === "map") {
    statsMap.total = 0; statsMap.correct = 0; statsMap.streak = 0;
    statsMap.perShape = freshShapeStats();
    updateMapScoreUI();
    updateMapStatsTable();
  } else {
    statsScale.total = 0; statsScale.correct = 0; statsScale.streak = 0;
    statsScale.perShape = freshShapeStats();
    updateScaleScoreUI();
    updateScaleStatsTable();
  }
}

[...modePicker.children].forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});
nextBtn.addEventListener("click", newQuestion);
resetScoreBtn.addEventListener("click", resetScore);

buildRootPicker();
buildShapeAnswers(shapeAnswersDiagram, handleDiagramAnswer);
buildShapeAnswers(shapeAnswersMap, handleMapAnswer);
buildDegreeAnswers(degreeAnswersScale, handleScaleAnswer);
buildMapLegend();
updateDiagramScoreUI();
updateDiagramStatsTable();
updateMapScoreUI();
updateMapStatsTable();
updateScaleScoreUI();
updateScaleStatsTable();
setMode("diagram");

"use strict";

// 度数当てドリルのDOM/イベント部分。純粋ロジックはlogic.jsにある。

const STRING_LABELS = ["6弦(低E)", "5弦", "4弦", "3弦", "2弦", "1弦(高e)"];

const rootPicker = document.getElementById("rootPicker");
const modePicker = document.getElementById("modePicker");
const stringPicker = document.getElementById("stringPicker");
const nextBtn = document.getElementById("nextBtn");
const resetScoreBtn = document.getElementById("resetScoreBtn");
const rootInfo = document.getElementById("rootInfo");
const questionInfo = document.getElementById("questionInfo");
const fretboardSvg = document.getElementById("fretboard");
const clickHint = document.getElementById("clickHint");
const degreeAnswers = document.getElementById("degreeAnswers");
const feedback = document.getElementById("feedback");
const scoreCorrectEl = document.getElementById("scoreCorrect");
const scoreTotalEl = document.getElementById("scoreTotal");
const scoreStreakEl = document.getElementById("scoreStreak");
const stringStatsTable = document.getElementById("stringStatsTable");

let rootPc = 0; // C
let mode = "pos2deg";
let activeStrings = [0, 1, 2, 3, 4, 5];
let current = null; // {stringIndex, fret} in pos2deg / {degree} in deg2pos
let awaitingNext = false;

const layout = fretboardLayout(FRET_COUNT);

// 出題音の再生（app.jsのAudioEngine.playMelodyと同じ、倍音を重ねたピアノ風の減衰音）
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
  perString: STRINGS.map(() => ({ correct: 0, total: 0 })),
};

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

function buildStringPicker() {
  stringPicker.innerHTML = "";
  STRING_LABELS.forEach((label, i) => {
    const wrap = document.createElement("label");
    wrap.className = "stringChip";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = activeStrings.includes(i);
    cb.addEventListener("change", () => {
      const next = STRINGS.map((_, idx) => idx).filter((idx) =>
        idx === i ? cb.checked : activeStrings.includes(idx)
      );
      if (next.length === 0) {
        cb.checked = true; // 最低1本は残す
        return;
      }
      activeStrings = next;
      newQuestion();
    });
    wrap.appendChild(cb);
    wrap.appendChild(document.createTextNode(label));
    stringPicker.appendChild(wrap);
  });
}

function buildDegreeAnswers() {
  degreeAnswers.innerHTML = "";
  DEGREE_LABELS.forEach((label) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip degreeBtn";
    btn.textContent = label;
    btn.addEventListener("click", () => handleDegreeAnswer(label));
    degreeAnswers.appendChild(btn);
  });
}

function setMode(newMode) {
  mode = newMode;
  [...modePicker.children].forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  });
  degreeAnswers.style.display = mode === "pos2deg" ? "flex" : "none";
  clickHint.textContent = mode === "deg2pos" ? "指板をクリック（タップ）して回答してください" : "";
  newQuestion();
}

function getSvgPoint(evt) {
  const rect = fretboardSvg.getBoundingClientRect();
  const vb = fretboardSvg.viewBox.baseVal;
  return {
    x: (evt.clientX - rect.left) * (vb.width / rect.width),
    y: (evt.clientY - rect.top) * (vb.height / rect.height),
  };
}

function newQuestion() {
  awaitingNext = false;
  feedback.textContent = "";
  feedback.className = "";
  rootInfo.textContent = `ルート: ${PC_TO_NOTE_NAME[rootPc]}`;

  if (mode === "pos2deg") {
    current = pickRandomPosition(activeStrings, FRET_COUNT);
    questionInfo.textContent = "この音は何度？";
    renderFretboard(fretboardSvg, {
      numFrets: FRET_COUNT,
      activeStringIndices: activeStrings,
      highlight: { stringIndex: current.stringIndex, fret: current.fret, color: "#4fb3ff" },
    });
    playTone(freqAtPosition(current.stringIndex, current.fret));
  } else {
    current = { degree: pickRandomDegree() };
    questionInfo.textContent = `度数: ${current.degree}`;
    renderFretboard(fretboardSvg, { numFrets: FRET_COUNT, activeStringIndices: activeStrings });
  }
}

function recordResult(isRight, stringIndex) {
  stats.total++;
  if (isRight) {
    stats.correct++;
    stats.streak++;
  } else {
    stats.streak = 0;
  }
  stats.perString[stringIndex].total++;
  if (isRight) stats.perString[stringIndex].correct++;
  updateScoreUI();
  updateStringStatsTable();
}

function showFeedback(isRight, text) {
  feedback.textContent = text;
  feedback.className = isRight ? "ok" : "ng";
}

function handleDegreeAnswer(chosenDegree) {
  if (mode !== "pos2deg" || awaitingNext) return;
  awaitingNext = true;
  const correct = degreeAtPosition(rootPc, current.stringIndex, current.fret);
  const isRight = chosenDegree === correct;
  recordResult(isRight, current.stringIndex);
  showFeedback(isRight, isRight ? "正解！" : `不正解。正解は ${correct} でした`);
  renderFretboard(fretboardSvg, {
    numFrets: FRET_COUNT,
    activeStringIndices: activeStrings,
    highlight: {
      stringIndex: current.stringIndex,
      fret: current.fret,
      color: isRight ? "#22c55e" : "#ef4444",
      label: correct,
    },
  });
  setTimeout(newQuestion, isRight ? 900 : 2000);
}

function handleFretboardClick(evt) {
  if (mode !== "deg2pos" || awaitingNext) return;
  const { x, y } = getSvgPoint(evt);
  const { stringIndex, fret } = nearestFretboardPosition(x, y, layout, FRET_COUNT);
  if (!activeStrings.includes(stringIndex)) return;
  awaitingNext = true;
  const actualDegree = degreeAtPosition(rootPc, stringIndex, fret);
  const isRight = actualDegree === current.degree;
  recordResult(isRight, stringIndex);
  showFeedback(
    isRight,
    isRight ? "正解！" : `不正解。そこは ${actualDegree} でした（${current.degree} は他の位置にもあります）`
  );
  renderFretboard(fretboardSvg, {
    numFrets: FRET_COUNT,
    activeStringIndices: activeStrings,
    highlight: { stringIndex, fret, color: isRight ? "#22c55e" : "#ef4444", label: actualDegree },
  });
  setTimeout(newQuestion, isRight ? 1000 : 2200);
}

function updateScoreUI() {
  scoreCorrectEl.textContent = String(stats.correct);
  scoreTotalEl.textContent = String(stats.total);
  scoreStreakEl.textContent = String(stats.streak);
}

function updateStringStatsTable() {
  const rows = STRING_LABELS.map((label, i) => {
    const s = stats.perString[i];
    const pct = s.total ? Math.round((s.correct / s.total) * 100) : null;
    return `<tr><td>${label}</td><td>${s.correct}/${s.total}</td><td>${pct === null ? "-" : pct + "%"}</td></tr>`;
  }).join("");
  stringStatsTable.innerHTML = `<tr><th>弦</th><th>正解/出題</th><th>正答率</th></tr>${rows}`;
}

function resetScore() {
  stats.total = 0;
  stats.correct = 0;
  stats.streak = 0;
  stats.perString = STRINGS.map(() => ({ correct: 0, total: 0 }));
  updateScoreUI();
  updateStringStatsTable();
}

[...modePicker.children].forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});
nextBtn.addEventListener("click", newQuestion);
resetScoreBtn.addEventListener("click", resetScore);
fretboardSvg.addEventListener("click", handleFretboardClick);
// 最初のユーザー操作でAudioContextを有効化しておく（回答後のsetTimeout経由のnewQuestionはユーザー操作とみなされず、
// ブラウザの自動再生ポリシーでsuspendedのままになってしまうため）。
// iOS Safariはresume()だけでは不十分で、同じ操作の中で実際に音（無音でも可）を鳴らさないと解禁されないため、
// 無音バッファを1回再生して確実にアンロックする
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

buildRootPicker();
buildStringPicker();
buildDegreeAnswers();
updateScoreUI();
updateStringStatsTable();
setMode("pos2deg");

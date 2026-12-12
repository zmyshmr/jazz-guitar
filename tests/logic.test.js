"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  bareDegree,
  findToneForDegree,
  parseMelodyOrder,
  pcToFreq,
  shuffleArray,
  parseChord,
  parseProgression,
  STRINGS,
  WINDOW_SIZE,
  computeVoicing,
  colorForLabel,
  escapeHtml,
  PC_TO_NOTE_NAME,
  DEGREE_LABELS,
  pitchClassAtPosition,
  degreeForPitchClass,
  degreeAtPosition,
  freqAtPosition,
  pickRandomPosition,
  pickRandomDegree,
  FRET_COUNT,
  fretboardLayout,
  fretboardPointFor,
  nearestFretboardPosition,
  CAGED_SHAPES,
  CAGED_SHAPE_ORDER,
  cagedShapeSpan,
  cagedShapeBaseFret,
  cagedShapeDiagramData,
  cagedMapInstances,
  cagedShapeCenterFret,
  cagedShapeScaleTones,
  cagedNearestInstance,
  isBackbeat,
  nearestBeatTime,
  judgeTapDelta,
  summarizeTapResults,
} = require("../logic.js");

describe("bareDegree", () => {
  it("Rをルート(1)に変換する", () => {
    assert.equal(bareDegree("R"), "1");
  });
  it("臨時記号(♭/♯)を取り除く", () => {
    assert.equal(bareDegree("♭3"), "3");
    assert.equal(bareDegree("♯5"), "5");
    assert.equal(bareDegree("♭7"), "7");
    assert.equal(bareDegree("♭♭7"), "7");
  });
  it("臨時記号がなければそのまま返す", () => {
    assert.equal(bareDegree("7"), "7");
  });
});

describe("findToneForDegree", () => {
  it("コードの構成音から指定した度数を見つける", () => {
    const cmaj7 = parseChord("Cmaj7");
    const tone = findToneForDegree(cmaj7, "7");
    assert.deepEqual(tone, { pc: 11, label: "7" });
  });
  it("存在しない度数ならnullを返す（トライアドに7度を要求）", () => {
    const c = parseChord("C");
    assert.equal(findToneForDegree(c, "7"), null);
  });
});

describe("parseMelodyOrder", () => {
  it("有効な度数のカンマ区切りをパースする", () => {
    assert.deepEqual(parseMelodyOrder("1,3,5,7"), ["1", "3", "5", "7"]);
  });
  it("空白区切りでもパースできる", () => {
    assert.deepEqual(parseMelodyOrder("1 5 3"), ["1", "5", "3"]);
  });
  it("無効な度数は除外し、有効なものだけ残す", () => {
    assert.deepEqual(parseMelodyOrder("1,9,3"), ["1", "3"]);
  });
  it("有効な度数が一つもなければデフォルト(1,3,5,7)にフォールバックする", () => {
    assert.deepEqual(parseMelodyOrder("9,11"), ["1", "3", "5", "7"]);
  });
  it("空文字列もデフォルトにフォールバックする", () => {
    assert.deepEqual(parseMelodyOrder(""), ["1", "3", "5", "7"]);
  });
});

describe("pcToFreq", () => {
  it("A4(pc=9, octave=4)は440Hz", () => {
    assert.equal(pcToFreq(9, 4), 440);
  });
  it("C5(pc=0, octave=5)は約523.25Hz", () => {
    assert.ok(Math.abs(pcToFreq(0, 5) - 523.2511306011972) < 0.0001);
  });
});

describe("shuffleArray", () => {
  it("元の配列と同じ要素の多重集合を持つ（並び替えである）", () => {
    const original = ["1", "3", "5", "7"];
    const shuffled = shuffleArray(original);
    assert.deepEqual([...shuffled].sort(), [...original].sort());
  });
  it("元の配列を変更しない", () => {
    const original = ["1", "3", "5", "7"];
    shuffleArray(original);
    assert.deepEqual(original, ["1", "3", "5", "7"]);
  });
});

describe("parseChord", () => {
  it("ルートのみ（メジャートライアド）", () => {
    const c = parseChord("C");
    assert.equal(c.rootPc, 0);
    assert.equal(c.qualityKey, "maj");
    assert.equal(c.rootStringOverride, null);
  });
  it("マイナーセブンス", () => {
    const c = parseChord("Dm7");
    assert.equal(c.rootPc, 2);
    assert.equal(c.qualityKey, "min7");
  });
  it("ドミナントセブンス", () => {
    const c = parseChord("G7");
    assert.equal(c.rootPc, 7);
    assert.equal(c.qualityKey, "dom7");
  });
  it("シャープ・フラット付きルート（Unicode表記）", () => {
    const fSharpM7b5 = parseChord("F♯m7♭5");
    assert.equal(fSharpM7b5.rootPc, 6);
    assert.equal(fSharpM7b5.qualityKey, "min7b5");
    const bFlatMaj7 = parseChord("B♭maj7");
    assert.equal(bFlatMaj7.rootPc, 10);
    assert.equal(bFlatMaj7.qualityKey, "maj7");
  });
  it("大文字小文字でM7/m7を区別する", () => {
    assert.equal(parseChord("CM7").qualityKey, "maj7");
    assert.equal(parseChord("Cm7").qualityKey, "min7");
  });
  it("末尾の@6/@5/@4でルート弦を個別指定できる（ラベルからは取り除く）", () => {
    const c = parseChord("Dm7@5");
    assert.equal(c.rootStringOverride, 1);
    assert.equal(c.label, "Dm7");
  });
  it("別名表記（o7, -7, Δ7, 6/9など）を正しく解決する", () => {
    assert.equal(parseChord("Co7").qualityKey, "dim7");
    assert.equal(parseChord("C-7").qualityKey, "min7");
    assert.equal(parseChord("CΔ7").qualityKey, "maj7");
    assert.equal(parseChord("C6/9").qualityKey, "maj69");
  });
  it("空文字列や無効なルートはnullを返す", () => {
    assert.equal(parseChord(""), null);
    assert.equal(parseChord("   "), null);
    assert.equal(parseChord("H7"), null); // Hはルート音名として無効
  });
});

describe("parseProgression", () => {
  it("|区切りで複数コードを解析する", () => {
    const { chords, bad } = parseProgression("Dm7@5 | G7 | Cmaj7@6 | Cmaj7@6");
    assert.equal(chords.length, 4);
    assert.deepEqual(bad, []);
  });
  it("|がなければ空白区切りとして解析する", () => {
    const { chords } = parseProgression("C G Am F");
    assert.equal(chords.length, 4);
  });
  it("認識できないトークンはbadに振り分ける", () => {
    const { chords, bad } = parseProgression("C | Xyz123 | G");
    assert.equal(chords.length, 2);
    assert.deepEqual(bad, ["Xyz123"]);
  });
  it("空文字列は空のchords/badを返す（例外を投げない）", () => {
    const result = parseProgression("");
    assert.deepEqual(result, { chords: [], bad: [] });
  });
});

describe("computeVoicing", () => {
  it("指定したルート弦の、ルート音のfretがanchorFretと一致する", () => {
    for (const label of ["C", "Dm7", "G7", "Cmaj7", "F♯m7♭5"]) {
      const chord = parseChord(label);
      for (let rootStringIndex = 0; rootStringIndex < STRINGS.length; rootStringIndex++) {
        const { anchorFret, voicing } = computeVoicing(chord, rootStringIndex);
        assert.ok(anchorFret >= 0 && anchorFret <= 11);
        assert.equal(voicing[rootStringIndex].fret, anchorFret);
        assert.equal(voicing[rootStringIndex].label, "R");
      }
    }
  });
  it("フレットが見つかった弦は、そのピッチクラスが構成音と一致し、探索窓の範囲内にある", () => {
    const chord = parseChord("G7");
    const { anchorFret, voicing } = computeVoicing(chord, 0);
    const toneSet = chord.intervals.map(([semi, label]) => ({
      pc: (chord.rootPc + semi) % 12,
      label,
    }));
    voicing.forEach((v, i) => {
      if (v.fret === null) return;
      assert.ok(v.fret >= anchorFret && v.fret < anchorFret + WINDOW_SIZE);
      const pc = (STRINGS[i].openPc + v.fret) % 12;
      const tone = toneSet.find((t) => t.pc === pc && t.label === v.label);
      assert.ok(tone, `string ${i} の fret ${v.fret} が構成音と一致しない`);
    });
  });
  it("具体例: Cルートを5弦(A線)で弾くと3フレット", () => {
    const c = parseChord("C");
    const { anchorFret } = computeVoicing(c, 1);
    assert.equal(anchorFret, 3);
  });
});

describe("colorForLabel", () => {
  it("ルート(R)は赤系", () => {
    assert.equal(colorForLabel("R"), "#ff5a5f");
  });
  it("3度（臨時記号つきも含む）は青系", () => {
    assert.equal(colorForLabel("3"), "#3b82f6");
    assert.equal(colorForLabel("♭3"), "#3b82f6");
  });
  it("5度（臨時記号つきも含む）は緑系", () => {
    assert.equal(colorForLabel("5"), "#22c55e");
    assert.equal(colorForLabel("♭5"), "#22c55e");
    assert.equal(colorForLabel("♯5"), "#22c55e");
  });
  it("7度を含むラベルは紫系", () => {
    assert.equal(colorForLabel("7"), "#a855f7");
    assert.equal(colorForLabel("♭7"), "#a855f7");
    assert.equal(colorForLabel("♭♭7"), "#a855f7");
  });
  it("それ以外（9,11,13など）は橙系", () => {
    assert.equal(colorForLabel("9"), "#f59e0b");
  });
  it("ラベルがない場合はグレー", () => {
    assert.equal(colorForLabel(null), "#999");
  });
});

describe("escapeHtml", () => {
  it("HTML特殊文字をエスケープする", () => {
    assert.equal(escapeHtml(`<a href="x">&'</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  });
});

describe("PC_TO_NOTE_NAME / DEGREE_LABELS", () => {
  it("12個のピッチクラスすべてに音名がある", () => {
    assert.equal(PC_TO_NOTE_NAME.length, 12);
    assert.equal(PC_TO_NOTE_NAME[0], "C");
    assert.equal(PC_TO_NOTE_NAME[9], "A");
  });
  it("12個のピッチクラスすべてに度数ラベルがある", () => {
    assert.equal(DEGREE_LABELS.length, 12);
    assert.equal(DEGREE_LABELS[0], "1");
    assert.equal(DEGREE_LABELS[4], "3");
    assert.equal(DEGREE_LABELS[7], "5");
    assert.equal(DEGREE_LABELS[11], "7");
  });
});

describe("pitchClassAtPosition", () => {
  it("開放弦(0フレット)は開放音のピッチクラスそのもの", () => {
    assert.equal(pitchClassAtPosition(0, 0), STRINGS[0].openPc);
  });
  it("フレット分だけ半音が上がる", () => {
    assert.equal(pitchClassAtPosition(1, 3), (STRINGS[1].openPc + 3) % 12);
  });
  it("12フレット（1オクターブ上）は開放音と同じピッチクラス", () => {
    assert.equal(pitchClassAtPosition(5, 12), STRINGS[5].openPc);
  });
});

describe("degreeForPitchClass", () => {
  it("ルートと同じピッチクラスは1度", () => {
    assert.equal(degreeForPitchClass(0, 0), "1");
  });
  it("長3度・完全5度を正しく判定する（Cから見たE/G）", () => {
    assert.equal(degreeForPitchClass(0, 4), "3");
    assert.equal(degreeForPitchClass(0, 7), "5");
  });
  it("ルートをまたぐ場合も正しく判定する（Aから見たC＝♭3）", () => {
    assert.equal(degreeForPitchClass(9, 0), "♭3");
  });
  it("Gから見たFは♭7", () => {
    assert.equal(degreeForPitchClass(7, 5), "♭7");
  });
});

describe("degreeAtPosition", () => {
  it("ピッチクラス計算と度数計算を組み合わせた結果と一致する", () => {
    const rootPc = 9; // A
    const stringIndex = 0; // 6弦(開放E)
    const fret = 8; // E+8半音=C
    assert.equal(
      degreeAtPosition(rootPc, stringIndex, fret),
      degreeForPitchClass(rootPc, pitchClassAtPosition(stringIndex, fret)),
    );
    assert.equal(degreeAtPosition(rootPc, stringIndex, fret), "♭3");
  });
});

describe("freqAtPosition", () => {
  it("開放弦(fret=0)はそのまま開放弦の周波数", () => {
    assert.equal(freqAtPosition(0, 0), STRINGS[0].openFreq);
  });

  it("12フレット上がると周波数は2倍（1オクターブ）になる", () => {
    const freq = freqAtPosition(1, 12);
    assert.ok(Math.abs(freq - STRINGS[1].openFreq * 2) < 0.001);
  });
});

describe("pickRandomPosition", () => {
  it("指定した弦の範囲内から選ばれる", () => {
    for (let i = 0; i < 50; i++) {
      const { stringIndex, fret } = pickRandomPosition([1, 3], 12);
      assert.ok([1, 3].includes(stringIndex));
      assert.ok(fret >= 0 && fret <= 12);
    }
  });

  it("fretMinを指定すると、その下限〜numFretsの範囲から選ばれる（初心者モードのフレット範囲制限用）", () => {
    for (let i = 0; i < 50; i++) {
      const { fret } = pickRandomPosition([0], 12, 6);
      assert.ok(fret >= 6 && fret <= 12);
    }
  });
});

describe("pickRandomDegree", () => {
  it("12種類の度数ラベルのいずれかを返す", () => {
    for (let i = 0; i < 50; i++) {
      assert.ok(DEGREE_LABELS.includes(pickRandomDegree()));
    }
  });
});

describe("fretboardLayout / fretboardPointFor / nearestFretboardPosition", () => {
  it("1弦(index5)が一番上の行、6弦(index0)が一番下の行になる", () => {
    const layout = fretboardLayout(FRET_COUNT);
    const topString = fretboardPointFor(5, 0, layout);
    const bottomString = fretboardPointFor(0, 0, layout);
    assert.ok(topString.y < bottomString.y);
  });
  it("格子点の座標から元の弦・フレットに戻せる（往復変換）", () => {
    const layout = fretboardLayout(FRET_COUNT);
    for (let stringIndex = 0; stringIndex < STRINGS.length; stringIndex++) {
      for (let fret = 0; fret <= FRET_COUNT; fret++) {
        const { x, y } = fretboardPointFor(stringIndex, fret, layout);
        assert.deepEqual(nearestFretboardPosition(x, y, layout, FRET_COUNT), { stringIndex, fret });
      }
    }
  });
});

describe("cagedShapeSpan", () => {
  it("5形それぞれのオフセット範囲を返す", () => {
    assert.deepEqual(cagedShapeSpan("E"), { min: 0, max: 2 });
    assert.deepEqual(cagedShapeSpan("A"), { min: 0, max: 2 });
    assert.deepEqual(cagedShapeSpan("G"), { min: 0, max: 3 });
    assert.deepEqual(cagedShapeSpan("D"), { min: 0, max: 3 });
    assert.deepEqual(cagedShapeSpan("C"), { min: 0, max: 3 });
  });
});

describe("cagedShapeBaseFret", () => {
  it("ルートCのとき、CAGEDの名前どおりC→A→G→E→Dの順で基準フレットが並ぶ", () => {
    assert.equal(cagedShapeBaseFret("C", 0), 0);
    assert.equal(cagedShapeBaseFret("A", 0), 3);
    assert.equal(cagedShapeBaseFret("G", 0), 5);
    assert.equal(cagedShapeBaseFret("E", 0), 8);
    assert.equal(cagedShapeBaseFret("D", 0), 10);
  });
  it("基準フレットは常に0〜11の範囲に収まる", () => {
    for (const shapeKey of CAGED_SHAPE_ORDER) {
      for (let pc = 0; pc < 12; pc++) {
        const base = cagedShapeBaseFret(shapeKey, pc);
        assert.ok(base >= 0 && base <= 11);
      }
    }
  });
});

describe("cagedShapeDiagramData", () => {
  it("ルートCのC形は開放Cコード(x32010)と一致する", () => {
    const { anchorFret, voicing } = cagedShapeDiagramData("C", 0);
    assert.equal(anchorFret, 0);
    assert.deepEqual(voicing.map((v) => v.fret), [null, 3, 2, 0, 1, 0]);
    assert.deepEqual(voicing.map((v) => v.label), [null, "R", "3", "5", "R", "3"]);
  });
  it("cycleを1つ進めると基準フレットが12上がる", () => {
    const base0 = cagedShapeDiagramData("A", 0, 0);
    const base1 = cagedShapeDiagramData("A", 0, 1);
    assert.equal(base1.base, base0.base + 12);
  });
});

describe("cagedMapInstances", () => {
  it("フレット15以内で、5形がCAGEDの名前どおりの順に並ぶ", () => {
    const instances = cagedMapInstances(0, 15);
    assert.deepEqual(instances.slice(0, 5).map((i) => i.shape), ["C", "A", "G", "E", "D"]);
  });
  it("基準フレットは出現順に単調増加する", () => {
    const instances = cagedMapInstances(5, 15);
    for (let i = 1; i < instances.length; i++) {
      assert.ok(instances[i].base > instances[i - 1].base);
    }
  });
});

describe("cagedShapeCenterFret", () => {
  it("範囲の中央のフレットを返す", () => {
    assert.equal(cagedShapeCenterFret({ base: 5, span: { min: 0, max: 3 } }), 7);
  });
});

describe("cagedShapeScaleTones", () => {
  it("ルートCのC形：5弦(index1)はラの6度・シの7度・ド(R)の1度のみが残る（レ#などの半音は除外）", () => {
    const { base, perString } = cagedShapeScaleTones("C", 0);
    assert.equal(base, 0);
    assert.deepEqual(perString[1], [
      { fret: 0, offset: 0, label: "6", isChordTone: false },
      { fret: 2, offset: 2, label: "7", isChordTone: false },
      { fret: 3, offset: 3, label: "1", isChordTone: true },
    ]);
  });

  it("コードトーンの数は、その形の開放コードの構成音数（ミュート弦を除く）と一致する", () => {
    for (const shapeKey of CAGED_SHAPE_ORDER) {
      const expected = CAGED_SHAPES[shapeKey].filter((e) => e !== null).length;
      const { perString } = cagedShapeScaleTones(shapeKey, 3);
      const actual = perString.flat().filter((t) => t.isChordTone).length;
      assert.equal(actual, expected);
    }
  });

  it("残る音はすべて臨時記号なしの度数（メジャースケール上の音）のみ", () => {
    for (const shapeKey of CAGED_SHAPE_ORDER) {
      const { perString } = cagedShapeScaleTones(shapeKey, 7);
      for (const tones of perString) {
        for (const t of tones) {
          assert.ok(!t.label.includes("♭") && !t.label.includes("♯"));
        }
      }
    }
  });

  it("cycleを1つ進めるとbaseが12上がり、度数の内容は変わらない", () => {
    const d0 = cagedShapeScaleTones("G", 2, 0);
    const d1 = cagedShapeScaleTones("G", 2, 1);
    assert.equal(d1.base, d0.base + 12);
    assert.deepEqual(d1.perString.map((t) => t.map((x) => x.label)), d0.perString.map((t) => t.map((x) => x.label)));
  });
});

describe("cagedNearestInstance", () => {
  it("基準フレット0に一番近いのは、ルートCで基準フレットが最も低いC形", () => {
    const inst = cagedNearestInstance(0, 0);
    assert.equal(inst.shape, "C");
    assert.equal(inst.base, 0);
  });
  it("基準フレット12にちょうど重なるD形（中心フレット12）が選ばれる", () => {
    const inst = cagedNearestInstance(0, 12);
    assert.equal(inst.shape, "D");
    assert.equal(inst.base, 10);
    assert.equal(cagedShapeCenterFret(inst), 12);
  });
  it("どのルート・基準フレットでも、選ばれた形の中心フレットが探索範囲内で最も近い", () => {
    for (const rootPc of [0, 5, 9]) {
      for (const referenceFret of [0, 7, 15, 22]) {
        const inst = cagedNearestInstance(rootPc, referenceFret);
        const allInstances = cagedMapInstances(rootPc, 30);
        const bestDist = Math.min(...allInstances.map((i) => Math.abs(cagedShapeCenterFret(i) - referenceFret)));
        assert.equal(Math.abs(cagedShapeCenterFret(inst) - referenceFret), bestDist);
      }
    }
  });
});

describe("isBackbeat", () => {
  it("4拍子では1拍目(0)・3拍目(2)がfalse、2拍目(1)・4拍目(3)がtrue", () => {
    assert.equal(isBackbeat(0), false);
    assert.equal(isBackbeat(1), true);
    assert.equal(isBackbeat(2), false);
    assert.equal(isBackbeat(3), true);
  });
  it("beatsPerBarを変えても奇数インデックスのみtrue", () => {
    assert.equal(isBackbeat(5, 8), true);
    assert.equal(isBackbeat(6, 8), false);
  });
});

describe("nearestBeatTime", () => {
  it("最も近い拍時刻のインデックスと差分(ms)を返す。タップが遅れていれば正の値", () => {
    const beats = [0, 0.5, 1.0, 1.5];
    const r = nearestBeatTime(0.52, beats);
    assert.equal(r.index, 1);
    assert.ok(Math.abs(r.deltaMs - 20) < 1e-6);
  });
  it("タップが早ければ負の値", () => {
    const beats = [0, 0.5, 1.0, 1.5];
    const r = nearestBeatTime(0.48, beats);
    assert.equal(r.index, 1);
    assert.ok(Math.abs(r.deltaMs - (-20)) < 1e-6);
  });
  it("空配列ならnull", () => {
    assert.equal(nearestBeatTime(0.5, []), null);
  });
});

describe("judgeTapDelta", () => {
  it("許容範囲内はperfect", () => {
    assert.equal(judgeTapDelta(10, 40), "perfect");
    assert.equal(judgeTapDelta(-40, 40), "perfect");
  });
  it("許容範囲を超えるが3倍以内は早ければearly・遅ければlate", () => {
    assert.equal(judgeTapDelta(-100, 40), "early");
    assert.equal(judgeTapDelta(100, 40), "late");
  });
  it("許容範囲の3倍を超えるとmiss", () => {
    assert.equal(judgeTapDelta(200, 40), "miss");
    assert.equal(judgeTapDelta(-200, 40), "miss");
  });
});

describe("summarizeTapResults", () => {
  it("判定ごとの件数と、miss以外の平均ズレを返す", () => {
    const results = [
      { deltaMs: 10, judge: "perfect" },
      { deltaMs: -20, judge: "perfect" },
      { deltaMs: 90, judge: "late" },
      { deltaMs: 300, judge: "miss" },
    ];
    const s = summarizeTapResults(results);
    assert.deepEqual(s.counts, { perfect: 2, early: 0, late: 1, miss: 1 });
    assert.equal(s.total, 4);
    assert.ok(Math.abs(s.avgDeltaMs - (10 - 20 + 90) / 3) < 1e-9);
  });
  it("結果が空ならavgDeltaMsはnull", () => {
    const s = summarizeTapResults([]);
    assert.equal(s.avgDeltaMs, null);
    assert.equal(s.total, 0);
  });
});

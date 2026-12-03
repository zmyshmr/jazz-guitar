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

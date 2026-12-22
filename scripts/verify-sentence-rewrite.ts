import assert from "node:assert/strict";
import {
  buildPreviewRewriteChips,
  joinRewritePhrases,
  matchTextToRewriteChips,
  splitRewriteAnswerIntoPhrases,
} from "../src/lib/sentence-rewrite";
import { buildOpaqueRewriteChips } from "../src/lib/sentence-rewrite-server";
import { isEssayAutoMatch } from "../src/lib/grading";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

test("Empty or whitespace answers return empty phrase list", () => {
  assert.deepEqual(splitRewriteAnswerIntoPhrases(""), []);
  assert.deepEqual(splitRewriteAnswerIntoPhrases("   \n\t  "), []);
  assert.deepEqual(
    buildOpaqueRewriteChips({
      attemptId: "att-1",
      questionId: "q-1",
      sampleAnswer: "   ",
    }),
    []
  );
});

test("Short sentence (<= 6 words) splits cleanly into words and rejoins identically", () => {
  const sample = "He is too young to drive.";
  const phrases = splitRewriteAnswerIntoPhrases(sample);
  assert.deepEqual(phrases, ["He", "is", "too", "young", "to", "drive."]);
  assert.equal(joinRewritePhrases(phrases), sample);
  assert.equal(isEssayAutoMatch(joinRewritePhrases(phrases), sample, []), true);
});

test("Medium sentence with comma groups phrases without crossing punctuation boundaries", () => {
  const sample = "Although it was raining heavily, we decided to go camping.";
  const phrases = splitRewriteAnswerIntoPhrases(sample);
  assert.ok(phrases.length >= 4 && phrases.length <= 8, `Got ${phrases.length}: ${JSON.stringify(phrases)}`);
  for (const p of phrases) {
    // No comma should appear in the middle of a phrase
    const commaIdx = p.indexOf(",");
    assert.ok(commaIdx === -1 || commaIdx === p.length - 1, `Comma crossed in phrase: "${p}"`);
  }
  assert.equal(joinRewritePhrases(phrases), sample);
  assert.equal(isEssayAutoMatch(joinRewritePhrases(phrases), sample, []), true);
});

test("Long sentence caps chip count comfortably for mobile dragging", () => {
  const sample =
    "I have not seen my best friend since we graduated from high school in Hanoi five years ago.";
  const phrases = splitRewriteAnswerIntoPhrases(sample);
  assert.ok(phrases.length >= 6 && phrases.length <= 12, `Got ${phrases.length}`);
  assert.equal(joinRewritePhrases(phrases), sample);
});

test("Vietnamese Unicode sentence stays NFC intact and matches grading", () => {
  const sample = "Mặc dù trời mưa to, chúng tôi vẫn đi học đúng giờ.";
  const phrases = splitRewriteAnswerIntoPhrases(sample);
  assert.ok(phrases.length >= 4);
  assert.equal(joinRewritePhrases(phrases), sample);
  assert.equal(isEssayAutoMatch(joinRewritePhrases(phrases), sample, []), true);
});

test("Server opaque chips are deterministic, shuffled, and use non-sequential opaque IDs", () => {
  const sample = "He is so tall that he can touch the ceiling.";
  const original = splitRewriteAnswerIntoPhrases(sample);

  const chipsA = buildOpaqueRewriteChips({
    attemptId: "attempt-abc",
    questionId: "question-xyz",
    sampleAnswer: sample,
  });
  const chipsB = buildOpaqueRewriteChips({
    attemptId: "attempt-abc",
    questionId: "question-xyz",
    sampleAnswer: sample,
  });

  // Deterministic across page reloads
  assert.deepEqual(chipsA, chipsB);

  // Shuffled order differs from original
  assert.equal(chipsA.length, original.length);
  assert.notDeepEqual(
    chipsA.map((c) => c.text),
    original
  );

  // IDs are opaque unique hashes (never sequential indices)
  const idSet = new Set(chipsA.map((c) => c.id));
  assert.equal(idSet.size, chipsA.length);
  for (const c of chipsA) {
    assert.match(c.id, /^rc_[0-9a-f]{10}$/);
  }
});

test("matchTextToRewriteChips supports exact, partial, case-insensitive, and wrong-order input", () => {
  const sample = "She speaks English fluently.";
  const chips = buildOpaqueRewriteChips({
    attemptId: "att-2",
    questionId: "q-2",
    sampleAnswer: sample,
  });

  // Empty text
  assert.deepEqual(matchTextToRewriteChips("", chips), {
    exactMatch: true,
    selectedIds: [],
  });

  // Case-insensitive + missing period still snaps back cleanly
  const fullMatch = matchTextToRewriteChips("she speaks english fluently", chips);
  assert.equal(fullMatch.exactMatch, true);
  assert.equal(fullMatch.selectedIds.length, 4);
  const rebuilt = joinRewritePhrases(
    fullMatch.selectedIds.map((id) => chips.find((c) => c.id === id)!.text)
  );
  assert.equal(rebuilt, sample);

  // Wrong order still matches exact chip IDs (preserving student's order)
  const wrongOrder = matchTextToRewriteChips("English she speaks", chips);
  assert.equal(wrongOrder.exactMatch, true);
  assert.deepEqual(
    wrongOrder.selectedIds.map((id) => chips.find((c) => c.id === id)!.text),
    ["English", "She", "speaks"]
  );

  // Custom typed text with unknown word reports exactMatch: false so UI preserves text
  const custom = matchTextToRewriteChips("She talks very clearly", chips);
  assert.equal(custom.exactMatch, false);
  assert.deepEqual(custom.selectedIds, []);
});

test("Duplicate chips receive unique IDs and match without exponential blowup", () => {
  // 6 words -> 6 individual chips all identical
  const sixSample = "the the the the the the";
  const sixChips = buildOpaqueRewriteChips({
    attemptId: "att-dup-6",
    questionId: "q-dup-6",
    sampleAnswer: sixSample,
  });
  assert.equal(sixChips.length, 6);
  assert.equal(new Set(sixChips.map((c) => c.id)).size, 6);

  // 8 words -> grouped into 5 duplicate phrase chips ("the the" and "the")
  const eightSample = "the the the the the the the the";
  const eightOriginal = splitRewriteAnswerIntoPhrases(eightSample);
  const eightChips = buildOpaqueRewriteChips({
    attemptId: "att-dup-8",
    questionId: "q-dup-8",
    sampleAnswer: eightSample,
  });
  assert.equal(eightChips.length, eightOriginal.length);
  assert.equal(new Set(eightChips.map((c) => c.id)).size, eightOriginal.length);

  const started = Date.now();
  const res = matchTextToRewriteChips("the the the", eightChips);
  const elapsed = Date.now() - started;
  assert.equal(res.exactMatch, true);
  assert.equal(
    joinRewritePhrases(res.selectedIds.map((id) => eightChips.find((c) => c.id === id)!.text)),
    "the the the"
  );
  assert.ok(elapsed < 100, `Matcher took too long: ${elapsed}ms`);
});

test("Preview shuffle produces shuffled chips deterministically and varies across rounds", () => {
  const sample = "She suggested going to the cinema tonight.";
  const r0 = buildPreviewRewriteChips(sample, "q-0:0");
  const r1 = buildPreviewRewriteChips(sample, "q-0:1");
  const original = splitRewriteAnswerIntoPhrases(sample);
  assert.notDeepEqual(r0.map((c) => c.text), original);
  assert.notDeepEqual(r1.map((c) => c.text), original);
  assert.equal(r0.length, original.length);
  assert.equal(r1.length, original.length);
});

test("Drag-drop and typing produce the same grading outcome (correct & incorrect)", () => {
  const sample = "He is so tall that he can touch the ceiling.";
  const acceptable = ["He is tall enough to touch the ceiling."];
  const phrases = splitRewriteAnswerIntoPhrases(sample);

  const dragCorrect = joinRewritePhrases(phrases);
  const typeCorrect = "he is so tall that he can touch the ceiling";
  const typeAcceptable = "He is tall enough to touch the ceiling";
  const dragWrong = joinRewritePhrases([...phrases].reverse());

  assert.equal(isEssayAutoMatch(dragCorrect, sample, acceptable), true);
  assert.equal(isEssayAutoMatch(typeCorrect, sample, acceptable), true);
  assert.equal(isEssayAutoMatch(typeAcceptable, sample, acceptable), true);
  assert.equal(isEssayAutoMatch(dragWrong, sample, acceptable), false);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);

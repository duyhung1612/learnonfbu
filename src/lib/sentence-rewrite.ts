import { normalizeEssayText } from "./grading";

export interface RewritePhraseChip {
  id: string;
  text: string;
}

export interface RewriteChipMatchResult {
  exactMatch: boolean;
  selectedIds: string[];
}

function hashSeedFnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cleanWhitespace(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .normalize("NFC")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\u00a0\u202f\s]+/g, " ")
    .trim();
}

function normalizeTokenForMatch(raw: string): string {
  const base = normalizeEssayText(raw);
  if (!base) return "";
  return base
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/，/g, ",")
    .replace(/．/g, ".")
    .replace(/\s+([.,;?!:])/g, "$1")
    .replace(/^[“"']+|[”"']+$/g, "")
    .replace(/[.,;?!:]+$/g, "")
    .trim();
}

function tokenizeWords(raw: string): string[] {
  const cleaned = cleanWhitespace(raw);
  if (!cleaned) return [];
  return cleaned.split(" ").filter(Boolean);
}

/**
 * Splits a canonical sentence rewrite answer into readable phrase chips.
 * Works identically on server (student attempts) and client (teacher preview):
 * - Short sentences (≤ 6 words): split into individual words for meaningful reordering.
 * - Medium/long sentences (≥ 7 words): group into natural phrases while never crossing
 *   major punctuation boundaries (`,`, `;`, `:`), capping total chips around ~10 pills.
 */
export function splitRewriteAnswerIntoPhrases(
  rawAnswer: string | null | undefined
): string[] {
  const cleaned = cleanWhitespace(rawAnswer);
  if (!cleaned) return [];

  const allWords = cleaned.split(" ").filter(Boolean);
  if (allWords.length <= 1) return allWords;
  if (allWords.length <= 6) return allWords;

  // Group words into clause segments that break right after , ; : —
  const segments: string[][] = [];
  let current: string[] = [];
  for (const w of allWords) {
    current.push(w);
    if (/[,;:—]$/.test(w)) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length > 0) {
    segments.push(current);
  }

  // Aim for ~5–10 chips overall so mobile drag/tap remains comfortable
  const targetTotalChunks =
    allWords.length <= 10
      ? Math.min(7, Math.max(5, Math.ceil(allWords.length / 2)))
      : allWords.length <= 16
      ? Math.min(9, Math.max(6, Math.ceil(allWords.length / 2)))
      : Math.min(11, Math.max(7, Math.ceil(allWords.length / 2.5)));

  const maxChunkSize = allWords.length >= 18 ? 3 : 2;
  const phrases: string[] = [];

  for (const seg of segments) {
    const n = seg.length;
    if (n <= 2) {
      phrases.push(seg.join(" "));
      continue;
    }

    const proportional = Math.max(
      1,
      Math.round((n / allWords.length) * targetTotalChunks)
    );
    const minChunksNeeded = Math.ceil(n / maxChunkSize);
    const chunkCount = Math.min(n, Math.max(proportional, minChunksNeeded));

    const baseSize = Math.floor(n / chunkCount);
    let remainder = n - baseSize * chunkCount;
    let cursor = 0;

    for (let i = 0; i < chunkCount && cursor < n; i++) {
      const size = baseSize + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      const slice = seg.slice(cursor, cursor + size);
      if (slice.length > 0) {
        phrases.push(slice.join(" "));
      }
      cursor += size;
    }
  }

  return phrases;
}

/**
 * Joins ordered phrase chips back into the student's rewritten sentence text.
 */
export function joinRewritePhrases(phrases: string[]): string {
  const cleaned = phrases.map((p) => cleanWhitespace(p)).filter(Boolean);
  if (cleaned.length === 0) return "";
  return cleaned
    .join(" ")
    .replace(/\s+([.,;?!:])/g, "$1")
    .trim();
}

/**
 * Ensures shuffled chips are not left in the exact original answer order whenever
 * there are at least 2 distinct phrase texts.
 */
export function ensureDifferentPhraseOrder(
  originalTexts: string[],
  shuffled: RewritePhraseChip[]
): RewritePhraseChip[] {
  if (shuffled.length < 2) return shuffled;
  const distinctCount = new Set(originalTexts.map((t) => t.trim())).size;
  if (distinctCount < 2) return shuffled;

  const matchesOriginal = shuffled.every(
    (chip, idx) => chip.text === originalTexts[idx]
  );
  if (!matchesOriginal) return shuffled;

  const next = [...shuffled];
  const swapIdx = next.findIndex((c, i) => i > 0 && c.text !== originalTexts[0]);
  if (swapIdx > 0) {
    [next[0], next[swapIdx]] = [next[swapIdx], next[0]];
  }
  return next;
}

/**
 * Deterministic client-safe shuffle for teacher preview (no Node crypto).
 */
export function buildPreviewRewriteChips(
  sampleAnswer: string | null | undefined,
  seedSuffix = "preview"
): RewritePhraseChip[] {
  const phrases = splitRewriteAnswerIntoPhrases(sampleAnswer);
  if (phrases.length === 0) return [];

  const rng = createMulberry32(
    hashSeedFnv1a(`${phrases.join("|")}::${seedSuffix}`)
  );
  const items: RewritePhraseChip[] = phrases.map((text, idx) => ({
    id: `pv_${hashSeedFnv1a(`${seedSuffix}:${idx}:${text}`).toString(36)}_${idx}`,
    text,
  }));

  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }

  return ensureDifferentPhraseOrder(phrases, items);
}

/**
 * Maps a student's current `textAnswer` string back onto ordered chip IDs.
 * Returns `exactMatch: true` only when every token in `textAnswer` decomposes cleanly
 * into distinct available chips (order may differ from the canonical answer).
 * Case-insensitive and tolerant of trailing punctuation so typed text transfers cleanly.
 */
export function matchTextToRewriteChips(
  textAnswer: string | null | undefined,
  chips: RewritePhraseChip[]
): RewriteChipMatchResult {
  const inputWordsRaw = tokenizeWords(textAnswer || "");
  if (inputWordsRaw.length === 0) {
    return { exactMatch: true, selectedIds: [] };
  }
  if (chips.length === 0) {
    return { exactMatch: false, selectedIds: [] };
  }

  const inputWords = inputWordsRaw
    .map((w) => normalizeTokenForMatch(w))
    .filter(Boolean);
  if (inputWords.length === 0) {
    return { exactMatch: true, selectedIds: [] };
  }

  const chipTokens = chips.map((chip) => ({
    id: chip.id,
    tokens: tokenizeWords(chip.text)
      .map((w) => normalizeTokenForMatch(w))
      .filter(Boolean),
  }));

  const used = new Set<string>();
  const selectedIds: string[] = [];

  // Depth-first match with memoized failure states + step cap to avoid blowup on duplicate words
  const failed = new Set<string>();
  let steps = 0;
  const MAX_DFS_STEPS = 400;

  function dfs(pos: number): boolean {
    if (pos >= inputWords.length) return true;
    if (++steps > MAX_DFS_STEPS) return false;
    const stateKey = `${pos}|${Array.from(used).sort().join(",")}`;
    if (failed.has(stateKey)) return false;

    const triedSignatures = new Set<string>();
    for (const chip of chipTokens) {
      if (used.has(chip.id) || chip.tokens.length === 0) continue;
      if (pos + chip.tokens.length > inputWords.length) continue;

      const sig = chip.tokens.join("\u0001");
      if (triedSignatures.has(sig)) continue;

      let matches = true;
      for (let k = 0; k < chip.tokens.length; k++) {
        if (inputWords[pos + k] !== chip.tokens[k]) {
          matches = false;
          break;
        }
      }
      if (!matches) continue;
      triedSignatures.add(sig);

      used.add(chip.id);
      selectedIds.push(chip.id);
      if (dfs(pos + chip.tokens.length)) {
        return true;
      }
      selectedIds.pop();
      used.delete(chip.id);
    }

    failed.add(stateKey);
    return false;
  }

  if (dfs(0)) {
    return { exactMatch: true, selectedIds };
  }

  return { exactMatch: false, selectedIds: [] };
}

import crypto from "crypto";
import {
  ensureDifferentPhraseOrder,
  splitRewriteAnswerIntoPhrases,
  type RewritePhraseChip,
} from "./sentence-rewrite";

/**
 * Server-only helper that splits a SENTENCE_REWRITE canonical answer into shuffled
 * phrase chips with opaque deterministic HMAC IDs scoped to (attemptId, questionId).
 * Never returns the raw sample answer or original index order.
 */
export function buildOpaqueRewriteChips(params: {
  attemptId: string;
  questionId: string;
  sampleAnswer: string | null | undefined;
}): RewritePhraseChip[] {
  const phrases = splitRewriteAnswerIntoPhrases(params.sampleAnswer);
  if (phrases.length === 0) return [];

  const scopeKey = `${params.attemptId}:${params.questionId}`;
  const items: RewritePhraseChip[] = phrases.map((text, idx) => {
    const idHash = crypto
      .createHmac("sha256", scopeKey)
      .update(`chip:${idx}:${text}`)
      .digest("hex")
      .slice(0, 10);
    return { id: `rc_${idHash}`, text };
  });

  // Sort deterministically by independent HMAC digests so emission order leaks nothing
  const ranked = items.map((chip, idx) => ({
    chip,
    sortKey: crypto
      .createHmac("sha256", scopeKey)
      .update(`order:${idx}:${chip.id}`)
      .digest("hex"),
  }));
  ranked.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  return ensureDifferentPhraseOrder(
    phrases,
    ranked.map((r) => r.chip)
  );
}

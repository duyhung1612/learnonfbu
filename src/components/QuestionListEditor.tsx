"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { UX_EASE } from "./MotionPrimitives";
import {
  AlertTriangle,
  Check,
  Headphones,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  CHOICE_LABELS,
  ChoiceLabel,
  EssaySubtypeKind,
  MatchingPairItem,
  ParsedQuestion,
  QuestionKind,
  validateParsedQuestion,
} from "@/lib/parsers/types";
import { ESSAY_SUBTYPE_LABELS } from "@/lib/exam-sections";
import { useToast } from "./ToastProvider";

const TYPE_BADGE: Record<QuestionKind, { label: string; cls: string }> = {
  MULTIPLE_CHOICE: {
    label: "Trắc nghiệm",
    cls: "bg-blue-100 text-blue-800",
  },
  LISTENING: {
    label: "Phần Nghe",
    cls: "bg-indigo-100 text-indigo-800",
  },
  ESSAY: {
    label: "Tự luận",
    cls: "bg-purple-100 text-purple-800",
  },
  MATCHING: {
    label: "Matching",
    cls: "bg-amber-100 text-amber-800",
  },
};

export function QuestionListEditor(props: {
  questions: ParsedQuestion[];
  onChange: (next: ParsedQuestion[]) => void;
  disabled?: boolean;
}) {
  const { showToast } = useToast();
  const [uploadingAudioIdx, setUploadingAudioIdx] = useState<number | null>(
    null
  );
  const [draftNewQ, setDraftNewQ] = useState<ParsedQuestion | null>(null);
  const [uploadingDraftAudio, setUploadingDraftAudio] = useState(false);
  const [draftAiRawText, setDraftAiRawText] = useState("");
  const [draftAiRepairing, setDraftAiRepairing] = useState(false);
  const [draftAiBatch, setDraftAiBatch] = useState<ParsedQuestion[]>([]);
  const [cardRepairIdx, setCardRepairIdx] = useState<number | null>(null);
  const [cardRepairText, setCardRepairText] = useState("");
  const [cardRepairBusy, setCardRepairBusy] = useState(false);

  function revalidateAt(idx: number, next: ParsedQuestion): ParsedQuestion {
    const validated = validateParsedQuestion(
      {
        index: idx + 1,
        sourceLabel: next.sourceLabel || `Câu ${idx + 1}`,
        questionType: next.questionType,
        content: next.content,
        choices: next.choices,
        correctOption: next.correctOption,
        essaySubtype: next.essaySubtype,
        essayPromptHint: next.essayPromptHint,
        essaySampleAnswer: next.essaySampleAnswer,
        essayAcceptableAnswers: next.essayAcceptableAnswers,
        matchingPairs: next.matchingPairs,
        audioFileName: next.audioFileName,
        audioFileKey: next.audioFileKey,
        audioFileSize: next.audioFileSize,
        audioMimeType: next.audioMimeType,
        explanation: next.explanation,
        aiNormalized: next.aiNormalized,
        aiChanges: next.aiChanges,
        aiUncertain: next.aiUncertain,
        aiUncertaintyReason: next.aiUncertaintyReason,
      },
      { requireListeningAudio: true }
    );
    return validated;
  }

  function updateQuestion(
    idx: number,
    updater: (q: ParsedQuestion) => ParsedQuestion
  ) {
    props.onChange(
      props.questions.map((q, i) =>
        i === idx ? revalidateAt(idx, updater(q)) : q
      )
    );
  }

  function switchQuestionType(idx: number, nextType: QuestionKind) {
    updateQuestion(idx, (cur) => {
      if (nextType === cur.questionType) return cur;
      if (nextType === "ESSAY") {
        return {
          ...cur,
          questionType: "ESSAY",
          essaySubtype: cur.essaySubtype || "EN_TO_VI",
          essaySampleAnswer: cur.essaySampleAnswer || "",
          essayAcceptableAnswers: cur.essayAcceptableAnswers || [],
        };
      }
      if (nextType === "MATCHING") {
        return {
          ...cur,
          questionType: "MATCHING",
          matchingPairs:
            cur.matchingPairs && cur.matchingPairs.length >= 2
              ? cur.matchingPairs
              : [
                  { id: "p1", left: "", right: "" },
                  { id: "p2", left: "", right: "" },
                ],
        };
      }
      const fallbackChoices =
        cur.choices.length >= 2
          ? cur.choices
          : [
              { label: "A" as ChoiceLabel, content: "" },
              { label: "B" as ChoiceLabel, content: "" },
              { label: "C" as ChoiceLabel, content: "" },
              { label: "D" as ChoiceLabel, content: "" },
            ];
      return {
        ...cur,
        questionType: nextType,
        choices: fallbackChoices,
      };
    });
  }

  function updateChoice(qIdx: number, label: ChoiceLabel, content: string) {
    updateQuestion(qIdx, (q) => {
      const exists = q.choices.some((c) => c.label === label);
      const nextChoices = exists
        ? q.choices.map((c) => (c.label === label ? { ...c, content } : c))
        : [...q.choices, { label, content }].sort(
            (a, b) =>
              CHOICE_LABELS.indexOf(a.label) - CHOICE_LABELS.indexOf(b.label)
          );
      return { ...q, choices: nextChoices };
    });
  }

  function removeChoice(qIdx: number, label: ChoiceLabel) {
    updateQuestion(qIdx, (q) => ({
      ...q,
      choices: q.choices.filter((c) => c.label !== label),
      correctOption: q.correctOption === label ? null : q.correctOption,
    }));
  }

  function deleteQuestion(idx: number) {
    props.onChange(
      props.questions
        .filter((_, i) => i !== idx)
        .map((q, newIdx) => {
          const prevLabel = q.sourceLabel || "";
          return revalidateAt(newIdx, {
            ...q,
            sourceLabel: /^Câu\s+\d+/.test(prevLabel)
              ? prevLabel.replace(/^Câu\s+\d+/, `Câu ${newIdx + 1}`)
              : prevLabel,
          });
        })
    );
  }

  function openNewQuestionDraft(kind: QuestionKind) {
    const nextIdx = props.questions.length;
    setDraftAiRawText("");
    setDraftAiBatch([]);
    setDraftNewQ({
      index: nextIdx + 1,
      sourceLabel: `Câu ${nextIdx + 1} (thêm mới)`,
      questionType: kind,
      content:
        kind === "MATCHING"
          ? "Nối các mục ở cột trái với cặp phù hợp ở cột phải:"
          : "",
      choices:
        kind === "MULTIPLE_CHOICE" || kind === "LISTENING"
          ? [
              { label: "A" as ChoiceLabel, content: "" },
              { label: "B" as ChoiceLabel, content: "" },
              { label: "C" as ChoiceLabel, content: "" },
              { label: "D" as ChoiceLabel, content: "" },
            ]
          : [],
      correctOption: null,
      essaySubtype: kind === "ESSAY" ? ("EN_TO_VI" as EssaySubtypeKind) : null,
      essaySampleAnswer: kind === "ESSAY" ? "" : undefined,
      essayAcceptableAnswers: kind === "ESSAY" ? [] : undefined,
      matchingPairs:
        kind === "MATCHING"
          ? [
              { id: "p1", left: "", right: "" },
              { id: "p2", left: "", right: "" },
            ]
          : undefined,
      explanation: "",
      errors: [],
    });
  }

  function buildSeedTextFromQuestion(q: ParsedQuestion): string {
    const parts: string[] = [];
    if (q.content.trim()) parts.push(q.content.trim());
    if (q.questionType === "MATCHING" && q.matchingPairs?.length) {
      q.matchingPairs.forEach((p, idx) => {
        if (p.left.trim() || p.right.trim()) {
          parts.push(`${idx + 1}. ${p.left.trim()} -> ${p.right.trim()}`);
        }
      });
    } else if (q.questionType === "ESSAY") {
      if (q.essaySampleAnswer?.trim()) {
        parts.push(`Đáp án mẫu: ${q.essaySampleAnswer.trim()}`);
      }
    } else {
      q.choices.forEach((c) => {
        if (c.content.trim()) parts.push(`${c.label}. ${c.content.trim()}`);
      });
      if (q.correctOption) parts.push(`Đáp án: ${q.correctOption}`);
    }
    if (q.explanation.trim()) parts.push(`Giải thích: ${q.explanation.trim()}`);
    return parts.join("\n");
  }

  async function runAiRepairRequest(params: {
    rawText: string;
    targetType: QuestionKind;
    defaultEssaySubtype?: EssaySubtypeKind;
    startIndex: number;
  }): Promise<{ questions: ParsedQuestion[]; changes: string[] } | null> {
    const res = await fetch("/api/teacher/ai-repair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      showToast(
        data?.error || "AI chưa xử lý được đoạn văn này.",
        "err",
        "AI sửa định dạng thất bại"
      );
      return null;
    }
    return {
      questions: (data?.questions || []) as ParsedQuestion[],
      changes: (data?.changes || []) as string[],
    };
  }

  async function handleCardAiRepair(qIdx: number) {
    const targetQ = props.questions[qIdx];
    if (!targetQ || cardRepairBusy || !cardRepairText.trim()) return;
    setCardRepairBusy(true);
    try {
      const result = await runAiRepairRequest({
        rawText: cardRepairText,
        targetType: targetQ.questionType,
        defaultEssaySubtype: targetQ.essaySubtype || "EN_TO_VI",
        startIndex: qIdx + 1,
      });
      if (!result || result.questions.length === 0) return;

      const preservedAudio = {
        audioFileKey: targetQ.audioFileKey ?? null,
        audioFileName: targetQ.audioFileName ?? null,
        audioFileSize: targetQ.audioFileSize ?? null,
        audioMimeType: targetQ.audioMimeType ?? null,
      };

      const repaired = result.questions.map((rq, offset) => {
        const merged =
          rq.questionType === "LISTENING" && !rq.audioFileKey
            ? { ...rq, ...preservedAudio }
            : rq;
        return revalidateAt(qIdx + offset, merged);
      });

      const nextList = [
        ...props.questions.slice(0, qIdx),
        ...repaired,
        ...props.questions.slice(qIdx + 1),
      ].map((q, idx) => revalidateAt(idx, q));

      props.onChange(nextList);
      setCardRepairIdx(null);
      setCardRepairText("");
      showToast(
        repaired.length === 1
          ? `AI đã sửa định dạng cho Câu ${qIdx + 1}.`
          : `AI đã chuẩn hóa thành ${repaired.length} câu hoàn chỉnh tại vị trí Câu ${qIdx + 1}.`,
        "ok",
        "AI đã sửa định dạng"
      );
    } finally {
      setCardRepairBusy(false);
    }
  }

  async function handleDraftAiProcess(directImport: boolean) {
    if (!draftNewQ || draftAiRepairing) return;
    if (!draftAiRawText.trim()) {
      showToast(
        "Vui lòng dán đoạn văn bản hoặc dữ liệu thô cần AI xử lý.",
        "warn",
        "Chưa có nội dung"
      );
      return;
    }
    setDraftAiRepairing(true);
    try {
      const result = await runAiRepairRequest({
        rawText: draftAiRawText,
        targetType: draftNewQ.questionType,
        defaultEssaySubtype: draftNewQ.essaySubtype || "EN_TO_VI",
        startIndex: props.questions.length + 1,
      });
      if (!result || result.questions.length === 0) return;

      const preservedDraftAudio =
        draftNewQ.questionType === "LISTENING" && draftNewQ.audioFileKey
          ? {
              audioFileKey: draftNewQ.audioFileKey,
              audioFileName: draftNewQ.audioFileName,
              audioFileSize: draftNewQ.audioFileSize,
              audioMimeType: draftNewQ.audioMimeType,
            }
          : {};

      const prepared = result.questions.map((rq, offset) =>
        revalidateAt(props.questions.length + offset, {
          ...rq,
          ...(rq.questionType === "LISTENING" && !rq.audioFileKey
            ? preservedDraftAudio
            : {}),
        })
      );

      if (directImport) {
        props.onChange([...props.questions, ...prepared]);
        setDraftNewQ(null);
        setDraftAiRawText("");
        setDraftAiBatch([]);
        const remainingErr = prepared.filter((q) => q.errors.length > 0).length;
        showToast(
          remainingErr === 0
            ? `AI đã chuẩn hóa và import ${prepared.length} câu hỏi hoàn chỉnh vào bài!`
            : `AI đã chuẩn hóa & import ${prepared.length} câu vào bài (còn ${remainingErr} câu cần chọn đáp án/file nghe ngay trên thẻ).`,
          remainingErr === 0 ? "ok" : "warn",
          "Import nâng cao hoàn tất"
        );
        return;
      }

      if (prepared.length === 1) {
        setDraftAiBatch([]);
        setDraftNewQ({
          ...prepared[0],
          sourceLabel: `Câu ${props.questions.length + 1} (AI chuẩn hóa)`,
        });
        showToast(
          "AI đã tự xử lý định dạng và điền sẵn vào mẫu bên dưới. Hãy kiểm tra và bấm 'Lưu thêm câu vào đề'.",
          "ok",
          "Đã điền mẫu chuẩn"
        );
      } else {
        setDraftAiBatch(prepared);
        setDraftNewQ({
          ...prepared[0],
          sourceLabel: `Câu ${props.questions.length + 1} (AI chuẩn hóa)`,
        });
        showToast(
          `AI đã tách và chuẩn hóa ${prepared.length} câu từ đoạn văn. Bấm 'Import tất cả (${prepared.length} câu)' hoặc sửa riêng từng câu.`,
          "ok",
          `Tách được ${prepared.length} câu`
        );
      }
    } finally {
      setDraftAiRepairing(false);
    }
  }

  function handleImportAllAiBatch() {
    if (draftAiBatch.length === 0) return;
    const merged = [
      ...props.questions,
      ...draftAiBatch.map((q, offset) =>
        revalidateAt(props.questions.length + offset, q)
      ),
    ];
    props.onChange(merged);
    const addedCount = draftAiBatch.length;
    setDraftAiBatch([]);
    setDraftNewQ(null);
    setDraftAiRawText("");
    showToast(`Đã import tất cả ${addedCount} câu hỏi vào bài!`, "ok");
  }

  function handleCommitDraftQuestion() {
    if (!draftNewQ) return;
    const validated = revalidateAt(props.questions.length, draftNewQ);
    if (validated.errors.length > 0) {
      setDraftNewQ(validated);
      showToast(validated.errors[0], "warn", "Chưa đủ thông tin câu mới");
      return;
    }
    props.onChange([...props.questions, validated]);
    setDraftNewQ(null);
    showToast(`Đã thêm Câu ${validated.index} vào đề.`, "ok");
  }

  async function handleDraftAudioUpload(file: File | null) {
    if (!file || uploadingDraftAudio || !draftNewQ) return;
    setUploadingDraftAudio(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/teacher/audio", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể tải file nghe lên.", "err");
        return;
      }
      setDraftNewQ((cur) =>
        cur
          ? {
              ...cur,
              audioFileKey: data.audioFileKey,
              audioFileName: data.audioFileName,
              audioFileSize: data.audioFileSize,
              audioMimeType: data.audioMimeType,
              errors: [],
            }
          : cur
      );
      showToast(`Đã tải file nghe "${data.audioFileName}" thành công.`, "ok");
    } catch {
      showToast("Lỗi kết nối khi tải file nghe lên.", "err");
    } finally {
      setUploadingDraftAudio(false);
    }
  }

  async function handleAudioUpload(qIdx: number, file: File | null) {
    if (!file || uploadingAudioIdx !== null) return;
    setUploadingAudioIdx(qIdx);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/teacher/audio", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể tải file nghe lên.", "err");
        return;
      }

      updateQuestion(qIdx, (cur) => ({
        ...cur,
        audioFileKey: data.audioFileKey,
        audioFileName: data.audioFileName,
        audioFileSize: data.audioFileSize,
        audioMimeType: data.audioMimeType,
      }));
      showToast(`Đã tải file nghe "${data.audioFileName}" thành công.`, "ok");
    } catch {
      showToast("Lỗi kết nối khi tải file nghe lên.", "err");
    } finally {
      setUploadingAudioIdx(null);
    }
  }

  async function handleRemoveAudio(qIdx: number) {
    const target = props.questions[qIdx];
    const oldKey = target?.audioFileKey;
    updateQuestion(qIdx, (cur) => ({
      ...cur,
      audioFileKey: null,
      audioFileName: null,
      audioFileSize: null,
      audioMimeType: null,
    }));

    if (oldKey) {
      const usedElsewhere = props.questions.some(
        (other, i) => i !== qIdx && other.audioFileKey === oldKey
      );
      if (!usedElsewhere) {
        await fetch("/api/teacher/audio", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audioFileKey: oldKey }),
        }).catch(() => {});
      }
    }
  }

  function applyAudioToEmptyListening(sourceQ: ParsedQuestion) {
    if (!sourceQ.audioFileKey) return;
    let updatedCount = 0;
    const next = props.questions.map((q, idx) => {
      if (q.questionType === "LISTENING" && !q.audioFileKey) {
        updatedCount++;
        return revalidateAt(idx, {
          ...q,
          audioFileKey: sourceQ.audioFileKey,
          audioFileName: sourceQ.audioFileName,
          audioFileSize: sourceQ.audioFileSize,
          audioMimeType: sourceQ.audioMimeType,
        });
      }
      return q;
    });
    if (updatedCount > 0) {
      props.onChange(next);
      showToast(
        `Đã gắn file nghe "${sourceQ.audioFileName}" cho ${updatedCount} câu Nghe chưa có audio.`,
        "ok"
      );
    } else {
      showToast("Tất cả các câu Nghe khác đều đã có file nghe.", "warn");
    }
  }

  const existingAudios = Array.from(
    new Map(
      props.questions
        .filter((q) => q.audioFileKey && q.audioFileName)
        .map((q) => [
          q.audioFileKey!,
          {
            audioFileKey: q.audioFileKey!,
            audioFileName: q.audioFileName!,
            audioFileSize: q.audioFileSize ?? null,
            audioMimeType: q.audioMimeType ?? null,
          },
        ])
    ).values()
  );

  return (
    <div className="space-y-4">
      <AnimatePresence initial={false}>
        {props.questions.map((q, qIdx) => {
          const missingListeningAudio =
            q.questionType === "LISTENING" && !q.audioFileKey?.trim();
          const effectiveErrors = [
            ...q.errors,
            ...(missingListeningAudio &&
            !q.errors.some((e) => e.includes("chưa gắn file âm thanh"))
              ? ["Câu Nghe chưa gắn file âm thanh (.mp3 / .wav / .m4a)."]
              : []),
          ];
          const hasErr = effectiveErrors.length > 0;
          const cardKey = `${q.sourceLabel || "question"}-${qIdx}`;
          const isManualNew = (q.sourceLabel || "").includes("thêm mới");
          const typeBadge = TYPE_BADGE[q.questionType];

          return (
            <motion.div
              key={cardKey}
              layout
              initial={{ opacity: 0, y: isManualNew ? -12 : 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{
                duration: 0.2,
                delay: isManualNew ? 0 : Math.min(qIdx * 0.02, 0.22),
                ease: "easeOut",
              }}
              id={`preview-q-${qIdx + 1}`}
              className={`scroll-mt-24 rounded-2xl border bg-white p-5 shadow-sm transition-shadow ${
                hasErr ? "border-red-300 ring-2 ring-red-100" : "border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                    Câu {qIdx + 1}
                  </span>
                  <span
                    className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${typeBadge.cls}`}
                  >
                    {typeBadge.label}
                  </span>
                  {q.sourceLabel && (
                    <span className="whitespace-nowrap text-xs text-slate-500">
                      ({q.sourceLabel})
                    </span>
                  )}
                  {hasErr ? (
                    <span className="whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                      Lỗi cần sửa
                    </span>
                  ) : (
                    <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                      Hợp lệ
                    </span>
                  )}
                  {q.aiNormalized && (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                      <Sparkles className="h-3 w-3" />
                      AI đã sửa
                    </span>
                  )}
                  {q.aiUncertain && (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      <AlertTriangle className="h-3 w-3" />
                      GV xác nhận
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!props.disabled && (
                    <>
                      <select
                        value={q.questionType}
                        onChange={(e) =>
                          switchQuestionType(
                            qIdx,
                            e.target.value as QuestionKind
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 outline-none focus:border-blue-600"
                      >
                        <option value="MULTIPLE_CHOICE">Loại: Trắc nghiệm</option>
                        <option value="LISTENING">Loại: Phần Nghe</option>
                        <option value="ESSAY">Loại: Tự luận</option>
                        <option value="MATCHING">Loại: Matching</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => deleteQuestion(qIdx)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa câu
                      </button>
                    </>
                  )}
                </div>
              </div>

              {(q.aiNormalized || q.aiUncertain) &&
                ((q.aiChanges && q.aiChanges.length > 0) ||
                  q.aiUncertaintyReason) && (
                  <div
                    className={`mb-3 rounded-xl border p-3 text-xs ${
                      q.aiUncertain
                        ? "border-amber-200 bg-amber-50/70 text-amber-900"
                        : "border-indigo-200 bg-indigo-50/70 text-indigo-900"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>Trợ lý AI chuẩn hóa file đề:</span>
                      </div>
                      {q.aiUncertain && !hasErr && !props.disabled && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(qIdx, (cur) => ({
                              ...cur,
                              aiUncertain: false,
                              aiUncertaintyReason: undefined,
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                        >
                          <Check className="h-3 w-3" />
                          Xác nhận đã kiểm tra
                        </button>
                      )}
                    </div>
                    {q.aiUncertaintyReason && (
                      <div className="mt-1 font-medium text-amber-900">
                        • Cần chú ý: {q.aiUncertaintyReason}
                      </div>
                    )}
                    {q.aiChanges && q.aiChanges.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-[11px] opacity-90">
                        {q.aiChanges.map((chg, cIdx) => (
                          <li key={cIdx}>• {chg}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

              {hasErr && (
                <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      {effectiveErrors.map((err, i) => (
                        <div key={i}>• {err}</div>
                      ))}
                    </div>
                    {!props.disabled && (
                      <button
                        type="button"
                        data-testid={`ai-repair-card-btn-${qIdx}`}
                        onClick={() => {
                          if (cardRepairIdx === qIdx) {
                            setCardRepairIdx(null);
                          } else {
                            setCardRepairIdx(qIdx);
                            setCardRepairText(buildSeedTextFromQuestion(q));
                          }
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-800 hover:bg-indigo-50"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                        <span>
                          {cardRepairIdx === qIdx
                            ? "Đóng hộp AI sửa"
                            : "AI sửa định dạng / Import lại câu này"}
                        </span>
                      </button>
                    )}
                  </div>

                  {!props.disabled && cardRepairIdx === qIdx && (
                    <div className="rounded-xl border border-indigo-200 bg-white p-3 space-y-2">
                      <div className="text-[11px] font-bold text-indigo-950">
                        Dán đoạn văn thô / dữ liệu bị sai của câu này để AI chuẩn hóa lại ({typeBadge.label}):
                      </div>
                      <textarea
                        rows={4}
                        data-testid={`ai-repair-card-textarea-${qIdx}`}
                        value={cardRepairText}
                        onChange={(e) => setCardRepairText(e.target.value)}
                        placeholder={
                          q.questionType === "MATCHING"
                            ? "Ví dụ: dán 2 cột từ–nghĩa, 1. apple - quả táo, hoặc Cột 1 / Cột 2..."
                            : "Dán nội dung câu hỏi, các lựa chọn A/B/C/D, đáp án đúng..."
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
                      />
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setCardRepairIdx(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Đóng
                        </button>
                        <button
                          type="button"
                          data-testid={`ai-repair-card-submit-${qIdx}`}
                          disabled={cardRepairBusy || !cardRepairText.trim()}
                          onClick={() => void handleCardAiRepair(qIdx)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
                        >
                          {cardRepairBusy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          <span>
                            {cardRepairBusy
                              ? "AI đang xử lý..."
                              : "AI chuẩn hóa & Cập nhật câu"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-3">
                {/* Nội dung file nghe cho phần Nghe */}
                {q.questionType === "LISTENING" && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                        <Headphones className="h-4 w-4 text-indigo-700" />
                        <span>File nghe đính kèm (.mp3, .wav, .m4a · tối đa 15 MB)</span>
                      </div>

                      {!props.disabled && q.audioFileKey && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => applyAudioToEmptyListening(q)}
                            className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
                          >
                            Gắn cho các câu Nghe chưa có file
                          </button>
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                            <RefreshCw className="h-3 w-3" />
                            <span>Thay file</span>
                            <input
                              type="file"
                              accept=".mp3,.wav,.m4a,audio/*"
                              className="hidden"
                              onChange={(e) =>
                                void handleAudioUpload(
                                  qIdx,
                                  e.target.files?.[0] || null
                                )
                              }
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => void handleRemoveAudio(qIdx)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                          >
                            Xóa file
                          </button>
                        </div>
                      )}
                    </div>

                    {uploadingAudioIdx === qIdx ? (
                      <div className="flex items-center gap-2 text-xs font-medium text-indigo-800">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Đang tải file âm thanh lên Cloud Storage...</span>
                      </div>
                    ) : q.audioFileKey ? (
                      <div className="space-y-1.5">
                        <div className="text-xs font-medium text-indigo-900">
                          Tệp hiện tại:{" "}
                          <code className="font-mono font-bold">
                            {q.audioFileName}
                          </code>
                          {q.audioFileSize
                            ? ` (${(q.audioFileSize / 1024).toFixed(1)} KB)`
                            : ""}
                        </div>
                        <audio
                          controls
                          preload="metadata"
                          src={`/api/audio?key=${encodeURIComponent(
                            q.audioFileKey
                          )}`}
                          className="h-9 w-full"
                        />
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {q.audioFileName && (
                          <div className="text-[11px] font-medium text-amber-800">
                            Gợi ý từ file đề:{" "}
                            <code className="font-mono font-bold">
                              {q.audioFileName}
                            </code>{" "}
                            (chưa tải file âm thanh thật lên hệ thống)
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                        {!props.disabled && (
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-800">
                            <Upload className="h-3.5 w-3.5" />
                            <span>Thêm file nghe (.mp3 / .wav / .m4a)</span>
                            <input
                              type="file"
                              accept=".mp3,.wav,.m4a,audio/*"
                              className="hidden"
                              onChange={(e) =>
                                void handleAudioUpload(
                                  qIdx,
                                  e.target.files?.[0] || null
                                )
                              }
                            />
                          </label>
                        )}

                        {!props.disabled && existingAudios.length > 0 && (
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              const picked = existingAudios.find(
                                (a) => a.audioFileKey === e.target.value
                              );
                              if (!picked) return;
                              updateQuestion(qIdx, (cur) => ({
                                ...cur,
                                ...picked,
                              }));
                            }}
                            className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-medium text-indigo-900 outline-none"
                          >
                            <option value="">
                              -- Hoặc chọn lại file nghe có sẵn --
                            </option>
                            {existingAudios.map((a) => (
                              <option
                                key={a.audioFileKey}
                                value={a.audioFileKey}
                              >
                                Dùng lại: {a.audioFileName}
                              </option>
                            ))}
                          </select>
                        )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nội dung câu hỏi / đề bài *
                  </label>
                  <textarea
                    rows={2}
                    disabled={props.disabled}
                    value={q.content}
                    onChange={(e) =>
                      updateQuestion(qIdx, (cur) => ({
                        ...cur,
                        content: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 disabled:bg-slate-50"
                  />
                </div>

                {/* Giao diện Tự luận */}
                {q.questionType === "ESSAY" && (
                  <div className="space-y-3 rounded-xl border border-purple-200 bg-purple-50/40 p-3.5">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Dạng Tự luận *
                        </label>
                        <select
                          disabled={props.disabled}
                          value={q.essaySubtype || "EN_TO_VI"}
                          onChange={(e) =>
                            updateQuestion(qIdx, (cur) => ({
                              ...cur,
                              essaySubtype: e.target.value as EssaySubtypeKind,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium outline-none focus:border-blue-600 disabled:bg-slate-50"
                        >
                          {(
                            Object.keys(
                              ESSAY_SUBTYPE_LABELS
                            ) as EssaySubtypeKind[]
                          ).map((sub) => (
                            <option key={sub} value={sub}>
                              {ESSAY_SUBTYPE_LABELS[sub]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Câu gốc / Gợi ý cho học sinh (tùy chọn)
                        </label>
                        <input
                          type="text"
                          disabled={props.disabled}
                          value={q.essayPromptHint || ""}
                          onChange={(e) =>
                            updateQuestion(qIdx, (cur) => ({
                              ...cur,
                              essayPromptHint: e.target.value,
                            }))
                          }
                          placeholder="Ví dụ: Dùng cấu trúc so...that..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Đáp án mẫu (để web chấm đối chiếu tự động) *
                      </label>
                      <textarea
                        rows={2}
                        disabled={props.disabled}
                        value={q.essaySampleAnswer || ""}
                        onChange={(e) =>
                          updateQuestion(qIdx, (cur) => ({
                            ...cur,
                            essaySampleAnswer: e.target.value,
                          }))
                        }
                        placeholder="Nhập đáp án chuẩn xác nhất..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Các đáp án khác chấp nhận được (ngăn cách bằng dấu | hoặc xuống dòng)
                      </label>
                      <textarea
                        rows={2}
                        disabled={props.disabled}
                        value={(q.essayAcceptableAnswers || []).join(" | ")}
                        onChange={(e) => {
                          const list = e.target.value
                            .split(/\s*[|\n]\s*/)
                            .map((s) => s.trim())
                            .filter(Boolean);
                          updateQuestion(qIdx, (cur) => ({
                            ...cur,
                            essayAcceptableAnswers: list,
                          }));
                        }}
                        placeholder="Đáp án chấp nhận 1 | Đáp án chấp nhận 2"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                )}

                {/* Giao diện Matching */}
                {q.questionType === "MATCHING" && (
                  <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-950">
                        Các cặp nối đúng (tối thiểu 2 cặp)
                      </span>
                      {!props.disabled && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(qIdx, (cur) => {
                              const pairs = cur.matchingPairs || [];
                              return {
                                ...cur,
                                matchingPairs: [
                                  ...pairs,
                                  {
                                    id: `p${pairs.length + 1}_${Date.now().toString().slice(-3)}`,
                                    left: "",
                                    right: "",
                                  },
                                ],
                              };
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          <Plus className="h-3 w-3" />
                          Thêm cặp nối
                        </button>
                      )}
                    </div>

                    {(q.matchingPairs || []).map((pair: MatchingPairItem, pIdx) => (
                      <div
                        key={pair.id || pIdx}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <span className="w-6 text-xs font-bold text-slate-600">
                          {pIdx + 1}.
                        </span>
                        <input
                          type="text"
                          disabled={props.disabled}
                          value={pair.left}
                          placeholder="Vế trái (từ / câu)"
                          onChange={(e) =>
                            updateQuestion(qIdx, (cur) => ({
                              ...cur,
                              matchingPairs: (cur.matchingPairs || []).map(
                                (item, i) =>
                                  i === pIdx
                                    ? { ...item, left: e.target.value }
                                    : item
                              ),
                            }))
                          }
                          className="flex-1 min-w-[160px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                        />
                        <span className="text-xs font-bold text-slate-400">
                          ↔
                        </span>
                        <input
                          type="text"
                          disabled={props.disabled}
                          value={pair.right}
                          placeholder="Vế phải tương ứng"
                          onChange={(e) =>
                            updateQuestion(qIdx, (cur) => ({
                              ...cur,
                              matchingPairs: (cur.matchingPairs || []).map(
                                (item, i) =>
                                  i === pIdx
                                    ? { ...item, right: e.target.value }
                                    : item
                              ),
                            }))
                          }
                          className="flex-1 min-w-[160px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                        />
                        {!props.disabled &&
                          (q.matchingPairs?.length || 0) > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion(qIdx, (cur) => ({
                                  ...cur,
                                  matchingPairs: (cur.matchingPairs || []).filter(
                                    (_, i) => i !== pIdx
                                  ),
                                }))
                              }
                              className="rounded p-1 text-red-500 hover:bg-red-50"
                              title="Xóa cặp này"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Giao diện Trắc nghiệm & Phần Nghe */}
                {(q.questionType === "MULTIPLE_CHOICE" ||
                  q.questionType === "LISTENING") && (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {CHOICE_LABELS.map((label) => {
                      const choiceObj = q.choices.find(
                        (c) => c.label === label
                      );
                      const isSelectedCorrect = q.correctOption === label;
                      return (
                        <div
                          key={label}
                          className={`flex items-center gap-2 rounded-xl border p-2.5 ${
                            isSelectedCorrect
                              ? "border-emerald-400 bg-emerald-50/70"
                              : "border-slate-200 bg-slate-50/60"
                          }`}
                        >
                          <input
                            type="radio"
                            disabled={props.disabled}
                            name={`correct-${qIdx}`}
                            checked={isSelectedCorrect}
                            onChange={() =>
                              updateQuestion(qIdx, (cur) => ({
                                ...cur,
                                correctOption: label,
                              }))
                            }
                            title={`Chọn ${label} làm đáp án đúng`}
                            className="h-4 w-4 accent-emerald-600"
                          />
                          <span className="text-xs font-bold text-slate-700 w-4">
                            {label}.
                          </span>
                          <input
                            type="text"
                            disabled={props.disabled}
                            value={choiceObj?.content ?? ""}
                            placeholder={`Lựa chọn ${label}${
                              label === "C" || label === "D" ? " (tùy chọn)" : ""
                            }`}
                            onChange={(e) =>
                              updateChoice(qIdx, label, e.target.value)
                            }
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                          />
                          {!props.disabled &&
                            choiceObj &&
                            (label === "C" || label === "D") && (
                              <button
                                type="button"
                                onClick={() => removeChoice(qIdx, label)}
                                className="text-xs text-slate-400 hover:text-red-600"
                                title={`Bỏ lựa chọn ${label}`}
                              >
                                ×
                              </button>
                            )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giải thích đáp án (khuyên có)
                  </label>
                  <textarea
                    rows={2}
                    disabled={props.disabled}
                    value={q.explanation}
                    onChange={(e) =>
                      updateQuestion(qIdx, (cur) => ({
                        ...cur,
                        explanation: e.target.value,
                      }))
                    }
                    placeholder="Giải thích ngắn gọn đáp án đúng..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                  />
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {!props.disabled && draftNewQ && (
          <motion.div
            key="builder-drawer"
            initial={{ opacity: 0, y: -10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: UX_EASE }}
            className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/30 p-5 space-y-4 shadow-sm"
          >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-indigo-700 px-2.5 py-1 text-xs font-bold text-white">
                Soạn câu mới · {TYPE_BADGE[draftNewQ.questionType].label}
              </span>
              <span className="text-xs text-slate-500">
                (Bấm &quot;Hủy bỏ&quot; nếu bạn chưa muốn thêm câu này — không ảnh hưởng bài hiện tại)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDraftNewQ(null)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Hủy bỏ
            </button>
          </div>

          {draftNewQ.errors.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {draftNewQ.errors.map((err, i) => (
                <div key={i}>• {err}</div>
              ))}
            </div>
          )}

          {/* Khung Import nâng cao bằng AI trong từng mục Thêm Trắc nghiệm / Nghe / Tự luận / Matching */}
          <div
            data-testid="advanced-ai-import-box"
            className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <span>
                  Import chay nâng cao bằng AI ({TYPE_BADGE[draftNewQ.questionType].label}) — Không từ chối dữ liệu sai định dạng
                </span>
              </div>
              {draftAiBatch.length > 1 && (
                <button
                  type="button"
                  onClick={handleImportAllAiBatch}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                >
                  <Plus className="h-3 w-3" />
                  <span>Import tất cả ({draftAiBatch.length} câu) vào bài</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-600">
              {draftNewQ.questionType === "MATCHING"
                ? "Dán toàn bộ đoạn Matching (kể cả sai mẫu: 2 cột 1../A.., 'từ - nghĩa', 'từ -> nghĩa', bảng Word, dấu chấm phẩy hoặc chưa có dòng Đáp án) — AI tự xử lý thành cặp Matching chuẩn và import vào bài."
                : draftNewQ.questionType === "LISTENING"
                ? "Dán đoạn câu hỏi Nghe lộn xộn (kèm A/B/C/D dính dòng, [Audio: ...], đáp án *) — AI tự chuẩn hóa và giữ lại file audio bạn vừa chọn."
                : draftNewQ.questionType === "ESSAY"
                ? "Dán 1 hoặc nhiều câu Tự luận thô (VD: 'Câu gốc -> Đáp án mẫu', 'Dịch sang tiếng Việt...', hoặc danh sách đánh số tự do) — AI tự nhận diện hướng dịch & đáp án mẫu."
                : "Dán 1 hoặc nhiều câu Trắc nghiệm dính dòng, chữ thường a/b/c/d, thiếu 'Câu X:', đáp án * hoặc bảng key — AI tự tách về đúng định dạng Trắc nghiệm."}
            </p>
            <textarea
              rows={4}
              data-testid="advanced-ai-import-textarea"
              value={draftAiRawText}
              onChange={(e) => setDraftAiRawText(e.target.value)}
              placeholder={
                draftNewQ.questionType === "MATCHING"
                  ? "Ví dụ dán:\n1. algorithm - thuật toán\n2. database -> cơ sở dữ liệu\nhoặc Cột 1: 1. book 2. pen | Cột 2: A. bút B. sách | Đáp án: 1-B, 2-A"
                  : draftNewQ.questionType === "ESSAY"
                  ? "Ví dụ dán:\n1. Dịch sang tiếng Việt: Technology changes our lives. -> Công nghệ thay đổi cuộc sống của chúng ta."
                  : "Ví dụ dán:\n1) She ____ to school every day. a) go b) goes* c) going d) gone"
              }
              className="w-full rounded-xl border border-indigo-200 bg-indigo-50/30 px-3 py-2 text-xs outline-none focus:border-indigo-600"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                data-testid="ai-fill-draft-btn"
                disabled={draftAiRepairing || !draftAiRawText.trim()}
                onClick={() => void handleDraftAiProcess(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
              >
                {draftAiRepairing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>AI chuẩn hóa &amp; Điền vào mẫu</span>
              </button>
              <button
                type="button"
                data-testid="ai-direct-import-btn"
                disabled={draftAiRepairing || !draftAiRawText.trim()}
                onClick={() => void handleDraftAiProcess(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                {draftAiRepairing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>AI sửa &amp; Import thẳng vào bài</span>
              </button>
            </div>
          </div>

          {draftNewQ.questionType === "LISTENING" && (
            <div className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-2">
              <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                <Headphones className="h-4 w-4 text-indigo-700" />
                File nghe bắt buộc (.mp3, .wav, .m4a · tối đa 15 MB)
              </div>
              {draftNewQ.audioFileKey ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
                  <span className="font-mono font-bold">{draftNewQ.audioFileName}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftNewQ({
                        ...draftNewQ,
                        audioFileKey: null,
                        audioFileName: null,
                      })
                    }
                    className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                  >
                    Bỏ file
                  </button>
                </div>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-800">
                  {uploadingDraftAudio ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {uploadingDraftAudio
                      ? "Đang tải lên..."
                      : "Chọn file nghe (.mp3 / .wav / .m4a)"}
                  </span>
                  <input
                    type="file"
                    accept=".mp3,.wav,.m4a,audio/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleDraftAudioUpload(e.target.files?.[0] || null)
                    }
                  />
                </label>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nội dung câu hỏi *
            </label>
            <textarea
              rows={2}
              value={draftNewQ.content}
              onChange={(e) =>
                setDraftNewQ({ ...draftNewQ, content: e.target.value, errors: [] })
              }
              placeholder="Nhập nội dung câu hỏi..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
            />
          </div>

          {draftNewQ.questionType === "ESSAY" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Dạng Tự luận
                </label>
                <select
                  value={draftNewQ.essaySubtype || "EN_TO_VI"}
                  onChange={(e) =>
                    setDraftNewQ({
                      ...draftNewQ,
                      essaySubtype: e.target.value as EssaySubtypeKind,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {(Object.keys(ESSAY_SUBTYPE_LABELS) as EssaySubtypeKind[]).map(
                    (k) => (
                      <option key={k} value={k}>
                        {ESSAY_SUBTYPE_LABELS[k]}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Đáp án mẫu *
                </label>
                <input
                  type="text"
                  value={draftNewQ.essaySampleAnswer || ""}
                  onChange={(e) =>
                    setDraftNewQ({
                      ...draftNewQ,
                      essaySampleAnswer: e.target.value,
                      errors: [],
                    })
                  }
                  placeholder="Nhập câu đáp án chuẩn..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
          ) : draftNewQ.questionType === "MATCHING" ? (
            <div className="space-y-2">
              {(draftNewQ.matchingPairs || []).map((pair, pIdx) => (
                <div key={pair.id} className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={pair.left}
                    onChange={(e) => {
                      const nextPairs = [...(draftNewQ.matchingPairs || [])];
                      nextPairs[pIdx] = { ...pair, left: e.target.value };
                      setDraftNewQ({ ...draftNewQ, matchingPairs: nextPairs, errors: [] });
                    }}
                    placeholder={`Từ #${pIdx + 1} (cột trái)`}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={pair.right}
                    onChange={(e) => {
                      const nextPairs = [...(draftNewQ.matchingPairs || [])];
                      nextPairs[pIdx] = { ...pair, right: e.target.value };
                      setDraftNewQ({ ...draftNewQ, matchingPairs: nextPairs, errors: [] });
                    }}
                    placeholder={`Định nghĩa #${pIdx + 1} (cột phải)`}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  const pairs = draftNewQ.matchingPairs || [];
                  setDraftNewQ({
                    ...draftNewQ,
                    matchingPairs: [
                      ...pairs,
                      { id: `p${pairs.length + 1}`, left: "", right: "" },
                    ],
                  });
                }}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                + Thêm cặp nối
              </button>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {CHOICE_LABELS.map((label) => {
                const cObj = draftNewQ.choices.find((c) => c.label === label);
                return (
                  <div
                    key={label}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2"
                  >
                    <input
                      type="radio"
                      name="draft-correct"
                      checked={draftNewQ.correctOption === label}
                      onChange={() =>
                        setDraftNewQ({ ...draftNewQ, correctOption: label, errors: [] })
                      }
                      className="h-4 w-4 accent-emerald-600"
                    />
                    <span className="text-xs font-bold">{label}.</span>
                    <input
                      type="text"
                      value={cObj?.content ?? ""}
                      placeholder={`Lựa chọn ${label}${
                        label === "C" || label === "D" ? " (tùy chọn)" : ""
                      }`}
                      onChange={(e) => {
                        const val = e.target.value;
                        const exists = draftNewQ.choices.some((c) => c.label === label);
                        const nextChoices = exists
                          ? draftNewQ.choices.map((c) =>
                              c.label === label ? { ...c, content: val } : c
                            )
                          : [...draftNewQ.choices, { label, content: val }];
                        setDraftNewQ({ ...draftNewQ, choices: nextChoices, errors: [] });
                      }}
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDraftNewQ(null)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              onClick={handleCommitDraftQuestion}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Lưu thêm câu vào đề
            </button>
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      {!props.disabled && !draftNewQ && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openNewQuestionDraft("MULTIPLE_CHOICE")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97]"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm Trắc nghiệm
          </button>
          <button
            type="button"
            onClick={() => openNewQuestionDraft("LISTENING")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 transition-all duration-150 hover:bg-indigo-100 active:scale-[0.97]"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm câu Nghe (Audio)
          </button>
          <button
            type="button"
            onClick={() => openNewQuestionDraft("ESSAY")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-semibold text-purple-800 transition-all duration-150 hover:bg-purple-100 active:scale-[0.97]"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm Tự luận (EN↔VI)
          </button>
          <button
            type="button"
            onClick={() => openNewQuestionDraft("MATCHING")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition-all duration-150 hover:bg-amber-100 active:scale-[0.97]"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm Matching (Nối cặp)
          </button>
        </div>
      )}
    </div>
  );
}

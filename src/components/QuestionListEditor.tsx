"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { UX_EASE } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import {
  AlertTriangle,
  Check,
  Headphones,
  Loader2,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  CHOICE_LABELS,
  ChoiceLabel,
  EssaySubtypeKind,
  MatchingPairItem,
  MAX_AUDIO_SIZE_BYTES,
  MAX_QUESTION_IMAGE_SIZE_BYTES,
  ParsedQuestion,
  QuestionKind,
  validateParsedQuestion,
} from "@/lib/parsers/types";
import {
  ESSAY_SUBTYPE_LABELS,
  getEssaySubtypeLabel,
  resolveEffectiveEssaySubtype,
} from "@/lib/exam-sections";
import { useToast } from "./ToastProvider";
import {
  ListeningAudioRef,
  ListeningImageRef,
  ListeningMediaEditor,
} from "./ListeningMediaEditor";
import { SentenceRewriteTeacherPreview } from "./SentenceRewriteInput";

const TYPE_BADGE: Record<QuestionKind, { label: string; cls: string }> = {
  MULTIPLE_CHOICE: {
    label: "Trắc nghiệm",
    cls: "bg-blue-100 text-blue-800",
  },
  READING: {
    label: "Bài đọc",
    cls: "bg-emerald-100 text-emerald-800",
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
  highlightedIndex?: number | null;
  allowInlineQuestionEdit?: boolean;
  activeInlineEditIndex?: number | null;
  savingInlineEditIndex?: number | null;
  onStartInlineEdit?: (idx: number) => void;
  onCancelInlineEdit?: (idx: number) => void;
  onSaveInlineEdit?: (idx: number) => void;
}) {
  const { showToast } = useToast();
  const [uploadingAudioIdx, setUploadingAudioIdx] = useState<number | null>(
    null
  );
  const [uploadingImageIdx, setUploadingImageIdx] = useState<number | null>(
    null
  );
  const [uploadingGlobalAudio, setUploadingGlobalAudio] = useState(false);
  const [draftNewQ, setDraftNewQ] = useState<ParsedQuestion | null>(null);
  const [uploadingDraftAudio, setUploadingDraftAudio] = useState(false);
  const [uploadingDraftImage, setUploadingDraftImage] = useState(false);
  const [draftAiRawText, setDraftAiRawText] = useState("");
  const [draftAiRepairing, setDraftAiRepairing] = useState(false);
  const [draftAiBatch, setDraftAiBatch] = useState<ParsedQuestion[]>([]);
  const [cardRepairIdx, setCardRepairIdx] = useState<number | null>(null);
  const [cardRepairText, setCardRepairText] = useState("");
  const [cardRepairBusy, setCardRepairBusy] = useState(false);
  const sessionUploadedAudioKeysRef = useRef<Set<string>>(new Set());

  function revalidateAt(idx: number, next: ParsedQuestion): ParsedQuestion {
    const validated = validateParsedQuestion(
      {
        index: idx + 1,
        sourceLabel: next.sourceLabel || `Câu ${idx + 1}`,
        questionType: next.questionType,
        importCategory: next.importCategory,
        readingPassage: next.readingPassage,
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
        imageFileName: next.imageFileName,
        imageFileKey: next.imageFileKey,
        imageFileSize: next.imageFileSize,
        imageMimeType: next.imageMimeType,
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
          importCategory: "ESSAY",
          essaySubtype: cur.essaySubtype || "EN_TO_VI",
          essaySampleAnswer: cur.essaySampleAnswer || "",
          essayAcceptableAnswers: cur.essayAcceptableAnswers || [],
        };
      }
      if (nextType === "MATCHING") {
        return {
          ...cur,
          questionType: "MATCHING",
          importCategory: "MATCHING",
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
        importCategory: nextType,
        readingPassage:
          nextType === "READING" ? cur.readingPassage || "" : cur.readingPassage,
        choices: fallbackChoices,
      };
    });
  }

  function applyReadingPassageToFollowing(sourceIdx: number) {
    const passage = (props.questions[sourceIdx]?.readingPassage || "").trim();
    if (!passage) return;
    let filled = 0;
    const nextList = props.questions.map((q, idx) => {
      if (
        idx > sourceIdx &&
        q.questionType === "READING" &&
        !q.readingPassage?.trim()
      ) {
        filled++;
        return revalidateAt(idx, { ...q, readingPassage: passage });
      }
      return q;
    });
    if (filled > 0) {
      props.onChange(nextList);
      showToast(
        `Đã gắn đoạn văn cho ${filled} câu Bài đọc phía sau đang trống đoạn văn.`,
        "ok"
      );
    } else {
      showToast(
        "Không có câu Bài đọc trống đoạn văn nào nằm ngay phía sau.",
        "warn"
      );
    }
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
    const removedAudioKey = props.questions[idx]?.audioFileKey;
    const nextList = props.questions
      .filter((_, i) => i !== idx)
      .map((q, newIdx) => {
        const prevLabel = q.sourceLabel || "";
        return revalidateAt(newIdx, {
          ...q,
          sourceLabel: /^Câu\s+\d+/.test(prevLabel)
            ? prevLabel.replace(/^Câu\s+\d+/, `Câu ${newIdx + 1}`)
            : prevLabel,
        });
      });
    props.onChange(nextList);
    cleanupUnusedSessionAudioKey(removedAudioKey, nextList, draftNewQ);
  }

  function openNewQuestionDraft(kind: QuestionKind) {
    const nextIdx = props.questions.length;
    setDraftAiRawText("");
    setDraftAiBatch([]);
    setDraftNewQ({
      index: nextIdx + 1,
      sourceLabel: `Câu ${nextIdx + 1} (thêm mới)`,
      questionType: kind,
      importCategory: kind,
      readingPassage: kind === "READING" ? "" : undefined,
      content:
        kind === "MATCHING"
          ? "Nối các mục ở cột trái với cặp phù hợp ở cột phải:"
          : "",
      choices:
        kind === "MULTIPLE_CHOICE" ||
        kind === "READING" ||
        kind === "LISTENING"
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
    if (q.questionType === "READING" && q.readingPassage?.trim()) {
      parts.push(`[Đoạn văn]: ${q.readingPassage.trim()}`);
    }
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

      const preservedMedia = {
        audioFileKey: targetQ.audioFileKey ?? null,
        audioFileName: targetQ.audioFileName ?? null,
        audioFileSize: targetQ.audioFileSize ?? null,
        audioMimeType: targetQ.audioMimeType ?? null,
        imageFileKey: targetQ.imageFileKey ?? null,
        imageFileName: targetQ.imageFileName ?? null,
        imageFileSize: targetQ.imageFileSize ?? null,
        imageMimeType: targetQ.imageMimeType ?? null,
      };

      const repaired = result.questions.map((rq, offset) => {
        const merged =
          rq.questionType === "LISTENING"
            ? {
                ...rq,
                ...(!rq.audioFileKey
                  ? {
                      audioFileKey: preservedMedia.audioFileKey,
                      audioFileName: preservedMedia.audioFileName,
                      audioFileSize: preservedMedia.audioFileSize,
                      audioMimeType: preservedMedia.audioMimeType,
                    }
                  : {}),
                ...(!rq.imageFileKey
                  ? {
                      imageFileKey: preservedMedia.imageFileKey,
                      imageFileName: preservedMedia.imageFileName,
                      imageFileSize: preservedMedia.imageFileSize,
                      imageMimeType: preservedMedia.imageMimeType,
                    }
                  : {}),
              }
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

      const preservedDraftMedia =
        draftNewQ.questionType === "LISTENING"
          ? {
              ...(draftNewQ.audioFileKey
                ? {
                    audioFileKey: draftNewQ.audioFileKey,
                    audioFileName: draftNewQ.audioFileName,
                    audioFileSize: draftNewQ.audioFileSize,
                    audioMimeType: draftNewQ.audioMimeType,
                  }
                : {}),
              ...(draftNewQ.imageFileKey
                ? {
                    imageFileKey: draftNewQ.imageFileKey,
                    imageFileName: draftNewQ.imageFileName,
                    imageFileSize: draftNewQ.imageFileSize,
                    imageMimeType: draftNewQ.imageMimeType,
                  }
                : {}),
            }
          : {};

      const prepared = result.questions.map((rq, offset) =>
        revalidateAt(props.questions.length + offset, {
          ...rq,
          ...(rq.questionType === "LISTENING"
            ? {
                ...(!rq.audioFileKey && preservedDraftMedia.audioFileKey
                  ? {
                      audioFileKey: preservedDraftMedia.audioFileKey,
                      audioFileName: preservedDraftMedia.audioFileName,
                      audioFileSize: preservedDraftMedia.audioFileSize,
                      audioMimeType: preservedDraftMedia.audioMimeType,
                    }
                  : {}),
                ...(!rq.imageFileKey && preservedDraftMedia.imageFileKey
                  ? {
                      imageFileKey: preservedDraftMedia.imageFileKey,
                      imageFileName: preservedDraftMedia.imageFileName,
                      imageFileSize: preservedDraftMedia.imageFileSize,
                      imageMimeType: preservedDraftMedia.imageMimeType,
                    }
                  : {}),
              }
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

  async function parseJsonSafely<T>(res: Response): Promise<T | null> {
    try {
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  function cleanupUnusedSessionAudioKey(
    oldKey: string | null | undefined,
    nextQuestions: ParsedQuestion[],
    nextDraft?: ParsedQuestion | null
  ) {
    if (!oldKey) return;
    if (!sessionUploadedAudioKeysRef.current.has(oldKey)) return;
    const stillUsedInQuestions = nextQuestions.some(
      (q) => q.audioFileKey === oldKey
    );
    const stillUsedInDraft = nextDraft?.audioFileKey === oldKey;
    if (stillUsedInQuestions || stillUsedInDraft) return;
    sessionUploadedAudioKeysRef.current.delete(oldKey);
    void fetch("/api/teacher/audio", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audioFileKey: oldKey }),
    }).catch(() => {});
  }

  function withPickedCorrectOption(
    q: ParsedQuestion,
    lbl: ChoiceLabel
  ): ParsedQuestion {
    const hasChoice = q.choices.some((c) => c.label === lbl);
    const nextChoices = hasChoice
      ? q.choices
      : [...q.choices, { label: lbl, content: "" }].sort(
          (a, b) =>
            CHOICE_LABELS.indexOf(a.label) - CHOICE_LABELS.indexOf(b.label)
        );
    return { ...q, choices: nextChoices, correctOption: lbl };
  }

  function cancelDraftQuestion() {
    const draftAudioKey = draftNewQ?.audioFileKey;
    setDraftNewQ(null);
    cleanupUnusedSessionAudioKey(draftAudioKey, props.questions, null);
  }

  async function postMediaUpload<T>(
    endpoint: string,
    file: File,
    fallbackError: string
  ): Promise<T | null> {
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(endpoint, { method: "POST", body: fd });
      const data = await parseJsonSafely<T & { error?: string }>(res);
      if (!res.ok) {
        const msg =
          res.status === 413
            ? "Dung lượng tệp vượt quá giới hạn truyền tải của máy chủ."
            : data?.error || fallbackError;
        showToast(msg, "err");
        return null;
      }
      if (!data) {
        showToast(fallbackError, "err");
        return null;
      }
      return data as T;
    } catch {
      showToast("Lỗi kết nối khi tải tệp lên máy chủ.", "err");
      return null;
    }
  }

  async function uploadListeningAudioFile(
    file: File,
    fallbackError: string
  ): Promise<ListeningAudioRef | null> {
    const lowerName = file.name.trim().toLowerCase();
    if (
      !lowerName.endsWith(".mp3") &&
      !lowerName.endsWith(".wav") &&
      !lowerName.endsWith(".m4a")
    ) {
      showToast(
        "Định dạng file nghe chưa hợp lệ. Chỉ hỗ trợ tệp đuôi .mp3, .wav hoặc .m4a.",
        "err"
      );
      return null;
    }
    if (file.size === 0) {
      showToast("File âm thanh bị rỗng.", "err");
      return null;
    }
    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      showToast(
        `Dung lượng file nghe vượt quá giới hạn tối đa ${Math.round(
          MAX_AUDIO_SIZE_BYTES / (1024 * 1024)
        )} MB.`,
        "err"
      );
      return null;
    }

    const DIRECT_SERVER_THRESHOLD_BYTES = 4 * 1024 * 1024;
    if (file.size <= DIRECT_SERVER_THRESHOLD_BYTES) {
      const directData = await postMediaUpload<ListeningAudioRef>(
        "/api/teacher/audio",
        file,
        fallbackError
      );
      if (directData?.audioFileKey) {
        sessionUploadedAudioKeysRef.current.add(directData.audioFileKey);
      }
      return directData;
    }

    try {
      const initRes = await fetch("/api/teacher/audio/signed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, fileSize: file.size }),
      });
      const initData = await parseJsonSafely<{
        mode?: "google-drive-resumable" | "supabase-signed" | "server";
        uploadUrl?: string;
        signedUrl?: string;
        driveFolderId?: string;
        driveFolderPath?: string;
        classId?: string | null;
        classCode?: string | null;
        audioFileKey?: string;
        audioFileName?: string;
        audioMimeType?: string;
        error?: string;
      }>(initRes);

      if (!initRes.ok) {
        showToast(initData?.error || fallbackError, "err");
        return null;
      }

      if (initData?.mode === "google-drive-resumable" && initData.uploadUrl) {
        const putRes = await fetch(initData.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": initData.audioMimeType || "audio/mpeg",
          },
          body: file,
        });
        const putData = await parseJsonSafely<{ id?: string; error?: { message?: string } }>(
          putRes
        );
        if (!putRes.ok || !putData?.id) {
          const detail = putData?.error?.message
            ? ` (${putData.error.message})`
            : ` (HTTP ${putRes.status})`;
          showToast(
            `Không thể đẩy file nghe lớn lên Google Drive${detail}. Vui lòng thử lại.`,
            "err"
          );
          return null;
        }

        const confirmRes = await fetch("/api/teacher/audio/signed", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            driveFileId: putData.id,
            driveFolderId: initData.driveFolderId || null,
            driveFolderPath: initData.driveFolderPath || null,
            classId: initData.classId || null,
            classCode: initData.classCode || null,
            fileName: file.name,
          }),
        });
        const confirmData = await parseJsonSafely<
          ListeningAudioRef & { error?: string }
        >(confirmRes);
        if (!confirmRes.ok || !confirmData?.audioFileKey) {
          showToast(confirmData?.error || fallbackError, "err");
          return null;
        }
        sessionUploadedAudioKeysRef.current.add(confirmData.audioFileKey);
        return confirmData;
      }

      if (initData?.mode === "supabase-signed" && initData.signedUrl && initData.audioFileKey) {
        const uploadBody = new FormData();
        uploadBody.append("cacheControl", "3600");
        uploadBody.append(
          "",
          new File([file], initData.audioFileName || file.name, {
            type: initData.audioMimeType || "audio/mpeg",
          })
        );
        const putRes = await fetch(initData.signedUrl, {
          method: "PUT",
          body: uploadBody,
        });
        if (!putRes.ok) {
          showToast(
            "Không thể đẩy file nghe lớn lên Cloud Storage. Vui lòng thử lại hoặc nén file nhỏ hơn.",
            "err"
          );
          return null;
        }

        const confirmRes = await fetch("/api/teacher/audio/signed", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioFileKey: initData.audioFileKey,
            fileName: file.name,
          }),
        });
        const confirmData = await parseJsonSafely<
          ListeningAudioRef & { error?: string }
        >(confirmRes);
        if (!confirmRes.ok || !confirmData?.audioFileKey) {
          showToast(confirmData?.error || fallbackError, "err");
          return null;
        }
        sessionUploadedAudioKeysRef.current.add(confirmData.audioFileKey);
        return confirmData;
      }

      const fallbackData = await postMediaUpload<ListeningAudioRef>(
        "/api/teacher/audio",
        file,
        fallbackError
      );
      if (fallbackData?.audioFileKey) {
        sessionUploadedAudioKeysRef.current.add(fallbackData.audioFileKey);
      }
      return fallbackData;
    } catch {
      showToast("Lỗi kết nối khi tải file nghe lên máy chủ.", "err");
      return null;
    }
  }

  function validateClientImageBeforeUpload(file: File): boolean {
    const lowerName = file.name.trim().toLowerCase();
    if (
      !lowerName.endsWith(".png") &&
      !lowerName.endsWith(".jpg") &&
      !lowerName.endsWith(".jpeg") &&
      !lowerName.endsWith(".webp")
    ) {
      showToast(
        "Định dạng ảnh chưa hợp lệ. Chỉ hỗ trợ tệp .png, .jpg, .jpeg hoặc .webp.",
        "err"
      );
      return false;
    }
    if (file.size === 0) {
      showToast("File ảnh bị rỗng.", "err");
      return false;
    }
    if (file.size > MAX_QUESTION_IMAGE_SIZE_BYTES) {
      showToast(
        `Dung lượng ảnh vượt quá giới hạn tối đa ${Math.round(
          MAX_QUESTION_IMAGE_SIZE_BYTES / (1024 * 1024)
        )} MB.`,
        "err"
      );
      return false;
    }
    return true;
  }

  async function handleDraftAudioUpload(file: File | null) {
    if (!file || uploadingDraftAudio || !draftNewQ) return;
    const prevKey = draftNewQ.audioFileKey;
    setUploadingDraftAudio(true);
    try {
      const data = await uploadListeningAudioFile(
        file,
        "Không thể tải file nghe lên."
      );
      if (!data) return;
      const nextDraft = revalidateAt(props.questions.length, {
        ...draftNewQ,
        ...data,
      });
      setDraftNewQ(nextDraft);
      if (prevKey && prevKey !== data.audioFileKey) {
        cleanupUnusedSessionAudioKey(prevKey, props.questions, nextDraft);
      }
      showToast(`Đã tải file nghe "${data.audioFileName}" thành công.`, "ok");
    } finally {
      setUploadingDraftAudio(false);
    }
  }

  async function handleDraftImageUpload(file: File | null) {
    if (!file || uploadingDraftImage || !draftNewQ) return;
    if (!validateClientImageBeforeUpload(file)) return;
    setUploadingDraftImage(true);
    try {
      const data = await postMediaUpload<ListeningImageRef>(
        "/api/teacher/question-image",
        file,
        "Không thể tải ảnh câu nghe lên."
      );
      if (!data) return;
      setDraftNewQ((cur) => {
        if (!cur) return cur;
        const nextContent =
          cur.questionType === "LISTENING" && !cur.content.trim()
            ? "Choose the statement that best describes what you see in the picture."
            : cur.content;
        return revalidateAt(props.questions.length, {
          ...cur,
          ...data,
          content: nextContent,
        });
      });
      showToast(`Đã tải ảnh "${data.imageFileName}" thành công.`, "ok");
    } finally {
      setUploadingDraftImage(false);
    }
  }

  async function handleAudioUpload(qIdx: number, file: File | null) {
    if (!file || uploadingAudioIdx !== null) return;
    const prevKey = props.questions[qIdx]?.audioFileKey;
    setUploadingAudioIdx(qIdx);
    try {
      const data = await uploadListeningAudioFile(
        file,
        "Không thể tải file nghe lên."
      );
      if (!data) return;
      const nextQuestions = props.questions.map((q, i) =>
        i === qIdx ? revalidateAt(qIdx, { ...q, ...data }) : q
      );
      props.onChange(nextQuestions);
      if (prevKey && prevKey !== data.audioFileKey) {
        cleanupUnusedSessionAudioKey(prevKey, nextQuestions, draftNewQ);
      }
      showToast(`Đã tải file nghe "${data.audioFileName}" thành công.`, "ok");
    } finally {
      setUploadingAudioIdx(null);
    }
  }

  async function handleImageUpload(qIdx: number, file: File | null) {
    if (!file || uploadingImageIdx !== null) return;
    if (!validateClientImageBeforeUpload(file)) return;
    setUploadingImageIdx(qIdx);
    try {
      const data = await postMediaUpload<ListeningImageRef>(
        "/api/teacher/question-image",
        file,
        "Không thể tải ảnh câu nghe lên."
      );
      if (!data) return;
      updateQuestion(qIdx, (cur) => ({ ...cur, ...data }));
      showToast(`Đã tải ảnh "${data.imageFileName}" thành công.`, "ok");
    } finally {
      setUploadingImageIdx(null);
    }
  }

  async function handleUploadGlobalListeningAudio(file: File | null) {
    if (!file || uploadingGlobalAudio) return;
    setUploadingGlobalAudio(true);
    try {
      const data = await uploadListeningAudioFile(
        file,
        "Không thể tải file nghe chung lên."
      );
      if (!data) return;
      const replacedKeys = new Set<string>();
      let count = 0;
      const next = props.questions.map((q, idx) => {
        if (q.questionType === "LISTENING") {
          if (q.audioFileKey && q.audioFileKey !== data.audioFileKey) {
            replacedKeys.add(q.audioFileKey);
          }
          count++;
          return revalidateAt(idx, { ...q, ...data });
        }
        return q;
      });
      if (count > 0) {
        props.onChange(next);
        for (const oldKey of replacedKeys) {
          cleanupUnusedSessionAudioKey(oldKey, next, draftNewQ);
        }
        showToast(
          `Đã gắn file nghe "${data.audioFileName}" cho toàn bộ ${count} câu Nghe.`,
          "ok"
        );
      }
    } finally {
      setUploadingGlobalAudio(false);
    }
  }

  async function handleRemoveAudio(qIdx: number) {
    const target = props.questions[qIdx];
    const oldKey = target?.audioFileKey;
    const nextQuestions = props.questions.map((q, i) =>
      i === qIdx
        ? revalidateAt(qIdx, {
            ...q,
            audioFileKey: null,
            audioFileName: null,
            audioFileSize: null,
            audioMimeType: null,
          })
        : q
    );
    props.onChange(nextQuestions);
    cleanupUnusedSessionAudioKey(oldKey, nextQuestions, draftNewQ);
  }

  async function handleRemoveImage(qIdx: number) {
    const target = props.questions[qIdx];
    const oldKey = target?.imageFileKey;
    updateQuestion(qIdx, (cur) => ({
      ...cur,
      imageFileKey: null,
      imageFileName: null,
      imageFileSize: null,
      imageMimeType: null,
    }));

    if (oldKey) {
      const usedElsewhere = props.questions.some(
        (other, i) => i !== qIdx && other.imageFileKey === oldKey
      );
      if (!usedElsewhere) {
        await fetch("/api/teacher/question-image", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageFileKey: oldKey }),
        }).catch(() => {});
      }
    }
  }

  function applyAudioToListening(
    sourceQ: ParsedQuestion,
    mode: "EMPTY_ONLY" | "ALL"
  ) {
    if (!sourceQ.audioFileKey) return;
    let updatedCount = 0;
    const next = props.questions.map((q, idx) => {
      if (
        q.questionType === "LISTENING" &&
        (mode === "ALL" || !q.audioFileKey)
      ) {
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
        mode === "ALL"
          ? `Đã dùng chung file nghe "${sourceQ.audioFileName}" cho ${updatedCount} câu Nghe.`
          : `Đã gắn file nghe "${sourceQ.audioFileName}" cho ${updatedCount} câu Nghe chưa có audio.`,
        "ok"
      );
    } else {
      showToast("Tất cả các câu Nghe khác đều đã có file nghe.", "warn");
    }
  }

  function applyImageToEmptyListening(sourceQ: ParsedQuestion) {
    if (!sourceQ.imageFileKey) return;
    let updatedCount = 0;
    const next = props.questions.map((q, idx) => {
      if (q.questionType === "LISTENING" && !q.imageFileKey) {
        updatedCount++;
        return revalidateAt(idx, {
          ...q,
          imageFileKey: sourceQ.imageFileKey,
          imageFileName: sourceQ.imageFileName,
          imageFileSize: sourceQ.imageFileSize,
          imageMimeType: sourceQ.imageMimeType,
        });
      }
      return q;
    });
    if (updatedCount > 0) {
      props.onChange(next);
      showToast(
        `Đã gắn ảnh "${sourceQ.imageFileName}" cho ${updatedCount} câu Nghe chưa có ảnh.`,
        "ok"
      );
    } else {
      showToast("Tất cả các câu Nghe khác đều đã có ảnh.", "warn");
    }
  }

  const existingAudios: ListeningAudioRef[] = Array.from(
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

  const existingImages: ListeningImageRef[] = Array.from(
    new Map(
      props.questions
        .filter((q) => q.imageFileKey && q.imageFileName)
        .map((q) => [
          q.imageFileKey!,
          {
            imageFileKey: q.imageFileKey!,
            imageFileName: q.imageFileName!,
            imageFileSize: q.imageFileSize ?? null,
            imageMimeType: q.imageMimeType ?? null,
          },
        ])
    ).values()
  );

  const listeningQuestions = props.questions.filter(
    (q) => q.questionType === "LISTENING"
  );
  const listeningWithAudioCount = listeningQuestions.filter((q) =>
    Boolean(q.audioFileKey?.trim())
  ).length;
  const listeningWithImageCount = listeningQuestions.filter((q) =>
    Boolean(q.imageFileKey?.trim())
  ).length;

  return (
    <div className="space-y-4">
      {listeningQuestions.length > 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/80 via-sky-50/70 to-white p-4 shadow-2xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-950 sm:text-sm">
                <Headphones className="h-4 w-4 text-indigo-700" />
                <span>
                  Thiết lập nhanh Bài Nghe + Ảnh (Form mẫu Picture Description)
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Tổng <strong>{listeningQuestions.length} câu Nghe</strong> · Đã có
                Audio:{" "}
                <strong className="text-indigo-700">
                  {listeningWithAudioCount}/{listeningQuestions.length}
                </strong>{" "}
                · Đã có Ảnh:{" "}
                <strong className="text-sky-700">
                  {listeningWithImageCount}/{listeningQuestions.length}
                </strong>
              </p>
            </div>

            {!props.disabled && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-800">
                {uploadingGlobalAudio ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>
                  {uploadingGlobalAudio
                    ? "Đang tải Audio..."
                    : `Tải 1 File Nghe chung cho cả ${listeningQuestions.length} câu`}
                </span>
                <input
                  type="file"
                  accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadGlobalListeningAudio(
                      e.target.files?.[0] || null
                    );
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            )}
          </div>
          <p className="text-[11px] text-slate-600">
            Mỗi câu Nghe hỗ trợ gắn cả <strong>file âm thanh</strong> lẫn{" "}
            <strong>ảnh minh họa</strong> (hiển thị luân phiên trái/phải với đáp án{" "}
            <code>(A) (B) (C) (D)</code> giống đề Picture Description; không bắt buộc nhập chữ nếu đáp án đọc trong Audio).
          </p>
        </div>
      )}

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
          const isHighlighted = props.highlightedIndex === qIdx;
          const isInlineEditing = Boolean(
            props.allowInlineQuestionEdit &&
              props.activeInlineEditIndex === qIdx
          );
          const isSavingInline = props.savingInlineEditIndex === qIdx;
          const fieldsDisabled = Boolean(props.disabled && !isInlineEditing);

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
                isInlineEditing
                  ? "border-blue-400 ring-2 ring-blue-200"
                  : isHighlighted
                  ? "border-amber-400 ring-2 ring-amber-200"
                  : hasErr
                  ? "border-red-300 ring-2 ring-red-100"
                  : "border-slate-200"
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
                  {isHighlighted && (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                      <AlertTriangle className="h-3 w-3" />
                      Mở từ báo lỗi
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {props.disabled &&
                    props.allowInlineQuestionEdit &&
                    !isInlineEditing && (
                      <button
                        type="button"
                        onClick={() => props.onStartInlineEdit?.(qIdx)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 transition hover:border-blue-300 hover:bg-blue-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Sửa nhanh câu này</span>
                      </button>
                    )}
                  {props.disabled && isInlineEditing && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-800">
                      <Pencil className="h-3 w-3" />
                      <span>Đang sửa nhanh</span>
                    </span>
                  )}
                  {!props.disabled && (
                    <>
                      <AnimatedSelect<QuestionKind>
                        ariaLabel={`Loại câu hỏi ${qIdx + 1}`}
                        size="xs"
                        value={q.questionType}
                        onChange={(nextType) => switchQuestionType(qIdx, nextType)}
                        className="min-w-[148px]"
                        buttonClassName="bg-slate-50 border-slate-200 text-slate-700"
                        options={[
                          { value: "MULTIPLE_CHOICE", label: "Loại: Trắc nghiệm" },
                          { value: "READING", label: "Loại: Bài đọc" },
                          { value: "LISTENING", label: "Loại: Phần Nghe" },
                          { value: "ESSAY", label: "Loại: Tự luận" },
                          { value: "MATCHING", label: "Loại: Matching" },
                        ]}
                      />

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
                {/* Nội dung file nghe & ảnh minh họa cho phần Nghe */}
                {q.questionType === "LISTENING" && (
                  <ListeningMediaEditor
                    questionNumber={qIdx + 1}
                    question={q}
                    disabled={props.disabled}
                    uploadingAudio={uploadingAudioIdx === qIdx}
                    uploadingImage={uploadingImageIdx === qIdx}
                    existingAudios={existingAudios}
                    existingImages={existingImages}
                    onUploadAudio={(file) => void handleAudioUpload(qIdx, file)}
                    onSelectExistingAudio={(picked) =>
                      updateQuestion(qIdx, (cur) => ({ ...cur, ...picked }))
                    }
                    onRemoveAudio={() => void handleRemoveAudio(qIdx)}
                    onApplyAudioToEmpty={() =>
                      applyAudioToListening(q, "EMPTY_ONLY")
                    }
                    onApplyAudioToAll={() => applyAudioToListening(q, "ALL")}
                    onUploadImage={(file) => void handleImageUpload(qIdx, file)}
                    onSelectExistingImage={(picked) =>
                      updateQuestion(qIdx, (cur) => ({ ...cur, ...picked }))
                    }
                    onRemoveImage={() => void handleRemoveImage(qIdx)}
                    onApplyImageToEmpty={() => applyImageToEmptyListening(q)}
                    onPickCorrectOption={(lbl) =>
                      updateQuestion(qIdx, (cur) =>
                        withPickedCorrectOption(cur, lbl)
                      )
                    }
                  />
                )}

                {q.questionType === "READING" && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-emerald-900">
                        Đoạn văn bài đọc (tùy chọn — hiển thị phía trên câu hỏi)
                      </label>
                      {!props.disabled && Boolean(q.readingPassage?.trim()) && (
                        <button
                          type="button"
                          onClick={() => applyReadingPassageToFollowing(qIdx)}
                          className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          Áp dụng cho các câu Bài đọc trống phía sau
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={4}
                      disabled={fieldsDisabled}
                      value={q.readingPassage || ""}
                      onChange={(e) =>
                        updateQuestion(qIdx, (cur) => ({
                          ...cur,
                          readingPassage: e.target.value,
                        }))
                      }
                      placeholder="Dán đoạn văn đọc hiểu tại đây (nếu có). Có thể bấm nút bên trên để gắn nhanh cho nhiều câu liên tiếp."
                      className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs leading-relaxed outline-none focus:border-emerald-600 disabled:bg-slate-50"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nội dung câu hỏi / đề bài *
                  </label>
                  <textarea
                    rows={2}
                    disabled={fieldsDisabled}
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
                        <AnimatedSelect<EssaySubtypeKind>
                          ariaLabel={`Dạng Tự luận câu ${qIdx + 1}`}
                          size="sm"
                          disabled={fieldsDisabled}
                          value={q.essaySubtype || "EN_TO_VI"}
                          onChange={(nextSub) =>
                            updateQuestion(qIdx, (cur) => ({
                              ...cur,
                              essaySubtype: nextSub,
                            }))
                          }
                          options={(
                            Object.keys(
                              ESSAY_SUBTYPE_LABELS
                            ) as EssaySubtypeKind[]
                          ).map((sub) => ({
                            value: sub,
                            label: ESSAY_SUBTYPE_LABELS[sub],
                          }))}
                        />
                        {q.essaySubtype === "EN_TO_VI" &&
                          resolveEffectiveEssaySubtype(q.essaySubtype, {
                            content: q.content,
                            promptHint: q.essayPromptHint,
                            sampleAnswer: q.essaySampleAnswer,
                          }) !== "EN_TO_VI" && (
                            <p className="mt-1 text-[11px] font-medium text-purple-700">
                              Nhãn hiển thị thực tế:{" "}
                              <strong>
                                {getEssaySubtypeLabel(q.essaySubtype, {
                                  content: q.content,
                                  promptHint: q.essayPromptHint,
                                  sampleAnswer: q.essaySampleAnswer,
                                })}
                              </strong>
                            </p>
                          )}
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Câu gốc / Gợi ý cho sinh viên (tùy chọn)
                        </label>
                        <input
                          type="text"
                          disabled={fieldsDisabled}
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
                        disabled={fieldsDisabled}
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
                        disabled={fieldsDisabled}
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

                    {q.essaySubtype === "SENTENCE_REWRITE" && (
                      <SentenceRewriteTeacherPreview
                        previewKey={`q-${qIdx}`}
                        sampleAnswer={q.essaySampleAnswer || ""}
                      />
                    )}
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
                          disabled={fieldsDisabled}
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
                          disabled={fieldsDisabled}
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

                {/* Giao diện Trắc nghiệm, Bài đọc & Phần Nghe */}
                {(q.questionType === "MULTIPLE_CHOICE" ||
                  q.questionType === "READING" ||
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
                            disabled={fieldsDisabled}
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
                            disabled={fieldsDisabled}
                            value={choiceObj?.content ?? ""}
                            placeholder={
                              q.questionType === "LISTENING" && q.imageFileKey
                                ? `Nội dung ${label} (tùy chọn — bỏ trống để chỉ hiện (${label}))`
                                : `Lựa chọn ${label}${
                                    label === "C" || label === "D"
                                      ? " (tùy chọn)"
                                      : ""
                                  }`
                            }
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
                    disabled={fieldsDisabled}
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

                {props.disabled && isInlineEditing && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs">
                    <span className="text-blue-900">
                      Chỉ lưu thay đổi nội dung, đáp án &amp; giải thích của{" "}
                      <strong>Câu {qIdx + 1}</strong>. Lịch sử làm bài cũ vẫn
                      được giữ nguyên.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSavingInline}
                        onClick={() => props.onCancelInlineEdit?.(qIdx)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={isSavingInline}
                        onClick={() => props.onSaveInlineEdit?.(qIdx)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60"
                      >
                        {isSavingInline ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isSavingInline
                            ? "Đang lưu..."
                            : `Lưu sửa Câu ${qIdx + 1}`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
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
              onClick={cancelDraftQuestion}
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
                : draftNewQ.questionType === "READING"
                ? "Dán đoạn văn ([Đoạn văn]: ...) cùng 1 hoặc nhiều câu hỏi đọc hiểu A/B/C/D phía dưới — AI tự gắn đoạn văn và chuẩn hóa câu hỏi Bài đọc."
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
                  : draftNewQ.questionType === "READING"
                  ? "Ví dụ dán:\n[Đoạn văn]: Reading helps students grow vocabulary...\nCâu 1: What helps students grow vocabulary? a) Sleep b) Reading* c) Gaming d) Skipping"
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
            <ListeningMediaEditor
              questionNumber={props.questions.length + 1}
              question={draftNewQ}
              uploadingAudio={uploadingDraftAudio}
              uploadingImage={uploadingDraftImage}
              existingAudios={existingAudios}
              existingImages={existingImages}
              onUploadAudio={(file) => void handleDraftAudioUpload(file)}
              onSelectExistingAudio={(picked) =>
                setDraftNewQ((cur) =>
                  cur
                    ? revalidateAt(props.questions.length, { ...cur, ...picked })
                    : cur
                )
              }
              onRemoveAudio={() => {
                const prevKey = draftNewQ?.audioFileKey;
                const nextDraft = draftNewQ
                  ? {
                      ...draftNewQ,
                      audioFileKey: null,
                      audioFileName: null,
                      audioFileSize: null,
                      audioMimeType: null,
                    }
                  : null;
                setDraftNewQ(nextDraft);
                cleanupUnusedSessionAudioKey(prevKey, props.questions, nextDraft);
              }}
              onUploadImage={(file) => void handleDraftImageUpload(file)}
              onSelectExistingImage={(picked) =>
                setDraftNewQ((cur) => {
                  if (!cur) return cur;
                  const nextContent =
                    cur.questionType === "LISTENING" && !cur.content.trim()
                      ? "Choose the statement that best describes what you see in the picture."
                      : cur.content;
                  return revalidateAt(props.questions.length, {
                    ...cur,
                    ...picked,
                    content: nextContent,
                  });
                })
              }
              onRemoveImage={() =>
                setDraftNewQ((cur) =>
                  cur
                    ? {
                        ...cur,
                        imageFileKey: null,
                        imageFileName: null,
                        imageFileSize: null,
                        imageMimeType: null,
                      }
                    : cur
                )
              }
              onPickCorrectOption={(lbl) =>
                setDraftNewQ((cur) =>
                  cur
                    ? { ...withPickedCorrectOption(cur, lbl), errors: [] }
                    : cur
                )
              }
            />
          )}

          {draftNewQ.questionType === "READING" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-emerald-900">
                Đoạn văn bài đọc (tùy chọn)
              </label>
              <textarea
                rows={4}
                value={draftNewQ.readingPassage || ""}
                onChange={(e) =>
                  setDraftNewQ({
                    ...draftNewQ,
                    readingPassage: e.target.value,
                    errors: [],
                  })
                }
                placeholder="Dán đoạn văn đọc hiểu cho câu Bài đọc mới..."
                className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs leading-relaxed outline-none focus:border-emerald-600"
              />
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
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Dạng Tự luận
                  </label>
                  <AnimatedSelect<EssaySubtypeKind>
                    ariaLabel="Dạng Tự luận câu mới"
                    size="sm"
                    value={draftNewQ.essaySubtype || "EN_TO_VI"}
                    onChange={(nextSub) =>
                      setDraftNewQ({
                        ...draftNewQ,
                        essaySubtype: nextSub,
                      })
                    }
                    options={(Object.keys(ESSAY_SUBTYPE_LABELS) as EssaySubtypeKind[]).map(
                      (k) => ({
                        value: k,
                        label: ESSAY_SUBTYPE_LABELS[k],
                      })
                    )}
                  />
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
              {draftNewQ.essaySubtype === "SENTENCE_REWRITE" && (
                <SentenceRewriteTeacherPreview
                  previewKey="draft-new"
                  sampleAnswer={draftNewQ.essaySampleAnswer || ""}
                />
              )}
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
                      placeholder={
                        draftNewQ.questionType === "LISTENING" &&
                        draftNewQ.imageFileKey
                          ? `Nội dung ${label} (tùy chọn — bỏ trống để chỉ hiện (${label}))`
                          : `Lựa chọn ${label}${
                              label === "C" || label === "D" ? " (tùy chọn)" : ""
                            }`
                      }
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
              onClick={cancelDraftQuestion}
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
            onClick={() => openNewQuestionDraft("READING")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition-all duration-150 hover:bg-emerald-100 active:scale-[0.97]"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm Bài đọc
          </button>
          <button
            type="button"
            onClick={() => openNewQuestionDraft("LISTENING")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 transition-all duration-150 hover:bg-indigo-100 active:scale-[0.97]"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm câu Nghe (Ảnh + Audio)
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

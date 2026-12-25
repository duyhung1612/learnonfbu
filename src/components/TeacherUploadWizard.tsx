"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AnimatePresence,
  motion,
  useAnimationControls,
} from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  File,
  FileSpreadsheet,
  FileText,
  FileUp,
  Headphones,
  Image as ImageIcon,
  Loader2,
  Lock,
  Presentation,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  AiImportReport,
  CHOICE_LABELS,
  describeQuestionValidationBlockers,
  inferImportCategory,
  MAX_QUESTIONS_PER_FILE,
  ParsedQuestion,
  validateParsedQuestion,
} from "@/lib/parsers/types";
import type { WebValidationReport } from "@/lib/parsers/classified-normalizer";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
} from "@/lib/daily-attempts";
import { parseVietnamDatetimeLocalToIso } from "@/lib/vn-time";
import {
  buildDefaultSectionsForTypes,
  ExamSectionConfig,
  rebalanceSectionsTo10,
  sumSectionPoints,
} from "@/lib/exam-sections";
import { resolveDefaultExamModes } from "@/lib/exam-meta";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { useToast } from "./ToastProvider";
import { QuestionListEditor } from "./QuestionListEditor";
import { Step2ReviewAndClassifyPanel } from "./Step2ReviewAndClassifyPanel";
import {
  SectionPointsEditor,
  syncSectionsWithQuestions,
} from "./SectionPointsEditor";
import {
  AudienceClassOption,
  AudienceStudentOption,
  ExamAudiencePicker,
} from "./ExamAudiencePicker";
import { ExamCoverPicker } from "./ExamCoverPicker";

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;

const WIZARD_DRAFT_STORAGE_KEY = "fbu_upload_wizard_draft_v2";

const SAMPLE_TEMPLATES = [
  {
    id: "docx",
    label: "Word (.docx)",
    fileName: "mau-de-word.docx",
    href: "/templates/mau-de-word.docx",
    desc: "Câu 1:, A/B/C/D, Đáp án đúng",
    tone: "border-blue-200 bg-blue-50/60",
    btnTone: "border-blue-200 bg-white text-blue-700 hover:bg-blue-50",
    iconColor: "text-blue-700",
    kind: "word" as const,
  },
  {
    id: "pdf",
    label: "PDF (.pdf)",
    fileName: "mau-de-pdf.pdf",
    href: "/templates/mau-de-pdf.pdf",
    desc: "PDF có lớp chữ thật (không scan)",
    tone: "border-red-200 bg-red-50/60",
    btnTone: "border-red-200 bg-white text-red-700 hover:bg-red-50",
    iconColor: "text-red-600",
    kind: "pdf" as const,
  },
  {
    id: "pptx",
    label: "PowerPoint (.pptx)",
    fileName: "mau-de-powerpoint.pptx",
    href: "/templates/mau-de-powerpoint.pptx",
    desc: "Mỗi slide 1 câu hỏi + Notes",
    tone: "border-amber-200 bg-amber-50/60",
    btnTone: "border-amber-200 bg-white text-amber-800 hover:bg-amber-50",
    iconColor: "text-amber-600",
    kind: "ppt" as const,
  },
  {
    id: "xlsx",
    label: "Excel (.xlsx)",
    fileName: "mau-de-excel.xlsx",
    href: "/templates/mau-de-excel.xlsx",
    desc: "7 cột chuẩn (Câu hỏi → Giải thích)",
    tone: "border-emerald-200 bg-emerald-50/60",
    btnTone: "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50",
    iconColor: "text-emerald-700",
    kind: "excel" as const,
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function getFileSignature(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function getFileTypeMeta(fileName: string): {
  kind: "word" | "pdf" | "ppt" | "excel" | "other";
  badgeClass: string;
  label: string;
} {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".docx") || lower.endsWith(".doc")) {
    return {
      kind: "word",
      badgeClass: "bg-blue-100 text-blue-700",
      label: "Word",
    };
  }
  if (lower.endsWith(".pdf")) {
    return {
      kind: "pdf",
      badgeClass: "bg-red-100 text-red-700",
      label: "PDF",
    };
  }
  if (lower.endsWith(".pptx") || lower.endsWith(".ppt")) {
    return {
      kind: "ppt",
      badgeClass: "bg-amber-100 text-amber-700",
      label: "PowerPoint",
    };
  }
  if (
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xls") ||
    lower.endsWith(".csv")
  ) {
    return {
      kind: "excel",
      badgeClass: "bg-emerald-100 text-emerald-700",
      label: "Excel",
    };
  }
  return {
    kind: "other",
    badgeClass: "bg-slate-200 text-slate-700",
    label: "Tệp",
  };
}

function renderFileKindIcon(
  kind: "word" | "pdf" | "ppt" | "excel" | "other",
  className: string
) {
  switch (kind) {
    case "word":
    case "pdf":
      return <FileText className={className} />;
    case "ppt":
      return <Presentation className={className} />;
    case "excel":
      return <FileSpreadsheet className={className} />;
    default:
      return <File className={className} />;
  }
}

export function TeacherUploadWizard({
  classes,
  allStudents = [],
  existingExamTitles = [],
  lazyLoadStudents = false,
}: {
  classes: AudienceClassOption[];
  allStudents?: AudienceStudentOption[];
  existingExamTitles?: string[];
  lazyLoadStudents?: boolean;
}) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<WizardStep>(1);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [step2Validated, setStep2Validated] = useState(false);
  const [normalizing, setNormalizing] = useState(false);
  const [validationReport, setValidationReport] =
    useState<WebValidationReport | null>(null);
  const [step3Confirmed, setStep3Confirmed] = useState(false);

  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [lastParsedSig, setLastParsedSig] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [savingAction, setSavingAction] = useState<"DRAFT" | "PUBLISHED" | null>(
    null
  );
  const saving = savingAction !== null;
  const [errorBanner, setErrorBanner] = useState("");
  const [uploadFieldError, setUploadFieldError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [aiReport, setAiReport] = useState<AiImportReport | null>(null);
  const [aiReviewConfirmed, setAiReviewConfirmed] = useState(true);

  const [downloadingTpl, setDownloadingTpl] = useState<string | null>(null);
  const [downloadedTpl, setDownloadedTpl] = useState<string | null>(null);
  const [pictureFormCount, setPictureFormCount] = useState<number>(4);

  const step1Ctrl = useAnimationControls();
  const step2Ctrl = useAnimationControls();
  const step3Ctrl = useAnimationControls();
  const step4Ctrl = useAnimationControls();
  const step5Ctrl = useAnimationControls();
  const step6Ctrl = useAnimationControls();

  const [fileMeta, setFileMeta] = useState<{
    fileName: string;
    fileType: string;
    fileSize: number;
    sourceFileKey: string | null;
  } | null>(null);

  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);
  const [sections, setSections] = useState<ExamSectionConfig[]>([]);
  const [step4Confirmed, setStep4Confirmed] = useState(false);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Tiếng Anh");
  const [language, setLanguage] = useState("Tiếng Anh");
  const [description, setDescription] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [isMiniTest, setIsMiniTest] = useState(false);
  const [displayMode, setDisplayMode] = useState<"ALL_IN_ONE" | "ONE_BY_ONE">(
    "ALL_IN_ONE"
  );
  const [revealMode, setRevealMode] = useState<
    "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE"
  >("PRACTICE_IMMEDIATE");
  const revealModeTouchedRef = useRef(false);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleChoices, setShuffleChoices] = useState(false);
  const [allowPremiumShuffle, setAllowPremiumShuffle] = useState(false);
  const [antiCheatMode, setAntiCheatMode] = useState<
    "WARN_ONLY" | "AUTO_SUBMIT_3" | "OFF"
  >("WARN_ONLY");
  const antiCheatTouchedRef = useRef(false);
  const [blockCopyPaste, setBlockCopyPaste] = useState(true);
  const [openAt, setOpenAt] = useState("");
  const [closeAt, setCloseAt] = useState("");

  const [publishedExam, setPublishedExam] = useState<{
    id: string;
    title: string;
    shareCode: string;
    status: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const errorQuestions = questions.filter((q) => q.errors.length > 0);
  const missingAudioQuestions = questions.filter(
    (q) => q.questionType === "LISTENING" && !q.audioFileKey
  );
  const validQuestionsCount = questions.length - errorQuestions.length;
  const draftHydratedRef = useRef(false);

  useEffect(() => {
    if (draftHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      draftHydratedRef.current = true;
      try {
        const raw = window.sessionStorage.getItem(WIZARD_DRAFT_STORAGE_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw);
        if (!saved || !saved.fileMeta || !Array.isArray(saved.questions)) return;
        setFileMeta(saved.fileMeta);
        setQuestions(saved.questions);
        setSections(Array.isArray(saved.sections) ? saved.sections : []);
        setWarnings(Array.isArray(saved.warnings) ? saved.warnings : []);
        setAiReport(saved.aiReport || null);
        setAiReviewConfirmed(
          typeof saved.aiReviewConfirmed === "boolean"
            ? saved.aiReviewConfirmed
            : !saved.aiReport?.aiAssisted
        );
        setTitle(typeof saved.title === "string" ? saved.title : "");
        setSubject(typeof saved.subject === "string" ? saved.subject : "Tiếng Anh");
        setLanguage(typeof saved.language === "string" ? saved.language : "Tiếng Anh");
        setDescription(
          typeof saved.description === "string" ? saved.description : ""
        );
        if (typeof saved.coverImageUrl === "string" || saved.coverImageUrl === null) {
          setCoverImageUrl(saved.coverImageUrl);
        }
        if (Array.isArray(saved.selectedClassIds)) {
          setSelectedClassIds(saved.selectedClassIds);
        }
        if (Array.isArray(saved.selectedStudentIds)) {
          setSelectedStudentIds(saved.selectedStudentIds);
        }
        if (typeof saved.durationMinutes === "number") {
          setDurationMinutes(saved.durationMinutes);
        }
        if (typeof saved.maxAttempts === "number") {
          setMaxAttempts(saved.maxAttempts);
        }
        if (typeof saved.isMiniTest === "boolean") {
          setIsMiniTest(saved.isMiniTest);
        }
        if (saved.displayMode === "ALL_IN_ONE" || saved.displayMode === "ONE_BY_ONE") {
          setDisplayMode(saved.displayMode);
        }
        if (
          saved.revealMode === "PRACTICE_IMMEDIATE" ||
          saved.revealMode === "EXAM_AFTER_SUBMIT" ||
          saved.revealMode === "EXAM_AFTER_CLOSE"
        ) {
          setRevealMode(saved.revealMode);
          revealModeTouchedRef.current = true;
        }
        if (typeof saved.shuffleQuestions === "boolean") {
          setShuffleQuestions(saved.shuffleQuestions);
        }
        if (typeof saved.shuffleChoices === "boolean") {
          setShuffleChoices(saved.shuffleChoices);
        }
        if (typeof saved.allowPremiumShuffle === "boolean") {
          setAllowPremiumShuffle(saved.allowPremiumShuffle);
        }
        if (
          saved.antiCheatMode === "WARN_ONLY" ||
          saved.antiCheatMode === "AUTO_SUBMIT_3" ||
          saved.antiCheatMode === "OFF"
        ) {
          setAntiCheatMode(saved.antiCheatMode);
          antiCheatTouchedRef.current = true;
        }
        if (typeof saved.blockCopyPaste === "boolean") {
          setBlockCopyPaste(saved.blockCopyPaste);
        }
        if (typeof saved.openAt === "string") setOpenAt(saved.openAt);
        if (typeof saved.closeAt === "string") setCloseAt(saved.closeAt);
        if (typeof saved.step2Validated === "boolean") {
          setStep2Validated(saved.step2Validated);
        }
        if (saved.validationReport) {
          setValidationReport(saved.validationReport);
        }
        if (typeof saved.step3Confirmed === "boolean") {
          setStep3Confirmed(saved.step3Confirmed);
        }
        if (typeof saved.step4Confirmed === "boolean") {
          setStep4Confirmed(saved.step4Confirmed);
        }
        if ([1, 2, 3, 4, 5].includes(saved.step)) {
          setStep(saved.step as WizardStep);
        }
      } catch {
        // Ignore corrupt session draft
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    try {
      if (publishedExam || !fileMeta || questions.length === 0) {
        window.sessionStorage.removeItem(WIZARD_DRAFT_STORAGE_KEY);
        return;
      }
      window.sessionStorage.setItem(
        WIZARD_DRAFT_STORAGE_KEY,
        JSON.stringify({
          step: step === 6 ? 5 : step,
          step2Validated,
          validationReport,
          step3Confirmed,
          step4Confirmed,
          fileMeta,
          questions,
          sections,
          warnings,
          aiReport,
          aiReviewConfirmed,
          title,
          subject,
          language,
          description,
          coverImageUrl:
            coverImageUrl && coverImageUrl.length <= 550_000
              ? coverImageUrl
              : null,
          selectedClassIds,
          selectedStudentIds,
          durationMinutes,
          maxAttempts,
          isMiniTest,
          displayMode,
          revealMode,
          shuffleQuestions,
          shuffleChoices,
          allowPremiumShuffle,
          antiCheatMode,
          blockCopyPaste,
          openAt,
          closeAt,
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [
    step,
    step2Validated,
    validationReport,
    step3Confirmed,
    step4Confirmed,
    fileMeta,
    questions,
    sections,
    warnings,
    aiReport,
    aiReviewConfirmed,
    title,
    subject,
    language,
    description,
    coverImageUrl,
    selectedClassIds,
    selectedStudentIds,
    durationMinutes,
    maxAttempts,
    isMiniTest,
    displayMode,
    revealMode,
    shuffleQuestions,
    shuffleChoices,
    allowPremiumShuffle,
    antiCheatMode,
    blockCopyPaste,
    openAt,
    closeAt,
    publishedExam,
  ]);

  function syncUntouchedExamModes(opts: {
    nextClassIds?: string[];
    nextLanguage?: string;
    nextRevealMode?: typeof revealMode;
    nextIsMiniTest?: boolean;
  }) {
    const effectiveClassIds = opts.nextClassIds ?? selectedClassIds;
    const effectiveLanguage = opts.nextLanguage ?? language;
    const effectiveMiniTest = opts.nextIsMiniTest ?? isMiniTest;
    const selectedClasses = classes.filter((c) =>
      effectiveClassIds.includes(c.id)
    );
    const resolved = resolveDefaultExamModes({
      selectedClasses,
      language: effectiveLanguage,
      revealMode:
        opts.nextRevealMode ??
        (revealModeTouchedRef.current ? revealMode : undefined),
      isMiniTest: effectiveMiniTest,
    });

    if (!revealModeTouchedRef.current && opts.nextRevealMode === undefined) {
      setRevealMode(resolved.revealMode);
    }
    if (!antiCheatTouchedRef.current) {
      setAntiCheatMode(resolved.antiCheatMode);
    }
  }

  const isStep1Done = Boolean(fileMeta) && questions.length > 0;
  const isStep2Done = isStep1Done && step2Validated;
  const isStep3Done =
    isStep2Done &&
    step3Confirmed &&
    questions.length > 0 &&
    errorQuestions.length === 0;
  const isStep4Done = isStep3Done && step4Confirmed;
  const isStep5Done = Boolean(publishedExam);

  function goToStep(nextStep: WizardStep) {
    if (nextStep === step) return;
    setSlideDir(nextStep > step ? 1 : -1);
    setStep(nextStep);
  }

  function applySelectedFile(file: File | null) {
    setSelectedFile(file);
    setUploadFieldError("");
    setErrorBanner("");
    if (fileInputRef.current && typeof DataTransfer !== "undefined") {
      const dt = new DataTransfer();
      if (file) dt.items.add(file);
      fileInputRef.current.files = dt.files;
    }
  }

  function handleClearSelectedFile() {
    setSelectedFile(null);
    setLastParsedSig(null);
    setUploadFieldError("");
    setErrorBanner("");
    setFileMeta(null);
    setQuestions([]);
    setSections([]);
    setWarnings([]);
    setAiReport(null);
    setAiReviewConfirmed(true);
    setStep2Validated(false);
    setValidationReport(null);
    setStep3Confirmed(false);
    setStep4Confirmed(false);
    setPublishedExam(null);
    setIsMiniTest(false);
    try {
      window.sessionStorage.removeItem(WIZARD_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleFileUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (uploading || !selectedFile) return;

    setErrorBanner("");
    setUploadFieldError("");
    setWarnings([]);

    if (selectedFile.size > 4 * 1024 * 1024) {
      const msg = "Dung lượng file vượt quá giới hạn tối đa 4 MB.";
      setUploadFieldError(msg);
      showToast(msg, "err", "Đọc file thất bại");
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("mode", "extract");
      const res = await fetch("/api/teacher/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể đọc file đề thi.";
        setUploadFieldError(msg);
        showToast(msg, "err", "Đọc file thất bại");
        return;
      }

      const parsedList = ((data.questions || []) as ParsedQuestion[]).map(
        (q) => ({
          ...q,
          importCategory: q.importCategory || inferImportCategory(q),
        })
      );
      setFileMeta({
        fileName: data.fileName,
        fileType: data.fileType,
        fileSize: data.fileSize,
        sourceFileKey: data.sourceFileKey ?? null,
      });
      setLastParsedSig(getFileSignature(selectedFile));
      setTitle(data.defaultTitle || "Bài kiểm tra mới");
      setQuestions(parsedList);
      setSections(
        rebalanceSectionsTo10(syncSectionsWithQuestions(parsedList, []))
      );
      setWarnings(data.warnings || []);
      setAiReport(null);
      setValidationReport(null);
      setAiReviewConfirmed(true);
      setStep2Validated(false);
      setStep3Confirmed(false);
      setStep4Confirmed(false);
      setPublishedExam(null);
      goToStep(2);
      if (data.storageWarning) {
        showToast(
          `Đã đọc ${parsedList.length} câu từ ${data.fileName}. ${data.storageWarning}`,
          "warn",
          "Đã sang Bước 2 (chưa lưu file gốc)"
        );
      } else {
        showToast(
          `Đã tải lên ${parsedList.length} câu từ ${data.fileName}. Hãy duyệt phân loại từng phần/khoảng câu ở Bước 2 rồi chạy AI chuẩn hóa.`,
          "ok",
          "Bước 1 hoàn tất — Sang Bước 2"
        );
      }
    } catch {
      const msg = "Lỗi kết nối máy chủ khi tải file lên.";
      setUploadFieldError(msg);
      showToast(msg, "err", "Đọc file thất bại");
    } finally {
      setUploading(false);
    }
  }

  async function handleRunAiNormalizeAndValidate() {
    if (normalizing || questions.length === 0) return;
    setErrorBanner("");
    setNormalizing(true);
    try {
      const res = await fetch("/api/teacher/upload/normalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileType:
            fileMeta?.fileType && fileMeta.fileType !== "manual"
              ? fileMeta.fileType
              : undefined,
          sourceFileKey: fileMeta?.sourceFileKey || null,
          questions: questions.map((q, idx) => ({
            index: idx + 1,
            sourceLabel: q.sourceLabel,
            importCategory: q.importCategory || inferImportCategory(q),
            questionType: q.questionType,
            readingPassage: q.readingPassage || null,
            content: q.content,
            choices: q.choices,
            correctOption: q.correctOption ?? null,
            essaySubtype: q.essaySubtype ?? null,
            essayPromptHint: q.essayPromptHint || "",
            essaySampleAnswer: q.essaySampleAnswer || "",
            essayAcceptableAnswers: q.essayAcceptableAnswers || [],
            matchingPairs: q.matchingPairs || [],
            audioFileName: q.audioFileName || null,
            audioFileKey: q.audioFileKey || null,
            audioFileSize: q.audioFileSize ?? null,
            audioMimeType: q.audioMimeType || null,
            imageFileName: q.imageFileName || null,
            imageFileKey: q.imageFileKey || null,
            imageFileSize: q.imageFileSize ?? null,
            imageMimeType: q.imageMimeType || null,
            explanation: q.explanation || "",
            rawSnippet: q.rawSnippet || "",
            aiChanges: q.aiChanges || [],
            aiUncertain: Boolean(q.aiUncertain),
            aiUncertaintyReason: q.aiUncertaintyReason,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể chuẩn hóa và kiểm tra dữ liệu.";
        setErrorBanner(msg);
        showToast(msg, "err", "Chuẩn hóa AI thất bại");
        return;
      }

      const normalizedList = (data.questions || []) as ParsedQuestion[];
      const report = (data.aiReport || null) as AiImportReport | null;
      const vReport = (data.validationReport ||
        null) as WebValidationReport | null;
      const nextWarnings = Array.isArray(data.warnings)
        ? (data.warnings as string[])
        : null;

      setQuestions(normalizedList);
      setSections(
        rebalanceSectionsTo10(syncSectionsWithQuestions(normalizedList, []))
      );
      if (nextWarnings) {
        setWarnings((prev) => Array.from(new Set([...prev, ...nextWarnings])));
      }
      setAiReport(report);
      setValidationReport(vReport);
      setStep2Validated(true);
      setStep3Confirmed(false);
      setStep4Confirmed(false);

      const needsManualReview =
        (vReport?.uncertainCount ?? 0) > 0 ||
        normalizedList.some((q) => q.errors.length > 0);
      setAiReviewConfirmed(!needsManualReview);

      if (vReport?.readyForImport) {
        goToStep(3);
        showToast(
          `AI & Web đã chuẩn hóa xong ${normalizedList.length}/${normalizedList.length} câu đạt chuẩn dữ liệu! Hãy kiểm tra chi tiết & gắn Ảnh/Audio ở Bước 3.`,
          "ok",
          "Đạt 100% chuẩn web — Sang Bước 3"
        );
      } else {
        showToast(
          `AI & Web đã kiểm tra ${normalizedList.length} câu: ${
            vReport?.validCount ?? 0
          } câu đạt chuẩn, còn ${
            vReport?.errorCount ?? 0
          } câu thiếu dữ liệu hoặc chưa đúng phân loại.`,
          "warn",
          "Đã chạy AI & Kiểm tra web"
        );
      }
    } catch {
      const msg = "Lỗi kết nối máy chủ khi chạy AI chuẩn hóa & kiểm tra web.";
      setErrorBanner(msg);
      showToast(msg, "err", "Lỗi kết nối");
    } finally {
      setNormalizing(false);
    }
  }

  function handleStartPictureListeningForm() {
    const safeCount = Math.max(1, Math.min(20, pictureFormCount));
    const templateQuestions: ParsedQuestion[] = Array.from(
      { length: safeCount },
      (_, idx) =>
        validateParsedQuestion(
          {
            index: idx + 1,
            sourceLabel: `Câu ${idx + 1} (Picture Description)`,
            questionType: "LISTENING",
            content:
              "Choose the statement that best describes what you see in the picture.",
            choices: CHOICE_LABELS.map((label) => ({ label, content: "" })),
            correctOption: null,
            audioFileName: null,
            audioFileKey: null,
            audioFileSize: null,
            audioMimeType: null,
            imageFileName: null,
            imageFileKey: null,
            imageFileSize: null,
            imageMimeType: null,
            explanation: "",
          },
          { requireListeningAudio: true }
        )
    );

    const baseSecs = buildDefaultSectionsForTypes(["LISTENING"]).map((sec) => ({
      ...sec,
      title: "Part IV: Listening — 1. Picture Description",
      instructions:
        "Choose the statement that best describes what you see in the picture.",
    }));

    setErrorBanner("");
    setUploadFieldError("");
    setFileMeta({
      fileName: "Form mẫu: Bài Nghe + Ảnh (Picture Description)",
      fileType: "manual",
      fileSize: 0,
      sourceFileKey: "",
    });
    setQuestions(templateQuestions);
    setSections(rebalanceSectionsTo10(baseSecs));
    setWarnings([]);
    setAiReport(null);
    setValidationReport(null);
    setAiReviewConfirmed(true);
    setStep2Validated(true);
    setStep3Confirmed(false);
    setStep4Confirmed(false);
    setTitle((cur) =>
      cur.trim() ? cur : "Listening Practice — Picture Description"
    );
    setCoverImageUrl((cur) => cur || "/images/exam-covers/cover-listening.svg");
    goToStep(3);
    showToast(
      `Đã tạo form mẫu ${safeCount} câu Nghe mô tả tranh. Hãy tải file nghe chung (hoặc từng câu) và tải ảnh cho mỗi câu.`,
      "ok",
      "Đã mở Form mẫu Bài Nghe + Ảnh"
    );
  }

  function goToSettings() {
    setErrorBanner("");
    if (questions.length === 0) {
      const msg = "Bài kiểm tra cần ít nhất 1 câu hỏi.";
      setErrorBanner(msg);
      showToast(msg, "warn", "Chưa thể tiếp tục");
      return;
    }
    const blocker = describeQuestionValidationBlockers(
      questions,
      "trước khi tiếp tục"
    );
    if (blocker.hasBlockers) {
      setErrorBanner(blocker.message);
      showToast(blocker.message, "warn", blocker.toastTitle);
      return;
    }
    if (aiReport?.aiAssisted && !aiReviewConfirmed) {
      const msg =
        "File này có sử dụng AI chuẩn hóa định dạng. Vui lòng rà soát các câu AI đã sửa và tích vào ô xác nhận bên dưới trước khi tiếp tục.";
      setErrorBanner(msg);
      showToast(msg, "warn", "Cần giáo viên xác nhận bản chuẩn hóa AI");
      return;
    }
    setStep3Confirmed(true);
    goToStep(4);
  }

  function goToStep5Points() {
    setErrorBanner("");
    if (!title.trim()) {
      const msg = "Vui lòng nhập tên bài kiểm tra trước khi sang Bước 5.";
      setErrorBanner(msg);
      showToast(msg, "warn", "Thiếu tên bài");
      return;
    }
    if (selectedClassIds.length === 0 && selectedStudentIds.length === 0) {
      const msg =
        "Vui lòng chọn ít nhất 1 lớp học phần hoặc 1 sinh viên được giao bài (*) trước khi sang Bước 5.";
      setErrorBanner(msg);
      showToast(msg, "warn", "Chưa chọn lớp / sinh viên");
      return;
    }
    setStep4Confirmed(true);
    setSections((cur) => {
      const synced = syncSectionsWithQuestions(questions, cur);
      return synced.length > 0 && Math.abs(sumSectionPoints(synced) - 10) > 0.001
        ? rebalanceSectionsTo10(synced)
        : synced;
    });
    goToStep(5);
  }

  async function handleSaveExam(status: "DRAFT" | "PUBLISHED") {
    if (saving) return;
    setErrorBanner("");

    if (missingAudioQuestions.length > 0 || errorQuestions.length > 0) {
      const blocker = describeQuestionValidationBlockers(
        questions,
        "ở Bước 3 trước khi lưu bài"
      );
      if (blocker.hasBlockers) {
        setErrorBanner(blocker.message);
        showToast(blocker.message, "warn", blocker.toastTitle);
        return;
      }
    }

    const totalPoints = sumSectionPoints(sections);
    if (Math.abs(totalPoints - 10) > 0.001) {
      const over = totalPoints > 10.001;
      const msg = `Tổng điểm các phần phải bằng đúng 10 điểm (hiện tại: ${totalPoints} điểm). Vui lòng điều chỉnh lại.`;
      setErrorBanner(msg);
      showToast(msg, "warn", over ? "Vượt quá 10 điểm" : "Chưa đủ 10 điểm");
      return;
    }

    if (
      selectedClassIds.length === 0 &&
      selectedStudentIds.length === 0
    ) {
      const msg =
        "Vui lòng chọn ít nhất 1 lớp hoặc 1 sinh viên được phép làm bài trước khi lưu hoặc xuất bản.";
      setErrorBanner(msg);
      showToast(msg, "warn", "Thiếu đối tượng làm bài");
      return;
    }

    setSavingAction(status);
    try {
      const payload = {
        title,
        subject,
        language,
        description,
        coverImageUrl,
        durationMinutes,
        maxAttempts,
        isMiniTest,
        displayMode,
        revealMode,
        shuffleQuestions,
        shuffleChoices,
        allowPremiumShuffle,
        antiCheatMode,
        blockCopyPaste,
        openAt: openAt ? parseVietnamDatetimeLocalToIso(openAt) : null,
        closeAt: closeAt ? parseVietnamDatetimeLocalToIso(closeAt) : null,
        status,
        allowedClassIds: selectedClassIds,
        allowedStudentIds: selectedStudentIds,
        sourceFileName: fileMeta?.fileName || null,
        sourceFileType: fileMeta?.fileType || null,
        sourceFileKey: fileMeta?.sourceFileKey || null,
        sourceFileSize: fileMeta?.fileSize || null,
        sections: sections.map((s) => ({
          type: s.type,
          title: s.title,
          instructions: s.instructions || null,
          points: s.points,
        })),
        questions: questions.map((q) => ({
          questionType: q.questionType,
          readingPassage:
            q.questionType === "READING" ? q.readingPassage?.trim() || null : null,
          content: q.content.trim(),
          explanation: q.explanation.trim(),
          correctOption: q.correctOption ?? null,
          choices: (
            q.questionType === "LISTENING" && Boolean(q.imageFileKey)
              ? q.choices
              : q.choices.filter((c) => c.content.trim().length > 0)
          ).map((c) => ({ label: c.label, content: c.content.trim() })),
          essaySubtype: q.essaySubtype ?? null,
          essayPromptHint: q.essayPromptHint || null,
          essaySampleAnswer: q.essaySampleAnswer || null,
          essayAcceptableAnswers: q.essayAcceptableAnswers || [],
          matchingPairs: q.matchingPairs || [],
          audioFileName: q.audioFileName || null,
          audioFileKey: q.audioFileKey || null,
          audioFileSize: q.audioFileSize ?? null,
          audioMimeType: q.audioMimeType || null,
          imageFileName: q.imageFileName || null,
          imageFileKey: q.imageFileKey || null,
          imageFileSize: q.imageFileSize ?? null,
          imageMimeType: q.imageMimeType || null,
        })),
      };

      const res = await fetch("/api/teacher/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể lưu bài kiểm tra.";
        setErrorBanner(msg);
        showToast(msg, "err", "Lưu bài thất bại");
        return;
      }

      setPublishedExam(data.exam);
      goToStep(6);
      showToast(
        status === "PUBLISHED"
          ? `Đã xuất bản bài "${data.exam.title}" (mã ${data.exam.shareCode}).`
          : `Đã lưu bản nháp bài "${data.exam.title}".`,
        "ok",
        status === "PUBLISHED" ? "Xuất bản thành công" : "Đã lưu bản nháp"
      );
    } catch {
      const msg = "Lỗi kết nối máy chủ khi lưu bài kiểm tra.";
      setErrorBanner(msg);
      showToast(msg, "err", "Lỗi kết nối");
    } finally {
      setSavingAction(null);
    }
  }

  async function handleDownloadTemplate(tpl: (typeof SAMPLE_TEMPLATES)[number]) {
    if (downloadingTpl) return;
    setDownloadingTpl(tpl.id);
    try {
      const res = await fetch(tpl.href);
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = tpl.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setDownloadedTpl(tpl.id);
      window.setTimeout(() => {
        setDownloadedTpl((cur) => (cur === tpl.id ? null : cur));
      }, 1500);
    } catch {
      showToast(`Không thể tải file mẫu ${tpl.fileName}.`, "err", "Tải mẫu thất bại");
    } finally {
      setDownloadingTpl(null);
    }
  }

  function handleStepClick(targetStep: WizardStep) {
    if (targetStep === step) return;

    const ctrls: Record<WizardStep, ReturnType<typeof useAnimationControls>> = {
      1: step1Ctrl,
      2: step2Ctrl,
      3: step3Ctrl,
      4: step4Ctrl,
      5: step5Ctrl,
      6: step6Ctrl,
    };

    if (targetStep === 1) {
      setErrorBanner("");
      goToStep(1);
      return;
    }

    if (!isStep1Done) {
      void ctrls[targetStep].start({
        x: [0, -8, 8, -5, 5, -2, 0],
        transition: { duration: 0.3, ease: UX_EASE },
      });
      showToast(
        "Vui lòng hoàn thành Bước 1 (Upload & trích xuất file) trước khi vào bước tiếp theo.",
        "warn",
        "Bước chưa mở khóa"
      );
      return;
    }

    if (targetStep === 2) {
      setErrorBanner("");
      goToStep(2);
      return;
    }

    if (!isStep2Done) {
      void ctrls[targetStep].start({
        x: [0, -8, 8, -5, 5, -2, 0],
        transition: { duration: 0.3, ease: UX_EASE },
      });
      showToast(
        "Vui lòng hoàn thành Bước 2 (Duyệt phần & bấm AI chuẩn hóa + Kiểm tra dữ liệu web) trước khi sang Bước 3.",
        "warn",
        "Bước chưa mở khóa"
      );
      return;
    }

    if (targetStep === 3) {
      setErrorBanner("");
      goToStep(3);
      return;
    }

    if (!isStep3Done) {
      void ctrls[targetStep].start({
        x: [0, -8, 8, -5, 5, -2, 0],
        transition: { duration: 0.3, ease: UX_EASE },
      });
      const blocker = describeQuestionValidationBlockers(
        questions,
        "trước khi sang Bước 4"
      );
      if (blocker.hasBlockers) {
        setErrorBanner(blocker.message);
        showToast(blocker.message, "warn", blocker.toastTitle);
      } else {
        showToast(
          "Vui lòng kiểm tra Bước 3 và bấm xác nhận bản chuẩn hóa AI (hoặc 'Tiếp tục cài đặt bài') để mở khóa Bước 4.",
          "warn",
          "Bước chưa mở khóa"
        );
      }
      return;
    }

    if (targetStep === 4) {
      setErrorBanner("");
      goToStep(4);
      return;
    }

    if (!isStep4Done) {
      void ctrls[targetStep].start({
        x: [0, -8, 8, -5, 5, -2, 0],
        transition: { duration: 0.3, ease: UX_EASE },
      });
      showToast(
        "Vui lòng hoàn thành Bước 4 (Cài đặt bài & Giao lớp) trước khi sang Bước 5.",
        "warn",
        "Bước chưa mở khóa"
      );
      return;
    }

    if (targetStep === 5) {
      setErrorBanner("");
      goToStep(5);
      return;
    }

    if (!isStep5Done) {
      void ctrls[targetStep].start({
        x: [0, -8, 8, -5, 5, -2, 0],
        transition: { duration: 0.3, ease: UX_EASE },
      });
      showToast(
        "Vui lòng hoàn thành Bước 5 (Chỉnh điểm từng phần & Xuất bản).",
        "warn",
        "Bước chưa mở khóa"
      );
      return;
    }

    setErrorBanner("");
    goToStep(6);
  }

  const stepConfigs: Array<{
    num: WizardStep;
    shortLabel: string;
    label: string;
    accessible: boolean;
    completed: boolean;
    ctrl: ReturnType<typeof useAnimationControls>;
  }> = [
    {
      num: 1,
      shortLabel: "1. Upload",
      label: "1. Upload file",
      accessible: true,
      completed: isStep1Done,
      ctrl: step1Ctrl,
    },
    {
      num: 2,
      shortLabel: "2. Duyệt & AI",
      label: "2. Duyệt & Chuẩn hóa AI",
      accessible: isStep1Done,
      completed: isStep2Done,
      ctrl: step2Ctrl,
    },
    {
      num: 3,
      shortLabel: "3. Xem & Media",
      label: "3. Xem trước, Ảnh & Audio",
      accessible: isStep2Done,
      completed: isStep3Done,
      ctrl: step3Ctrl,
    },
    {
      num: 4,
      shortLabel: "4. Cài đặt",
      label: "4. Cài đặt & Giao lớp",
      accessible: isStep3Done,
      completed: isStep4Done,
      ctrl: step4Ctrl,
    },
    {
      num: 5,
      shortLabel: "5. Chỉnh điểm",
      label: "5. Chỉnh điểm & Xuất bản",
      accessible: isStep4Done,
      completed: isStep5Done,
      ctrl: step5Ctrl,
    },
  ];

  const isSelectedFileParsed =
    Boolean(selectedFile) &&
    Boolean(fileMeta) &&
    lastParsedSig === getFileSignature(selectedFile!);
  const selectedMeta = selectedFile ? getFileTypeMeta(selectedFile.name) : null;

  const shareUrl =
    typeof window !== "undefined" && publishedExam
      ? `${window.location.origin}/student/exams/${publishedExam.id}`
      : publishedExam
      ? `/student/exams/${publishedExam.id}`
      : "";

  return (
    <div className="space-y-6">
      {/* Thanh điều hướng 5 bước */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm">
        <div className="flex flex-wrap items-stretch gap-2 text-xs font-semibold">
          {stepConfigs.map((s) => {
            const active = step === s.num;
            const locked = !s.accessible;

            return (
              <motion.div
                key={s.num}
                animate={s.ctrl}
                className="flex-1 min-w-fit"
              >
                <button
                  type="button"
                  onClick={() => handleStepClick(s.num)}
                  aria-current={active ? "step" : undefined}
                  aria-disabled={locked}
                  className={`flex h-full w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-center leading-snug whitespace-nowrap transition-all duration-200 ${
                    active
                      ? "border-blue-700 bg-blue-700 text-white shadow-sm ring-2 ring-blue-200 cursor-default"
                      : locked
                      ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed opacity-75"
                      : s.completed
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer active:scale-[0.98]"
                      : "border-blue-200 bg-blue-50/70 text-blue-800 hover:bg-blue-100 cursor-pointer active:scale-[0.98]"
                  }`}
                >
                  {active ? null : locked ? (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  )}
                  <span>{s.label}</span>
                </button>
              </motion.div>
            );
          })}
        </div>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{errorBanner}</span>
        </div>
      )}

      <AnimatePresence mode="wait" custom={slideDir}>
        {step === 1 && (
          <motion.div
            key="upload-step-1"
            custom={slideDir}
            initial={{ opacity: 0, x: slideDir * 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: slideDir * -12 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="space-y-6"
          >
            {/* Thẻ Upload */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex items-center gap-2.5 text-slate-900">
                <FileUp className="h-5 w-5 text-blue-700" />
                <h2 className="text-lg font-bold">
                  Bước 1: Chọn tài liệu câu hỏi có sẵn để tải lên
                </h2>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Hỗ trợ đầy đủ 4 định dạng chuẩn: <strong>Word (.docx)</strong>,{" "}
                <strong>PDF (.pdf có chữ thật)</strong>,{" "}
                <strong>PowerPoint (.pptx)</strong>,{" "}
                <strong>Excel (.xlsx / .csv)</strong>. Giới hạn:{" "}
                <strong>tối đa 4 MB</strong> và{" "}
                <strong>{MAX_QUESTIONS_PER_FILE} câu hỏi/file</strong>. Sau khi
                upload xong, bạn sẽ duyệt &amp; phân loại rõ ràng cả 5 phần
                (Trắc nghiệm, Bài đọc, Nghe, Tự luận, Nối) ở Bước 2.
              </p>

              <form onSubmit={handleFileUpload} noValidate className="mt-6 space-y-4">
                <input
                  ref={fileInputRef}
                  name="examFile"
                  type="file"
                  accept=".docx,.pdf,.pptx,.xlsx,.csv"
                  onChange={(ev) => {
                    const f = ev.target.files?.[0] || null;
                    if (f) applySelectedFile(f);
                  }}
                  className="sr-only"
                />

                {/* Vùng chọn file: khác màu & bố cục rõ rệt trước và sau khi chọn */}
                <div
                  onDragOver={(ev) => {
                    ev.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(ev) => {
                    ev.preventDefault();
                    setDragging(false);
                    const f = ev.dataTransfer.files?.[0];
                    if (f) applySelectedFile(f);
                  }}
                  className={`rounded-2xl border-2 p-6 transition-all duration-200 ${
                    dragging
                      ? "ux-marching-border scale-[1.01] bg-blue-100/80 ring-2 ring-blue-200"
                      : selectedFile
                      ? "border-solid border-blue-500 bg-blue-50/75"
                      : "border-dashed border-slate-300 bg-slate-50 hover:border-slate-400"
                  }`}
                >
                  {!selectedFile ? (
                    <div className="flex flex-col items-center justify-center text-center py-2">
                      {dragging ? (
                        <p className="text-sm font-bold text-blue-700">
                          Thả file vào đây
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-center gap-3">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                            >
                              <FileUp className="h-4 w-4" />
                              <span>Chọn tệp</span>
                            </button>
                            <span className="text-sm text-slate-600">
                              Không có tệp nào được chọn
                            </span>
                          </div>
                          <p className="mt-3 text-xs text-slate-500">
                            Kéo thả file đề thi (.docx, .pdf, .pptx, .xlsx, .csv — tối đa 4 MB/tệp) vào đây hoặc bấm Chọn tệp. File trùng của cùng giáo viên sẽ tự dùng lại bản cũ, file nén được sẽ tự nén gọn để tiết kiệm dung lượng.
                          </p>
                        </>
                      )}
                    </div>
                  ) : dragging ? (
                    <div className="py-5 text-center text-sm font-bold text-blue-700">
                      Thả file vào đây để thay thế
                    </div>
                  ) : (
                    <motion.div
                      key={getFileSignature(selectedFile)}
                      initial={{ opacity: 0, y: 10, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.24, ease: UX_SPRING }}
                      className="flex flex-col gap-4 rounded-xl border border-blue-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                            selectedMeta?.badgeClass || "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {renderFileKindIcon(
                            selectedMeta?.kind || "other",
                            "h-6 w-6"
                          )}
                        </div>
                        <div className="min-w-0">
                          <div
                            title={selectedFile.name}
                            className="truncate text-sm font-bold text-slate-900"
                          >
                            {selectedFile.name}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                              {selectedMeta?.label}
                            </span>
                            <span>{formatFileSize(selectedFile.size)}</span>
                            {isSelectedFileParsed && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Đã đọc được {questions.length} câu hỏi
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97] disabled:opacity-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Đổi tệp khác</span>
                        </button>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={handleClearSelectedFile}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition-all duration-150 hover:bg-red-50 active:scale-[0.97] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </div>

                <AnimatePresence initial={false}>
                  {uploadFieldError && (
                    <motion.div
                      role="alert"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <span>{uploadFieldError}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {uploading && (
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
                      <div className="h-full w-2/3 fbu-shimmer rounded-full bg-blue-600" />
                    </div>
                    <p className="text-xs font-medium text-blue-700">
                      Đang kiểm tra định dạng &amp; trích xuất danh sách câu hỏi từ tài liệu...
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!selectedFile || uploading}
                  className="ux-sheen-btn inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-blue-700"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileUp className="h-4 w-4" />
                  )}
                  <span>
                    {uploading
                      ? "Đang trích xuất file..."
                      : "Tải lên & Duyệt phân loại ở Bước 2"}
                  </span>
                </button>
              </form>
            </section>

            {/* Mục File mẫu ngay dưới thẻ upload */}
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.22,
                delay: 0.08,
                ease: "easeOut",
              }}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    File mẫu
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Chưa rõ cấu trúc file? Tải file mẫu đúng định dạng để xem thử:
                  </p>
                </div>
                <Link
                  href="/guide"
                  className="group inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                >
                  <span>Xem hướng dẫn chi tiết</span>
                  <span
                    aria-hidden="true"
                    className="inline-block transition-transform duration-150 group-hover:translate-x-1"
                  >
                    →
                  </span>
                </Link>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {SAMPLE_TEMPLATES.map((tpl) => {
                  const isDownloading = downloadingTpl === tpl.id;
                  const isDownloaded = downloadedTpl === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`flex flex-col justify-between rounded-xl border p-4 transition-shadow hover:shadow-xs ${tpl.tone}`}
                    >
                      <div className="flex items-start gap-2.5">
                        {renderFileKindIcon(
                          tpl.kind,
                          `mt-0.5 h-5 w-5 shrink-0 ${tpl.iconColor}`
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900">
                            {tpl.label}
                          </div>
                          <div className="truncate font-mono text-[11px] text-slate-600">
                            {tpl.fileName}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {tpl.desc}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(downloadingTpl)}
                        onClick={() => handleDownloadTemplate(tpl)}
                        className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xs active:scale-[0.97] disabled:opacity-60 ${tpl.btnTone}`}
                      >
                        {isDownloading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isDownloaded ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isDownloading
                            ? "Đang tải..."
                            : isDownloaded
                            ? "Đã tải"
                            : "Tải xuống"}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </motion.section>

            {/* Thẻ Tạo nhanh Bài Nghe có Ảnh theo form mẫu Picture Description */}
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.22,
                delay: 0.12,
                ease: "easeOut",
              }}
              className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-sky-50/60 to-white p-6 shadow-sm"
            >
              <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-1 text-[11px] font-bold text-indigo-800">
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Form mẫu mới · Bài Nghe + Ảnh (Picture Description)</span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Tạo nhanh Bài Nghe mô tả tranh có Ảnh &amp; File nghe
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Không cần soạn file Word trước. Khởi tạo ngay khung đề Nghe gồm{" "}
                    <strong>Ảnh minh họa từng câu</strong> +{" "}
                    <strong>1 file nghe chung (hoặc từng câu)</strong> +{" "}
                    <strong>đáp án (A) (B) (C) (D)</strong> hiển thị giống hệt đề Picture Description.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <span>Số câu ảnh ban đầu:</span>
                      <AnimatedSelect
                        ariaLabel="Số câu ảnh ban đầu"
                        size="sm"
                        value={String(pictureFormCount)}
                        onChange={(v) => setPictureFormCount(Number(v))}
                        className="min-w-[190px]"
                        buttonClassName="border-indigo-200 font-bold text-indigo-900"
                        options={[2, 4, 6, 8, 10].map((n) => ({
                          value: String(n),
                          label: `${n} câu Picture Description`,
                        }))}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleStartPictureListeningForm}
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-800 active:scale-[0.98]"
                    >
                      <Headphones className="h-4 w-4" />
                      <span>Mở Form mẫu Bài Nghe + Ảnh</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Minh họa thu nhỏ bố cục form mẫu như đề Picture Description */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-[11px] text-slate-700 shadow-2xs space-y-2.5">
                  <div className="border-b border-slate-100 pb-2">
                    <div className="font-bold text-slate-900">
                      PART IV: LISTENING · 1. PICTURE DESCRIPTION
                    </div>
                    <div className="italic text-slate-500">
                      Choose the statement that best describes what you see in the picture
                    </div>
                  </div>
                  <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg bg-slate-50 px-3 py-2">
                    <span className="font-bold text-slate-900">1.</span>
                    <div className="flex h-10 items-center justify-center gap-1 rounded border border-dashed border-sky-300 bg-sky-50/70 text-[10px] font-semibold text-sky-800">
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Ảnh câu 1</span>
                    </div>
                    <div className="font-mono text-[10px] font-semibold text-slate-700">
                      (A) (B) (C) (D)
                    </div>
                  </div>
                  <div className="grid grid-cols-[auto_auto_1fr] items-center gap-3 rounded-lg bg-slate-50 px-3 py-2">
                    <span className="font-bold text-slate-900">2.</span>
                    <div className="font-mono text-[10px] font-semibold text-slate-700">
                      (A) (B) (C) (D)
                    </div>
                    <div className="flex h-10 items-center justify-center gap-1 rounded border border-dashed border-sky-300 bg-sky-50/70 text-[10px] font-semibold text-sky-800">
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Ảnh câu 2</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.section>
          </motion.div>
        )}

        {step === 2 && fileMeta && (
          <motion.section
            key="upload-step-2"
            custom={slideDir}
            initial={{ opacity: 0, x: slideDir * 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: slideDir * -12 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
          >
            <Step2ReviewAndClassifyPanel
              fileName={fileMeta.fileName}
              fileType={fileMeta.fileType}
              questions={questions}
              warnings={warnings}
              normalizing={normalizing}
              step2Validated={step2Validated}
              validationReport={validationReport}
              onQuestionsChange={(nextQ, invalidate) => {
                setQuestions(nextQ);
                setSections((curSec) =>
                  syncSectionsWithQuestions(nextQ, curSec)
                );
                if (invalidate) {
                  setStep2Validated(false);
                  setValidationReport(null);
                  setStep3Confirmed(false);
                  setStep4Confirmed(false);
                }
              }}
              onBackToStep1={() => goToStep(1)}
              onRunAiNormalizeAndValidate={handleRunAiNormalizeAndValidate}
              onProceedToStep3={() => goToStep(3)}
            />
          </motion.section>
        )}

        {step === 3 && (
          <motion.section
            key="upload-step-3"
            custom={slideDir}
            initial={{ opacity: 0, x: slideDir * 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: slideDir * -12 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="space-y-4"
          >
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Đã đọc xong {questions.length} câu hỏi</span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Bước 3: Xem trước câu hỏi đã đọc từ file
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Nguồn: <strong>{fileMeta?.fileName}</strong> · Tổng số:{" "}
                    <strong>{questions.length} câu</strong>{" "}
                    · Hợp lệ:{" "}
                    <strong className="text-emerald-700">
                      {validQuestionsCount}
                    </strong>{" "}
                    · Cần sửa:{" "}
                    <strong className="text-red-700">
                      {errorQuestions.length}
                    </strong>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      goToStep(fileMeta?.fileType === "manual" ? 1 : 2)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    {fileMeta?.fileType === "manual"
                      ? "Quay lại Bước 1"
                      : "Quay lại Bước 2 (Duyệt phần)"}
                  </button>
                  <button
                    type="button"
                    onClick={goToSettings}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                  >
                    <span>Tiếp tục cài đặt bài</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!aiReport?.aiAssisted ? (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Kiểm tra &amp; Chuẩn hóa dữ liệu: File đầu vào đã đúng chuẩn hệ thống
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      Vượt qua tự động (0 lỗi)
                    </span>
                  </div>
                  <p className="mt-1 text-emerald-900">
                    AI xác nhận cấu trúc câu hỏi chuẩn xác ngay từ file gốc. Nếu muốn bổ sung câu bằng đoạn văn bản thô, bạn có thể dùng bộ <strong>Import nâng cao AI</strong> ở cuối trang.
                  </p>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 text-xs text-indigo-950">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-indigo-900">
                      <Sparkles className="h-4 w-4 text-indigo-600" />
                      <span>
                        {aiReport.formatStatus === "AI_REPAIRED"
                          ? "AI đã tự động sửa file sai chuẩn về đúng định dạng"
                          : "AI đã tách & sửa định dạng đề (cần rà soát mục lỗi)"}
                      </span>
                    </div>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                      {aiReport.validCount ?? aiReport.normalizedCount} hợp lệ ·{" "}
                      {aiReport.errorCount ?? errorQuestions.length} còn lỗi ·{" "}
                      {aiReport.uncertainCount} cần GV xem kỹ
                    </span>
                  </div>
                  <p className="mt-1.5 text-indigo-900">{aiReport.summary}</p>
                  {aiReport.highlights.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-[11px] text-indigo-800">
                      {aiReport.highlights.map((h, i) => (
                        <li key={i}>• {h}</li>
                      ))}
                    </ul>
                  )}
                  <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-indigo-200 bg-white/90 px-3 py-2 font-semibold text-indigo-950">
                    <input
                      type="checkbox"
                      checked={aiReviewConfirmed}
                      onChange={(e) => setAiReviewConfirmed(e.target.checked)}
                      className="h-4 w-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>
                      Tôi đã kiểm tra lại nội dung và đáp án sau khi AI chuẩn hóa
                      (xác nhận đưa vào đề kiểm tra).
                    </span>
                  </label>
                </div>
              )}

              {warnings.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  {warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              {errorQuestions.length > 0 && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
                  <div className="flex items-center gap-1.5 font-bold text-red-800">
                    <AlertTriangle className="h-4 w-4" />
                    <span>
                      Phát hiện {errorQuestions.length} câu bị lỗi định dạng /
                      thiếu thông tin (bấm vào từng câu bên dưới để sửa):
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {errorQuestions.map((eq) => (
                      <li key={eq.index}>
                        <a
                          href={`#preview-q-${eq.index}`}
                          className="font-semibold underline hover:text-red-700"
                        >
                          Câu {eq.index}
                        </a>
                        : {eq.errors.join(" ")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {missingAudioQuestions.length > 0 && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  <div className="flex items-center gap-1.5 font-bold text-amber-800">
                    <AlertTriangle className="h-4 w-4" />
                    <span>
                      Có {missingAudioQuestions.length} câu Nghe chưa có file âm
                      thanh (
                      {missingAudioQuestions
                        .map((q) => `Câu ${q.index}`)
                        .join(", ")}
                      ) — vui lòng bấm &quot;Tải file nghe&quot; ở từng câu hoặc
                      theo nhóm câu bên dưới.
                    </span>
                  </div>
                </div>
              )}
            </div>

            <QuestionListEditor
              questions={questions}
              onChange={(nextQ) => {
                setQuestions(nextQ);
                setSections((curSec) =>
                  syncSectionsWithQuestions(nextQ, curSec)
                );
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-600">
                Tổng: <strong>{questions.length} câu</strong> · Hợp lệ:{" "}
                <strong className="text-emerald-700">{validQuestionsCount}</strong>
                {errorQuestions.length > 0 && (
                  <>
                    {" "}
                    · Còn lỗi:{" "}
                    <strong className="text-red-700">
                      {errorQuestions.length}
                    </strong>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {aiReport?.aiAssisted && !aiReviewConfirmed && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-950">
                    <input
                      type="checkbox"
                      checked={aiReviewConfirmed}
                      onChange={(e) => setAiReviewConfirmed(e.target.checked)}
                      className="h-3.5 w-3.5 accent-indigo-600"
                    />
                    <span>Xác nhận bản AI</span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={goToSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white transition hover:bg-blue-800"
                >
                  <span>Tiếp tục cài đặt bài</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </motion.section>
        )}

        {step === 4 && (
          <motion.section
            key="upload-step-4"
            custom={slideDir}
            initial={{ opacity: 0, x: slideDir * 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: slideDir * -12 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                Bước 4: Cài đặt bài kiểm tra ({questions.length} câu hỏi hợp lệ)
              </h2>
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                Quay lại Xem trước
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên bài kiểm tra *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
                />
                {title.trim() &&
                  existingExamTitles.some(
                    (t) => t.trim().toLowerCase() === title.trim().toLowerCase()
                  ) && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Tên bài này trùng với một đề bạn đã tạo trước đó. Nên thêm số lần hoặc ngày để dễ phân biệt.
                      </span>
                    </p>
                  )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Ngôn ngữ đề thi (Đa ngôn ngữ)
                </label>
                <AnimatedSelect
                  ariaLabel="Ngôn ngữ đề thi (Đa ngôn ngữ)"
                  size="md"
                  value={language}
                  onChange={(nextLang) => {
                    setLanguage(nextLang);
                    if (
                      SUPPORTED_LANGUAGES.includes(
                        subject as (typeof SUPPORTED_LANGUAGES)[number]
                      )
                    ) {
                      setSubject(nextLang);
                    }
                    syncUntouchedExamModes({ nextLanguage: nextLang });
                  }}
                  options={SUPPORTED_LANGUAGES.map((lang) => ({
                    value: lang,
                    label: lang,
                  }))}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Môn học / Chủ đề
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Chống chuyển tab khi làm bài
                </label>
                <AnimatedSelect<typeof antiCheatMode>
                  ariaLabel="Chống chuyển tab khi làm bài"
                  size="md"
                  value={antiCheatMode}
                  onChange={(v) => {
                    antiCheatTouchedRef.current = true;
                    setAntiCheatMode(v);
                  }}
                  options={[
                    {
                      value: "WARN_ONLY",
                      label: "Chỉ cảnh báo & ghi nhận số lần chuyển tab",
                    },
                    {
                      value: "AUTO_SUBMIT_3",
                      label: "Tự động nộp bài sau 3 lần chuyển tab",
                    },
                    { value: "OFF", label: "Tắt phát hiện chuyển tab" },
                  ]}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Mô tả / Ghi chú cho học sinh
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>

              <ExamCoverPicker
                value={coverImageUrl}
                onChange={setCoverImageUrl}
                title={title}
                subject={subject}
                revealMode={revealMode}
                isMiniTest={isMiniTest}
              />

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Thời gian làm bài (phút)
                </label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={durationMinutes}
                  onChange={(e) =>
                    setDurationMinutes(Number(e.target.value) || 15)
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Số lần làm tối đa (cấu hình đề — áp dụng: Thường{" "}
                  {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS}/ngày · Premium{" "}
                  {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS}/ngày)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Number(e.target.value) || 3)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Chế độ hiện đáp án & giải thích
                </label>
                <AnimatedSelect<typeof revealMode>
                  ariaLabel="Chế độ hiện đáp án & giải thích"
                  size="md"
                  value={revealMode}
                  onChange={(nextReveal) => {
                    revealModeTouchedRef.current = true;
                    setRevealMode(nextReveal);
                    syncUntouchedExamModes({ nextRevealMode: nextReveal });
                  }}
                  options={[
                    {
                      value: "EXAM_AFTER_SUBMIT",
                      label: "Kiểm tra — Chỉ hiện sau khi nộp bài",
                    },
                    {
                      value: "PRACTICE_IMMEDIATE",
                      label: "Ôn tập — Hiện ngay sau khi chọn từng câu",
                    },
                    {
                      value: "EXAM_AFTER_CLOSE",
                      label: "Kiểm tra chặt — Chỉ hiện sau giờ đóng bài",
                    },
                  ]}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Cách hiển thị câu hỏi khi làm bài
                </label>
                <AnimatedSelect<typeof displayMode>
                  ariaLabel="Cách hiển thị câu hỏi khi làm bài"
                  size="md"
                  value={displayMode}
                  onChange={setDisplayMode}
                  options={[
                    { value: "ALL_IN_ONE", label: "Toàn bộ bài trên 1 trang" },
                    { value: "ONE_BY_ONE", label: "Hiện từng câu một" },
                  ]}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Giờ mở bài (Giờ Việt Nam UTC+7, trống = mở ngay)
                </label>
                <input
                  type="datetime-local"
                  value={openAt}
                  onChange={(e) => setOpenAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Giờ đóng bài (Giờ Việt Nam UTC+7, trống = không giới hạn)
                </label>
                <input
                  type="datetime-local"
                  value={closeAt}
                  onChange={(e) => setCloseAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={shuffleQuestions}
                  onChange={(e) => setShuffleQuestions(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Xáo trộn thứ tự câu hỏi</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={shuffleChoices}
                  onChange={(e) => setShuffleChoices(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Xáo trộn thứ tự đáp án A/B/C/D</span>
              </label>
              <label
                className="inline-flex items-center gap-2 text-sm text-amber-900"
                title="Với bài ôn tập, sinh viên Premium luôn được tráo mặc định."
              >
                <input
                  type="checkbox"
                  checked={allowPremiumShuffle}
                  onChange={(e) => setAllowPremiumShuffle(e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
                <span>
                  Cho phép <strong>Premium</strong> tự tráo câu &amp; đáp án (bài chính thức)
                </span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={blockCopyPaste}
                  onChange={(e) => setBlockCopyPaste(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Tắt Copy / Paste & chuột phải lúc làm bài</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={isMiniTest}
                  onChange={(e) => {
                    const nextMini = e.target.checked;
                    setIsMiniTest(nextMini);
                    syncUntouchedExamModes({ nextIsMiniTest: nextMini });
                  }}
                  className="h-4 w-4 accent-amber-600"
                />
                <span>
                  Đánh dấu là <strong>Mini Test</strong> (hiển thị nổi bật để
                  học sinh luyện nhanh & tích chuỗi hằng ngày)
                </span>
              </label>
            </div>

            <ExamAudiencePicker
              classes={classes}
              allStudents={allStudents}
              lazyLoadStudents={lazyLoadStudents}
              selectedClassIds={selectedClassIds}
              selectedStudentIds={selectedStudentIds}
              onClassesChange={(nextClassIds) => {
                setSelectedClassIds(nextClassIds);
                syncUntouchedExamModes({ nextClassIds });
              }}
              onStudentsChange={setSelectedStudentIds}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              {publishedExam ? (
                <Link
                  href={`/teacher/exams/${publishedExam.id}/edit`}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Bài #{publishedExam.shareCode} đã xuất bản — mở trang Sửa bài
                  để cập nhật →
                </Link>
              ) : (
                <span />
              )}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={goToStep5Points}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                >
                  <span>Bước 5: Chỉnh điểm từng phần</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </motion.section>
        )}

        {step === 5 && (
          <motion.section
            key="upload-step-5"
            custom={slideDir}
            initial={{ opacity: 0, x: slideDir * 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: slideDir * -12 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Bước 5: Chỉnh điểm từng phần &amp; Xuất bản
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Điều chỉnh trọng số điểm cho từng phần trong bài kiểm tra <strong>{title || "mới"}</strong> (tổng điểm bắt buộc bằng 10).
                </p>
              </div>
              <button
                type="button"
                onClick={() => goToStep(4)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Quay lại Cài đặt
              </button>
            </div>

            <SectionPointsEditor
              questions={questions}
              sections={sections}
              onChange={(nextSec) => {
                setSections(nextSec);
                if (Math.abs(sumSectionPoints(nextSec) - 10) <= 0.001) {
                  setErrorBanner("");
                }
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              {publishedExam ? (
                <Link
                  href={`/teacher/exams/${publishedExam.id}/edit`}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Bài #{publishedExam.shareCode} đã xuất bản — mở trang Sửa bài
                  để cập nhật →
                </Link>
              ) : (
                <span />
              )}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveExam("DRAFT")}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97] disabled:opacity-60"
                >
                  {savingAction === "DRAFT" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>
                    {savingAction === "DRAFT"
                      ? "Đang lưu nháp..."
                      : "Lưu bản nháp"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveExam("PUBLISHED")}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
                >
                  {savingAction === "PUBLISHED" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>
                    {savingAction === "PUBLISHED"
                      ? "Đang xuất bản..."
                      : "Xuất bản bài kiểm tra"}
                  </span>
                </button>
              </div>
            </div>
          </motion.section>
        )}

        {step === 6 && publishedExam && (
          <motion.section
            key="upload-step-6-done"
            custom={slideDir}
            initial={{ opacity: 0, x: slideDir * 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: slideDir * -12 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              {publishedExam.status === "PUBLISHED"
                ? "Xuất bản bài kiểm tra thành công!"
                : "Đã lưu bản nháp bài kiểm tra!"}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Bài: <strong>{publishedExam.title}</strong> · Mã bài:{" "}
              <code className="rounded bg-slate-100 px-2 py-0.5 font-mono font-bold">
                {publishedExam.shareCode}
              </code>
            </p>

            {publishedExam.status === "PUBLISHED" && (
              <div className="mx-auto mt-5 max-w-lg rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-1.5 text-xs font-semibold text-slate-500">
                  Link bài kiểm tra gửi học sinh:
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl);
                      setCopied(true);
                      showToast("Đã sao chép liên kết bài kiểm tra.", "ok");
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                    <span>{copied ? "Đã chép" : "Sao chép"}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href={`/teacher/exams/${publishedExam.id}/results`}
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
              >
                Xem trang kết quả & thống kê
              </Link>
              <Link
                href="/teacher/exams"
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
              >
                Danh sách bài của tôi
              </Link>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

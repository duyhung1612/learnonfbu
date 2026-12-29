"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Edit,
  ExternalLink,
  Film,
  Headphones,
  Loader2,
  Mic,
  Music2,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings-shared";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { RouteActionLink } from "./RouteActionLink";
import { useToast } from "./ToastProvider";

export interface UploadedExamAudioItem {
  id: string;
  fileName: string;
  fileSize: number | null;
  mimeType: string | null;
  examId: string;
  examTitle: string;
  examShareCode: string;
  examStatus: "DRAFT" | "PUBLISHED" | "CLOSED";
  questionOrders: number[];
  updatedAt: string;
}

export interface MediaResourceItem {
  id: string;
  title: string;
  kind: "SONG" | "MOVIE" | "SHADOWING";
  level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  language: string;
  externalUrl: string;
  description: string | null;
  lyricsOrNotes: string | null;
  quizQuestion?: string | null;
  quizOptions?: string[];
  approvalStatus: "APPROVED" | "PENDING" | "REJECTED";
  createdById: string;
  creator: {
    id: string;
    fullName: string;
    username: string;
    role: string;
  };
  myCompletedSteps: number[];
  myOwnSentence: string;
  myQuizPassed?: boolean;
}

const LEVEL_LABELS: Record<MediaResourceItem["level"], string> = {
  BEGINNER: "Sơ cấp",
  INTERMEDIATE: "Trung cấp",
  ADVANCED: "Nâng cao",
};

const KIND_LABELS: Record<MediaResourceItem["kind"], string> = {
  SONG: "Bài hát",
  MOVIE: "Phim & Show",
  SHADOWING: "Shadowing",
};

const STUDY_STEPS = [
  { num: 1, label: "Bước 1: Nghe trọn bài (không nhìn chữ nếu có thể)" },
  { num: 2, label: "Bước 2: Đọc lời / phụ đề & chép vào vở" },
  { num: 3, label: "Bước 3: Hát / Nói nhại theo (Shadowing)" },
  { num: 4, label: "Bước 4: Dùng lại — Đặt câu của riêng mình" },
];

export function MediaLibraryClient(props: {
  initialItems: MediaResourceItem[];
  uploadedAudioFiles?: UploadedExamAudioItem[];
  currentUserId: string;
  isStaff: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const uploadedAudioFiles = props.uploadedAudioFiles ?? [];
  const [staffTab, setStaffTab] = useState<"LINKS" | "AUDIO">("LINKS");
  const [audioSearch, setAudioSearch] = useState("");
  const [items, setItems] = useState(props.initialItems);
  const [kindFilter, setKindFilter] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [langFilter, setLangFilter] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<MediaResourceItem["kind"]>("SONG");
  const [level, setLevel] = useState<MediaResourceItem["level"]>("BEGINNER");
  const [language, setLanguage] = useState("Tiếng Anh");
  const [externalUrl, setExternalUrl] = useState("");
  const [description, setDescription] = useState("");
  const [lyricsOrNotes, setLyricsOrNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [quizChoiceById, setQuizChoiceById] = useState<Record<string, number>>(
    {}
  );

  const filtered = items.filter((item) => {
    if (kindFilter && item.kind !== kindFilter) return false;
    if (levelFilter && item.level !== levelFilter) return false;
    if (langFilter && item.language !== langFilter) return false;
    return true;
  });

  const pendingItems = props.isStaff
    ? items.filter((i) => i.approvalStatus === "PENDING")
    : [];

  async function handleAddLink(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const res = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          kind,
          level,
          language,
          externalUrl,
          description,
          lyricsOrNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể thêm liên kết.", "err");
        return;
      }
      const created: MediaResourceItem = {
        ...data.item,
        quizOptions: Array.isArray(data.item.quizOptions)
          ? data.item.quizOptions
          : [],
        myCompletedSteps: [],
        myOwnSentence: "",
        myQuizPassed: false,
      };
      setItems((prev) => [created, ...prev]);
      setTitle("");
      setExternalUrl("");
      setDescription("");
      setLyricsOrNotes("");
      setShowForm(false);
      showToast(data.message || "Đã thêm liên kết!", "ok");
    } finally {
      setCreating(false);
    }
  }

  async function handleSavePractice(
    item: MediaResourceItem,
    nextSteps: number[],
    nextSentence: string,
    quizAnswerIndex?: number
  ) {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/media/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          completedSteps: nextSteps,
          ownSentence: nextSentence,
          ...(typeof quizAnswerIndex === "number" ? { quizAnswerIndex } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể lưu tiến độ.", "err");
        return;
      }
      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? {
                ...x,
                myCompletedSteps: nextSteps,
                myOwnSentence: nextSentence,
                myQuizPassed: Boolean(data.quizPassed),
              }
            : x
        )
      );
      if (data.quizAlreadyPassed) {
        showToast(
          "Bạn đã làm và vượt qua Mini Quiz này rồi — hệ thống chỉ cộng +5 Điểm Chăm 1 lần đầu, không cộng thêm.",
          "warn"
        );
      } else if (data.quizCorrect === false) {
        showToast(
          "Đáp án câu hỏi kiểm tra chưa đúng! Hãy đọc lại lời/gợi ý rồi thử lại nhé.",
          "warn"
        );
      } else if (data.awardedPoints > 0) {
        showToast(
          data.quizCorrect === true
            ? `Chính xác! Vượt qua Mini Quiz — nhận +${data.awardedPoints} Điểm Chăm.`
            : `Xuất sắc! Hoàn thành bài học — nhận +${data.awardedPoints} Điểm Chăm.`,
          "ok"
        );
      } else if (data.quizCorrect === true) {
        showToast(
          data.cappedOut
            ? "Trả lời đúng Mini Quiz! Tuy nhiên bạn đã chạm trần 100 Điểm Chăm trong ngày hôm nay."
            : "Trả lời đúng Mini Quiz! Bạn đã nhận điểm thưởng cho mục này trước đó rồi.",
          "warn"
        );
      } else if (data.needsQuizToAward) {
        showToast(
          item.quizQuestion
            ? "Đã lưu! Hãy trả lời đúng câu hỏi Mini Quiz bên dưới để nhận +5 Điểm Chăm."
            : "Đã lưu! Vui lòng viết 1 câu hoàn chỉnh (>= 8 ký tự) ở Bước 4 để nhận +5 Điểm Chăm.",
          "warn"
        );
      } else {
        showToast("Đã lưu tiến độ học!", "ok");
      }
      if (data.awardedPoints > 0) {
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleModerate(
    id: string,
    approvalStatus: "APPROVED" | "REJECTED"
  ) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/media/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalStatus }),
      });
      if (!res.ok) {
        showToast("Không thể cập nhật duyệt.", "err");
        return;
      }
      setItems((prev) =>
        prev.map((x) => (x.id === id ? { ...x, approvalStatus } : x))
      );
      showToast(
        approvalStatus === "APPROVED"
          ? "Đã duyệt hiển thị cho cả lớp!"
          : "Đã từ chối đường dẫn.",
        "ok"
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
      if (res.ok) {
        setItems((prev) => prev.filter((x) => x.id !== id));
        showToast("Đã xóa đường dẫn khỏi thư viện.", "ok");
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {props.isStaff && (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => setStaffTab("LINKS")}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-center text-xs font-bold transition sm:px-4 ${
              staffTab === "LINKS"
                ? "bg-indigo-700 text-white shadow-xs"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Film className="h-3.5 w-3.5 shrink-0" />
            <span>Kho link giải trí gợi ý ({items.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setStaffTab("AUDIO")}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-center text-xs font-bold transition sm:px-4 ${
              staffTab === "AUDIO"
                ? "bg-blue-700 text-white shadow-xs"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Headphones className="h-3.5 w-3.5 shrink-0" />
            <span>File nghe đã tải lên ({uploadedAudioFiles.length})</span>
          </button>
        </div>
      )}

      {props.isStaff && staffTab === "AUDIO" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Headphones className="h-5 w-5 text-blue-700" />
                <span>File nghe đề thi đã tải lên (.mp3 / .wav / .m4a)</span>
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Đây là các file âm thanh thực tế giảng viên đã tải lên trực tiếp trong câu hỏi Nghe của từng đề kiểm tra (tách biệt với Kho link giải trí YouTube/TikTok). Để tải thêm file nghe mới, hãy vào{" "}
                <Link
                  href="/teacher/upload"
                  className="font-semibold text-blue-700 underline hover:text-blue-800"
                >
                  Upload đề thi
                </Link>{" "}
                hoặc mở trang Sửa bài.
              </p>
            </div>
            <input
              type="text"
              value={audioSearch}
              onChange={(e) => setAudioSearch(e.target.value)}
              placeholder="Tìm tên file nghe, tên bài hoặc mã đề..."
              className="w-full sm:w-72 rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>

          {(() => {
            const q = audioSearch.trim().toLowerCase();
            const filteredAudio = uploadedAudioFiles.filter(
              (f) =>
                !q ||
                f.fileName.toLowerCase().includes(q) ||
                f.examTitle.toLowerCase().includes(q) ||
                f.examShareCode.toLowerCase().includes(q)
            );
            if (filteredAudio.length === 0) {
              return (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-500">
                  {uploadedAudioFiles.length === 0
                    ? "Chưa có file nghe (.mp3 / .wav / .m4a) nào được tải lên trong các bài kiểm tra."
                    : "Không tìm thấy file nghe nào khớp từ khóa."}
                </div>
              );
            }
            return (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {filteredAudio.map((file) => {
                  const statusText =
                    file.examStatus === "PUBLISHED"
                      ? "Đang mở"
                      : file.examStatus === "DRAFT"
                      ? "Bản nháp"
                      : "Đã đóng";
                  const sizeMb =
                    file.fileSize && file.fileSize > 0
                      ? `${(file.fileSize / (1024 * 1024)).toFixed(2)} MB`
                      : "—";
                  return (
                    <div
                      key={file.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 font-mono font-bold text-blue-800">
                            {file.fileName}
                          </span>
                          <span className="text-slate-500">{sizeMb}</span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            {statusText}
                          </span>
                        </div>
                        <div className="text-slate-700">
                          Bài: <strong>{file.examTitle}</strong> (
                          <code className="font-mono text-indigo-700">
                            {file.examShareCode}
                          </code>
                          ) · Câu{" "}
                          {file.questionOrders.map((n) => `#${n}`).join(", ")}
                        </div>
                      </div>
                      <RouteActionLink
                        href={`/teacher/exams/${file.examId}/edit`}
                        icon={<Edit className="h-3.5 w-3.5" />}
                        label={<span>Mở đề &amp; Sửa</span>}
                        pendingLabel="Đang mở..."
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                      />
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </section>
      ) : (
        <>
      {/* Banner hướng dẫn 4 bước + nút thêm/chia sẻ link */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-indigo-950">
              Kho link nhạc &amp; phim giải trí gợi ý (YouTube / TikTok — KHÔNG lưu file nghe đề thi)
            </div>
            <p className="mt-0.5 text-xs text-indigo-900">
              1. Nghe trọn bài → 2. Đọc lời, chép vở → 3. Shadowing → 4. Đặt câu của riêng mình (+5 Điểm Chăm).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-800 sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            <span>
              {props.isStaff ? "Thêm link bài hát / phim" : "Chia sẻ link hay (GV duyệt)"}
            </span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {showForm && (
            <motion.form
              key="media-add-form"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: UX_EASE }}
              onSubmit={handleAddLink}
              className="mt-3 rounded-xl border border-indigo-200 bg-white p-4 space-y-3"
            >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tiêu đề bài hát / phim / video *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ví dụ: Until I Found You — Lyric practice"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Thể loại
                </label>
                <AnimatedSelect<MediaResourceItem["kind"]>
                  ariaLabel="Thể loại"
                  size="sm"
                  value={kind}
                  onChange={setKind}
                  options={[
                    { value: "SONG", label: "Bài hát" },
                    { value: "MOVIE", label: "Phim & Show" },
                    { value: "SHADOWING", label: "Shadowing" },
                  ]}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Trình độ
                </label>
                <AnimatedSelect<MediaResourceItem["level"]>
                  ariaLabel="Trình độ"
                  size="sm"
                  value={level}
                  onChange={setLevel}
                  options={[
                    { value: "BEGINNER", label: "Sơ cấp" },
                    { value: "INTERMEDIATE", label: "Trung cấp" },
                    { value: "ADVANCED", label: "Nâng cao" },
                  ]}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Đường dẫn (YouTube, TikTok, Bilibili...) *
                </label>
                <input
                  type="url"
                  required
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Ngôn ngữ
                </label>
                <AnimatedSelect
                  ariaLabel="Ngôn ngữ"
                  size="sm"
                  value={language}
                  onChange={setLanguage}
                  options={SUPPORTED_LANGUAGES.map((l) => ({
                    value: l,
                    label: l,
                  }))}
                />
              </div>
            </div>

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú gợi ý cách học / điểm ngữ pháp hay trong bài..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
            />
            <textarea
              rows={2}
              value={lyricsOrNotes}
              onChange={(e) => setLyricsOrNotes(e.target.value)}
              placeholder="Trích đoạn lời bài hát hoặc câu thoại mẫu để sinh viên shadowing (tùy chọn)..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{props.isStaff ? "Đăng ngay" : "Gửi chờ duyệt"}</span>
              </button>
            </div>
          </motion.form>
        )}
        </AnimatePresence>
      </div>

      {/* Hàng đợi duyệt cho giảng viên */}
      {props.isStaff && pendingItems.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-3">
          <div className="text-sm font-bold text-amber-950">
            Link do học viên chia sẻ đang chờ duyệt ({pendingItems.length})
          </div>
          <div className="space-y-2">
            {pendingItems.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-900">{p.title}</div>
                  <div className="text-slate-500 break-words">
                    {p.creator.fullName} ({p.creator.username}) ·{" "}
                    <a
                      href={p.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all text-blue-700 underline"
                    >
                      {p.externalUrl}
                    </a>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void handleModerate(p.id, "APPROVED")}
                    className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>Duyệt</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void handleModerate(p.id, "REJECTED")}
                    className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 font-bold text-red-700 hover:bg-red-50"
                  >
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Từ chối</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bộ lọc */}
      <div className="grid grid-cols-2 items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:flex sm:flex-wrap sm:gap-3 sm:p-4">
        <AnimatedSelect
          ariaLabel="Lọc theo trình độ"
          size="sm"
          value={levelFilter}
          onChange={setLevelFilter}
          className="w-full sm:w-auto sm:min-w-[148px]"
          options={[
            { value: "", label: "Tất cả trình độ" },
            { value: "BEGINNER", label: "Sơ cấp" },
            { value: "INTERMEDIATE", label: "Trung cấp" },
            { value: "ADVANCED", label: "Nâng cao" },
          ]}
        />

        <AnimatedSelect
          ariaLabel="Lọc theo thể loại"
          size="sm"
          value={kindFilter}
          onChange={setKindFilter}
          className="w-full sm:w-auto sm:min-w-[148px]"
          options={[
            { value: "", label: "Tất cả thể loại" },
            { value: "SONG", label: "Bài hát" },
            { value: "MOVIE", label: "Phim & Show" },
            { value: "SHADOWING", label: "Shadowing" },
          ]}
        />

        <AnimatedSelect
          ariaLabel="Lọc theo ngôn ngữ"
          size="sm"
          value={langFilter}
          onChange={setLangFilter}
          className="w-full sm:w-auto sm:min-w-[160px]"
          options={[
            { value: "", label: "Tất cả ngôn ngữ" },
            ...SUPPORTED_LANGUAGES.map((l) => ({ value: l, label: l })),
          ]}
        />

        <span className="flex min-h-[38px] items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 px-3 text-xs font-semibold text-slate-600 sm:min-h-0 sm:border-0 sm:bg-transparent sm:px-0 sm:font-normal sm:text-slate-500">
          {filtered.length} tài liệu
        </span>
      </div>

      {/* Danh sách tài liệu học qua 4 bước */}
      <div className="grid gap-5 md:grid-cols-2">
        {filtered.map((item) => {
          const KindIcon =
            item.kind === "SONG"
              ? Music2
              : item.kind === "MOVIE"
              ? Film
              : Mic;
          const all4Done = item.myCompletedSteps.length === 4;

          return (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                      <KindIcon className="h-3 w-3" />
                      {KIND_LABELS[item.kind]}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      {LEVEL_LABELS[item.level]}
                    </span>
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                      {item.language}
                    </span>
                    {item.approvalStatus === "PENDING" && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        Chờ GV duyệt
                      </span>
                    )}
                    {item.approvalStatus === "REJECTED" && (
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                        Đã từ chối
                      </span>
                    )}
                  </div>

                  {(props.isStaff || item.createdById === props.currentUserId) && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Xóa link"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="mt-1 text-xs text-slate-600">
                      {item.description}
                    </p>
                  )}
                  {item.lyricsOrNotes && (
                    <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700 whitespace-pre-line">
                      <strong>Trích lời / Mẫu luyện:</strong>{" "}
                      {item.lyricsOrNotes}
                    </div>
                  )}
                </div>

                <a
                  href={item.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full whitespace-nowrap items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800 sm:w-auto"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Mở đường dẫn học ngay</span>
                </a>

                {/* Checklist 4 bước học */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Checklist 4 bước luyện tập</span>
                    {all4Done && (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Đã xong 4/4 bước
                      </span>
                    )}
                  </div>

                  {STUDY_STEPS.map((st) => {
                    const checked = item.myCompletedSteps.includes(st.num);
                    return (
                      <label
                        key={st.num}
                        className={`flex items-start gap-2 text-xs text-slate-800 ${
                          busyId === item.id
                            ? "opacity-60 cursor-wait"
                            : "cursor-pointer"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={busyId === item.id}
                          onChange={(e) => {
                            if (busyId === item.id) return;
                            const nextSteps = e.target.checked
                              ? Array.from(new Set([...item.myCompletedSteps, st.num]))
                              : item.myCompletedSteps.filter((n) => n !== st.num);
                            void handleSavePractice(
                              item,
                              nextSteps,
                              item.myOwnSentence
                            );
                          }}
                          className="mt-0.5 h-3.5 w-3.5 accent-emerald-600 disabled:cursor-not-allowed"
                        />
                        <span>{st.label}</span>
                      </label>
                    );
                  })}

                  <div className="pt-1 flex gap-2">
                    <input
                      type="text"
                      value={item.myOwnSentence}
                      onChange={(e) => {
                        const val = e.target.value;
                        setItems((prev) =>
                          prev.map((x) =>
                            x.id === item.id ? { ...x, myOwnSentence: val } : x
                          )
                        );
                      }}
                      placeholder={
                        item.language === "Tiếng Anh"
                          ? "Bước 4: Tự đặt 1 câu tiếng Anh (>= 8 ký tự)..."
                          : "Bước 4: Tự đặt 1 câu luyện tập (>= 8 ký tự)..."
                      }
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => {
                        const trimmed = item.myOwnSentence.trim();
                        if (trimmed.length > 0 && trimmed.length < 8) {
                          showToast(
                            item.language === "Tiếng Anh"
                              ? "Bước 4 cần viết một câu tiếng Anh hoàn chỉnh (tối thiểu 8 ký tự)."
                              : "Bước 4 cần viết một câu luyện tập hoàn chỉnh (tối thiểu 8 ký tự).",
                            "warn"
                          );
                          return;
                        }
                        const nextSteps =
                          trimmed.length >= 8
                            ? Array.from(new Set([...item.myCompletedSteps, 4]))
                            : item.myCompletedSteps.filter((n) => n !== 4);
                        void handleSavePractice(
                          item,
                          nextSteps,
                          item.myOwnSentence
                        );
                      }}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Lưu câu
                    </button>
                  </div>

                  {item.quizQuestion &&
                    item.quizOptions &&
                    item.quizOptions.length >= 2 && (
                      <div className="mt-2 rounded-xl border border-indigo-200 bg-white p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-indigo-900">
                            Mini Quiz kiểm tra hiểu bài (+5 Điểm Chăm):
                          </span>
                          {item.myQuizPassed && (
                            <motion.span
                              initial={{ scale: 0.75, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ duration: 0.22, ease: UX_SPRING }}
                              className="inline-flex whitespace-nowrap items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800"
                            >
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              Đã vượt qua
                            </motion.span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-900">
                          {item.quizQuestion}
                        </p>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {item.quizOptions.map((opt, oIdx) => {
                            const selected = quizChoiceById[item.id] === oIdx;
                            return (
                              <label
                                key={oIdx}
                                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                  selected
                                    ? "border-indigo-500 bg-indigo-50 font-semibold text-indigo-950"
                                    : "border-slate-200 bg-slate-50 text-slate-800 hover:bg-white"
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`quiz-${item.id}`}
                                  checked={selected}
                                  onChange={() =>
                                    setQuizChoiceById((prev) => ({
                                      ...prev,
                                      [item.id]: oIdx,
                                    }))
                                  }
                                  className="h-3.5 w-3.5 accent-indigo-700"
                                />
                                <span>
                                  {String.fromCharCode(65 + oIdx)}. {opt}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          disabled={
                            busyId === item.id ||
                            typeof quizChoiceById[item.id] !== "number"
                          }
                          onClick={() =>
                            void handleSavePractice(
                              item,
                              item.myCompletedSteps,
                              item.myOwnSentence,
                              quizChoiceById[item.id]
                            )
                          }
                          className="rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
                        >
                          Kiểm tra đáp án &amp; Nhận điểm
                        </button>
                      </div>
                    )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}

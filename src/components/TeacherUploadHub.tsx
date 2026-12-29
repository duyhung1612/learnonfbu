"use client";

import { useState } from "react";
import {
  Ban,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Presentation,
} from "lucide-react";
import {
  TeacherUploadWizard,
  type ExamUploadDraftSummary,
} from "./TeacherUploadWizard";
import { TeacherLearningResourceUploadForm } from "./TeacherLearningResourceUploadForm";
import type { AudienceClassOption } from "./ExamAudiencePicker";

export type UploadContentType = "EXAM_WORD_PDF" | "PPTX_LECTURE" | "XLSX_PRACTICE";

export function TeacherUploadHub({
  classes,
  resourceClasses,
  existingExamTitles,
  initialDrafts,
  currentUserId,
  initialMode = "EXAM_WORD_PDF",
  initialClassId,
}: {
  classes: AudienceClassOption[];
  resourceClasses: AudienceClassOption[];
  existingExamTitles: string[];
  initialDrafts: ExamUploadDraftSummary[];
  currentUserId: string;
  initialMode?: UploadContentType;
  initialClassId?: string;
}) {
  const [mode, setMode] = useState<UploadContentType>(initialMode);

  const cards: Array<{
    key: UploadContentType;
    testId: string;
    title: string;
    formats: string;
    inputRule: string;
    validExamples: string[];
    blockedFormats: string;
    afterUpload: string;
    icon: React.ReactNode;
    activeCls: string;
    idleCls: string;
    iconActiveCls: string;
    badgeActiveCls: string;
    resultActiveCls: string;
  }> = [
    {
      key: "EXAM_WORD_PDF",
      testId: "upload-kind-exam",
      title: "Bộ câu hỏi Word / PDF",
      formats: "Chỉ nhận .docx, .pdf",
      inputRule:
        "File phải có câu hỏi và đáp án A, B, C, D; đáp án đúng in đậm hoặc gạch chân.",
      validExamples: ["De-thi-TA1.docx", "Bo-cau-hoi.pdf"],
      blockedFormats:
        ".pptx, .xlsx, .csv — báo chuyển sang Bài giảng PowerPoint / Bài thực hành Excel.",
      afterUpload: "Sinh viên vào làm bài, web tự chấm điểm.",
      icon: <FileText className="h-5 w-5" />,
      activeCls:
        "border-blue-600 bg-blue-50/75 text-blue-950 ring-2 ring-blue-200 shadow-sm",
      idleCls:
        "border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50/30",
      iconActiveCls: "bg-blue-700 text-white",
      badgeActiveCls: "bg-blue-700 text-white",
      resultActiveCls: "border-blue-200 bg-white/85 text-blue-950",
    },
    {
      key: "PPTX_LECTURE",
      testId: "upload-kind-pptx",
      title: "Bài giảng PowerPoint",
      formats: "Chỉ nhận .pptx",
      inputRule:
        "File là slide bài giảng, không cần câu hỏi, không cần đáp án.",
      validExamples: ["Bai-giang-Chuong1.pptx"],
      blockedFormats: ".docx, .pdf, .xlsx, .csv, .ppt",
      afterUpload:
        "Sinh viên chỉ xem slide trên web, không làm bài, không tải xuống. GV đặt tên bài, chương/mục, thứ tự, mở/đóng, giới hạn số lần xem và thời lượng mỗi lần xem.",
      icon: <Presentation className="h-5 w-5" />,
      activeCls:
        "border-amber-500 bg-amber-50/80 text-amber-950 ring-2 ring-amber-200 shadow-sm",
      idleCls:
        "border-slate-200 bg-white text-slate-800 hover:border-amber-300 hover:bg-amber-50/30",
      iconActiveCls: "bg-amber-600 text-white",
      badgeActiveCls: "bg-amber-600 text-white",
      resultActiveCls: "border-amber-200 bg-white/85 text-amber-950",
    },
    {
      key: "XLSX_PRACTICE",
      testId: "upload-kind-xlsx",
      title: "Bài thực hành Excel",
      formats: "Chỉ nhận .xlsx",
      inputRule:
        "File là bài thực hành mẫu, không cần câu hỏi, không cần đáp án.",
      validExamples: ["Thuc-hanh-VLOOKUP.xlsx"],
      blockedFormats: ".docx, .pdf, .pptx, .csv, .xls",
      afterUpload:
        "Sinh viên chỉ xem sheet trên web, không làm bài, không tải xuống. GV đặt tên bài, chương/mục, thứ tự, mở/đóng, giới hạn số lần xem và thời lượng mỗi lần xem.",
      icon: <FileSpreadsheet className="h-5 w-5" />,
      activeCls:
        "border-emerald-600 bg-emerald-50/75 text-emerald-950 ring-2 ring-emerald-200 shadow-sm",
      idleCls:
        "border-slate-200 bg-white text-slate-800 hover:border-emerald-300 hover:bg-emerald-50/30",
      iconActiveCls: "bg-emerald-700 text-white",
      badgeActiveCls: "bg-emerald-700 text-white",
      resultActiveCls: "border-emerald-200 bg-white/85 text-emerald-950",
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Chọn loại nội dung muốn tải lên
          </div>
          <div className="text-[11px] text-slate-500">
            Bấm vào 1 thẻ để mở đúng biểu mẫu tải lên tương ứng
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {cards.map((card) => {
            const active = mode === card.key;
            return (
              <button
                key={card.key}
                type="button"
                data-testid={card.testId}
                aria-pressed={active}
                onClick={() => setMode(card.key)}
                className={`flex h-full min-w-0 flex-col rounded-2xl border p-4 text-left transition ${
                  active ? card.activeCls : card.idleCls
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-md bg-slate-900/5 px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-slate-700">
                      {card.formats}
                    </span>
                    {active ? (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${card.badgeActiveCls}`}
                      >
                        Đang chọn
                      </span>
                    ) : (
                      <span className="h-[18px]" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        active
                          ? card.iconActiveCls
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {card.icon}
                    </div>
                    <div className="min-w-0 text-sm font-bold leading-snug text-slate-900">
                      {card.title}
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 flex-1 space-y-2.5 text-xs leading-relaxed text-slate-700">
                  <div>
                    <div className="font-semibold text-slate-900">
                      Dữ liệu đầu vào
                    </div>
                    <p className="mt-0.5">{card.inputRule}</p>
                  </div>

                  <div>
                    <div className="flex items-center gap-1 font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>Ví dụ file đúng</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {card.validExamples.map((example) => (
                        <span
                          key={example}
                          className="max-w-full break-all rounded-md border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-900"
                        >
                          {example}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center gap-1 font-semibold text-rose-800">
                      <Ban className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                      <span>File sai bị chặn</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-rose-900/90">
                      {card.blockedFormats}
                    </p>
                  </div>
                </div>

                <div
                  className={`mt-3.5 rounded-xl border p-2.5 text-[11px] leading-snug ${
                    active
                      ? card.resultActiveCls
                      : "border-slate-200/80 bg-slate-50/90 text-slate-700"
                  }`}
                >
                  <div className="flex items-center gap-1 font-bold text-slate-900">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                    <span>Sau khi đăng</span>
                  </div>
                  <p className="mt-1">{card.afterUpload}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {mode === "EXAM_WORD_PDF" ? (
        <TeacherUploadWizard
          classes={classes}
          lazyLoadStudents={true}
          existingExamTitles={existingExamTitles}
          initialDrafts={initialDrafts}
          currentUserId={currentUserId}
        />
      ) : (
        <TeacherLearningResourceUploadForm
          key={mode}
          kind={mode}
          classes={resourceClasses}
          defaultClassId={initialClassId}
        />
      )}
    </div>
  );
}

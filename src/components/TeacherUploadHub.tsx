"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText, Presentation } from "lucide-react";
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
    desc: string;
    icon: React.ReactNode;
    activeCls: string;
    idleCls: string;
  }> = [
    {
      key: "EXAM_WORD_PDF",
      testId: "upload-kind-exam",
      title: "Bộ câu hỏi Word / PDF",
      formats: ".docx · .pdf",
      desc: "Chỉ dùng tạo đề kiểm tra / ôn tập cho học sinh làm bài.",
      icon: <FileText className="h-5 w-5" />,
      activeCls:
        "border-blue-600 bg-blue-50/90 text-blue-950 ring-2 ring-blue-200 shadow-sm",
      idleCls:
        "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/40",
    },
    {
      key: "PPTX_LECTURE",
      testId: "upload-kind-pptx",
      title: "Bài giảng PowerPoint",
      formats: ".pptx",
      desc: "Học sinh xem từng slide trên web, không phải câu hỏi.",
      icon: <Presentation className="h-5 w-5" />,
      activeCls:
        "border-amber-500 bg-amber-50/90 text-amber-950 ring-2 ring-amber-200 shadow-sm",
      idleCls:
        "border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50/40",
    },
    {
      key: "XLSX_PRACTICE",
      testId: "upload-kind-xlsx",
      title: "Bài thực hành Excel",
      formats: ".xlsx",
      desc: "Học sinh xem bảng tính mẫu trên web, không phải câu hỏi.",
      icon: <FileSpreadsheet className="h-5 w-5" />,
      activeCls:
        "border-emerald-600 bg-emerald-50/90 text-emerald-950 ring-2 ring-emerald-200 shadow-sm",
      idleCls:
        "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40",
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
          Chọn loại nội dung muốn tải lên
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {cards.map((card) => {
            const active = mode === card.key;
            return (
              <button
                key={card.key}
                type="button"
                data-testid={card.testId}
                aria-pressed={active}
                onClick={() => setMode(card.key)}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                  active ? card.activeCls : card.idleCls
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    active
                      ? card.key === "EXAM_WORD_PDF"
                        ? "bg-blue-700 text-white"
                        : card.key === "PPTX_LECTURE"
                        ? "bg-amber-600 text-white"
                        : "bg-emerald-700 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {card.icon}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold">{card.title}</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] font-semibold opacity-80">
                    {card.formats}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug opacity-80">
                    {card.desc}
                  </p>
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

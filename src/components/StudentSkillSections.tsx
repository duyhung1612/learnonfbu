"use client";

import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Headphones,
  Layers,
  Link2,
  ListChecks,
  PenLine,
} from "lucide-react";
import type { NormalizedStudentExamItem } from "@/lib/student-exams-data";

export const SKILL_GROUPS = [
  {
    key: "MULTIPLE_CHOICE",
    label: "Trắc nghiệm",
    icon: ListChecks,
    tone: "border-blue-200 bg-blue-50/60",
    title: "text-blue-800",
  },
  {
    key: "READING",
    label: "Bài đọc",
    icon: BookOpen,
    tone: "border-emerald-200 bg-emerald-50/60",
    title: "text-emerald-800",
  },
  {
    key: "ESSAY",
    label: "Tự luận",
    icon: PenLine,
    tone: "border-violet-200 bg-violet-50/60",
    title: "text-violet-800",
  },
  {
    key: "LISTENING",
    label: "Bài nghe",
    icon: Headphones,
    tone: "border-amber-200 bg-amber-50/60",
    title: "text-amber-800",
  },
  {
    key: "MATCHING",
    label: "Nối cặp",
    icon: Link2,
    tone: "border-cyan-200 bg-cyan-50/60",
    title: "text-cyan-800",
  },
  {
    key: "MIXED",
    label: "Bài tổng hợp",
    icon: Layers,
    tone: "border-slate-200 bg-slate-50",
    title: "text-slate-800",
  },
] as const;

export function examSkillKey(exam: NormalizedStudentExamItem): string {
  const types = exam.sectionTypes ?? [];
  if (types.length === 1) return types[0];
  return "MIXED";
}

function resolveGridColumnsClass(groupCount: number): string {
  if (groupCount <= 1) return "grid gap-3 grid-cols-1";
  if (groupCount === 2) return "grid gap-3 sm:grid-cols-2";
  if (groupCount === 3) return "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
  return "grid gap-3 sm:grid-cols-2 lg:grid-cols-4";
}

export function StudentSkillSections({
  exams,
  showClassTag = false,
}: {
  exams: NormalizedStudentExamItem[];
  showClassTag?: boolean;
}) {
  const skillGroups = SKILL_GROUPS.map((g) => ({
    ...g,
    exams: exams.filter((ex) => examSkillKey(ex) === g.key),
  })).filter((g) => g.exams.length > 0);

  if (skillGroups.length === 0) return null;

  return (
    <div className="space-y-2.5" data-testid="student-skill-sections">
      <div className="text-sm font-extrabold text-slate-900">
        Các phần ôn tập
      </div>
      <div className={resolveGridColumnsClass(skillGroups.length)}>
        {skillGroups.map((g) => {
          const Icon = g.icon;
          return (
            <div
              key={g.key}
              className={`min-w-0 rounded-xl border p-3.5 ${g.tone}`}
            >
              <div
                className={`flex items-center justify-between gap-2 text-sm font-extrabold ${g.title}`}
              >
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="leading-tight break-words">{g.label}</span>
                </span>
                <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                  {g.exams.length} bài
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {g.exams.map((ex) => {
                  const clsTag =
                    showClassTag && ex.classLabels[0]?.code
                      ? ex.classLabels[0].code
                      : null;
                  return (
                    <Link
                      key={ex.id}
                      href={`/student/exams/${ex.id}`}
                      title={
                        clsTag ? `${clsTag} — ${ex.title}` : ex.title
                      }
                      className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-white bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 shadow-xs transition hover:border-blue-300 hover:text-blue-700"
                    >
                      {ex.submittedCount > 0 && (
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                      )}
                      {clsTag && (
                        <span className="shrink-0 rounded bg-slate-100 px-1 py-0.2 text-[10px] font-bold text-slate-600">
                          {clsTag}
                        </span>
                      )}
                      <span className="min-w-0 break-words leading-snug text-left">{ex.title}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

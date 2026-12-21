"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Crown, Globe, RotateCcw, Sprout } from "lucide-react";
import type { QuestionKind } from "@/lib/parsers/types";
import type {
  NormalizedStudentExamItem,
  StudentEnrolledClassInfo,
} from "@/lib/student-exams-data";
import { toSkillNavExamSummary } from "@/lib/student-skill-nav";
import { PageFadeIn } from "./MotionPrimitives";
import { StudentExamsCatalogClient } from "./StudentExamsCatalogClient";
import { StudentPinnedSkillBar } from "./StudentPinnedSkillBar";

const SUPPORTED_LANG_LIST = ["Tiếng Anh", "Tiếng Hàn", "Tiếng Trung", "Khác"] as const;

export function StudentHomeClient({
  classes,
  exams,
  topContent,
  belowFilterContent,
  initialLang = "",
  dueReviewCount = 0,
}: {
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
  topContent: React.ReactNode;
  belowFilterContent?: React.ReactNode;
  initialLang?: string;
  dueReviewCount?: number;
}) {
  const [selectedClassId, setSelectedClassId] = useState<string>("ALL");
  const [selectedLang, setSelectedLang] = useState<string>(initialLang);
  const [skillFilter, setSkillFilter] = useState<QuestionKind | null>(null);
  const [unitFilter, setUnitFilter] = useState<string | null>(null);

  const navExams = useMemo(
    () => exams.map(toSkillNavExamSummary),
    [exams]
  );

  const classOptions = useMemo(
    () =>
      classes.map((c) => ({
        classId: c.classId,
        code: c.code,
        name: c.name,
      })),
    [classes]
  );

  const scopedExams = useMemo(() => {
    let list = exams;
    if (selectedLang) {
      list = list.filter(
        (ex) => ex.language === selectedLang || ex.subject === selectedLang
      );
    }
    if (classes.length > 1 && selectedClassId !== "ALL") {
      list = list.filter(
        (ex) =>
          ex.assignedClassIds.includes(selectedClassId) ||
          ex.assignedClassIds.length === 0
      );
    }
    return list;
  }, [classes.length, exams, selectedClassId, selectedLang]);

  function handleSelectLang(nextLang: string) {
    setSelectedLang(nextLang);
    setSkillFilter(null);
    setUnitFilter(null);
    if (typeof window !== "undefined") {
      const nextUrl = nextLang
        ? `/student?lang=${encodeURIComponent(nextLang)}`
        : "/student";
      window.history.replaceState(null, "", nextUrl);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      <PageFadeIn className="space-y-4 sm:space-y-5">
        {exams.length > 0 && (
          <StudentPinnedSkillBar
            exams={navExams}
            activeSkillKey={skillFilter}
            activeUnitKey={unitFilter}
            classes={classOptions}
            selectedClassId={selectedClassId}
            onSelectClassId={(cid) => {
              setSelectedClassId(cid);
              setSkillFilter(null);
              setUnitFilter(null);
            }}
            onSelectSkillFilter={(skill) => setSkillFilter(skill)}
            onSelectUnitFilter={(unitKey) => setUnitFilter(unitKey)}
          />
        )}

        {topContent}

        {/* Lối tắt tính năng học tập + Lọc theo ngôn ngữ (lọc tức thì phía client, không tải lại SSR/chunk) */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-xs sm:px-4 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <div className="grid w-full grid-cols-3 gap-2 lg:flex lg:w-auto lg:items-center lg:gap-2">
            <Link
              href="/student/progress"
              className="flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200/80 bg-emerald-50 px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight text-emerald-800 transition hover:bg-emerald-100 sm:min-h-[36px] sm:flex-row sm:gap-1.5 sm:text-xs lg:h-9 lg:w-auto lg:px-3"
            >
              <Sprout className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span>Cây Tri Thức</span>
            </Link>
            <Link
              href="/student/review"
              className="flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-amber-200/80 bg-amber-50 px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight text-amber-800 transition hover:bg-amber-100 sm:min-h-[36px] sm:flex-row sm:gap-1.5 sm:text-xs lg:h-9 lg:w-auto lg:px-3"
            >
              <RotateCcw className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span className="sm:hidden">Ôn tập ({dueReviewCount})</span>
              <span className="hidden sm:inline">
                Ôn tập hôm nay ({dueReviewCount})
              </span>
            </Link>
            <Link
              href="/leaderboard"
              className="flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-blue-200/80 bg-blue-50 px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight text-blue-800 transition hover:bg-blue-100 sm:min-h-[36px] sm:flex-row sm:gap-1.5 sm:text-xs lg:h-9 lg:w-auto lg:px-3"
            >
              <Crown className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span className="sm:hidden">Phong Thần</span>
              <span className="hidden sm:inline">Bảng Phong Thần</span>
            </Link>
          </div>

          <div className="w-full border-t border-slate-100 pt-2.5 lg:w-auto lg:border-t-0 lg:border-l lg:border-slate-200 lg:pl-4 lg:pt-0">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between lg:justify-end lg:gap-2.5">
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-500">
                <Globe className="h-3.5 w-3.5 text-slate-400" />
                <span>Ngôn ngữ:</span>
              </span>
              <div className="grid grid-cols-3 gap-1.5 sm:inline-flex sm:flex-wrap sm:items-center sm:gap-1 sm:rounded-xl sm:bg-slate-100 sm:p-1">
                <button
                  type="button"
                  onClick={() => handleSelectLang("")}
                  className={`inline-flex min-h-[32px] items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1 text-center text-xs font-semibold transition sm:min-h-[28px] ${
                    !selectedLang
                      ? "bg-blue-700 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 sm:bg-transparent sm:hover:bg-slate-200"
                  }`}
                >
                  Tất cả
                </button>
                {SUPPORTED_LANG_LIST.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleSelectLang(lang)}
                    className={`inline-flex min-h-[32px] items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1 text-center text-xs font-semibold transition sm:min-h-[28px] ${
                      selectedLang === lang
                        ? "bg-blue-700 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 sm:bg-transparent sm:hover:bg-slate-200"
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {belowFilterContent}

        <StudentExamsCatalogClient
          exams={scopedExams}
          skillFilter={skillFilter}
          onClearSkillFilter={() => setSkillFilter(null)}
          unitFilter={unitFilter}
          onClearUnitFilter={() => setUnitFilter(null)}
          activeLanguageLabel={selectedLang || null}
          onClearLanguageFilter={() => handleSelectLang("")}
        />
      </PageFadeIn>
    </main>
  );
}

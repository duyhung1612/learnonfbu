"use client";

import { useMemo, useState } from "react";
import type { QuestionKind } from "@/lib/parsers/types";
import type {
  NormalizedStudentExamItem,
  StudentEnrolledClassInfo,
} from "@/lib/student-exams-data";
import { toSkillNavExamSummary } from "@/lib/student-skill-nav";
import { PageFadeIn } from "./MotionPrimitives";
import { StudentExamsCatalogClient } from "./StudentExamsCatalogClient";
import { StudentPinnedSkillBar } from "./StudentPinnedSkillBar";

export function StudentHomeClient({
  classes,
  exams,
  topContent,
}: {
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
  topContent: React.ReactNode;
}) {
  const [selectedClassId, setSelectedClassId] = useState<string>("ALL");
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
    if (classes.length <= 1 || selectedClassId === "ALL") {
      return exams;
    }
    return exams.filter(
      (ex) =>
        ex.assignedClassIds.includes(selectedClassId) ||
        ex.assignedClassIds.length === 0
    );
  }, [classes.length, exams, selectedClassId]);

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

        <StudentExamsCatalogClient
          exams={scopedExams}
          skillFilter={skillFilter}
          onClearSkillFilter={() => setSkillFilter(null)}
          unitFilter={unitFilter}
          onClearUnitFilter={() => setUnitFilter(null)}
        />
      </PageFadeIn>
    </main>
  );
}

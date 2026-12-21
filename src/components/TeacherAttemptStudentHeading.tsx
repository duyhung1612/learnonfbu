"use client";

import { maskDisplayName, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { StudentNickname } from "./StudentNickname";

export function TeacherAttemptStudentHeading({
  studentFullName,
  studentUsername,
  studentNickname,
  examTitle,
  attemptNumber,
  classCodes,
}: {
  studentFullName: string;
  studentUsername: string;
  studentNickname?: string | null;
  examTitle: string;
  attemptNumber: number;
  classCodes: string[];
}) {
  const { masked } = useAdminPiiMask({ defaultMasked: true });
  const displayName = masked
    ? maskDisplayName(studentFullName)
    : studentFullName;
  const displayUsername = masked
    ? maskStudentCode(studentUsername)
    : studentUsername;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="text-2xl font-bold text-slate-900">
          Chi tiết bài làm: {displayName} ({displayUsername})
        </h1>
        {studentNickname && (
          <StudentNickname nickname={studentNickname} staffMode />
        )}
        <AdminPiiMaskToggle defaultMasked />
      </div>
      <p className="text-sm text-slate-600">
        Bài: <strong>{examTitle}</strong> · Lần thứ {attemptNumber} · Lớp:{" "}
        {classCodes.join(", ") || "—"}
      </p>
    </div>
  );
}

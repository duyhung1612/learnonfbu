"use client";

import { useState } from "react";
import { UserStatus } from "@prisma/client";
import { AlertCircle, CheckCircle2, Lock, Unlock } from "lucide-react";
import { ClassCheckboxGroup } from "./ClassCheckboxGroup";
import { InlineStudentOrderCell } from "./InlineStudentOrderCell";
import { PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";
import { withDisplayOrders } from "@/lib/student-order";

export interface TeacherStudentRow {
  id: string;
  fullName: string;
  username: string;
  status: UserStatus;
  studentOrder: number | null;
}

export interface TeacherClassStudents {
  id: string;
  code: string;
  name: string;
  teacherId: string | null;
  maxCapacity: number;
  isOpen: boolean;
  teacher: { fullName: string; username: string } | null;
  students: TeacherStudentRow[];
}

const STATUS_META: Record<UserStatus, { label: string; badgeClass: string }> = {
  ACTIVE: {
    label: "Hoạt động",
    badgeClass: "bg-emerald-100 text-emerald-800",
  },
  PENDING: {
    label: "Chờ duyệt",
    badgeClass: "bg-amber-100 text-amber-800",
  },
  LOCKED: {
    label: "Đã khóa",
    badgeClass: "bg-red-100 text-red-800",
  },
};

export function TeacherStudentsClient(props: {
  initialClasses: TeacherClassStudents[];
  initialSelectedClassIds: string[];
  currentUserId: string;
  isAdmin: boolean;
}) {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<TeacherClassStudents[]>(props.initialClasses);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(
    props.initialSelectedClassIds
  );
  const [busyAction, setBusyAction] = useState<{
    studentId: string;
    status: UserStatus;
  } | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  async function handleStatusChange(
    student: TeacherStudentRow,
    nextStatus: "ACTIVE" | "LOCKED"
  ) {
    if (busyAction?.studentId === student.id) return;
    setBanner(null);
    setBusyAction({ studentId: student.id, status: nextStatus });

    try {
      const res = await fetch(`/api/teacher/students/${student.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();

      if (!res.ok) {
        const errText = data.error || "Không thể cập nhật trạng thái tài khoản.";
        setBanner({
          type: "err",
          text: errText,
        });
        showToast(errText, "err");
        return;
      }

      const updatedStatus = data.student.status as UserStatus;
      setClasses((prev) =>
        prev.map((cls) => ({
          ...cls,
          students: cls.students.map((st) =>
            st.id === student.id ? { ...st, status: updatedStatus } : st
          ),
        }))
      );

      const okText =
        data.message ||
        (updatedStatus === "LOCKED"
          ? `Đã khóa tài khoản ${student.username}.`
          : `Đã mở khóa tài khoản ${student.username}.`);
      setBanner({
        type: "ok",
        text: okText,
      });
      showToast(okText, "ok");
    } catch {
      const errText = "Lỗi kết nối máy chủ. Vui lòng thử lại.";
      setBanner({
        type: "err",
        text: errText,
      });
      showToast(errText, "err");
    } finally {
      setBusyAction(null);
    }
  }

  const visibleClasses = classes.filter((cls) =>
    selectedClassIds.includes(cls.id)
  );

  return (
    <PageFadeIn className="space-y-6">
      {classes.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <ClassCheckboxGroup
            label="Lọc theo lớp học phần (có thể chọn nhiều lớp cùng lúc)"
            classes={classes.map((cls) => ({
              id: cls.id,
              code: cls.code,
              name: cls.name,
              studentCount: cls.students.length,
              maxCapacity: cls.maxCapacity,
              isOpen: cls.isOpen,
            }))}
            selectedClassIds={selectedClassIds}
            onChange={setSelectedClassIds}
          />
        </section>
      )}

      {banner && (
        <div
          role={banner.type === "err" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {classes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Chưa có lớp học nào.
        </div>
      ) : visibleClasses.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Vui lòng tích chọn ít nhất một lớp học phần bên trên để xem danh sách học sinh.
        </div>
      ) : (
        visibleClasses.map((cls) => {
          const canManageClass =
            props.isAdmin ||
            cls.teacherId === props.currentUserId ||
            cls.teacherId === null;

          return (
            <section
              key={cls.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {cls.code} — {cls.name}
                  </h2>
                  <div className="text-xs text-slate-500">
                    Phụ trách:{" "}
                    {cls.teacher
                      ? `${cls.teacher.fullName} (${cls.teacher.username})`
                      : "Chưa gán"}
                  </div>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                  {cls.students.length} / {cls.maxCapacity} học sinh
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">STT</th>
                      <th className="py-2 pr-4">MSSV</th>
                      <th className="py-2 pr-4">Họ và tên</th>
                      <th className="py-2 pr-4">Lớp</th>
                      <th className="py-2 pr-4">Trạng thái tài khoản</th>
                      <th className="py-2 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cls.students.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-4 text-center text-xs text-slate-500"
                        >
                          Lớp chưa có học sinh.
                        </td>
                      </tr>
                    ) : (
                      withDisplayOrders(cls.students).map((st, idx) => {
                        const statusInfo = STATUS_META[st.status];
                        const isBusy = busyAction?.studentId === st.id;

                        return (
                          <StaggerRow
                            key={st.id}
                            index={idx}
                            className="transition-colors duration-150 hover:bg-blue-50/40"
                          >
                            <td className="py-2.5 pr-4 text-xs">
                              <InlineStudentOrderCell
                                classId={cls.id}
                                studentId={st.id}
                                studentOrder={st.studentOrder}
                                displayOrder={st.displayOrder}
                                maxCapacity={cls.maxCapacity}
                                canEdit={canManageClass}
                                onSaved={(newOrder, message) => {
                                  setClasses((prev) =>
                                    prev.map((item) =>
                                      item.id === cls.id
                                        ? {
                                            ...item,
                                            students: item.students.map((s) =>
                                              s.id === st.id
                                                ? { ...s, studentOrder: newOrder }
                                                : s
                                            ),
                                          }
                                        : item
                                    )
                                  );
                                  setBanner({ type: "ok", text: message });
                                  showToast(message, "ok");
                                }}
                                onError={(errText) => {
                                  setBanner({ type: "err", text: errText });
                                  showToast(errText, "err");
                                }}
                              />
                            </td>
                            <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-900">
                              {st.username}
                            </td>
                            <td className="py-2.5 pr-4 text-sm text-slate-800">
                              {st.fullName}
                            </td>
                            <td className="py-2.5 pr-4 text-xs text-slate-600">
                              {cls.code}
                            </td>
                            <td className="py-2.5 pr-4 text-xs font-semibold">
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 ${statusInfo.badgeClass}`}
                              >
                                {statusInfo.label}
                              </span>
                            </td>
                            <td className="py-2.5 text-right">
                              {!canManageClass ? (
                                <span className="text-xs text-slate-400">
                                  Chỉ GV phụ trách
                                </span>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  {st.status !== "ACTIVE" && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        handleStatusChange(st, "ACTIVE")
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-50 active:scale-[0.97] disabled:opacity-50"
                                    >
                                      <Unlock className="h-3.5 w-3.5" />
                                      <span>
                                        {isBusy && busyAction.status === "ACTIVE"
                                          ? "Đang xử lý..."
                                          : "Mở khóa"}
                                      </span>
                                    </button>
                                  )}

                                  {st.status !== "LOCKED" && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        handleStatusChange(st, "LOCKED")
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50 active:scale-[0.97] disabled:opacity-50"
                                    >
                                      <Lock className="h-3.5 w-3.5" />
                                      <span>
                                        {isBusy && busyAction.status === "LOCKED"
                                          ? "Đang xử lý..."
                                          : "Khóa"}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </StaggerRow>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })
      )}
    </PageFadeIn>
  );
}

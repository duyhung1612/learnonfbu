"use client";

import { useState } from "react";
import { Search, Users } from "lucide-react";

export interface AudienceClassOption {
  id: string;
  code: string;
  name: string;
  studentCount: number;
}

export interface AudienceStudentOption {
  id: string;
  fullName: string;
  username: string;
}

export function ExamAudiencePicker(props: {
  classes: AudienceClassOption[];
  allStudents: AudienceStudentOption[];
  selectedClassIds: string[];
  selectedStudentIds: string[];
  onClassesChange: (ids: string[]) => void;
  onStudentsChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const [showStudents, setShowStudents] = useState(
    props.selectedStudentIds.length > 0
  );
  const [search, setSearch] = useState("");

  const filteredStudents = props.allStudents.filter((s) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      s.username.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-2">
          Chọn lớp được phép làm bài *
        </label>
        {props.classes.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Chưa có lớp học nào trong hệ thống. Bạn vẫn có thể chọn từng học sinh
            cụ thể bên dưới hoặc nhờ Admin tạo lớp.
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {props.classes.map((cls) => {
              const checked = props.selectedClassIds.includes(cls.id);
              return (
                <label
                  key={cls.id}
                  className={`flex items-center gap-2.5 rounded-xl border p-3 text-xs cursor-pointer ${
                    checked
                      ? "border-blue-600 bg-blue-50 text-blue-900"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={props.disabled}
                    checked={checked}
                    onChange={(e) => {
                      props.onClassesChange(
                        e.target.checked
                          ? [...props.selectedClassIds, cls.id]
                          : props.selectedClassIds.filter((id) => id !== cls.id)
                      );
                    }}
                    className="h-4 w-4 accent-blue-700"
                  />
                  <div>
                    <div className="font-bold">{cls.code}</div>
                    <div className="text-[11px] text-slate-500">
                      {cls.name} ({cls.studentCount} HS)
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowStudents((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
          >
            <Users className="h-3.5 w-3.5" />
            <span>
              {showStudents ? "Ẩn" : "Mở"} chọn danh sách học sinh cụ thể (đã chọn{" "}
              {props.selectedStudentIds.length} HS)
            </span>
          </button>
        </div>

        {showStudents && (
          <div className="mt-3 space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm MSSV hoặc họ tên học sinh..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-blue-600"
              />
            </div>

            <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-500">
                  Không tìm thấy học sinh phù hợp.
                </div>
              ) : (
                filteredStudents.map((st) => {
                  const checked = props.selectedStudentIds.includes(st.id);
                  return (
                    <label
                      key={st.id}
                      className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        disabled={props.disabled}
                        checked={checked}
                        onChange={(e) => {
                          props.onStudentsChange(
                            e.target.checked
                              ? [...props.selectedStudentIds, st.id]
                              : props.selectedStudentIds.filter(
                                  (id) => id !== st.id
                                )
                          );
                        }}
                        className="h-4 w-4 accent-blue-700"
                      />
                      <span className="font-mono font-semibold text-slate-800">
                        {st.username}
                      </span>
                      <span className="text-slate-700">{st.fullName}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

export interface ClassCheckboxOption {
  id: string;
  code: string;
  name: string;
  studentCount: number;
  maxCapacity?: number;
  isOpen?: boolean;
}

export function ClassCheckboxGroup(props: {
  label: string;
  classes: ClassCheckboxOption[];
  selectedClassIds: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  emptyText?: string;
}) {
  const allSelected =
    props.classes.length > 0 &&
    props.classes.every((c) => props.selectedClassIds.includes(c.id));

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-slate-700">
          {props.label}
        </label>
        {props.classes.length > 1 && !props.disabled && (
          <button
            type="button"
            onClick={() =>
              props.onChange(
                allSelected ? [] : props.classes.map((c) => c.id)
              )
            }
            className="text-xs font-semibold text-blue-700 hover:underline"
          >
            {allSelected ? "Bỏ chọn tất cả" : "Chọn tất cả lớp"}
          </button>
        )}
      </div>

      {props.classes.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {props.emptyText || "Chưa có lớp học phần nào trong hệ thống."}
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-3">
          {props.classes.map((cls) => {
            const checked = props.selectedClassIds.includes(cls.id);
            const countText =
              cls.maxCapacity !== undefined
                ? `${cls.studentCount}/${cls.maxCapacity} HS`
                : `${cls.studentCount} HS`;

            return (
              <label
                key={cls.id}
                className={`flex items-center gap-2.5 rounded-xl border p-3 text-xs cursor-pointer transition-colors ${
                  checked
                    ? "border-blue-600 bg-blue-50 text-blue-900"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={props.disabled}
                  checked={checked}
                  onChange={(e) => {
                    props.onChange(
                      e.target.checked
                        ? Array.from(new Set([...props.selectedClassIds, cls.id]))
                        : props.selectedClassIds.filter((id) => id !== cls.id)
                    );
                  }}
                  className="h-4 w-4 accent-blue-700"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold">
                    <span>{cls.code}</span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                        checked
                          ? "bg-blue-100 text-blue-800"
                          : "bg-slate-200/80 text-slate-700"
                      }`}
                    >
                      {countText}
                    </span>
                    {cls.isOpen === false && (
                      <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        Đóng
                      </span>
                    )}
                  </div>
                  <div
                    title={cls.name}
                    className="truncate text-[11px] text-slate-500"
                  >
                    {cls.name}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

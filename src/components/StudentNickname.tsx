"use client";

import {
  getNicknameColorMeta,
  getNicknameIconEmoji,
  resolveEffectiveNicknameStyle,
} from "@/lib/nickname";

/**
 * Hiển thị biệt danh sinh viên (tối đa 20 ký tự):
 * - Sinh viên thường: chữ gọn sạch, không tràn.
 * - Sinh viên Premium: màu chữ theo lựa chọn, hiệu ứng lấp lánh nhẹ và biểu tượng nhỏ cạnh biệt danh.
 * - Khi `staffMode={true}` (giảng viên/Admin): luôn hiện nhãn "Biệt danh: ..." rõ ràng để tránh mạo danh.
 */
export function StudentNickname({
  nickname,
  nicknameColor,
  nicknameSparkle,
  nicknameIcon,
  isPremium = false,
  staffMode = false,
  prefix,
  compact = false,
  className = "",
}: {
  nickname: string | null | undefined;
  nicknameColor?: string | null;
  nicknameSparkle?: boolean | null;
  nicknameIcon?: string | null;
  isPremium?: boolean;
  staffMode?: boolean;
  prefix?: string;
  compact?: boolean;
  className?: string;
}) {
  const style = resolveEffectiveNicknameStyle({
    nickname,
    nicknameColor,
    nicknameSparkle,
    nicknameIcon,
    isPremium,
  });

  if (!style.nickname) return null;

  const colorMeta = getNicknameColorMeta(style.color);
  const iconEmoji = getNicknameIconEmoji(style.icon);
  const sparkleClass = isPremium && style.sparkle ? "fbu-nick-sparkle" : "";
  const labelPrefix = prefix ?? (staffMode ? "Biệt danh: " : "");

  return (
    <span
      data-testid="student-nickname"
      title={staffMode ? `Biệt danh: ${style.nickname}` : style.nickname}
      className={`inline-flex max-w-full min-w-0 items-center gap-0.5 rounded-full border align-middle leading-tight ${
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
      } ${
        isPremium
          ? "border-amber-300/90 bg-amber-50/90"
          : "border-slate-200 bg-slate-100/90"
      } ${className}`}
    >
      {labelPrefix && (
        <span className="shrink-0 font-medium text-slate-500">{labelPrefix}</span>
      )}
      {iconEmoji && (
        <span aria-hidden="true" className="shrink-0 text-[0.95em] leading-none">
          {iconEmoji}
        </span>
      )}
      <span
        className={`min-w-0 truncate font-bold ${
          isPremium ? colorMeta.textClass : "text-slate-700"
        } ${sparkleClass}`}
      >
        {style.nickname}
      </span>
    </span>
  );
}


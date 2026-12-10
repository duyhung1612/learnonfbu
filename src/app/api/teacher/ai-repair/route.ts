import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApi } from "@/lib/auth/api-guard";
import { repairSectionSnippet } from "@/lib/parsers/ai-section-repair";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const repairSchema = z.object({
  rawText: z
    .string()
    .trim()
    .min(1, "Vui lòng dán nội dung văn bản cần AI xử lý định dạng.")
    .max(25000, "Đoạn văn bản quá dài (tối đa 25.000 ký tự)."),
  targetType: z.enum(["MULTIPLE_CHOICE", "READING", "LISTENING", "ESSAY", "MATCHING"]),
  defaultEssaySubtype: z
    .enum(["EN_TO_VI", "VI_TO_EN", "SENTENCE_REWRITE"])
    .optional(),
  startIndex: z.number().int().min(1).max(500).optional(),
});

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const [burst, hourlyQuota] = await Promise.all([
    consumeDistributedRateLimit({
      key: `ai_repair:${guard.user.id}`,
      maxRequests: 25,
      windowMs: 60_000,
    }),
    consumeDistributedRateLimit({
      key: `gemini_quota_hourly:${guard.user.id}`,
      maxRequests: 80,
      windowMs: 3_600_000,
    }),
  ]);
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi yêu cầu AI sửa định dạng quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }
  if (!hourlyQuota.allowed) {
    return burstRateLimitResponse(
      "Bạn đã dùng hết hạn mức sửa định dạng AI trong giờ này. Vui lòng thử lại sau.",
      hourlyQuota.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = repairSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Dữ liệu gửi sang AI sửa định dạng không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const res = await repairSectionSnippet({
    rawText: parsed.data.rawText,
    targetType: parsed.data.targetType,
    defaultEssaySubtype: parsed.data.defaultEssaySubtype,
    startIndex: parsed.data.startIndex,
  });

  return NextResponse.json(res);
}

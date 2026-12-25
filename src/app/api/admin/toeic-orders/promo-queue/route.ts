import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApi } from "@/lib/auth/api-guard";
import {
  enqueueToeicPromoRecipients,
  getToeicPromoQueueStats,
  processToeicPromoQueueBatch,
  setToeicPromoAutoState,
} from "@/lib/email";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const promoQueueActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("enqueue"),
    recipients: z
      .array(
        z.object({
          email: z.string().trim().min(3).max(160),
          userId: z.string().trim().max(80).nullable().optional(),
        })
      )
      .min(1, "Danh sách trống.")
      .max(500, "Tối đa 500 email mỗi lần nạp."),
  }),
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("run_now") }),
]);

export async function GET() {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const stats = await getToeicPromoQueueStats();
  return NextResponse.json(stats, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = promoQueueActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Yêu cầu không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.action === "enqueue") {
    const enqueueResult = await enqueueToeicPromoRecipients(d.recipients);
    const stats = await getToeicPromoQueueStats();
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "TOEIC_PROMO_QUEUE_ENQUEUE",
      detail: `Nạp hàng đợi gửi ngầm TOEIC: thêm ${enqueueResult.enqueued}, trùng ${enqueueResult.skippedDuplicate}, sai định dạng ${enqueueResult.skippedInvalid}.`,
      ...extractClientIpInfo(request),
    });
    return NextResponse.json({
      ok: true,
      enqueueResult,
      stats,
      message: `Đã thêm ${enqueueResult.enqueued} email vào hàng đợi gửi ngầm (bỏ qua ${enqueueResult.skippedDuplicate} trùng, ${enqueueResult.skippedInvalid} sai đuôi).`,
    });
  }

  if (d.action === "pause") {
    await setToeicPromoAutoState({
      enabled: false,
      reason: "Admin tạm dừng thủ công.",
    });
    const stats = await getToeicPromoQueueStats();
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "TOEIC_PROMO_QUEUE_CONTROL",
      detail: "Admin tạm dừng gửi ngầm quảng bá TOEIC.",
      ...extractClientIpInfo(request),
    });
    return NextResponse.json({
      ok: true,
      stats,
      message: "Đã tạm dừng gửi ngầm quảng bá TOEIC.",
    });
  }

  if (d.action === "resume") {
    await setToeicPromoAutoState({ enabled: true, reason: null });
    const stats = await getToeicPromoQueueStats();
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "TOEIC_PROMO_QUEUE_CONTROL",
      detail: "Admin bật chạy lại gửi ngầm quảng bá TOEIC.",
      ...extractClientIpInfo(request),
    });
    return NextResponse.json({
      ok: true,
      stats,
      message: "Đã bật chạy lại gửi ngầm quảng bá TOEIC (4 thư / 15 phút).",
    });
  }

  // run_now
  const burst = await consumeDistributedRateLimit({
    key: `admin_toeic_promo_run_now:${guard.user.id}`,
    maxRequests: 2,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Vui lòng đợi ít giây trước khi bấm chạy thêm lượt gửi ngầm.",
      burst.retryAfterSeconds
    );
  }

  const result = await processToeicPromoQueueBatch({
    maxItems: 4,
    delayMs: 3000,
  });
  const stats = await getToeicPromoQueueStats();

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "CRON_TOEIC_PROMO",
    detail: `Admin chạy tay 1 lượt gửi ngầm TOEIC: đã gửi ${result.sent}/${result.checked}, bỏ qua ${result.skipped}, lỗi vĩnh viễn ${result.permanentFailed}, lỗi SMTP ${result.failed}, còn chờ ${result.remainingQueued}${
      result.autoPaused ? ` — TỰ DỪNG: ${result.pauseReason || ""}` : ""
    }`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    result,
    stats,
    message: result.autoPaused
      ? `Đã tự dừng để bảo vệ Gmail: ${result.pauseReason || result.lastRawError}`
      : result.paused
      ? result.pauseReason || "Chiến dịch đang tạm dừng."
      : result.deferredByBudget
      ? result.budgetReason || "Đang tạm nhường hạn mức cho thư ưu tiên cao."
      : `Đã chạy xong 1 lượt: gửi ${result.sent}/${result.checked}, bỏ qua ${result.skipped}, lỗi vĩnh viễn ${result.permanentFailed}, còn chờ ${result.remainingQueued}.`,
  });
}

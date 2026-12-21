import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApi } from "@/lib/auth/api-guard";
import { testEmailDelivery, type TestEmailSampleType } from "@/lib/email";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const SAMPLE_TYPES: readonly [TestEmailSampleType, ...TestEmailSampleType[]] = [
  "TEST",
  "REGISTER_PENDING",
  "ACCOUNT_APPROVED",
  "TEMP_PASSWORD",
  "ORDER_CREATED",
  "NEW_EXAM",
];

const testEmailSchema = z.object({
  toEmail: z
    .string()
    .trim()
    .email("Địa chỉ email nhận thử nghiệm không hợp lệ.")
    .max(120),
  sampleType: z.enum(SAMPLE_TYPES).optional(),
});

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const testBurst = await consumeDistributedRateLimit({
    key: `admin_test_email:${guard.user.id}`,
    maxRequests: 6,
    windowMs: 10 * 60_000,
  });
  if (!testBurst.allowed) {
    return burstRateLimitResponse(
      "Bạn đã gửi tối đa 6 thư kiểm tra trong 10 phút. Vui lòng đợi ít phút trước khi thử lại.",
      testBurst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = testEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Email không hợp lệ." },
      { status: 400 }
    );
  }

  const sampleType = parsed.data.sampleType ?? "TEST";
  const result = await testEmailDelivery(parsed.data.toEmail, sampleType);

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_TEST_EMAIL",
    detail: `Gửi email kiểm tra (${sampleType}) tới ${parsed.data.toEmail} -> ${result.status} (${result.provider || "NONE"})${
      result.error ? ` — ${result.error}` : ""
    }`,
    ...extractClientIpInfo(request),
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ...result,
        error:
          result.error ||
          "Không thể gửi email kiểm tra. Vui lòng kiểm tra GMAIL_USER / GMAIL_APP_PASSWORD trên máy chủ.",
      },
      { status: result.isQuotaExceeded ? 429 : 500 }
    );
  }

  return NextResponse.json({
    ...result,
    message: `Đã gửi email kiểm tra (${sampleType}) tới ${parsed.data.toEmail} qua ${
      result.provider === "GMAIL" ? "Gmail SMTP" : "Resend"
    }. Vui lòng mở Gmail kiểm tra thư vào hộp thư chính hay Spam/Thư rác.`,
  });
}

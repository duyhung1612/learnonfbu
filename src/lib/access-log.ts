import { after } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  extractClientIp,
  extractClientIpInfo,
  extractXffChain,
} from "./client-ip";

export { extractClientIp, extractClientIpInfo, extractXffChain };

interface AccessLogInput {
  userId?: string | null;
  username: string;
  action: string;
  examId?: string | null;
  detail?: string | null;
  ipAddress?: string | null;
  xffChain?: string | null;
}

function buildDetailWithXff(
  detail: string | null | undefined,
  ipAddress: string | null | undefined,
  xffChain: string | null | undefined
): string | null {
  const cleanDetail = detail?.trim() || null;
  const cleanXff = xffChain?.trim() || null;
  const cleanIp = ipAddress?.trim() || null;
  if (!cleanXff || (cleanIp && cleanXff === cleanIp)) return cleanDetail;
  const xffTag = `[XFF: ${cleanXff}]`;
  return cleanDetail ? `${cleanDetail} ${xffTag}` : xffTag;
}

export async function recordAccessLog(params: AccessLogInput) {
  try {
    if (params.xffChain) {
      const hops = params.xffChain
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (hops.length > 1) {
        console.warn("[AccessLog][XFF]", {
          action: params.action,
          username: params.username,
          ipAddress: params.ipAddress ?? null,
          xffChain: params.xffChain,
        });
      }
    }

    await prisma.accessLog.create({
      data: {
        userId: params.userId ?? null,
        username: params.username,
        action: params.action,
        examId: params.examId ?? null,
        detail: buildDetailWithXff(
          params.detail,
          params.ipAddress,
          params.xffChain
        ),
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("Failed to record access log:", err);
  }
}

/**
 * Ghi nhật ký bất đồng bộ sau khi đã trả HTTP response để không làm chậm thao tác người dùng.
 */
export function recordAccessLogAsync(params: AccessLogInput) {
  try {
    after(() => recordAccessLog(params));
  } catch {
    void recordAccessLog(params);
  }
}

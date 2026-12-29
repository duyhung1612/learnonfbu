"use client";

import { useEffect } from "react";
import {
  dispatchNotificationSummary,
  type LiveBellSummaryPayload,
} from "@/lib/notification-sync";

/**
 * Đồng bộ tức thì số đếm SSR tươi của trang hiện tại vào Chuông & Badge thanh menu
 * (0 API thừa, 0 polling) để banner/tab/badge/chuông luôn khớp tại cùng thời điểm
 * kể cả khi chuyển trang mềm trong Next.js App Router.
 */
export function BellSummarySync({
  summary,
}: {
  summary: LiveBellSummaryPayload | null | undefined;
}) {
  const syncKey = summary ? JSON.stringify(summary) : "";

  useEffect(() => {
    if (!syncKey) return;
    try {
      const parsed = JSON.parse(syncKey) as LiveBellSummaryPayload;
      dispatchNotificationSummary(parsed);
    } catch {
      // Bỏ qua lỗi parse hiếm gặp
    }
  }, [syncKey]);

  return null;
}

"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mail,
  PauseCircle,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  Upload,
} from "lucide-react";
import { TOEIC_FORM_URL } from "@/lib/toeic-order-shared";

interface QueueStatsSummary {
  autoEnabled: boolean;
  autoPausedAt: string | null;
  autoPauseReason: string | null;
  sentCount: number;
  queuedCount: number;
  sendingCount: number;
  permanentFailedCount: number;
  skippedCount: number;
  failedCount: number;
  sent1h: number;
  sent24h: number;
  pendingHighCount: number;
  dailyLimit: number;
  hourlyLimit: number;
  budgetReason: string | null;
}

interface PromoRecipient {
  fullName: string;
  mssv?: string | null;
  email: string;
  userId?: string | null;
}

interface SkippedRecipient {
  raw: string;
  reason: string;
}

const TEST_RECIPIENT_EMAIL = "learnonfbu.support@gmail.com";
const DEDUP_PREFIX = "promo_toeic_k12_202612:";
const MAX_BATCH_SIZE = 38;
const SAFE_DELAY_MS = 17_000;
const MAX_CONSECUTIVE_ERRORS = 3;
const MAX_PERMANENT_BOUNCES = 5;

const STRICT_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const TYPO_DOMAIN_RE =
  /^(?:gmail\.con|gmai\.com|gmial\.com|gamil\.com|gnail\.com|gmal\.com|gmaill\.com|gmil\.com|gmail\.co|yaho\.com|yahoo\.con|hotmai\.com|outlook\.con|iclod\.com)$/i;
const GMAIL_LOCK_OR_AUTH_RE =
  /534[- ]5\.7\.(?:9|14)|535[- ]5\.7\.8|invalid login|username and password not accepted|application-specific password|please log in via your web browser|account (?:has been )?(?:locked|disabled|suspended)|421[- ]4\.7\.0|454[- ]4\.7\.0|temporary system problem|verification required/i;

const PROMO_TITLE = "Lớp ôn cấp tốc TOEIC 30.000đ — Chủ nhật thi";
const PROMO_PARAGRAPHS = [
  "Chủ nhật này thi TOEIC rồi — nếu bạn cần ôn cấp tốc, lớp TOEIC trên Learn on FBU hiện mở với học phí 30.000đ.",
  "Trong lớp đã có sẵn bộ luyện tập TOEIC Part 5, Part 6 (64 câu) và Part 7 (108 câu) để bạn ôn trực tiếp, chấm điểm tức thì và xem lời giải chi tiết.",
  "Cách vào lớp tự động: (1) Điền Google Form TOEIC bên dưới trước -> (2) Web gửi Gmail kèm mã QR riêng đúng 30.000đ -> (3) Quét QR chuyển khoản và giữ nguyên nội dung chuyển khoản (không sửa mã đơn) -> (4) SePay khớp mã đơn sẽ tự tạo/kích hoạt tài khoản, tự duyệt vào lớp TOEIC và gửi thông tin đăng nhập qua Gmail.",
  "Lưu ý: Hãy điền đúng Gmail đang dùng và không tự chuyển khoản khi chưa nhận Gmail QR riêng.",
];
const PROMO_CTA_LABEL = "Link Google Form đăng ký lớp TOEIC (30.000đ)";
const PROMO_FOOTER_NOTE =
  "Cần hỗ trợ nhanh, bạn nhắn Zalo CSKH Learn on FBU: 0356458178.";

function parseRecipientsRaw(rawText: string): {
  valid: PromoRecipient[];
  skippedInvalid: SkippedRecipient[];
  duplicateCount: number;
} {
  const trimmed = rawText.trim();
  const valid: PromoRecipient[] = [];
  const skippedInvalid: SkippedRecipient[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;

  if (!trimmed) return { valid, skippedInvalid, duplicateCount };

  const pushCandidate = (candidate: {
    fullName?: string;
    mssv?: string | null;
    email?: string;
    userId?: string | null;
  }) => {
    const rawEmail = String(candidate.email || "").trim();
    const email = rawEmail.toLowerCase();
    if (!email || !STRICT_EMAIL_RE.test(email)) {
      skippedInvalid.push({
        raw: rawEmail || candidate.fullName || "(trống)",
        reason: "Sai định dạng email",
      });
      return;
    }
    const domain = email.split("@")[1] || "";
    if (TYPO_DOMAIN_RE.test(domain)) {
      skippedInvalid.push({
        raw: rawEmail,
        reason: `Tên miền gõ nhầm (${domain})`,
      });
      return;
    }
    if (seen.has(email)) {
      duplicateCount += 1;
      return;
    }
    seen.add(email);
    valid.push({
      fullName: String(candidate.fullName || "").trim(),
      mssv: candidate.mssv ? String(candidate.mssv).trim() : null,
      email,
      userId: candidate.userId ? String(candidate.userId).trim() : null,
    });
  };

  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === "object") {
            const obj = item as Record<string, unknown>;
            pushCandidate({
              fullName: String(obj.fullName || obj.name || ""),
              mssv: obj.mssv ? String(obj.mssv) : null,
              email: String(obj.email || ""),
              userId: obj.userId ? String(obj.userId) : null,
            });
          } else if (typeof item === "string") {
            pushCandidate({ email: item });
          }
        }
        return { valid, skippedInvalid, duplicateCount };
      }
    } catch {
      // Nếu không phải JSON hợp lệ thì rơi xuống bộ đọc từng dòng bên dưới
    }
  }

  const lines = trimmed.split(/\r?\n/);
  for (const line of lines) {
    const cleanLine = line.trim();
    if (!cleanLine) continue;
    const parts = cleanLine.split(/[,|\t]/).map((p) => p.trim());
    if (parts.length === 1) {
      pushCandidate({ email: parts[0] });
      continue;
    }
    const emailIdx = parts.findIndex((p) => p.includes("@"));
    if (emailIdx >= 0) {
      const namePart =
        emailIdx === 0 ? parts.slice(1).join(" ") : parts[0];
      pushCandidate({
        fullName: namePart && !namePart.includes("@") ? namePart : "",
        email: parts[emailIdx],
      });
    } else {
      skippedInvalid.push({ raw: cleanLine, reason: "Không tìm thấy email" });
    }
  }

  return { valid, skippedInvalid, duplicateCount };
}

async function waitWithStop(
  ms: number,
  stopRef: React.MutableRefObject<boolean>
) {
  const started = Date.now();
  while (Date.now() - started < ms) {
    if (stopRef.current) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

export function AdminToeicPromoEmailCard({
  initialSentEmails = [],
  initialPermanentFailedEmails = [],
  initialQueueStats = null,
}: {
  initialSentEmails?: string[];
  initialPermanentFailedEmails?: string[];
  initialQueueStats?: QueueStatsSummary | null;
}) {
  const [queueStats, setQueueStats] = useState<QueueStatsSummary | null>(
    initialQueueStats
  );
  const [queueBusy, setQueueBusy] = useState<
    "refresh" | "enqueue" | "toggle" | "run_now" | null
  >(null);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [rawInput, setRawInput] = useState("");
  const [recipients, setRecipients] = useState<PromoRecipient[]>([]);
  const [skippedInvalid, setSkippedInvalid] = useState<SkippedRecipient[]>([]);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [loadedSource, setLoadedSource] = useState<string | null>(null);

  const [sentEmails, setSentEmails] = useState<string[]>(() =>
    Array.from(
      new Set(initialSentEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
    )
  );
  const [permFailedEmails, setPermFailedEmails] = useState<string[]>(() =>
    Array.from(
      new Set(
        initialPermanentFailedEmails
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      )
    )
  );

  const [testBusy, setTestBusy] = useState(false);
  const [testPassed, setTestPassed] = useState(false);
  const [testStatusText, setTestStatusText] = useState<string | null>(null);
  const [testErrorText, setTestErrorText] = useState<string | null>(null);

  const [dripRunning, setDripRunning] = useState(false);
  const [sentThisRun, setSentThisRun] = useState(0);
  const [skippedDupThisRun, setSkippedDupThisRun] = useState(0);
  const [permBouncesThisRun, setPermBouncesThisRun] = useState(0);
  const [currentTarget, setCurrentTarget] = useState<string | null>(null);
  const [stopReason, setStopReason] = useState<string | null>(null);
  const [lastRawError, setLastRawError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const stopRequestedRef = useRef(false);

  const sentSet = useMemo(() => new Set(sentEmails), [sentEmails]);
  const permFailedSet = useMemo(() => new Set(permFailedEmails), [permFailedEmails]);

  const remainingQueue = useMemo(
    () =>
      recipients.filter(
        (r) => !sentSet.has(r.email) && !permFailedSet.has(r.email)
      ),
    [recipients, sentSet, permFailedSet]
  );

  const alreadySentFromList = useMemo(
    () => recipients.filter((r) => sentSet.has(r.email)).length,
    [recipients, sentSet]
  );

  const permFailedFromList = useMemo(
    () => recipients.filter((r) => permFailedSet.has(r.email)).length,
    [recipients, permFailedSet]
  );

  function appendLog(line: string) {
    setLogs((prev) => [line, ...prev].slice(0, 60));
  }

  function applyParsedInput(text: string, sourceLabel: string) {
    const parsed = parseRecipientsRaw(text);
    setRecipients(parsed.valid);
    setSkippedInvalid(parsed.skippedInvalid);
    setDuplicateCount(parsed.duplicateCount);
    setLoadedSource(sourceLabel);
    setStopReason(null);
    setLastRawError(null);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawInput(text);
    applyParsedInput(text, `File: ${file.name}`);
  }

  function applyServerStats(stats: QueueStatsSummary & { sentEmails?: string[]; permanentFailedEmails?: string[] }) {
    setQueueStats(stats);
    if (Array.isArray(stats.sentEmails)) {
      setSentEmails(
        Array.from(
          new Set(stats.sentEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
        )
      );
    }
    if (Array.isArray(stats.permanentFailedEmails)) {
      setPermFailedEmails(
        Array.from(
          new Set(
            stats.permanentFailedEmails
              .map((e) => e.trim().toLowerCase())
              .filter(Boolean)
          )
        )
      );
    }
  }

  async function handleRefreshQueueStats() {
    if (queueBusy) return;
    setQueueBusy("refresh");
    setQueueError(null);
    try {
      const res = await fetch("/api/admin/toeic-orders/promo-queue", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setQueueError(data?.error || "Không tải được trạng thái hàng đợi gửi ngầm.");
        return;
      }
      applyServerStats(data);
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : "Lỗi mạng.");
    } finally {
      setQueueBusy(null);
    }
  }

  async function handleQueueAction(
    action: "enqueue" | "pause" | "resume" | "run_now"
  ) {
    if (queueBusy || dripRunning) return;
    if (action === "enqueue" && remainingQueue.length === 0) return;
    setQueueBusy(action === "pause" || action === "resume" ? "toggle" : action);
    setQueueError(null);
    setQueueNotice(null);
    try {
      const res = await fetch("/api/admin/toeic-orders/promo-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          action === "enqueue"
            ? {
                action: "enqueue",
                recipients: remainingQueue.map((r) => ({
                  email: r.email,
                  userId: r.userId || null,
                })),
              }
            : { action }
        ),
      });
      const data = await res.json().catch(() => null);
      if (data?.stats) applyServerStats(data.stats);
      if (!res.ok) {
        setQueueError(data?.error || "Thao tác hàng đợi không thành công.");
        return;
      }
      if (data?.message) {
        setQueueNotice(data.message);
        appendLog(`[NGẦM] ${data.message}`);
      }
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : "Lỗi mạng.");
    } finally {
      setQueueBusy(null);
    }
  }

  async function handleSendTest() {
    if (testBusy || dripRunning) return;
    setTestBusy(true);
    setTestPassed(false);
    setTestStatusText(null);
    setTestErrorText(null);

    try {
      const res = await fetch("/api/admin/send-notice-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          toEmail: TEST_RECIPIENT_EMAIL,
          eventType: "PROMO_TOEIC",
          subject:
            "[TEST] Ôn cấp tốc TOEIC Part 5, 6, 7 trước kỳ thi Chủ nhật — Learn on FBU",
          title: PROMO_TITLE,
          greeting: "Chào Nhóm hỗ trợ Learn on FBU,",
          paragraphs: PROMO_PARAGRAPHS,
          ctaLabel: PROMO_CTA_LABEL,
          ctaUrl: TOEIC_FORM_URL,
          footerNote: PROMO_FOOTER_NOTE,
          dedupKey: `promo_toeic_test_${Date.now()}`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: string;
        provider?: string;
        messageId?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || data.status !== "SENT") {
        setTestErrorText(
          `HTTP ${res.status} (${data.status || "ERROR"}): ${
            data.error || "Không gửi được thư test."
          }`
        );
        return;
      }
      setTestPassed(true);
      setTestStatusText(
        `Đạt — Đã gửi tới ${TEST_RECIPIENT_EMAIL} (${data.provider || "GMAIL"}${
          data.messageId ? ` · ${data.messageId}` : ""
        }). Có thể bắt đầu gửi nhỏ giọt.`
      );
      appendLog(`[TEST OK] ${TEST_RECIPIENT_EMAIL} -> ${data.status}`);
    } catch (err) {
      setTestErrorText(
        err instanceof Error ? err.message : "Lỗi mạng khi gửi thư test."
      );
    } finally {
      setTestBusy(false);
    }
  }

  async function handleStartDrip() {
    if (dripRunning || !testPassed || remainingQueue.length === 0) return;

    stopRequestedRef.current = false;
    setDripRunning(true);
    setStopReason(null);
    setLastRawError(null);
    setSentThisRun(0);
    setSkippedDupThisRun(0);
    setPermBouncesThisRun(0);

    const batch = remainingQueue.slice(0, MAX_BATCH_SIZE);
    let consecutiveErrors = 0;
    let localPermBounces = 0;
    const localSentAdditions: string[] = [];
    const localPermAdditions: string[] = [];

    try {
      for (let i = 0; i < batch.length; i++) {
        if (stopRequestedRef.current) {
          setStopReason("Admin đã bấm Dừng ngay.");
          break;
        }
        const recipient = batch[i];
        setCurrentTarget(recipient.email);

        try {
          const res = await fetch("/api/admin/send-notice-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              toEmail: recipient.email,
              eventType: "PROMO_TOEIC",
              subject:
                "Ôn cấp tốc TOEIC Part 5, 6, 7 trước kỳ thi Chủ nhật — Learn on FBU",
              title: PROMO_TITLE,
              greeting: recipient.fullName
                ? `Chào ${recipient.fullName},`
                : "Chào bạn,",
              paragraphs: PROMO_PARAGRAPHS,
              ctaLabel: PROMO_CTA_LABEL,
              ctaUrl: TOEIC_FORM_URL,
              footerNote: PROMO_FOOTER_NOTE,
              dedupKey: `${DEDUP_PREFIX}${recipient.email}`,
              userId: recipient.userId || null,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            status?: string;
            messageId?: string;
            error?: string;
            isQuotaExceeded?: boolean;
            skippedDuplicate?: boolean;
          };

          if (res.status === 401 || res.status === 403) {
            const msg = `HTTP ${res.status}: ${
              data.error || "Phiên đăng nhập Admin đã hết hạn."
            }`;
            setStopReason("Phiên đăng nhập Admin hết hạn — dừng ngay.");
            setLastRawError(msg);
            appendLog(`[DỪNG] ${recipient.email}: ${msg}`);
            break;
          }

          const errText = data.error || (res.ok ? "" : `HTTP ${res.status}`);

          if (res.ok && data.ok) {
            consecutiveErrors = 0;
            if (!localSentAdditions.includes(recipient.email)) {
              localSentAdditions.push(recipient.email);
              setSentEmails((prev) =>
                prev.includes(recipient.email) ? prev : [...prev, recipient.email]
              );
            }
            if (data.skippedDuplicate) {
              setSkippedDupThisRun((n) => n + 1);
              appendLog(`[BỎ QUA TRÙNG] ${recipient.email} (${data.status})`);
              continue;
            }
            setSentThisRun((n) => n + 1);
            appendLog(
              `[SENT] ${recipient.email}${
                data.messageId ? ` (${data.messageId})` : ""
              }`
            );
            if (i < batch.length - 1) {
              await waitWithStop(SAFE_DELAY_MS, stopRequestedRef);
            }
            continue;
          }

          if (GMAIL_LOCK_OR_AUTH_RE.test(errText)) {
            setStopReason("Gmail báo lỗi khóa / xác minh / đăng nhập — dừng ngay!");
            setLastRawError(errText);
            appendLog(`[DỪNG KHẨN] ${recipient.email}: ${errText}`);
            break;
          }
          if (
            res.status === 429 ||
            Boolean(data.isQuotaExceeded) ||
            data.status === "QUOTA_EXCEEDED"
          ) {
            setStopReason("Gmail chạm giới hạn / đang giãn nhịp (429/Quota) — dừng ngay!");
            setLastRawError(errText);
            appendLog(`[DỪNG QUOTA] ${recipient.email}: ${errText}`);
            break;
          }
          if (data.status === "PERMANENT_FAILURE") {
            localPermBounces += 1;
            setPermBouncesThisRun(localPermBounces);
            if (!localPermAdditions.includes(recipient.email)) {
              localPermAdditions.push(recipient.email);
              setPermFailedEmails((prev) =>
                prev.includes(recipient.email) ? prev : [...prev, recipient.email]
              );
            }
            setLastRawError(errText);
            appendLog(`[EMAIL SAI] ${recipient.email}: ${errText}`);
            if (localPermBounces >= MAX_PERMANENT_BOUNCES) {
              setStopReason(
                `Quá nhiều thư trả về vĩnh viễn (${localPermBounces}) trong đợt — dừng ngay!`
              );
              break;
            }
            if (i < batch.length - 1) {
              await waitWithStop(SAFE_DELAY_MS, stopRequestedRef);
            }
            continue;
          }

          consecutiveErrors += 1;
          setLastRawError(errText);
          appendLog(`[LỖI] ${recipient.email}: ${errText}`);
          if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
            setStopReason(
              `Gặp ${consecutiveErrors} lỗi liên tiếp — dừng ngay để bảo vệ Gmail!`
            );
            break;
          }
          if (i < batch.length - 1) {
            await waitWithStop(SAFE_DELAY_MS, stopRequestedRef);
          }
        } catch (err) {
          consecutiveErrors += 1;
          const msg = err instanceof Error ? err.message : String(err);
          setLastRawError(msg);
          appendLog(`[LỖI MẠNG] ${recipient.email}: ${msg}`);
          if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
            setStopReason(
              `Gặp ${consecutiveErrors} lỗi mạng liên tiếp — dừng ngay!`
            );
            break;
          }
        }
      }
    } finally {
      setDripRunning(false);
      setCurrentTarget(null);
    }
  }

  return (
    <section
      data-testid="admin-toeic-promo-email-card"
      className="rounded-2xl border border-blue-200 bg-white p-5 shadow-xs space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Mail className="h-5 w-5 text-blue-700" />
            <span>Gửi Gmail quảng bá lớp TOEIC (nhỏ giọt an toàn)</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Tách riêng loại <strong className="font-mono">PROMO_TOEIC</strong> (ưu tiên thấp),
            tối đa <strong>{MAX_BATCH_SIZE} thư/đợt</strong>, giãn cách{" "}
            <strong>{SAFE_DELAY_MS / 1000} giây/thư</strong> (~3,5 thư/phút). Tự dừng ngay nếu
            Gmail báo khóa, chạm giới hạn hoặc nhiều thư trả về. Không lưu danh sách SV lên Git.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5">
            <div className="font-extrabold text-emerald-800 tabular-nums">
              {sentEmails.length}
            </div>
            <div className="text-[10.5px] text-emerald-700">Đã gửi (DB+đợt)</div>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5">
            <div className="font-extrabold text-blue-800 tabular-nums">
              {remainingQueue.length}
            </div>
            <div className="text-[10.5px] text-blue-700">Còn lại trong DS</div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5">
            <div className="font-extrabold text-amber-800 tabular-nums">
              {sentThisRun}
            </div>
            <div className="text-[10.5px] text-amber-700">Gửi đợt này</div>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5">
            <div className="font-extrabold text-rose-800 tabular-nums">
              {permFailedEmails.length}
            </div>
            <div className="text-[10.5px] text-rose-700">Email lỗi/sai</div>
          </div>
        </div>
      </div>

      {/* Hàng đợi gửi ngầm tự động mỗi 15 phút */}
      {queueStats && (
        <div
          data-testid="toeic-promo-auto-panel"
          className={`rounded-xl border p-4 space-y-3 ${
            queueStats.autoEnabled
              ? "border-emerald-200 bg-emerald-50/50"
              : "border-rose-300 bg-rose-50/60"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-slate-900">
                <span>Chế độ tự động gửi ngầm định kỳ (mỗi 15 phút · tối đa 4 thư/lượt)</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                    queueStats.autoEnabled
                      ? "bg-emerald-600 text-white"
                      : "bg-rose-600 text-white"
                  }`}
                >
                  {queueStats.autoEnabled ? "Đang bật" : "Đã tạm dừng"}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">
                Không cần giữ tab Chrome mở. Tự nhường thư QR/mật khẩu, tự chống gửi trùng bằng khóa DB và tự dừng ngay khi Gmail lỗi.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={queueBusy !== null}
                onClick={() => void handleRefreshQueueStats()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    queueBusy === "refresh" ? "animate-spin" : ""
                  }`}
                />
                <span>Làm mới</span>
              </button>
              <button
                type="button"
                disabled={queueBusy !== null || dripRunning}
                onClick={() =>
                  void handleQueueAction(
                    queueStats.autoEnabled ? "pause" : "resume"
                  )
                }
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50 ${
                  queueStats.autoEnabled
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {queueStats.autoEnabled ? (
                  <PauseCircle className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>
                  {queueStats.autoEnabled ? "Tạm dừng gửi ngầm" : "Bật chạy lại"}
                </span>
              </button>
              <button
                type="button"
                disabled={
                  queueBusy !== null ||
                  dripRunning ||
                  !queueStats.autoEnabled ||
                  queueStats.queuedCount === 0
                }
                onClick={() => void handleQueueAction("run_now")}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {queueBusy === "run_now" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>Chạy ngay 1 lượt (4 thư)</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-700">
            <span>
              Đã gửi (DB): <strong className="text-emerald-800">{queueStats.sentCount}</strong>
            </span>
            <span>
              Đang chờ gửi ngầm: <strong className="text-blue-800">{queueStats.queuedCount}</strong>
            </span>
            <span>
              Đã bỏ qua: <strong>{queueStats.skippedCount}</strong>
            </span>
            <span>
              Lỗi vĩnh viễn: <strong className="text-rose-700">{queueStats.permanentFailedCount}</strong>
            </span>
            <span>
              Nhịp Gmail: <strong>{queueStats.sent1h}/{queueStats.hourlyLimit}</strong> thư/giờ ·{" "}
              <strong>{queueStats.sent24h}/{queueStats.dailyLimit}</strong> thư/24h
            </span>
          </div>

          {!queueStats.autoEnabled && queueStats.autoPauseReason && (
            <div className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-[11px] text-rose-900 break-words">
              <strong>Lý do dừng:</strong> {queueStats.autoPauseReason}
            </div>
          )}
          {queueNotice && (
            <div className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-[11px] font-semibold text-emerald-800">
              {queueNotice}
            </div>
          )}
          {queueError && (
            <div className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-[11px] font-semibold text-rose-800 break-words">
              {queueError}
            </div>
          )}
        </div>
      )}

      {/* Bước 1: Nạp danh sách */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
            Bước 1 — Nạp danh sách người nhận (JSON / CSV / mỗi dòng 1 email)
          </h3>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50">
            <Upload className="h-3.5 w-3.5" />
            <span>Chọn file JSON/CSV</span>
            <input
              type="file"
              accept=".json,.csv,.txt"
              data-testid="toeic-promo-file-input"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
          </label>
        </div>
        <textarea
          data-testid="toeic-promo-paste-input"
          rows={3}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          placeholder='Dán mảng JSON [{"fullName":"...","email":"...","userId":"..."}] hoặc từng dòng "Họ tên, email"'
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-800 outline-none focus:border-blue-600"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="toeic-promo-load-btn"
              disabled={dripRunning || !rawInput.trim()}
              onClick={() => applyParsedInput(rawInput, "Danh sách dán tay")}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Nạp &amp; lọc danh sách
            </button>
            <button
              type="button"
              data-testid="toeic-promo-enqueue-btn"
              disabled={
                dripRunning || queueBusy !== null || remainingQueue.length === 0
              }
              onClick={() => void handleQueueAction("enqueue")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {queueBusy === "enqueue" && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              <span>Đưa {remainingQueue.length} email vào hàng đợi ngầm</span>
            </button>
          </div>
          {loadedSource && (
            <div className="text-xs text-slate-600">
              {loadedSource}: <strong>{recipients.length}</strong> hợp lệ ·{" "}
              <strong>{alreadySentFromList}</strong> đã gửi trước ·{" "}
              <strong>{permFailedFromList}</strong> lỗi cũ ·{" "}
              <strong>{skippedInvalid.length}</strong> sai đuôi/định dạng ·{" "}
              <strong>{duplicateCount}</strong> trùng · Còn gửi:{" "}
              <strong className="text-blue-700">{remainingQueue.length}</strong>
            </div>
          )}
        </div>
        {skippedInvalid.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            <strong>Đã tự bỏ qua {skippedInvalid.length} địa chỉ không hợp lệ:</strong>{" "}
            {skippedInvalid.map((s) => `${s.raw} (${s.reason})`).join(", ")}
          </div>
        )}
      </div>

      {/* Bước 2: Xem trước & Gửi thư test */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
          Bước 2 — Gửi 1 thư test tới {TEST_RECIPIENT_EMAIL} (bắt buộc trước khi gửi thật)
        </h3>
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 space-y-1.5">
          <div>
            <strong>Tiêu đề:</strong> Ôn cấp tốc TOEIC Part 5, 6, 7 trước kỳ thi Chủ
            nhật — Learn on FBU
          </div>
          {PROMO_PARAGRAPHS.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
          <div className="break-all text-blue-700">
            <strong>{PROMO_CTA_LABEL}:</strong> {TOEIC_FORM_URL}
          </div>
          <div className="text-slate-500">{PROMO_FOOTER_NOTE}</div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="toeic-promo-send-test-btn"
            disabled={testBusy || dripRunning}
            onClick={() => void handleSendTest()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {testBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Mail className="h-4 w-4" />
            )}
            <span>Gửi 1 thư test tới {TEST_RECIPIENT_EMAIL}</span>
          </button>
          {testPassed && testStatusText && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{testStatusText}</span>
            </span>
          )}
        </div>
        {testErrorText && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{testErrorText}</span>
          </div>
        )}
      </div>

      {/* Bước 3: Gửi nhỏ giọt */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
            Bước 3 — Gửi nhỏ giọt an toàn (tối đa {MAX_BATCH_SIZE} thư/đợt)
          </h3>
          {currentTarget && (
            <span className="text-xs font-semibold text-blue-700">
              Đang gửi: {currentTarget}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="toeic-promo-start-drip-btn"
            disabled={dripRunning || !testPassed || remainingQueue.length === 0}
            onClick={() => void handleStartDrip()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {dripRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <span>
              Bắt đầu gửi nhỏ giọt ({Math.min(MAX_BATCH_SIZE, remainingQueue.length)}/
              {remainingQueue.length} thư)
            </span>
          </button>
          {dripRunning && (
            <button
              type="button"
              data-testid="toeic-promo-stop-drip-btn"
              onClick={() => {
                stopRequestedRef.current = true;
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <Square className="h-3.5 w-3.5" />
              <span>Dừng ngay</span>
            </button>
          )}
          <span className="text-[11px] text-slate-500">
            Trùng lặp bỏ qua đợt này: {skippedDupThisRun} · Lỗi vĩnh viễn đợt này:{" "}
            {permBouncesThisRun}
          </span>
        </div>

        {(stopReason || lastRawError) && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-0.5 break-words">
              {stopReason && <div className="font-bold">{stopReason}</div>}
              {lastRawError && <div>Lỗi nguyên văn: {lastRawError}</div>}
            </div>
          </div>
        )}

        {logs.length > 0 && (
          <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] leading-relaxed text-slate-700 space-y-0.5">
            {logs.map((line, idx) => (
              <div key={`${idx}-${line.slice(0, 12)}`}>{line}</div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Script gửi Gmail quảng bá lớp TOEIC 30.000đ an toàn theo nhịp nhỏ giọt.
 *
 * Quy tắc an toàn:
 * - Tách riêng loại thư quảng bá `PROMO_TOEIC` (ưu tiên thấp LOW), không đụng hàng đợi
 *   thư giao dịch QR / tài khoản / mật khẩu (`HIGH`).
 * - Lọc danh sách K12_TACN2 trừ Trung_TOEIC (170 SV), tự loại email sai định dạng/gõ nhầm đuôi.
 * - Bắt buộc gửi 1 thư test tới learnonfbu.support@gmail.com (`--test-only`) trước khi gửi thật.
 * - Chống gửi trùng bằng state cục bộ + dedupKey phía server (`promo_toeic_k12_202612:<email>`).
 * - Gửi nhỏ giọt an toàn: >= 16s/thư (~3.75 thư/phút), <= 4 thư/phút (LOW), <= 40 thư/giờ, <= 340 thư/24h.
 * - Dừng ngay khi gặp lỗi khóa/xác minh Gmail, chạm hạn mức (429/quota), >= 3 lỗi liên tiếp,
 *   hoặc >= 5 thư trả về vĩnh viễn.
 *
 * Cách dùng:
 *   npx tsx scripts/send-toeic-promo.ts --dry-run
 *   $env:ADMIN_NOTICE_API_SECRET="..."; npx tsx scripts/send-toeic-promo.ts --test-only
 *   $env:ADMIN_NOTICE_API_SECRET="..."; npx tsx scripts/send-toeic-promo.ts --send-real
 */

import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import nodemailer from "nodemailer";
import {
  classifyEmailError,
  isGmailAuthOrLockError,
} from "../src/lib/email-queue-policy";
import { TOEIC_FORM_URL } from "../src/lib/toeic-order-shared";

const DEFAULT_EXCEL_PATH =
  "C:\\Users\\nguye\\Downloads\\kh file form định dạng\\24-12-2026-Danh-sach-K12-TACN2-TOEIC.xlsx";
const DEFAULT_API_URL =
  "https://learnonfbu.vercel.app/api/admin/send-notice-email";
const TEST_RECIPIENT = "learnonfbu.support@gmail.com";
const DEFAULT_STATE_PATH = path.resolve(
  process.cwd(),
  ".toeic-promo-state.json"
);

const MIN_DELAY_MS = 16_000; // <= 3.75 thư/phút (an toàn dưới mức 4/phút LOW & 8/phút tổng)
const MAX_PER_MINUTE = 4;
const MAX_PER_HOUR = 40; // an toàn dưới mức 60/giờ
const MAX_PER_24H = 340; // an toàn dưới mức 400/24h
const MAX_CONSECUTIVE_ERRORS = 3;
const MAX_PERMANENT_BOUNCES_PER_RUN = 5;

const TYPO_DOMAIN_RE =
  /^(?:gmail\.con|gmai\.com|gmial\.com|gamil\.com|gnail\.com|gmal\.com|gmaill\.com|gmil\.com|gmail\.co|yaho\.com|yahoo\.con|hotmai\.com|outlook\.con|iclod\.com)$/i;
const STRICT_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

interface RecipientRow {
  rowNumber: number;
  fullName: string;
  mssv: string;
  major: string;
  email: string;
}

interface SkippedRow {
  rowNumber: number;
  fullName: string;
  mssv: string;
  rawEmail: string;
  reason: string;
}

interface PromoState {
  testPassedAt: string | null;
  testRecipient: string | null;
  testMessageId: string | null;
  sentEmails: Record<
    string,
    { sentAt: string; messageId?: string | null; status: string }
  >;
  permanentFailedEmails: Record<string, { failedAt: string; error: string }>;
  sentTimestampsMs: number[];
}

function emptyState(): PromoState {
  return {
    testPassedAt: null,
    testRecipient: null,
    testMessageId: null,
    sentEmails: {},
    permanentFailedEmails: {},
    sentTimestampsMs: [],
  };
}

function loadState(statePath: string): PromoState {
  try {
    if (!fs.existsSync(statePath)) return emptyState();
    const raw = JSON.parse(fs.readFileSync(statePath, "utf8")) as Partial<PromoState>;
    return {
      testPassedAt: raw.testPassedAt ?? null,
      testRecipient: raw.testRecipient ?? null,
      testMessageId: raw.testMessageId ?? null,
      sentEmails: raw.sentEmails ?? {},
      permanentFailedEmails: raw.permanentFailedEmails ?? {},
      sentTimestampsMs: Array.isArray(raw.sentTimestampsMs)
        ? raw.sentTimestampsMs.filter((n) => typeof n === "number")
        : [],
    };
  } catch {
    return emptyState();
  }
}

function saveState(statePath: string, state: PromoState) {
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8");
}

function parseArg(name: string): string | null {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : null;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildPromoEmailPayload(recipient: {
  fullName?: string;
  email: string;
  isTest?: boolean;
}) {
  const shortName = (recipient.fullName || "").trim();
  const subjectPrefix = recipient.isTest ? "[TEST] " : "";
  const subject = `${subjectPrefix}Ôn cấp tốc TOEIC Part 5, 6, 7 trước kỳ thi Chủ nhật — Learn on FBU`;
  const greeting = shortName ? `Chào ${shortName},` : "Chào bạn,";
  const paragraphs = [
    "Chủ nhật này thi TOEIC rồi — nếu bạn cần ôn cấp tốc, lớp TOEIC trên Learn on FBU hiện mở với học phí 30.000đ.",
    "Trong lớp đã có sẵn bộ luyện tập TOEIC Part 5, Part 6 (64 câu) và Part 7 (108 câu) để bạn ôn trực tiếp, chấm điểm tức thì và xem lời giải chi tiết.",
    "Cách vào lớp tự động: (1) Điền Google Form TOEIC bên dưới trước -> (2) Web gửi Gmail kèm mã QR riêng đúng 30.000đ -> (3) Quét QR chuyển khoản và giữ nguyên nội dung chuyển khoản (không sửa mã đơn) -> (4) SePay khớp mã đơn sẽ tự tạo/kích hoạt tài khoản, tự duyệt vào lớp TOEIC và gửi thông tin đăng nhập qua Gmail.",
    "Lưu ý: Hãy điền đúng Gmail đang dùng và không tự chuyển khoản khi chưa nhận Gmail QR riêng.",
  ];
  const ctaLabel = "Link Google Form đăng ký lớp TOEIC (30.000đ)";
  const ctaUrl = TOEIC_FORM_URL;
  const footerNote = "Cần hỗ trợ nhanh, bạn nhắn Zalo CSKH Learn on FBU: 0356458178.";
  const dedupKey = recipient.isTest
    ? `promo_toeic_test_${Date.now()}`
    : `promo_toeic_k12_202612:${recipient.email.trim().toLowerCase()}`;

  return {
    toEmail: recipient.email.trim().toLowerCase(),
    eventType: "PROMO_TOEIC" as const,
    subject,
    title: "Lớp ôn cấp tốc TOEIC 30.000đ — Chủ nhật thi",
    greeting,
    paragraphs,
    ctaLabel,
    ctaUrl,
    footerNote,
    dedupKey,
  };
}

function buildPlainTextAndHtml(payload: ReturnType<typeof buildPromoEmailPayload>) {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const text = [
    payload.greeting,
    "",
    payload.title,
    ...payload.paragraphs,
    "",
    `${payload.ctaLabel}: ${payload.ctaUrl}`,
    "",
    payload.footerNote,
    "",
    "Trân trọng,",
    "Learn on FBU",
  ].join("\n");

  const html = `<!DOCTYPE html><html lang="vi"><body style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937;padding:16px;">
  <div style="max-width:580px;margin:0 auto;border:1px solid #e2e8f0;border-radius:8px;padding:20px;">
    <p style="margin:0 0 12px;font-weight:700;color:#1e3a8a;">Learn on FBU</p>
    <p style="margin:0 0 12px;">${esc(payload.greeting)}</p>
    <p style="margin:0 0 12px;font-weight:700;color:#0f172a;">${esc(payload.title)}</p>
    ${payload.paragraphs.map((p) => `<p style="margin:0 0 12px;">${esc(p)}</p>`).join("\n")}
    <p style="margin:14px 0;">${esc(payload.ctaLabel)}:<br/>
      <a href="${esc(payload.ctaUrl)}" style="color:#1d4ed8;text-decoration:underline;word-break:break-all;">${esc(payload.ctaUrl)}</a>
    </p>
    <p style="margin:14px 0 0;color:#475569;font-size:13px;">${esc(payload.footerNote)}</p>
    <p style="margin:14px 0 0;">Trân trọng,<br/>Nhóm hỗ trợ Learn on FBU</p>
  </div></body></html>`;

  return { text, html };
}

async function loadRecipients(excelPath: string): Promise<{
  totalK12: number;
  excludedTrungToeic: number;
  validRecipients: RecipientRow[];
  skippedInvalid: SkippedRow[];
  skippedDuplicates: SkippedRow[];
}> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(excelPath);

  const trungWs = wb.getWorksheet("Trung_TOEIC");
  const trungMsv = new Set<string>();
  const trungEmail = new Set<string>();
  if (trungWs) {
    trungWs.eachRow((row, rn) => {
      if (rn === 1) return;
      const msv = String(row.getCell(2).text || "").trim();
      const email = String(row.getCell(4).text || "").trim().toLowerCase();
      if (msv) trungMsv.add(msv);
      if (email) trungEmail.add(email);
    });
  }

  const ws = wb.getWorksheet("K12_TACN2");
  if (!ws) {
    throw new Error(`Không tìm thấy sheet K12_TACN2 trong file: ${excelPath}`);
  }

  let totalK12 = 0;
  let excludedTrungToeic = 0;
  const seenEmails = new Set<string>();
  const validRecipients: RecipientRow[] = [];
  const skippedInvalid: SkippedRow[] = [];
  const skippedDuplicates: SkippedRow[] = [];

  ws.eachRow((row, rn) => {
    if (rn === 1) return;
    const fullName = String(row.getCell(1).text || "").trim();
    const mssv = String(row.getCell(2).text || "").trim();
    const major = String(row.getCell(3).text || "").trim();
    const rawEmail = String(row.getCell(4).text || "").trim();
    const email = rawEmail.toLowerCase();

    if (!fullName && !mssv && !rawEmail) return;
    totalK12 += 1;

    if ((mssv && trungMsv.has(mssv)) || (email && trungEmail.has(email))) {
      excludedTrungToeic += 1;
      return;
    }

    if (!email || !STRICT_EMAIL_RE.test(email)) {
      skippedInvalid.push({
        rowNumber: rn,
        fullName,
        mssv,
        rawEmail,
        reason: "Sai định dạng email",
      });
      return;
    }

    const domain = email.split("@")[1] || "";
    if (TYPO_DOMAIN_RE.test(domain)) {
      skippedInvalid.push({
        rowNumber: rn,
        fullName,
        mssv,
        rawEmail,
        reason: `Sai đuôi/tên miền gõ nhầm (${domain})`,
      });
      return;
    }

    if (seenEmails.has(email)) {
      skippedDuplicates.push({
        rowNumber: rn,
        fullName,
        mssv,
        rawEmail,
        reason: "Trùng email trong danh sách",
      });
      return;
    }

    seenEmails.add(email);
    validRecipients.push({ rowNumber: rn, fullName, mssv, major, email });
  });

  return {
    totalK12,
    excludedTrungToeic,
    validRecipients,
    skippedInvalid,
    skippedDuplicates,
  };
}

function resolveTransportMode(): "API" | "SMTP" | "NONE" {
  if ((process.env.ADMIN_NOTICE_API_SECRET || "").trim().length >= 24) {
    return "API";
  }
  const gmailUser = (process.env.GMAIL_USER || "").trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || "").trim().replace(/\s+/g, "");
  if (gmailUser && gmailPass) {
    return "SMTP";
  }
  return "NONE";
}

async function sendOne(
  mode: "API" | "SMTP",
  payload: ReturnType<typeof buildPromoEmailPayload>,
  apiUrl: string
): Promise<{
  ok: boolean;
  status: string;
  messageId?: string | null;
  error?: string;
  isQuota?: boolean;
  isAuthOrLock?: boolean;
  isPermanent?: boolean;
  skippedDuplicate?: boolean;
}> {
  if (mode === "API") {
    const secret = (process.env.ADMIN_NOTICE_API_SECRET || "").trim();
    const res = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-notice-secret": secret,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      messageId?: string;
      error?: string;
      isQuotaExceeded?: boolean;
      skippedDuplicate?: boolean;
    };
    const errText = data.error || (res.ok ? "" : `HTTP ${res.status}`);
    const errKind = classifyEmailError(errText);
    return {
      ok: res.ok && Boolean(data.ok),
      status: data.status || (res.ok ? "SENT" : `HTTP_${res.status}`),
      messageId: data.messageId ?? null,
      error: errText || undefined,
      isQuota: res.status === 429 || Boolean(data.isQuotaExceeded) || errKind === "QUOTA",
      isAuthOrLock: isGmailAuthOrLockError(errText),
      isPermanent: data.status === "PERMANENT_FAILURE" || errKind === "PERMANENT",
      skippedDuplicate: Boolean(data.skippedDuplicate),
    };
  }

  const user = (process.env.GMAIL_USER || "").trim();
  const pass = (process.env.GMAIL_APP_PASSWORD || "").trim().replace(/\s+/g, "");
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    const { text, html } = buildPlainTextAndHtml(payload);
    const info = await transporter.sendMail({
      from: { name: "Learn on FBU", address: user },
      replyTo: { name: "Learn on FBU", address: user },
      to: payload.toEmail,
      subject: payload.subject,
      text,
      html,
      headers: {
        "Auto-Submitted": "auto-generated",
        "X-Auto-Response-Suppress": "OOF, AutoReply",
        "Content-Language": "vi",
      },
    });
    return {
      ok: true,
      status: "SENT",
      messageId: info.messageId || null,
    };
  } catch (err) {
    const errText = err instanceof Error ? err.message : String(err);
    const errKind = classifyEmailError(errText);
    return {
      ok: false,
      status:
        errKind === "QUOTA"
          ? "QUOTA_EXCEEDED"
          : errKind === "PERMANENT"
          ? "PERMANENT_FAILURE"
          : "FAILED",
      error: errText,
      isQuota: errKind === "QUOTA",
      isAuthOrLock: isGmailAuthOrLockError(errText),
      isPermanent: errKind === "PERMANENT",
    };
  } finally {
    transporter.close();
  }
}

async function main() {
  const excelPath = parseArg("file") || DEFAULT_EXCEL_PATH;
  const apiUrl = parseArg("api-url") || DEFAULT_API_URL;
  const statePath = parseArg("state") || DEFAULT_STATE_PATH;
  const isDryRun = hasFlag("dry-run");
  const isTestOnly = hasFlag("test-only");
  const isSendReal = hasFlag("send-real");
  const confirmTested = hasFlag("confirm-tested");

  if (!isDryRun && !isTestOnly && !isSendReal) {
    console.log(
      "Chưa chọn chế độ. Hãy dùng --dry-run, --test-only hoặc --send-real."
    );
    process.exit(1);
  }

  const state = loadState(statePath);
  const {
    totalK12,
    excludedTrungToeic,
    validRecipients,
    skippedInvalid,
    skippedDuplicates,
  } = await loadRecipients(excelPath);

  const alreadySentCount = validRecipients.filter(
    (r) => Boolean(state.sentEmails[r.email])
  ).length;
  const alreadyPermFailedCount = validRecipients.filter(
    (r) => Boolean(state.permanentFailedEmails[r.email])
  ).length;
  const queue = validRecipients.filter(
    (r) => !state.sentEmails[r.email] && !state.permanentFailedEmails[r.email]
  );

  const transportMode = resolveTransportMode();
  const samplePayload = buildPromoEmailPayload({
    fullName: "Nhóm hỗ trợ Learn on FBU",
    email: TEST_RECIPIENT,
    isTest: true,
  });

  if (isDryRun) {
    console.log("=== DRY RUN — QUẢNG BÁ LỚP TOEIC 30.000Đ ===");
    console.log(`File Excel: ${excelPath}`);
    console.log(`Tổng dòng K12_TACN2: ${totalK12}`);
    console.log(`Loại trừ Trung_TOEIC: ${excludedTrungToeic}`);
    console.log(`Số SV K12 TACN2 chưa trùng TOEIC: ${totalK12 - excludedTrungToeic}`);
    console.log(`Email hợp lệ duy nhất: ${validRecipients.length}`);
    console.log(`Email bỏ qua do sai định dạng/đuôi: ${skippedInvalid.length}`);
    for (const bad of skippedInvalid) {
      console.log(`  - Dòng ${bad.rowNumber} (${bad.mssv}): ${bad.rawEmail} -> ${bad.reason}`);
    }
    console.log(`Email trùng bị loại: ${skippedDuplicates.length}`);
    console.log(`Đã gửi trước đó (state): ${alreadySentCount}`);
    console.log(`Đã lỗi vĩnh viễn trước đó: ${alreadyPermFailedCount}`);
    console.log(`Còn lại có thể gửi: ${queue.length}`);
    console.log(`Kênh gửi phát hiện trên máy hiện tại: ${transportMode}`);
    console.log(
      `Nhịp gửi an toàn: >= ${MIN_DELAY_MS / 1000}s/thư | <= ${MAX_PER_MINUTE}/phút | <= ${MAX_PER_HOUR}/giờ | <= ${MAX_PER_24H}/24h`
    );
    console.log("\n--- XEM TRƯỚC NỘI DUNG THƯ TEST ---");
    console.log(`Tới: ${samplePayload.toEmail}`);
    console.log(`Loại (eventType): ${samplePayload.eventType}`);
    console.log(`Tiêu đề: ${samplePayload.subject}`);
    console.log(buildPlainTextAndHtml(samplePayload).text);
    return;
  }

  if (transportMode === "NONE") {
    console.error(
      "CHẶN AN TOÀN: Máy hiện tại chưa có ADMIN_NOTICE_API_SECRET (>= 24 ký tự) hoặc GMAIL_USER + GMAIL_APP_PASSWORD."
    );
    process.exit(2);
  }

  if (isTestOnly) {
    console.log(`Đang gửi 1 thư TEST tới ${TEST_RECIPIENT} qua ${transportMode}...`);
    const res = await sendOne(transportMode, samplePayload, apiUrl);
    if (!res.ok) {
      console.error("LỖI GỬI THƯ TEST:", res.error || res.status);
      process.exit(3);
    }
    state.testPassedAt = new Date().toISOString();
    state.testRecipient = TEST_RECIPIENT;
    state.testMessageId = res.messageId ?? null;
    saveState(statePath, state);
    console.log("GỬI THƯ TEST THÀNH CÔNG:", JSON.stringify(res));
    return;
  }

  // --send-real
  if (!state.testPassedAt && !confirmTested) {
    console.error(
      `CHẶN AN TOÀN: Chưa ghi nhận thư test đạt tới ${TEST_RECIPIENT}. Hãy chạy --test-only trước.`
    );
    process.exit(4);
  }

  let sentThisRun = 0;
  let skippedThisRun = 0;
  let consecutiveErrors = 0;
  let permBouncesThisRun = 0;
  let stopReason: string | null = null;
  let lastRawError: string | null = null;

  for (let i = 0; i < queue.length; i++) {
    const r = queue[i];
    const now = Date.now();
    // Dọn mốc cũ hơn 24h
    state.sentTimestampsMs = state.sentTimestampsMs.filter(
      (ts) => now - ts < 24 * 60 * 60_000
    );
    const sent24h = state.sentTimestampsMs.length;
    const sent1h = state.sentTimestampsMs.filter(
      (ts) => now - ts < 60 * 60_000
    ).length;
    const sent1m = state.sentTimestampsMs.filter(
      (ts) => now - ts < 60_000
    ).length;

    if (sent24h >= MAX_PER_24H) {
      stopReason = `Đạt giới hạn an toàn ${sent24h}/${MAX_PER_24H} thư trong 24 giờ.`;
      break;
    }
    if (sent1h >= MAX_PER_HOUR) {
      stopReason = `Đạt giới hạn an toàn ${sent1h}/${MAX_PER_HOUR} thư trong 1 giờ. Hãy chạy tiếp sau 1 giờ.`;
      break;
    }
    if (sent1m >= MAX_PER_MINUTE) {
      const oldestInMin = Math.min(
        ...state.sentTimestampsMs.filter((ts) => now - ts < 60_000)
      );
      const waitMs = Math.max(1000, 61_000 - (now - oldestInMin));
      await sleep(waitMs);
    }

    const payload = buildPromoEmailPayload({
      fullName: r.fullName,
      email: r.email,
      isTest: false,
    });
    const res = await sendOne(transportMode, payload, apiUrl);

    if (res.ok) {
      consecutiveErrors = 0;
      state.sentEmails[r.email] = {
        sentAt: new Date().toISOString(),
        messageId: res.messageId ?? null,
        status: res.status,
      };
      if (res.skippedDuplicate) {
        skippedThisRun += 1;
        console.log(`[SKIP-DUP] ${r.email} (${res.status})`);
      } else {
        sentThisRun += 1;
        state.sentTimestampsMs.push(Date.now());
        console.log(
          `[SENT ${sentThisRun}] ${r.email} -> ${res.status} (${res.messageId || "ok"})`
        );
      }
      saveState(statePath, state);
    } else {
      lastRawError = res.error || res.status;
      if (res.isAuthOrLock) {
        stopReason = `Gmail báo lỗi khóa/xác minh/đăng nhập — dừng ngay!`;
        saveState(statePath, state);
        break;
      }
      if (res.isQuota) {
        stopReason = `Gmail báo chạm giới hạn (quota/429) — dừng ngay!`;
        saveState(statePath, state);
        break;
      }
      if (res.isPermanent) {
        permBouncesThisRun += 1;
        state.permanentFailedEmails[r.email] = {
          failedAt: new Date().toISOString(),
          error: lastRawError,
        };
        saveState(statePath, state);
        console.warn(`[PERM-FAIL] ${r.email}: ${lastRawError}`);
        if (permBouncesThisRun >= MAX_PERMANENT_BOUNCES_PER_RUN) {
          stopReason = `Quá nhiều thư trả về vĩnh viễn (${permBouncesThisRun}) trong một lần chạy — dừng ngay!`;
          break;
        }
      } else {
        consecutiveErrors += 1;
        console.error(`[ERROR] ${r.email}: ${lastRawError}`);
        if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
          stopReason = `Gặp ${consecutiveErrors} lỗi liên tiếp — dừng ngay!`;
          break;
        }
      }
    }

    if (i < queue.length - 1) {
      await sleep(MIN_DELAY_MS);
    }
  }

  const remaining = validRecipients.filter(
    (r) => !state.sentEmails[r.email] && !state.permanentFailedEmails[r.email]
  ).length;
  console.log("\n=== TỔNG KẾT GỬI QUẢNG BÁ TOEIC ===");
  console.log(`Đã gửi thành công lượt này: ${sentThisRun}`);
  console.log(`Bỏ qua trùng lặp: ${skippedThisRun}`);
  console.log(`Tổng đã gửi lũy kế: ${Object.keys(state.sentEmails).length}`);
  console.log(`Còn lại chưa gửi: ${remaining}`);
  if (stopReason) {
    console.log(`Lý do dừng: ${stopReason}`);
    if (lastRawError) console.log(`Lỗi nguyên văn: ${lastRawError}`);
    process.exit(5);
  }
}

main().catch((err) => {
  console.error("LỖI SCRIPT:", err);
  process.exit(1);
});

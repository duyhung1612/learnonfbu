import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
  formatDailyExhaustedMessage,
  formatDailyRemainingText,
  formatVietnamResetLabel,
  formatVietnamResetShortDate,
  getVietnamDayBoundsUtc,
  resolveStudentDailyMaxAttempts,
  resolveStudentEffectiveMaxAttempts,
  summarizeDailyAttempts,
} from "../src/lib/daily-attempts";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

test("Hằng số giới hạn mới: Thường 3/ngày/bài, Premium 20/ngày/bài", () => {
  assert.equal(STANDARD_STUDENT_DAILY_MAX_ATTEMPTS, 3);
  assert.equal(PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS, 20);
  assert.equal(resolveStudentDailyMaxAttempts(false), 3);
  assert.equal(resolveStudentDailyMaxAttempts(true), 20);
});

test("Không bị nâng giới hạn bởi Exam.maxAttempts cũ hoặc extraAttempts cũ", () => {
  for (const oldMax of [1, 2, 3, 5, 10, 20, 50]) {
    assert.equal(
      resolveStudentEffectiveMaxAttempts({
        baseMaxAttempts: oldMax,
        extraAttempts: 3,
        isPremium: false,
      }),
      3
    );
    assert.equal(
      resolveStudentEffectiveMaxAttempts({
        baseMaxAttempts: oldMax,
        extraAttempts: 10,
        isPremium: true,
      }),
      20
    );
  }
});

test("Ranh giới 00:00 giờ Việt Nam (UTC+7) và không cộng dồn lượt sang hôm sau", () => {
  const beforeMidnightVn = new Date("2026-12-22T16:59:59Z"); // 23:59:59 VN
  const atMidnightVn = new Date("2026-12-22T17:00:00Z"); // 00:00:00 23/12 VN

  const boundsDay1 = getVietnamDayBoundsUtc(beforeMidnightVn);
  assert.equal(boundsDay1.dateKey, "2026-12-22");
  assert.equal(boundsDay1.startUtc.toISOString(), "2026-12-21T17:00:00.000Z");
  assert.equal(boundsDay1.nextDayStartUtc.toISOString(), "2026-12-22T17:00:00.000Z");

  const boundsDay2 = getVietnamDayBoundsUtc(atMidnightVn);
  assert.equal(boundsDay2.dateKey, "2026-12-23");

  // Hôm qua chưa làm lượt nào -> hôm nay vẫn chỉ tối đa 3 (không cộng dồn thành 6)
  const day1Summary = summarizeDailyAttempts({
    attempts: [
      { startedAt: "2026-12-21T17:00:00.000Z", status: "SUBMITTED" },
      { startedAt: "2026-12-22T05:00:00.000Z", status: "SUBMITTED" },
      { startedAt: "2026-12-22T16:59:59.000Z", status: "SUBMITTED" },
    ],
    isPremium: false,
    now: beforeMidnightVn,
  });
  assert.equal(day1Summary.usedToday, 3);
  assert.equal(day1Summary.remainingToday, 0);
  assert.equal(day1Summary.exhaustedToday, true);

  // Sang 00:00 giờ VN ngày 23/12 -> reset về 3/3, lượt cũ ngày 22 vẫn không bị xóa và không tính vào ngày 23
  const day2Summary = summarizeDailyAttempts({
    attempts: [
      { startedAt: "2026-12-21T17:00:00.000Z", status: "SUBMITTED" },
      { startedAt: "2026-12-22T05:00:00.000Z", status: "SUBMITTED" },
      { startedAt: "2026-12-22T16:59:59.000Z", status: "SUBMITTED" },
    ],
    isPremium: false,
    now: atMidnightVn,
  });
  assert.equal(day2Summary.usedToday, 0);
  assert.equal(day2Summary.remainingToday, 3);
  assert.equal(day2Summary.exhaustedToday, false);
  assert.equal(day2Summary.dailyMaxAttempts, 3);
});

test("Tính riêng theo từng bài: hết lượt bài A nhưng bài B vẫn còn đủ lượt", () => {
  const now = new Date("2026-12-22T05:00:00.000Z");
  const examA = summarizeDailyAttempts({
    attempts: [
      { startedAt: "2026-12-22T01:00:00.000Z", status: "SUBMITTED" },
      { startedAt: "2026-12-22T02:00:00.000Z", status: "SUBMITTED" },
      { startedAt: "2026-12-22T03:00:00.000Z", status: "AUTO_SUBMITTED" },
    ],
    isPremium: false,
    now,
  });
  const examB = summarizeDailyAttempts({
    attempts: [],
    isPremium: false,
    now,
  });
  assert.equal(examA.exhaustedToday, true);
  assert.equal(examA.remainingToday, 0);
  assert.equal(examB.exhaustedToday, false);
  assert.equal(examB.remainingToday, 3);
});

test("Đã làm quá giới hạn mới trong hôm nay (vd 5 lượt dưới luật cũ): khóa hôm nay, mai reset theo giới hạn mới", () => {
  const today = new Date("2026-12-22T06:00:00.000Z");
  const tomorrow = new Date("2026-12-22T17:00:00.000Z"); // 00:00 23/12 VN
  const fiveToday = [1, 2, 3, 4, 5].map((h) => ({
    startedAt: `2026-12-22T0${h}:00:00.000Z`,
    status: "SUBMITTED",
  }));

  const sToday = summarizeDailyAttempts({ attempts: fiveToday, isPremium: false, now: today });
  assert.equal(sToday.usedToday, 5);
  assert.equal(sToday.dailyMaxAttempts, 3);
  assert.equal(sToday.remainingToday, 0);
  assert.equal(sToday.overLimitToday, true);
  assert.equal(sToday.exhaustedToday, true);

  const msg = formatDailyExhaustedMessage(
    sToday.usedToday,
    sToday.dailyMaxAttempts,
    sToday.nextDayStartUtc
  );
  assert.ok(msg.includes("5/3"));
  assert.ok(msg.includes("00:00 ngày 23/12/2026 (giờ Việt Nam)"));
  assert.ok(msg.includes("không cộng dồn"));

  const sTomorrow = summarizeDailyAttempts({ attempts: fiveToday, isPremium: false, now: tomorrow });
  assert.equal(sTomorrow.usedToday, 0);
  assert.equal(sTomorrow.remainingToday, 3);
  assert.equal(sTomorrow.overLimitToday, false);
  assert.equal(sTomorrow.exhaustedToday, false);
});

test("Premium hết hạn: áp dụng ngay giới hạn 3/ngày/bài ở lần kiểm tra tiếp theo", () => {
  const now = new Date("2026-12-22T06:00:00.000Z");
  const oneAttempt = [{ startedAt: "2026-12-22T01:00:00.000Z", status: "SUBMITTED" }];
  const twoAttempts = [1, 2].map((h) => ({
    startedAt: `2026-12-22T0${h}:00:00.000Z`,
    status: "SUBMITTED",
  }));
  const fourAttempts = [1, 2, 3, 4].map((h) => ({
    startedAt: `2026-12-22T0${h}:00:00.000Z`,
    status: "SUBMITTED",
  }));

  // Khi còn Premium: 1 -> 19/20, 4 -> 16/20
  assert.equal(
    summarizeDailyAttempts({ attempts: oneAttempt, isPremium: true, now }).remainingToday,
    19
  );
  assert.equal(
    summarizeDailyAttempts({ attempts: fourAttempts, isPremium: true, now }).remainingToday,
    16
  );

  // Sau khi Premium hết hạn: 1 -> 2/3, 2 -> 1/3, 4 -> 0/3 (khóa ngay)
  const after1 = summarizeDailyAttempts({ attempts: oneAttempt, isPremium: false, now });
  assert.equal(after1.dailyMaxAttempts, 3);
  assert.equal(after1.remainingToday, 2);
  assert.equal(after1.exhaustedToday, false);
  assert.equal(formatDailyRemainingText(after1.remainingToday, after1.dailyMaxAttempts), "Còn 2/3 lượt hôm nay");

  const after2 = summarizeDailyAttempts({ attempts: twoAttempts, isPremium: false, now });
  assert.equal(after2.dailyMaxAttempts, 3);
  assert.equal(after2.remainingToday, 1);
  assert.equal(after2.exhaustedToday, false);
  assert.equal(formatDailyRemainingText(after2.remainingToday, after2.dailyMaxAttempts), "Còn 1/3 lượt hôm nay");

  const after4 = summarizeDailyAttempts({ attempts: fourAttempts, isPremium: false, now });
  assert.equal(after4.dailyMaxAttempts, 3);
  assert.equal(after4.remainingToday, 0);
  assert.equal(after4.exhaustedToday, true);
  assert.equal(after4.overLimitToday, true);
  assert.equal(formatDailyRemainingText(after4.remainingToday, after4.dailyMaxAttempts), "Còn 0/3 lượt hôm nay");
});

test("Bỏ qua lượt đã xóa mềm (deletedAt) và vẫn cho tiếp tục lượt đang IN_PROGRESS", () => {
  const now = new Date("2026-12-22T06:00:00.000Z");
  const withDeleted = summarizeDailyAttempts({
    attempts: [
      { startedAt: "2026-12-22T01:00:00.000Z", status: "SUBMITTED", deletedAt: "2026-12-22T02:00:00.000Z" },
      { startedAt: "2026-12-22T03:00:00.000Z", status: "SUBMITTED" },
    ],
    isPremium: false,
    now,
  });
  assert.equal(withDeleted.usedToday, 1);
  assert.equal(withDeleted.remainingToday, 2);

  const activeLast = summarizeDailyAttempts({
    attempts: [
      { startedAt: "2026-12-22T01:00:00.000Z", status: "SUBMITTED" },
      { startedAt: "2026-12-22T02:00:00.000Z", status: "SUBMITTED" },
      { startedAt: "2026-12-22T03:00:00.000Z", status: "IN_PROGRESS" },
    ],
    isPremium: false,
    now,
  });
  assert.equal(activeLast.usedToday, 3);
  assert.equal(activeLast.remainingToday, 0);
  assert.equal(activeLast.exhaustedToday, false);
});

test("Chuỗi hiển thị lượt hôm nay và thời gian reset qua giao thừa", () => {
  assert.equal(formatDailyRemainingText(3, 3), "Còn 3/3 lượt hôm nay");
  assert.equal(formatDailyRemainingText(-3, 3), "Còn 0/3 lượt hôm nay");
  assert.equal(formatDailyRemainingText(20, 20), "Còn 20/20 lượt hôm nay");

  const nye = new Date("2026-12-31T16:30:00.000Z"); // 23:30 31/12/2026 VN
  const bounds = getVietnamDayBoundsUtc(nye);
  assert.equal(formatVietnamResetShortDate(bounds.nextDayStartUtc), "01/01");
  assert.equal(
    formatVietnamResetLabel(bounds.nextDayStartUtc),
    "00:00 ngày 01/01/2027 (giờ Việt Nam)"
  );
});

test("Kiểm tra bảo vệ API start route & khóa nút giao diện", () => {
  const root = path.resolve(__dirname, "..");
  const startRoute = fs.readFileSync(
    path.join(root, "src/app/api/student/exams/[id]/start/route.ts"),
    "utf8"
  );
  assert.ok(startRoute.includes("FOR UPDATE"), "Phải khóa dòng User để chống gọi API song song");
  assert.ok(startRoute.includes("appSetting.findUnique"), "Phải đọc premiumEnabled trực tiếp trong transaction");
  assert.ok(startRoute.includes("currentTodayCount >= txDailyMax"), "Phải chặn vượt lượt trong transaction");
  assert.ok(!startRoute.includes("request.json"), "API start không nhận tham số ghi đè giới hạn từ client");

  const examCard = fs.readFileSync(
    path.join(root, "src/components/StudentExamCard.tsx"),
    "utf8"
  );
  assert.ok(examCard.includes("isExhaustedToday ? (") && examCard.includes("disabled"));

  const startBtn = fs.readFileSync(
    path.join(root, "src/components/StudentExamStartButton.tsx"),
    "utf8"
  );
  assert.ok(startBtn.includes('data-testid="exam-start-button-locked"'));
  assert.ok(startBtn.includes("formatDailyRemainingText"));
});

test("Không còn chuỗi ghi cứng giới hạn cũ trong src/", () => {
  const root = path.resolve(__dirname, "..");
  const targets = [
    "src/components/TeacherClassesClient.tsx",
    "src/components/TeacherExamEditClient.tsx",
    "src/components/TeacherUploadWizard.tsx",
    "src/components/PremiumBenefitsCard.tsx",
    "src/components/StudentProfileClient.tsx",
  ];
  for (const rel of targets) {
    const content = fs.readFileSync(path.join(root, rel), "utf8");
    assert.ok(!/Thường\s*2\b/.test(content), `${rel} không được ghi cứng 'Thường 2'`);
    assert.ok(!/2\s*lượt\/ngày/.test(content), `${rel} không được ghi cứng '2 lượt/ngày'`);
    assert.ok(!/Premium\s*10\b/.test(content), `${rel} không được ghi cứng 'Premium 10'`);
    assert.ok(!/10\s*lượt\/ngày/.test(content), `${rel} không được ghi cứng '10 lượt/ngày'`);
    assert.ok(!/gấp\s*5\s*lần\s*thường/i.test(content), `${rel} không được ghi 'gấp 5 lần thường'`);
    assert.ok(!/hơn\s*3\s*lần\s*thường/i.test(content), `${rel} không được ghi 'hơn 3 lần thường'`);
  }
});

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

import assert from "node:assert/strict";
import {
  buildOrderedQuestionIds,
  buildShuffledChoiceOrders,
  canPremiumShuffleExam,
  isQuickReviewSize,
} from "../src/lib/premium-shuffle";
import {
  checkNicknameCooldown,
  resolveEffectiveNicknameStyle,
  validateStudentNickname,
} from "../src/lib/nickname";
import { computeAttemptBreakdown } from "../src/lib/grading";
import { buildLeaderboardViewerPayload } from "../src/lib/gamification";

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

// 1. Quyền tráo câu Premium & bài kiểm tra chính thức
test("Sinh viên thường không bao giờ được tráo câu (cả ôn tập lẫn kiểm tra chính thức)", () => {
  assert.equal(
    canPremiumShuffleExam({
      isPremium: false,
      revealMode: "PRACTICE_IMMEDIATE",
      allowPremiumShuffle: true,
    }),
    false
  );
  assert.equal(
    canPremiumShuffleExam({
      isPremium: false,
      revealMode: "EXAM_AFTER_SUBMIT",
      allowPremiumShuffle: true,
    }),
    false
  );
  assert.equal(
    canPremiumShuffleExam({
      isPremium: false,
      revealMode: "EXAM_AFTER_CLOSE",
      allowPremiumShuffle: true,
    }),
    false
  );
});

test("Premium được tráo mặc định ở bài ôn tập", () => {
  assert.equal(
    canPremiumShuffleExam({
      isPremium: true,
      revealMode: "PRACTICE_IMMEDIATE",
      allowPremiumShuffle: false,
    }),
    true
  );
});

test("Bài kiểm tra chính thức chỉ cho Premium tráo khi GV/Admin bật allowPremiumShuffle", () => {
  assert.equal(
    canPremiumShuffleExam({
      isPremium: true,
      revealMode: "EXAM_AFTER_SUBMIT",
      allowPremiumShuffle: false,
    }),
    false
  );
  assert.equal(
    canPremiumShuffleExam({
      isPremium: true,
      revealMode: "EXAM_AFTER_SUBMIT",
      allowPremiumShuffle: true,
    }),
    true
  );
  assert.equal(
    canPremiumShuffleExam({
      isPremium: true,
      revealMode: "EXAM_AFTER_CLOSE",
      allowPremiumShuffle: false,
    }),
    false
  );
  assert.equal(
    canPremiumShuffleExam({
      isPremium: true,
      revealMode: "EXAM_AFTER_CLOSE",
      allowPremiumShuffle: true,
    }),
    true
  );
});

test("Tráo câu giữ nguyên phân phần, giữ nhóm đoạn văn Reading và chắc chắn đổi thứ tự", () => {
  const questions = [
    { id: "mc1", questionType: "MULTIPLE_CHOICE", choices: [{ id: "mc1a" }, { id: "mc1b" }, { id: "mc1c" }, { id: "mc1d" }] },
    { id: "mc2", questionType: "MULTIPLE_CHOICE", choices: [{ id: "mc2a" }, { id: "mc2b" }, { id: "mc2c" }, { id: "mc2d" }] },
    { id: "mc3", questionType: "MULTIPLE_CHOICE", choices: [{ id: "mc3a" }, { id: "mc3b" }, { id: "mc3c" }, { id: "mc3d" }] },
    { id: "r1", questionType: "READING", readingPassage: "Passage A", choices: [{ id: "r1a" }, { id: "r1b" }] },
    { id: "r2", questionType: "READING", readingPassage: "Passage A", choices: [{ id: "r2a" }, { id: "r2b" }] },
    { id: "r3", questionType: "READING", readingPassage: "Passage B", choices: [{ id: "r3a" }, { id: "r3b" }] },
  ];
  const orig = questions.map((q) => q.id);
  const shuffled = buildOrderedQuestionIds({
    questions,
    shuffleQuestions: true,
    ensureChangedFrom: orig,
  });
  assert.equal(shuffled.length, orig.length);
  assert.notDeepEqual(shuffled, orig);
  assert.deepEqual([...shuffled].sort(), [...orig].sort());
  // MC luôn nằm trước READING
  const lastMcIdx = Math.max(
    shuffled.indexOf("mc1"),
    shuffled.indexOf("mc2"),
    shuffled.indexOf("mc3")
  );
  const firstReadIdx = Math.min(
    shuffled.indexOf("r1"),
    shuffled.indexOf("r2"),
    shuffled.indexOf("r3")
  );
  assert.ok(lastMcIdx < firstReadIdx);
  // Hai câu cùng đoạn văn Passage A luôn kề nhau
  assert.equal(Math.abs(shuffled.indexOf("r1") - shuffled.indexOf("r2")), 1);
});

test("Tráo đáp án A/B/C/D giữ nguyên match_<id> và chấm điểm theo đáp án gốc (choice.isCorrect)", () => {
  const questions = [
    {
      id: "q1",
      questionType: "MULTIPLE_CHOICE" as const,
      choices: [
        { id: "c1_a", isCorrect: false },
        { id: "c1_b", isCorrect: true },
        { id: "c1_c", isCorrect: false },
        { id: "c1_d", isCorrect: false },
      ],
    },
    {
      id: "q2",
      questionType: "MATCHING" as const,
      choices: [],
    },
  ];
  const shuffledChoices = buildShuffledChoiceOrders({
    questions,
    existingChoiceOrders: {
      q1: ["c1_a", "c1_b", "c1_c", "c1_d"],
      match_q2: ["def1", "def2"],
    },
    ensureChanged: true,
  });
  assert.notDeepEqual(shuffledChoices.q1, ["c1_a", "c1_b", "c1_c", "c1_d"]);
  assert.deepEqual([...shuffledChoices.q1].sort(), ["c1_a", "c1_b", "c1_c", "c1_d"]);
  assert.deepEqual(shuffledChoices.match_q2, ["def1", "def2"]);

  // Sinh viên chọn c1_b (đáp án đúng gốc) dù nó bị tráo sang vị trí khác
  const pickedChoiceId = "c1_b";
  const choiceById = new Map(questions[0].choices.map((c) => [c.id, c]));
  const isCorrect = Boolean(choiceById.get(pickedChoiceId)?.isCorrect);
  assert.equal(isCorrect, true);

  // Chấm điểm qua computeAttemptBreakdown
  const breakdown = computeAttemptBreakdown({
    sections: [{ type: "MULTIPLE_CHOICE", title: "MC", orderIndex: 1, points: 10 }],
    questions: [{ id: "q1", questionType: "MULTIPLE_CHOICE" }],
    answers: [
      {
        questionId: "q1",
        isCorrect,
        autoScoreRatio: isCorrect ? 1 : 0,
        manualScoreRatio: null,
        essayStatus: null,
        matchingAnswers: null,
      },
    ],
  });
  assert.equal(breakdown.totalScore, 10);
  assert.equal(breakdown.correctCount, 1);

  assert.equal(isQuickReviewSize(10), true);
  assert.equal(isQuickReviewSize(20), true);
  assert.equal(isQuickReviewSize(30), true);
  assert.equal(isQuickReviewSize(15), false);
});

// 2. Biệt danh sinh viên
const staff = [
  { fullName: "Nguyễn Duy Hưng", username: "GV_HUNG" },
  { fullName: "Trần Thị Mai", username: "ADMIN01" },
];

test("Biệt danh hợp lệ & bỏ trống được chấp nhận (kể cả tên Việt lành tính)", () => {
  assert.deepEqual(validateStudentNickname("", { staffIdentifiers: staff }), {
    ok: true,
    value: null,
  });
  assert.deepEqual(validateStudentNickname(null, { staffIdentifiers: staff }), {
    ok: true,
    value: null,
  });
  for (const good of [
    "Cá Voi Xanh",
    "Mèo Lớn",
    "Gấu Ngủ Ngon",
    "Cỏ Xanh FBU",
    "Minh Phúc",
    "Thu Cúc",
    "Đức Hải",
    "Đi Học Thôi",
    "Star_2026",
  ]) {
    const res = validateStudentNickname(good, { staffIdentifiers: staff });
    assert.equal(res.ok, true, `Expected valid: ${good}, got error: ${res.error}`);
  }
});

test("Biệt danh quá 20 ký tự bị chặn", () => {
  const res = validateStudentNickname("Một hai ba bốn năm sáu bảy tám");
  assert.equal(res.ok, false);
});

test("Biệt danh chứa SĐT, Gmail, link, tên miền bị chặn", () => {
  for (const bad of [
    "0356458178",
    "lh 035.645.8178",
    "+84 912345678",
    "abc@gmail.com",
    "lienhe gmail com",
    "my email here",
    "http://abc.vn",
    "https://zalo.me",
    "learnonfbu.com",
    "fb.com/test",
    "abc (dot) com",
    "zalo 12345",
  ]) {
    const res = validateStudentNickname(bad, { staffIdentifiers: staff });
    assert.equal(res.ok, false, `Expected blocked: ${bad}`);
  }
});

test("Biệt danh chứa từ tục hoặc mạo danh Admin/GV/tên GV thật bị chặn", () => {
  for (const bad of [
    "địt mẹ",
    "vcl qua",
    "fck you",
    "dm thằng",
    "ngu lắm",
    "l0n xon",
    "Admin FBU",
    "CSKH Ho Tro",
    "Giáo viên Anh",
    "Cô giáo Mai",
    "Thầy Hưng",
    "Nguyễn Duy Hưng",
    "Duy Hung",
    "GV_HUNG",
    "LearnOnFBU",
  ]) {
    const res = validateStudentNickname(bad, { staffIdentifiers: staff });
    assert.equal(res.ok, false, `Expected blocked: ${bad}`);
  }
});

test("Giới hạn đổi biệt danh: Thường 7 ngày, Premium 1 ngày", () => {
  const now = new Date("2026-12-22T03:00:00Z");
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const eightDaysAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000);
  const halfDayAgo = new Date(now.getTime() - 12 * 60 * 60 * 1000);

  // Thường đổi cách 2 ngày -> bị chặn
  assert.equal(
    checkNicknameCooldown({ nicknameUpdatedAt: twoDaysAgo, isPremium: false, now }).canChange,
    false
  );
  // Thường đổi cách 8 ngày -> được phép
  assert.equal(
    checkNicknameCooldown({ nicknameUpdatedAt: eightDaysAgo, isPremium: false, now }).canChange,
    true
  );
  // Premium đổi cách 12 giờ -> bị chặn
  assert.equal(
    checkNicknameCooldown({ nicknameUpdatedAt: halfDayAgo, isPremium: true, now }).canChange,
    false
  );
  // Premium đổi cách 2 ngày -> được phép
  assert.equal(
    checkNicknameCooldown({ nicknameUpdatedAt: twoDaysAgo, isPremium: true, now }).canChange,
    true
  );
});

test("Premium hết hạn: ẩn hiệu ứng màu/lấp lánh/biểu tượng của biệt danh", () => {
  const styled = resolveEffectiveNicknameStyle({
    nickname: "Cáo Vàng",
    nicknameColor: "gold",
    nicknameSparkle: true,
    nicknameIcon: "crown",
    isPremium: true,
  });
  assert.equal(styled.color, "gold");
  assert.equal(styled.sparkle, true);
  assert.equal(styled.icon, "crown");

  const expired = resolveEffectiveNicknameStyle({
    nickname: "Cáo Vàng",
    nicknameColor: "gold",
    nicknameSparkle: true,
    nicknameIcon: "crown",
    isPremium: false,
  });
  assert.equal(expired.nickname, "Cáo Vàng");
  assert.equal(expired.color, "default");
  assert.equal(expired.sparkle, false);
  assert.equal(expired.icon, "");
});

test("Ẩn tên Bảng Phong Thần: cả họ tên lẫn biệt danh đều không lộ công khai; GV/Admin thấy đủ họ tên + MSV + biệt danh", () => {
  const baseData = {
    monthKey: "2026-12",
    period: "month" as const,
    sortBy: "diligence" as const,
    settings: {
      top1BonusPoints: 5,
      top2BonusPoints: 3,
      top3BonusPoints: 2,
      teacherNote: "",
      premiumEnabled: true,
      christmasThemeEnabled: false,
      colorThemeEnabled: true,
      freeStudentMaxScore: 8,
      freeTeacherMaxUploadsPerDay: 5,
      supportEnabled: true,
      supportDisplayName: "CSKH",
      supportMessengerUrl: "",
      supportZaloPhone: "",
      supportBankInfo: "",
      googleFormAutoCreateEnabled: true,
      googleFormAutoPausedAt: null,
      googleFormAutoPauseReason: null,
      classCardThemeGlobal: null,
      leaderboardTheme: null,
      profileCheckEnabled: true,
      profileCheckVersion: 1,
      profileCheckStartedAt: null,
      sloganEnabled: true,
      sloganSpeedSeconds: 34,
    },
    isOfficiallyFinalized: false,
    canFinalizeMonth: false,
    mine: null,
    awards: [
      {
        id: "aw1",
        monthKey: "2026-12",
        rank: 1,
        userId: "u_hidden",
        diligencePoints: 200,
        bonusPoints: 5,
        awardedById: null,
        createdAt: new Date(),
        isHonorPreview: true,
        user: {
          id: "u_hidden",
          fullName: "Lê Bí Mật",
          username: "23009999",
          avatarUrl: null,
          isPremium: true,
          showOnLeaderboard: false,
          nickname: "Ẩn Danh Pro",
          nicknameColor: "gold",
          nicknameSparkle: true,
          nicknameIcon: "star",
          gender: "MALE" as const,
          equippedCharacter: null,
        },
      },
    ],
    ranked: [
      {
        userId: "u_hidden",
        fullName: "Lê Bí Mật",
        username: "23009999",
        avatarUrl: null,
        isPremium: true,
        showOnLeaderboard: false,
        nickname: "Ẩn Danh Pro",
        nicknameColor: "gold",
        nicknameSparkle: true,
        nicknameIcon: "star",
        gender: "MALE" as const,
        equippedCharacter: {},
        classes: ["TA1"],
        currentStreak: 5,
        longestStreak: 10,
        activeDaysCount: 5,
        diligencePoints: 200,
        allTimeDiligencePoints: 200,
        breakdown: { total: 200, practice: 100, exam: 100, onTime: 0, review: 0, bug: 0, streakBonus: 0 },
        examTotalScore: 9,
        examAvgScore: 9,
        weightedExamAvg: 8,
        bestExamScore: 9,
        completedExamsCount: 1,
        submittedAttemptsCount: 1,
        accuracyPercent: 90,
        lastActivityAtMs: Date.now(),
        badges: [],
        monthlyWinsCount: 0,
        rank: 1,
        bonusPoints: 5,
        title: { label: "Trạng Nguyên FBU", icon: "👑", tier: "gold" as const },
      },
      {
        userId: "u_public",
        fullName: "Phạm Công Khai",
        username: "23001111",
        avatarUrl: null,
        isPremium: false,
        showOnLeaderboard: true,
        nickname: "Mèo Lớn",
        nicknameColor: null,
        nicknameSparkle: false,
        nicknameIcon: null,
        gender: "FEMALE" as const,
        equippedCharacter: {},
        classes: ["TA1"],
        currentStreak: 2,
        longestStreak: 2,
        activeDaysCount: 2,
        diligencePoints: 100,
        allTimeDiligencePoints: 100,
        breakdown: { total: 100, practice: 100, exam: 0, onTime: 0, review: 0, bug: 0, streakBonus: 0 },
        examTotalScore: 0,
        examAvgScore: 0,
        weightedExamAvg: 0,
        bestExamScore: 0,
        completedExamsCount: 0,
        submittedAttemptsCount: 0,
        accuracyPercent: 0,
        lastActivityAtMs: Date.now(),
        badges: [],
        monthlyWinsCount: 0,
        rank: 2,
        bonusPoints: 3,
        title: { label: "Bảng Nhãn FBU", icon: "🥈", tier: "silver" as const },
      },
    ],
  };

  const guestPayload = buildLeaderboardViewerPayload({
    data: baseData as unknown as Parameters<typeof buildLeaderboardViewerPayload>[0]["data"],
    viewerUserId: "",
    viewerRole: "GUEST",
  });
  assert.equal(guestPayload.ranked.length, 1);
  assert.equal(guestPayload.ranked[0].fullName, "Phạm Công Khai");
  assert.equal(guestPayload.ranked[0].nickname, "Mèo Lớn");
  assert.equal(guestPayload.ranked[0].username, "");
  assert.equal(guestPayload.awards.length, 0);

  const studentPayload = buildLeaderboardViewerPayload({
    data: baseData as unknown as Parameters<typeof buildLeaderboardViewerPayload>[0]["data"],
    viewerUserId: "u_other",
    viewerRole: "STUDENT",
  });
  assert.equal(studentPayload.ranked.length, 1);
  assert.equal(
    studentPayload.ranked.some(
      (r) => r.fullName === "Lê Bí Mật" || r.nickname === "Ẩn Danh Pro"
    ),
    false
  );

  // Giáo viên và Admin thấy đầy đủ cả họ tên thật + MSV + biệt danh
  const teacherPayload = buildLeaderboardViewerPayload({
    data: baseData as unknown as Parameters<typeof buildLeaderboardViewerPayload>[0]["data"],
    viewerUserId: "gv1",
    viewerRole: "TEACHER",
  });
  assert.equal(teacherPayload.ranked.length, 2);
  assert.equal(teacherPayload.ranked[0].fullName, "Lê Bí Mật");
  assert.equal(teacherPayload.ranked[0].username, "23009999");
  assert.equal(teacherPayload.ranked[0].nickname, "Ẩn Danh Pro");
});

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

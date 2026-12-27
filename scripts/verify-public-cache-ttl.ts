import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "../src/lib/cache-tags";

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

const root = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

test("Tất cả TTL số liệu công khai được chuẩn hóa đúng 5 phút (300 giây) trên Vercel Pro", () => {
  assert.equal(CACHE_TTL_SECONDS.homePublic, 300);
  assert.equal(CACHE_TTL_SECONDS.leaderboard, 300);
  assert.equal(CACHE_TTL_SECONDS.registerClasses, 300);
  assert.equal(CACHE_TTL_SECONDS.studentStatusCounts, 300);
  assert.equal(CACHE_TTL_SECONDS.peerStats, 300);
  assert.equal(CACHE_TTL_SECONDS.userSloganStats, 300);
});

test("Cache dùng chung trang chủ chứa đủ tổng SV, SV từng lớp, số bài từng lớp, tổng lượt nộp, GV, học phần và Top 3", () => {
  const homeData = read("src/lib/home-public-data.ts");
  assert.ok(homeData.includes("CACHE_TTL_SECONDS.homePublic"));
  assert.ok(homeData.includes("studentCount: monthBoard.ranked.length"));
  assert.ok(homeData.includes("teacherCount"));
  assert.ok(homeData.includes("moduleCount:"));
  assert.ok(homeData.includes("submittedAttemptCount"));
  assert.ok(homeData.includes("studentCount: cls._count.enrollments"));
  assert.ok(homeData.includes("examPreviews:"));
  assert.ok(homeData.includes("topThreeHero"));
});

test("Giá lớp, trạng thái mở/đóng lớp và hạn lớp vẫn đọc mới trực tiếp từ DB trên Trang chủ và Đăng ký", () => {
  const homeData = read("src/lib/home-public-data.ts");
  assert.ok(homeData.includes("export async function getHomePublicDataWithLivePricing()"));
  assert.ok(homeData.includes("getActiveSaleBatch()"));
  assert.ok(homeData.includes("liveClassPricingRows"));
  assert.ok(homeData.includes("materialPrice: true"));
  assert.ok(homeData.includes("materialPurchaseEnabled: true"));
  assert.ok(homeData.includes("isOpen: true"));

  const registerPage = read("src/app/register/page.tsx");
  assert.ok(registerPage.includes("liveBatch"));
  assert.ok(registerPage.includes("liveClassState"));
  assert.ok(!registerPage.includes("CACHE_TAGS.homePublic"));
  assert.ok(!registerPage.includes("CACHE_TAGS.saleBatches"));
});

test("Bảng Phong Thần công khai Top 20 dùng cache server 5 phút và Vercel CDN s-maxage=300", () => {
  const gamification = read("src/lib/gamification.ts");
  assert.ok(gamification.includes("revalidate: CACHE_TTL_SECONDS.leaderboard"));
  assert.ok(gamification.includes("tags: [CACHE_TAGS.leaderboard]"));

  const publicLb = read("src/app/api/public/leaderboard/route.ts");
  assert.ok(publicLb.includes("s-maxage=300"));
  assert.ok(publicLb.includes("stale-while-revalidate=600"));
  assert.ok(!publicLb.includes("s-maxage=1800"));
  assert.ok(publicLb.includes("LEADERBOARD_TOP_LIMIT"));

  const lbRoute = read("src/app/api/leaderboard/route.ts");
  assert.ok(lbRoute.includes("s-maxage=300"));
  assert.ok(lbRoute.includes('"private, no-store"'));

  const nextConfig = read("next.config.ts");
  assert.ok(nextConfig.includes("public/leaderboard$"));

  const lbClient = read("src/components/LeaderboardClient.tsx");
  assert.ok(lbClient.includes("5 * 60 * 1000"));
});

test("Thao tác thường xuyên không xóa sớm cache 30 phút nhưng vẫn làm mới trạng thái tài khoản & giá/hạn lớp", () => {
  const batches = read("src/app/api/admin/batches/route.ts");
  assert.ok(!batches.includes("CACHE_TAGS.homePublic"));
  assert.ok(!batches.includes("CACHE_TAGS.registerClasses"));
  assert.ok(batches.includes("CACHE_TAGS.saleBatches"));
  assert.ok(batches.includes("CACHE_TAGS.publicClasses"));

  const registerApi = read("src/app/api/auth/register/route.ts");
  assert.ok(!registerApi.includes("CACHE_TAGS.registerClasses"));
  assert.ok(registerApi.includes("CACHE_TAGS.studentStatusCounts"));

  const ordersApi = read("src/app/api/public/material-orders/route.ts");
  assert.ok(!ordersApi.includes("CACHE_TAGS.registerClasses"));
  assert.ok(ordersApi.includes("CACHE_TAGS.studentStatusCounts"));

  const claimApi = read("src/app/api/public/material-orders/claim-account/route.ts");
  assert.ok(!claimApi.includes("CACHE_TAGS.homePublic"));
  assert.ok(!claimApi.includes("CACHE_TAGS.leaderboard"));
  assert.ok(!claimApi.includes("CACHE_TAGS.registerClasses"));
  assert.ok(claimApi.includes("CACHE_TAGS.studentStatusCounts"));

  const batchReviewApi = read("src/app/api/teacher/students/batch-review/route.ts");
  assert.ok(!batchReviewApi.includes("CACHE_TAGS.homePublic"));
  assert.ok(!batchReviewApi.includes("CACHE_TAGS.leaderboard"));
  assert.ok(batchReviewApi.includes("CACHE_TAGS.studentStatusCounts"));

  const importApi = read("src/app/api/admin/users/import/route.ts");
  assert.ok(!importApi.includes("CACHE_TAGS.homePublic"));
  assert.ok(!importApi.includes("CACHE_TAGS.leaderboard"));
  assert.ok(importApi.includes("CACHE_TAGS.studentStatusCounts"));

  const createUserApi = read("src/app/api/admin/users/route.ts");
  assert.ok(!createUserApi.includes("CACHE_TAGS.homePublic"));
  assert.ok(!createUserApi.includes("CACHE_TAGS.leaderboard"));
  assert.ok(createUserApi.includes("CACHE_TAGS.studentStatusCounts"));

  const teacherStatusApi = read("src/app/api/teacher/students/[id]/status/route.ts");
  assert.ok(teacherStatusApi.includes('if (nextStatus !== "ACTIVE")'));
  assert.ok(teacherStatusApi.includes("CACHE_TAGS.studentStatusCounts"));
  assert.ok(!teacherStatusApi.includes("CACHE_TAGS.registerClasses"));

  const teacherClassStudentsApi = read("src/app/api/teacher/classes/[id]/students/route.ts");
  assert.ok(!teacherClassStudentsApi.includes("CACHE_TAGS.homePublic"));
  assert.ok(!teacherClassStudentsApi.includes("CACHE_TAGS.registerClasses"));

  const gformWebhook = read("src/app/api/webhooks/google-form-register/route.ts");
  assert.ok(!gformWebhook.includes("CACHE_TAGS.registerClasses"));
  assert.ok(gformWebhook.includes("CACHE_TAGS.studentStatusCounts"));

  const batchAccess = read("src/lib/batch-access.ts");
  assert.ok(!batchAccess.includes("CACHE_TAGS.registerClasses"));
  assert.ok(batchAccess.includes("CACHE_TAGS.studentStatusCounts"));

  const cskhServer = read("src/lib/cskh-server.ts");
  assert.ok(!cskhServer.includes("CACHE_TAGS.homePublic"));
  assert.ok(cskhServer.includes("CACHE_TAGS.publicClasses"));
  assert.ok(cskhServer.includes("CACHE_TAGS.saleBatches"));
});

test("Dữ liệu cá nhân, lớp/bài của sinh viên, điểm, lượt làm bài, thông báo và trạng thái tài khoản không bị lưu đệm 30 phút", () => {
  const authMe = read("src/app/api/auth/me/route.ts");
  assert.ok(authMe.includes("no-store"));

  const notif = read("src/app/api/notifications/route.ts");
  assert.ok(notif.includes("private, no-store"));

  const studentClasses = read("src/app/student/classes/page.tsx");
  assert.ok(studentClasses.includes('export const dynamic = "force-dynamic"'));
  assert.ok(studentClasses.includes("loadStudentClassesAndExams"));

  const studentExamsData = read("src/lib/student-exams-data.ts");
  assert.ok(studentExamsData.includes("prisma.classEnrollment.findMany"));
  assert.ok(studentExamsData.includes("getStudentExtraAttemptsMap"));

  const announcements = read("src/lib/announcements-server.ts");
  assert.ok(CACHE_TTL_SECONDS.announcements < 1800);
  assert.ok(announcements.includes("CACHE_TAGS.announcements"));
});

test("Animation và pet không bị tắt", () => {
  const layout = read("src/app/layout.tsx");
  assert.ok(layout.includes("MotionProvider"));
  assert.ok(layout.includes("DeferredLayoutEffects"));
  assert.ok(layout.includes("initialPetKey"));
  assert.ok(CACHE_TAGS.homePublic === "home-public");
});

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

/**
 * Chuẩn hóa tag và thời gian lưu cache (giây) để giảm Fluid Active CPU trên Vercel.
 * File thuần hằng số (không import next/cache) nên an toàn khi được dùng gián tiếp từ Client Component.
 * Dữ liệu cá nhân, điểm làm bài, trạng thái nộp bài, đăng nhập và thanh toán KHÔNG cache dùng chung.
 */
export const CACHE_TAGS = {
  homePublic: "home-public",
  leaderboard: "leaderboard",
  appSettings: "app-settings",
  publicClasses: "public-classes",
  classes: "classes",
  registerClasses: "register-classes",
  saleBatches: "sale-batches",
  studentStatusCounts: "student-status-counts",
  testAccountStats: "test-account-stats",
  peerStats: "peer-stats",
  accessLogActions: "access-log-actions",
  announcements: "announcements",
  slogans: "slogans",
  userSloganStats: "user-slogan-stats",
  examMeta: "exam-meta",
} as const;

export type CacheTagName = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

export const CACHE_TTL_SECONDS = {
  homePublic: 30 * 60, // 30 phút (tổng SV, SV từng lớp, số bài từng lớp, lượt nộp, GV, học phần, Top 3)
  leaderboard: 30 * 60, // 30 phút (Bảng Phong Thần công khai Top 20)
  appSettings: 12 * 60 * 60, // 12 giờ
  publicClasses: 12 * 60 * 60, // 12 giờ
  saleBatches: 12 * 60 * 60, // 12 giờ
  testAccountStats: 6 * 60 * 60, // 6 giờ
  accessLogActions: 6 * 60 * 60, // 6 giờ
  classesLite: 60 * 60, // 1 giờ
  studentStatusCounts: 30 * 60, // 30 phút
  peerStats: 30 * 60, // 30 phút
  registerClasses: 30 * 60, // 30 phút (số SV từng lớp trên trang đăng ký; giá & mở/đóng lớp luôn đọc mới)
  announcements: 15 * 60, // 15 phút (tự làm mới ngay khi Admin tạo/sửa/xóa)
  slogans: 30 * 60, // 30 phút (tự làm mới ngay khi Admin sửa danh sách slogan)
  userSloganStats: 30 * 60, // 30 phút cho thống kê slogan từng tài khoản (tách khỏi tag mẫu slogan)
  examMeta: 6 * 60 * 60, // 6 giờ (tự làm mới ngay khi GV tạo/sửa/xóa đề hoặc câu hỏi)
} as const;

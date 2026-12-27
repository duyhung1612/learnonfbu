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
  homePublic: 5 * 60, // 5 phút (tươi gấp 6 lần trên Vercel Pro, vẫn giữ tốc độ cache tức thì)
  leaderboard: 5 * 60, // 5 phút (Bảng Phong Thần công khai Top 20)
  appSettings: 60 * 60, // 1 giờ
  publicClasses: 60 * 60, // 1 giờ
  saleBatches: 60 * 60, // 1 giờ
  testAccountStats: 60 * 60, // 1 giờ
  accessLogActions: 60 * 60, // 1 giờ
  classesLite: 15 * 60, // 15 phút
  studentStatusCounts: 5 * 60, // 5 phút
  peerStats: 5 * 60, // 5 phút
  registerClasses: 5 * 60, // 5 phút (số SV từng lớp trên trang đăng ký; giá & mở/đóng lớp luôn đọc mới)
  announcements: 3 * 60, // 3 phút (tự làm mới ngay khi Admin tạo/sửa/xóa)
  slogans: 10 * 60, // 10 phút (tự làm mới ngay khi Admin sửa danh sách slogan)
  userSloganStats: 5 * 60, // 5 phút cho thống kê slogan từng tài khoản (tách khỏi tag mẫu slogan)
  examMeta: 60 * 60, // 1 giờ (tự làm mới ngay khi GV tạo/sửa/xóa đề hoặc câu hỏi)
} as const;

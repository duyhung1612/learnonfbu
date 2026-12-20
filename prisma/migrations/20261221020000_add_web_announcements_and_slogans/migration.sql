-- Add site-wide announcements, receipt tracking, and personalized slogan templates

-- CreateEnum
CREATE TYPE "AnnouncementPriority" AS ENUM ('NORMAL', 'IMPORTANT', 'URGENT');

-- CreateEnum
CREATE TYPE "AnnouncementTargetType" AS ENUM ('ALL', 'STUDENTS', 'TEACHERS', 'CLASS', 'SUBJECT');

-- CreateEnum
CREATE TYPE "AnnouncementDisplayMode" AS ENUM ('BANNER', 'MODAL', 'BELL_ONLY');

-- CreateEnum
CREATE TYPE "AnnouncementFrequency" AS ENUM ('ONCE', 'EVERY_LOGIN_UNTIL_ACK', 'UNTIL_END');

-- CreateEnum
CREATE TYPE "SloganCategory" AS ENUM ('WELCOME', 'GUEST', 'STUDY', 'STREAK', 'PROGRESS', 'PENDING', 'WEAK_AREA', 'EVENT');

-- CreateEnum
CREATE TYPE "SloganAudience" AS ENUM ('ALL', 'STUDENT', 'TEACHER', 'GUEST');

-- AlterTable
ALTER TABLE "AppSetting"
  ADD COLUMN IF NOT EXISTS "sloganEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "sloganSpeedSeconds" INTEGER NOT NULL DEFAULT 34;

-- CreateTable
CREATE TABLE IF NOT EXISTS "Announcement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "ctaLabel" TEXT,
    "ctaUrl" TEXT,
    "priority" "AnnouncementPriority" NOT NULL DEFAULT 'NORMAL',
    "targetType" "AnnouncementTargetType" NOT NULL DEFAULT 'ALL',
    "targetClassId" TEXT,
    "targetSubject" TEXT,
    "displayMode" "AnnouncementDisplayMode" NOT NULL DEFAULT 'BANNER',
    "frequency" "AnnouncementFrequency" NOT NULL DEFAULT 'ONCE',
    "requireAck" BOOLEAN NOT NULL DEFAULT false,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "showImmediately" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "contentVersion" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AnnouncementReceipt" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "ackedAt" TIMESTAMP(3),
    "lastSeenVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SloganTemplate" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "category" "SloganCategory" NOT NULL DEFAULT 'STUDY',
    "audience" "SloganAudience" NOT NULL DEFAULT 'ALL',
    "eventLabel" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SloganTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Announcement_isActive_isPinned_createdAt_idx" ON "Announcement"("isActive", "isPinned", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Announcement_targetType_targetClassId_idx" ON "Announcement"("targetType", "targetClassId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Announcement_startsAt_endsAt_idx" ON "Announcement"("startsAt", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AnnouncementReceipt_announcementId_userId_key" ON "AnnouncementReceipt"("announcementId", "userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnnouncementReceipt_userId_readAt_idx" ON "AnnouncementReceipt"("userId", "readAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnnouncementReceipt_announcementId_readAt_idx" ON "AnnouncementReceipt"("announcementId", "readAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnnouncementReceipt_announcementId_ackedAt_idx" ON "AnnouncementReceipt"("announcementId", "ackedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SloganTemplate_isActive_category_audience_idx" ON "SloganTemplate"("isActive", "category", "audience");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SloganTemplate_startsAt_endsAt_idx" ON "SloganTemplate"("startsAt", "endsAt");

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_targetClassId_fkey" FOREIGN KEY ("targetClassId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementReceipt" ADD CONSTRAINT "AnnouncementReceipt_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementReceipt" ADD CONSTRAINT "AnnouncementReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed default slogan templates (idempotent)
INSERT INTO "SloganTemplate" ("id", "text", "category", "audience", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES
    ('slg_guest_1', 'Chào mừng bạn đến với Learn on FBU — nền tảng luyện tập và kiểm tra trực tuyến dành cho sinh viên FBU!', 'GUEST', 'GUEST', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_guest_2', 'Học mỗi ngày một chút, vững vàng kiến thức cho mọi kỳ thi cùng Learn on FBU.', 'GUEST', 'GUEST', true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_welcome_1', 'Chào mừng {ten} đến với Learn on FBU — chúc bạn một buổi học thật hiệu quả!', 'WELCOME', 'ALL', true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_welcome_2', 'Learn on FBU đồng hành cùng {ten} trên hành trình học tập mỗi ngày!', 'WELCOME', 'STUDENT', true, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_study_1', '{ten} ơi, hôm nay ôn {hoc_phan} một chút nhé!', 'STUDY', 'STUDENT', true, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_study_2', 'Dành 10 phút luyện tập {hoc_phan} để nhớ lâu hơn nha {ten}!', 'STUDY', 'STUDENT', true, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_streak_1', 'Bạn đang học {hoc_phan}, làm thêm một bài để giữ chuỗi {chuoi} ngày nào!', 'STREAK', 'STUDENT', true, 7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_streak_2', 'Tuyệt vời {ten}! Bạn đang giữ chuỗi {chuoi} ngày học liên tiếp — tiếp tục phát huy nhé!', 'STREAK', 'STUDENT', true, 8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_progress_1', 'Tiến độ của {ten}: đã hoàn thành {tien_do} bài kiểm tra được giao.', 'PROGRESS', 'STUDENT', true, 9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_pending_1', '{ten} ơi, bạn còn {so_bai_chua_lam} bài chưa làm trong {hoc_phan} — thử sức ngay nhé!', 'PENDING', 'STUDENT', true, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_weak_1', '{ten} ơi, ôn lại phần còn yếu ({phan_yeu}) để lần kiểm tra tới tự tin hơn nhé!', 'WEAK_AREA', 'STUDENT', true, 11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_teacher_1', 'Cảm ơn {ten} đã đồng hành giảng dạy trên Learn on FBU — chúc buổi dạy nhiều năng lượng!', 'WELCOME', 'TEACHER', true, 12, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('slg_teacher_2', '{ten} đang phụ trách {hoc_phan} — theo dõi tiến độ lớp học thuận tiện ngay trên Learn on FBU.', 'STUDY', 'TEACHER', true, 13, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

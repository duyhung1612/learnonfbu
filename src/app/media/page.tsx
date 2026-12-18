import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import {
  MediaLibraryClient,
  MediaResourceItem,
  UploadedExamAudioItem,
} from "@/components/MediaLibraryClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Thư viện Nhạc, Phim & File nghe",
  description: "Tổng hợp link nhạc, phim và file nghe luyện tiếng Anh FBU.",
  canonicalPath: "/media",
  noIndex: true,
});

export default async function MediaLibraryPage() {
  const user = await requireUser();
  const isStaff = user.role === "ADMIN" || user.role === "TEACHER";

  const [rows, audioQuestions] = await Promise.all([
    prisma.mediaResource.findMany({
      where: isStaff
        ? undefined
        : {
            OR: [{ approvalStatus: "APPROVED" }, { createdById: user.id }],
          },
      orderBy: [{ approvalStatus: "asc" }, { createdAt: "desc" }],
      include: {
        creator: {
          select: { id: true, fullName: true, username: true, role: true },
        },
        practices: {
          where: { userId: user.id },
          select: { completedSteps: true, ownSentence: true, quizPassed: true },
        },
      },
    }),
    isStaff
      ? prisma.question.findMany({
          where: {
            audioFileKey: { not: null },
            exam: {
              deletedAt: null,
              ...(user.role === "TEACHER"
                ? {
                    OR: [
                      { creatorId: user.id },
                      { collaborators: { some: { teacherId: user.id } } },
                      { allowedClasses: { some: { class: { teacherId: user.id } } } },
                    ],
                  }
                : {}),
            },
          },
          orderBy: [{ exam: { updatedAt: "desc" } }, { orderIndex: "asc" }],
          select: {
            id: true,
            orderIndex: true,
            audioFileName: true,
            audioFileKey: true,
            audioFileSize: true,
            audioMimeType: true,
            exam: {
              select: {
                id: true,
                title: true,
                shareCode: true,
                status: true,
                updatedAt: true,
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const audioGroupMap = new Map<string, UploadedExamAudioItem>();
  for (const q of audioQuestions) {
    if (!q.audioFileKey) continue;
    const key = `${q.exam.id}::${q.audioFileKey}`;
    const existing = audioGroupMap.get(key);
    if (existing) {
      if (!existing.questionOrders.includes(q.orderIndex)) {
        existing.questionOrders.push(q.orderIndex);
      }
    } else {
      audioGroupMap.set(key, {
        id: key,
        fileName: q.audioFileName || "file-nghe.mp3",
        fileSize: q.audioFileSize ?? null,
        mimeType: q.audioMimeType ?? null,
        examId: q.exam.id,
        examTitle: q.exam.title,
        examShareCode: q.exam.shareCode,
        examStatus: q.exam.status,
        questionOrders: [q.orderIndex],
        updatedAt: q.exam.updatedAt.toISOString(),
      });
    }
  }
  const uploadedAudioFiles = Array.from(audioGroupMap.values()).map((item) => ({
    ...item,
    questionOrders: [...item.questionOrders].sort((a, b) => a - b),
  }));

  const initialItems: MediaResourceItem[] = rows.map((r) => {
    const p = r.practices[0];
    return {
      id: r.id,
      title: r.title,
      kind: r.kind,
      level: r.level,
      language: r.language,
      externalUrl: r.externalUrl,
      description: r.description,
      lyricsOrNotes: r.lyricsOrNotes,
      quizQuestion: r.quizQuestion,
      quizOptions: Array.isArray(r.quizOptions) ? (r.quizOptions as string[]) : [],
      approvalStatus: r.approvalStatus,
      createdById: r.createdById,
      creator: r.creator,
      myCompletedSteps:
        p && Array.isArray(p.completedSteps)
          ? (p.completedSteps as number[])
          : [],
      myOwnSentence: p?.ownSentence || "",
      myQuizPassed: Boolean(p?.quizPassed),
    };
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Kho link giải trí gợi ý (Nhạc &amp; Phim)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Chỉ lưu đường dẫn giải trí ngoài (YouTube, TikTok...) do giáo viên và sinh viên gợi ý để tự luyện nghe theo 4 bước —{" "}
            <strong>không phải kho lưu file nghe .mp3/.wav của bài kiểm tra</strong>.
            {isStaff
              ? ' Giáo viên có thể mở tab "File nghe đã tải lên" bên dưới để xem danh sách file .mp3/.wav/.m4a đã gắn vào các đề thi.'
              : ""}
          </p>
        </div>

        <MediaLibraryClient
          initialItems={initialItems}
          uploadedAudioFiles={uploadedAudioFiles}
          currentUserId={user.id}
          isStaff={isStaff}
        />
      </main>
    </div>
  );
}

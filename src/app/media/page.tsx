import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import {
  MediaLibraryClient,
  MediaResourceItem,
} from "@/components/MediaLibraryClient";

export const dynamic = "force-dynamic";

export default async function MediaLibraryPage() {
  const user = await requireUser();
  const isStaff = user.role === "ADMIN" || user.role === "TEACHER";

  const rows = await prisma.mediaResource.findMany({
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
  });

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
            Kho nhạc &amp; phim học ngoại ngữ
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Học qua bài hát, phim/show và video shadowing theo đúng 4 bước. Giáo viên thêm link trực tiếp; học viên có thể chia sẻ link hay để giáo viên duyệt cho cả lớp cùng học.
          </p>
        </div>

        <MediaLibraryClient
          initialItems={initialItems}
          currentUserId={user.id}
          isStaff={isStaff}
        />
      </main>
    </div>
  );
}

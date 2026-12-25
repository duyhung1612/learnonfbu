import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { isOwnedDraftSourceKey } from "@/lib/storage";

const draftPayloadSchema = z.object({
  draftId: z.string().trim().min(1).max(120).optional().nullable(),
  title: z.string().trim().max(200).optional().default(""),
  currentStep: z.number().int().min(1).max(5).default(2),
  sourceFileName: z.string().max(300).nullable().optional(),
  sourceFileType: z.string().max(60).nullable().optional(),
  sourceFileKey: z.string().max(600).nullable().optional(),
  sourceFileSize: z.number().int().min(0).max(100_000_000).nullable().optional(),
  questionCount: z.number().int().min(0).max(2000).default(0),
  payload: z.record(z.string(), z.unknown()),
});

export async function GET() {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const drafts = await prisma.examUploadDraft.findMany({
    where: {
      teacherId: guard.user.id,
      publishedExamId: null,
    },
    orderBy: { updatedAt: "desc" },
    take: 20,
    select: {
      id: true,
      title: true,
      currentStep: true,
      sourceFileName: true,
      sourceFileType: true,
      questionCount: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({
    drafts: drafts.map((d) => ({
      ...d,
      updatedAt: d.updatedAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const rawText = await request.text().catch(() => "");
  if (!rawText || rawText.length > 4_000_000) {
    return NextResponse.json(
      { error: "Dữ liệu bản nháp quá lớn hoặc không hợp lệ." },
      { status: 400 }
    );
  }

  let body: unknown = null;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON bản nháp không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = draftPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu bản nháp không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (
    d.sourceFileKey &&
    !isOwnedDraftSourceKey(d.sourceFileKey, guard.user.id, guard.user.role)
  ) {
    return NextResponse.json(
      { error: "Khóa file nguồn của bản nháp không hợp lệ." },
      { status: 403 }
    );
  }

  if (d.draftId) {
    const existing = await prisma.examUploadDraft.findUnique({
      where: { id: d.draftId },
      select: { id: true, teacherId: true, publishedExamId: true },
    });

    if (existing) {
      if (existing.teacherId !== guard.user.id && guard.user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Bạn không có quyền sửa bản nháp này." },
          { status: 403 }
        );
      }
      if (existing.publishedExamId) {
        return NextResponse.json({
          id: existing.id,
          alreadyPublished: true,
          publishedExamId: existing.publishedExamId,
        });
      }
      const updated = await prisma.examUploadDraft.update({
        where: { id: existing.id },
        data: {
          title: d.title,
          currentStep: d.currentStep,
          sourceFileName: d.sourceFileName ?? null,
          sourceFileType: d.sourceFileType ?? null,
          sourceFileKey: d.sourceFileKey ?? null,
          sourceFileSize: d.sourceFileSize ?? null,
          questionCount: d.questionCount,
          payload: d.payload as Prisma.InputJsonValue,
        },
        select: { id: true, currentStep: true, updatedAt: true },
      });
      return NextResponse.json({
        id: updated.id,
        currentStep: updated.currentStep,
        updatedAt: updated.updatedAt.toISOString(),
      });
    }
  }

  const created = await prisma.examUploadDraft.create({
    data: {
      teacherId: guard.user.id,
      title: d.title,
      currentStep: d.currentStep,
      sourceFileName: d.sourceFileName ?? null,
      sourceFileType: d.sourceFileType ?? null,
      sourceFileKey: d.sourceFileKey ?? null,
      sourceFileSize: d.sourceFileSize ?? null,
      questionCount: d.questionCount,
      payload: d.payload as Prisma.InputJsonValue,
    },
    select: { id: true, currentStep: true, updatedAt: true },
  });

  return NextResponse.json(
    {
      id: created.id,
      currentStep: created.currentStep,
      updatedAt: created.updatedAt.toISOString(),
    },
    { status: 201 }
  );
}

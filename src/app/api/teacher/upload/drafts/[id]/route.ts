import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { isOwnedDraftSourceKey } from "@/lib/storage";

const updateSchema = z.object({
  title: z.string().trim().max(200).optional(),
  currentStep: z.number().int().min(1).max(5).optional(),
  sourceFileName: z.string().max(300).nullable().optional(),
  sourceFileType: z.string().max(60).nullable().optional(),
  sourceFileKey: z.string().max(600).nullable().optional(),
  sourceFileSize: z.number().int().min(0).max(100_000_000).nullable().optional(),
  questionCount: z.number().int().min(0).max(2000).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

async function handleUpdate(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const existing = await prisma.examUploadDraft.findUnique({
    where: { id },
    select: { id: true, teacherId: true, publishedExamId: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy bản nháp." }, { status: 404 });
  }
  if (existing.teacherId !== guard.user.id && guard.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Bạn không có quyền sửa bản nháp này." }, { status: 403 });
  }
  if (existing.publishedExamId) {
    return NextResponse.json({
      id: existing.id,
      alreadyPublished: true,
      publishedExamId: existing.publishedExamId,
    });
  }

  const rawText = await request.text().catch(() => "");
  if (!rawText || rawText.length > 4_000_000) {
    return NextResponse.json({ error: "Dữ liệu bản nháp không hợp lệ." }, { status: 400 });
  }
  let body: unknown = null;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "JSON không hợp lệ." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật bản nháp không hợp lệ." },
      { status: 400 }
    );
  }
  const d = parsed.data;
  if (
    d.sourceFileKey &&
    !isOwnedDraftSourceKey(d.sourceFileKey, guard.user.id, guard.user.role)
  ) {
    return NextResponse.json(
      { error: "Khóa file nguồn không hợp lệ." },
      { status: 403 }
    );
  }

  const updated = await prisma.examUploadDraft.update({
    where: { id },
    data: {
      ...(d.title !== undefined ? { title: d.title } : {}),
      ...(d.currentStep !== undefined ? { currentStep: d.currentStep } : {}),
      ...(d.sourceFileName !== undefined ? { sourceFileName: d.sourceFileName } : {}),
      ...(d.sourceFileType !== undefined ? { sourceFileType: d.sourceFileType } : {}),
      ...(d.sourceFileKey !== undefined ? { sourceFileKey: d.sourceFileKey } : {}),
      ...(d.sourceFileSize !== undefined ? { sourceFileSize: d.sourceFileSize } : {}),
      ...(d.questionCount !== undefined ? { questionCount: d.questionCount } : {}),
      ...(d.payload !== undefined ? { payload: d.payload as Prisma.InputJsonValue } : {}),
    },
    select: { id: true, currentStep: true, updatedAt: true },
  });

  return NextResponse.json({
    id: updated.id,
    currentStep: updated.currentStep,
    updatedAt: updated.updatedAt.toISOString(),
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const draft = await prisma.examUploadDraft.findUnique({
    where: { id },
  });
  if (!draft) {
    return NextResponse.json({ error: "Không tìm thấy bản nháp." }, { status: 404 });
  }
  if (draft.teacherId !== guard.user.id && guard.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Bạn không có quyền xem bản nháp này." }, { status: 403 });
  }
  if (draft.publishedExamId) {
    return NextResponse.json(
      { error: "Bản nháp này đã được xuất bản thành đề thi.", publishedExamId: draft.publishedExamId },
      { status: 409 }
    );
  }

  return NextResponse.json({
    draft: {
      id: draft.id,
      title: draft.title,
      currentStep: draft.currentStep,
      sourceFileName: draft.sourceFileName,
      sourceFileType: draft.sourceFileType,
      sourceFileKey: draft.sourceFileKey,
      sourceFileSize: draft.sourceFileSize,
      questionCount: draft.questionCount,
      payload: draft.payload,
      updatedAt: draft.updatedAt.toISOString(),
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return handleUpdate(request, context);
}

// Hỗ trợ navigator.sendBeacon khi đóng tab
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return handleUpdate(request, context);
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const existing = await prisma.examUploadDraft.findUnique({
    where: { id },
    select: { id: true, teacherId: true },
  });
  if (!existing) {
    return NextResponse.json({ ok: true });
  }
  if (existing.teacherId !== guard.user.id && guard.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Bạn không có quyền xóa bản nháp này." }, { status: 403 });
  }

  await prisma.examUploadDraft.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

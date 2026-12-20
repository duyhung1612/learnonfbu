import { NextResponse } from "next/server";
import { SloganPreferenceMode, SloganSpeedMode } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { getAppSettings } from "@/lib/app-settings";
import { validatePersonalSloganText } from "@/lib/slogans";
import { loadUserSloganSettingsBundle } from "@/lib/slogans-server";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const sloganPrefPatchSchema = z.object({
  action: z.enum(["TOGGLE", "SAVE", "RESET_DEFAULT"]).optional(),
  enabled: z.boolean().optional(),
  mode: z.nativeEnum(SloganPreferenceMode).optional(),
  templateId: z.string().trim().max(100).optional().nullable(),
  customText: z.string().max(300).optional().nullable(),
  speedMode: z.nativeEnum(SloganSpeedMode).optional(),
});

const USER_SLOGAN_SELECT = {
  id: true,
  role: true,
  fullName: true,
  username: true,
  email: true,
  phone: true,
  currentStreak: true,
  lastStudyDate: true,
  sloganEnabled: true,
  sloganMode: true,
  sloganTemplateId: true,
  sloganCustomText: true,
  sloganSpeedMode: true,
} as const;

export async function GET() {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const dbUser = await prisma.user.findUnique({
    where: { id: guard.user.id },
    select: USER_SLOGAN_SELECT,
  });
  if (!dbUser) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản." },
      { status: 404 }
    );
  }

  const sloganSettings = await loadUserSloganSettingsBundle(dbUser);
  return NextResponse.json(sloganSettings, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function PATCH(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `profile_slogan_patch:${guard.user.id}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thay đổi slogan quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = sloganPrefPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Dữ liệu tùy chỉnh slogan không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const [dbUser, appSettings] = await Promise.all([
    prisma.user.findUnique({
      where: { id: guard.user.id },
      select: USER_SLOGAN_SELECT,
    }),
    getAppSettings(),
  ]);

  if (!dbUser) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản." },
      { status: 404 }
    );
  }

  const globalEnabled = appSettings.sloganEnabled !== false;
  const d = parsed.data;
  const inferredAction =
    d.action ??
    (d.mode === undefined &&
    d.templateId === undefined &&
    d.customText === undefined &&
    d.speedMode === undefined &&
    d.enabled !== undefined
      ? "TOGGLE"
      : "SAVE");

  let nextEnabled = dbUser.sloganEnabled;
  let nextMode = dbUser.sloganMode;
  let nextTemplateId = dbUser.sloganTemplateId;
  let nextCustomText = dbUser.sloganCustomText;
  let nextSpeedMode = dbUser.sloganSpeedMode;
  let responseMessage = "Đã lưu cài đặt slogan của bạn!";

  if (inferredAction === "RESET_DEFAULT") {
    nextMode = "DEFAULT";
    nextTemplateId = null;
    nextCustomText = null;
    nextSpeedMode = "DEFAULT";
    if (globalEnabled) {
      nextEnabled = true;
      responseMessage = "Đã chuyển về slogan mặc định của hệ thống!";
    } else {
      responseMessage =
        "Đã đặt lại lựa chọn về slogan mặc định (thanh slogan hiện vẫn tạm ẩn vì Admin đang tắt toàn web).";
    }
  } else if (inferredAction === "TOGGLE") {
    if (d.enabled === undefined) {
      return NextResponse.json(
        { error: "Thiếu trạng thái bật/tắt slogan." },
        { status: 400 }
      );
    }
    if (d.enabled && !globalEnabled) {
      return NextResponse.json(
        {
          error:
            "Admin đang tắt thanh slogan toàn web nên tài khoản của bạn chưa thể bật lại lúc này.",
          code: "GLOBAL_SLOGAN_DISABLED",
        },
        { status: 409 }
      );
    }
    nextEnabled = d.enabled;
    responseMessage = nextEnabled
      ? "Đã bật lại thanh slogan chạy cho tài khoản của bạn."
      : "Đã tắt thanh slogan chạy cho riêng tài khoản này.";
  } else {
    // SAVE
    if (d.enabled === true && !globalEnabled) {
      return NextResponse.json(
        {
          error:
            "Admin đang tắt thanh slogan toàn web nên tài khoản của bạn chưa thể bật lại lúc này.",
          code: "GLOBAL_SLOGAN_DISABLED",
        },
        { status: 409 }
      );
    }
    if (d.enabled !== undefined) {
      nextEnabled = d.enabled;
    }
    if (d.speedMode !== undefined) {
      nextSpeedMode = d.speedMode;
    }

    const targetMode = d.mode ?? dbUser.sloganMode;
    if (targetMode === "DEFAULT") {
      nextMode = "DEFAULT";
      nextTemplateId = null;
      nextCustomText = null;
    } else if (targetMode === "TEMPLATE") {
      const requestedTemplateId = (d.templateId ?? "").trim();
      if (!requestedTemplateId) {
        return NextResponse.json(
          { error: "Vui lòng chọn một mẫu slogan từ danh sách Admin." },
          { status: 400 }
        );
      }
      const bundle = await loadUserSloganSettingsBundle(dbUser);
      const matched = bundle.availableTemplates.find(
        (tpl) => tpl.id === requestedTemplateId
      );
      if (!matched) {
        return NextResponse.json(
          {
            error:
              "Mẫu slogan này không tồn tại, đã tắt hoặc chưa phù hợp với dữ liệu học tập hiện tại của tài khoản.",
          },
          { status: 400 }
        );
      }
      nextMode = "TEMPLATE";
      nextTemplateId = matched.id;
      nextCustomText = null;
    } else {
      const check = validatePersonalSloganText(d.customText, [
        dbUser.username,
        dbUser.email,
        dbUser.phone,
      ]);
      if (!check.ok) {
        return NextResponse.json(
          { error: check.error, field: "customText" },
          { status: 400 }
        );
      }
      nextMode = "CUSTOM";
      nextTemplateId = null;
      nextCustomText = check.value;
    }

    responseMessage = nextEnabled
      ? "Đã lưu slogan chạy riêng cho tài khoản của bạn!"
      : "Đã lưu tùy chỉnh slogan (hiện đang ở trạng thái tắt).";
  }

  const updatedUser = await prisma.user.update({
    where: { id: dbUser.id },
    data: {
      sloganEnabled: nextEnabled,
      sloganMode: nextMode,
      sloganTemplateId: nextTemplateId,
      sloganCustomText: nextCustomText,
      sloganSpeedMode: nextSpeedMode,
    },
    select: USER_SLOGAN_SELECT,
  });

  const sloganSettings = await loadUserSloganSettingsBundle(updatedUser);

  recordAccessLogAsync({
    userId: updatedUser.id,
    username: updatedUser.username,
    action: "UPDATE_SLOGAN_PREFERENCE",
    detail: `Cập nhật slogan cá nhân (hiển thị=${
      updatedUser.sloganEnabled ? "BẬT" : "TẮT"
    }, kiểu=${updatedUser.sloganMode}, tốc độ=${updatedUser.sloganSpeedMode})`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json(
    {
      ok: true,
      ...sloganSettings,
      message: responseMessage,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

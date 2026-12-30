"use client";

import dynamic from "next/dynamic";
import type { Role } from "@prisma/client";
import type { SupportClassOption, SupportContactConfig } from "@/lib/cskh";
import type { ActiveGiftNotification } from "./GiftNotificationCenter";

const LazySupportFloatingWidget = dynamic(
  () =>
    import("./SupportFloatingWidget").then((mod) => ({
      default: mod.SupportFloatingWidget,
    })),
  { ssr: false }
);

const LazyGiftNotificationCenter = dynamic(
  () =>
    import("./GiftNotificationCenter").then((mod) => ({
      default: mod.GiftNotificationCenter,
    })),
  { ssr: false }
);

const LazyProfileCheckNotice = dynamic(
  () =>
    import("./ProfileCheckNotice").then((mod) => ({
      default: mod.ProfileCheckNotice,
    })),
  { ssr: false }
);

/**
 * Tải lười các lớp nổi không cản hiển thị nội dung chính (CSKH, thông báo nổi, nhắc xác nhận hồ sơ).
 * Khách chưa đăng nhập không tải GiftNotificationCenter (0 KB).
 * 99% lượt tải đã xác nhận hồ sơ không tải ProfileCheckNotice (0 KB).
 */
export function DeferredLayoutOverlays({
  supportConfig,
  supportClasses,
  currentUser,
  userId,
  initialNotifications,
  profileCheckUser,
  needsProfileCheck,
  profileCheckVersion,
  hasInProgressAttempt,
}: {
  supportConfig: SupportContactConfig;
  supportClasses: SupportClassOption[];
  currentUser: {
    fullName: string;
    username: string;
    role: string;
  } | null;
  userId: string | null;
  initialNotifications: ActiveGiftNotification[];
  profileCheckUser: {
    id: string;
    role: Role;
    fullName: string;
    username: string;
  } | null;
  needsProfileCheck: boolean;
  profileCheckVersion: number;
  hasInProgressAttempt: boolean;
}) {
  return (
    <>
      {supportConfig.enabled && (
        <LazySupportFloatingWidget
          config={supportConfig}
          classOptions={supportClasses}
          currentUser={currentUser}
        />
      )}
      {userId && (
        <LazyGiftNotificationCenter
          userId={userId}
          userRole={currentUser?.role ?? null}
          initialNotifications={initialNotifications}
        />
      )}
      {profileCheckUser && needsProfileCheck && (
        <LazyProfileCheckNotice
          user={profileCheckUser}
          needsProfileCheck={needsProfileCheck}
          profileCheckVersion={profileCheckVersion}
          hasInProgressAttempt={hasInProgressAttempt}
          supportConfig={{
            enabled: supportConfig.enabled,
            messengerUrl: supportConfig.messengerUrl,
            zaloPhone: supportConfig.zaloPhone,
          }}
        />
      )}
    </>
  );
}

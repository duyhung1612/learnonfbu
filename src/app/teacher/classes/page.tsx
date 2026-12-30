import { Prisma } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart3 } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import {
  buildBuyerNameEmailLookup,
  PLACEHOLDER_BUYER_NAME,
} from "@/lib/batch-queries";
import { extractEmailFromContact } from "@/lib/email-utils";
import { resolveOrderSourceMeta } from "@/lib/class-materials";
import { TeacherClassesClient } from "@/components/TeacherClassesClient";
import { TeacherClassesHeader } from "@/components/TeacherClassesHeader";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import {
  getTestAccountStatsSummaryForTeacher,
  getTestAccountStatsSummaryRealtime,
} from "@/lib/test-account-stats";
import { resolveExamCoverUrl } from "@/lib/exam-cover";
import {
  canUserManageClass,
  mapAndSortClassStudents,
  VISIBLE_ENROLLMENT_COUNT_SELECT,
  VISIBLE_STUDENT_WHERE,
} from "@/lib/class-service";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Quản lý Lớp học",
  description: "Quản lý danh sách lớp, sinh viên, đơn tài liệu và bài kiểm tra được giao.",
  canonicalPath: "/teacher/classes",
  noIndex: true,
});

export default async function TeacherClassesPage({
  searchParams,
}: {
  searchParams?: Promise<{
    classId?: string;
    tab?: string;
    orderCode?: string;
    q?: string;
  }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const resolvedSearchParams = (await searchParams) ?? {};

  const [
    classes,
    allStudents,
    availableExamsRaw,
    testSummary,
    allPendingOrdersForManaged,
  ] =
    await Promise.all([
      prisma.class.findMany({
      where: user.role === "ADMIN" ? undefined : { teacherId: user.id },
      orderBy: { code: "asc" },
      include: {
        teacher: { select: { id: true, fullName: true, username: true } },
        enrollments: {
          where: {
            approvalStatus: "APPROVED",
            student: { isTestAccount: false, deletedAt: null },
          },
          select: {
            studentOrder: true,
            student: {
              select: {
                id: true,
                fullName: true,
                username: true,
                status: true,
                role: true,
                isTestAccount: true,
              },
            },
          },
        },
        departureLogs: {
          orderBy: { leftAt: "desc" },
          take: 15,
          select: {
            id: true,
            studentId: true,
            attemptsCount: true,
            leftAt: true,
            student: {
              select: { fullName: true, username: true },
            },
          },
        },
        materials: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
          select: {
            id: true,
            title: true,
            description: true,
            kind: true,
            formatLabel: true,
            sortOrder: true,
            isVisible: true,
            createdAt: true,
          },
        },
        materialOrders: {
          where: { toeicOrder: { is: null } },
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            orderCode: true,
            orderType: true,
            paymentProvider: true,
            buyerName: true,
            buyerContact: true,
            studentCode: true,
            note: true,
            amountVnd: true,
            paymentConfirmed: true,
            billFileKey: true,
            enrolledAt: true,
            status: true,
            approvalStatus: true,
            rejectionReason: true,
            gatewayTxId: true,
            reviewedById: true,
            createdAt: true,
            extraClassId: true,
            extraClass: { select: { code: true } },
            user: {
              select: {
                username: true,
                role: true,
                status: true,
                registrationSource: true,
              },
            },
          },
        },
        bundleExtraOrders: {
          where: { toeicOrder: { is: null } },
          orderBy: { createdAt: "desc" },
          take: 30,
          select: {
            id: true,
            orderCode: true,
            orderType: true,
            paymentProvider: true,
            buyerName: true,
            buyerContact: true,
            studentCode: true,
            note: true,
            amountVnd: true,
            paymentConfirmed: true,
            billFileKey: true,
            enrolledAt: true,
            status: true,
            approvalStatus: true,
            rejectionReason: true,
            gatewayTxId: true,
            reviewedById: true,
            createdAt: true,
            extraClassId: true,
            class: { select: { id: true, code: true } },
            user: {
              select: {
                username: true,
                role: true,
                status: true,
                registrationSource: true,
              },
            },
          },
        },
        examAssignments: {
          where: { exam: { deletedAt: null } },
          orderBy: { exam: { createdAt: "desc" } },
          select: {
            exam: {
              select: {
                id: true,
                title: true,
                subject: true,
                coverImageUrl: true,
                isMiniTest: true,
                updatedAt: true,
                shareCode: true,
                status: true,
                revealMode: true,
                displayMode: true,
                durationMinutes: true,
                maxAttempts: true,
                openAt: true,
                closeAt: true,
                createdAt: true,
                creatorId: true,
                creator: { select: { id: true, fullName: true, username: true } },
                collaborators: {
                  where: { teacherId: user.id },
                  select: { canEdit: true },
                },
                _count: {
                  select: {
                    questions: true,
                  },
                },
              },
            },
          },
        },
        _count: {
          select: {
            ...VISIBLE_ENROLLMENT_COUNT_SELECT,
            examAssignments: { where: { exam: { deletedAt: null } } },
          },
        },
      },
    }),
    prisma.user.findMany({
      where:
        user.role === "ADMIN"
          ? VISIBLE_STUDENT_WHERE
          : {
              ...VISIBLE_STUDENT_WHERE,
              OR: [
                {
                  enrollments: {
                    some: { class: { teacherId: user.id } },
                  },
                },
                { enrollments: { none: {} } },
              ],
            },
      orderBy: { username: "asc" },
      select: { id: true, fullName: true, username: true, status: true },
    }),
    prisma.exam.findMany({
      where: {
        deletedAt: null,
        ...(user.role === "ADMIN"
          ? {}
          : {
              OR: [
                { creatorId: user.id },
                { collaborators: { some: { teacherId: user.id, canEdit: true } } },
              ],
            }),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        shareCode: true,
        status: true,
        durationMinutes: true,
        _count: { select: { questions: true } },
      },
    }),
    user.role === "ADMIN"
      ? getTestAccountStatsSummaryRealtime()
      : getTestAccountStatsSummaryForTeacher(user.id),
    prisma.classMaterialOrder.findMany({
      where: {
        approvalStatus: "PENDING",
        status: { in: ["PENDING", "CONFIRMED"] },
        toeicOrder: { is: null },
        ...(user.role === "ADMIN"
          ? {}
          : {
              OR: [
                { class: { teacherId: user.id } },
                { extraClass: { teacherId: user.id } },
              ],
            }),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        orderCode: true,
        orderType: true,
        paymentProvider: true,
        classId: true,
        extraClassId: true,
        buyerName: true,
        buyerContact: true,
        studentCode: true,
        note: true,
        amountVnd: true,
        paymentConfirmed: true,
        billFileKey: true,
        enrolledAt: true,
        status: true,
        approvalStatus: true,
        rejectionReason: true,
        gatewayTxId: true,
        reviewedById: true,
        createdAt: true,
        class: { select: { id: true, code: true } },
        extraClass: { select: { code: true } },
        user: {
          select: {
            username: true,
            role: true,
            status: true,
            registrationSource: true,
          },
        },
      },
    }),
  ]);

  const managedClasses = classes.filter((c) => canUserManageClass(user, c));
  const managedClassIds = managedClasses.map((c) => c.id);
  const classExamAttemptCountsRaw =
    managedClassIds.length > 0
      ? await prisma.$queryRaw<
          Array<{
            classId: string;
            examId: string;
            isTestAccount: boolean;
            cnt: number;
          }>
        >(Prisma.sql`
          SELECT
            ec."classId" AS "classId",
            a."examId" AS "examId",
            u."isTestAccount" AS "isTestAccount",
            COUNT(a.id)::int AS "cnt"
          FROM "ExamClass" ec
          JOIN "ClassEnrollment" ce ON ce."classId" = ec."classId" AND ce."approvalStatus" = 'APPROVED'
          JOIN "User" u ON u."id" = ce."studentId"
          JOIN "Attempt" a ON a."examId" = ec."examId" AND a."studentId" = ce."studentId" AND a."deletedAt" IS NULL
          ${user.role === "ADMIN" ? Prisma.empty : Prisma.sql`WHERE ec."classId" IN (${Prisma.join(managedClassIds)})`}
          GROUP BY ec."classId", a."examId", u."isTestAccount"
        `)
      : [];

  const classExamRealCounts = new Map<string, number>();
  const classExamTestCounts = new Map<string, number>();
  for (const row of classExamAttemptCountsRaw) {
    const key = `${row.classId}:${row.examId}`;
    const cnt = Number(row.cnt) || 0;
    if (row.isTestAccount) {
      classExamTestCounts.set(key, (classExamTestCounts.get(key) ?? 0) + cnt);
    } else {
      classExamRealCounts.set(key, (classExamRealCounts.get(key) ?? 0) + cnt);
    }
  }
  const mergedClassOrdersMap = new Map<
    string,
    {
      materialOrders: typeof classes[number]["materialOrders"];
      bundleExtraOrders: typeof classes[number]["bundleExtraOrders"];
    }
  >();
  for (const cls of managedClasses) {
    const baseMaterial = [...cls.materialOrders];
    const baseMaterialIds = new Set(baseMaterial.map((o) => o.id));
    const baseExtra = [...cls.bundleExtraOrders];
    const baseExtraIds = new Set(baseExtra.map((o) => o.id));
    for (const po of allPendingOrdersForManaged) {
      if (po.classId === cls.id && !baseMaterialIds.has(po.id)) {
        baseMaterial.push(po);
        baseMaterialIds.add(po.id);
      } else if (po.extraClassId === cls.id && !baseExtraIds.has(po.id)) {
        baseExtra.push(po);
        baseExtraIds.add(po.id);
      }
    }
    mergedClassOrdersMap.set(cls.id, {
      materialOrders: baseMaterial,
      bundleExtraOrders: baseExtra,
    });
  }

  const allMaterialOrders = managedClasses.flatMap((c) => {
    const merged = mergedClassOrdersMap.get(c.id);
    return merged
      ? [...merged.materialOrders, ...merged.bundleExtraOrders]
      : [...c.materialOrders, ...c.bundleExtraOrders];
  });
  const enrolledUsernamesByClassId = new Map<string, Set<string>>();
  for (const c of classes) {
    enrolledUsernamesByClassId.set(
      c.id,
      new Set(c.enrollments.map((e) => e.student.username.trim().toUpperCase()))
    );
  }
  const buyerNameLookup = await buildBuyerNameEmailLookup(
    prisma,
    allMaterialOrders
  );
  const resolveOrderBuyerDisplay = (ord: {
    buyerName: string;
    buyerContact: string;
  }) => {
    if (ord.buyerName && ord.buyerName !== PLACEHOLDER_BUYER_NAME) {
      return ord.buyerName;
    }
    const email = extractEmailFromContact(ord.buyerContact)?.toLowerCase();
    return (email ? buyerNameLookup.get(email) : null) || ord.buyerName;
  };

  // Bản đồ các đơn đã xác nhận theo (lớp + người mua) để phân biệt rõ khi cùng 1 sinh viên có đơn hủy và đơn đã xác nhận
  const confirmedSiblingMap = new Map<string, Array<{ id: string; orderCode: string }>>();
  for (const cls of managedClasses) {
    for (const o of [...cls.materialOrders, ...cls.bundleExtraOrders]) {
      if (o.status !== "CONFIRMED") continue;
      const emailKey = extractEmailFromContact(o.buyerContact)?.toLowerCase() || "";
      const codeKey = o.studentCode?.trim().toUpperCase() || "";
      const keys = [
        ...(codeKey ? [`${cls.id}:code:${codeKey}`] : []),
        ...(emailKey ? [`${cls.id}:mail:${emailKey}`] : []),
      ];
      for (const k of keys) {
        const list = confirmedSiblingMap.get(k) ?? [];
        if (!list.some((item) => item.id === o.id)) {
          list.push({ id: o.id, orderCode: o.orderCode });
          confirmedSiblingMap.set(k, list);
        }
      }
    }
  }
  const findSiblingConfirmedCodes = (
    classId: string,
    o: { id: string; studentCode: string | null; buyerContact: string }
  ): string[] => {
    const emailKey = extractEmailFromContact(o.buyerContact)?.toLowerCase() || "";
    const codeKey = o.studentCode?.trim().toUpperCase() || "";
    const out = new Set<string>();
    for (const k of [
      ...(codeKey ? [`${classId}:code:${codeKey}`] : []),
      ...(emailKey ? [`${classId}:mail:${emailKey}`] : []),
    ]) {
      for (const item of confirmedSiblingMap.get(k) ?? []) {
        if (item.id !== o.id) out.add(item.orderCode);
      }
    }
    return Array.from(out);
  };

  const formattedClasses = classes.map((cls) => {
    const canManageCls = canUserManageClass(user, cls);
    const students = canManageCls ? mapAndSortClassStudents(cls.enrollments) : [];
    const mergedOrders = mergedClassOrdersMap.get(cls.id) ?? {
      materialOrders: cls.materialOrders,
      bundleExtraOrders: cls.bundleExtraOrders,
    };
    const isEnrolledInClass = (
      targetClassId: string,
      o: {
        studentCode: string | null;
        user: { username: string; role: string } | null;
      }
    ) => {
      const set = enrolledUsernamesByClassId.get(targetClassId);
      if (!set) return false;
      if (o.user && o.user.role === "STUDENT") {
        const uName = o.user.username.trim().toUpperCase();
        if (uName && set.has(uName)) return true;
      }
      const sCode = o.studentCode?.trim().toUpperCase();
      if (sCode && set.has(sCode)) return true;
      return false;
    };
    const isOrderStudentEnrolled = (
      o: {
        studentCode: string | null;
        user: { username: string; role: string } | null;
      },
      primaryClassId: string,
      extraClassId: string | null | undefined
    ) => {
      if (!isEnrolledInClass(primaryClassId, o)) return false;
      if (extraClassId && !isEnrolledInClass(extraClassId, o)) return false;
      return true;
    };
    const exams = canManageCls
      ? cls.examAssignments.map(({ exam }) => {
      const canEdit =
        user.role === "ADMIN" ||
        exam.creatorId === user.id ||
        exam.collaborators.some((c) => c.canEdit);
      const canOpen =
        canEdit || exam.collaborators.length > 0;
      return {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        coverImageUrl: resolveExamCoverUrl({
          examId: exam.id,
          updatedAt: exam.updatedAt,
          coverImageUrl: exam.coverImageUrl,
          title: exam.title,
          subject: exam.subject,
          revealMode: exam.revealMode,
          isMiniTest: exam.isMiniTest,
        }),
        shareCode: exam.shareCode,
        status: exam.status,
        revealMode: exam.revealMode,
        displayMode: exam.displayMode,
        durationMinutes: exam.durationMinutes,
        maxAttempts: exam.maxAttempts,
        openAt: exam.openAt ? exam.openAt.toISOString() : null,
        closeAt: exam.closeAt ? exam.closeAt.toISOString() : null,
        createdAt: exam.createdAt.toISOString(),
        questionCount: exam._count.questions,
        attemptCount: classExamRealCounts.get(`${cls.id}:${exam.id}`) ?? 0,
        testAttemptCount: classExamTestCounts.get(`${cls.id}:${exam.id}`) ?? 0,
        creator: exam.creator,
          canOpen,
          canEdit,
        };
      })
      : [];

    return {
      id: cls.id,
      code: cls.code,
      name: cls.name,
      teacherId: cls.teacherId,
      maxCapacity: cls.maxCapacity,
      isOpen: cls.isOpen,
      materialPurchaseEnabled: cls.materialPurchaseEnabled,
      materialPrice: cls.materialPrice,
      materialPaymentNote: cls.materialPaymentNote,
      teacher: cls.teacher,
      examCount: cls.examAssignments.length,
      activeStudentCount: cls.enrollments.filter(
        (e) => e.student.status === "ACTIVE"
      ).length,
      exams,
      students,
      materials: cls.materials.map((m) => ({
        ...m,
        createdAt: m.createdAt.toISOString(),
      })),
      materialOrders: canManageCls
        ? [
            ...mergedOrders.materialOrders.map((o) => ({
              id: o.id,
              orderCode: o.orderCode,
              orderType: o.orderType,
              paymentProvider: o.paymentProvider,
              primaryClassId: cls.id,
              primaryClassCode: cls.code,
              extraClassCode: o.extraClass?.code ?? null,
              isExtraClassCopy: false,
              buyerName: resolveOrderBuyerDisplay(o),
              buyerContact: o.buyerContact,
              studentCode: o.studentCode,
              note: o.note,
              amountVnd: o.amountVnd,
              paymentConfirmed: o.paymentConfirmed,
              hasBill: Boolean(o.billFileKey),
              billUrl: o.billFileKey
                ? `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
                    o.orderCode
                  )}`
                : null,
              enrolledAt: o.enrolledAt ? o.enrolledAt.toISOString() : null,
              status: o.status,
              approvalStatus: o.approvalStatus,
              rejectionReason: o.rejectionReason ?? null,
              userRole: o.user?.role ?? null,
              isStudentEnrolled: isOrderStudentEnrolled(
                o,
                cls.id,
                o.extraClassId
              ),
              siblingConfirmedOrderCodes:
                o.status === "CANCELLED" || o.approvalStatus === "REJECTED"
                  ? findSiblingConfirmedCodes(cls.id, o)
                  : [],
              ...resolveOrderSourceMeta(o),
              createdAt: o.createdAt.toISOString(),
            })),
            ...mergedOrders.bundleExtraOrders
              .filter(
                (bo) => !mergedOrders.materialOrders.some((mo) => mo.id === bo.id)
              )
              .map((o) => ({
                id: o.id,
                orderCode: o.orderCode,
                orderType: o.orderType,
                paymentProvider: o.paymentProvider,
                primaryClassId: o.class.id,
                primaryClassCode: o.class.code,
                extraClassCode: cls.code,
                isExtraClassCopy: true,
                buyerName: resolveOrderBuyerDisplay(o),
                buyerContact: o.buyerContact,
                studentCode: o.studentCode,
                note: o.note,
                amountVnd: o.amountVnd,
                paymentConfirmed: o.paymentConfirmed,
                hasBill: Boolean(o.billFileKey),
                billUrl: o.billFileKey
                  ? `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
                      o.orderCode
                    )}`
                  : null,
                enrolledAt: o.enrolledAt ? o.enrolledAt.toISOString() : null,
                status: o.status,
                approvalStatus: o.approvalStatus,
                rejectionReason: o.rejectionReason ?? null,
                userRole: o.user?.role ?? null,
                isStudentEnrolled: isOrderStudentEnrolled(
                  o,
                  o.class.id,
                  o.extraClassId ?? cls.id
                ),
                siblingConfirmedOrderCodes:
                  o.status === "CANCELLED" || o.approvalStatus === "REJECTED"
                    ? findSiblingConfirmedCodes(cls.id, o)
                    : [],
                ...resolveOrderSourceMeta(o),
                createdAt: o.createdAt.toISOString(),
              })),
          ].sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          )
        : [],
      departures: canManageCls
        ? cls.departureLogs.map((d) => ({
            id: d.id,
            studentId: d.studentId,
            fullName: d.student.fullName,
            username: d.student.username,
            attemptsCount: d.attemptsCount,
            leftAt: d.leftAt.toISOString(),
          }))
        : [],
    };
  });

  const availableExams = availableExamsRaw.map((ex) => ({
    id: ex.id,
    title: ex.title,
    shareCode: ex.shareCode,
    status: ex.status,
    durationMinutes: ex.durationMinutes,
    questionCount: ex._count.questions,
  }));

  const reqClassId =
    typeof resolvedSearchParams.classId === "string"
      ? resolvedSearchParams.classId.trim()
      : null;

  if (
    reqClassId &&
    user.role !== "ADMIN" &&
    !classes.some((c) => c.id === reqClassId)
  ) {
    redirect("/forbidden");
  }
  const initialOrderCode =
    typeof resolvedSearchParams.orderCode === "string"
      ? resolvedSearchParams.orderCode.trim().toUpperCase()
      : null;
  const reqQuery =
    typeof resolvedSearchParams.q === "string"
      ? resolvedSearchParams.q.trim().toLowerCase()
      : "";
  const resolvedClassId =
    reqClassId ||
    (initialOrderCode
      ? formattedClasses.find((c) =>
          c.materialOrders.some(
            (o) => o.orderCode.toUpperCase() === initialOrderCode
          )
        )?.id ?? null
      : null) ||
    (reqQuery
      ? formattedClasses.find(
          (c) =>
            c.code.toLowerCase() === reqQuery ||
            c.name.toLowerCase().includes(reqQuery)
        )?.id ?? null
      : null);
  const reqTab = resolvedSearchParams.tab;
  const initialSectionMode =
    reqTab === "materials" ||
    reqTab === "students" ||
    reqTab === "exams" ||
    reqTab === "all"
      ? reqTab
      : initialOrderCode && resolvedClassId
      ? "materials"
      : undefined;

  return (
    <div className="flex-1 flex flex-col bg-slate-50 overflow-x-hidden">
      <main className="mx-auto w-full min-w-0 max-w-[1480px] flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <TeacherClassesHeader />
          </div>
          <Link
            href="/teacher/classes/summary"
            className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-amber-700"
          >
            <BarChart3 className="h-4 w-4" />
            <span>Tổng hợp Điểm Chăm &amp; Tiến độ lớp</span>
          </Link>
        </div>

        <TestAccountExclusionNotice
          summary={testSummary}
          scopeLabel="sĩ số lớp & lượt làm bài"
        />

        <TeacherClassesClient
          initialClasses={formattedClasses}
          allStudents={allStudents}
          availableExams={availableExams}
          currentUserId={user.id}
          isAdmin={user.role === "ADMIN"}
          initialClassId={resolvedClassId}
          initialSectionMode={initialSectionMode}
          initialOrderCode={initialOrderCode}
        />
      </main>
    </div>
  );
}

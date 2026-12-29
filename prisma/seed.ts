import crypto from "node:crypto";
import { PrismaClient, Role } from "@prisma/client";
import { hashPassword } from "../src/lib/auth/password";

const prisma = new PrismaClient();

async function main() {
  const adminUsername = (process.env.SEED_ADMIN_USERNAME || "ADMIN01").trim().toUpperCase();
  const adminFullName = (process.env.SEED_ADMIN_FULLNAME || "Quản Trị Viên FBU").trim();
  const adminPlainPassword = process.env.SEED_ADMIN_PASSWORD?.trim();

  if (!adminPlainPassword || adminPlainPassword.length < 8) {
    throw new Error(
      "Thiếu biến môi trường SEED_ADMIN_PASSWORD (tối thiểu 8 ký tự). Vui lòng tự cấu hình mật khẩu quản trị mạnh trước khi chạy seed."
    );
  }

  const adminPasswordHash = await hashPassword(adminPlainPassword);
  const admin = await prisma.user.upsert({
    where: { username: adminUsername },
    update: {},
    create: {
      username: adminUsername,
      fullName: adminFullName,
      passwordHash: adminPasswordHash,
      role: Role.ADMIN,
      status: "ACTIVE",
      approvedAt: new Date(),
      isDefaultPassword: false,
    },
  });

  const seedDemo =
    process.env.SEED_DEMO_ACCOUNTS === "1" ||
    process.env.SEED_DEMO_ACCOUNTS === "true";
  const demoPlainPassword = process.env.SEED_DEMO_PASSWORD?.trim();

  const resolveDemoPassword = () =>
    demoPlainPassword && demoPlainPassword.length >= 8
      ? demoPlainPassword
      : crypto.randomBytes(12).toString("base64url");

  let teacher: { id: string; username: string } | null = null;
  if (seedDemo) {
    const teacherName = "Nguyễn Thu Hà";
    teacher = await prisma.user.upsert({
      where: { username: "GV001" },
      update: {},
      create: {
        username: "GV001",
        fullName: teacherName,
        passwordHash: await hashPassword(resolveDemoPassword()),
        role: Role.TEACHER,
        status: "ACTIVE",
        approvedAt: new Date(),
        isDefaultPassword: true,
        mustChangePassword: true,
      },
    });
  }

  // 4 Lớp học phần mặc định của giảng viên
  const courseClasses = [
    {
      code: "DTA204901",
      name: "Tiếng Anh Tổng Quát – DTA204901",
      maxCapacity: 60,
      materialPrice: 49000,
      materialPaymentNote:
        "Đăng ký mua trọn bộ giáo trình & đề cương lớp DTA204901. Giảng viên sẽ liên hệ xác nhận và gửi bộ tài liệu qua email/Zalo.",
      materials: [
        {
          title: "Giáo trình Ngữ pháp & Cấu trúc câu cốt lõi (Unit 1–5)",
          description: "Tổng hợp 12 chuyên đề ngữ pháp trọng tâm kèm ví dụ minh họa và bài tập tự luyện có đáp án.",
          kind: "DOCUMENT" as const,
          formatLabel: "PDF · 36 trang",
        },
        {
          title: "Bộ 250 từ vựng giao tiếp & Audio luyện nghe chậm",
          description: "Danh sách từ vựng theo chủ đề kèm phiên âm IPA và file nghe chuẩn giọng Anh–Mỹ.",
          kind: "AUDIO" as const,
          formatLabel: "MP3 + PDF",
        },
        {
          title: "Slide tóm tắt kỹ năng Đọc hiểu & Viết lại câu",
          description: "Chiến thuật làm bài trắc nghiệm nhanh và mẹo tránh bẫy thường gặp trong đề kiểm tra.",
          kind: "SLIDE" as const,
          formatLabel: "PPTX · 42 slide",
        },
      ],
    },
    {
      code: "DTA204904",
      name: "Tiếng Anh Tổng Quát – DTA204904",
      maxCapacity: 60,
      materialPrice: 49000,
      materialPaymentNote:
        "Trọn bộ tài liệu ôn tập & luyện đề lớp DTA204904. Để lại thông tin để giảng viên duyệt và gửi link tải tài liệu.",
      materials: [
        {
          title: "Sổ tay Từ vựng & Ngữ pháp Tiếng Anh Tổng Quát (Bản đầy đủ)",
          description: "Hệ thống kiến thức nền tảng Unit 1–6 kèm bảng động từ bất quy tắc và cụm giới từ hay thi.",
          kind: "DOCUMENT" as const,
          formatLabel: "PDF · 44 trang",
        },
        {
          title: "Bộ đề cương ôn tập Giữa kỳ & Cuối kỳ (Có giải thích)",
          description: "Tuyển tập câu hỏi trắc nghiệm, tự luận dịch câu và nối cặp từ vựng sát đề thi thật.",
          kind: "PRACTICE_PACK" as const,
          formatLabel: "Word + PDF",
        },
      ],
    },
    {
      code: "DTA204905",
      name: "Tiếng Anh Tổng Quát – DTA204905",
      maxCapacity: 60,
      materialPrice: 49000,
      materialPaymentNote:
        "Đăng ký nhận trọn bộ học liệu lớp DTA204905 từ giảng viên phụ trách.",
      materials: [
        {
          title: "Tài liệu Luyện Nghe & Transcript hội thoại cơ bản",
          description: "Gồm 10 đoạn hội thoại đời sống kèm transcript đối chiếu Anh – Việt và từ khóa cần nhớ.",
          kind: "AUDIO" as const,
          formatLabel: "Audio MP3 + PDF",
        },
        {
          title: "Bộ bài tập Ngữ pháp theo chuyên đề (Cơ bản – Nâng cao)",
          description: "Bài tập phân loại theo thì, câu điều kiện, bị động và mệnh đề quan hệ.",
          kind: "DOCUMENT" as const,
          formatLabel: "PDF · 30 trang",
        },
      ],
    },
    {
      code: "CN-CNTT1",
      name: "Chuyên ngành Công nghệ thông tin 1",
      maxCapacity: 60,
      materialPrice: 59000,
      materialPaymentNote:
        "Gói tài liệu Tiếng Anh chuyên ngành CNTT (thuật ngữ IT, đọc hiểu tài liệu kỹ thuật & bài mẫu thuyết trình).",
      materials: [
        {
          title: "Từ điển Thuật ngữ Tiếng Anh Chuyên ngành CNTT (IT Glossary)",
          description: "Hơn 400 thuật ngữ phần mềm, mạng máy tính, cơ sở dữ liệu và AI kèm giải thích dễ hiểu.",
          kind: "DOCUMENT" as const,
          formatLabel: "PDF · 52 trang",
        },
        {
          title: "Slide Đọc hiểu Tài liệu Kỹ thuật & Viết Email IT",
          description: "Mẫu câu chuyên nghiệp khi báo cáo tiến độ, mô tả bug và trao đổi trong dự án phần mềm.",
          kind: "SLIDE" as const,
          formatLabel: "PPTX · 38 slide",
        },
        {
          title: "Bộ bài tập Matching & Dịch thuật chuyên ngành CNTT",
          description: "Tổng hợp bài tập nối thuật ngữ chuyên ngành và luyện dịch đoạn mô tả hệ thống.",
          kind: "PRACTICE_PACK" as const,
          formatLabel: "Word · 20 trang",
        },
      ],
    },
  ];

  const seededClasses = [];
  for (const c of courseClasses) {
    const cls = await prisma.class.upsert({
      where: { code: c.code },
      update: {
        ...(teacher ? { teacherId: teacher.id } : {}),
        materialPrice: c.materialPrice,
        materialPaymentNote: c.materialPaymentNote,
      },
      create: {
        code: c.code,
        name: c.name,
        teacherId: teacher?.id ?? null,
        maxCapacity: c.maxCapacity,
        isOpen: true,
        materialPurchaseEnabled: true,
        materialPrice: c.materialPrice,
        materialPaymentNote: c.materialPaymentNote,
      },
    });
    const existingMaterialsCount = await prisma.classMaterial.count({
      where: { classId: cls.id },
    });
    if (existingMaterialsCount === 0 && c.materials.length > 0) {
      await prisma.classMaterial.createMany({
        data: c.materials.map((m, idx) => ({
          classId: cls.id,
          title: m.title,
          description: m.description,
          kind: m.kind,
          formatLabel: m.formatLabel,
          sortOrder: idx + 1,
          isVisible: true,
          createdById: teacher?.id ?? admin.id,
        })),
      });
    }
    seededClasses.push(cls);
  }
  const sampleClass = seededClasses[1];

  const seededDemoStudents: string[] = [];
  if (seedDemo && teacher) {
    const sampleStudents = [
      { username: "SV2026001", fullName: "Nguyễn Văn An" },
      { username: "SV2026002", fullName: "Trần Thị Bình" },
      { username: "SV2026003", fullName: "Lê Hoàng Minh Đạt" },
      { username: "SV2026004", fullName: "Phạm Ngọc Mai" },
    ];

    for (const s of sampleStudents) {
      const user = await prisma.user.upsert({
        where: { username: s.username },
        update: {},
        create: {
          username: s.username,
          fullName: s.fullName,
          passwordHash: await hashPassword(resolveDemoPassword()),
          role: Role.STUDENT,
          status: "ACTIVE",
          approvedAt: new Date(),
          isDefaultPassword: true,
          mustChangePassword: true,
        },
      });
      seededDemoStudents.push(user.username);

      await prisma.classEnrollment.upsert({
        where: {
          classId_studentId: {
            classId: sampleClass.id,
            studentId: user.id,
          },
        },
        update: {},
        create: {
          classId: sampleClass.id,
          studentId: user.id,
        },
      });
    }

    // Bài kiểm tra mẫu 1 (Chế độ Kiểm tra)
    const existingExam = await prisma.exam.findUnique({
      where: { shareCode: "FBUUNIT1" },
      include: { _count: { select: { allowedClasses: true } } },
    });

    if (existingExam && existingExam._count.allowedClasses === 0) {
      await prisma.examClass.create({
        data: { examId: existingExam.id, classId: sampleClass.id },
      });
    } else if (!existingExam) {
      await prisma.exam.create({
        data: {
          title: "Bài kiểm tra mẫu: Ngữ pháp & Từ vựng Unit 1",
          subject: "Tiếng Anh Tổng Quát",
          description:
            "Bài kiểm tra mẫu khởi tạo sẵn để giảng viên và sinh viên kiểm tra toàn bộ quy trình làm bài, chấm điểm và xem giải thích.",
          creatorId: teacher.id,
          durationMinutes: 15,
          maxAttempts: 3,
          displayMode: "ALL_IN_ONE",
          revealMode: "PRACTICE_IMMEDIATE",
          antiCheatMode: "WARN_ONLY",
          shuffleQuestions: false,
          shuffleChoices: false,
          status: "PUBLISHED",
          shareCode: "FBUUNIT1",
          allowedClasses: {
            create: [{ classId: sampleClass.id }],
          },
          questions: {
            create: [
            {
              orderIndex: 1,
              content: 'What is the synonym of "happy"?',
              correctOptionLabel: "B",
              explanation:
                '"Joyful" có nghĩa là vui vẻ, hân hoan — đồng nghĩa với "happy".',
              choices: {
                create: [
                  { label: "A", content: "Sad", isCorrect: false, orderIndex: 0 },
                  { label: "B", content: "Joyful", isCorrect: true, orderIndex: 1 },
                  { label: "C", content: "Angry", isCorrect: false, orderIndex: 2 },
                  { label: "D", content: "Tired", isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              orderIndex: 2,
              content: "She ____ to school every day.",
              correctOptionLabel: "B",
              explanation:
                'Chủ ngữ "She" ở ngôi thứ 3 số ít và có trạng từ "every day" (thì hiện tại đơn) nên động từ chia là "goes".',
              choices: {
                create: [
                  { label: "A", content: "go", isCorrect: false, orderIndex: 0 },
                  { label: "B", content: "goes", isCorrect: true, orderIndex: 1 },
                  { label: "C", content: "going", isCorrect: false, orderIndex: 2 },
                  { label: "D", content: "gone", isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              orderIndex: 3,
              content: "If it rains tomorrow, we ____ the picnic.",
              correctOptionLabel: "C",
              explanation:
                'Câu điều kiện loại 1 diễn tả khả năng có thật ở tương lai: If + S + V(hiện tại đơn), S + will + V-inf.',
              choices: {
                create: [
                  { label: "A", content: "cancelled", isCorrect: false, orderIndex: 0 },
                  { label: "B", content: "cancel", isCorrect: false, orderIndex: 1 },
                  { label: "C", content: "will cancel", isCorrect: true, orderIndex: 2 },
                  { label: "D", content: "would cancel", isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              orderIndex: 4,
              content:
                "They have lived in Hanoi ____ 2018.",
              correctOptionLabel: "A",
              explanation:
                'Dùng "since" trước một mốc thời gian cụ thể (2018) trong thì hiện tại hoàn thành; "for" dùng trước khoảng thời gian.',
              choices: {
                create: [
                  { label: "A", content: "since", isCorrect: true, orderIndex: 0 },
                  { label: "B", content: "for", isCorrect: false, orderIndex: 1 },
                  { label: "C", content: "during", isCorrect: false, orderIndex: 2 },
                  { label: "D", content: "from", isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              orderIndex: 5,
              content:
                "The report ____ by the team leader yesterday.",
              correctOptionLabel: "D",
              explanation:
                'Câu bị động ở thì quá khứ đơn ("yesterday") với chủ ngữ số ít "The report": was + V3/ed ("was submitted").',
              choices: {
                create: [
                  { label: "A", content: "submits", isCorrect: false, orderIndex: 0 },
                  { label: "B", content: "submitted", isCorrect: false, orderIndex: 1 },
                  { label: "C", content: "is submitted", isCorrect: false, orderIndex: 2 },
                  { label: "D", content: "was submitted", isCorrect: true, orderIndex: 3 },
                ],
              },
            },
          ],
        },
      },
    });
  }

  // Bài ôn tập mẫu 2 (Chế độ Ôn tập - hiện giải thích ngay từng câu)
  const existingPractice = await prisma.exam.findUnique({
    where: { shareCode: "FBUPRAC1" },
    include: { _count: { select: { allowedClasses: true } } },
  });

  if (existingPractice && existingPractice._count.allowedClasses === 0) {
    await prisma.examClass.create({
      data: { examId: existingPractice.id, classId: sampleClass.id },
    });
  } else if (!existingPractice) {
    await prisma.exam.create({
      data: {
        title: "Bài ôn tập mẫu: Giao tiếp & Giới từ cơ bản",
        subject: "Tiếng Anh Giao Tiếp",
        description:
          "Chế độ Ôn tập: chọn đáp án xong sẽ hiển thị ngay Đúng/Sai kèm giải thích chi tiết từng câu.",
        creatorId: teacher.id,
        durationMinutes: 10,
        maxAttempts: 5,
        displayMode: "ONE_BY_ONE",
        revealMode: "PRACTICE_IMMEDIATE",
        antiCheatMode: "WARN_ONLY",
        shuffleQuestions: false,
        shuffleChoices: false,
        status: "PUBLISHED",
        shareCode: "FBUPRAC1",
        allowedClasses: {
          create: [{ classId: sampleClass.id }],
        },
        questions: {
          create: [
            {
              orderIndex: 1,
              content: 'Choose the best response: "Thank you very much for your help!"',
              correctOptionLabel: "A",
              explanation:
                '"You\'re welcome!" là cách đáp lại lời cảm ơn lịch sự và tự nhiên nhất.',
              choices: {
                create: [
                  { label: "A", content: "You're welcome!", isCorrect: true, orderIndex: 0 },
                  { label: "B", content: "Yes, please.", isCorrect: false, orderIndex: 1 },
                  { label: "C", content: "See you tomorrow.", isCorrect: false, orderIndex: 2 },
                  { label: "D", content: "I'm fine, thanks.", isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              orderIndex: 2,
              content: "The English class starts ____ 8:00 AM.",
              correctOptionLabel: "C",
              explanation:
                'Dùng giới từ "at" trước thời điểm cụ thể (giờ giấc).',
              choices: {
                create: [
                  { label: "A", content: "in", isCorrect: false, orderIndex: 0 },
                  { label: "B", content: "on", isCorrect: false, orderIndex: 1 },
                  { label: "C", content: "at", isCorrect: true, orderIndex: 2 },
                  { label: "D", content: "to", isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              orderIndex: 3,
              content: "She is very good ____ speaking English.",
              correctOptionLabel: "B",
              explanation:
                'Cụm tính từ cố định: "good at + V-ing/Noun" nghĩa là giỏi về việc gì đó.',
              choices: {
                create: [
                  { label: "A", content: "in", isCorrect: false, orderIndex: 0 },
                  { label: "B", content: "at", isCorrect: true, orderIndex: 1 },
                  { label: "C", content: "on", isCorrect: false, orderIndex: 2 },
                  { label: "D", content: "with", isCorrect: false, orderIndex: 3 },
                ],
              },
            },
          ],
        },
      },
    });
  }
  }

  await prisma.appSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      top1BonusPoints: 5,
      top2BonusPoints: 3,
      top3BonusPoints: 2,
      teacherNote:
        "Các em thân mến! Học ngoại ngữ là hành trình tích lũy mỗi ngày một chút. Chỉ cần các em kiên trì làm 1 bài ngắn hoặc ôn tập thẻ mỗi ngày để giữ chuỗi lửa học tập, Cây Tri Thức sẽ nở hoa và Bảng Phong Thần luôn ghi nhận nỗ lực của các em!",
      premiumEnabled: false,
      christmasThemeEnabled: true,
      freeStudentMaxScore: 8,
      freeTeacherMaxUploadsPerDay: 5,
    },
  });

  const existingMediaCount = seedDemo ? await prisma.mediaResource.count() : -1;
  if (seedDemo && teacher && existingMediaCount === 0) {
    await prisma.mediaResource.createMany({
      data: [
        {
          title: "Lemon Tree — Fools Garden (Nghe & chép từ vựng cơ bản)",
          kind: "SONG",
          level: "BEGINNER",
          language: "Tiếng Anh",
          externalUrl: "https://www.youtube.com/watch?v=wCQfkEkePx8",
          description: "Bài hát nhịp vừa phải, thì hiện tại tiếp diễn dễ nghe cho sinh viên Sơ cấp.",
          lyricsOrNotes: "I'm sitting here in the boring room / It's just another rainy Sunday afternoon",
          quizQuestion: "Cấu trúc ngữ pháp nổi bật lặp lại nhiều trong bài Lemon Tree là thì nào?",
          quizOptions: [
            "Thì hiện tại tiếp diễn (Present Continuous)",
            "Thì quá khứ hoàn thành (Past Perfect)",
            "Câu điều kiện loại 3",
            "Bị động thì tương lai",
          ],
          quizCorrectIndex: 0,
          createdById: teacher.id,
          approvalStatus: "APPROVED",
          approvedById: teacher.id,
        },
        {
          title: "BBC Learning English — 6 Minute English (Giao tiếp & Từ vựng)",
          kind: "SHADOWING",
          level: "INTERMEDIATE",
          language: "Tiếng Anh",
          externalUrl: "https://www.youtube.com/watch?v=9ZfN87gSjvI",
          description: "Luyện shadowing theo ngữ điệu chuẩn Anh-Anh, có phụ đề và giải thích từ khóa.",
          lyricsOrNotes: "Tập trung nhắc lại từng cụm câu 4-6 từ sau khi nghe xong lượt 1.",
          quizQuestion: "Mục tiêu chính khi luyện Shadowing theo phương pháp 6 Minute English là gì?",
          quizOptions: [
            "Đọc thầm thật nhanh không phát âm",
            "Nghe và nhại lại ngữ điệu, nối âm và nhịp nói tự nhiên",
            "Chỉ dịch từng từ đơn lẻ sang tiếng Việt",
            "Học thuộc bảng phiên âm mà không nghe",
          ],
          quizCorrectIndex: 1,
          createdById: teacher.id,
          approvalStatus: "APPROVED",
          approvedById: teacher.id,
        },
        {
          title: "TED-Ed: How to learn any language effectively",
          kind: "MOVIE",
          level: "ADVANCED",
          language: "Tiếng Anh",
          externalUrl: "https://www.youtube.com/watch?v=o_XVt5rdpFY",
          description: "Video học thuật rèn kỹ năng nghe chủ đề giáo dục và thuyết trình tiếng Anh.",
          lyricsOrNotes: "Ghi lại 5 cấu trúc chuyển ý (Signposting phrases) dùng trong bài nói.",
          quizQuestion: "Trong video TED-Ed về học ngoại ngữ, yếu tố nào giúp ghi nhớ bền vững nhất?",
          quizOptions: [
            "Học dồn 1 lần/tháng",
            "Lặp lại chủ động hằng ngày theo ngữ cảnh thật",
            "Tránh nói cho tới khi thuộc hết ngữ pháp",
            "Chỉ chép từ vựng ra giấy một lần",
          ],
          quizCorrectIndex: 1,
          createdById: teacher.id,
          approvalStatus: "APPROVED",
          approvedById: teacher.id,
        },
      ],
    });
  }

  console.log("Seed dữ liệu hệ thống Learn on FBU hoàn tất:", {
    admin: admin.username,
    seedDemo,
    teacher: teacher?.username ?? null,
    studentsCount: seededDemoStudents.length,
  });
}

main()
  .catch((e) => {
    console.error("Lỗi khi seed dữ liệu:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

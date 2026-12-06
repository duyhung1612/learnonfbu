import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";

class SessionClient {
  private cookie = "";

  async fetch(urlPath: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (this.cookie) {
      headers.set("Cookie", this.cookie);
    }
    const res = await fetch(`${BASE_URL}${urlPath}`, {
      ...init,
      headers,
      redirect: "manual",
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const firstPart = setCookie.split(";")[0];
      if (firstPart.includes("fbu_session=")) {
        this.cookie = firstPart.includes("fbu_session=;") ? "" : firstPart;
      }
    }
    return res;
  }

  async login(username: string, password: string) {
    return this.fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
  }
}

async function run() {
  console.log(`Bắt đầu kiểm thử E2E tại ${BASE_URL}...`);

  // 1. Trang công khai
  const homeRes = await fetch(`${BASE_URL}/`);
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.ok(homeHtml.includes("Learn on FBU"));

  // 2. Chặn chưa đăng nhập
  const unauthApi = await fetch(`${BASE_URL}/api/student/exams`);
  assert.equal(unauthApi.status, 401);
  const unauthPage = await fetch(`${BASE_URL}/student`, { redirect: "manual" });
  assert.equal(unauthPage.status, 307);
  console.log("✓ Chặn truy cập khi chưa đăng nhập");

  // 3. Sai tài khoản & sai mật khẩu
  const badClient = new SessionClient();
  const nonExist = await badClient.login("NO_SUCH_MSSV", "123456");
  assert.equal(nonExist.status, 401);
  const wrongPw = await badClient.login("SV2026001", "WrongPassword");
  assert.equal(wrongPw.status, 401);
  console.log("✓ Chặn tài khoản không tồn tại & sai mật khẩu");

  // 3b. Học sinh tự đăng ký bằng MSSV + tự đặt mật khẩu -> trạng thái chờ duyệt -> Admin duyệt mới vào được
  const admin = new SessionClient();
  const adminLogin = await admin.login(
    process.env.SEED_ADMIN_USERNAME || "ADMIN01",
    process.env.SEED_ADMIN_PASSWORD || "AdminFbu@2026"
  );
  assert.equal(adminLogin.status, 200);

  const classesAdminRes = await admin.fetch("/api/admin/classes");
  assert.equal(classesAdminRes.status, 200);
  const classesAdminJson = await classesAdminRes.json();
  const tak12Admin = classesAdminJson.classes.find(
    (c: { code: string }) => c.code === "TA-K12"
  );
  assert.ok(tak12Admin);

  const selfRegMssv = `SVREG${Date.now().toString().slice(-5)}`;
  const regClient = new SessionClient();
  const regRes = await regClient.fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: "Đặng Minh Quân",
      username: selfRegMssv,
      classId: tak12Admin.id,
      password: "MySecretPassword@123",
      confirmPassword: "MySecretPassword@123",
    }),
  });
  assert.equal(regRes.status, 201);
  const regJson = await regRes.json();
  assert.equal(regJson.user.status, "PENDING");

  // Mỗi MSSV chỉ đăng ký 1 lần
  const dupRegRes = await regClient.fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: "Người Khác Trùng MSSV",
      username: selfRegMssv,
      classId: tak12Admin.id,
      password: "AnotherPassword@123",
      confirmPassword: "AnotherPassword@123",
    }),
  });
  assert.equal(dupRegRes.status, 409);

  // Chưa duyệt -> KHÔNG đăng nhập được và KHÔNG vào được bài
  const pendingLogin = await regClient.login(selfRegMssv, "MySecretPassword@123");
  assert.equal(pendingLogin.status, 403);
  const pendingExamsAccess = await regClient.fetch("/api/student/exams");
  assert.equal(pendingExamsAccess.status, 401);

  // Admin duyệt tài khoản -> đăng nhập và thấy bài thành công
  const approveRes = await admin.fetch(`/api/admin/users/${regJson.user.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "ACTIVE" }),
  });
  assert.equal(approveRes.status, 200);

  const approvedLogin = await regClient.login(selfRegMssv, "MySecretPassword@123");
  assert.equal(approvedLogin.status, 200);
  const approvedExamsRes = await regClient.fetch("/api/student/exams");
  assert.equal(approvedExamsRes.status, 200);
  const approvedExamsJson = await approvedExamsRes.json();
  assert.ok(approvedExamsJson.exams.length >= 1);

  // Kiểm tra Admin từ chối xóa yêu cầu đăng ký chờ duyệt
  const spamMssv = `SVSPAM${Date.now().toString().slice(-4)}`;
  const spamReg = await new SessionClient().fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: "Spam Test",
      username: spamMssv,
      password: "Password123",
      confirmPassword: "Password123",
    }),
  });
  assert.equal(spamReg.status, 201);
  const spamUserId = (await spamReg.json()).user.id;
  const rejectRes = await admin.fetch(`/api/admin/users/${spamUserId}`, {
    method: "DELETE",
  });
  assert.equal(rejectRes.status, 200);
  console.log("✓ Học sinh tự đăng ký MSSV + chờ duyệt (1 lần/MSSV) + Admin duyệt/từ chối hoạt động đúng");

  // 4. Admin tạo user lẻ, import Excel, khóa/mở tài khoản

  const uniqueMssv = `SVE2E${Date.now().toString().slice(-5)}`;
  const createRes = await admin.fetch("/api/admin/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: "Hoàng Thị Thu Thủy",
      username: uniqueMssv,
      role: "STUDENT",
      classCodes: ["TA-K12"],
    }),
  });
  assert.equal(createRes.status, 201);
  const createdJson = await createRes.json();
  assert.equal(createdJson.initialPassword, "HoangThiThuThuy");

  // Học sinh mới đăng nhập bằng mật khẩu mặc định rồi tự đổi mật khẩu
  const newStudent = new SessionClient();
  const stLogin = await newStudent.login(uniqueMssv, "HoangThiThuThuy");
  assert.equal(stLogin.status, 200);

  const chgPw = await newStudent.fetch("/api/auth/change-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      currentPassword: "HoangThiThuThuy",
      newPassword: "NewStudentPass@2026",
      confirmPassword: "NewStudentPass@2026",
    }),
  });
  assert.equal(chgPw.status, 200);

  const reloginOld = await new SessionClient().login(uniqueMssv, "HoangThiThuThuy");
  assert.equal(reloginOld.status, 401);
  const reloginNew = await new SessionClient().login(uniqueMssv, "NewStudentPass@2026");
  assert.equal(reloginNew.status, 200);

  // Admin khóa tài khoản -> phiên cũ bị chặn tức thì
  const lockRes = await admin.fetch(`/api/admin/users/${createdJson.user.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "LOCKED" }),
  });
  assert.equal(lockRes.status, 200);
  const blockedAfterLock = await newStudent.fetch("/api/student/exams");
  assert.equal(blockedAfterLock.status, 401);
  console.log("✓ Admin tạo tài khoản, học sinh đổi mật khẩu, khóa tài khoản vô hiệu hóa phiên cũ");

  // Admin import Excel danh sách tài khoản (nếu chưa import)
  const importBuf = await fs.readFile(
    path.join(process.cwd(), "public/templates/mau-import-tai-khoan.xlsx")
  );
  const importForm = new FormData();
  importForm.append(
    "file",
    new Blob([new Uint8Array(importBuf)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    "mau-import-tai-khoan.xlsx"
  );
  const importRes = await admin.fetch("/api/admin/users/import", {
    method: "POST",
    body: importForm,
  });
  assert.equal(importRes.status, 200);
  console.log("✓ Admin import hàng loạt từ Excel hoạt động");

  // 5. Giáo viên upload file Word mẫu -> xem trước -> xuất bản
  const teacher = new SessionClient();
  const tLogin = await teacher.login("GV001", "NguyenThuHa");
  assert.equal(tLogin.status, 200);

  const docxBuf = await fs.readFile(
    path.join(process.cwd(), "public/templates/mau-de-word.docx")
  );
  const uploadForm = new FormData();
  uploadForm.append(
    "file",
    new Blob([new Uint8Array(docxBuf)], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
    "mau-de-word.docx"
  );
  const uploadRes = await teacher.fetch("/api/teacher/upload", {
    method: "POST",
    body: uploadForm,
  });
  assert.equal(uploadRes.status, 200);
  const parsed = await uploadRes.json();
  assert.equal(parsed.questions.length, 5);

  const classesRes = await teacher.fetch("/api/teacher/classes");
  assert.equal(classesRes.status, 200);
  const classesData = await classesRes.json();
  const tak12 = classesData.classes.find((c: { code: string }) => c.code === "TA-K12");
  assert.ok(tak12);

  const publishRes = await teacher.fetch("/api/teacher/exams", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: `Đề E2E Word ${Date.now()}`,
      subject: "Tiếng Anh",
      durationMinutes: 15,
      maxAttempts: 2,
      displayMode: "ALL_IN_ONE",
      revealMode: "EXAM_AFTER_SUBMIT",
      shuffleQuestions: false,
      shuffleChoices: false,
      status: "PUBLISHED",
      allowedClassIds: [tak12.id],
      allowedStudentIds: [],
      sourceFileName: parsed.fileName,
      sourceFileType: parsed.fileType,
      sourceFileKey: parsed.sourceFileKey,
      sourceFileSize: parsed.fileSize,
      questions: parsed.questions.map((q: {
        content: string;
        explanation: string;
        correctOption: string;
        choices: Array<{ label: string; content: string }>;
      }) => ({
        content: q.content,
        explanation: q.explanation,
        correctOption: q.correctOption,
        choices: q.choices,
      })),
    }),
  });
  assert.equal(publishRes.status, 201);
  const publishedExam = (await publishRes.json()).exam;

  // Tải lại file gốc
  const dlFile = await teacher.fetch(`/api/files/${publishedExam.id}`);
  assert.equal(dlFile.status, 200);
  console.log("✓ Giáo viên upload .docx, xuất bản bài thi & tải lại file gốc");

  // 6. Học sinh SV2026001 làm bài chế độ Kiểm tra & kiểm tra bảo mật
  const studentA = new SessionClient();
  const sALogin = await studentA.login("SV2026001", "NguyenVanAn");
  assert.equal(sALogin.status, 200);

  const startRes = await studentA.fetch(
    `/api/student/exams/${publishedExam.id}/start`,
    { method: "POST" }
  );
  assert.equal(startRes.status, 201);
  const { attemptId } = await startRes.json();

  const attemptGet = await studentA.fetch(`/api/student/attempts/${attemptId}`);
  assert.equal(attemptGet.status, 200);
  const attemptJson = await attemptGet.json();
  // Đảm bảo KHÔNG lộ đáp án hay giải thích trong mã JSON khi đang thi
  for (const q of attemptJson.attempt.questions) {
    assert.equal(q.feedback, null);
    assert.equal(q.explanation, undefined);
    assert.equal(q.correctOptionLabel, undefined);
  }

  // Chọn đáp án cho cả 5 câu (chọn B cho câu 1, 2; C cho câu 3; B cho câu 4; A cho câu 5 => 5/5 đúng!)
  const picks = ["B", "B", "C", "B", "A"];
  for (let i = 0; i < attemptJson.attempt.questions.length; i++) {
    const q = attemptJson.attempt.questions[i];
    const picked = q.choices.find(
      (c: { displayLabel: string }) => c.displayLabel === picks[i]
    );
    const ansRes = await studentA.fetch(
      `/api/student/attempts/${attemptId}/answer`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: q.id, choiceId: picked.id }),
      }
    );
    assert.equal(ansRes.status, 200);
    const ansJson = await ansRes.json();
    assert.equal(ansJson.feedback, null);
  }

  const submitRes = await studentA.fetch(
    `/api/student/attempts/${attemptId}/submit`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }
  );
  assert.equal(submitRes.status, 200);
  const submitData = await submitRes.json();
  assert.equal(submitData.score, 10);
  assert.equal(submitData.correctCount, 5);

  // Học sinh B không xem được kết quả của Học sinh A
  const studentB = new SessionClient();
  const sBLogin = await studentB.login("SV2026002", "TranThiBinh");
  assert.equal(sBLogin.status, 200);
  const snoopRes = await studentB.fetch(`/api/student/attempts/${attemptId}/result`);
  assert.equal(snoopRes.status, 403);
  console.log("✓ Học sinh làm bài kiểm tra không lộ đáp án, chấm đúng 10/10 và chặn xem chéo kết quả");

  // 7. Chế độ Ôn tập (FBUPRAC1) hiện giải thích ngay từng câu trên học sinh mới được duyệt (regClient)
  const regExams = await (await regClient.fetch("/api/student/exams")).json();
  const pracExam = regExams.exams.find((e: { shareCode: string }) => e.shareCode === "FBUPRAC1");
  assert.ok(pracExam);
  const pracStart = await (
    await regClient.fetch(`/api/student/exams/${pracExam.id}/start`, {
      method: "POST",
    })
  ).json();
  const pracState = await (
    await regClient.fetch(`/api/student/attempts/${pracStart.attemptId}`)
  ).json();
  const firstQ = pracState.attempt.questions[0];
  const immediateRes = await regClient.fetch(
    `/api/student/attempts/${pracStart.attemptId}/answer`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questionId: firstQ.id,
        choiceId: firstQ.choices[0].id,
      }),
    }
  );
  assert.equal(immediateRes.status, 200);
  const immediateData = await immediateRes.json();
  assert.equal(immediateData.feedback.isCorrect, true);
  assert.ok(immediateData.feedback.explanation.length > 0);

  // Thử chọn lại câu đã chấm ở chế độ Ôn tập -> bị khóa (400)
  const retryPracticeRes = await regClient.fetch(
    `/api/student/attempts/${pracStart.attemptId}/answer`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questionId: firstQ.id,
        choiceId: firstQ.choices[1].id,
      }),
    }
  );
  assert.equal(retryPracticeRes.status, 400);

  // Nộp bài ôn tập
  const submitPrac = await regClient.fetch(
    `/api/student/attempts/${pracStart.attemptId}/submit`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }
  );
  assert.equal(submitPrac.status, 200);
  console.log("✓ Chế độ Ôn tập hiện ngay Đúng/Sai + Giải thích & khóa câu đã chọn");

  // 8. Giáo viên xem bảng kết quả và chi tiết lượt làm của SV2026001
  const tResults = await teacher.fetch(`/api/teacher/exams/${publishedExam.id}/results`);
  assert.equal(tResults.status, 200);
  const tResultsJson = await tResults.json();
  assert.equal(tResultsJson.attempts.length, 1);
  assert.equal(tResultsJson.attempts[0].score, 10);

  const tAttemptDetail = await teacher.fetch(`/api/teacher/attempts/${attemptId}`);
  assert.equal(tAttemptDetail.status, 200);
  console.log("✓ Giáo viên xem bảng điểm, thời gian làm và chi tiết bài làm của học sinh");

  // Xóa đề E2E vừa tạo để giữ DB sạch
  await teacher.fetch(`/api/teacher/exams/${publishedExam.id}`, {
    method: "DELETE",
  });

  console.log("=== TOÀN BỘ KIỂM THỬ E2E PHASE 1 ĐÃ ĐẠT 100% ===");
}

run().catch((err) => {
  console.error("E2E THẤT BẠI:", err);
  process.exit(1);
});

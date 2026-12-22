import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {
  FBU_MAJOR_OPTIONS,
  normalizeAdminMajorInput,
} from "../src/lib/admin-user-shared";
import {
  detectImportColumns,
  resolveImportClassTokens,
  type ImportableClassOption,
} from "../src/lib/admin-user-import";
import {
  GOOGLE_FORM_ALLOWED_CLASS_CODES,
  parseGoogleFormRegisterPayload,
  validateAllowedGoogleFormMajor,
} from "../src/lib/google-form-register";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

const SAMPLE_CLASSES: ImportableClassOption[] = [
  { id: "c_ta1", code: "TA1", name: "TIẾNG ANH 1", isOpen: true, maxCapacity: 1000, teacherId: "t1" },
  { id: "c_ta2", code: "TA2", name: "TIẾNG ANH 2", isOpen: true, maxCapacity: 1000, teacherId: "t1" },
  { id: "c_ta3", code: "TA3", name: "TIẾNG ANH 3", isOpen: true, maxCapacity: 1000, teacherId: "t1" },
  { id: "c_cn01", code: "CN01", name: "TA CHUYÊN NGÀNH 1 ( TIẾNG ANH  4)", isOpen: true, maxCapacity: 1000, teacherId: "t1" },
  { id: "c_cn02", code: "CN02", name: "TA CHUYÊN NGÀNH 2 ( TIẾNG ANH 5)", isOpen: true, maxCapacity: 1000, teacherId: "t1" },
  { id: "c_cntt1", code: "CN-CNTT1", name: "Chuyên ngành Công nghệ thông tin 1", isOpen: true, maxCapacity: 1000, teacherId: "t1" },
  { id: "c_tin1", code: "TIN1", name: "Tin học 1", isOpen: true, maxCapacity: 1000, teacherId: "t1" },
  { id: "c_tin2", code: "TIN2", name: "Tin học 2", isOpen: true, maxCapacity: 1000, teacherId: "t1" },
];

const EXPECTED_MAJORS = [
  "Công nghệ thông tin",
  "Tài chính - Ngân hàng",
  "Kế toán",
  "Kiểm toán",
  "Quản trị kinh doanh",
  "Kinh tế",
  "Luật kinh tế",
  "Ngôn ngữ Anh",
  "Ngôn ngữ Trung Quốc",
  "Logistics và Quản lý chuỗi cung ứng",
  "Khác",
] as const;

test("Đủ 11 ngành học chuẩn, đúng chính tả từng ngành (kể cả Tài chính - Ngân hàng)", () => {
  assert.deepEqual([...FBU_MAJOR_OPTIONS], [...EXPECTED_MAJORS]);
  assert.equal(normalizeAdminMajorInput("Tài chính - Ngân hàng"), "Tài chính - Ngân hàng");
  assert.equal(normalizeAdminMajorInput("Tài chính Ngân hàng"), "Tài chính - Ngân hàng");
  assert.equal(normalizeAdminMajorInput("Tài chính – Ngân hàng"), "Tài chính - Ngân hàng");

  for (const major of EXPECTED_MAJORS) {
    const res = validateAllowedGoogleFormMajor(major);
    assert.equal(res.ok, true, `Phải chấp nhận ngành "${major}"`);
    assert.equal(res.value, major, `Chuẩn hóa ngành "${major}" phải giữ đúng tên chuẩn`);

    const parsed = parseGoogleFormRegisterPayload({
      fullName: "Nguyễn Văn An",
      mssv: "2454800123",
      email: "nguyenvanan@gmail.com",
      major,
      classes: "Tin học 1",
    });
    assert.equal(parsed.ok, true, `Payload với ngành "${major}" phải hợp lệ`);
    if (parsed.ok) {
      assert.equal(parsed.data.major, major);
      assert.equal(parsed.data.rawClassesText, "Tin học 1");
    }
  }
});

test("Chấp nhận biến thể ngành học cũ (Tài chính Ngân hàng, Ngôn ngữ trung, viết tắt) và chặn ngành rác", () => {
  assert.equal(validateAllowedGoogleFormMajor("Tài chính Ngân hàng").value, "Tài chính - Ngân hàng");
  assert.equal(validateAllowedGoogleFormMajor("TCNH").value, "Tài chính - Ngân hàng");
  assert.equal(validateAllowedGoogleFormMajor("Ngôn ngữ trung").value, "Ngôn ngữ Trung Quốc");
  assert.equal(validateAllowedGoogleFormMajor("Logistics").value, "Logistics và Quản lý chuỗi cung ứng");
  assert.equal(validateAllowedGoogleFormMajor("CNTT").value, "Công nghệ thông tin");

  assert.equal(validateAllowedGoogleFormMajor("").ok, false);
  assert.equal(validateAllowedGoogleFormMajor("Ngành không tồn tại").ok, false);
  assert.equal(validateAllowedGoogleFormMajor("https://spam.example").ok, false);
  assert.equal(validateAllowedGoogleFormMajor("=CMD('calc')").ok, false);
});

test("Danh sách lớp cho phép tự duyệt Google Form có TIN1 và 6 lớp cũ, KHÔNG có TIN2", () => {
  for (const code of ["TA1", "TA2", "TA3", "CN01", "CN02", "CN-CNTT1", "TIN1"]) {
    assert.equal(
      GOOGLE_FORM_ALLOWED_CLASS_CODES.has(code),
      true,
      `Phải cho phép tự duyệt lớp ${code}`
    );
  }
  assert.equal(
    GOOGLE_FORM_ALLOWED_CLASS_CODES.has("TIN2"),
    false,
    "TUYỆT ĐỐI không cho phép tự duyệt TIN2 (Tin học 2 có phí 20.000đ) qua Google Form"
  );
  assert.equal(GOOGLE_FORM_ALLOWED_CLASS_CODES.size, 7);
});

test("Nhận diện đúng Tin học 1 (TIN1) và các lớp cũ, không mất lớp khi chọn nhiều lớp", () => {
  for (const input of [
    "Tin học 1",
    "tin học 1",
    "TIN1",
    "Tin 1",
    "TIN01",
    "TH1",
    "Lớp Tin học 1",
    "Tin học 1 (TIN1)",
  ]) {
    const res = resolveImportClassTokens(input, SAMPLE_CLASSES);
    assert.equal(res.ok, true, `Phải khớp "${input}"`);
    if (res.ok) {
      assert.deepEqual(
        res.classes.map((c) => c.code),
        ["TIN1"],
        `"${input}" phải khớp đúng mã TIN1`
      );
      assert.equal(GOOGLE_FORM_ALLOWED_CLASS_CODES.has(res.classes[0].code), true);
    }
  }

  const multi = resolveImportClassTokens(
    "Tiếng Anh 1, Tiếng Anh 2, Tiếng Anh 3, Tiếng Anh chuyên ngành 1, Tiếng Anh chuyên ngành 2, Tiếng Anh chuyên ngành CNTT, Tin học 1",
    SAMPLE_CLASSES
  );
  assert.equal(multi.ok, true);
  if (multi.ok) {
    assert.deepEqual(
      multi.classes.map((c) => c.code),
      ["TA1", "TA2", "TA3", "CN01", "CN02", "CN-CNTT1", "TIN1"]
    );
    assert.equal(
      multi.classes.every((c) => GOOGLE_FORM_ALLOWED_CLASS_CODES.has(c.code)),
      true
    );
  }
});

test("Tin học 2 (TIN2) nhận diện đúng mã nhưng bị chặn khỏi tự duyệt Google Form (kể cả khi chọn kèm lớp khác)", () => {
  for (const input of ["Tin học 2", "TIN2", "tin 2", "TH2", "Lớp Tin học 2", "Tin học 2 (TIN2)"]) {
    const res = resolveImportClassTokens(input, SAMPLE_CLASSES);
    assert.equal(res.ok, true, `Admin import vẫn nhận diện đúng "${input}"`);
    if (res.ok) {
      assert.deepEqual(res.classes.map((c) => c.code), ["TIN2"]);
      const disallowed = res.classes.filter(
        (c) => !GOOGLE_FORM_ALLOWED_CLASS_CODES.has(c.code.toUpperCase())
      );
      assert.equal(disallowed.length, 1, `Google Form phải chặn "${input}"`);
    }
  }

  const mixed = resolveImportClassTokens("Tin học 1, Tin học 2", SAMPLE_CLASSES);
  assert.equal(mixed.ok, true);
  if (mixed.ok) {
    const disallowed = mixed.classes.filter(
      (c) => !GOOGLE_FORM_ALLOWED_CLASS_CODES.has(c.code.toUpperCase())
    );
    assert.deepEqual(
      disallowed.map((c) => c.code),
      ["TIN2"]
    );
  }
});

test("Payload chấp nhận khóa lopHoc/lopTinHoc/monHoc và báo lỗi đúng khi thiếu lớp", () => {
  const fromLopHoc = parseGoogleFormRegisterPayload({
    fullName: "Trần Thị Bình",
    mssv: "2454800456",
    email: "binhtran@gmail.com",
    major: "Tài chính - Ngân hàng",
    lopHoc: "Tin học 1",
  });
  assert.equal(fromLopHoc.ok, true);
  if (fromLopHoc.ok) {
    assert.equal(fromLopHoc.data.rawClassesText, "Tin học 1");
    assert.equal(fromLopHoc.data.major, "Tài chính - Ngân hàng");
  }

  const missingClass = parseGoogleFormRegisterPayload({
    fullName: "Trần Thị Bình",
    mssv: "2454800456",
    email: "binhtran@gmail.com",
    major: "Kinh tế",
  });
  assert.equal(missingClass.ok, false);
  if (!missingClass.ok) {
    assert.ok(missingClass.errors.some((e) => e.includes("Thiếu lớp học muốn chọn")));
  }
});

test("detectImportColumns nhận diện cột lớp mới và không nhận nhầm cột Lớp hành chính", () => {
  const cols1 = detectImportColumns(["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp học muốn chọn"]);
  assert.equal(cols1.colClass, 4);

  const cols2 = detectImportColumns(["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp hành chính", "Lớp tiếng Anh / Tin học muốn chọn"]);
  assert.equal(cols2.colClass, 5);

  const cols3 = detectImportColumns(["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp Tin học"]);
  assert.equal(cols3.colClass, 4);
});

test("Kiểm tra quy tắc webhook Google Form và đăng ký trực tiếp trên web", () => {
  const root = path.resolve(__dirname, "..");
  const gformRoute = fs.readFileSync(
    path.join(root, "src/app/api/webhooks/google-form-register/route.ts"),
    "utf8"
  );
  // Chặn lớp không cho phép trước khi truy vấn/tạo tài khoản
  const disallowedIdx = gformRoute.indexOf("GOOGLE_FORM_ALLOWED_CLASS_CODES.has");
  const findExistingIdx = gformRoute.indexOf("const existingByUsername = await prisma.user.findFirst");
  const createUserIdx = gformRoute.indexOf("const user = await tx.user.create");
  assert.ok(disallowedIdx > 0 && findExistingIdx > disallowedIdx && createUserIdx > findExistingIdx);
  assert.ok(gformRoute.includes('c.code.toUpperCase() === "TIN2"'));
  assert.ok(gformRoute.includes("20.000đ"));

  // Không tạo trùng, chỉ thêm lớp còn thiếu (giữ nguyên lớp cũ)
  assert.ok(gformRoute.includes("const missingClasses = classResolution.classes.filter"));
  assert.ok(gformRoute.includes("!enrolledClassIds.has(c.id)"));
  assert.ok(gformRoute.includes('status: exceedsEmailLimit ? "PENDING" : "ACTIVE"'));
  assert.ok(gformRoute.includes('approvalStatus: exceedsEmailLimit ? "PENDING" : "APPROVED"'));
  assert.ok(gformRoute.includes('requestSource: "GOOGLE_FORM"'));
  assert.ok(gformRoute.includes("sendAdminCreatedAccountEmail"));

  // Đăng ký web trực tiếp vẫn chờ Admin/giáo viên duyệt
  const webRegister = fs.readFileSync(
    path.join(root, "src/app/api/auth/register/route.ts"),
    "utf8"
  );
  assert.ok(webRegister.includes('status: "PENDING"'));
  assert.ok(webRegister.includes('registrationSource: "WEB_DIRECT"'));
  assert.ok(webRegister.includes('approvalStatus: "PENDING"'));
  assert.ok(webRegister.includes('requestSource: "WEB_DIRECT"'));
});

test("Apps Script (google-form-auto-register.gs) chạy tốt trong VM, không còn lỗi ReferenceError và nhận diện đủ cột", () => {
  const root = path.resolve(__dirname, "..");
  const gsCode = fs.readFileSync(
    path.join(root, "scripts/google-form-auto-register.gs"),
    "utf8"
  );

  const fetchedPayloads: Array<{ url: string; payload: Record<string, unknown> }> = [];
  const writtenCells: Array<{ row: number; col: number; value: unknown }> = [];

  let sheetData: unknown[][] = [
    ["Dấu thời gian", "Họ và tên", "MSV", "Gmail", "Ngành học", "Lớp học muốn chọn", "Trạng thái tạo tài khoản"],
    ["2026-12-22T08:00:00Z", "Nguyễn Văn An", "2454800111", "an@gmail.com", "Tài chính - Ngân hàng", "Tin học 1", "Đã tạo"],
    ["2026-12-22T08:05:00Z", "Lê Thị Chi", "2454800222", "chi@gmail.com", "Logistics và Quản lý chuỗi cung ứng", "Tin học 1", ""],
  ];

  const makeMockSheet = (name = "Form Responses 1") => ({
    getName: () => name,
    getLastColumn: () => sheetData[0].length,
    getLastRow: () => sheetData.length,
    getParent: () => ({ getId: () => "sheet_test_id" }),
    getRange: (row: number, col: number, numRows = 1, numCols = 1) => ({
      getValues: () =>
        Array.from({ length: numRows }, (_, r) =>
          Array.from({ length: numCols }, (_, c) => sheetData[row - 1 + r]?.[col - 1 + c] ?? "")
        ),
      getDisplayValues: () =>
        Array.from({ length: numRows }, (_, r) =>
          Array.from({ length: numCols }, (_, c) =>
            String(sheetData[row - 1 + r]?.[col - 1 + c] ?? "")
          )
        ),
      setValue: (val: unknown) => {
        if (!sheetData[row - 1]) sheetData[row - 1] = [];
        sheetData[row - 1][col - 1] = val;
        writtenCells.push({ row, col, value: val });
      },
      setFontWeight: () => undefined,
    }),
  });

  const mockSheet = makeMockSheet();
  const mockSs = {
    getId: () => "sheet_test_id",
    getActiveSheet: () => mockSheet,
    getSheets: () => [mockSheet],
  };

  let mockFetchHandler = (url: string, opts: { payload: string }) => {
    fetchedPayloads.push({ url, payload: JSON.parse(opts.payload) });
    return {
      getResponseCode: () => 201,
      getContentText: () =>
        JSON.stringify({ ok: true, status: "CREATED", sheetStatus: "Đã tạo", emailSent: true }),
    };
  };

  const alerts: string[] = [];
  const sandbox = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) =>
          k === "WEBHOOK_SECRET" ? "test_secret_12345678901234567890" : "",
      }),
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => mockSs,
      getActiveSheet: () => mockSheet,
      flush: () => undefined,
      getUi: () => ({
        ButtonSet: { OK: "OK" },
        alert: (title: string, msg: string) => alerts.push(`${title}: ${msg}`),
      }),
    },
    LockService: {
      getDocumentLock: () => ({
        waitLock: () => undefined,
        tryLock: () => true,
        releaseLock: () => undefined,
      }),
    },
    UrlFetchApp: {
      fetch: (url: string, opts: { payload: string }) => mockFetchHandler(url, opts),
    },
    Utilities: {
      sleep: () => undefined,
      formatDate: () => "15:30 22/12/2026",
    },
    Logger: { log: () => undefined },
    ScriptApp: {
      getProjectTriggers: () => [],
      deleteTrigger: () => undefined,
    },
    console,
    Date,
    Number,
    String,
    Math,
    JSON,
    Object,
    Array,
  };

  vm.createContext(sandbox);
  vm.runInContext(gsCode, sandbox, { filename: "google-form-auto-register.gs" });

  // 1. Kiểm tra nhận diện cột mới & tránh cột Lớp hành chính
  for (const [headers, expectedCol] of [
    [["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp tiếng Anh muốn chọn"], 5],
    [["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp tiếng Anh / Tin học muốn chọn"], 5],
    [["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp học muốn chọn"], 5],
    [["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp hành chính", "Chọn lớp"], 6],
    [["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp Tin học"], 5],
    [["Họ tên", "MSV", "Gmail", "Ngành học", "Lớp hành chính"], -1],
  ] as const) {
    const headerSheet = {
      getLastColumn: () => headers.length,
      getRange: () => ({ getValues: () => [Array.from(headers)] }),
    };
    const detected = (sandbox as unknown as {
      detectColumns_: (s: unknown) => { colClass: number };
    }).detectColumns_(headerSheet);
    assert.equal(
      detected.colClass,
      expectedCol,
      `Headers ${JSON.stringify(headers)} phải nhận colClass=${expectedCol}, thực tế=${detected.colClass}`
    );
  }

  // 2. Chạy backfillPendingRows: dòng 2 là SKIPPED (trước đây bị crash ReferenceError: data is not defined), dòng 3 gửi TIN1
  (sandbox as unknown as { backfillPendingRows: () => void }).backfillPendingRows();
  assert.equal(
    fetchedPayloads.length,
    1,
    `Phải gửi đúng 1 dòng mới, alerts=${JSON.stringify(alerts)}`
  );
  assert.equal(fetchedPayloads[0].payload.classes, "Tin học 1");
  assert.equal(fetchedPayloads[0].payload.major, "Logistics và Quản lý chuỗi cung ứng");
  assert.equal(sheetData[2][6], "Đã tạo");
  assert.equal(alerts.length, 1);
  assert.ok(alerts[0].includes("Bỏ qua (đã xử lý trước đó hoặc dòng trống): 1 dòng"));

  // 3. Kiểm tra processGroupedRowsCore_ nhánh RECOVERED_SENT (trước đây có đoạn copy lỗi)
  sheetData = [
    ["Dấu thời gian", "Họ và tên", "MSV", "Gmail", "Ngành học", "Lớp học muốn chọn", "Trạng thái tạo tài khoản"],
    ["2026-12-22T09:00:00Z", "Phạm Minh Đức", "2454800333", "duc@gmail.com", "Kinh tế", "Tin học 1", "Lỗi: Lỗi HTTP 402"],
  ];
  mockFetchHandler = () => ({
    getResponseCode: () => 200,
    getContentText: () =>
      JSON.stringify({
        ok: true,
        status: "RECOVERED_SENT",
        sheetStatus: "Đã tạo lại - đã gửi Gmail",
        emailSent: true,
      }),
  });
  const cfg = (sandbox as unknown as { getConfig_: () => unknown }).getConfig_();
  const recSummary = (sandbox as unknown as {
    processGroupedRowsCore_: (c: unknown, o: unknown) => {
      ok: boolean;
      existsCount: number;
      emailSentCount: number;
      errorCount: number;
    };
    isRowHttp402RecoveryCandidate_: (s: string) => boolean;
  }).processGroupedRowsCore_(cfg, {
    recoveryMode: true,
    matcher: (sandbox as unknown as { isRowHttp402RecoveryCandidate_: (s: string) => boolean })
      .isRowHttp402RecoveryCandidate_,
    batchLimit: 10,
  });
  assert.equal(recSummary.ok, true);
  assert.equal(recSummary.existsCount, 1);
  assert.equal(recSummary.emailSentCount, 1);
  assert.equal(recSummary.errorCount, 0);
  assert.ok(writtenCells.length > 0);
});

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

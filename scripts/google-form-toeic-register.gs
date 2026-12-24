/**
 * ============================================================================
 * LEARN ON FBU — GOOGLE APPS SCRIPT CHO FORM ĐĂNG KÝ LỚP TOEIC RIÊNG (30.000Đ)
 * ============================================================================
 * Form công khai : https://docs.google.com/forms/d/e/1FAIpQLSdmBlCMyv1P9G6S1GJ6FiU99PkhnRcNjJpCcCdjJu_RdkWUgg/viewform
 * Sheet trả lời  : https://docs.google.com/spreadsheets/d/1bnWxEKLZ4Twyva82sT_387vYW1XR9xRLVVlp8vKPJ1Y/edit?gid=1881978885#gid=1881978885
 *
 * Dán toàn bộ code này vào:
 *   Google Sheet câu trả lời Form TOEIC -> Tiện ích mở rộng (Extensions) -> Apps Script
 *
 * Cấu hình BẮT BUỘC trong Project Settings -> Script Properties:
 *   - TOEIC_API_URL        : https://learnonfbu.vercel.app/api/webhooks/toeic-form-register
 *   - TOEIC_WEBHOOK_SECRET : <khóa bí mật trùng biến môi trường TOEIC_FORM_WEBHOOK_SECRET trên Vercel>
 *
 * TUYỆT ĐỐI KHÔNG dán giá trị secret vào Git hoặc chia sẻ công khai.
 * Không cần thêm cột mật khẩu vào Sheet — mật khẩu tạm (nếu tạo TK mới) chỉ gửi
 * thẳng qua Gmail của chính sinh viên sau khi SePay xác nhận đúng 30.000đ.
 * Form KHÔNG chứa QR tĩnh; web gửi Gmail QR riêng (đúng 30.000đ + mã FBU...) ngay
 * sau khi nhận Form. Link ảnh bill (nếu SV đính kèm) chỉ để Admin đối soát, không tự duyệt.
 */

var TOEIC_DEFAULT_API_URL = "https://learnonfbu.vercel.app/api/webhooks/toeic-form-register";
var TOEIC_STATUS_HEADER = "Trạng thái đơn TOEIC";
var TOEIC_ORDER_CODE_HEADER = "Mã đơn / Nội dung CK";
var TOEIC_LOOKUP_HEADER = "Link tra cứu đơn";
var TOEIC_MAX_BACKFILL_MS = 270000;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Learn on FBU TOEIC")
    .addItem("Chạy bù các dòng chưa gửi", "backfillToeicRows")
    .addItem("Chạy lại dòng đang chọn", "processActiveToeicRow")
    .addSeparator()
    .addItem("Kiểm tra cấu hình kết nối", "checkToeicConfigStatus")
    .addToUi();
}

/**
 * Trigger tự động khi sinh viên bấm Gửi Google Form TOEIC.
 * Cài đặt tại: Triggers -> Add Trigger -> onFormSubmit -> From spreadsheet -> On form submit.
 */
function onFormSubmit(e) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = e && e.range ? e.range.getSheet() : ss.getActiveSheet();
    var rowNum = e && e.range ? e.range.getRow() : sheet.getLastRow();
    if (rowNum < 2) return;

    var config = getToeicConfig_();
    var cols = ensureToeicColumns_(sheet);
    if (!config.secret) {
      sheet
        .getRange(rowNum, cols.statusCol)
        .setValue("Lỗi: Chưa đặt TOEIC_WEBHOOK_SECRET trong Script Properties");
      return;
    }

    processSingleToeicRow_(sheet, rowNum, cols, config);
  } finally {
    lock.releaseLock();
  }
}

function backfillToeicRows() {
  var ui = SpreadsheetApp.getUi();
  var config = getToeicConfig_();
  if (!config.secret) {
    ui.alert(
      "Thiếu khóa bí mật",
      "Hãy thêm TOEIC_WEBHOOK_SECRET trong Project Settings -> Script Properties.",
      ui.ButtonSet.OK
    );
    return;
  }

  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) {
    ui.alert("Đang có tiến trình khác chạy, vui lòng thử lại sau vài giây.");
    return;
  }

  try {
    var sheet = SpreadsheetApp.getActiveSheet();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      ui.alert("Bảng tính chưa có dòng đăng ký TOEIC nào.");
      return;
    }

    var cols = ensureToeicColumns_(sheet);
    var started = Date.now();
    var okCount = 0;
    var skipCount = 0;
    var errCount = 0;

    for (var rowNum = 2; rowNum <= lastRow; rowNum++) {
      if (Date.now() - started > TOEIC_MAX_BACKFILL_MS) break;
      var curCode = String(sheet.getRange(rowNum, cols.orderCodeCol).getDisplayValue() || "").trim();
      var curStatus = String(sheet.getRange(rowNum, cols.statusCol).getDisplayValue() || "").trim();
      if (curCode && curStatus.indexOf("Lỗi") !== 0) {
        skipCount++;
        continue;
      }
      var res = processSingleToeicRow_(sheet, rowNum, cols, config);
      if (res.skipped) skipCount++;
      else if (res.ok) okCount++;
      else errCount++;
      Utilities.sleep(800);
    }

    ui.alert(
      "Hoàn tất chạy bù Form TOEIC",
      "Thành công: " + okCount + " | Bỏ qua: " + skipCount + " | Lỗi: " + errCount,
      ui.ButtonSet.OK
    );
  } finally {
    lock.releaseLock();
  }
}

function processActiveToeicRow() {
  var ui = SpreadsheetApp.getUi();
  var config = getToeicConfig_();
  if (!config.secret) {
    ui.alert("Chưa đặt TOEIC_WEBHOOK_SECRET trong Script Properties.");
    return;
  }
  var sheet = SpreadsheetApp.getActiveSheet();
  var range = sheet.getActiveRange();
  if (!range || range.getRow() < 2) {
    ui.alert("Vui lòng chọn một dòng sinh viên (từ dòng 2 trở xuống).");
    return;
  }
  var cols = ensureToeicColumns_(sheet);
  var res = processSingleToeicRow_(sheet, range.getRow(), cols, config);
  SpreadsheetApp.flush();
  ui.alert("Kết quả dòng " + range.getRow(), res.sheetStatus || res.status, ui.ButtonSet.OK);
}

function checkToeicConfigStatus() {
  var ui = SpreadsheetApp.getUi();
  var config = getToeicConfig_();
  var sheet = SpreadsheetApp.getActiveSheet();
  var cols = detectToeicColumns_(sheet);

  var lines = [
    "1. TOEIC_API_URL: " + config.apiUrl,
    "2. TOEIC_WEBHOOK_SECRET: " + (config.secret ? "Đã cấu hình (" + config.secret.length + " ký tự)" : "CHƯA CẤU HÌNH"),
    "",
    "3. Nhận diện cột:",
    "• Họ tên: " + (cols.colName > 0 ? "Cột " + cols.colName : "CHƯA THẤY"),
    "• MSV: " + (cols.colMssv > 0 ? "Cột " + cols.colMssv : "CHƯA THẤY"),
    "• Gmail: " + (cols.colEmail > 0 ? "Cột " + cols.colEmail : "CHƯA THẤY"),
    "• SĐT Zalo: " + (cols.colPhone > 0 ? "Cột " + cols.colPhone : "Không bắt buộc"),
    "• Ngành học: " + (cols.colMajor > 0 ? "Cột " + cols.colMajor : "CHƯA THẤY"),
    "• Lớp hành chính: " + (cols.colStudentClass > 0 ? "Cột " + cols.colStudentClass : "Không bắt buộc"),
    "• Xác nhận ĐK 30.000đ: " + (cols.colConfirm > 0 ? "Cột " + cols.colConfirm : "Tự chấp nhận nếu Form không tách cột"),
    "• Ảnh bill (tùy chọn): " + (cols.colBill > 0 ? "Cột " + cols.colBill : "Không thấy / Tùy chọn"),
  ];
  ui.alert("Kiểm tra cấu hình Form TOEIC", lines.join("\n"), ui.ButtonSet.OK);
}

/* ==========================================================================
 * HÀM NỘI BỘ
 * ========================================================================== */

function getToeicConfig_() {
  var props = PropertiesService.getScriptProperties();
  var apiUrl = (props.getProperty("TOEIC_API_URL") || TOEIC_DEFAULT_API_URL).trim();
  var secret = (props.getProperty("TOEIC_WEBHOOK_SECRET") || "").trim();
  return { apiUrl: apiUrl, secret: secret };
}

function normalizeHeader_(raw) {
  var s = String(raw || "").trim().replace(/đ/g, "d").replace(/Đ/g, "D");
  if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function detectToeicColumns_(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var cols = {
    colTimestamp: -1,
    colName: -1,
    colMssv: -1,
    colEmail: -1,
    colPhone: -1,
    colMajor: -1,
    colStudentClass: -1,
    colConfirm: -1,
    colBill: -1,
    statusCol: -1,
    orderCodeCol: -1,
    lookupCol: -1,
  };

  for (var i = 0; i < headers.length; i++) {
    var key = normalizeHeader_(headers[i]);
    var col = i + 1;
    if (!key) continue;

    if (cols.colTimestamp === -1 && (key === "timestamp" || key === "dauthoigian" || key === "thoigian")) {
      cols.colTimestamp = col;
    } else if (cols.colName === -1 && (key.indexOf("hovaten") === 0 || key.indexOf("hoten") === 0 || key === "fullname")) {
      cols.colName = col;
    } else if (cols.colMssv === -1 && (key === "msv" || key === "mssv" || key.indexOf("masinhvien") === 0 || key.indexOf("masosinhvien") === 0 || key.indexOf("msv") === 0 || key.indexOf("mssv") === 0)) {
      cols.colMssv = col;
    } else if (cols.colEmail === -1 && (key.indexOf("gmail") === 0 || key.indexOf("email") === 0 || key.indexOf("diachigmail") === 0 || key.indexOf("diachiemail") === 0)) {
      cols.colEmail = col;
    } else if (cols.colPhone === -1 && (key.indexOf("sdt") === 0 || key.indexOf("sodienthoai") === 0 || key.indexOf("zalo") === 0 || key.indexOf("phone") === 0)) {
      cols.colPhone = col;
    } else if (cols.colMajor === -1 && (key.indexOf("nganhlop") === 0 || key.indexOf("nganhhoc") === 0 || key === "nganh" || key === "major")) {
      cols.colMajor = col;
    } else if (cols.colStudentClass === -1 && (key.indexOf("lophanhchinh") === 0 || key === "lopsinhvien" || key === "lop")) {
      cols.colStudentClass = col;
    } else if (
      cols.colConfirm === -1 &&
      (key.indexOf("xacnhan") !== -1 ||
        key.indexOf("dongy") !== -1 ||
        key.indexOf("camket") !== -1)
    ) {
      cols.colConfirm = col;
    } else if (
      cols.colBill === -1 &&
      (key.indexOf("anhbill") !== -1 ||
        key.indexOf("bill") !== -1 ||
        key.indexOf("minhchung") !== -1 ||
        key.indexOf("anhchuyenkhoan") !== -1 ||
        key.indexOf("receipt") !== -1 ||
        key.indexOf("proof") !== -1)
    ) {
      cols.colBill = col;
    } else if (cols.statusCol === -1 && key === normalizeHeader_(TOEIC_STATUS_HEADER)) {
      cols.statusCol = col;
    } else if (cols.orderCodeCol === -1 && key === normalizeHeader_(TOEIC_ORDER_CODE_HEADER)) {
      cols.orderCodeCol = col;
    } else if (cols.lookupCol === -1 && key === normalizeHeader_(TOEIC_LOOKUP_HEADER)) {
      cols.lookupCol = col;
    }
  }
  return cols;
}

function ensureToeicColumns_(sheet) {
  var cols = detectToeicColumns_(sheet);
  var nextCol = Math.max(sheet.getLastColumn(), 1) + 1;
  if (cols.orderCodeCol === -1) {
    cols.orderCodeCol = nextCol++;
    sheet.getRange(1, cols.orderCodeCol).setValue(TOEIC_ORDER_CODE_HEADER);
  }
  if (cols.statusCol === -1) {
    cols.statusCol = nextCol++;
    sheet.getRange(1, cols.statusCol).setValue(TOEIC_STATUS_HEADER);
  }
  if (cols.lookupCol === -1) {
    cols.lookupCol = nextCol++;
    sheet.getRange(1, cols.lookupCol).setValue(TOEIC_LOOKUP_HEADER);
  }
  return cols;
}

function formatPhoneValue_(rawVal, displayVal) {
  var disp = String(displayVal || "").trim();
  if (disp && /^0\d+$/.test(disp.replace(/[\s.-]+/g, ""))) return disp;
  if (typeof rawVal === "number" && Number.isInteger(rawVal) && rawVal >= 100000000 && rawVal <= 999999999) {
    return "0" + String(rawVal);
  }
  return disp;
}

function extractBillCellUrls_(sheet, rowNum, billCol) {
  if (billCol <= 0) return "";
  var cell = sheet.getRange(rowNum, billCol);
  var displayText = String(cell.getDisplayValue() || "").trim();
  var rich = null;
  try {
    rich = cell.getRichTextValue();
  } catch (e) {
    rich = null;
  }
  if (rich) {
    var linkUrl = rich.getLinkUrl();
    if (linkUrl) return linkUrl;
    var runs = rich.getRuns ? rich.getRuns() : [];
    var urls = [];
    for (var i = 0; i < runs.length; i++) {
      var u = runs[i].getLinkUrl();
      if (u && urls.indexOf(u) === -1) urls.push(u);
    }
    if (urls.length > 0) return urls.join(", ");
  }
  return displayText;
}

function processSingleToeicRow_(sheet, rowNum, cols, config) {
  if (cols.colName === -1 || cols.colMssv === -1 || cols.colEmail === -1 || cols.colMajor === -1) {
    var miss = "Lỗi: Thiếu cột bắt buộc (Họ tên, MSV, Gmail, Ngành học)";
    sheet.getRange(rowNum, cols.statusCol).setValue(miss);
    return { ok: false, status: "ERROR", sheetStatus: miss };
  }

  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var rawRow = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  var dispRow = sheet.getRange(rowNum, 1, 1, lastCol).getDisplayValues()[0];

  var fullName = String(dispRow[cols.colName - 1] || "").trim();
  var mssv = String(dispRow[cols.colMssv - 1] || "").trim();
  var email = String(dispRow[cols.colEmail - 1] || "").trim();
  var major = String(dispRow[cols.colMajor - 1] || "").trim();
  var phone =
    cols.colPhone > 0
      ? formatPhoneValue_(rawRow[cols.colPhone - 1], dispRow[cols.colPhone - 1])
      : "";
  var studentClass =
    cols.colStudentClass > 0
      ? String(dispRow[cols.colStudentClass - 1] || "").trim()
      : "";
  var confirmVal =
    cols.colConfirm > 0
      ? String(dispRow[cols.colConfirm - 1] || "").trim()
      : undefined;
  var billUrl = extractBillCellUrls_(sheet, rowNum, cols.colBill);
  var submittedAt =
    cols.colTimestamp > 0
      ? String(dispRow[cols.colTimestamp - 1] || "").trim()
      : "";

  if (!fullName && !mssv && !email) {
    return { ok: true, skipped: true, status: "EMPTY" };
  }

  var payload = {
    spreadsheetId: sheet.getParent().getId(),
    sheetName: sheet.getName(),
    sheetRow: rowNum,
    submittedAt: submittedAt,
    fullName: fullName,
    mssv: mssv,
    email: email,
    phone: phone || null,
    major: major,
    studentClass: studentClass || null,
    billUrl: billUrl || null,
  };
  if (confirmVal !== undefined) {
    payload.registrationConfirmed = confirmVal;
  }

  try {
    var response = UrlFetchApp.fetch(config.apiUrl, {
      method: "post",
      contentType: "application/json",
      headers: {
        Authorization: "Bearer " + config.secret,
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
    var code = response.getResponseCode();
    var data = null;
    try {
      data = JSON.parse(response.getContentText() || "");
    } catch (e) {
      data = null;
    }

    var sheetStatus = (data && data.sheetStatus) || (data && data.message) || ("HTTP " + code);
    if (data && data.orderCode) {
      sheet.getRange(rowNum, cols.orderCodeCol).setValue(data.orderCode);
    }
    if (data && data.lookupUrl) {
      sheet.getRange(rowNum, cols.lookupCol).setValue(data.lookupUrl);
    }
    sheet.getRange(rowNum, cols.statusCol).setValue(sheetStatus);

    return {
      ok: Boolean(data && data.ok) && code >= 200 && code < 300,
      status: (data && data.status) || "ERROR",
      sheetStatus: sheetStatus,
    };
  } catch (err) {
    var errMsg = "Lỗi kết nối máy chủ: " + err;
    sheet.getRange(rowNum, cols.statusCol).setValue(errMsg);
    return { ok: false, status: "NETWORK_ERROR", sheetStatus: errMsg };
  }
}

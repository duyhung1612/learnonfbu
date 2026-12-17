/**
 * ============================================================================
 * LEARN ON FBU — GOOGLE APPS SCRIPT TỰ ĐỘNG TẠO TÀI KHOẢN TỪ GOOGLE FORM
 * ============================================================================
 * Dán toàn bộ nội dung file này vào:
 *   Google Sheet câu trả lời Form -> Tiện ích mở rộng (Extensions) -> Apps Script
 *
 * Khuyến nghị lưu API_URL và WEBHOOK_SECRET trong:
 *   Project Settings -> Script Properties
 * Hoặc điền trực tiếp vào 2 hằng số mặc định ngay bên dưới nếu dùng nội bộ.
 */

var DEFAULT_API_URL = "https://learnonfbu.vercel.app/api/webhooks/google-form-register";
var DEFAULT_RESEND_API_URL = "https://learnonfbu.vercel.app/api/webhooks/google-form-resend";
var DEFAULT_WEBHOOK_SECRET = ""; // Dán khóa bí mật trùng với GOOGLE_FORM_WEBHOOK_SECRET trên Vercel (hoặc đặt trong Script Properties)
var STATUS_COLUMN_HEADER = "Trạng thái tạo tài khoản";
var MAX_BACKFILL_MS = 270000; // 4 phút 30 giây (tránh vượt giới hạn 6 phút của Apps Script)
var RESEND_BATCH_SIZE = 15; // Gửi rải từng đợt nhỏ để tránh chạm giới hạn Gmail

/**
 * Tạo menu "Learn on FBU" trên thanh công cụ Google Sheet mỗi khi mở bảng tính.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Learn on FBU")
    .addItem("Chạy bù các dòng cũ chưa tạo", "backfillPendingRows")
    .addItem("Gửi lại Gmail chưa nhận (đợt 15 dòng)", "resendFailedEmailsBatch")
    .addItem("Chạy lại dòng đang chọn", "processActiveRow")
    .addSeparator()
    .addItem("Kiểm tra cấu hình kết nối", "checkConfigStatus")
    .addToUi();
}

/**
 * Trigger tự động chạy ngay khi sinh viên bấm Gửi (Submit) Google Form.
 * Cài đặt tại: Triggers -> Add Trigger -> onFormSubmit -> From spreadsheet -> On form submit.
 */
function onFormSubmit(e) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = e && e.range ? e.range.getSheet() : ss.getActiveSheet();
    var rowNum = e && e.range ? e.range.getRow() : sheet.getLastRow();
    if (rowNum < 2) {
      return;
    }

    var config = getConfig_();
    if (!config.secret) {
      var colsMissingSecret = ensureColumns_(sheet);
      writeStatusCell_(
        sheet,
        rowNum,
        colsMissingSecret.statusCol,
        "Lỗi: Chưa cấu hình WEBHOOK_SECRET trong Apps Script"
      );
      return;
    }

    var cols = ensureColumns_(sheet);
    processSingleRow_(sheet, rowNum, cols, config);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Nút menu: Chạy bù tất cả các dòng cũ chưa có trạng thái "Đã tạo" hoặc "Đã tồn tại"
 * (bao gồm dòng để trống trạng thái và dòng từng báo "Lỗi:...").
 */
function backfillPendingRows() {
  var ui = SpreadsheetApp.getUi();
  var config = getConfig_();
  if (!config.secret) {
    ui.alert(
      "Thiếu khóa bí mật",
      "Vui lòng cài đặt WEBHOOK_SECRET trong Project Settings -> Script Properties (hoặc biến DEFAULT_WEBHOOK_SECRET ở đầu file script).",
      ui.ButtonSet.OK
    );
    return;
  }

  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) {
    ui.alert(
      "Đang có tiến trình khác chạy",
      "Hệ thống đang xử lý dòng khác, vui lòng đợi vài giây rồi thử lại.",
      ui.ButtonSet.OK
    );
    return;
  }

  try {
    var sheet = SpreadsheetApp.getActiveSheet();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      ui.alert("Chưa có dữ liệu", "Bảng tính hiện chưa có dòng đăng ký nào.", ui.ButtonSet.OK);
      return;
    }

    var cols = ensureColumns_(sheet);
    if (cols.colName === -1 || cols.colMssv === -1 || cols.colEmail === -1 || cols.colClass === -1) {
      ui.alert(
        "Thiếu cột dữ liệu bắt buộc",
        formatMissingColumnsMessage_(cols),
        ui.ButtonSet.OK
      );
      return;
    }

    var startedMs = Date.now();
    var createdCount = 0;
    var existsCount = 0;
    var errorCount = 0;
    var skippedCount = 0;
    var stoppedEarly = false;

    for (var rowNum = 2; rowNum <= lastRow; rowNum++) {
      if (Date.now() - startedMs > MAX_BACKFILL_MS) {
        stoppedEarly = true;
        break;
      }

      var result = processSingleRow_(sheet, rowNum, cols, config);
      if (result.outcome === "PAUSED") {
        SpreadsheetApp.flush();
        ui.alert(
          "Hệ thống đang tạm dừng tạo tự động",
          (result.sheetStatus || "Admin hoặc hệ thống chống spam đang tạm dừng tạo tài khoản tự động.") +
            "\nVui lòng vào Admin -> Cài đặt để kiểm tra nhật ký và bấm Bật lại trước khi chạy bù tiếp.",
          ui.ButtonSet.OK
        );
        return;
      } else if (result.outcome === "CREATED" || result.outcome === "PENDING_ADMIN") {
        createdCount++;
        SpreadsheetApp.flush();
        Utilities.sleep(350);
      } else if (result.outcome === "EXISTS" || result.outcome === "NEEDS_ADMIN_REVIEW") {
        existsCount++;
        SpreadsheetApp.flush();
        Utilities.sleep(200);
      } else if (result.outcome === "ERROR") {
        errorCount++;
        SpreadsheetApp.flush();
        Utilities.sleep(200);
      } else {
        skippedCount++;
      }
    }

    var lines = [
      "Kết quả chạy bù dữ liệu:",
      "• Đã tạo mới: " + createdCount + " dòng",
      "• Đã tồn tại (không tạo lại): " + existsCount + " dòng",
      "• Lỗi (xem chi tiết ở cột Trạng thái): " + errorCount + " dòng",
      "• Bỏ qua (đã xử lý trước đó hoặc dòng trống): " + skippedCount + " dòng"
    ];
    if (stoppedEarly) {
      lines.push("");
      lines.push(
        "Lưu ý: Đã tạm dừng an toàn gần ngưỡng thời gian Google (4.5 phút). Hãy bấm chạy bù thêm 1 lần nữa để xử lý tiếp các dòng còn lại."
      );
    }

    ui.alert("Hoàn tất chạy bù Learn on FBU", lines.join("\n"), ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Nút menu: Chạy lại đúng dòng đang bôi đen trên Sheet.
 */
function processActiveRow() {
  var ui = SpreadsheetApp.getUi();
  var config = getConfig_();
  if (!config.secret) {
    ui.alert(
      "Thiếu khóa bí mật",
      "Vui lòng cài đặt WEBHOOK_SECRET trước khi chạy.",
      ui.ButtonSet.OK
    );
    return;
  }

  var sheet = SpreadsheetApp.getActiveSheet();
  var range = sheet.getActiveRange();
  if (!range || range.getRow() < 2) {
    ui.alert("Chọn dòng dữ liệu", "Vui lòng bấm chọn một dòng sinh viên (từ dòng 2 trở xuống).", ui.ButtonSet.OK);
    return;
  }

  var cols = ensureColumns_(sheet);
  var rowNum = range.getRow();
  var result = processSingleRow_(sheet, rowNum, cols, config, true);
  SpreadsheetApp.flush();

  ui.alert(
    "Kết quả xử lý dòng " + rowNum,
    "Trạng thái: " + (result.sheetStatus || result.outcome),
    ui.ButtonSet.OK
  );
}

/**
 * Nút menu: Kiểm tra nhanh URL API, khóa bí mật và các cột nhận diện được trên Sheet.
 */
function checkConfigStatus() {
  var ui = SpreadsheetApp.getUi();
  var config = getConfig_();
  var sheet = SpreadsheetApp.getActiveSheet();
  var cols = detectColumns_(sheet);

  var msg = [
    "1. Địa chỉ API: " + config.apiUrl,
    "2. Khóa bí mật (WEBHOOK_SECRET): " + (config.secret ? "Đã cấu hình (" + config.secret.length + " ký tự)" : "CHƯA CẤU HÌNH"),
    "",
    "3. Nhận diện cột trên Sheet \"" + sheet.getName() + "\":",
    "• Họ tên: " + (cols.colName > 0 ? "Cột " + cols.colName : "CHƯA THẤY"),
    "• MSSV: " + (cols.colMssv > 0 ? "Cột " + cols.colMssv : "CHƯA THẤY"),
    "• Gmail: " + (cols.colEmail > 0 ? "Cột " + cols.colEmail : "CHƯA THẤY"),
    "• Ngành học: " + (cols.colMajor > 0 ? "Cột " + cols.colMajor : "Không thấy (tùy chọn)"),
    "• Lớp tiếng Anh: " + (cols.colClass > 0 ? "Cột " + cols.colClass : "CHƯA THẤY"),
    "• Cột trạng thái: " + (cols.statusCol > 0 ? "Cột " + cols.statusCol : "Sẽ tự thêm khi chạy")
  ];

  ui.alert("Kiểm tra cấu hình Learn on FBU", msg.join("\n"), ui.ButtonSet.OK);
}

/* ==========================================================================
 * CÁC HÀM NỘI BỘ (KHÔNG CẦN CHỈNH SỬA)
 * ========================================================================== */

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  var apiUrl = (props.getProperty("API_URL") || DEFAULT_API_URL || "").trim();
  var resendApiUrl = (props.getProperty("RESEND_API_URL") || DEFAULT_RESEND_API_URL || "").trim();
  var secret = (props.getProperty("WEBHOOK_SECRET") || DEFAULT_WEBHOOK_SECRET || "").trim();
  return {
    apiUrl: apiUrl,
    resendApiUrl: resendApiUrl,
    secret: secret
  };
}

function formatVietnamTimestamp_() {
  return Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "HH:mm dd/MM/yyyy");
}

function isRowNeedsEmailResend_(statusText) {
  var s = String(statusText || "").trim();
  if (!s) return false;
  var lower = s.toLowerCase();
  if (s.indexOf("Đã gửi lại") === 0 || s.indexOf("Đã đăng nhập") === 0) {
    return false;
  }
  return (
    s.indexOf("Chờ hạn mức") === 0 ||
    (s.indexOf("Đã tạo") === 0 && lower.indexOf("chưa gửi được") !== -1) ||
    lower.indexOf("lỗi: chạm giới hạn") === 0
  );
}

/**
 * Menu Sheet: Gửi lại Gmail từng đợt nhỏ (cũ nhất trước) cho các dòng chưa gửi được Gmail.
 */
function resendFailedEmailsBatch() {
  var ui = SpreadsheetApp.getUi();
  var config = getConfig_();
  if (!config.secret) {
    ui.alert(
      "Thiếu khóa bí mật",
      "Vui lòng cài đặt WEBHOOK_SECRET trong Project Settings -> Script Properties trước khi chạy.",
      ui.ButtonSet.OK
    );
    return;
  }

  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) {
    ui.alert(
      "Đang có tiến trình khác chạy",
      "Hệ thống đang xử lý dòng khác, vui lòng đợi vài giây rồi thử lại.",
      ui.ButtonSet.OK
    );
    return;
  }

  try {
    var summary = resendFailedEmailsBatchCore_(RESEND_BATCH_SIZE, config);
    var lines = [
      "Kết quả đợt gửi lại Gmail (cũ nhất trước):",
      "• Tổng dòng chưa gửi được trước khi chạy: " + summary.totalUnsentBefore,
      "• Đã gửi lại thành công: " + summary.resentCount,
      "• Đã nhận trước đó / Đã tự đổi mật khẩu: " + (summary.alreadySentCount + summary.alreadyActiveCount),
      "• Lỗi khác: " + summary.errorCount,
      "• Còn chờ hạn mức: " + summary.remainingPending
    ];
    if (summary.stoppedByQuota) {
      lines.push("");
      lines.push("Tạm dừng sớm vì Gmail chạm lại giới hạn gửi trong ngày (các dòng chưa gửi đã đánh dấu 'Chờ hạn mức').");
    }
    ui.alert("Gửi lại Gmail Learn on FBU", lines.join("\n"), ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Hàm chạy không cần UI dialog (dùng được trực tiếp trong trình soạn Apps Script).
 */
function resendFailedEmailsBatchHeadless() {
  var config = getConfig_();
  if (!config.secret) {
    throw new Error("Thiếu WEBHOOK_SECRET trong Script Properties.");
  }
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var summary = resendFailedEmailsBatchCore_(RESEND_BATCH_SIZE, config);
    Logger.log("RESEND_BATCH_SUMMARY=" + JSON.stringify(summary));
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Gửi rải từng đợt nhỏ riêng cho nhóm dòng 588..678 đang chờ hạn mức.
 */
function resendPending588To678Headless() {
  var config = getConfig_();
  if (!config.secret) {
    throw new Error("Thiếu WEBHOOK_SECRET trong Script Properties.");
  }
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var summary = resendFailedEmailsBatchCore_(RESEND_BATCH_SIZE, config, {
      minRow: 588,
      maxRow: 678
    });
    Logger.log("RESEND_BATCH_SUMMARY=" + JSON.stringify(summary));
    return summary;
  } finally {
    lock.releaseLock();
  }
}

function resendFailedEmailsBatchCore_(batchLimit, config, options) {
  var opts = options || {};
  var minRow = typeof opts.minRow === "number" ? opts.minRow : 2;
  var maxRow = typeof opts.maxRow === "number" ? opts.maxRow : 9999999;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var sheet = sheets[0];
  var cols = ensureColumns_(sheet);

  for (var sIdx = 0; sIdx < sheets.length; sIdx++) {
    var candidate = sheets[sIdx];
    var cCols = detectColumns_(candidate);
    if (cCols.colMssv > 0 && cCols.statusCol > 0) {
      sheet = candidate;
      cols = ensureColumns_(sheet);
      break;
    }
  }

  var lastRow = sheet.getLastRow();
  var pendingRows = [];
  if (lastRow >= 2 && cols.statusCol > 0 && cols.colMssv > 0) {
    var lastCol = Math.max(sheet.getLastColumn(), cols.statusCol);
    var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    for (var i = 0; i < values.length; i++) {
      var rowNum = i + 2;
      if (rowNum < minRow || rowNum > maxRow) continue;
      var rowArr = values[i];
      var statusVal = String(rowArr[cols.statusCol - 1] || "").trim();
      var mssvVal = String(rowArr[cols.colMssv - 1] || "").trim();
      var emailVal = cols.colEmail > 0 ? String(rowArr[cols.colEmail - 1] || "").trim() : "";
      if (mssvVal && isRowNeedsEmailResend_(statusVal)) {
        pendingRows.push({
          rowNum: rowNum,
          mssv: mssvVal,
          email: emailVal,
          currentStatus: statusVal
        });
      }
    }
  }

  var totalUnsentBefore = pendingRows.length;
  var limit = Math.min(pendingRows.length, batchLimit || RESEND_BATCH_SIZE);
  var resentCount = 0;
  var alreadySentCount = 0;
  var alreadyActiveCount = 0;
  var errorCount = 0;
  var processed = 0;
  var stoppedByQuota = false;
  var stoppedReason = "";
  var details = [];

  for (var j = 0; j < limit; j++) {
    var item = pendingRows[j];
    processed++;
    try {
      var res = UrlFetchApp.fetch(config.resendApiUrl, {
        method: "post",
        contentType: "application/json",
        headers: {
          Authorization: "Bearer " + config.secret
        },
        payload: JSON.stringify({
          mssv: item.mssv,
          email: item.email,
          sheetRow: item.rowNum
        }),
        muteHttpExceptions: true
      });
      var code = res.getResponseCode();
      var data = null;
      try {
        data = JSON.parse(res.getContentText() || "");
      } catch (e) {
        data = null;
      }

      var statusText = (data && data.sheetStatus) || "";
      if (code === 429 || (data && data.status === "QUOTA_EXCEEDED")) {
        stoppedByQuota = true;
        stoppedReason = (data && data.error) || "Gmail chạm giới hạn gửi trong ngày";
        writeStatusCell_(sheet, item.rowNum, cols.statusCol, "Chờ hạn mức");
        for (var k = j + 1; k < pendingRows.length; k++) {
          if (pendingRows[k].currentStatus !== "Chờ hạn mức") {
            writeStatusCell_(sheet, pendingRows[k].rowNum, cols.statusCol, "Chờ hạn mức");
          }
        }
        SpreadsheetApp.flush();
        details.push({ row: item.rowNum, mssv: item.mssv, email: item.email, outcome: "QUOTA_EXCEEDED" });
        break;
      }

      if (code === 200 && data && data.status === "RESENT") {
        resentCount++;
        var sentAt = formatVietnamTimestamp_();
        var sheetLabel = "Đã gửi lại (" + sentAt + ")";
        writeStatusCell_(sheet, item.rowNum, cols.statusCol, sheetLabel);
        details.push({
          row: item.rowNum,
          mssv: item.mssv,
          email: item.email,
          outcome: "RESENT",
          sentAt: sentAt
        });
      } else if (data && data.status === "ALREADY_SENT") {
        alreadySentCount++;
        writeStatusCell_(
          sheet,
          item.rowNum,
          cols.statusCol,
          statusText || "Đã gửi lại (trước đó đã nhận)"
        );
        details.push({ row: item.rowNum, mssv: item.mssv, email: item.email, outcome: "ALREADY_SENT" });
      } else if (data && data.status === "ALREADY_ACTIVE") {
        alreadyActiveCount++;
        writeStatusCell_(
          sheet,
          item.rowNum,
          cols.statusCol,
          statusText || "Đã đăng nhập & đổi mật khẩu (không gửi lại)"
        );
        details.push({ row: item.rowNum, mssv: item.mssv, email: item.email, outcome: "ALREADY_ACTIVE" });
      } else {
        errorCount++;
        var errMsg =
          statusText ||
          (data && (data.error || data.message)) ||
          "Lỗi HTTP " + code;
        if (String(errMsg).indexOf("Lỗi:") !== 0) {
          errMsg = "Lỗi: " + errMsg;
        }
        writeStatusCell_(sheet, item.rowNum, cols.statusCol, errMsg);
        details.push({
          row: item.rowNum,
          mssv: item.mssv,
          email: item.email,
          outcome: "ERROR",
          message: errMsg
        });
      }
      SpreadsheetApp.flush();
    } catch (err) {
      errorCount++;
      var netMsg = "Lỗi: Không kết nối được API gửi lại (" + err + ")";
      writeStatusCell_(sheet, item.rowNum, cols.statusCol, netMsg);
      SpreadsheetApp.flush();
      details.push({
        row: item.rowNum,
        mssv: item.mssv,
        email: item.email,
        outcome: "ERROR",
        message: netMsg
      });
    }

    if (j < limit - 1) {
      Utilities.sleep(1500);
    }
  }

  var remainingPending = stoppedByQuota
    ? totalUnsentBefore - resentCount - alreadySentCount - alreadyActiveCount - errorCount
    : Math.max(0, totalUnsentBefore - limit);

  return {
    sheetName: sheet.getName(),
    totalUnsentBefore: totalUnsentBefore,
    processed: processed,
    resentCount: resentCount,
    alreadySentCount: alreadySentCount,
    alreadyActiveCount: alreadyActiveCount,
    errorCount: errorCount,
    remainingPending: remainingPending,
    stoppedByQuota: stoppedByQuota,
    stoppedReason: stoppedReason,
    details: details
  };
}

function normalizeHeaderKey_(raw) {
  var s = String(raw || "").trim();
  s = s.replace(/đ/g, "d").replace(/Đ/g, "D");
  if (s.normalize) {
    s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function detectColumns_(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colTimestamp = -1;
  var colName = -1;
  var colMssv = -1;
  var colEmail = -1;
  var colMajor = -1;
  var colClass = -1;
  var statusCol = -1;

  for (var i = 0; i < headers.length; i++) {
    var key = normalizeHeaderKey_(headers[i]);
    var colIndex = i + 1;
    if (!key) continue;

    if (colTimestamp === -1 && (key === "timestamp" || key === "dauthoigian" || key === "thoigian")) {
      colTimestamp = colIndex;
    } else if (
      colName === -1 &&
      (key === "hoten" ||
        key === "hovaten" ||
        key === "fullname" ||
        key === "tensinhvien" ||
        key === "hotensinhvien" ||
        key.indexOf("hovaten") === 0 ||
        key.indexOf("hoten") === 0)
    ) {
      colName = colIndex;
    } else if (
      colMssv === -1 &&
      (key === "mssv" ||
        key === "masinhvien" ||
        key === "masv" ||
        key === "tendangnhap" ||
        key === "username" ||
        key === "masosinhvien" ||
        key.indexOf("mssv") === 0 ||
        key.indexOf("masinhvien") === 0 ||
        key.indexOf("masosinhvien") === 0 ||
        key.indexOf("masv") === 0 ||
        key.indexOf("tendangnhap") !== -1)
    ) {
      colMssv = colIndex;
    } else if (
      colEmail === -1 &&
      (key === "gmail" ||
        key === "email" ||
        key === "diachigmail" ||
        key === "diachiemail" ||
        key === "gmailnhanmatkhau" ||
        key === "emailnhanmatkhau" ||
        key.indexOf("gmail") === 0 ||
        key.indexOf("email") === 0 ||
        key.indexOf("diachigmail") === 0 ||
        key.indexOf("diachiemail") === 0)
    ) {
      colEmail = colIndex;
    } else if (
      colMajor === -1 &&
      (key === "nganhhoc" ||
        key === "nganh" ||
        key === "chuyennganh" ||
        key === "major" ||
        key.indexOf("nganhhoc") === 0)
    ) {
      colMajor = colIndex;
    } else if (
      colClass === -1 &&
      (key === "loptienganhmuonchon" ||
        key === "loptienganh" ||
        key === "lopmuonchon" ||
        key === "lop" ||
        key === "lophocphan" ||
        key === "lophocphandangky" ||
        key === "lopdangky" ||
        key.indexOf("loptienganh") === 0 ||
        key.indexOf("chonlop") === 0 ||
        key.indexOf("lopmuonchon") === 0)
    ) {
      colClass = colIndex;
    } else if (
      statusCol === -1 &&
      (key === "trangthaitaotaikhoan" || key === "trangthaitaotk" || key === "trangthai")
    ) {
      statusCol = colIndex;
    }
  }

  return {
    colTimestamp: colTimestamp,
    colName: colName,
    colMssv: colMssv,
    colEmail: colEmail,
    colMajor: colMajor,
    colClass: colClass,
    statusCol: statusCol
  };
}

function ensureColumns_(sheet) {
  var cols = detectColumns_(sheet);
  if (cols.statusCol === -1) {
    var nextCol = Math.max(sheet.getLastColumn(), 1) + 1;
    var headerCell = sheet.getRange(1, nextCol);
    headerCell.setValue(STATUS_COLUMN_HEADER);
    headerCell.setFontWeight("bold");
    cols.statusCol = nextCol;
  }
  return cols;
}

function formatMissingColumnsMessage_(cols) {
  var missing = [];
  if (cols.colName === -1) missing.push("Họ tên");
  if (cols.colMssv === -1) missing.push("MSSV");
  if (cols.colEmail === -1) missing.push("Gmail / Email");
  if (cols.colClass === -1) missing.push("Lớp tiếng Anh muốn chọn");
  return (
    "Không tìm thấy cột: " +
    missing.join(", ") +
    ". Vui lòng kiểm tra lại dòng tiêu đề (dòng 1) trên Google Sheet."
  );
}

function isRowAlreadyDone_(statusText) {
  var s = String(statusText || "").trim();
  return (
    s.indexOf("Đã tạo") === 0 ||
    s.indexOf("Đã tồn tại") === 0 ||
    s.indexOf("Cần Admin kiểm tra") === 0 ||
    s.indexOf("Chờ Admin duyệt") === 0
  );
}

function writeStatusCell_(sheet, rowNum, statusCol, text) {
  sheet.getRange(rowNum, statusCol).setValue(text);
}

function processSingleRow_(sheet, rowNum, cols, config, forceRetry) {
  var lastCol = Math.max(sheet.getLastColumn(), cols.statusCol);
  var rowValues = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];

  var getVal = function (colIndex) {
    if (colIndex <= 0) return "";
    var v = rowValues[colIndex - 1];
    if (v === null || v === undefined) return "";
    if (v instanceof Date) return v.toISOString();
    return String(v).trim();
  };

  var currentStatus = getVal(cols.statusCol);
  if (!forceRetry && isRowAlreadyDone_(currentStatus)) {
    return { outcome: "SKIPPED", sheetStatus: currentStatus };
  }

  var fullName = getVal(cols.colName);
  var mssv = getVal(cols.colMssv);
  var email = getVal(cols.colEmail);
  var major = getVal(cols.colMajor);
  var classes = getVal(cols.colClass);
  var submittedAt = getVal(cols.colTimestamp);

  if (!fullName && !mssv && !email && !classes) {
    return { outcome: "SKIPPED", sheetStatus: "" };
  }

  var missingColsError = [];
  if (cols.colName === -1) missingColsError.push("Thiếu cột Họ tên");
  if (cols.colMssv === -1) missingColsError.push("Thiếu cột MSSV");
  if (cols.colEmail === -1) missingColsError.push("Thiếu cột Gmail");
  if (cols.colClass === -1) missingColsError.push("Thiếu cột Lớp tiếng Anh");
  if (missingColsError.length > 0) {
    var colErr = "Lỗi: " + missingColsError.join(" | ");
    writeStatusCell_(sheet, rowNum, cols.statusCol, colErr);
    return { outcome: "ERROR", sheetStatus: colErr };
  }

  var ss = sheet.getParent();
  var payload = {
    fullName: fullName,
    mssv: mssv,
    email: email,
    major: major,
    classes: classes,
    sheetRow: rowNum,
    spreadsheetId: ss ? ss.getId() : "",
    sheetName: sheet.getName(),
    submittedAt: submittedAt
  };

  try {
    var response = UrlFetchApp.fetch(config.apiUrl, {
      method: "post",
      contentType: "application/json",
      headers: {
        Authorization: "Bearer " + config.secret
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    var code = response.getResponseCode();
    var text = response.getContentText() || "";
    var data = null;
    try {
      data = JSON.parse(text);
    } catch (jsonErr) {
      data = null;
    }

    if (data && data.status === "PAUSED") {
      var pausedStatus = data.sheetStatus || "Tạm dừng tự động (Chờ Admin bật lại)";
      writeStatusCell_(sheet, rowNum, cols.statusCol, pausedStatus);
      return { outcome: "PAUSED", sheetStatus: pausedStatus };
    }

    if (code === 202 || (data && data.status === "PENDING_ADMIN")) {
      var pendingStatus =
        (data && data.sheetStatus) ||
        "Chờ Admin duyệt (Gmail đã dùng cho quá 2 MSSV)";
      writeStatusCell_(sheet, rowNum, cols.statusCol, pendingStatus);
      return { outcome: "PENDING_ADMIN", sheetStatus: pendingStatus };
    }

    if (code === 200 || code === 201 || (data && data.status === "CREATED")) {
      var createdStatus = (data && data.sheetStatus) || "Đã tạo";
      writeStatusCell_(sheet, rowNum, cols.statusCol, createdStatus);
      return { outcome: "CREATED", sheetStatus: createdStatus };
    }

    if (data && data.status === "NEEDS_ADMIN_REVIEW") {
      var reviewStatus =
        data.sheetStatus || "Cần Admin kiểm tra (MSSV đã có tài khoản với Gmail khác)";
      writeStatusCell_(sheet, rowNum, cols.statusCol, reviewStatus);
      return { outcome: "NEEDS_ADMIN_REVIEW", sheetStatus: reviewStatus };
    }

    if (code === 409 || (data && data.status === "EXISTS")) {
      var existsStatus = (data && data.sheetStatus) || "Đã tồn tại";
      writeStatusCell_(sheet, rowNum, cols.statusCol, existsStatus);
      return { outcome: "EXISTS", sheetStatus: existsStatus };
    }

    var errMsg =
      (data && (data.sheetStatus || data.message || data.error)) ||
      "Lỗi HTTP " + code;
    if (String(errMsg).indexOf("Lỗi:") !== 0) {
      errMsg = "Lỗi: " + errMsg;
    }
    writeStatusCell_(sheet, rowNum, cols.statusCol, errMsg);
    return { outcome: "ERROR", sheetStatus: errMsg };
  } catch (networkErr) {
    var netStatus = "Lỗi: Không kết nối được API (" + networkErr + ")";
    writeStatusCell_(sheet, rowNum, cols.statusCol, netStatus);
    return { outcome: "ERROR", sheetStatus: netStatus };
  }
}

/**
 * ============================================================================
 * LEARN ON FBU — GOOGLE APPS SCRIPT TỰ ĐỘNG DUYỆT & TẠO TÀI KHOẢN TỪ GOOGLE FORM
 * ============================================================================
 * LUẬT HIỆN HÀNH:
 * - Đăng ký Google Form hợp lệ -> TỰ ĐỘNG duyệt tài khoản, vào đúng lớp đã chọn
 *   và gửi Gmail thông tin tài khoản/mật khẩu tạm (kèm lưu ý Spam/Thư rác).
 * - Chỉ đưa vào "Cần Admin kiểm tra" / "Chờ Admin duyệt" khi có lỗi/trùng/mâu thuẫn
 *   thật sự (trùng MSV khác Gmail, Gmail sai, lớp không tồn tại, >2 MSV chung Gmail).
 * - Đăng ký trực tiếp qua web vẫn phải chờ Admin/giáo viên duyệt.
 *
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
var RESEND_BATCH_SIZE = 10; // Gửi rải từng đợt nhỏ để tránh chạm giới hạn Gmail
var RETRY_QUEUE_BATCH_SIZE = 10; // Số sinh viên tối đa mỗi lượt thử lại tự động
var RETRY_TRIGGER_MINUTES = 15; // Chu kỳ kiểm tra hàng đợi trên Google (0 CPU Vercel khi trống)
var EMAIL_SEND_DELAY_MS = 3000; // Khoảng nghỉ giữa mỗi thư gửi ra để tránh dồn thư Gmail

/**
 * Tạo menu "Learn on FBU" trên thanh công cụ Google Sheet mỗi khi mở bảng tính.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Learn on FBU")
    .addItem("Chạy bù các dòng cũ chưa tạo", "backfillPendingRows")
    .addItem("Xử lý lại dòng lỗi HTTP 402 (gửi thư xin lỗi)", "recoverHttp402Rows")
    .addItem("Thử lại hàng đợi (HTTP 402 / lỗi tạm)", "retryQueuedRows")
    .addItem("Bật tự động thử lại hàng đợi (mỗi 15 phút)", "installRetryTrigger")
    .addItem("Gửi lại Gmail chưa nhận (đợt 10 dòng)", "resendFailedEmailsBatch")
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
    var queuedCount = 0;
    var errorCount = 0;
    var skippedCount = 0;
    var stoppedEarly = false;
    var stopNotice = "";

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
      } else if (result.outcome === "QUOTA_EXCEEDED") {
        queuedCount++;
        stoppedEarly = true;
        stopNotice = "Gmail chạm giới hạn gửi trong ngày. Đã dừng an toàn để không gửi lỗi thêm.";
        SpreadsheetApp.flush();
        break;
      } else if (result.outcome === "RETRY_QUEUED") {
        queuedCount++;
        SpreadsheetApp.flush();
        if (result.httpCode === 402) {
          stoppedEarly = true;
          stopNotice = "Máy chủ vẫn đang trả HTTP 402 (tạm dừng). Các dòng này sẽ ở hàng đợi 'Chờ thử lại (HTTP 402)' để trigger tự thử lại sau khi web mở.";
          break;
        }
        Utilities.sleep(250);
      } else if (result.outcome === "CREATED" || result.outcome === "PENDING_ADMIN") {
        createdCount++;
        SpreadsheetApp.flush();
        Utilities.sleep(EMAIL_SEND_DELAY_MS);
      } else if (result.outcome === "EXISTS" || result.outcome === "NEEDS_ADMIN_REVIEW") {
        existsCount++;
        SpreadsheetApp.flush();
        Utilities.sleep(200);
      } else if (result.outcome === "ERROR") {
        errorCount++;
        SpreadsheetApp.flush();
        Utilities.sleep(200);
      } else if (
        data &&
        (data.status === "PERMANENT_FAILURE" ||
          data.status === "INVALID_EMAIL" ||
          data.permanentEmailError === true)
      ) {
        errorCount++;
        var permMsg =
          statusText ||
          "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)";
        if (permMsg.indexOf("Lỗi vĩnh viễn") !== 0) {
          permMsg = "Lỗi vĩnh viễn Gmail: " + permMsg;
        }
        writeStatusCell_(sheet, item.rowNum, cols.statusCol, permMsg);
        details.push({
          row: item.rowNum,
          mssv: item.mssv,
          email: item.email,
          outcome: "PERMANENT_FAILURE",
          message: permMsg
        });
      } else {
        skippedCount++;
      }
    }

    var lines = [
      "Kết quả chạy bù dữ liệu:",
      "• Đã tạo mới (duyệt & vào lớp ngay): " + createdCount + " dòng",
      "• Đã tồn tại (không tạo lại): " + existsCount + " dòng",
      "• Đưa vào hàng đợi thử lại (HTTP 402 / lỗi tạm): " + queuedCount + " dòng",
      "• Lỗi dữ liệu (xem chi tiết ở cột Trạng thái): " + errorCount + " dòng",
      "• Bỏ qua (đã xử lý trước đó hoặc dòng trống): " + skippedCount + " dòng"
    ];
    if (stopNotice) {
      lines.push("");
      lines.push("Lưu ý: " + stopNotice);
    } else if (stoppedEarly) {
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
    "• MSV: " + (cols.colMssv > 0 ? "Cột " + cols.colMssv : "CHƯA THẤY"),
    "• Gmail: " + (cols.colEmail > 0 ? "Cột " + cols.colEmail : "CHƯA THẤY"),
    "• SĐT Zalo: " + (cols.colPhone > 0 ? "Cột " + cols.colPhone : "Không thấy (tùy chọn)"),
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

function isPermanentGmailStatus_(statusText) {
  var s = String(statusText || "").trim();
  if (!s) return false;
  var lower = s.toLowerCase();
  return (
    s.indexOf("Lỗi vĩnh viễn") === 0 ||
    lower.indexOf("lỗi vĩnh viễn") !== -1 ||
    lower.indexOf("gmail sai/chưa tồn tại") !== -1 ||
    lower.indexOf("gmail sai hoặc chưa tồn tại") !== -1 ||
    lower.indexOf("không tồn tại") !== -1 ||
    lower.indexOf("chưa tồn tại") !== -1 ||
    lower.indexOf("dừng gửi") !== -1 ||
    lower.indexOf("550 5.1.1") !== -1 ||
    lower.indexOf("550-5.1.1") !== -1 ||
    lower.indexOf("550 5.1.10") !== -1 ||
    lower.indexOf("sai định dạng") !== -1
  );
}

function isRowNeedsEmailResend_(statusText) {
  var s = String(statusText || "").trim();
  if (!s) return false;
  var lower = s.toLowerCase();
  if (
    s.indexOf("Đã gửi lại") === 0 ||
    s.indexOf("Đã đăng nhập") === 0 ||
    isPermanentGmailStatus_(s)
  ) {
    return false;
  }
  return (
    s.indexOf("Chờ hạn mức") === 0 ||
    s.indexOf("Đã tạo (chờ xếp hàng gửi Gmail)") === 0 ||
    s.indexOf("Đã tạo (chờ hạn mức Gmail)") === 0 ||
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
      } else if (
        data &&
        (data.status === "PERMANENT_FAILURE" ||
          data.status === "INVALID_EMAIL" ||
          data.permanentEmailError === true)
      ) {
        errorCount++;
        var permMsg =
          statusText ||
          "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)";
        if (permMsg.indexOf("Lỗi vĩnh viễn") !== 0) {
          permMsg = "Lỗi vĩnh viễn Gmail: " + permMsg;
        }
        writeStatusCell_(sheet, item.rowNum, cols.statusCol, permMsg);
        details.push({
          row: item.rowNum,
          mssv: item.mssv,
          email: item.email,
          outcome: "PERMANENT_FAILURE",
          message: permMsg
        });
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
      Utilities.sleep(EMAIL_SEND_DELAY_MS);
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
  var colPhone = -1;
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
      colPhone === -1 &&
      (key === "sdtzalo" ||
        key === "sdt" ||
        key === "sodt" ||
        key === "sodtzalo" ||
        key === "sodienthoai" ||
        key === "sodienthoaizalo" ||
        key === "sozalo" ||
        key === "zalo" ||
        key === "dienthoai" ||
        key === "phone" ||
        key === "phonenumber" ||
        key.indexOf("sdtzalo") === 0 ||
        key.indexOf("sodtzalo") === 0 ||
        key.indexOf("sodienthoaizalo") === 0 ||
        key.indexOf("sodienthoai") === 0 ||
        key.indexOf("sozalo") === 0 ||
        key.indexOf("dienthoai") === 0 ||
        key.indexOf("sdt") === 0 ||
        key.indexOf("zalo") === 0 ||
        key.indexOf("phone") === 0 ||
        key.indexOf("sdtzalo") !== -1 ||
        key.indexOf("sodienthoaizalo") !== -1)
    ) {
      colPhone = colIndex;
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
    colPhone: colPhone,
    colMajor: colMajor,
    colClass: colClass,
    statusCol: statusCol
  };
}

function formatPhoneCellValue_(rawVal, displayVal) {
  var disp =
    displayVal === null || displayVal === undefined
      ? ""
      : String(displayVal).trim();
  if (disp) {
    if (/^0\d+$/.test(disp.replace(/[\s.-]+/g, ""))) {
      return disp;
    }
    // Nếu Google Sheets tự chuyển 0356458178 thành dạng số 356458178 (mất số 0 đầu)
    if (
      typeof rawVal === "number" &&
      Number.isInteger(rawVal) &&
      rawVal >= 100000000 &&
      rawVal <= 999999999
    ) {
      return "0" + String(rawVal);
    }
    return disp;
  }
  if (rawVal === null || rawVal === undefined) return "";
  if (
    typeof rawVal === "number" &&
    Number.isInteger(rawVal) &&
    rawVal >= 100000000 &&
    rawVal <= 999999999
  ) {
    return "0" + String(rawVal);
  }
  return String(rawVal).trim();
}

function pickLatestPhone_(rows) {
  for (var i = rows.length - 1; i >= 0; i--) {
    var p = String(rows[i].phone || "").trim();
    if (p) return p;
  }
  return "";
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
  if (cols.colMssv === -1) missing.push("MSV");
  if (cols.colEmail === -1) missing.push("Gmail / Email");
  if (cols.colClass === -1) missing.push("Lớp tiếng Anh muốn chọn");
  return (
    "Không tìm thấy cột: " +
    missing.join(", ") +
    ". Vui lòng kiểm tra lại dòng tiêu đề (dòng 1) trên Google Sheet."
  );
}

function isRetryableHttpCode_(code) {
  return (
    code === 402 ||
    code === 429 ||
    code === 500 ||
    code === 502 ||
    code === 503 ||
    code === 504
  );
}

function isRowHttp402RecoveryCandidate_(statusText) {
  var s = String(statusText || "").trim();
  if (!s || isPermanentGmailStatus_(s)) return false;
  return (
    s === "Lỗi: Lỗi HTTP 402" ||
    s.indexOf("Chờ hạn mức Gmail (khôi phục 402)") === 0 ||
    s.indexOf("Đã tạo (chờ hạn mức Gmail)") === 0 ||
    s.indexOf("Chờ thử lại (HTTP 402)") === 0
  );
}

function isRowQueuedForRetry_(statusText) {
  var s = String(statusText || "").trim();
  if (!s || isPermanentGmailStatus_(s)) return false;
  return (
    s.indexOf("Chờ thử lại") === 0 ||
    s.indexOf("Chờ xếp hàng gửi Gmail") === 0 ||
    s.indexOf("Chờ hạn mức Gmail (tự động)") === 0 ||
    s.indexOf("Đã tạo (chờ hạn mức Gmail)") === 0 ||
    s.indexOf("Đã tạo (chờ xếp hàng gửi Gmail)") === 0 ||
    s.indexOf("Tạm dừng tự động") === 0
  );
}

function findTargetSheet_(ss) {
  var sheets = ss.getSheets();
  var fallback = sheets[0];
  for (var sIdx = 0; sIdx < sheets.length; sIdx++) {
    var candidate = sheets[sIdx];
    var cCols = detectColumns_(candidate);
    if (cCols.colMssv > 0 && cCols.statusCol > 0) {
      return candidate;
    }
  }
  return fallback;
}

function pickBestFullName_(rows) {
  var best = "";
  var bestWords = -1;
  var bestLen = -1;
  for (var i = 0; i < rows.length; i++) {
    var name = String(rows[i].fullName || "").trim().replace(/\s+/g, " ");
    if (!name) continue;
    var wordCount = name.split(" ").filter(Boolean).length;
    if (wordCount > bestWords || (wordCount === bestWords && name.length > bestLen)) {
      best = name;
      bestWords = wordCount;
      bestLen = name.length;
    }
  }
  return best;
}

function mergeDistinctClasses_(rows) {
  var seen = {};
  var merged = [];
  for (var i = 0; i < rows.length; i++) {
    var raw = String(rows[i].classes || "").trim();
    if (!raw) continue;
    var parts = raw.split(",");
    for (var j = 0; j < parts.length; j++) {
      var token = parts[j].trim();
      if (!token) continue;
      var norm = token.toLowerCase().replace(/\s+/g, " ");
      if (!seen[norm]) {
        seen[norm] = true;
        merged.push(token);
      }
    }
  }
  return merged.join(", ");
}

function groupRowsByMssv_(rows) {
  var groups = [];
  var keyToIndex = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var mssvNorm = String(r.mssv || "").trim().replace(/\s+/g, "").toUpperCase();
    var emailNorm = String(r.email || "").trim().toLowerCase();
    var key = mssvNorm && emailNorm ? mssvNorm + "|" + emailNorm : "row:" + r.rowNum;
    if (Object.prototype.hasOwnProperty.call(keyToIndex, key)) {
      groups[keyToIndex[key]].rows.push(r);
    } else {
      keyToIndex[key] = groups.length;
      groups.push({
        key: key,
        rows: [r]
      });
    }
  }
  return groups;
}

function buildDuplicateStatus_(primaryStatus, primaryRowNum, outcome) {
  if (outcome === "CREATED" || outcome === "RECOVERED_SENT") {
    return "Đã tạo lại - gộp với dòng " + primaryRowNum + " (không gửi trùng Gmail)";
  }
  if (outcome === "EXISTS") {
    return "Đã tồn tại - gộp với dòng " + primaryRowNum + " (không gửi lại mật khẩu)";
  }
  if (outcome === "QUOTA_EXCEEDED") {
    return primaryStatus + " - gộp với dòng " + primaryRowNum;
  }
  if (outcome === "RETRY_QUEUED") {
    return primaryStatus;
  }
  return primaryStatus + " (gộp với dòng " + primaryRowNum + ")";
}

function writeGroupStatuses_(sheet, statusCol, group, primaryStatus, outcome) {
  var primary = group.rows[0];
  if (group.rows.length === 1) {
    writeStatusCell_(sheet, primary.rowNum, statusCol, primaryStatus);
    return;
  }

  var dupNums = [];
  for (var i = 1; i < group.rows.length; i++) {
    dupNums.push(group.rows[i].rowNum);
  }
  var primaryLabel =
    outcome === "RETRY_QUEUED"
      ? primaryStatus
      : primaryStatus + " (gộp dòng " + dupNums.join(", ") + ")";
  writeStatusCell_(sheet, primary.rowNum, statusCol, primaryLabel);

  var dupLabel = buildDuplicateStatus_(primaryStatus, primary.rowNum, outcome);
  for (var j = 1; j < group.rows.length; j++) {
    writeStatusCell_(sheet, group.rows[j].rowNum, statusCol, dupLabel);
  }
}

function processGroupedRowsCore_(config, options) {
  var opts = options || {};
  var recoveryMode = opts.recoveryMode === true;
  var matcher = opts.matcher;
  var batchLimit = opts.batchLimit || RETRY_QUEUE_BATCH_SIZE;
  var quotaWaitLabel = recoveryMode
    ? "Chờ hạn mức Gmail (khôi phục 402)"
    : "Chờ hạn mức Gmail (tự động)";

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = findTargetSheet_(ss);
  var cols = ensureColumns_(sheet);
  if (cols.colName === -1 || cols.colMssv === -1 || cols.colEmail === -1 || cols.colClass === -1) {
    return {
      ok: false,
      error: formatMissingColumnsMessage_(cols),
      scannedRows: 0,
      uniqueGroups: 0,
      createdCount: 0,
      existsCount: 0,
      emailSentCount: 0,
      errorCount: 0,
      remainingPending: 0,
      stoppedEarly: false,
      stopReason: "",
      details: []
    };
  }

  var lastRow = sheet.getLastRow();
  var candidateRows = [];
  if (lastRow >= 2) {
    var lastCol = Math.max(sheet.getLastColumn(), cols.statusCol);
    var dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
    var values = dataRange.getValues();
    var displayValues =
      cols.colPhone > 0 ? dataRange.getDisplayValues() : null;
    var getCell = function (rowArr, colIdx) {
      if (colIdx <= 0) return "";
      var v = rowArr[colIdx - 1];
      if (v === null || v === undefined) return "";
      if (v instanceof Date) return v.toISOString();
      return String(v).trim();
    };

    for (var i = 0; i < values.length; i++) {
      var rowNum = i + 2;
      var rowArr = values[i];
      var statusVal = getCell(rowArr, cols.statusCol);
      if (!matcher(statusVal)) continue;
      var phoneVal =
        cols.colPhone > 0
          ? formatPhoneCellValue_(
              rowArr[cols.colPhone - 1],
              displayValues ? displayValues[i][cols.colPhone - 1] : null
            )
          : "";
      var rowObj = {
        rowNum: rowNum,
        submittedAt: getCell(rowArr, cols.colTimestamp),
        fullName: getCell(rowArr, cols.colName),
        mssv: getCell(rowArr, cols.colMssv),
        email: getCell(rowArr, cols.colEmail),
        phone: phoneVal,
        major: getCell(rowArr, cols.colMajor),
        classes: getCell(rowArr, cols.colClass),
        currentStatus: statusVal
      };
      if (!rowObj.fullName && !rowObj.mssv && !rowObj.email && !rowObj.classes) continue;
      candidateRows.push(rowObj);
    }
  }

  var groups = groupRowsByMssv_(candidateRows);
  var limit = Math.min(groups.length, batchLimit);
  var startedMs = Date.now();
  var createdCount = 0;
  var existsCount = 0;
  var emailSentCount = 0;
  var errorCount = 0;
  var queuedCount = 0;
  var stoppedEarly = false;
  var stopReason = "";
  var processedGroups = 0;
  var details = [];

  for (var gIdx = 0; gIdx < limit; gIdx++) {
    if (Date.now() - startedMs > MAX_BACKFILL_MS) {
      stoppedEarly = true;
      stopReason = "Gần ngưỡng thời gian chạy của Google (4.5 phút).";
      break;
    }

    var group = groups[gIdx];
    var primary = group.rows[0];
    var canonicalName = pickBestFullName_(group.rows) || primary.fullName;
    var latestPhone = pickLatestPhone_(group.rows);
    var mergedClasses = mergeDistinctClasses_(group.rows) || primary.classes;
    var rowNums = [];
    for (var rn = 0; rn < group.rows.length; rn++) {
      rowNums.push(group.rows[rn].rowNum);
    }

    var payload = {
      fullName: canonicalName,
      mssv: primary.mssv,
      email: primary.email,
      phone: latestPhone,
      major: primary.major,
      classes: mergedClasses,
      sheetRow: primary.rowNum,
      spreadsheetId: ss ? ss.getId() : "",
      sheetName: sheet.getName(),
      submittedAt: primary.submittedAt,
      retryMode: true,
      recoveryMode: recoveryMode
    };

    processedGroups++;
    try {
      var res = UrlFetchApp.fetch(config.apiUrl, {
        method: "post",
        contentType: "application/json",
        headers: {
          Authorization: "Bearer " + config.secret
        },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });

      var code = res.getResponseCode();
      var data = null;
      try {
        data = JSON.parse(res.getContentText() || "");
      } catch (e) {
        data = null;
      }

      if (data && data.status === "PAUSED") {
        var pausedStatus = data.sheetStatus || "Tạm dừng tự động (Chờ Admin bật lại)";
        writeGroupStatuses_(sheet, cols.statusCol, group, pausedStatus, "RETRY_QUEUED");
        queuedCount++;
        stoppedEarly = true;
        stopReason = pausedStatus;
        SpreadsheetApp.flush();
        details.push({ rows: rowNums, mssv: primary.mssv, outcome: "PAUSED" });
        break;
      }

      if (code === 429 && data && data.status === "QUOTA_EXCEEDED") {
        var currentQuotaLabel =
          (data && data.sheetStatus) || quotaWaitLabel;
        writeGroupStatuses_(sheet, cols.statusCol, group, currentQuotaLabel, "QUOTA_EXCEEDED");
        for (var q = gIdx + 1; q < groups.length; q++) {
          writeGroupStatuses_(sheet, cols.statusCol, groups[q], quotaWaitLabel, "QUOTA_EXCEEDED");
        }
        queuedCount++;
        stoppedEarly = true;
        stopReason = "Gmail chạm giới hạn gửi trong ngày — đã dừng đúng chỗ để không gửi trùng.";
        SpreadsheetApp.flush();
        details.push({ rows: rowNums, mssv: primary.mssv, outcome: "QUOTA_EXCEEDED" });
        break;
      }

      if (isRetryableHttpCode_(code)) {
        var retryStatus = "Chờ thử lại (HTTP " + code + ")";
        writeGroupStatuses_(sheet, cols.statusCol, group, retryStatus, "RETRY_QUEUED");
        queuedCount++;
        SpreadsheetApp.flush();
        details.push({ rows: rowNums, mssv: primary.mssv, outcome: "RETRY_QUEUED", httpCode: code });
        if (code === 402 || code === 429) {
          stoppedEarly = true;
          stopReason = "Máy chủ trả HTTP " + code + " — giữ nguyên trong hàng đợi để tự thử lại sau.";
          break;
        }
        continue;
      }

      if (code === 202 || (data && data.status === "PENDING_ADMIN")) {
        var pendingStatus =
          (data && data.sheetStatus) ||
          "Chờ Admin duyệt (Gmail đã dùng cho quá 2 MSSV)";
        writeGroupStatuses_(sheet, cols.statusCol, group, pendingStatus, "CREATED");
        createdCount++;
        SpreadsheetApp.flush();
        details.push({ rows: rowNums, mssv: primary.mssv, outcome: "PENDING_ADMIN" });
        Utilities.sleep(400);
        continue;
      }

      if (data && data.status === "NEEDS_ADMIN_REVIEW") {
        var reviewStatus =
          data.sheetStatus || "Cần Admin kiểm tra (MSV đã có tài khoản với Gmail khác)";
        writeGroupStatuses_(sheet, cols.statusCol, group, reviewStatus, "EXISTS");
        existsCount++;
        SpreadsheetApp.flush();
        details.push({ rows: rowNums, mssv: primary.mssv, outcome: "NEEDS_ADMIN_REVIEW" });
        Utilities.sleep(300);
        continue;
      }

      if (data && (data.permanentEmailError === true || data.status === "PERMANENT_FAILURE")) {
        errorCount++;
        var permGroupMsg =
          (data && data.sheetStatus) ||
          "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)";
        if (String(permGroupMsg).indexOf("Lỗi vĩnh viễn") !== 0) {
          permGroupMsg = "Lỗi vĩnh viễn Gmail: " + permGroupMsg;
        }
        writeGroupStatuses_(sheet, cols.statusCol, group, permGroupMsg, "ERROR");
        SpreadsheetApp.flush();
        details.push({ rows: rowNums, mssv: primary.mssv, outcome: "PERMANENT_FAILURE", message: permGroupMsg });
        Utilities.sleep(300);
        continue;
      }

      if (code === 409 || (data && data.status === "EXISTS")) {
        var existsStatus =
          (data && data.sheetStatus) ||
          (recoveryMode ? "Đã tồn tại - không gửi lại mật khẩu" : "Đã tồn tại");
        writeGroupStatuses_(sheet, cols.statusCol, group, existsStatus, "EXISTS");
        existsCount++;
        SpreadsheetApp.flush();
        details.push({ rows: rowNums, mssv: primary.mssv, outcome: "EXISTS", sheetStatus: existsStatus });
        Utilities.sleep(350);
        continue;
      }

      if (
        code === 200 ||
        code === 201 ||
        (data && (data.status === "CREATED" || data.status === "RECOVERED_SENT"))
      ) {
        var createdStatus =
          (data && data.sheetStatus) ||
          (recoveryMode ? "Đã tạo lại - đã gửi Gmail" : "Đã tạo");
        writeGroupStatuses_(
          sheet,
          cols.statusCol,
          group,
          createdStatus,
          data && data.status === "RECOVERED_SENT" ? "RECOVERED_SENT" : "CREATED"
        );
        if (data && data.status !== "RECOVERED_SENT") {
          createdCount++;
        } else if (
        data &&
        (data.status === "PERMANENT_FAILURE" ||
          data.status === "INVALID_EMAIL" ||
          data.permanentEmailError === true)
      ) {
        errorCount++;
        var permMsg =
          statusText ||
          "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)";
        if (permMsg.indexOf("Lỗi vĩnh viễn") !== 0) {
          permMsg = "Lỗi vĩnh viễn Gmail: " + permMsg;
        }
        writeStatusCell_(sheet, item.rowNum, cols.statusCol, permMsg);
        details.push({
          row: item.rowNum,
          mssv: item.mssv,
          email: item.email,
          outcome: "PERMANENT_FAILURE",
          message: permMsg
        });
      } else {
          existsCount++;
        }
        if (data && data.emailSent) {
          emailSentCount++;
        }
        SpreadsheetApp.flush();
        details.push({
          rows: rowNums,
          mssv: primary.mssv,
          outcome: (data && data.status) || "CREATED",
          emailSent: Boolean(data && data.emailSent),
          sheetStatus: createdStatus
        });
        Utilities.sleep(EMAIL_SEND_DELAY_MS);
        continue;
      }

      errorCount++;
      var errMsg =
        (data && (data.sheetStatus || data.message || data.error)) ||
        "Lỗi HTTP " + code;
      if (String(errMsg).indexOf("Lỗi:") !== 0) {
        errMsg = "Lỗi: " + errMsg;
      }
      writeGroupStatuses_(sheet, cols.statusCol, group, errMsg, "ERROR");
      SpreadsheetApp.flush();
      details.push({ rows: rowNums, mssv: primary.mssv, outcome: "ERROR", message: errMsg });
      Utilities.sleep(300);
    } catch (networkErr) {
      var netStatus = "Chờ thử lại (lỗi kết nối tạm thời)";
      writeGroupStatuses_(sheet, cols.statusCol, group, netStatus, "RETRY_QUEUED");
      queuedCount++;
      SpreadsheetApp.flush();
      details.push({
        rows: rowNums,
        mssv: primary.mssv,
        outcome: "RETRY_QUEUED",
        message: String(networkErr)
      });
      stoppedEarly = true;
      stopReason = "Lỗi kết nối mạng tạm thời — giữ lại hàng đợi để thử lại sau.";
      break;
    }
  }

  var remainingPending = Math.max(0, groups.length - processedGroups + (stoppedEarly ? queuedCount : 0));
  return {
    ok: true,
    sheetName: sheet.getName(),
    scannedRows: candidateRows.length,
    uniqueGroups: groups.length,
    processedGroups: processedGroups,
    createdCount: createdCount,
    existsCount: existsCount,
    emailSentCount: emailSentCount,
    queuedCount: queuedCount,
    errorCount: errorCount,
    remainingPending: remainingPending,
    stoppedEarly: stoppedEarly,
    stopReason: stopReason,
    details: details
  };
}

/**
 * Menu Sheet: Xử lý lại CHỈ các dòng đang có trạng thái "Lỗi: Lỗi HTTP 402"
 * (cũ nhất trước, tự gộp trùng MSSV + Gmail, gửi thư xin lỗi kèm mật khẩu tạm).
 * Không bao giờ chạm vào dòng "Đã tồn tại" (như dòng 868) hoặc dòng đã tạo.
 */
function recoverHttp402Rows() {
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
    var summary = processGroupedRowsCore_(config, {
      recoveryMode: true,
      matcher: isRowHttp402RecoveryCandidate_,
      batchLimit: 50
    });
    if (!summary.ok) {
      ui.alert("Thiếu cột bắt buộc", summary.error, ui.ButtonSet.OK);
      return;
    }
    var lines = [
      "Kết quả xử lý lại dòng lỗi HTTP 402 (cũ nhất trước):",
      "• Tổng dòng quét: " + summary.scannedRows + " dòng",
      "• Sinh viên duy nhất (sau gộp trùng): " + summary.uniqueGroups,
      "• Tài khoản tạo mới: " + summary.createdCount,
      "• Tài khoản đã tồn tại / đã xử lý trước đó: " + summary.existsCount,
      "• Gmail xin lỗi gửi thành công: " + summary.emailSentCount,
      "• Lỗi dữ liệu cần kiểm tra: " + summary.errorCount,
      "• Còn chờ thử lại / chờ hạn mức: " + summary.queuedCount
    ];
    if (summary.stopReason) {
      lines.push("");
      lines.push("Lưu ý dừng sớm: " + summary.stopReason);
    }
    ui.alert("Hoàn tất khôi phục HTTP 402", lines.join("\n"), ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

function recoverHttp402RowsHeadless() {
  var config = getConfig_();
  if (!config.secret) {
    throw new Error("Thiếu WEBHOOK_SECRET trong Script Properties.");
  }
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var summary = processGroupedRowsCore_(config, {
      recoveryMode: true,
      matcher: isRowHttp402RecoveryCandidate_,
      batchLimit: 50
    });
    Logger.log("RECOVER_402_SUMMARY=" + JSON.stringify(summary));
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Menu Sheet: Chạy lại ngay các dòng đang nằm trong hàng đợi thử lại
 * (HTTP 402, 429, 5xx hoặc lỗi mạng tạm thời).
 */
function retryQueuedRows() {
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
    var summary = processGroupedRowsCore_(config, {
      recoveryMode: false,
      matcher: isRowQueuedForRetry_,
      batchLimit: RETRY_QUEUE_BATCH_SIZE
    });
    if (!summary.ok) {
      ui.alert("Thiếu cột bắt buộc", summary.error, ui.ButtonSet.OK);
      return;
    }
    var lines = [
      "Kết quả thử lại hàng đợi:",
      "• Dòng đang chờ được quét: " + summary.scannedRows,
      "• Sinh viên duy nhất: " + summary.uniqueGroups,
      "• Đã tạo mới: " + summary.createdCount,
      "• Đã tồn tại / đã bổ sung lớp: " + summary.existsCount,
      "• Gmail gửi thành công: " + summary.emailSentCount,
      "• Lỗi dữ liệu: " + summary.errorCount,
      "• Vẫn còn chờ thử lại: " + summary.remainingPending
    ];
    if (summary.stopReason) {
      lines.push("");
      lines.push("Lưu ý: " + summary.stopReason);
    }
    ui.alert("Thử lại hàng đợi Learn on FBU", lines.join("\n"), ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Trigger chạy nền mỗi 15 phút trên Google Apps Script.
 * Khi Sheet KHÔNG có dòng chờ thử lại thì thoát ngay lập tức (0 yêu cầu gửi lên Vercel).
 */
function retryQueuedRowsHeadless() {
  var config = getConfig_();
  if (!config.secret) return;
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) return;
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = findTargetSheet_(ss);
    var cols = detectColumns_(sheet);
    if (cols.statusCol <= 0 || sheet.getLastRow() < 2) return;
    var statuses = sheet.getRange(2, cols.statusCol, sheet.getLastRow() - 1, 1).getValues();
    var hasQueued = false;
    for (var i = 0; i < statuses.length; i++) {
      if (isRowQueuedForRetry_(statuses[i][0])) {
        hasQueued = true;
        break;
      }
    }
    if (!hasQueued) return;

    var summary = processGroupedRowsCore_(config, {
      recoveryMode: false,
      matcher: isRowQueuedForRetry_,
      batchLimit: RETRY_QUEUE_BATCH_SIZE
    });
    Logger.log("RETRY_QUEUE_SUMMARY=" + JSON.stringify(summary));
  } finally {
    lock.releaseLock();
  }
}

/**
 * Menu Sheet: Cài trigger tự động kiểm tra hàng đợi mỗi 15 phút (xóa trigger trùng cũ).
 */
function installRetryTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "retryQueuedRowsHeadless") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger("retryQueuedRowsHeadless")
    .timeBased()
    .everyMinutes(RETRY_TRIGGER_MINUTES)
    .create();

  SpreadsheetApp.getUi().alert(
    "Đã bật hàng đợi tự thử lại",
    "Hệ thống sẽ tự kiểm tra các dòng 'Chờ thử lại (HTTP 402 / lỗi tạm)' mỗi " +
      RETRY_TRIGGER_MINUTES +
      " phút.\nKhi không có dòng chờ, script tự thoát ngay và không tốn CPU Vercel.",
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function isRowAlreadyDone_(statusText) {
  var s = String(statusText || "").trim();
  return (
    s.indexOf("Đã tạo") === 0 ||
    s.indexOf("Đã tồn tại") === 0 ||
    s.indexOf("Cần Admin kiểm tra") === 0 ||
    s.indexOf("Chờ Admin duyệt") === 0 ||
    s.indexOf("Đã từ chối") === 0 ||
    isPermanentGmailStatus_(s)
  );
}

function writeStatusCell_(sheet, rowNum, statusCol, text) {
  sheet.getRange(rowNum, statusCol).setValue(text);
}

function processSingleRow_(sheet, rowNum, cols, config, forceRetry) {
  var lastCol = Math.max(sheet.getLastColumn(), cols.statusCol);
  var rowRange = sheet.getRange(rowNum, 1, 1, lastCol);
  var rowValues = rowRange.getValues()[0];
  var rowDisplayValues =
    cols.colPhone > 0 ? rowRange.getDisplayValues()[0] : null;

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
  var phone =
    cols.colPhone > 0
      ? formatPhoneCellValue_(
          rowValues[cols.colPhone - 1],
          rowDisplayValues ? rowDisplayValues[cols.colPhone - 1] : null
        )
      : "";
  var major = getVal(cols.colMajor);
  var classes = getVal(cols.colClass);
  var submittedAt = getVal(cols.colTimestamp);

  if (!fullName && !mssv && !email && !classes) {
    return { outcome: "SKIPPED", sheetStatus: "" };
  }

  var missingColsError = [];
  if (cols.colName === -1) missingColsError.push("Thiếu cột Họ tên");
  if (cols.colMssv === -1) missingColsError.push("Thiếu cột MSV");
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
    phone: phone,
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
        "Chờ Admin duyệt (Gmail đã dùng cho quá 2 MSV)";
      writeStatusCell_(sheet, rowNum, cols.statusCol, pendingStatus);
      return { outcome: "PENDING_ADMIN", sheetStatus: pendingStatus };
    }

    if (data && (data.permanentEmailError === true || data.status === "PERMANENT_FAILURE")) {
      var permSingleStatus =
        data.sheetStatus ||
        "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)";
      if (String(permSingleStatus).indexOf("Lỗi vĩnh viễn") !== 0) {
        permSingleStatus = "Lỗi vĩnh viễn Gmail: " + permSingleStatus;
      }
      writeStatusCell_(sheet, rowNum, cols.statusCol, permSingleStatus);
      return { outcome: "ERROR", sheetStatus: permSingleStatus };
    }

    if (code === 429 && data && data.status === "QUOTA_EXCEEDED") {
      var quotaStatus =
        data.sheetStatus || "Đã tạo (chờ hạn mức Gmail)";
      writeStatusCell_(sheet, rowNum, cols.statusCol, quotaStatus);
      return { outcome: "QUOTA_EXCEEDED", sheetStatus: quotaStatus, httpCode: 429 };
    }

    if (isRetryableHttpCode_(code)) {
      var retryStatus = "Chờ thử lại (HTTP " + code + ")";
      writeStatusCell_(sheet, rowNum, cols.statusCol, retryStatus);
      return { outcome: "RETRY_QUEUED", sheetStatus: retryStatus, httpCode: code };
    }

    if (code === 200 || code === 201 || (data && data.status === "CREATED")) {
      var createdStatus = (data && data.sheetStatus) || "Đã tạo";
      writeStatusCell_(sheet, rowNum, cols.statusCol, createdStatus);
      return { outcome: "CREATED", sheetStatus: createdStatus };
    }

    if (data && data.status === "NEEDS_ADMIN_REVIEW") {
      var reviewStatus =
        data.sheetStatus || "Cần Admin kiểm tra (MSV đã có tài khoản với Gmail khác)";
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
    var netStatus = "Chờ thử lại (lỗi kết nối tạm thời)";
    writeStatusCell_(sheet, rowNum, cols.statusCol, netStatus);
    return { outcome: "RETRY_QUEUED", sheetStatus: netStatus, httpCode: 0 };
  }
}

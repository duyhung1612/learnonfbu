import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { Document, Packer, Paragraph } from "docx";
import ExcelJS from "exceljs";
import { generateDefaultPassword } from "../src/lib/auth/password";
import { parseUploadedExamFile } from "../src/lib/parsers";

async function testPasswordNormalization() {
  assert.equal(generateDefaultPassword("Nguyễn Văn A"), "NguyenVanA");
  assert.equal(generateDefaultPassword("Lê Hoàng Minh Đạt"), "LeHoangMinhDat");
  assert.equal(generateDefaultPassword("  Trần   Thị Bình "), "TranThiBinh");
  console.log("✓ Kiểm tra chuẩn hóa mật khẩu mặc định thành công");
}

async function testDocxTemplateAndErrorReporting() {
  const templatePath = path.join(process.cwd(), "public/templates/mau-de-word.docx");
  const buf = await fs.readFile(templatePath);
  const res = await parseUploadedExamFile({
    filename: "mau-de-word.docx",
    buffer: buf,
  });
  assert.equal(res.success, true);
  assert.equal(res.questions.length, 5);
  assert.equal(
    res.questions.every((q) => q.errors.length === 0),
    true,
    "Mẫu Word chuẩn không được có lỗi"
  );
  assert.equal(res.questions[1].choices.length, 4, "Câu 2 inline choices phải tách đủ 4 đáp án");

  // Tạo file Word cố tình sai ở câu 3 (thiếu đáp án đúng) và câu 7 (đáp án D nhưng không có lựa chọn D)
  const paras: Paragraph[] = [];
  for (let i = 1; i <= 7; i++) {
    paras.push(new Paragraph(`Câu ${i}: Sample question ${i}?`));
    paras.push(new Paragraph("A. Option A"));
    paras.push(new Paragraph("B. Option B"));
    paras.push(new Paragraph("C. Option C"));
    if (i !== 7) {
      paras.push(new Paragraph("D. Option D"));
    }
    if (i !== 3) {
      paras.push(new Paragraph(i === 7 ? "Đáp án đúng: D" : "Đáp án đúng: B"));
    }
    paras.push(new Paragraph(`Giải thích: Note ${i}`));
  }
  const brokenDoc = new Document({ sections: [{ children: paras }] });
  const brokenBuf = await Packer.toBuffer(brokenDoc);
  const brokenRes = await parseUploadedExamFile({
    filename: "de-loi.docx",
    buffer: brokenBuf,
  });

  assert.equal(brokenRes.success, true);
  assert.equal(brokenRes.questions.length, 7);
  assert.ok(brokenRes.questions[2].errors.length > 0, "Câu 3 phải báo lỗi");
  assert.ok(brokenRes.questions[6].errors.length > 0, "Câu 7 phải báo lỗi");
  const validIndices = brokenRes.questions
    .filter((q) => q.errors.length === 0)
    .map((q) => q.index);
  assert.deepEqual(validIndices, [1, 2, 4, 5, 6]);
  console.log("✓ Kiểm tra parser Word (.docx) + báo đúng câu 3 & câu 7 lỗi thành công");
}

async function testExcelTemplateAndBrokenRow() {
  const templatePath = path.join(process.cwd(), "public/templates/mau-de-excel.xlsx");
  const buf = await fs.readFile(templatePath);
  const res = await parseUploadedExamFile({
    filename: "mau-de-excel.xlsx",
    buffer: buf,
  });
  assert.equal(res.success, true);
  assert.equal(res.questions.length, 5);
  assert.equal(
    res.questions.every((q) => q.errors.length === 0),
    true
  );

  // Test Excel lỗi ở dòng 2 (thiếu đáp án đúng)
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Test");
  ws.addRow(["Câu hỏi", "A", "B", "C", "D", "Đáp án đúng", "Giải thích"]);
  ws.addRow(["Q1", "a", "b", "c", "d", "A", "exp"]);
  ws.addRow(["Q2", "a", "b", "", "", "", "thiếu đáp án"]);
  const errBuf = Buffer.from(await wb.xlsx.writeBuffer());
  const errRes = await parseUploadedExamFile({
    filename: "err.xlsx",
    buffer: errBuf,
  });
  assert.equal(errRes.questions.length, 2);
  assert.equal(errRes.questions[0].errors.length, 0);
  assert.ok(errRes.questions[1].errors.length > 0);
  console.log("✓ Kiểm tra parser Excel (.xlsx) thành công");
}

async function main() {
  await testPasswordNormalization();
  await testDocxTemplateAndErrorReporting();
  await testExcelTemplateAndBrokenRow();
  console.log("=== TẤT CẢ UNIT TEST PARSER & MẬT KHẨU ĐỀU ĐẠT ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

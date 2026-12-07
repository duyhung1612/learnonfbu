import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { Document, Packer, Paragraph } from "docx";
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import PptxGenJS from "pptxgenjs";
import {
  generateRandomTempPassword,
  isStrongPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
} from "../src/lib/auth/password";
import { parseUploadedExamFile } from "../src/lib/parsers";

async function testPasswordNormalization() {
  assert.equal(normalizeVietnameseFullName("  nguyễn   văn a "), "Nguyễn Văn A");
  assert.equal(normalizeVietnameseFullName("test QA"), "Test QA");
  assert.equal(normalizeUsername("  sv 2026 001 "), "SV2026001");
  const tempPw = generateRandomTempPassword();
  assert.equal(isStrongPassword(tempPw), true);
  assert.equal(isStrongPassword("weak"), false);
  console.log("✓ Kiểm tra chuẩn hóa họ tên, username và sinh mật khẩu mạnh thành công");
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
  assert.equal(res.questions[1].choices.length, 4);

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
  console.log("✓ Kiểm tra parser Word (.docx) + báo đúng câu 3 & câu 7 lỗi thành công");
}

async function testPdfTemplateAndScanDetection() {
  const templatePath = path.join(process.cwd(), "public/templates/mau-de-pdf.pdf");
  const buf = await fs.readFile(templatePath);
  const res = await parseUploadedExamFile({
    filename: "mau-de-pdf.pdf",
    buffer: buf,
  });
  assert.equal(res.success, true, `PDF error: ${res.fatalError}`);
  assert.equal(res.questions.length, 5);
  assert.equal(
    res.questions.every((q) => q.errors.length === 0),
    true,
    `PDF questions có lỗi: ${JSON.stringify(res.questions.map((q) => q.errors))}`
  );
  assert.equal(res.questions[0].correctOption, "B");
  assert.ok(res.questions[0].explanation.includes("Joyful"));

  // Test PDF scan / rỗng không có text layer
  const emptyPdf = await PDFDocument.create();
  emptyPdf.addPage([595, 842]);
  const emptyPdfBuf = Buffer.from(await emptyPdf.save());
  const scanRes = await parseUploadedExamFile({
    filename: "scan.pdf",
    buffer: emptyPdfBuf,
  });
  assert.equal(scanRes.success, false);
  assert.ok(scanRes.fatalError?.toLowerCase().includes("scan"));
  console.log("✓ Kiểm tra parser PDF (.pdf) + từ chối PDF scan không có chữ thành công");
}

async function testPptxTemplateAndNotesFallback() {
  const templatePath = path.join(
    process.cwd(),
    "public/templates/mau-de-powerpoint.pptx"
  );
  const buf = await fs.readFile(templatePath);
  const res = await parseUploadedExamFile({
    filename: "mau-de-powerpoint.pptx",
    buffer: buf,
  });
  assert.equal(res.success, true, `PPTX error: ${res.fatalError}`);
  assert.equal(res.questions.length, 5);
  assert.equal(
    res.questions.every((q) => q.errors.length === 0),
    true,
    `PPTX questions có lỗi: ${JSON.stringify(res.questions.map((q) => q.errors))}`
  );
  // Slide 5 đặt Đáp án & Giải thích trong Speaker Notes
  assert.equal(res.questions[4].correctOption, "A");
  assert.ok(res.questions[4].explanation.includes("was sent"));

  // Test PowerPoint slide thiếu đáp án + slide ưu tiên trên slide hơn Notes
  const pptx = new PptxGenJS();
  const s1 = pptx.addSlide();
  s1.addText("Question without prefix line\nA. Yes\nB. No\nĐáp án đúng: A", {
    x: 0.5,
    y: 0.5,
    w: 9,
    h: 3,
  });
  s1.addNotes("Đáp án đúng: B\nGiải thích: Giải thích từ Notes");

  const s2 = pptx.addSlide();
  s2.addText("Slide 2 missing answer\nA. One\nB. Two", {
    x: 0.5,
    y: 0.5,
    w: 9,
    h: 3,
  });

  const customBuf = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
  const customRes = await parseUploadedExamFile({
    filename: "custom.pptx",
    buffer: customBuf,
  });
  assert.equal(customRes.questions.length, 2);
  assert.equal(customRes.questions[0].correctOption, "A", "Ưu tiên đáp án trên slide hơn Notes");
  assert.ok(customRes.questions[0].explanation.includes("Notes"));
  assert.ok(customRes.questions[1].errors.length > 0, "Slide 2 thiếu đáp án phải báo lỗi");
  console.log("✓ Kiểm tra parser PowerPoint (.pptx) + Speaker Notes + báo lỗi slide thành công");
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
  await testPdfTemplateAndScanDetection();
  await testPptxTemplateAndNotesFallback();
  await testExcelTemplateAndBrokenRow();
  console.log("=== TẤT CẢ UNIT TEST 4 ĐỊNH DẠNG (.docx/.pdf/.pptx/.xlsx) ĐỀU ĐẠT ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

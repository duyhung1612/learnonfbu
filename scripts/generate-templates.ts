import fs from "fs/promises";
import path from "path";
import ExcelJS from "exceljs";
import { Document, Packer, Paragraph, TextRun } from "docx";

const TEMPLATE_DIR = path.join(process.cwd(), "public", "templates");

const SAMPLE_QUESTIONS = [
  {
    q: 'What is the synonym of "happy"?',
    A: "Sad",
    B: "Joyful",
    C: "Angry",
    D: "Tired",
    ans: "B",
    exp: '"Joyful" có nghĩa là vui vẻ, đồng nghĩa với "happy".',
  },
  {
    q: "She ____ to school every day.",
    A: "go",
    B: "goes",
    C: "going",
    D: "gone",
    ans: "B",
    exp: 'Chủ ngữ "She" (ngôi thứ 3 số ít) dùng "goes".',
  },
  {
    q: "If it rains tomorrow, we ____ at home.",
    A: "stay",
    B: "stayed",
    C: "will stay",
    D: "would stay",
    ans: "C",
    exp: "Câu điều kiện loại 1 dùng will + V-inf ở mệnh đề chính.",
  },
  {
    q: "They have studied English ____ five years.",
    A: "since",
    B: "for",
    C: "during",
    D: "in",
    ans: "B",
    exp: 'Dùng "for" trước khoảng thời gian (five years) ở thì hiện tại hoàn thành.',
  },
  {
    q: "The letter ____ yesterday morning.",
    A: "was sent",
    B: "sent",
    C: "is sent",
    D: "has sent",
    ans: "A",
    exp: 'Thì quá khứ đơn bị động với chủ ngữ số ít: "was sent".',
  },
];

async function generateDocxTemplate() {
  const children: Paragraph[] = [];

  SAMPLE_QUESTIONS.forEach((item, idx) => {
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: `Câu ${idx + 1}: ${item.q}`, bold: true }),
        ],
      })
    );
    if (idx === 1) {
      // Minh họa đáp án cùng dòng đúng như mẫu Mục 5.2
      children.push(
        new Paragraph(
          `A. ${item.A}   B. ${item.B}   C. ${item.C}   D. ${item.D}`
        )
      );
    } else {
      children.push(new Paragraph(`A. ${item.A}`));
      children.push(new Paragraph(`B. ${item.B}`));
      children.push(new Paragraph(`C. ${item.C}`));
      children.push(new Paragraph(`D. ${item.D}`));
    }
    children.push(new Paragraph(`Đáp án đúng: ${item.ans}`));
    children.push(new Paragraph(`Giải thích: ${item.exp}`));
    children.push(new Paragraph(""));
  });

  const doc = new Document({
    sections: [{ children }],
  });

  const buffer = await Packer.toBuffer(doc);
  await fs.writeFile(path.join(TEMPLATE_DIR, "mau-de-word.docx"), buffer);
}

async function generateXlsxExamTemplate() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("CauHoi");
  ws.addRow(["Câu hỏi", "A", "B", "C", "D", "Đáp án đúng", "Giải thích"]);

  for (const item of SAMPLE_QUESTIONS) {
    ws.addRow([item.q, item.A, item.B, item.C, item.D, item.ans, item.exp]);
  }

  ws.columns = [
    { width: 42 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 14 },
    { width: 48 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  await fs.writeFile(
    path.join(TEMPLATE_DIR, "mau-de-excel.xlsx"),
    Buffer.from(buffer)
  );
}

async function generateUsersImportTemplates() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("DanhSachTaiKhoan");
  ws.addRow(["Họ tên", "MSSV", "Lớp", "Vai trò"]);
  ws.addRow(["Nguyễn Minh Khang", "SV2026010", "TA-K12", "Học sinh"]);
  ws.addRow(["Trần Lan Anh", "SV2026011", "TA-K12", "Học sinh"]);
  ws.addRow(["Lê Quốc Bảo", "SV2026012", "TA-K13", "Học sinh"]);
  ws.addRow(["Phạm Thảo Vy", "GV002", "TA-K13", "Giáo viên"]);

  ws.columns = [
    { width: 26 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  await fs.writeFile(
    path.join(TEMPLATE_DIR, "mau-import-tai-khoan.xlsx"),
    Buffer.from(buffer)
  );

  const csvContent =
    "\uFEFFHọ tên,MSSV,Lớp,Vai trò\n" +
    "Nguyễn Minh Khang,SV2026010,TA-K12,Học sinh\n" +
    "Trần Lan Anh,SV2026011,TA-K12,Học sinh\n" +
    "Lê Quốc Bảo,SV2026012,TA-K13,Học sinh\n";
  await fs.writeFile(
    path.join(TEMPLATE_DIR, "mau-import-tai-khoan.csv"),
    csvContent,
    "utf8"
  );
}

async function main() {
  await fs.mkdir(TEMPLATE_DIR, { recursive: true });
  await generateDocxTemplate();
  await generateXlsxExamTemplate();
  await generateUsersImportTemplates();
  console.log("Đã tạo file mẫu tại:", TEMPLATE_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

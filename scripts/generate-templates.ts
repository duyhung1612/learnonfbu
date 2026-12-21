import fs from "fs/promises";
import path from "path";
import ExcelJS from "exceljs";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import PptxGenJS from "pptxgenjs";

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

async function generatePdfTemplate() {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  let font;
  const arialPath = "C:\\Windows\\Fonts\\arial.ttf";
  try {
    const fontBytes = await fs.readFile(arialPath);
    font = await pdfDoc.embedFont(fontBytes, { subset: true });
  } catch {
    font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  }

  let page = pdfDoc.addPage([595, 842]);
  let y = 795;

  const drawLine = (text: string, size = 11) => {
    if (y < 60) {
      page = pdfDoc.addPage([595, 842]);
      y = 795;
    }
    page.drawText(text, {
      x: 50,
      y,
      size,
      font,
      color: rgb(0.1, 0.12, 0.16),
      maxWidth: 495,
    });
    y -= size + 7;
  };

  drawLine("MẪU ĐỀ KIỂM TRA LEARN ON FBU (PDF)", 14);
  y -= 8;

  SAMPLE_QUESTIONS.forEach((item, idx) => {
    drawLine(`Câu ${idx + 1}: ${item.q}`, 11);
    if (idx === 1) {
      drawLine(`A. ${item.A}   B. ${item.B}   C. ${item.C}   D. ${item.D}`, 11);
    } else {
      drawLine(`A. ${item.A}`, 11);
      drawLine(`B. ${item.B}`, 11);
      drawLine(`C. ${item.C}`, 11);
      drawLine(`D. ${item.D}`, 11);
    }
    drawLine(`Đáp án đúng: ${item.ans}`, 11);
    drawLine(`Giải thích: ${item.exp}`, 11);
    y -= 10;
  });

  const pdfBytes = await pdfDoc.save();
  await fs.writeFile(
    path.join(TEMPLATE_DIR, "mau-de-pdf.pdf"),
    Buffer.from(pdfBytes)
  );
}

async function generatePptxTemplate() {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";

  SAMPLE_QUESTIONS.forEach((item, idx) => {
    const slide = pptx.addSlide();
    slide.addText(`Câu ${idx + 1}: ${item.q}`, {
      x: 0.6,
      y: 0.5,
      w: 11.5,
      h: 0.9,
      fontSize: 22,
      bold: true,
      color: "1E293B",
    });

    const choicesText =
      idx === 1
        ? `A. ${item.A}   B. ${item.B}   C. ${item.C}   D. ${item.D}`
        : `A. ${item.A}\nB. ${item.B}\nC. ${item.C}\nD. ${item.D}`;

    slide.addText(choicesText, {
      x: 0.6,
      y: 1.6,
      w: 11.5,
      h: 2.5,
      fontSize: 18,
      color: "334155",
    });

    if (idx === 4) {
      // Minh họa đặt Đáp án & Giải thích trong Speaker Notes (slide vẫn hợp lệ)
      slide.addNotes(`Đáp án đúng: ${item.ans}\nGiải thích: ${item.exp}`);
    } else {
      slide.addText(`Đáp án đúng: ${item.ans}\nGiải thích: ${item.exp}`, {
        x: 0.6,
        y: 4.5,
        w: 11.5,
        h: 1.5,
        fontSize: 15,
        color: "0F766E",
      });
    }
  });

  const out = await pptx.write({ outputType: "nodebuffer" });
  await fs.writeFile(
    path.join(TEMPLATE_DIR, "mau-de-powerpoint.pptx"),
    out as Buffer
  );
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
  const headers = [
    "Họ tên",
    "MSSV",
    "Gmail",
    "Ngành học",
    "Lớp tiếng Anh muốn chọn",
    "Vai trò",
  ];

  const sampleRows: string[][] = [
    [
      "Nguyễn Minh Khang",
      "2454800101",
      "minhkhang.fbu@gmail.com",
      "Tài chính - Ngân hàng",
      "Tiếng Anh 1",
      "Sinh viên",
    ],
    [
      "Trần Lan Anh",
      "2454800102",
      "lananh.fbu@gmail.com",
      "Kế toán",
      "Tiếng Anh 2, Tiếng Anh 3",
      "Sinh viên",
    ],
    [
      "Lê Quốc Bảo",
      "2454800103",
      "quocbao.fbu@gmail.com",
      "Quản trị kinh doanh",
      "Tiếng Anh chuyên ngành 1, Tiếng Anh chuyên ngành 2",
      "Sinh viên",
    ],
    [
      "Phạm Gia Huy",
      "2454800104",
      "giahuy.cntt@gmail.com",
      "Công nghệ thông tin",
      "Tiếng Anh chuyên ngành CNTT",
      "Sinh viên",
    ],
    [
      "Phạm Thảo Vy",
      "GV002",
      "thaovy.gv@gmail.com",
      "Ngôn ngữ Anh",
      "Tiếng Anh 1, Tiếng Anh chuyên ngành 1",
      "Giảng viên",
    ],
  ];

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("DanhSachTaiKhoan");
  const headerRow = ws.addRow(headers);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1D4ED8" },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });

  for (const row of sampleRows) {
    const added = ws.addRow(row);
    added.getCell(2).numFmt = "@";
  }

  ws.columns = [
    { width: 24 },
    { width: 16 },
    { width: 28 },
    { width: 26 },
    { width: 42 },
    { width: 14 },
  ];

  const guideWs = wb.addWorksheet("HuongDan");
  const guideHeader = guideWs.addRow(["Mục / Tên lớp", "Quy ước / Mã lớp khớp tự động"]);
  guideHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F766E" },
    };
  });
  const guideRows: Array<[string, string]> = [
    ["Họ tên (bắt buộc)", "Họ và tên đầy đủ của sinh viên / giảng viên."],
    ["MSSV (bắt buộc)", "Dùng làm Tên đăng nhập, chỉ gồm A-Z, 0-9, '.', '-', '_' (2-30 ký tự), không trùng."],
    ["Gmail", "Địa chỉ Gmail nhận thông báo tài khoản & mật khẩu tạm tự động (không trùng)."],
    ["Ngành học", "VD: Công nghệ thông tin, Tài chính - Ngân hàng, Kế toán, Quản trị kinh doanh..."],
    ["Lớp tiếng Anh muốn chọn", "Ghi tên hoặc mã lớp; chọn nhiều lớp ngăn cách bằng dấu phẩy (,)."],
    ["Vai trò", "Sinh viên (hoặc Học sinh), Giảng viên (hoặc Giáo viên), Admin. Để trống = Sinh viên."],
    ["Tiếng Anh 1", "Khớp vào lớp TA1"],
    ["Tiếng Anh 2", "Khớp vào lớp TA2"],
    ["Tiếng Anh 3", "Khớp vào lớp TA3"],
    ["Tiếng Anh chuyên ngành 1", "Khớp vào lớp CN01"],
    ["Tiếng Anh chuyên ngành 2", "Khớp vào lớp CN02"],
    ["Tiếng Anh chuyên ngành CNTT", "Khớp vào lớp CN-CNTT1"],
  ];
  for (const r of guideRows) {
    guideWs.addRow(r);
  }
  guideWs.columns = [{ width: 32 }, { width: 72 }];

  const buffer = await wb.xlsx.writeBuffer();
  await fs.writeFile(
    path.join(TEMPLATE_DIR, "mau-import-tai-khoan.xlsx"),
    Buffer.from(buffer)
  );

  const escapeCsvField = (val: string) =>
    val.includes(",") || val.includes('"') || val.includes("\n")
      ? `"${val.replace(/"/g, '""')}"`
      : val;

  const csvLines = [
    headers.map(escapeCsvField).join(","),
    ...sampleRows.map((row) => row.map(escapeCsvField).join(",")),
  ];
  const csvContent = "\uFEFF" + csvLines.join("\n") + "\n";
  await fs.writeFile(
    path.join(TEMPLATE_DIR, "mau-import-tai-khoan.csv"),
    csvContent,
    "utf8"
  );
}

async function main() {
  await fs.mkdir(TEMPLATE_DIR, { recursive: true });
  const usersOnly = process.argv.includes("--users-only");
  if (!usersOnly) {
    await generateDocxTemplate();
    await generatePdfTemplate();
    await generatePptxTemplate();
    await generateXlsxExamTemplate();
  }
  await generateUsersImportTemplates();
  console.log(
    usersOnly
      ? "Đã tạo lại mẫu import tài khoản (.xlsx & .csv) tại:"
      : "Đã tạo đủ 4 mẫu đề + mẫu import tài khoản tại:",
    TEMPLATE_DIR
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

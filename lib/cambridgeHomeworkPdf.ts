import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  PDFDocument,
  PDFPage,
  PDFFont,
  rgb,
  StandardFonts,
} from "pdf-lib";

import type {
  CambridgeHomeworkReport,
  CambridgeHomeworkReportClass,
  CambridgeHomeworkReportItem,
  CambridgeHomeworkReportTeacher,
} from "./cambridgeHomeworkReportServer";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 38;
const BLUE = rgb(0.10, 0.32, 0.57);
const NAVY = rgb(0.07, 0.18, 0.34);
const MUTED = rgb(0.32, 0.40, 0.50);
const LIGHT_BLUE = rgb(0.92, 0.96, 0.99);
const BORDER = rgb(0.78, 0.85, 0.92);

function safeText(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = safeText(text).split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function drawWrapped(page: PDFPage, text: string, x: number, y: number, width: number, font: PDFFont, size: number, color = NAVY, lineHeight = size + 3) {
  const lines = wrapText(text, font, size, width);
  lines.forEach((line, index) => {
    page.drawText(line, { x, y: y - index * lineHeight, size, font, color });
  });
  return lines.length * lineHeight;
}

function formatDate(value: string) {
  const [year, month, day] = String(value || "").slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

async function loadLogo(pdf: PDFDocument) {
  try {
    const bytes = await readFile(path.join(process.cwd(), "public", "LOGO and NAME.png"));
    return await pdf.embedPng(bytes);
  } catch {
    return null;
  }
}

function drawHeader(page: PDFPage, report: CambridgeHomeworkReport, bold: PDFFont, regular: PDFFont, logo: any) {
  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 86, width: PAGE_WIDTH, height: 86, color: LIGHT_BLUE });
  if (logo) {
    const scale = Math.min(132 / logo.width, 48 / logo.height);
    page.drawImage(logo, { x: MARGIN, y: PAGE_HEIGHT - 72, width: logo.width * scale, height: logo.height * scale });
  } else {
    page.drawText("SYDNEY SCHOOL", { x: MARGIN, y: PAGE_HEIGHT - 48, size: 15, font: bold, color: BLUE });
  }
  page.drawText("Cambridge Homework", { x: PAGE_WIDTH - MARGIN - 190, y: PAGE_HEIGHT - 39, size: 16, font: bold, color: NAVY });
  page.drawText(`Report date: ${formatDate(report.report_date)}`, { x: PAGE_WIDTH - MARGIN - 190, y: PAGE_HEIGHT - 61, size: 9, font: regular, color: MUTED });
}

function drawTeacherHeading(page: PDFPage, teacher: CambridgeHomeworkReportTeacher, y: number, bold: PDFFont, regular: PDFFont) {
  page.drawText(teacher.teacher_name, { x: MARGIN, y, size: 15, font: bold, color: BLUE });
  page.drawText(`${teacher.classes.length} current Cambridge class${teacher.classes.length === 1 ? "" : "es"}`, { x: MARGIN, y: y - 17, size: 9, font: regular, color: MUTED });
  return y - 35;
}

function drawClassHeading(page: PDFPage, classroom: CambridgeHomeworkReportClass, y: number, bold: PDFFont, regular: PDFFont) {
  page.drawRectangle({ x: MARGIN, y: y - 32, width: PAGE_WIDTH - MARGIN * 2, height: 32, color: BLUE });
  page.drawText(`${classroom.level} · ${classroom.class_name}`, { x: MARGIN + 12, y: y - 20, size: 11, font: bold, color: rgb(1, 1, 1) });
  const course = classroom.course_label ? `${classroom.course_label} course` : "Cambridge course";
  page.drawText(course, { x: PAGE_WIDTH - MARGIN - 100, y: y - 20, size: 8.5, font: regular, color: rgb(0.90, 0.95, 1) });
  return y - 47;
}

function drawTableHeader(page: PDFPage, y: number, bold: PDFFont) {
  const x = MARGIN;
  const widths = [154, 90, PAGE_WIDTH - MARGIN * 2 - 244];
  page.drawRectangle({ x, y: y - 22, width: PAGE_WIDTH - MARGIN * 2, height: 22, color: LIGHT_BLUE });
  ["Student", "Cut-off date", "Homework"].forEach((label, index) => {
    page.drawText(label, { x: x + widths.slice(0, index).reduce((sum, width) => sum + width, 0) + 7, y: y - 15, size: 8.5, font: bold, color: NAVY });
  });
  return { y: y - 22, widths };
}

function drawItemRow(page: PDFPage, item: CambridgeHomeworkReportItem, studentName: string, y: number, widths: number[], regular: PDFFont) {
  const x = MARGIN;
  const rowHeight = 28;
  page.drawLine({ start: { x, y: y - rowHeight }, end: { x: PAGE_WIDTH - MARGIN, y: y - rowHeight }, thickness: 0.5, color: BORDER });
  page.drawText(studentName, { x: x + 7, y: y - 17, size: 8.3, font: regular, color: NAVY });
  page.drawText(formatDate(item.cutoff_date), { x: x + widths[0] + 7, y: y - 17, size: 8.3, font: regular, color: NAVY });
  const homeworkLines = wrapText(item.homework, regular, 8.3, widths[2] - 14);
  homeworkLines.slice(0, 2).forEach((line, index) => page.drawText(line, { x: x + widths[0] + widths[1] + 7, y: y - 12 - index * 9, size: 8.3, font: regular, color: NAVY }));
  return y - rowHeight;
}

function drawClass(page: PDFPage, classroom: CambridgeHomeworkReportClass, y: number, bold: PDFFont, regular: PDFFont) {
  y = drawClassHeading(page, classroom, y, bold, regular);
  if (!classroom.students.length) {
    page.drawText("No outstanding homework", { x: MARGIN + 8, y: y - 14, size: 9.5, font: regular, color: MUTED });
    return y - 32;
  }
  const table = drawTableHeader(page, y, bold);
  y = table.y;
  for (const student of classroom.students) {
    student.items.forEach((item, index) => {
      y = drawItemRow(page, item, index === 0 ? student.student_name : "", y, table.widths, regular);
    });
  }
  return y - 14;
}

function estimatedClassHeight(classroom: CambridgeHomeworkReportClass) {
  if (!classroom.students.length) return 47 + 32;
  const itemRows = classroom.students.reduce(
    (sum, student) => sum + Math.max(1, student.items.length),
    0
  );
  return 47 + 22 + itemRows * 28 + 14;
}

export async function generateCambridgeHomeworkPdf(report: CambridgeHomeworkReport) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await loadLogo(pdf);
  let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - 112;
  drawHeader(page, report, bold, regular, logo);

  page.drawText("Outstanding homework by current Cambridge class", { x: MARGIN, y, size: 10, font: regular, color: MUTED });
  y -= 18;
  page.drawText(`${report.totals.outstanding_items} outstanding item${report.totals.outstanding_items === 1 ? "" : "s"} · Writing tasks are held for seven days after their cut-off before appearing`, { x: MARGIN, y, size: 8.5, font: regular, color: MUTED });
  y -= 28;

  for (const [teacherIndex, teacher] of report.teachers.entries()) {
    // Every teacher starts on a fresh page, except the first teacher when the
    // heading and at least the first class can fit below the report summary.
    // This prevents a teacher name from being stranded at the bottom of a page.
    const firstClass = teacher.classes[0];
    const teacherOpeningHeight = 35 + (firstClass ? estimatedClassHeight(firstClass) : 0);
    if (teacherIndex > 0 || y < teacherOpeningHeight + 24) {
      page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      drawHeader(page, report, bold, regular, logo);
      y = PAGE_HEIGHT - 112;
    }
    y = drawTeacherHeading(page, teacher, y, bold, regular);
    for (const [classIndex, classroom] of teacher.classes.entries()) {
      const requiredHeight = estimatedClassHeight(classroom);
      // The first class must remain with the teacher heading. If it is very
      // long it may continue beyond the page, but the heading is never left
      // by itself on the preceding page.
      if (classIndex > 0 && y < requiredHeight + 50) {
        page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        drawHeader(page, report, bold, regular, logo);
        y = PAGE_HEIGHT - 112;
        page.drawText(`${teacher.teacher_name} (continued)`, { x: MARGIN, y, size: 11, font: bold, color: BLUE });
        y -= 24;
      }
      y = drawClass(page, classroom, y, bold, regular);
    }
    y -= 4;
  }

  if (!report.teachers.length) {
    page.drawText("No current Cambridge classes were found.", { x: MARGIN, y, size: 10, font: regular, color: MUTED });
  }
  return pdf.save();
}

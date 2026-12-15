import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import * as path from 'path';
import { ArabicShaper } from 'arabic-persian-reshaper';
import bidiFactory from 'bidi-js';
import { Lang, Table } from './export-tables';

const bidi = bidiFactory();

const hasArabic = (s: string) => /[؀-ۿ]/.test(s);

/** Reshape + reorder Arabic text so pdfkit (LTR) renders it correctly. */
function shape(text: string): string {
  if (!hasArabic(text)) return text;
  const shaped = (ArabicShaper as any).convertArabic(String(text));
  const levels = bidi.getEmbeddingLevels(shaped);
  return bidi.getReorderedString(shaped, levels);
}

const FONT_REGULAR = path.join(__dirname, '..', '..', '..', 'assets', 'fonts', 'Cairo-Regular.ttf');
const FONT_BOLD = path.join(__dirname, '..', '..', '..', 'assets', 'fonts', 'Cairo-Bold.ttf');

export async function renderXlsx(table: Table, lang: Lang): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ERP';
  // Excel refuses * ? : \ / [ ] in sheet names and caps them at 31 characters.
  const sheetName = table.title.replace(/[*?:\\/[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet1';
  const ws = wb.addWorksheet(sheetName, { views: [{ rightToLeft: lang === 'ar', state: 'frozen', ySplit: 3 }] });
  ws.columns = table.columns.map((c) => ({ key: c.key, width: c.width }));
  ws.addRow([table.title]).font = { bold: true, size: 14 };
  ws.addRow([table.subtitle ?? '']);
  const head = ws.addRow(table.columns.map((c) => c.header));
  head.font = { bold: true };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
  const bold = new Set(table.boldRows ?? []);
  table.rows.forEach((r, i) => {
    const row = ws.addRow(table.columns.map((c) => (c.numeric && r[c.key] !== undefined && r[c.key] !== '' ? Number(r[c.key]) : r[c.key] ?? '')));
    if (bold.has(i)) row.font = { bold: true };
    table.columns.forEach((c, ci) => {
      if (c.numeric) row.getCell(ci + 1).numFmt = '#,##0.00;[Red]-#,##0.00';
    });
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function renderPdf(table: Table, lang: Lang = 'en'): Promise<Buffer> {
  const isAr = lang === 'ar' || [table.title, table.subtitle ?? '', ...table.columns.map((c) => c.header), ...table.rows.flatMap((r) => Object.values(r))].some((v) => hasArabic(String(v ?? '')));
  const landscape = table.columns.length > 4;
  const doc = new PDFDocument({ size: 'A4', layout: landscape ? 'landscape' : 'portrait', margin: 36 });
  // Register Arabic font if available
  try { doc.registerFont('Cairo', FONT_REGULAR); doc.registerFont('Cairo-Bold', FONT_BOLD); } catch { /* fallback */ }
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const usable = doc.page.width - 72;
  const totalWidth = table.columns.reduce((a, c) => a + c.width, 0);
  const widths = table.columns.map((c) => (c.width / totalWidth) * usable);
  const bold = new Set(table.boldRows ?? []);
  const fmt = (v: string, numeric?: boolean) =>
    numeric && v !== '' && v !== undefined ? Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v ?? '';

  const drawRow = (cells: string[], isBold: boolean) => {
    const y = doc.y;
    let x = isAr ? 36 + usable : 36;
    doc.font(isBold ? 'Cairo-Bold' : 'Cairo').fontSize(8.5);
    cells.forEach((text, i) => {
      const shaped = shape(text);
      const w = widths[i] - 6;
      const xx = isAr ? x - w : x;
      doc.text(shaped, xx, y, { width: w, align: isAr ? 'right' : (table.columns[i].numeric ? 'right' : 'left'), lineBreak: false, ellipsis: true });
      if (isAr) x -= widths[i]; else x += widths[i];
    });
    doc.y = y + 14;
  };

  doc.font('Cairo-Bold').fontSize(15).text(shape(table.title), 36, 36, { align: isAr ? 'right' : 'left' });
  doc.font('Cairo').fontSize(9).text(shape(table.subtitle ?? ''), 36, doc.y, { align: isAr ? 'right' : 'left' });
  doc.moveDown(0.8);
  drawRow(table.columns.map((c) => shape(c.header)), true);
  doc.moveTo(36, doc.y).lineTo(36 + usable, doc.y).stroke();
  doc.y += 3;
  table.rows.forEach((r, i) => {
    if (doc.y > doc.page.height - 60) {
      doc.addPage();
      doc.y = 36;
    }
    drawRow(table.columns.map((c) => shape(fmt(r[c.key], c.numeric))), bold.has(i));
  });
  doc.end();
  return done;
}
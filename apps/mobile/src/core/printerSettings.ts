/**
 * Printing preferences of this device. Pure and platform-independent so it can be unit tested; the screen only
 * reads and writes it, and receiptHtml turns it into page size, copies, header and footer.
 */
export const PAPER_SIZES = ['A4', 'ROLL_80', 'ROLL_58'] as const;
export type PaperSize = (typeof PAPER_SIZES)[number];

export interface PrinterSettings {
  paper: PaperSize;
  /** 1-3 identical copies on one document (customer copy, rep copy, ...). */
  copies: number;
  /** Company line printed above the title. Plain text, never HTML. */
  header: string;
  /** Line printed under the document (phone number, thanks). Plain text. */
  footer: string;
  showRef: boolean;
}

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = { paper: 'A4', copies: 1, header: '', footer: '', showRef: true };

export const MAX_COPIES = 3;
export const MAX_TEXT = 80;

/** Page width in CSS pixels used for the preview and the @page size (A4 uses the printer's own size). */
export const PAPER_WIDTH_MM: Record<PaperSize, number | null> = { A4: null, ROLL_80: 72, ROLL_58: 48 };

const clean = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '';

/** Turns anything stored (old version, hand edited, corrupt) into valid settings; unknown or bad fields fall back to defaults. */
export function sanitizePrinterSettings(raw: unknown): PrinterSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const paper = PAPER_SIZES.includes(r.paper as PaperSize) ? (r.paper as PaperSize) : DEFAULT_PRINTER_SETTINGS.paper;
  const n = typeof r.copies === 'number' && Number.isFinite(r.copies) ? Math.trunc(r.copies) : DEFAULT_PRINTER_SETTINGS.copies;
  return {
    paper,
    copies: Math.min(MAX_COPIES, Math.max(1, n)),
    header: clean(r.header),
    footer: clean(r.footer),
    showRef: typeof r.showRef === 'boolean' ? r.showRef : DEFAULT_PRINTER_SETTINGS.showRef,
  };
}

export function parsePrinterSettings(stored: string | null): PrinterSettings {
  if (!stored) return { ...DEFAULT_PRINTER_SETTINGS };
  try {
    return sanitizePrinterSettings(JSON.parse(stored));
  } catch {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
}

/** CSS for the chosen paper: roll printers get a narrow, margin-less page; A4 keeps the normal layout. */
export function paperCss(p: PaperSize): string {
  const w = PAPER_WIDTH_MM[p];
  if (w === null) return '@page { size: A4; margin: 12mm; }';
  const body = p === 'ROLL_58' ? 'font-size: 11px;' : 'font-size: 12px;';
  return `@page { size: ${w + 8}mm auto; margin: 2mm; } body { margin: 0; width: ${w}mm; ${body} } h1 { font-size: 15px; } th, td { font-size: inherit; padding: 3px 2px; }`;
}

/** Physical count in BASE units. Zero is a valid count (the shelf is empty); the server regex is identical. */
const COUNT = /^\d{1,14}(\.\d{1,4})?$/;

export interface CountLine {
  productId: string;
  countedQty: string;
}

export type CountResult = { ok: true; lines: CountLine[] } | { ok: false; invalidProductId: string | null };

/** Normalises Arabic-Indic digits and the Arabic decimal separator typed on an Arabic keyboard. */
export function normalizeCountInput(raw: string): string {
  return raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫,]/g, '.');
}

export function isValidCount(raw: string): boolean {
  return COUNT.test(normalizeCountInput(raw));
}

/**
 * Turns the typed entries into payload lines. Blank entries mean "not counted" and are skipped. Any invalid entry
 * fails the whole sheet, so a typo can never silently become a missing line. Fails with invalidProductId = null when nothing was counted.
 */
export function buildCountLines(entries: Map<string, string>): CountResult {
  const lines: CountLine[] = [];
  for (const [productId, raw] of entries) {
    if (raw.trim() === '') continue;
    if (!isValidCount(raw)) return { ok: false, invalidProductId: productId };
    lines.push({ productId, countedQty: normalizeCountInput(raw) });
  }
  return lines.length > 0 ? { ok: true, lines } : { ok: false, invalidProductId: null };
}

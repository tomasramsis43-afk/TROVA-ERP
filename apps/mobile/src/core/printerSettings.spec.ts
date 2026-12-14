import {
  DEFAULT_PRINTER_SETTINGS, MAX_COPIES, MAX_TEXT, paperCss, parsePrinterSettings, sanitizePrinterSettings,
} from './printerSettings';

describe('printer settings', () => {
  it('falls back to defaults for missing, corrupt or non-object storage', () => {
    expect(parsePrinterSettings(null)).toEqual(DEFAULT_PRINTER_SETTINGS);
    expect(parsePrinterSettings('{not json')).toEqual(DEFAULT_PRINTER_SETTINGS);
    expect(parsePrinterSettings('42')).toEqual(DEFAULT_PRINTER_SETTINGS);
  });

  it('keeps valid values and round-trips', () => {
    const s = { paper: 'ROLL_80', copies: 2, header: 'شركة الاختبار', footer: 'شكراً', showRef: false } as const;
    expect(parsePrinterSettings(JSON.stringify(s))).toEqual(s);
  });

  it('rejects an unknown paper size and clamps copies', () => {
    expect(sanitizePrinterSettings({ paper: 'LETTER' }).paper).toBe('A4');
    expect(sanitizePrinterSettings({ copies: 0 }).copies).toBe(1);
    expect(sanitizePrinterSettings({ copies: 99 }).copies).toBe(MAX_COPIES);
    expect(sanitizePrinterSettings({ copies: 2.9 }).copies).toBe(2);
    expect(sanitizePrinterSettings({ copies: Number.NaN }).copies).toBe(1);
    expect(sanitizePrinterSettings({ copies: '3' }).copies).toBe(1);
  });

  it('cleans header and footer: control characters, whitespace and length', () => {
    const s = sanitizePrinterSettings({ header: '  a\n\tb\u0000c  ', footer: 'x'.repeat(500) });
    expect(s.header).toBe('a b c');
    expect(s.footer).toHaveLength(MAX_TEXT);
    expect(sanitizePrinterSettings({ header: 5, footer: null }).header).toBe('');
  });

  it('builds page css per paper', () => {
    expect(paperCss('A4')).toContain('size: A4');
    expect(paperCss('ROLL_80')).toContain('72mm');
    expect(paperCss('ROLL_58')).toContain('48mm');
  });
});

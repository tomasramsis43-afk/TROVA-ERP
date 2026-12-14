import { buildCountLines, isValidCount, normalizeCountInput } from './stocktake';

describe('stocktake', () => {
  it('accepts zero and up to 4 decimals, rejects negatives and junk', () => {
    expect(isValidCount('0')).toBe(true);
    expect(isValidCount('12.5')).toBe(true);
    expect(isValidCount('1.23456')).toBe(false);
    expect(isValidCount('-1')).toBe(false);
    expect(isValidCount('abc')).toBe(false);
    expect(isValidCount('')).toBe(false);
  });

  it('normalises Arabic digits and separators', () => {
    expect(normalizeCountInput('٣٫٥')).toBe('3.5');
    expect(normalizeCountInput(' 7,25 ')).toBe('7.25');
  });

  it('skips blanks, keeps zero, and fails the whole sheet on one bad entry', () => {
    const ok = buildCountLines(new Map([['a', '5'], ['b', ''], ['c', '0']]));
    expect(ok).toEqual({ ok: true, lines: [{ productId: 'a', countedQty: '5' }, { productId: 'c', countedQty: '0' }] });
    expect(buildCountLines(new Map([['a', '5'], ['b', 'x']]))).toEqual({ ok: false, invalidProductId: 'b' });
    expect(buildCountLines(new Map([['a', '  ']]))).toEqual({ ok: false, invalidProductId: null });
  });
});

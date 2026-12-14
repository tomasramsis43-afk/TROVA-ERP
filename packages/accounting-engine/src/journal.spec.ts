import { InvalidLineError, UnbalancedEntryError, reverseLines, validateJournal } from './journal';

describe('validateJournal', () => {
  it('accepts a balanced entry', () => {
    const r = validateJournal([
      { accountId: 'cash', debit: '100.00', credit: 0 },
      { accountId: 'sales', debit: 0, credit: '100.00' },
    ]);
    expect(r.totalDebit.toFixed(2)).toBe('100.00');
    expect(r.totalCredit.toFixed(2)).toBe('100.00');
  });

  it('avoids floating point drift (0.1 + 0.2)', () => {
    const r = validateJournal([
      { accountId: 'a', debit: '0.1', credit: 0 },
      { accountId: 'b', debit: '0.2', credit: 0 },
      { accountId: 'c', debit: 0, credit: '0.3' },
    ]);
    expect(r.totalDebit.eq(r.totalCredit)).toBe(true);
  });

  it('rejects an unbalanced entry', () => {
    expect(() =>
      validateJournal([
        { accountId: 'a', debit: 100, credit: 0 },
        { accountId: 'b', debit: 0, credit: 99.99 },
      ]),
    ).toThrow(UnbalancedEntryError);
  });

  it('rejects lines with both sides or neither side', () => {
    expect(() =>
      validateJournal([
        { accountId: 'a', debit: 10, credit: 10 },
        { accountId: 'b', debit: 0, credit: 0 },
      ]),
    ).toThrow(InvalidLineError);
  });

  it('rejects negative amounts and single-line entries', () => {
    expect(() =>
      validateJournal([
        { accountId: 'a', debit: -5, credit: 0 },
        { accountId: 'b', debit: 0, credit: -5 },
      ]),
    ).toThrow(InvalidLineError);
    expect(() => validateJournal([{ accountId: 'a', debit: 5, credit: 0 }])).toThrow(InvalidLineError);
  });

  it('reversal of a balanced entry is balanced', () => {
    const original = [
      { accountId: 'cash', debit: 250, credit: 0 },
      { accountId: 'sales', debit: 0, credit: 250 },
    ];
    const reversed = reverseLines(original);
    expect(reversed[0]).toMatchObject({ accountId: 'cash', debit: expect.anything() });
    expect(() => validateJournal(reversed)).not.toThrow();
  });
});

describe('journal integrity (randomised)', () => {
  // Deterministic PRNG so a failure is reproducible.
  let seed = 20261129;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const cents = () => Math.floor(rnd() * 1_000_000) / 100;

  it('every random balanced entry validates and totals match exactly', () => {
    for (let n = 0; n < 500; n++) {
      const debits = Array.from({ length: 1 + Math.floor(rnd() * 5) }, cents).filter((v) => v > 0);
      if (debits.length === 0) continue;
      const total = debits.reduce((a, b) => Math.round((a + b) * 100) / 100, 0);
      // Split the same total across a random number of credit lines.
      const parts = 1 + Math.floor(rnd() * 4);
      const credits: number[] = [];
      let left = Math.round(total * 100);
      for (let i = 0; i < parts - 1; i++) {
        const take = Math.floor(rnd() * left);
        if (take > 0) credits.push(take);
        left -= take;
      }
      if (left > 0) credits.push(left);
      const lines = [
        ...debits.map((d, i) => ({ accountId: `d${i}`, debit: d.toFixed(2), credit: '0' })),
        ...credits.map((c, i) => ({ accountId: `c${i}`, debit: '0', credit: (c / 100).toFixed(2) })),
      ];
      const v = validateJournal(lines);
      expect(v.totalDebit.eq(v.totalCredit)).toBe(true);
      // A reversal of any valid entry is valid and swaps the totals.
      const r = validateJournal(reverseLines(lines));
      expect(r.totalDebit.eq(v.totalCredit)).toBe(true);
    }
  });

  it('any one-cent imbalance is rejected', () => {
    for (let n = 0; n < 200; n++) {
      const amount = Math.max(cents(), 0.02);
      expect(() =>
        validateJournal([
          { accountId: 'a', debit: amount.toFixed(2), credit: '0' },
          { accountId: 'b', debit: '0', credit: (amount + 0.01).toFixed(2) },
        ]),
      ).toThrow(UnbalancedEntryError);
    }
  });

  it('reversing twice returns the original lines', () => {
    const lines = [
      { accountId: 'a', debit: '12.34', credit: '0' },
      { accountId: 'b', debit: '0', credit: '12.34' },
    ];
    const twice = reverseLines(reverseLines(lines));
    expect(twice.map((l) => [l.accountId, String(l.debit), String(l.credit)])).toEqual(
      lines.map((l) => [l.accountId, l.debit, l.credit]),
    );
  });

  it('a party tag must be complete on every line', () => {
    expect(() =>
      validateJournal([
        { accountId: 'a', debit: '5', credit: '0', partyType: 'CUSTOMER' },
        { accountId: 'b', debit: '0', credit: '5' },
      ]),
    ).toThrow(InvalidLineError);
  });
});

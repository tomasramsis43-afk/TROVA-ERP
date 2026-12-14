import { absentDaysOf, advanceEligibilityFilter, computePayLine, employerSocialInsurance, endOfServiceGratuity } from './payroll-calc';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('payroll advance period eligibility', () => {
  it('excludes advances dated after the payroll month end', () => {
    const monthEnd = d('2026-05-31');
    expect(advanceEligibilityFilter(monthEnd)).toEqual({ advanceDate: { lte: monthEnd } });
  });
});

describe('computePayLine', () => {
  it('pays base plus allowance when nothing is deducted (less social insurance)', () => {
    const r = computePayLine({ baseSalary: '3000', allowance: '500', absentDays: 0, advances: [] });
    expect(r.expense.toFixed(2)).toBe('3500.00');
    // 11% social insurance on the base (capped), no income tax in this bracket.
    expect(r.socialInsurance.toFixed(2)).toBe('330.00');
    expect(r.incomeTax.toFixed(2)).toBe('0.00');
    expect(r.net.toFixed(2)).toBe('3170.00');
  });

  it('applies the 2026 minimum and maximum insurable wage to insured employees', () => {
    const low = computePayLine({ baseSalary: '1000', allowance: '0', absentDays: 0, advances: [] });
    expect(low.insurableWage.toFixed(2)).toBe('2700.00');
    expect(low.socialInsurance.toFixed(2)).toBe('297.00');
    expect(low.employerSocialInsurance.toFixed(2)).toBe('506.25');

    const high = computePayLine({ baseSalary: '50000', allowance: '0', absentDays: 0, advances: [] });
    expect(high.insurableWage.toFixed(2)).toBe('16700.00');
    expect(high.socialInsurance.toFixed(2)).toBe('1837.00');
    expect(high.employerSocialInsurance.toFixed(2)).toBe('3131.25');
  });

  it('does not calculate social insurance for a documented exempt employee', () => {
    const r = computePayLine({ baseSalary: '5000', allowance: '0', absentDays: 0, advances: [], isSociallyInsured: false });
    expect(r.insurableWage.toFixed(2)).toBe('0.00');
    expect(r.socialInsurance.toFixed(2)).toBe('0.00');
    expect(r.employerSocialInsurance.toFixed(2)).toBe('0.00');
  });

  it('uses the registered insurable wage when it differs from base salary', () => {
    const r = computePayLine({ baseSalary: '3000', allowance: '0', absentDays: 0, advances: [], insurableWage: '5000' });
    expect(r.insurableWage.toFixed(2)).toBe('5000.00');
    expect(r.socialInsurance.toFixed(2)).toBe('550.00');
    expect(r.employerSocialInsurance.toFixed(2)).toBe('937.50');
  });

  it('uses the EGP 20,000 annual personal exemption and progressive bands', () => {
    const r = computePayLine({ baseSalary: '10000', allowance: '0', absentDays: 0, advances: [] });
    // Annual net: (10,000 - 1,100 employee SI) × 12 = 106,800.
    // After 20,000 exemption: 86,800; tax = 1,500 + 2,250 + 3,360 = 7,110.
    expect(r.incomeTax.toFixed(2)).toBe('592.50');
  });

  it('withdraws the zero-rate band when annual taxable income exceeds EGP 600,000', () => {
    const r = computePayLine({ baseSalary: '60000', allowance: '0', absentDays: 0, advances: [] });
    // Employee SI is capped at 16,700 × 11%; taxable annual net is 677,950 after exemption and rounding down.
    // The >600k table taxes the first 55k at 10%, not 0%.
    expect(r.socialInsurance.toFixed(2)).toBe('1837.00');
    expect(r.incomeTax.toFixed(2)).toBe('12353.13');
  });

  it('deducts absence at base/30 per day, never more than the base', () => {
    expect(computePayLine({ baseSalary: '3000', allowance: '0', absentDays: 2, advances: [] }).absenceDeduction.toFixed(2)).toBe('200.00');
    expect(computePayLine({ baseSalary: '3000', allowance: '0', absentDays: 45, advances: [] }).absenceDeduction.toFixed(2)).toBe('3000.00');
  });

  it('recovers advances oldest first up to the monthly installment and the remaining balance', () => {
    const r = computePayLine({
      baseSalary: '3000',
      allowance: '0',
      absentDays: 0,
      advances: [
        { id: 'a', remaining: '150', monthly: '500' },
        { id: 'b', remaining: '2000', monthly: '400' },
      ],
    });
    expect(r.repayments).toEqual([{ id: 'a', amount: '150.00' }, { id: 'b', amount: '400.00' }]);
    expect(r.advanceDeduction.toFixed(2)).toBe('550.00');
    // 3000 - 330 (SI) - 0 tax - 550 (advances) = 2120
    expect(r.net.toFixed(2)).toBe('2120.00');
  });

  it('never takes the net pay below zero', () => {
    const r = computePayLine({ baseSalary: '1000', allowance: '0', absentDays: 15, advances: [{ id: 'a', remaining: '5000', monthly: '5000' }] });
    expect(r.net.toFixed(2)).toBe('0.00');
    // The 2,700 insurable-wage floor gives 297 SI; only 203 remains for advance recovery.
    expect(r.socialInsurance.toFixed(2)).toBe('297.00');
    expect(r.advanceDeduction.toFixed(2)).toBe('203.00');
  });

  it('journal identity holds: expense = advances + social insurance + income tax + net', () => {
    const r = computePayLine({ baseSalary: '2750.50', allowance: '120', absentDays: 3, advances: [{ id: 'a', remaining: '900', monthly: '333.33' }] });
    const lhs = r.advanceDeduction.plus(r.socialInsurance).plus(r.incomeTax).plus(r.net);
    expect(r.expense.toFixed(2)).toBe(lhs.toFixed(2));
  });
});

describe('Egyptian statutory additions', () => {
  it('applies the employer social-insurance share and caps it at the insurable wage', () => {
    expect(employerSocialInsurance('3000').toFixed(2)).toBe('562.50');
    expect(employerSocialInsurance('50000').toFixed(2)).toBe('3131.25'); // 18.75% of 16,700
    expect(computePayLine({ baseSalary: '3000', allowance: '0', absentDays: 0, advances: [] }).employerSocialInsurance.toFixed(2)).toBe('562.50');
  });

  it('pays one month per completed year and prorates the partial year', () => {
    const r = endOfServiceGratuity({ hireDate: d('2020-06-15'), terminationDate: d('2024-09-14'), lastMonthlySalary: '5000' });
    expect(r.completedYears).toBe(4);
    expect(r.partialDays).toBe(91);
    expect(r.amount.toFixed(2)).toBe('21246.58');
  });

  it('rejects a termination date before the hire date', () => {
    expect(() => endOfServiceGratuity({ hireDate: d('2024-01-01'), terminationDate: d('2023-01-01'), lastMonthlySalary: '1000' })).toThrow();
  });
});

describe('absentDaysOf', () => {
  it('adds the part of an unpaid leave that falls inside the month', () => {
    const days = absentDaysOf(1, [{ fromDate: d('2026-05-29'), toDate: d('2026-06-03') }], d('2026-06-01'), d('2026-06-30'));
    expect(days).toBe(1 + 3);
  });
  it('ignores leaves outside the month', () => {
    expect(absentDaysOf(0, [{ fromDate: d('2026-07-01'), toDate: d('2026-07-05') }], d('2026-06-01'), d('2026-06-30'))).toBe(0);
  });
});
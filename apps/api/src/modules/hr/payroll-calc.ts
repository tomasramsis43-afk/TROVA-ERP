import { Decimal, dec, roundMoney } from '@erp/accounting-engine';

const DAY = 86_400_000;
/** Salaries are prorated on a fixed 30-day month. */
export const DAYS_IN_PAY_MONTH = 30;

/** Advances paid after the payroll month must not be deducted from that earlier period. */
export function advanceEligibilityFilter(monthEnd: Date): { advanceDate: { lte: Date } } {
  return { advanceDate: { lte: monthEnd } };
}

export interface OpenAdvance {
  id: string;
  remaining: string;
  monthly: string;
}

export interface PayInput {
  baseSalary: string;
  allowance: string;
  absentDays: number;
  advances: OpenAdvance[];
  /** Registered monthly wage used for social insurance; defaults to base salary. */
  insurableWage?: string | null;
  isSociallyInsured?: boolean;
}

export interface PayResult {
  absenceDeduction: Decimal;
  advanceDeduction: Decimal;
  socialInsurance: Decimal;
  insurableWage: Decimal;
  isSociallyInsured: boolean;
  /** Employer contribution — a company expense, never deducted from the employee's net pay. */
  employerSocialInsurance: Decimal;
  incomeTax: Decimal;
  /** Salary cost for the month: base + allowance - absence. */
  expense: Decimal;
  net: Decimal;
  repayments: { id: string; amount: string }[];
}

/** Days of unpaid leave inside the month, plus recorded absences. (ON_LEAVE days are never ABSENT, so nothing is counted twice.) */
export function absentDaysOf(
  absentRecords: number,
  unpaidLeaves: { fromDate: Date; toDate: Date }[],
  monthStart: Date,
  monthEnd: Date,
): number {
  let days = absentRecords;
  for (const l of unpaidLeaves) {
    const from = Math.max(l.fromDate.getTime(), monthStart.getTime());
    const to = Math.min(l.toDate.getTime(), monthEnd.getTime());
    if (to >= from) days += Math.round((to - from) / DAY) + 1;
  }
  return days;
}

const SI_MIN = new Decimal('2700'); // minimum insurable monthly wage from 1 Jan 2026 (Egypt)
const SI_CAP = new Decimal('16700'); // maximum insurable monthly wage from 1 Jan 2026 (Egypt)
const SI_RATE = new Decimal('0.11'); // employee share
const SI_EMPLOYER_RATE = new Decimal('0.1875'); // employer share (Egypt)

/** Employer's monthly social-insurance contribution on the insurable wage. */
export function employerSocialInsurance(insurableWage: string, isSociallyInsured = true): Decimal {
  if (!isSociallyInsured) return new Decimal(0);
  const base = Decimal.min(Decimal.max(dec(insurableWage), SI_MIN), SI_CAP);
  return roundMoney(base.times(SI_EMPLOYER_RATE));
}

export interface EndOfServiceInput {
  hireDate: Date;
  terminationDate: Date;
  /** Last monthly salary used as the gratuity base (base + allowance). */
  lastMonthlySalary: string;
}

export interface EndOfServiceResult {
  completedYears: number;
  partialDays: number;
  amount: Decimal;
}

/**
 * Egyptian end-of-service gratuity: one month of the last salary per completed year,
 * prorated for the remaining days of service (365-day year).
 */
export function endOfServiceGratuity(i: EndOfServiceInput): EndOfServiceResult {
  if (i.terminationDate < i.hireDate) throw new Error('Termination date must be after hire date');
  const years = i.terminationDate.getUTCFullYear() - i.hireDate.getUTCFullYear();
  let anniversary = new Date(Date.UTC(i.hireDate.getUTCFullYear() + years, i.hireDate.getUTCMonth(), i.hireDate.getUTCDate()));
  let completedYears = years;
  if (anniversary > i.terminationDate) {
    completedYears -= 1;
    anniversary = new Date(Date.UTC(i.hireDate.getUTCFullYear() + completedYears, i.hireDate.getUTCMonth(), i.hireDate.getUTCDate()));
  }
  const partialDays = Math.max(0, Math.round((i.terminationDate.getTime() - anniversary.getTime()) / DAY));
  const months = new Decimal(completedYears).plus(new Decimal(partialDays).div(365));
  return {
    completedYears,
    partialDays,
    amount: roundMoney(dec(i.lastMonthlySalary).times(months)),
  };
}

/** Annual Egyptian salary tax after employee social insurance and the personal exemption. */
export function egyptianIncomeTaxMonthly(grossMonthly: Decimal, employeeSocialInsurance: Decimal): Decimal {
  const annualNet = grossMonthly.minus(employeeSocialInsurance).times(12);
  const exemption = new Decimal('20000');
  let taxable = annualNet.minus(exemption);
  if (taxable.lte(0)) return new Decimal(0);

  // Article 8 progressive tables: lower bands are withdrawn as annual taxable
  // income crosses EGP 600k, 700k, 800k, 900k and 1.2m.
  taxable = taxable.div(10).floor().times(10);
  let bands: Array<[number, string]> = [];
  let topRate = '0.25';
  if (taxable.lte(600000)) {
    bands = [[40000, '0'], [15000, '0.10'], [15000, '0.15'], [130000, '0.20'], [200000, '0.225']];
  } else if (taxable.lte(700000)) {
    bands = [[55000, '0.10'], [15000, '0.15'], [130000, '0.20'], [200000, '0.225']];
  } else if (taxable.lte(800000)) {
    bands = [[70000, '0.15'], [130000, '0.20'], [200000, '0.225']];
  } else if (taxable.lte(900000)) {
    bands = [[200000, '0.20'], [200000, '0.225']];
  } else if (taxable.lte(1200000)) {
    bands = [[400000, '0.225']];
  } else {
    bands = [[1200000, '0.25']];
    topRate = '0.275';
  }

  let remaining = taxable;
  let tax = new Decimal(0);
  for (const [width, rate] of bands) {
    if (remaining.lte(0)) break;
    const slice = Decimal.min(remaining, new Decimal(width));
    tax = tax.plus(slice.times(rate));
    remaining = remaining.minus(slice);
  }
  if (remaining.gt(0)) tax = tax.plus(remaining.times(topRate));
  return roundMoney(tax.div(12));
}

export function computePayLine(i: PayInput): PayResult {
  const base = dec(i.baseSalary);
  const gross = base.plus(i.allowance);
  const absence = Decimal.min(base, roundMoney(base.div(DAYS_IN_PAY_MONTH).times(i.absentDays)));
  const expense = gross.minus(absence);

  // Egyptian social insurance applies to the registered insurable wage within the 2026 statutory floor and ceiling.
  const isSociallyInsured = i.isSociallyInsured !== false;
  const registeredWage = dec(i.insurableWage ?? i.baseSalary);
  const siBase = isSociallyInsured ? Decimal.min(Decimal.max(registeredWage, SI_MIN), SI_CAP) : new Decimal(0);
  const socialInsurance = roundMoney(siBase.times(SI_RATE));
  const employerSi = employerSocialInsurance(siBase.toString(), isSociallyInsured);

  // Income tax on the (absence-adjusted) gross, annualised.
  const incomeTax = egyptianIncomeTaxMonthly(expense, socialInsurance);

  // Advances are recovered oldest first, never beyond what is left and never taking the net below zero.
  let room = expense.minus(socialInsurance).minus(incomeTax);
  if (room.lt(0)) room = new Decimal(0);
  const repayments: { id: string; amount: string }[] = [];
  let advanceDeduction = new Decimal(0);
  for (const a of i.advances) {
    if (room.lte(0)) break;
    const take = Decimal.min(dec(a.monthly), dec(a.remaining), room);
    if (take.lte(0)) continue;
    repayments.push({ id: a.id, amount: take.toFixed(2) });
    advanceDeduction = advanceDeduction.plus(take);
    room = room.minus(take);
  }
  const net = expense.minus(socialInsurance).minus(incomeTax).minus(advanceDeduction);
  return { absenceDeduction: absence, advanceDeduction, socialInsurance, insurableWage: siBase, isSociallyInsured, employerSocialInsurance: employerSi, incomeTax, expense, net, repayments };
}
import { Decimal, MoneyInput, dec, roundMoney } from '@erp/accounting-engine';

export type RefundPolicy = 'FULL' | 'PARTIAL' | 'NONE';
export type UnpaidPolicy = 'CANCEL' | 'KEEP_AS_DEBT' | 'WRITE_OFF';
export type CommissionPolicy = 'REVERSE_FULL' | 'REVERSE_PROPORTIONAL' | 'KEEP';

export interface TerminationFacts {
  kind: 'DEVICE_SALE' | 'MAINTENANCE';
  total: MoneyInput;
  /** Down payment plus everything collected on installments. */
  paid: MoneyInput;
  /** What is still owed on open installments. */
  unpaid: MoneyInput;
  /** MAINTENANCE: value of the visits already done. */
  delivered: MoneyInput;
  commission: MoneyInput;
  /** Owner setting: fee kept on an early termination, as a percent of the contract value. */
  feePercent: MoneyInput;
}

export interface TerminationChoice {
  refundPolicy: RefundPolicy;
  /** PARTIAL only: overrides the suggested deduction. */
  deduction?: MoneyInput;
  deviceReturned: boolean;
  unpaidPolicy: UnpaidPolicy;
  commissionPolicy: CommissionPolicy;
}

export interface TerminationPlan extends TerminationChoice {
  paid: Decimal;
  deduction: Decimal;
  suggestedDeduction: Decimal;
  refund: Decimal;
  kept: Decimal;
  unpaid: Decimal;
  cancelled: Decimal;
  keptAsDebt: Decimal;
  writtenOff: Decimal;
  commissionReversed: Decimal;
}

const ZERO = new Decimal(0);

/**
 * The usual choices (ADR 0002, 5B), offered as the default of the termination screen:
 * a device comes back and the customer gets back what they paid minus the termination fee;
 * a maintenance customer gets back what they paid minus the visits already done and the fee;
 * the unpaid balance is cancelled; the technician's commission is reversed in proportion.
 * A device the customer keeps stays sold: nothing is refunded and the balance stays owed.
 */
export function defaultChoice(kind: TerminationFacts['kind'], deviceReturned = kind === 'DEVICE_SALE'): TerminationChoice {
  if (kind === 'DEVICE_SALE' && !deviceReturned) {
    return { refundPolicy: 'NONE', deviceReturned: false, unpaidPolicy: 'KEEP_AS_DEBT', commissionPolicy: 'KEEP' };
  }
  return { refundPolicy: 'PARTIAL', deviceReturned: kind === 'DEVICE_SALE', unpaidPolicy: 'CANCEL', commissionPolicy: 'REVERSE_PROPORTIONAL' };
}

export function suggestedDeduction(f: TerminationFacts, deviceReturned: boolean): Decimal {
  const total = dec(f.total);
  const fee = roundMoney(total.times(dec(f.feePercent)).div(100));
  const used = f.kind === 'MAINTENANCE' ? dec(f.delivered) : deviceReturned ? ZERO : total;
  return roundMoney(Decimal.min(dec(f.paid), used.plus(fee)));
}

/** Works out every amount of a termination and checks the choice is allowed. Throws RangeError on an invalid choice. */
export function planTermination(f: TerminationFacts, c: TerminationChoice): TerminationPlan {
  const paid = roundMoney(dec(f.paid));
  const unpaid = roundMoney(dec(f.unpaid));
  const total = roundMoney(dec(f.total));
  if (f.kind === 'MAINTENANCE' && c.deviceReturned) throw new RangeError('A maintenance contract has no device to return');
  if (f.kind === 'MAINTENANCE' && c.unpaidPolicy === 'WRITE_OFF') throw new RangeError('The unpaid part of a maintenance contract is cancelled or kept, not written off');
  if (c.deviceReturned && c.unpaidPolicy !== 'CANCEL') throw new RangeError('When the device comes back the unpaid balance is cancelled');

  const suggested = suggestedDeduction(f, c.deviceReturned);
  let deduction: Decimal;
  if (c.refundPolicy === 'FULL') deduction = ZERO;
  else if (c.refundPolicy === 'NONE') deduction = paid;
  else deduction = c.deduction !== undefined ? roundMoney(dec(c.deduction)) : suggested;
  if (deduction.lt(0) || deduction.gt(paid)) throw new RangeError('The deduction must be between zero and the amount paid');
  const refund = roundMoney(paid.minus(deduction));

  const cancelled = c.unpaidPolicy === 'CANCEL' ? unpaid : ZERO;
  const keptAsDebt = c.unpaidPolicy === 'KEEP_AS_DEBT' ? unpaid : ZERO;
  const writtenOff = c.unpaidPolicy === 'WRITE_OFF' ? unpaid : ZERO;

  const commission = roundMoney(dec(f.commission));
  let commissionReversed = ZERO;
  if (c.commissionPolicy === 'REVERSE_FULL') commissionReversed = commission;
  else if (c.commissionPolicy === 'REVERSE_PROPORTIONAL' && total.gt(0)) {
    const companyKeeps = Decimal.max(0, total.minus(refund).minus(cancelled).minus(writtenOff));
    commissionReversed = roundMoney(commission.times(total.minus(companyKeeps)).div(total));
  }

  return {
    ...c,
    paid,
    deduction,
    suggestedDeduction: suggested,
    refund,
    kept: deduction,
    unpaid,
    cancelled,
    keptAsDebt,
    writtenOff,
    commissionReversed,
  };
}

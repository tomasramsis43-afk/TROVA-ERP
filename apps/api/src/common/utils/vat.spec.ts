import { BadRequestException } from '@nestjs/common';
import { dec } from '@erp/accounting-engine';
import { VatService } from './vat.service';

describe('VatService', () => {
  const svc = new VatService({} as never);

  it('honours an explicitly configured zero rate', () => {
    expect(svc.compute(dec('100'), { enabled: true, rate: dec('0') }).toFixed(2)).toBe('0.00');
  });

  it('applies the configured Egyptian rate', () => {
    expect(svc.compute(dec('100'), { enabled: true, rate: dec('0.14') }).toFixed(2)).toBe('14.00');
  });

  it('rejects impossible rates', () => {
    expect(() => svc.compute(dec('100'), { enabled: true, rate: dec('1.5') })).toThrow(BadRequestException);
  });
});

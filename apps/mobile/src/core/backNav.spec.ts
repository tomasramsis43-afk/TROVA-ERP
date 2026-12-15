import { backTarget } from './backNav';

describe('phone back button', () => {
  it('leaves the app only from the home screen', () => {
    expect(backTarget('today')).toBeNull();
    expect(backTarget('sale')).toBe('today');
    expect(backTarget('more')).toBe('today');
  });

  it('returns to the menu or the customer the screen was opened from', () => {
    expect(backTarget('van')).toBe('more');
    expect(backTarget('customerDetail')).toBe('customers');
    expect(backTarget('photoCapture')).toBe('customerDetail');
    expect(backTarget('contract', { contract: 'customerDetail' })).toBe('customerDetail');
    expect(backTarget('contract')).toBe('contracts');
    expect(backTarget('receiptPreview')).toBe('summary');
  });
});

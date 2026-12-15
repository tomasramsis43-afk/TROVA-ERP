import { cartridgeReminder, egyptMobile, installmentReminder, whatsappLink } from './whatsapp';

describe('whatsapp reminders', () => {
  it('reads Egyptian mobile numbers in their usual forms', () => {
    expect(egyptMobile('01012345678')).toBe('201012345678');
    expect(egyptMobile('+20 115 123 4567')).toBe('201151234567');
    expect(egyptMobile('00201212345678')).toBe('201212345678');
    expect(egyptMobile('0223456789')).toBeNull();
    expect(egyptMobile('')).toBeNull();
    expect(egyptMobile(null)).toBeNull();
  });

  it('builds a wa.me link with the message encoded, or nothing without a mobile number', () => {
    expect(whatsappLink('01012345678', 'أهلاً 1')).toBe(`https://wa.me/201012345678?text=${encodeURIComponent('أهلاً 1')}`);
    expect(whatsappLink('123', 'x')).toBeNull();
  });

  it('writes the installment and cartridge messages', () => {
    expect(installmentReminder({ name: 'أحمد', contractNo: 7, amount: '500', dueDate: '2026-12-20', overdue: false })).toContain('مستحق يوم 2026-12-20');
    expect(installmentReminder({ name: 'أحمد', contractNo: 7, amount: '500', dueDate: '2026-12-01', overdue: true })).toContain('ولسه ما اتدفعش');
    expect(cartridgeReminder({ name: 'منى', stages: ['1. قطن', '2. كربون'], dueDate: '2026-12-30' })).toContain('1. قطن، 2. كربون');
  });
});

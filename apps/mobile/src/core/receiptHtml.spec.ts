import { daySummaryHtml, esc, receiptHtml } from './receiptHtml';
import { Receipt, ReceiptLabels, summarizeDay } from './receipts';

const L: ReceiptLabels = {
  title: { CASH_SALE: 'إيصال بيع نقدي', CREDIT_SALE: 'c', RETURN_GOOD: 'g', RETURN_DAMAGED: 'd', COLLECTION: 'تحصيل', EXPENSE: 'e' },
  customer: 'العميل', date: 'التاريخ', total: 'الإجمالي', estimate: 'تقدير', ref: 'مرجع',
};
const r: Receipt = {
  opId: 'abcdef12-0000-4000-8000-000000000000', kind: 'CASH_SALE', date: '2026-11-28', createdAt: '2026-11-28T10:00:00Z',
  customerId: 'c1', customerName: 'شركة <b>الأمل</b> & أولاده', lines: [{ name: 'حليب "كامل"', quantity: '2', amount: '30.00' }], total: '30.00',
};

describe('receipt html', () => {
  it('escapes every user-controlled value', () => {
    expect(esc(`<script>alert('x')</script>&"`)).toBe('&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;&amp;&quot;');
    const html = receiptHtml(r, L, 'rtl');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;الأمل&lt;/b&gt; &amp; أولاده');
    expect(html).toContain('حليب &quot;كامل&quot;');
  });
  it('sets direction and language for Arabic and English', () => {
    expect(receiptHtml(r, L, 'rtl')).toContain('dir="rtl" lang="ar"');
    expect(receiptHtml(r, L, 'ltr')).toContain('dir="ltr" lang="en"');
  });
  it('contains the total and a short reference', () => {
    const html = receiptHtml(r, L, 'rtl');
    expect(html).toContain('30.00');
    expect(html).toContain('abcdef12');
  });
  it('renders the day summary with the expected cash', () => {
    const sum = summarizeDay([r], '2026-11-28');
    const html = daySummaryHtml(sum, { title: 'ملخص', date: 'التاريخ', operations: 'o', cashSales: 'cs', creditSales: 'cr', collections: 'co', returnsGood: 'g', returnsDamaged: 'd', cashRefunds: 'cf', expenses: 'ex', expectedCash: 'المتوقع', estimate: 'e' }, 'rtl');
    expect(html).toContain('30.00');
    expect(html).toContain('المتوقع');
  });
});

describe('receiptHtml printer options', () => {
  const { receiptHtml } = require('./receiptHtml');
  const r = {
    opId: 'abcdef12-0000', kind: 'CASH_SALE', date: '2026-11-29', createdAt: '2026-11-29T10:00:00Z',
    customerId: 'c', customerName: 'عميل', lines: [{ name: 'صنف', quantity: '2', amount: '10.00' }], total: '10.00',
  };
  const L = { title: { CASH_SALE: 'فاتورة' }, customer: 'العميل', date: 'التاريخ', total: 'الإجمالي', estimate: 'تقديري', ref: 'مرجع' };
  const base = { paper: 'A4', copies: 1, header: '', footer: '', showRef: true };

  it('prints the requested number of copies', () => {
    const html = receiptHtml(r, L, 'rtl', { ...base, copies: 3 });
    expect(html.match(/class="copy"/g)).toHaveLength(3);
  });

  it('adds header and footer escaped, and hides the reference when asked', () => {
    const html = receiptHtml(r, L, 'rtl', { ...base, header: '<b>شركة</b>', footer: 'شكراً', showRef: false });
    expect(html).toContain('&lt;b&gt;شركة&lt;/b&gt;');
    expect(html).not.toContain('<b>شركة</b>');
    expect(html).toContain('شكراً');
    expect(html).not.toContain('abcdef12');
  });

  it('uses a narrow page for roll printers', () => {
    expect(receiptHtml(r, L, 'rtl', { ...base, paper: 'ROLL_58' })).toContain('48mm');
  });

  it('keeps the old output shape when no options are given', () => {
    const html = receiptHtml(r, L, 'rtl');
    expect(html.match(/class="copy"/g)).toHaveLength(1);
    expect(html).toContain('abcdef12');
  });
});

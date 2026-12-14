'use client';

export interface CompanyProfile {
  nameAr: string;
  nameEn: string;
  address: string;
  phone: string;
  taxNumber: string;
  logo: string;
  vatEnabled?: boolean;
  vatRate?: number;
}

export interface PrintableInvoice {
  number: number;
  kind: 'SALE' | 'PURCHASE' | 'RETURN';
  side: 'sales' | 'purchases';
  invoiceDate: string;
  createdAt?: string;
  paymentKind: 'CASH' | 'CREDIT';
  status: 'POSTED' | 'CANCELLED';
  subtotal: string;
  discountTotal: string;
  vatTotal: string;
  total: string;
  shippingCost?: string;
  note?: string | null;
  partyName?: string;
  cashboxName?: string;
  warehouseName?: string;
  lines: {
    code: string;
    name: string;
    warehouse?: string;
    qty: string;
    unitPrice: string;
    discount?: string;
    lineNet: string;
  }[];
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatNum(v: string | number | undefined): string {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00';
}

function openPrintWindow(html: string) {
  const win = window.open('', '_blank', 'width=960,height=760');
  if (!win) {
    alert('يرجى السماح بالنوافذ المنبثقة (Pop-ups) لطباعة المستند.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 300);
}

export function printInvoiceDocument(
  inv: PrintableInvoice,
  company: CompanyProfile | null | undefined,
  mode: 'a4' | 'receipt',
  lang: 'ar' | 'en' = 'ar',
) {
  const isAr = lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const compName = (isAr ? company?.nameAr : company?.nameEn) || company?.nameAr || company?.nameEn || (isAr ? 'نظام إدارة التوزيع' : 'ERP System');
  const title =
    inv.kind === 'RETURN'
      ? isAr ? (inv.side === 'sales' ? 'إشعار مرتجع مبيعات' : 'إشعار مرتجع مشتريات') : 'Return Document'
      : inv.side === 'sales'
        ? isAr ? 'فاتورة مبيعات' : 'Sales Invoice'
        : isAr ? 'فاتورة مشتريات' : 'Purchase Invoice';

  const dateStr = inv.createdAt
    ? new Date(inv.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : inv.invoiceDate.slice(0, 10);

  const logoHtml = company?.logo
    ? `<img src="${esc(company.logo)}" alt="Logo" style="max-height:${mode === 'receipt' ? '48px' : '68px'};max-width:160px;object-fit:contain;" />`
    : '';

  if (mode === 'receipt') {
    const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<title>${esc(title)} #${inv.number}</title>
<style>
  @page { size: 80mm auto; margin: 3mm; }
  body { font-family: Tahoma, Arial, sans-serif; width: 74mm; margin: 0 auto; color: #111; font-size: 11px; line-height: 1.45; }
  .center { text-align: center; }
  .muted { color: #555; font-size: 10px; }
  hr { border: 0; border-top: 1px dashed #333; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  th, td { padding: 3px 2px; text-align: start; }
  th { border-bottom: 1px solid #333; }
  .num { text-align: end; font-variant-numeric: tabular-nums; }
  .row { display: flex; justify-content: space-between; margin: 2px 0; }
  .grand { font-size: 13px; font-weight: 700; border-top: 1px solid #111; padding-top: 4px; margin-top: 4px; }
</style>
</head>
<body>
  <div class="center">
    ${logoHtml}
    <div style="font-size:14px;font-weight:700;margin-top:4px;">${esc(compName)}</div>
    ${company?.address ? `<div class="muted">${esc(company.address)}</div>` : ''}
    ${company?.phone ? `<div class="muted">${esc(company.phone)}</div>` : ''}
    ${company?.taxNumber ? `<div class="muted">${isAr ? 'الرقم الضريبي:' : 'Tax ID:'} ${esc(company.taxNumber)}</div>` : ''}
  </div>
  <hr />
  <div class="row"><strong>${esc(title)} #${inv.number}</strong><span>${esc(inv.paymentKind === 'CASH' ? (isAr ? 'نقدي' : 'Cash') : (isAr ? 'آجل' : 'Credit'))}</span></div>
  <div class="row muted"><span>${isAr ? 'التاريخ:' : 'Date:'}</span><span dir="ltr">${esc(dateStr)}</span></div>
  ${inv.partyName ? `<div class="row"><span>${isAr ? (inv.side === 'sales' ? 'العميل:' : 'المورد:') : 'Party:'}</span><span>${esc(inv.partyName)}</span></div>` : ''}
  ${inv.cashboxName ? `<div class="row muted"><span>${isAr ? 'الخزنة:' : 'Cashbox:'}</span><span>${esc(inv.cashboxName)}</span></div>` : ''}
  <hr />
  <table>
    <thead>
      <tr>
        <th>${isAr ? 'الصنف' : 'Item'}</th>
        <th class="num">${isAr ? 'ك' : 'Qty'}</th>
        <th class="num">${isAr ? 'سعر' : 'Price'}</th>
        <th class="num">${isAr ? 'قيمة' : 'Net'}</th>
      </tr>
    </thead>
    <tbody>
      ${inv.lines
        .map(
          (l) => `<tr>
        <td>${esc(l.name)}</td>
        <td class="num">${esc(Number(l.qty))}</td>
        <td class="num">${formatNum(l.unitPrice)}</td>
        <td class="num">${formatNum(l.lineNet)}</td>
      </tr>`,
        )
        .join('')}
    </tbody>
  </table>
  <hr />
  <div class="row"><span>${isAr ? 'الإجمالي قبل الخصم' : 'Subtotal'}</span><span>${formatNum(inv.subtotal)}</span></div>
  ${Number(inv.discountTotal) > 0 ? `<div class="row"><span>${isAr ? 'الخصم' : 'Discount'}</span><span>-${formatNum(inv.discountTotal)}</span></div>` : ''}
  ${Number(inv.vatTotal) > 0 ? `<div class="row"><span>${isAr ? 'ضريبة القيمة المضافة' : 'VAT'}</span><span>${formatNum(inv.vatTotal)}</span></div>` : ''}
  ${Number(inv.shippingCost ?? 0) > 0 ? `<div class="row"><span>${isAr ? 'الشحن' : 'Shipping'}</span><span>${formatNum(inv.shippingCost)}</span></div>` : ''}
  <div class="row grand"><span>${isAr ? 'الإجمالي النهائي' : 'Grand Total'}</span><span>${formatNum(inv.total)} EGP</span></div>
  ${inv.note ? `<hr /><div class="muted">${esc(inv.note)}</div>` : ''}
  <hr />
  <div class="center muted">${isAr ? 'شكراً لتعاملكم معنا' : 'Thank you for your business'}</div>
</body>
</html>`;
    openPrintWindow(html);
    return;
  }

  // Professional A4 Invoice
  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<title>${esc(title)} #${inv.number}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #1a1f2c; margin: 0; font-size: 12.5px; line-height: 1.5; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a5f; padding-bottom: 12px; margin-bottom: 16px; }
  .company { display: flex; gap: 14px; align-items: center; }
  .company h1 { margin: 0 0 4px; font-size: 20px; color: #1e3a5f; }
  .meta-line { color: #556; font-size: 11.5px; }
  .doc-badge { text-align: end; }
  .doc-badge h2 { margin: 0 0 4px; font-size: 18px; color: #1e3a5f; }
  .doc-num { font-size: 15px; font-weight: 700; background: #eef3f9; padding: 4px 10px; border-radius: 6px; display: inline-block; }
  .info-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #dbe2ea; border-radius: 8px; padding: 10px 14px; margin-bottom: 16px; }
  .info-item label { display: block; font-size: 10.5px; color: #64748b; }
  .info-item span { font-weight: 600; font-size: 12.5px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  th { background: #1e3a5f; color: #fff; padding: 8px 10px; text-align: start; font-weight: 600; font-size: 12px; }
  td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; }
  tr:nth-child(even) td { background: #f8fafc; }
  .num { text-align: end; font-variant-numeric: tabular-nums; }
  .bottom { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; }
  .notes { flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; min-height: 70px; }
  .totals { width: 280px; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
  .totals .trow { display: flex; justify-content: space-between; padding: 7px 12px; border-bottom: 1px solid #e2e8f0; }
  .totals .trow.grand { background: #1e3a5f; color: #fff; font-weight: 700; font-size: 14px; border-bottom: 0; }
  .sigs { display: flex; justify-content: space-between; margin-top: 40px; padding-top: 12px; }
  .sig-box { width: 180px; text-align: center; border-top: 1px solid #94a3b8; padding-top: 6px; font-size: 11.5px; color: #475569; }
</style>
</head>
<body>
  <div class="header">
    <div class="company">
      ${logoHtml}
      <div>
        <h1>${esc(compName)}</h1>
        ${company?.address ? `<div class="meta-line">${esc(company.address)}</div>` : ''}
        ${company?.phone ? `<div class="meta-line">${isAr ? 'هاتف:' : 'Tel:'} ${esc(company.phone)}</div>` : ''}
        ${company?.taxNumber ? `<div class="meta-line">${isAr ? 'الرقم الضريبي:' : 'Tax ID:'} ${esc(company.taxNumber)}</div>` : ''}
      </div>
    </div>
    <div class="doc-badge">
      <h2>${esc(title)}</h2>
      <div class="doc-num">#${inv.number}</div>
      <div class="meta-line" style="margin-top:4px;" dir="ltr">${esc(dateStr)}</div>
    </div>
  </div>

  <div class="info-grid">
    <div class="info-item">
      <label>${isAr ? (inv.side === 'sales' ? 'العميل' : 'المورد') : 'Party'}</label>
      <span>${esc(inv.partyName || (isAr ? 'عميل نقدي' : 'Cash customer'))}</span>
    </div>
    <div class="info-item">
      <label>${isAr ? 'طريقة السداد' : 'Payment'}</label>
      <span>${esc(inv.paymentKind === 'CASH' ? (isAr ? 'نقدي' : 'Cash') : (isAr ? 'آجل' : 'Credit'))}${inv.cashboxName ? ` (${esc(inv.cashboxName)})` : ''}</span>
    </div>
    <div class="info-item">
      <label>${isAr ? 'الحالة' : 'Status'}</label>
      <span>${esc(inv.status === 'POSTED' ? (isAr ? 'مرحّل' : 'Posted') : (isAr ? 'ملغي' : 'Cancelled'))}</span>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:36px;">#</th>
        <th style="width:90px;">${isAr ? 'الكود' : 'Code'}</th>
        <th>${isAr ? 'الصنف' : 'Product'}</th>
        <th>${isAr ? 'المخزن' : 'Warehouse'}</th>
        <th class="num">${isAr ? 'الكمية' : 'Qty'}</th>
        <th class="num">${isAr ? 'السعر' : 'Price'}</th>
        ${inv.side === 'sales' ? `<th class="num">${isAr ? 'الخصم' : 'Disc'}</th>` : ''}
        <th class="num">${isAr ? 'الصافي' : 'Net'}</th>
      </tr>
    </thead>
    <tbody>
      ${inv.lines
        .map(
          (l, idx) => `<tr>
        <td>${idx + 1}</td>
        <td>${esc(l.code)}</td>
        <td>${esc(l.name)}</td>
        <td>${esc(l.warehouse || inv.warehouseName || '—')}</td>
        <td class="num">${esc(Number(l.qty))}</td>
        <td class="num">${formatNum(l.unitPrice)}</td>
        ${inv.side === 'sales' ? `<td class="num">${formatNum(l.discount)}</td>` : ''}
        <td class="num"><strong>${formatNum(l.lineNet)}</strong></td>
      </tr>`,
        )
        .join('')}
    </tbody>
  </table>

  <div class="bottom">
    <div class="notes">
      <div style="font-size:11px;color:#64748b;margin-bottom:4px;">${isAr ? 'ملاحظات' : 'Notes'}</div>
      <div>${esc(inv.note || '—')}</div>
    </div>
    <div class="totals">
      <div class="trow"><span>${isAr ? 'الإجمالي قبل الخصم' : 'Subtotal'}</span><span>${formatNum(inv.subtotal)}</span></div>
      ${inv.side === 'sales' ? `<div class="trow"><span>${isAr ? 'الخصومات' : 'Discounts'}</span><span>${formatNum(inv.discountTotal)}</span></div>` : ''}
      ${Number(inv.shippingCost ?? 0) > 0 ? `<div class="trow"><span>${isAr ? 'الشحن' : 'Shipping'}</span><span>${formatNum(inv.shippingCost)}</span></div>` : ''}
      <div class="trow"><span>${isAr ? 'ضريبة القيمة المضافة' : 'VAT'}</span><span>${formatNum(inv.vatTotal)}</span></div>
      <div class="trow grand"><span>${isAr ? 'الإجمالي النهائي' : 'Grand Total'}</span><span>${formatNum(inv.total)} EGP</span></div>
    </div>
  </div>

  <div class="sigs">
    <div class="sig-box">${isAr ? 'إعداد / المبيعات' : 'Prepared by'}</div>
    <div class="sig-box">${isAr ? 'أمين المخزن' : 'Storekeeper'}</div>
    <div class="sig-box">${isAr ? 'توقيع المستلم' : 'Receiver signature'}</div>
  </div>
</body>
</html>`;
  openPrintWindow(html);
}

export interface PrintableReport {
  title: string;
  subtitle?: string;
  summary?: { label: string; value: string }[];
  columns: { header: string; align?: 'start' | 'end' }[];
  rows: (string | number)[][];
}

export function printReportDocument(
  report: PrintableReport,
  company: CompanyProfile | null | undefined,
  lang: 'ar' | 'en' = 'ar',
) {
  const isAr = lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const compName = (isAr ? company?.nameAr : company?.nameEn) || company?.nameAr || company?.nameEn || (isAr ? 'نظام إدارة التوزيع' : 'ERP System');
  const printedAt = new Date().toLocaleString(isAr ? 'ar-EG' : 'en-GB');
  const logoHtml = company?.logo
    ? `<img src="${esc(company.logo)}" alt="Logo" style="max-height:56px;max-width:140px;object-fit:contain;" />`
    : '';

  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<title>${esc(report.title)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #1a1f2c; margin: 0; font-size: 12px; line-height: 1.45; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1e3a5f; padding-bottom: 10px; margin-bottom: 14px; }
  .company { display: flex; gap: 12px; align-items: center; }
  .company h1 { margin: 0; font-size: 17px; color: #1e3a5f; }
  .meta { font-size: 11px; color: #64748b; }
  .report-title { text-align: center; margin-bottom: 14px; }
  .report-title h2 { margin: 0 0 4px; font-size: 17px; color: #0f172a; }
  .summary { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
  .kpi { flex: 1; min-width: 130px; background: #f8fafc; border: 1px solid #dbe2ea; border-radius: 6px; padding: 8px 10px; }
  .kpi label { display: block; font-size: 10.5px; color: #64748b; }
  .kpi strong { font-size: 13.5px; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #1e3a5f; color: #fff; padding: 7px 8px; text-align: start; font-size: 11.5px; }
  td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
  tr:nth-child(even) td { background: #f8fafc; }
  .end { text-align: end; font-variant-numeric: tabular-nums; }
  .footer { margin-top: 16px; display: flex; justify-content: space-between; font-size: 10.5px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 6px; }
</style>
</head>
<body>
  <div class="header">
    <div class="company">
      ${logoHtml}
      <div>
        <h1>${esc(compName)}</h1>
        ${company?.address ? `<div class="meta">${esc(company.address)}</div>` : ''}
        ${company?.phone ? `<div class="meta">${esc(company.phone)}</div>` : ''}
      </div>
    </div>
    <div class="meta" style="text-align:end;">
      ${company?.taxNumber ? `<div>${isAr ? 'الرقم الضريبي:' : 'Tax ID:'} ${esc(company.taxNumber)}</div>` : ''}
      <div dir="ltr">${esc(printedAt)}</div>
    </div>
  </div>
  <div class="report-title">
    <h2>${esc(report.title)}</h2>
    ${report.subtitle ? `<div class="meta">${esc(report.subtitle)}</div>` : ''}
  </div>
  ${
    report.summary && report.summary.length > 0
      ? `<div class="summary">${report.summary.map((s) => `<div class="kpi"><label>${esc(s.label)}</label><strong>${esc(s.value)}</strong></div>`).join('')}</div>`
      : ''
  }
  <table>
    <thead>
      <tr>${report.columns.map((c) => `<th class="${c.align === 'end' ? 'end' : ''}">${esc(c.header)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${report.rows
        .map(
          (row) =>
            `<tr>${row
              .map((cell, idx) => `<td class="${report.columns[idx]?.align === 'end' ? 'end' : ''}">${esc(cell)}</td>`)
              .join('')}</tr>`,
        )
        .join('')}
    </tbody>
  </table>
  <div class="footer">
    <span>${esc(compName)}</span>
    <span>${isAr ? 'عدد السجلات:' : 'Rows:'} ${report.rows.length}</span>
  </div>
</body>
</html>`;
  openPrintWindow(html);
}

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Button, Card, CardHead, Column, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Loading, Money, PageHeader, Qty, Select, SummaryStrip, Tabs } from '@/components/ui';
import { useApi, useOptions } from '@/lib/hooks';
import { download } from '@/lib/api';
import { formatMoney, formatQty, queryString } from '@/lib/format';
import { CompanyProfile, printReportDocument } from '@/components/PrintTemplates';

import type { Row, Income, Balance, CashFlow, VatDeclaration, SimpleOption, AgingRow, AgingReport, ProfitRow, ProfitReport, ValRow, GlPair, ValuationReport, LowRow, OverRow, SlowRow, SlowReport, TradeProductRow, TradeCustomerRow, TradeAreaRow, TradeMatrixRow, TradePurchaseProductRow, TradePurchaseSupplierRow, TradeReport, TradeView } from './types';

const num = (v: unknown) => Number(v ?? 0) || 0;
const sumOf = (rows: Record<string, unknown>[], key: string) => rows.reduce((acc, r) => acc + num(r[key]), 0);

const REPORT_NAMES = [
  { value: 'trial-balance', label: ['ميزان المراجعة', 'Trial balance'] },
  { value: 'income-statement', label: ['قائمة الدخل', 'Income statement'] },
  { value: 'balance-sheet', label: ['الميزانية', 'Balance sheet'] },
  { value: 'cash-flow', label: ['التدفقات النقدية', 'Cash flow'] },
  { value: 'aging-customers', label: ['أعمار ديون العملاء', 'Customer aging'] },
  { value: 'aging-suppliers', label: ['أعمار ديون الموردين', 'Supplier aging'] },
];

export default function ReportsPage() {
  const { tr, lang } = useApp();
  const [tab, setTab] = useState<'income' | 'balance' | 'cashflow' | 'vat' | 'agingc' | 'agings' | 'profit' | 'inventory' | 'trade' | 'export'>('income');
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 7) + '-01');
  const [to, setTo] = useState(today);
  const [asOf, setAsOf] = useState(today);
  const [dimension, setDimension] = useState<'product' | 'customer' | 'area'>('product');
  const [invView, setInvView] = useState<'valuation' | 'low' | 'over' | 'slow'>('valuation');
  const [slowDays, setSlowDays] = useState('90');
  const [tradeView, setTradeView] = useState<TradeView>('sales-product');
  const [matrixMode, setMatrixMode] = useState<'product_area' | 'product_customer'>('product_area');
  const [warehouseId, setWarehouseId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [routeId, setRouteId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [exportName, setExportName] = useState('income-statement');
  const [exportFmt, setExportFmt] = useState<'xlsx' | 'pdf'>('xlsx');
  const [exportLang, setExportLang] = useState<'ar' | 'en'>(lang === 'ar' ? 'ar' : 'en');

  const income = useApi<Income>(tab === 'income' ? `reports/income-statement?from=${from}&to=${to}` : null);
  const balance = useApi<Balance>(tab === 'balance' ? `reports/balance-sheet?asOf=${asOf}` : null);
  const cashflow = useApi<CashFlow>(tab === 'cashflow' ? `reports/cash-flow?from=${from}&to=${to}` : null);
  const vat = useApi<VatDeclaration>(tab === 'vat' ? `reports/vat?from=${from}&to=${to}` : null);
  const agingC = useApi<AgingReport>(tab === 'agingc' ? `reports/aging/customers?asOf=${asOf}` : null);
  const agingS = useApi<AgingReport>(tab === 'agings' ? `reports/aging/suppliers?asOf=${asOf}` : null);
  const profit = useApi<ProfitReport>(tab === 'profit' ? `reports/profitability?dimension=${dimension}&from=${from}&to=${to}` : null);

  // The slow-moving endpoint has no warehouse filter; the other three do.
  const inventoryFilter = invView === 'slow' ? '' : queryString({ warehouseId });
  const valuation = useApi<ValuationReport>(tab === 'inventory' && invView === 'valuation' ? `reports/inventory/valuation${inventoryFilter}` : null);
  const lowStock = useApi<LowRow[]>(tab === 'inventory' && invView === 'low' ? `reports/inventory/low-stock${inventoryFilter}` : null);
  const overstock = useApi<OverRow[]>(tab === 'inventory' && invView === 'over' ? `reports/inventory/overstock${inventoryFilter}` : null);
  const slow = useApi<SlowReport>(tab === 'inventory' && invView === 'slow' ? `reports/inventory/slow-moving?days=${encodeURIComponent(slowDays || '90')}` : null);

  const company = useApi<CompanyProfile>('company-profile');
  const warehouses = useOptions<SimpleOption>('warehouses?pageSize=100', (r) => ({ value: r.id, label: lang === 'ar' ? `${r.code ?? ''} · ${r.nameAr}` : `${r.code ?? ''} · ${r.nameEn || r.nameAr}` }), [lang]);
  const customers = useOptions<SimpleOption>('customers?pageSize=100', (r) => ({ value: r.id, label: lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr }), [lang]);
  const suppliers = useOptions<SimpleOption>('suppliers?pageSize=100', (r) => ({ value: r.id, label: lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr }), [lang]);
  const areas = useOptions<SimpleOption>('geo-areas', (r) => ({ value: r.id, label: lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr }), [lang]);
  const routes = useOptions<SimpleOption>('routes', (r) => ({ value: r.id, label: lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr }), [lang]);

  const tradePath = useMemo(() => {
    if (tab !== 'trade') return null;
    const base = { from, to };
    switch (tradeView) {
      case 'sales-product':
        return `reports/sales-by-product${queryString({ ...base, warehouseId, customerId })}`;
      case 'sales-customer':
        return `reports/sales-by-customer${queryString({ ...base, areaId, routeId })}`;
      case 'sales-area':
        return `reports/sales-by-area${queryString(base)}`;
      case 'matrix':
        return `reports/sales-matrix${queryString({ ...base, mode: matrixMode })}`;
      case 'purchase-product':
        return `reports/purchases-by-product${queryString({ ...base, supplierId, warehouseId })}`;
      case 'purchase-supplier':
        return `reports/purchases-by-supplier${queryString(base)}`;
      default:
        return null;
    }
  }, [tab, tradeView, matrixMode, from, to, warehouseId, customerId, areaId, routeId, supplierId]);
  const trade = useApi<TradeReport>(tradePath);
  const tradeMetric = tradeView === 'purchase-product' ? 'netAmount' : tradeView === 'purchase-supplier' ? 'total' : 'netSales';
  const topTradeRows = [...(trade.data?.rows ?? [])].sort((a, b) => num(b[tradeMetric]) - num(a[tradeMetric])).slice(0, 8);
  const maxTrade = Math.max(1, ...topTradeRows.map((r) => num(r[tradeMetric])));

  const exportUrl = (name: string) => `reports/export/${name}?format=${exportFmt}&lang=${exportLang}&${name.includes('balance') || name.includes('aging') ? `asOf=${asOf}` : `from=${from}&to=${to}`}`;

  const nameOf = (r: Row) => (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr);
  const money = (v: unknown) => formatMoney(String(v ?? '0'), lang);
  const qty = (v: unknown) => formatQty(String(v ?? '0'));
  const printCompany = company.data ?? null;

  function printIncomeStatement() {
    if (!income.data) return;
    const d = income.data;
    printReportDocument(
      {
        title: tr('قائمة الدخل', 'Income statement'),
        subtitle: `${d.from} → ${d.to}`,
        summary: [
          { label: tr('إجمالي الإيرادات', 'Total revenue'), value: money(d.totalRevenue) },
          { label: tr('تكلفة البضاعة المباعة', 'Cost of goods sold'), value: money(d.totalCostOfGoodsSold) },
          { label: tr('إجمالي الربح', 'Gross profit'), value: money(d.grossProfit) },
          { label: tr('المصاريف التشغيلية', 'Operating expenses'), value: money(d.totalOperatingExpenses) },
          { label: tr('صافي الربح', 'Net profit'), value: money(d.netProfit) },
        ],
        columns: [{ header: tr('الكود', 'Code') }, { header: tr('الحساب', 'Account') }, { header: tr('المبلغ', 'Amount'), align: 'end' }],
        rows: [
          ...d.revenue.map((r) => [r.code, nameOf(r), money(r.amount)]),
          ...d.costOfGoodsSold.map((r) => [r.code, nameOf(r), money(r.amount)]),
          ...d.operatingExpenses.map((r) => [r.code, nameOf(r), money(r.amount)]),
        ],
      },
      printCompany,
      lang,
    );
  }

  function printBalanceSheet() {
    if (!balance.data) return;
    const d = balance.data;
    printReportDocument(
      {
        title: tr('الميزانية العمومية', 'Balance sheet'),
        subtitle: `${tr('كما في', 'As of')} ${d.asOf}`,
        summary: [
          { label: tr('إجمالي الأصول', 'Total assets'), value: money(d.totalAssets) },
          { label: tr('إجمالي الالتزامات', 'Total liabilities'), value: money(d.totalLiabilities) },
          { label: tr('إجمالي حقوق الملكية', 'Total equity'), value: money(d.totalEquity) },
        ],
        columns: [{ header: tr('الكود', 'Code') }, { header: tr('الحساب', 'Account') }, { header: tr('المبلغ', 'Amount'), align: 'end' }],
        rows: [
          ...d.assets.map((r) => [r.code, nameOf(r), money(r.amount)]),
          ...d.liabilities.map((r) => [r.code, nameOf(r), money(r.amount)]),
          ...d.equity.map((r) => [r.code, nameOf(r), money(r.amount)]),
        ],
      },
      printCompany,
      lang,
    );
  }

  function printCashFlow() {
    if (!cashflow.data) return;
    const d = cashflow.data;
    printReportDocument(
      {
        title: tr('التدفقات النقدية', 'Cash flow'),
        subtitle: `${tr('من', 'From')} ${from} ${tr('إلى', 'To')} ${to}`,
        summary: [
          { label: tr('افتتاحي', 'Opening'), value: money(d.openingCash) },
          { label: tr('إجمالي الوارد', 'Total inflow'), value: money(d.totalInflow) },
          { label: tr('إجمالي الصادر', 'Total outflow'), value: money(d.totalOutflow) },
          { label: tr('ختامي', 'Closing'), value: money(d.closingCash) },
        ],
        columns: [{ header: tr('المصدر', 'Source') }, { header: tr('وارد', 'Inflow'), align: 'end' }, { header: tr('صادر', 'Outflow'), align: 'end' }, { header: tr('الصافي', 'Net'), align: 'end' }],
        rows: d.lines.map((r) => [r.source, money(r.inflow), money(r.outflow), money(r.net)]),
      },
      printCompany,
      lang,
    );
  }

  function printVatDeclaration() {
    if (!vat.data) return;
    const d = vat.data;
    printReportDocument(
      {
        title: tr('إقرار ضريبة القيمة المضافة', 'VAT declaration'),
        subtitle: `${d.from} → ${d.to}`,
        summary: [{ label: tr('صافي الضريبة', 'Net VAT'), value: money(d.netVat) }],
        columns: [
          { header: tr('البند', 'Item') },
          { header: tr('المبلغ', 'Amount'), align: 'end' },
        ],
        rows: [
          [tr('ضريبة المخرجات', 'Output VAT'), money(d.outputVat)],
          [tr('ضريبة المدخلات', 'Input VAT'), money(d.inputVat)],
          [tr('صافي الضريبة', 'Net VAT'), money(d.netVat)],
        ],
      },
      printCompany,
      lang,
    );
  }

  function printAging() {
    const report = tab === 'agingc' ? agingC.data : agingS.data;
    if (!report) return;
    printReportDocument(
      {
        title: tab === 'agingc' ? tr('أعمار ديون العملاء', 'Customer aging') : tr('أعمار ديون الموردين', 'Supplier aging'),
        subtitle: `${tr('كما في', 'As of')} ${report.asOf}`,
        summary: [
          { label: tr('الإجمالي', 'Total'), value: money(report.totals.total) },
          { label: tr('دفعات مقدمة', 'Unapplied'), value: money(report.totals.unappliedCredit) },
        ],
        columns: [
          { header: tr('الكود', 'Code') },
          { header: tr('الاسم', 'Name') },
          { header: tr('غير مستحق', 'Current'), align: 'end' },
          { header: '1–30', align: 'end' },
          { header: '31–60', align: 'end' },
          { header: '61–90', align: 'end' },
          { header: '>90', align: 'end' },
          { header: tr('الإجمالي', 'Total'), align: 'end' },
        ],
        rows: report.rows.map((r) => [
          r.code,
          lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr,
          money(r.current),
          money(r.days1to30),
          money(r.days31to60),
          money(r.days61to90),
          money(r.over90),
          money(r.total),
        ]),
      },
      printCompany,
      lang,
    );
  }

  function printProfitability() {
    if (!profit.data) return;
    const d = profit.data;
    printReportDocument(
      {
        title: tr('تقرير الربحية', 'Profitability report'),
        subtitle: `${d.from} → ${d.to}`,
        summary: [
          { label: tr('الإيراد', 'Revenue'), value: money(d.totals.revenue) },
          { label: tr('التكلفة', 'Cost'), value: money(d.totals.cost) },
          { label: tr('الربح', 'Profit'), value: money(d.totals.profit) },
          { label: tr('الهامش %', 'Margin %'), value: `${d.totals.marginPercent}%` },
        ],
        columns: [
          { header: tr('الكود', 'Code') },
          { header: tr('الاسم', 'Name') },
          { header: tr('الكمية', 'Qty'), align: 'end' },
          { header: tr('الإيراد', 'Revenue'), align: 'end' },
          { header: tr('التكلفة', 'Cost'), align: 'end' },
          { header: tr('الربح', 'Profit'), align: 'end' },
          { header: tr('الهامش %', 'Margin %'), align: 'end' },
        ],
        rows: d.rows.map((r) => [
          r.code || '—',
          lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr,
          qty(r.quantity),
          money(r.revenue),
          money(r.cost),
          money(r.profit),
          `${r.marginPercent}%`,
        ]),
      },
      printCompany,
      lang,
    );
  }

  function printInventory() {
    if (invView === 'valuation' && valuation.data) {
      printReportDocument(
        {
          title: tr('تقييم المخزون', 'Stock valuation'),
          subtitle: valuation.data.method === 'FIFO' ? 'FIFO' : tr('متوسط مرجح', 'Weighted average'),
          summary: [{ label: tr('إجمالي القيمة', 'Total value'), value: money(valuation.data.totalValue) }],
          columns: [
            { header: tr('المخزن', 'Warehouse') },
            { header: tr('الكود', 'Code') },
            { header: tr('الصنف', 'Product') },
            { header: tr('الكمية', 'Quantity'), align: 'end' },
            { header: tr('متوسط التكلفة', 'Avg cost'), align: 'end' },
            { header: tr('القيمة', 'Value'), align: 'end' },
          ],
          rows: valuation.data.rows.map((r) => [
            lang === 'ar' ? r.warehouseNameAr : r.warehouseNameEn || r.warehouseNameAr,
            r.productCode,
            lang === 'ar' ? r.productNameAr : r.productNameEn || r.productNameAr,
            qty(r.quantity),
            money(r.avgCost),
            money(r.value),
          ]),
        },
        printCompany,
        lang,
      );
      return;
    }
    if (invView === 'low' && lowStock.data) {
      printReportDocument(
        {
          title: tr('أصناف تحت حد الطلب', 'Low stock'),
          columns: [
            { header: tr('الكود', 'Code') },
            { header: tr('الصنف', 'Product') },
            { header: tr('المتاح', 'On hand'), align: 'end' },
            { header: tr('حد الطلب', 'Reorder level'), align: 'end' },
            { header: tr('العجز', 'Shortfall'), align: 'end' },
          ],
          rows: lowStock.data.map((r) => [
            r.code,
            lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr,
            qty(r.onHand),
            qty(r.reorderLevel),
            qty(r.shortfall),
          ]),
        },
        printCompany,
        lang,
      );
      return;
    }
    if (invView === 'over' && overstock.data) {
      printReportDocument(
        {
          title: tr('أصناف فوق الحد الأقصى', 'Overstock'),
          columns: [
            { header: tr('الكود', 'Code') },
            { header: tr('الصنف', 'Product') },
            { header: tr('المتاح', 'On hand'), align: 'end' },
            { header: tr('الحد الأقصى', 'Maximum'), align: 'end' },
            { header: tr('الزيادة', 'Excess'), align: 'end' },
            { header: tr('قيمة الزيادة', 'Excess value'), align: 'end' },
          ],
          rows: overstock.data.map((r) => [
            r.code,
            lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr,
            qty(r.onHand),
            qty(r.maxLevel),
            qty(r.excess),
            money(r.excessValue),
          ]),
        },
        printCompany,
        lang,
      );
      return;
    }
    if (invView === 'slow' && slow.data) {
      printReportDocument(
        {
          title: tr('أصناف راكدة', 'Slow-moving products'),
          subtitle: `${slow.data.days} ${tr('يوم', 'days')}`,
          columns: [
            { header: tr('الكود', 'Code') },
            { header: tr('الصنف', 'Product') },
            { header: tr('الكمية', 'Quantity'), align: 'end' },
            { header: tr('القيمة', 'Value'), align: 'end' },
            { header: tr('آخر بيع', 'Last sale') },
          ],
          rows: slow.data.rows.map((r) => [
            r.code,
            lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr,
            qty(r.quantity),
            money(r.value),
            r.lastSaleDate ?? '—',
          ]),
        },
        printCompany,
        lang,
      );
    }
  }

  function printTrade() {
    if (!trade.data) return;
    const data = trade.data;
    const rows = data.rows;
    const subtitle = `${tr('من', 'From')} ${data.from} ${tr('إلى', 'To')} ${data.to}`;
    const name = (r: Record<string, unknown>) => (lang === 'ar' ? String(r.nameAr ?? '') : String(r.nameEn ?? r.nameAr ?? ''));
    let title = tr('تقارير الحركة', 'Trade reports');
    let columns: { header: string; align?: 'start' | 'end' }[] = [];
    let tableRows: (string | number)[][] = [];
    let summary: { label: string; value: string }[] = [];

    switch (tradeView) {
      case 'sales-product':
        title = tr('المبيعات حسب الصنف', 'Sales by product');
        columns = [
          { header: tr('الكود', 'Code') },
          { header: tr('الصنف', 'Product') },
          { header: tr('مباع', 'Sold'), align: 'end' },
          { header: tr('مرتجع', 'Returned'), align: 'end' },
          { header: tr('صافي الكمية', 'Net qty'), align: 'end' },
          { header: tr('صافي المبيعات', 'Net sales'), align: 'end' },
          { header: tr('الربح', 'Profit'), align: 'end' },
        ];
        tableRows = rows.map((r) => [String(r.code ?? ''), name(r), qty(r.soldQty), qty(r.returnedQty), qty(r.netQty), money(r.netSales), money(r.profit)]);
        summary = [
          { label: tr('صافي المبيعات', 'Net sales'), value: money(sumOf(rows, 'netSales')) },
          { label: tr('الربح', 'Profit'), value: money(sumOf(rows, 'profit')) },
        ];
        break;
      case 'sales-customer':
        title = tr('المبيعات حسب العميل', 'Sales by customer');
        columns = [
          { header: tr('الكود', 'Code') },
          { header: tr('العميل', 'Customer') },
          { header: tr('المنطقة', 'Area') },
          { header: tr('فواتير', 'Invoices'), align: 'end' },
          { header: tr('صافي المبيعات', 'Net sales'), align: 'end' },
          { header: tr('الضريبة', 'VAT'), align: 'end' },
          { header: tr('الإجمالي', 'Total'), align: 'end' },
          { header: tr('الربح', 'Profit'), align: 'end' },
        ];
        tableRows = rows.map((r) => [
          String(r.code ?? ''),
          name(r),
          lang === 'ar' ? String(r.areaNameAr ?? '') : String(r.areaNameEn ?? r.areaNameAr ?? ''),
          num(r.invoiceCount),
          money(r.netSales),
          money(r.vat),
          money(r.total),
          money(r.profit),
        ]);
        summary = [
          { label: tr('الإجمالي', 'Total'), value: money(sumOf(rows, 'total')) },
          { label: tr('الربح', 'Profit'), value: money(sumOf(rows, 'profit')) },
        ];
        break;
      case 'sales-area':
        title = tr('المبيعات حسب المنطقة', 'Sales by area');
        columns = [
          { header: tr('المنطقة', 'Area') },
          { header: tr('فواتير', 'Invoices'), align: 'end' },
          { header: tr('صافي المبيعات', 'Net sales'), align: 'end' },
          { header: tr('الضريبة', 'VAT'), align: 'end' },
          { header: tr('الإجمالي', 'Total'), align: 'end' },
          { header: tr('الربح', 'Profit'), align: 'end' },
        ];
        tableRows = rows.map((r) => [name(r), num(r.invoiceCount), money(r.netSales), money(r.vat), money(r.total), money(r.profit)]);
        summary = [
          { label: tr('الإجمالي', 'Total'), value: money(sumOf(rows, 'total')) },
          { label: tr('الربح', 'Profit'), value: money(sumOf(rows, 'profit')) },
        ];
        break;
      case 'matrix':
        title = matrixMode === 'product_area' ? tr('مصفوفة الصنف × المنطقة', 'Product × area matrix') : tr('مصفوفة الصنف × العميل', 'Product × customer matrix');
        columns = [
          { header: tr('الصنف', 'Product') },
          { header: matrixMode === 'product_area' ? tr('المنطقة', 'Area') : tr('العميل', 'Customer') },
          { header: tr('الكمية', 'Quantity'), align: 'end' },
          { header: tr('صافي المبيعات', 'Net sales'), align: 'end' },
          { header: tr('الربح', 'Profit'), align: 'end' },
        ];
        tableRows = rows.map((r) => [
          lang === 'ar' ? String(r.productNameAr ?? '') : String(r.productNameEn ?? r.productNameAr ?? ''),
          lang === 'ar' ? String(r.dimNameAr ?? '') : String(r.dimNameEn ?? r.dimNameAr ?? ''),
          qty(r.qty),
          money(r.netSales),
          money(r.profit),
        ]);
        summary = [
          { label: tr('صافي المبيعات', 'Net sales'), value: money(sumOf(rows, 'netSales')) },
          { label: tr('الربح', 'Profit'), value: money(sumOf(rows, 'profit')) },
        ];
        break;
      case 'purchase-product':
        title = tr('المشتريات حسب الصنف', 'Purchases by product');
        columns = [
          { header: tr('الكود', 'Code') },
          { header: tr('الصنف', 'Product') },
          { header: tr('مشترى', 'Purchased'), align: 'end' },
          { header: tr('مرتجع', 'Returned'), align: 'end' },
          { header: tr('صافي الكمية', 'Net qty'), align: 'end' },
          { header: tr('صافي القيمة', 'Net amount'), align: 'end' },
        ];
        tableRows = rows.map((r) => [String(r.code ?? ''), name(r), qty(r.purchasedQty), qty(r.returnedQty), qty(r.netQty), money(r.netAmount)]);
        summary = [{ label: tr('صافي المشتريات', 'Net purchases'), value: money(sumOf(rows, 'netAmount')) }];
        break;
      case 'purchase-supplier':
        title = tr('المشتريات حسب المورد', 'Purchases by supplier');
        columns = [
          { header: tr('الكود', 'Code') },
          { header: tr('المورد', 'Supplier') },
          { header: tr('فواتير', 'Invoices'), align: 'end' },
          { header: tr('الصافي', 'Subtotal'), align: 'end' },
          { header: tr('الضريبة', 'VAT'), align: 'end' },
          { header: tr('الشحن', 'Shipping'), align: 'end' },
          { header: tr('الإجمالي', 'Total'), align: 'end' },
        ];
        tableRows = rows.map((r) => [String(r.code ?? ''), name(r), num(r.invoiceCount), money(r.subtotal), money(r.vat), money(r.shipping), money(r.total)]);
        summary = [{ label: tr('الإجمالي', 'Total'), value: money(sumOf(rows, 'total')) }];
        break;
    }

    printReportDocument({ title, subtitle, summary, columns, rows: tableRows }, printCompany, lang);
  }

  const rowName = (r: Record<string, unknown>) => (lang === 'ar' ? String(r.nameAr ?? '') : String(r.nameEn ?? r.nameAr ?? ''));
  const tradeColumns: Column<Record<string, unknown>>[] = (() => {
    switch (tradeView) {
      case 'sales-product':
        return [
          { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{String(r.code ?? '')}</span> },
          { key: 'name', header: tr('الصنف', 'Product'), render: (r) => rowName(r) },
          { key: 'sold', header: tr('مباع', 'Sold'), align: 'end', render: (r) => <Qty value={String(r.soldQty ?? '0')} /> },
          { key: 'ret', header: tr('مرتجع', 'Returned'), align: 'end', render: (r) => <Qty value={String(r.returnedQty ?? '0')} /> },
          { key: 'netQty', header: tr('صافي الكمية', 'Net qty'), align: 'end', render: (r) => <Qty value={String(r.netQty ?? '0')} /> },
          { key: 'netSales', header: tr('صافي المبيعات', 'Net sales'), align: 'end', render: (r) => <Money value={String(r.netSales ?? '0')} /> },
          { key: 'profit', header: tr('الربح', 'Profit'), align: 'end', render: (r) => <Money value={String(r.profit ?? '0')} bold /> },
        ];
      case 'sales-customer':
        return [
          { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{String(r.code ?? '')}</span> },
          { key: 'name', header: tr('العميل', 'Customer'), render: (r) => rowName(r) },
          { key: 'area', header: tr('المنطقة', 'Area'), render: (r) => (lang === 'ar' ? String(r.areaNameAr ?? '—') : String(r.areaNameEn ?? r.areaNameAr ?? '—')) },
          { key: 'inv', header: tr('فواتير', 'Invoices'), align: 'end', render: (r) => num(r.invoiceCount) },
          { key: 'netSales', header: tr('صافي المبيعات', 'Net sales'), align: 'end', render: (r) => <Money value={String(r.netSales ?? '0')} /> },
          { key: 'vat', header: tr('الضريبة', 'VAT'), align: 'end', render: (r) => <Money value={String(r.vat ?? '0')} /> },
          { key: 'total', header: tr('الإجمالي', 'Total'), align: 'end', render: (r) => <Money value={String(r.total ?? '0')} bold /> },
          { key: 'profit', header: tr('الربح', 'Profit'), align: 'end', render: (r) => <Money value={String(r.profit ?? '0')} /> },
        ];
      case 'sales-area':
        return [
          { key: 'name', header: tr('المنطقة', 'Area'), render: (r) => rowName(r) },
          { key: 'inv', header: tr('فواتير', 'Invoices'), align: 'end', render: (r) => num(r.invoiceCount) },
          { key: 'netSales', header: tr('صافي المبيعات', 'Net sales'), align: 'end', render: (r) => <Money value={String(r.netSales ?? '0')} /> },
          { key: 'vat', header: tr('الضريبة', 'VAT'), align: 'end', render: (r) => <Money value={String(r.vat ?? '0')} /> },
          { key: 'total', header: tr('الإجمالي', 'Total'), align: 'end', render: (r) => <Money value={String(r.total ?? '0')} bold /> },
          { key: 'profit', header: tr('الربح', 'Profit'), align: 'end', render: (r) => <Money value={String(r.profit ?? '0')} /> },
        ];
      case 'matrix':
        return [
          { key: 'product', header: tr('الصنف', 'Product'), render: (r) => (lang === 'ar' ? String(r.productNameAr ?? '') : String(r.productNameEn ?? r.productNameAr ?? '')) },
          { key: 'dim', header: matrixMode === 'product_area' ? tr('المنطقة', 'Area') : tr('العميل', 'Customer'), render: (r) => (lang === 'ar' ? String(r.dimNameAr ?? '') : String(r.dimNameEn ?? r.dimNameAr ?? '')) },
          { key: 'qty', header: tr('الكمية', 'Quantity'), align: 'end', render: (r) => <Qty value={String(r.qty ?? '0')} /> },
          { key: 'netSales', header: tr('صافي المبيعات', 'Net sales'), align: 'end', render: (r) => <Money value={String(r.netSales ?? '0')} /> },
          { key: 'profit', header: tr('الربح', 'Profit'), align: 'end', render: (r) => <Money value={String(r.profit ?? '0')} bold /> },
        ];
      case 'purchase-product':
        return [
          { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{String(r.code ?? '')}</span> },
          { key: 'name', header: tr('الصنف', 'Product'), render: (r) => rowName(r) },
          { key: 'purchased', header: tr('مشترى', 'Purchased'), align: 'end', render: (r) => <Qty value={String(r.purchasedQty ?? '0')} /> },
          { key: 'ret', header: tr('مرتجع', 'Returned'), align: 'end', render: (r) => <Qty value={String(r.returnedQty ?? '0')} /> },
          { key: 'netQty', header: tr('صافي الكمية', 'Net qty'), align: 'end', render: (r) => <Qty value={String(r.netQty ?? '0')} /> },
          { key: 'net', header: tr('صافي القيمة', 'Net amount'), align: 'end', render: (r) => <Money value={String(r.netAmount ?? '0')} bold /> },
        ];
      case 'purchase-supplier':
        return [
          { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{String(r.code ?? '')}</span> },
          { key: 'name', header: tr('المورد', 'Supplier'), render: (r) => rowName(r) },
          { key: 'inv', header: tr('فواتير', 'Invoices'), align: 'end', render: (r) => num(r.invoiceCount) },
          { key: 'sub', header: tr('الصافي', 'Subtotal'), align: 'end', render: (r) => <Money value={String(r.subtotal ?? '0')} /> },
          { key: 'vat', header: tr('الضريبة', 'VAT'), align: 'end', render: (r) => <Money value={String(r.vat ?? '0')} /> },
          { key: 'ship', header: tr('الشحن', 'Shipping'), align: 'end', render: (r) => <Money value={String(r.shipping ?? '0')} /> },
          { key: 'total', header: tr('الإجمالي', 'Total'), align: 'end', render: (r) => <Money value={String(r.total ?? '0')} bold /> },
        ];
      default:
        return [];
    }
  })();

  const StatementTable = ({ title, rows, total, totalLabel }: { title: string; rows: Row[]; total: string; totalLabel: string }) => (
    <Card>
      <CardHead title={title} />
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.code}
        columns={[
          { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code}</span> },
          { key: 'name', header: tr('الحساب', 'Account'), render: (r) => nameOf(r) },
          { key: 'amt', header: tr('المبلغ', 'Amount'), align: 'end', render: (r) => <Money value={r.amount} /> },
        ]}
        empty={<EmptyState title={tr('لا توجد بيانات', 'No data')} />}
        footer={
          <tr>
            <td colSpan={2} style={{ fontWeight: 700 }}>{totalLabel}</td>
            <td style={{ textAlign: 'end', fontWeight: 700 }}><Money value={total} bold /></td>
          </tr>
        }
      />
    </Card>
  );

  return (
    <>
      <PageHeader title={tr('التقارير', 'Reports')} sub={tr('القوائم المالية وأعمار الديون والربحية', 'Financial statements, aging and profitability')} />
      <div style={{ marginBottom: 16 }}>
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: 'income', label: tr('قائمة الدخل', 'Income statement') },
          { id: 'balance', label: tr('الميزانية', 'Balance sheet') },
          { id: 'cashflow', label: tr('التدفقات', 'Cash flow') },
          { id: 'vat', label: tr('ضريبة القيمة المضافة', 'VAT') },
          { id: 'agingc', label: tr('أعمار العملاء', 'Customer aging') },
          { id: 'agings', label: tr('أعمار الموردين', 'Supplier aging') },
          { id: 'profit', label: tr('الربحية', 'Profitability') },
          { id: 'trade', label: tr('حركة المبيعات والمشتريات', 'Sales & purchases') },
          { id: 'inventory', label: tr('المخزون', 'Inventory') },
          { id: 'export', label: tr('تصدير', 'Export') },
        ]} />
      </div>

      {(tab === 'income' || tab === 'cashflow' || tab === 'vat') ? (
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Button variant="ghost" icon="printer" onClick={tab === 'income' ? printIncomeStatement : tab === 'vat' ? printVatDeclaration : printCashFlow} disabled={tab === 'income' ? !income.data : tab === 'vat' ? !vat.data : !cashflow.data}>
            {tr('طباعة', 'Print')}
          </Button>
        </div>
      ) : null}
      {(tab === 'balance' || tab === 'agingc' || tab === 'agings') ? (
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Button variant="ghost" icon="printer" onClick={tab === 'balance' ? printBalanceSheet : printAging} disabled={tab === 'balance' ? !balance.data : !(tab === 'agingc' ? agingC.data : agingS.data)}>
            {tr('طباعة', 'Print')}
          </Button>
        </div>
      ) : null}
      {tab === 'profit' ? (
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <Select value={dimension} onChange={(e) => setDimension(e.target.value as 'product' | 'customer' | 'area')} style={{ width: 'auto', minWidth: 150 }}>
            <option value="product">{tr('حسب الصنف', 'By product')}</option>
            <option value="customer">{tr('حسب العميل', 'By customer')}</option>
            <option value="area">{tr('حسب المنطقة', 'By area')}</option>
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Button variant="ghost" icon="printer" onClick={printProfitability} disabled={!profit.data}>{tr('طباعة', 'Print')}</Button>
        </div>
      ) : null}
      {tab === 'trade' ? (
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <Select value={tradeView} onChange={(e) => setTradeView(e.target.value as TradeView)} style={{ width: 'auto', minWidth: 220 }}>
            <option value="sales-product">{tr('المبيعات حسب الصنف', 'Sales by product')}</option>
            <option value="sales-customer">{tr('المبيعات حسب العميل', 'Sales by customer')}</option>
            <option value="sales-area">{tr('المبيعات حسب المنطقة', 'Sales by area')}</option>
            <option value="matrix">{tr('مصفوفة الصنف × المنطقة/العميل', 'Product × area/customer matrix')}</option>
            <option value="purchase-product">{tr('المشتريات حسب الصنف', 'Purchases by product')}</option>
            <option value="purchase-supplier">{tr('المشتريات حسب المورد', 'Purchases by supplier')}</option>
          </Select>
          {tradeView === 'matrix' ? (
            <Select value={matrixMode} onChange={(e) => setMatrixMode(e.target.value as 'product_area' | 'product_customer')} style={{ width: 'auto', minWidth: 180 }}>
              <option value="product_area">{tr('حسب المنطقة', 'By area')}</option>
              <option value="product_customer">{tr('حسب العميل', 'By customer')}</option>
            </Select>
          ) : null}
          {(tradeView === 'sales-product' || tradeView === 'purchase-product') ? (
            <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} style={{ width: 'auto', minWidth: 170 }}>
              <option value="">{tr('كل المخازن', 'All warehouses')}</option>
              {warehouses.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          ) : null}
          {tradeView === 'sales-product' ? (
            <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)} style={{ width: 'auto', minWidth: 170 }}>
              <option value="">{tr('كل العملاء', 'All customers')}</option>
              {customers.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          ) : null}
          {tradeView === 'sales-customer' ? (
            <>
              <Select value={areaId} onChange={(e) => setAreaId(e.target.value)} style={{ width: 'auto', minWidth: 170 }}>
                <option value="">{tr('كل المناطق', 'All areas')}</option>
                {areas.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
              <Select value={routeId} onChange={(e) => setRouteId(e.target.value)} style={{ width: 'auto', minWidth: 170 }}>
                <option value="">{tr('كل المسارات', 'All routes')}</option>
                {routes.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </>
          ) : null}
          {tradeView === 'purchase-product' ? (
            <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} style={{ width: 'auto', minWidth: 170 }}>
              <option value="">{tr('كل الموردين', 'All suppliers')}</option>
              {suppliers.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          ) : null}
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Button variant="ghost" icon="printer" onClick={printTrade} disabled={!trade.data}>{tr('طباعة', 'Print')}</Button>
        </div>
      ) : null}

      {tab === 'income' ? (
        income.loading && !income.data ? <Loading /> : income.error ? <ErrorNote error={income.error} /> : income.data ? (
          <>
            <StatementTable title={tr('الإيرادات', 'Revenue')} rows={income.data.revenue} total={income.data.totalRevenue} totalLabel={tr('إجمالي الإيرادات', 'Total revenue')} />
            <div className="mt-16" />
            <StatementTable title={tr('تكلفة البضاعة المباعة', 'Cost of goods sold')} rows={income.data.costOfGoodsSold} total={income.data.totalCostOfGoodsSold} totalLabel={tr('إجمالي التكلفة', 'Total COGS')} />
            <Card className="mt-16">
              <div className="summary-strip">
                <div className="summary-cell"><div className="label">{tr('إجمالي الربح', 'Gross profit')}</div><div className="value"><Money value={income.data.grossProfit} bold /></div></div>
                <div className="summary-cell"><div className="label">{tr('مصاريف تشغيلية', 'Operating expenses')}</div><div className="value"><Money value={income.data.totalOperatingExpenses} /></div></div>
                <div className="summary-cell"><div className="label">{tr('صافي الربح', 'Net profit')}</div><div className="value"><Money value={income.data.netProfit} bold /></div></div>
              </div>
            </Card>
            <div className="mt-16" />
            <StatementTable title={tr('المصاريف التشغيلية', 'Operating expenses')} rows={income.data.operatingExpenses} total={income.data.totalOperatingExpenses} totalLabel={tr('إجمالي المصاريف', 'Total expenses')} />
          </>
        ) : null
      ) : null}

      {tab === 'balance' ? (
        balance.loading && !balance.data ? <Loading /> : balance.error ? <ErrorNote error={balance.error} /> : balance.data ? (
          <>
            <StatementTable title={tr('الأصول', 'Assets')} rows={balance.data.assets} total={balance.data.totalAssets} totalLabel={tr('إجمالي الأصول', 'Total assets')} />
            <div className="mt-16" />
            <StatementTable title={tr('الالتزامات', 'Liabilities')} rows={balance.data.liabilities} total={balance.data.totalLiabilities} totalLabel={tr('إجمالي الالتزامات', 'Total liabilities')} />
            <div className="mt-16" />
            <StatementTable title={tr('حقوق الملكية', 'Equity')} rows={balance.data.equity} total={balance.data.totalEquity} totalLabel={tr('إجمالي حقوق الملكية', 'Total equity')} />
            <Card className="mt-16">
              <div className="summary-strip">
                <div className="summary-cell"><div className="label">{tr('أرباح current', 'Current earnings')}</div><div className="value"><Money value={balance.data.currentEarnings} /></div></div>
                <div className="summary-cell"><div className="label">{tr('الالتزامات + الملكية', 'Liabilities + equity')}</div><div className="value"><Money value={balance.data.totalLiabilitiesAndEquity} bold /></div></div>
                <div className="summary-cell"><div className="label">{tr('متوازنة', 'Balanced')}</div><div className="value">{balance.data.balanced ? '✓' : '✗'}</div></div>
              </div>
            </Card>
          </>
        ) : null
      ) : null}

      {tab === 'cashflow' ? (
        cashflow.loading && !cashflow.data ? <Loading /> : cashflow.error ? <ErrorNote error={cashflow.error} /> : cashflow.data ? (
          <Card>
            <CardHead title={tr('التدفقات النقدية', 'Cash flow')} sub={`${tr('افتتاحي', 'Opening')}: ${cashflow.data.openingCash}`} />
            <DataTable<{ source: string; inflow: string; outflow: string; net: string }>
              rows={cashflow.data.lines}
              rowKey={(r) => r.source}
              columns={[
                { key: 'source', header: tr('المصدر', 'Source'), render: (r) => r.source },
                { key: 'in', header: tr('وارد', 'Inflow'), align: 'end', render: (r) => <Money value={r.inflow} /> },
                { key: 'out', header: tr('صادر', 'Outflow'), align: 'end', render: (r) => <Money value={r.outflow} /> },
                { key: 'net', header: tr('الصافي', 'Net'), align: 'end', render: (r) => <Money value={r.net} bold /> },
              ]}
              empty={<EmptyState title={tr('لا توجد حركات', 'No movements')} />}
            />
            {cashflow.data.closingCash !== undefined ? (
              <div className="mt-16"><Badge tone="info">{tr('ختامي', 'Closing')}: <Money value={cashflow.data.closingCash} bold /></Badge></div>
            ) : null}
          </Card>
        ) : null
      ) : null}

      {tab === 'vat' ? (
        vat.loading && !vat.data ? <Loading /> : vat.error ? <ErrorNote error={vat.error} /> : vat.data ? (
          <Card>
            <CardHead title={tr('إقرار ضريبة القيمة المضافة', 'VAT declaration')} sub={`${vat.data.from} → ${vat.data.to}`} />
            <div className="summary-strip">
              <div className="summary-cell"><div className="label">{tr('ضريبة المخرجات', 'Output VAT')}</div><div className="value"><Money value={vat.data.outputVat} bold /></div></div>
              <div className="summary-cell"><div className="label">{tr('ضريبة المدخلات', 'Input VAT')}</div><div className="value"><Money value={vat.data.inputVat} /></div></div>
              <div className="summary-cell"><div className="label">{tr('صافي الضريبة', 'Net VAT')}</div><div className="value"><Money value={vat.data.netVat} bold /></div></div>
            </div>
            <div className="hint" style={{ padding: '12px 16px 16px' }}>
              {tr('تُطرح مرتجعات المبيعات من المخرجات ومرتجعات المشتريات من المدخلات. القيمة السالبة تعني ضريبة قابلة للاسترداد.', 'Sales returns reduce output VAT and purchase returns reduce input VAT. A negative net means recoverable VAT.')}
            </div>
          </Card>
        ) : null
      ) : null}

      {(tab === 'agingc' || tab === 'agings') ? (
        (tab === 'agingc' ? agingC : agingS).loading && !(tab === 'agingc' ? agingC.data : agingS.data) ? <Loading /> :
        (tab === 'agingc' ? agingC.error : agingS.error) ? <ErrorNote error={tab === 'agingc' ? agingC.error : agingS.error} /> :
        (tab === 'agingc' ? agingC.data : agingS.data) ? (
          <Card>
            <DataTable<AgingRow>
              rows={(tab === 'agingc' ? agingC.data! : agingS.data!).rows}
              rowKey={(r) => r.id}
              columns={[
                { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code}</span> },
                { key: 'name', header: tr('الاسم', 'Name'), render: (r) => (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) },
                { key: 'cur', header: tr('غير مستحق', 'Current'), align: 'end', render: (r) => <Money value={r.current} /> },
                { key: 'd30', header: tr('1–30', '1–30'), align: 'end', render: (r) => <Money value={r.days1to30} /> },
                { key: 'd60', header: tr('31–60', '31–60'), align: 'end', render: (r) => <Money value={r.days31to60} /> },
                { key: 'd90', header: tr('61–90', '61–90'), align: 'end', render: (r) => <Money value={r.days61to90} /> },
                { key: 'over', header: tr('>90', '>90'), align: 'end', render: (r) => <Money value={r.over90} /> },
                { key: 'tot', header: tr('الإجمالي', 'Total'), align: 'end', render: (r) => <Money value={r.total} bold /> },
              ]}
              empty={<EmptyState title={tr('لا توجد بيانات', 'No data')} />}
            />
            <div className="mt-16">
              <SummaryStrip
                items={[
                  { label: tr('الإجمالي', 'Total'), value: <Money value={(tab === 'agingc' ? agingC.data! : agingS.data!).totals.total} bold /> },
                  { label: tr('دفعات مقدمة', 'Unapplied'), value: <Money value={(tab === 'agingc' ? agingC.data! : agingS.data!).totals.unappliedCredit} /> },
                ]}
              />
            </div>
          </Card>
        ) : null
      ) : null}

      {tab === 'profit' ? (
        profit.loading && !profit.data ? <Loading /> : profit.error ? <ErrorNote error={profit.error} /> : profit.data ? (
          <Card>
            <CardHead title={tr('الربحية', 'Profitability')} sub={`${profit.data.from} → ${profit.data.to}`} />
            <DataTable<ProfitRow>
              rows={profit.data.rows}
              rowKey={(r) => r.key}
              columns={[
                { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code || '—'}</span> },
                { key: 'name', header: tr('الاسم', 'Name'), render: (r) => (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) },
                { key: 'qty', header: tr('الكمية', 'Qty'), align: 'end', render: (r) => <Qty value={r.quantity} /> },
                { key: 'rev', header: tr('الإيراد', 'Revenue'), align: 'end', render: (r) => <Money value={r.revenue} /> },
                { key: 'cost', header: tr('التكلفة', 'Cost'), align: 'end', render: (r) => <Money value={r.cost} /> },
                { key: 'profit', header: tr('الربح', 'Profit'), align: 'end', render: (r) => <Money value={r.profit} bold /> },
                { key: 'margin', header: tr('الهامش %', 'Margin %'), align: 'end', render: (r) => `${r.marginPercent}%` },
                { key: 'inv', header: tr('فواتير', 'Invoices'), align: 'end', render: (r) => r.invoices },
              ]}
              empty={<EmptyState title={tr('لا توجد بيانات', 'No data')} />}
              footer={
                <tr>
                  <td colSpan={4} style={{ fontWeight: 700 }}>{tr('الإجمالي', 'Total')}</td>
                  <td style={{ textAlign: 'end', fontWeight: 700 }}><Money value={profit.data.totals.cost} /></td>
                  <td style={{ textAlign: 'end', fontWeight: 700 }}><Money value={profit.data.totals.profit} bold /></td>
                  <td style={{ textAlign: 'end', fontWeight: 700 }}>{profit.data.totals.marginPercent}%</td>
                  <td />
                </tr>
              }
            />
          </Card>
        ) : null
      ) : null}

      {tab === 'trade' ? (
        trade.loading && !trade.data ? <Loading /> : trade.error ? <ErrorNote error={trade.error} /> : trade.data ? (
          <Card>
            <CardHead
              title={
                tradeView === 'sales-product' ? tr('المبيعات حسب الصنف', 'Sales by product')
                  : tradeView === 'sales-customer' ? tr('المبيعات حسب العميل', 'Sales by customer')
                  : tradeView === 'sales-area' ? tr('المبيعات حسب المنطقة', 'Sales by area')
                  : tradeView === 'matrix' ? (matrixMode === 'product_area' ? tr('مصفوفة الصنف × المنطقة', 'Product × area matrix') : tr('مصفوفة الصنف × العميل', 'Product × customer matrix'))
                  : tradeView === 'purchase-product' ? tr('المشتريات حسب الصنف', 'Purchases by product')
                  : tr('المشتريات حسب المورد', 'Purchases by supplier')
              }
              sub={`${trade.data.from} → ${trade.data.to}`}
            />
            {topTradeRows.length > 0 ? (
              <div className="card-body" style={{ paddingBottom: 0 }}>
                <div className="chart-bars" style={{ height: 110 }}>
                  {topTradeRows.map((r, i) => {
                    const value = num(r[tradeMetric]);
                    const rowLabel = String(r.nameAr ?? r.productNameAr ?? r.customerName ?? r.supplierName ?? r.dimNameAr ?? r.code ?? `#${i + 1}`);
                    return (
                      <div className="bar-wrap" key={`${rowLabel}-${i}`} title={`${rowLabel} — ${money(value.toFixed(2))}`}>
                        <div className="bar" style={{ height: `${Math.max(2, (value / maxTrade) * 100)}%` }} />
                        <div className="bar-label" title={rowLabel}>{rowLabel.slice(0, 10)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <DataTable<Record<string, unknown>>
              rows={trade.data.rows}
              rowKey={(r, i) => `${String(r.productId ?? r.customerId ?? r.areaId ?? r.supplierId ?? r.code ?? '')}:${i}`}
              columns={tradeColumns}
              empty={<EmptyState title={tr('لا توجد بيانات في هذه الفترة', 'No data for this period')} />}
            />
            <div className="mt-16">
              <SummaryStrip
                items={[
                  ...(tradeView === 'purchase-product' || tradeView === 'purchase-supplier'
                    ? [{ label: tr('إجمالي المشتريات', 'Total purchases'), value: <Money value={String(sumOf(trade.data.rows, 'netAmount') || sumOf(trade.data.rows, 'total'))} bold /> }]
                    : [
                        { label: tr('صافي المبيعات', 'Net sales'), value: <Money value={String(sumOf(trade.data.rows, 'netSales'))} bold /> },
                        { label: tr('الربح', 'Profit'), value: <Money value={String(sumOf(trade.data.rows, 'profit'))} bold /> },
                      ]),
                ]}
              />
            </div>
          </Card>
        ) : null
      ) : null}

      {tab === 'inventory' ? (
        <>
          <div className="toolbar" style={{ marginBottom: 12 }}>
            <Select value={invView} onChange={(e) => setInvView(e.target.value as 'valuation' | 'low' | 'over' | 'slow')} style={{ width: 'auto', minWidth: 190 }}>
              <option value="valuation">{tr('تقييم المخزون', 'Stock valuation')}</option>
              <option value="low">{tr('أصناف تحت حد الطلب', 'Low stock')}</option>
              <option value="over">{tr('أصناف فوق الحد الأقصى', 'Overstock')}</option>
              <option value="slow">{tr('أصناف راكدة', 'Slow-moving')}</option>
            </Select>
            {invView === 'slow' ? (
              <Input type="number" min="1" max="3650" value={slowDays} onChange={(e) => setSlowDays(e.target.value)} style={{ width: 120 }} dir="ltr" placeholder={tr('عدد الأيام', 'Days')} />
            ) : (
              <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} style={{ width: 'auto', minWidth: 170 }}>
                <option value="">{tr('كل المخازن', 'All warehouses')}</option>
                {warehouses.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            )}
            <Button variant="ghost" icon="printer" onClick={printInventory}>
              {tr('طباعة', 'Print')}
            </Button>
          </div>

          {invView === 'valuation' ? (
            valuation.loading && !valuation.data ? <Loading /> : valuation.error ? <ErrorNote error={valuation.error} /> : valuation.data ? (
              <>
                {valuation.data.glComparison ? (
                  <Card className="mb-16">
                    <div className="summary-strip">
                      <div className="summary-cell"><div className="label">{tr('طريقة التقييم', 'Valuation method')}</div><div className="value">{valuation.data.method === 'FIFO' ? 'FIFO' : tr('متوسط مرجح', 'Weighted average')}</div></div>
                      <div className="summary-cell"><div className="label">{tr('قيمة المخزون (الأصناف)', 'Stock value (items)')}</div><div className="value"><Money value={valuation.data.totalValue} bold /></div></div>
                      <div className="summary-cell"><div className="label">{tr('رصيد حساب المخزون', 'Inventory GL balance')}</div><div className="value"><Money value={valuation.data.glComparison.inventory.glBalance} /></div></div>
                      <div className="summary-cell"><div className="label">{tr('فرق المخزون', 'Inventory difference')}</div><div className="value"><Money value={valuation.data.glComparison.inventory.difference} bold /></div></div>
                      <div className="summary-cell"><div className="label">{tr('فرق مخزون السيارات', 'Vehicle stock difference')}</div><div className="value"><Money value={valuation.data.glComparison.vehicleStock.difference} bold /></div></div>
                    </div>
                  </Card>
                ) : null}
                <Card>
                  <DataTable<ValRow>
                    rows={valuation.data.rows}
                    rowKey={(r) => `${r.warehouseId}:${r.productId}`}
                    columns={[
                      { key: 'wh', header: tr('المخزن', 'Warehouse'), render: (r) => (lang === 'ar' ? r.warehouseNameAr : r.warehouseNameEn || r.warehouseNameAr) },
                      { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{r.productCode}</span> },
                      { key: 'name', header: tr('الصنف', 'Product'), render: (r) => (lang === 'ar' ? r.productNameAr : r.productNameEn || r.productNameAr) },
                      { key: 'qty', header: tr('الكمية', 'Quantity'), align: 'end', render: (r) => <Qty value={r.quantity} /> },
                      { key: 'cost', header: tr('متوسط التكلفة', 'Avg cost'), align: 'end', render: (r) => <Money value={r.avgCost} /> },
                      { key: 'usedCost', header: tr('التكلفة المستخدمة', 'Valuation cost'), align: 'end', render: (r) => <Money value={r.valuationCost} /> },
                      { key: 'val', header: tr('القيمة', 'Value'), align: 'end', render: (r) => <Money value={r.value} bold /> },
                    ]}
                    empty={<EmptyState title={tr('لا يوجد مخزون', 'No stock on hand')} />}
                    footer={
                      <tr>
                        <td colSpan={6} style={{ fontWeight: 700 }}>{tr('الإجمالي', 'Total')}</td>
                        <td style={{ textAlign: 'end', fontWeight: 700 }}><Money value={valuation.data.totalValue} bold /></td>
                      </tr>
                    }
                  />
                </Card>
              </>
            ) : null
          ) : null}

          {invView === 'low' ? (
            lowStock.loading && !lowStock.data ? <Loading /> : lowStock.error ? <ErrorNote error={lowStock.error} /> : lowStock.data ? (
              <Card>
                <DataTable<LowRow>
                  rows={lowStock.data}
                  rowKey={(r) => r.productId}
                  columns={[
                    { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{r.code}</span> },
                    { key: 'name', header: tr('الصنف', 'Product'), render: (r) => (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) },
                    { key: 'on', header: tr('المتاح', 'On hand'), align: 'end', render: (r) => <Qty value={r.onHand} /> },
                    { key: 'lvl', header: tr('حد إعادة الطلب', 'Reorder level'), align: 'end', render: (r) => <Qty value={r.reorderLevel} /> },
                    { key: 'min', header: tr('الحد الأدنى', 'Minimum'), align: 'end', render: (r) => <Qty value={r.minLevel} /> },
                    { key: 'short', header: tr('العجز', 'Shortfall'), align: 'end', render: (r) => <Badge tone="danger"><Qty value={r.shortfall} /></Badge> },
                    { key: 'flag', header: tr('الحالة', 'Status'), render: (r) => (r.belowMin ? <Badge tone="danger">{tr('تحت الحد الأدنى', 'Below minimum')}</Badge> : <Badge tone="warn">{tr('عند حد الطلب', 'At reorder')}</Badge>) },
                  ]}
                  empty={<EmptyState title={tr('لا توجد أصناف تحت حد الطلب', 'No products below their reorder level')} />}
                />
              </Card>
            ) : null
          ) : null}

          {invView === 'over' ? (
            overstock.loading && !overstock.data ? <Loading /> : overstock.error ? <ErrorNote error={overstock.error} /> : overstock.data ? (
              <Card>
                <DataTable<OverRow>
                  rows={overstock.data}
                  rowKey={(r) => r.productId}
                  columns={[
                    { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{r.code}</span> },
                    { key: 'name', header: tr('الصنف', 'Product'), render: (r) => (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) },
                    { key: 'on', header: tr('المتاح', 'On hand'), align: 'end', render: (r) => <Qty value={r.onHand} /> },
                    { key: 'max', header: tr('الحد الأقصى', 'Maximum'), align: 'end', render: (r) => <Qty value={r.maxLevel} /> },
                    { key: 'exc', header: tr('الزيادة', 'Excess'), align: 'end', render: (r) => <Badge tone="warn"><Qty value={r.excess} /></Badge> },
                    { key: 'val', header: tr('قيمة الزيادة', 'Excess value'), align: 'end', render: (r) => <Money value={r.excessValue} /> },
                  ]}
                  empty={<EmptyState title={tr('لا توجد أصناف فوق الحد الأقصى', 'No products above their maximum')} />}
                />
              </Card>
            ) : null
          ) : null}

          {invView === 'slow' ? (
            slow.loading && !slow.data ? <Loading /> : slow.error ? <ErrorNote error={slow.error} /> : slow.data ? (
              <Card>
                <DataTable<SlowRow>
                  rows={slow.data.rows}
                  rowKey={(r) => r.productId}
                  columns={[
                    { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{r.code}</span> },
                    { key: 'name', header: tr('الصنف', 'Product'), render: (r) => (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) },
                    { key: 'qty', header: tr('الكمية', 'Quantity'), align: 'end', render: (r) => <Qty value={r.quantity} /> },
                    { key: 'val', header: tr('القيمة', 'Value'), align: 'end', render: (r) => <Money value={r.value} bold /> },
                    { key: 'last', header: tr('آخر بيع', 'Last sale'), align: 'center', render: (r) => <DateText value={r.lastSaleDate} /> },
                  ]}
                  empty={<EmptyState title={tr('لا توجد أصناف راكدة', 'No slow-moving products')} />}
                />
              </Card>
            ) : null
          ) : null}
        </>
      ) : null}

      {tab === 'export' ? (
        <Card>
          <div className="form-grid" style={{ padding: 16 }}>
            <Field label={tr('التقرير', 'Report')} className="col-6">
              <Select value={exportName} onChange={(e) => setExportName(e.target.value)}>
                {REPORT_NAMES.map((r) => <option key={r.value} value={r.value}>{tr(r.label[0], r.label[1])}</option>)}
              </Select>
            </Field>
            <Field label={tr('الصيغة', 'Format')} className="col-3">
              <Select value={exportFmt} onChange={(e) => setExportFmt(e.target.value as 'xlsx' | 'pdf')}>
                <option value="xlsx">Excel (XLSX)</option>
                <option value="pdf">PDF</option>
              </Select>
            </Field>
            <Field label={tr('اللغة', 'Language')} className="col-3">
              <Select value={exportLang} onChange={(e) => setExportLang(e.target.value as 'ar' | 'en')}>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </Select>
            </Field>
            <Field label={tr('من تاريخ / كما في', 'From / as of')} className="col-4"><Input type="date" dir="ltr" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></Field>
            <Field label={tr('إلى تاريخ', 'To')} className="col-4"><Input type="date" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            <div className="col-4" style={{ display: 'flex', alignItems: 'end' }}>
              <Button icon="download" onClick={() => download(exportUrl(exportName))}>{tr('تصدير', 'Export')}</Button>
            </div>
          </div>
          <div className="hint" style={{ padding: '0 16px 16px' }}>
            {tr('يتم إنشاء التقرير من القيود المرحّلة فقط.', 'Reports are generated from posted journal entries only.')}
            {' ' + tr(' كل من Excel و PDF يدعمان العربية والإنجليزية.', 'Excel and PDF both support Arabic and English.')}
          </div>
        </Card>
      ) : null}
    </>
  );
}

import { dec } from '@erp/accounting-engine';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { hasAllPermissions } from '../../common/guards/permissions.guard';
import { parsePage } from '../../common/utils/pagination';
import { AnomaliesService } from '../anomalies/anomalies.service';
import { DashboardService } from '../reports/dashboard.service';
import { InventoryService } from '../inventory/inventory.service';
import { PartiesService } from '../parties/parties.service';
import { SalesService } from '../sales/sales.service';
import { FinancialAccountsService } from '../treasury/financial-accounts.service';

/**
 * Read-only tools the assistant may call. Every tool runs the same service method the matching REST route uses,
 * with the signed-in user, so permissions, organization isolation, branch and representative scoping all still apply.
 * A tool the user lacks the permission for is refused before it runs.
 */
export interface AssistantDeps {
  accounts: FinancialAccountsService;
  parties: PartiesService;
  dashboard: DashboardService;
  inventory: InventoryService;
  sales: SalesService;
  anomalies: AnomaliesService;
}

export interface AssistantTool {
  name: string;
  description: string;
  permission: string;
  parameters: { type: 'OBJECT'; properties: Record<string, { type: 'STRING' | 'INTEGER'; description: string }> };
  run(args: Record<string, unknown>, user: AuthUser, deps: AssistantDeps): Promise<unknown>;
}

const limitOf = (args: Record<string, unknown>, fallback = 10) => Math.min(20, Math.max(1, Number(args.limit) || fallback));
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : undefined);
const dateStr = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const LIMIT = { type: 'INTEGER' as const, description: 'Maximum rows to return (1-20, default 10).' };

export const ASSISTANT_TOOLS: AssistantTool[] = [
  {
    name: 'cash_and_bank_balances',
    description: 'Current balance of every cash box (الخزائن) and bank account (البنوك), with the total. Use for "how much cash do we have".',
    permission: 'treasury:view',
    parameters: { type: 'OBJECT', properties: {} },
    async run(_args, user, { accounts }) {
      const rows = await accounts.list(user);
      const total = rows.reduce((t, r) => t.plus(dec(r.balance)), dec('0'));
      return {
        total: total.toFixed(2),
        accounts: rows.map((r) => ({ code: r.code, kind: r.kind, nameAr: r.nameAr, nameEn: r.nameEn, balance: r.balance })),
      };
    },
  },
  {
    name: 'business_summary',
    description: 'Headline figures: sales today and this month, purchases, receivables, payables, inventory value, low-stock count, cheques due, top customers and products.',
    permission: 'reports:view',
    parameters: { type: 'OBJECT', properties: {} },
    async run(_args, user, { dashboard }) {
      const s = await dashboard.summary({ days: 14, branchId: branchScope(user) ?? undefined });
      return {
        sales: s.sales,
        comparison: s.comparison,
        purchasesMonth: s.purchasesMonth,
        cash: s.cash,
        receivables: s.receivables,
        payables: s.payables,
        inventoryValue: s.inventoryValue,
        lowStockProducts: s.lowStockProducts,
        chequesDueWithin7Days: s.chequesDueWithin7Days,
        topCustomers: (s.topCustomers ?? []).slice(0, 5),
        topProducts: (s.topProducts ?? []).slice(0, 5),
      };
    },
  },
  {
    name: 'review_mistakes',
    description: 'Mistakes and suspicious entries found automatically: sales below cost, high discounts, representative visits without invoices, negative custody or stock, cashbox shortages, duplicates. Use for "are there any errors / what did the reps get wrong".',
    permission: 'reports:view',
    parameters: { type: 'OBJECT', properties: { from: { type: 'STRING', description: 'Start date YYYY-MM-DD (default 7 days ago).' }, to: { type: 'STRING', description: 'End date YYYY-MM-DD (default today).' } } },
    async run(args, user, { anomalies }) {
      const r = await anomalies.review(user, { from: dateStr(args.from), to: dateStr(args.to) });
      return {
        period: `${r.from} to ${r.to}`,
        totals: r.totals,
        byCategory: r.byCategory,
        findings: r.findings.slice(0, 15).map((f) => ({ severity: f.severity, category: f.category, title: f.titleEn, detail: f.detailAr, representative: f.representative, date: f.date, amount: f.amount })),
      };
    },
  },
  {
    name: 'search_customers',
    description: 'Find customers by name, code or phone, with their current balance (what they owe).',
    permission: 'customers:view',
    parameters: { type: 'OBJECT', properties: { q: { type: 'STRING', description: 'Name, code or phone to search for.' }, limit: LIMIT } },
    async run(args, user, { parties }) {
      const res = await parties.listCustomers(parsePage('1', String(limitOf(args))), { q: str(args.q) }, user);
      return {
        total: res.total,
        customers: res.items.map((c: any) => ({ code: c.code, nameAr: c.nameAr, nameEn: c.nameEn, phone: c.phone, balance: c.balance, creditLimit: c.creditLimit?.toString?.() ?? null })),
      };
    },
  },
  {
    name: 'low_stock_items',
    description: 'Products at or below their reorder level, lowest first.',
    permission: 'inventory:view',
    parameters: { type: 'OBJECT', properties: { limit: LIMIT } },
    async run(args, user, { inventory }) {
      const res = await inventory.balances(parsePage('1', String(limitOf(args))), { lowOnly: true }, user);
      return {
        items: res.items.map((b: any) => ({
          product: `${b.product?.code ?? ''} ${b.product?.nameAr ?? ''}`.trim(),
          warehouse: b.warehouse?.code,
          quantity: b.quantity?.toString?.(),
          reorderLevel: b.product?.reorderLevel?.toString?.(),
        })),
      };
    },
  },
  {
    name: 'recent_sales_invoices',
    description: 'Latest sales invoices, newest first, optionally within a date range (YYYY-MM-DD).',
    permission: 'sales:view',
    parameters: {
      type: 'OBJECT',
      properties: { from: { type: 'STRING', description: 'Start date YYYY-MM-DD.' }, to: { type: 'STRING', description: 'End date YYYY-MM-DD.' }, limit: LIMIT },
    },
    async run(args, user, { sales }) {
      const res = await sales.list(parsePage('1', String(limitOf(args))), { from: dateStr(args.from), to: dateStr(args.to) }, user);
      return {
        total: res.total,
        invoices: res.items.map((i: any) => ({
          number: i.number,
          date: i.invoiceDate instanceof Date ? i.invoiceDate.toISOString().slice(0, 10) : i.invoiceDate,
          kind: i.kind,
          status: i.status,
          paymentKind: i.paymentKind,
          total: i.total?.toString?.(),
          customer: i.customer ? `${i.customer.code} ${i.customer.nameAr}` : null,
        })),
      };
    },
  },
];

export function toolsFor(user: AuthUser): AssistantTool[] {
  return ASSISTANT_TOOLS.filter((t) => hasAllPermissions(user, [t.permission]));
}

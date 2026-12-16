'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, IconName } from './Icon';
import { useApp } from './Providers';
import { Breadcrumbs, SearchInput } from './system';
import { useApi, useDebounced, useMe, can } from '@/lib/hooks';
import { initials } from '@/lib/format';
import { ParticleField } from './login/ParticleField';
import { TrovaMark } from './TrovaMark';

interface NavItem {
  href: string;
  ar: string;
  en: string;
  icon: IconName;
  perm?: string;
  exact?: boolean;
}
interface NavGroup {
  ar: string;
  en: string;
  items: NavItem[];
}

const NAV: NavGroup[] = [
  {
    ar: 'الرئيسية',
    en: 'Overview',
    items: [
      { href: '/dashboard', ar: 'لوحة التحكم', en: 'Dashboard', icon: 'dashboard', perm: 'reports:view' },
      { href: '/assistant', ar: 'المساعد الذكي', en: 'AI assistant', icon: 'chart' },
      { href: '/anomalies', ar: 'مراجعة الأخطاء', en: 'Error review', icon: 'alert', perm: 'reports:view' },
    ],
  },
  {
    ar: 'المبيعات',
    en: 'Sales',
    items: [
      { href: '/sales', ar: 'فواتير ومرتجعات البيع', en: 'Sales & returns', icon: 'cart', perm: 'sales:view', exact: true },
      { href: '/pos', ar: 'نقطة البيع (POS)', en: 'Point of sale (POS)', icon: 'cart', perm: 'sales:create' },
      { href: '/sales/orders', ar: 'عروض وأوامر البيع', en: 'Quotes & orders', icon: 'clipboard', perm: 'sales:view' },
      { href: '/ecommerce', ar: 'التجارة الإلكترونية', en: 'E-commerce', icon: 'cart', perm: 'sales:view' },
      { href: '/customers', ar: 'العملاء', en: 'Customers', icon: 'users', perm: 'customers:view' },
      { href: '/contracts', ar: 'العقود والأقساط', en: 'Contracts & installments', icon: 'file', perm: 'contracts:view' },
    ],
  },
  {
    ar: 'خدمة وإدارة العملاء',
    en: 'Customer service & CRM',
    items: [
      { href: '/crm', ar: 'لوحة خدمة العملاء', en: 'Service dashboard', icon: 'dashboard', perm: 'crm:view', exact: true },
      { href: '/crm/tickets', ar: 'الشكاوى وطلبات الخدمة', en: 'Tickets', icon: 'alert', perm: 'crm:view' },
      { href: '/crm/follow-ups', ar: 'المتابعات', en: 'Follow-ups', icon: 'clock', perm: 'crm:view' },
      { href: '/visit-plans', ar: 'خطط زيارات المناديب', en: 'Visit plans', icon: 'route', perm: 'visit_plans:view' },
      { href: '/filters', ar: 'الفلاتر ومواعيد الشمع', en: 'Filters & cartridges', icon: 'layers', perm: 'filters:view' },
      { href: '/crm/opportunities', ar: 'العملاء المحتملون', en: 'Opportunities', icon: 'trending', perm: 'crm:view' },
      { href: '/crm/customers', ar: 'ملف العميل الشامل', en: 'Customer 360', icon: 'id', perm: 'crm:view' },
    ],
  },
  {
    ar: 'المشتريات',
    en: 'Purchasing',
    items: [
      { href: '/purchases', ar: 'فواتير ومرتجعات الشراء', en: 'Purchases & returns', icon: 'truck', perm: 'purchases:view', exact: true },
      { href: '/purchases/orders', ar: 'أوامر الشراء', en: 'Purchase orders', icon: 'clipboard', perm: 'purchases:view' },
      { href: '/ai', ar: 'الذكاء الاصطناعي / OCR', en: 'AI / OCR', icon: 'chart', perm: 'purchases:view' },
      { href: '/suppliers', ar: 'الموردون', en: 'Suppliers', icon: 'building', perm: 'suppliers:view' },
    ],
  },
  {
    ar: 'المخزون',
    en: 'Inventory',
    items: [
      { href: '/products', ar: 'الأصناف', en: 'Products', icon: 'box', perm: 'products:view' },
      { href: '/catalog', ar: 'الوحدات والتصنيفات', en: 'Units & categories', icon: 'package', perm: 'products:view' },
      { href: '/warehouses', ar: 'المخازن', en: 'Warehouses', icon: 'warehouse', perm: 'inventory:view' },
      { href: '/inventory', ar: 'أرصدة وحركة المخزون', en: 'Stock & movements', icon: 'layers', perm: 'inventory:view', exact: true },
      { href: '/inventory/batches', ar: 'الباتشات والصلاحية', en: 'Batches & expiry', icon: 'layers', perm: 'inventory:view' },
      { href: '/inventory/counts', ar: 'الجرد المخزني', en: 'Stock counts', icon: 'clipboard', perm: 'inventory:view' },
    ],
  },
  {
    ar: 'التوزيع والمناديب',
    en: 'Distribution',
    items: [
      { href: '/representatives/monitor', ar: 'متابعة المناديب', en: 'Rep monitoring', icon: 'eye', perm: 'representatives:view' },
      { href: '/representatives', ar: 'المناديب والعهد', en: 'Representatives', icon: 'id', perm: 'representatives:view' },
      { href: '/commission-rules', ar: 'قواعد العمولات', en: 'Commission rules', icon: 'id', perm: 'representatives:view' },
      { href: '/vehicles', ar: 'السيارات والمصروفات', en: 'Vehicles', icon: 'truck', perm: 'vehicles:view' },
      { href: '/routes', ar: 'المناطق وخطوط السير', en: 'Areas & routes', icon: 'route', perm: 'routes:view' },
    ],
  },
  {
    ar: 'الخزينة',
    en: 'Treasury',
    items: [{ href: '/treasury', ar: 'الخزائن والبنوك والشيكات', en: 'Cash, banks & cheques', icon: 'wallet', perm: 'treasury:view' }],
  },
  {
    ar: 'المحاسبة',
    en: 'Accounting',
    items: [
      { href: '/accounting/accounts', ar: 'شجرة الحسابات', en: 'Chart of accounts', icon: 'book', perm: 'accounting:view' },
      { href: '/accounting/journal', ar: 'القيود اليومية', en: 'Journal entries', icon: 'clipboard', perm: 'accounting:view' },
      { href: '/accounting/opening-balances', ar: 'الأرصدة الافتتاحية', en: 'Opening balances', icon: 'clipboard', perm: 'accounting:approve' },
      { href: '/accounting/recurring', ar: 'القيود الدورية', en: 'Recurring journals', icon: 'clipboard', perm: 'accounting:approve' },
      { href: '/accounting/ledger', ar: 'ميزان المراجعة والأستاذ', en: 'Trial balance & ledger', icon: 'chart', perm: 'accounting:view' },
      { href: '/accounting/assets', ar: 'الأصول الثابتة والإهلاك', en: 'Fixed assets & depreciation', icon: 'book', perm: 'accounting:view' },
      { href: '/accounting/budgets', ar: 'الموازنات والمقارنة', en: 'Budgets & variance', icon: 'chart', perm: 'accounting:view' },
      { href: '/accounting/year-end', ar: 'الإقفال السنوي', en: 'Year-end closing', icon: 'lock', perm: 'accounting:approve' },
    ],
  },
  {
    ar: 'التقارير',
    en: 'Reports',
    items: [{ href: '/reports', ar: 'القوائم والتقارير المالية', en: 'Financial statements', icon: 'trending', perm: 'reports:view' }],
  },
  {
    ar: 'الموارد البشرية',
    en: 'Human resources',
    items: [
      { href: '/hr/employees', ar: 'ملفات الموظفين', en: 'Employees', icon: 'user', perm: 'hr:view' },
      { href: '/hr/departments', ar: 'الإدارات والأقسام', en: 'Departments', icon: 'building', perm: 'hr:view' },
      { href: '/hr/documents', ar: 'المستندات', en: 'Documents', icon: 'file', perm: 'hr:view' },
    ],
  },
  {
    ar: 'الحضور والإجازات',
    en: 'Attendance & leave',
    items: [
      { href: '/hr/attendance', ar: 'تسجيل الحضور اليومي', en: 'Daily attendance', icon: 'clock', perm: 'hr:view', exact: true },
      { href: '/hr/fingerprint', ar: 'سحب البصمات', en: 'Fingerprint import', icon: 'upload', perm: 'hr:update' },
      { href: '/hr/shifts', ar: 'الورديات', en: 'Shifts', icon: 'clock', perm: 'hr:view' },
      { href: '/hr/attendance-report', ar: 'تقرير الحضور الشهري', en: 'Monthly attendance', icon: 'chart', perm: 'hr:view' },
      { href: '/hr/leaves', ar: 'طلبات الإجازات', en: 'Leave requests', icon: 'calendar', perm: 'hr:view' },
      { href: '/hr/leave-balances', ar: 'أرصدة الإجازات', en: 'Leave balances', icon: 'calendar', perm: 'hr:view' },
    ],
  },
  {
    ar: 'التوظيف والأداء',
    en: 'Recruitment & performance',
    items: [
      { href: '/hr/vacancies', ar: 'الوظائف الشاغرة', en: 'Job vacancies', icon: 'clipboard', perm: 'hr:view' },
      { href: '/hr/applicants', ar: 'المتقدمون', en: 'Applicants', icon: 'users', perm: 'hr:view' },
      { href: '/hr/reviews', ar: 'تقييمات الأداء', en: 'Performance reviews', icon: 'trending', perm: 'hr:view' },
      { href: '/hr/promotions', ar: 'الترقيات', en: 'Promotions', icon: 'arrow-up', perm: 'hr:view' },
    ],
  },
  {
    ar: 'الرواتب',
    en: 'Payroll',
    items: [
      { href: '/hr/advances', ar: 'السلف', en: 'Advances', icon: 'coins', perm: 'hr:view' },
      { href: '/hr/payroll', ar: 'المرتبات', en: 'Payroll', icon: 'wallet', perm: 'hr:view' },
      { href: '/hr/payslips', ar: 'مفردات المرتب', en: 'Payslips', icon: 'receipt', perm: 'hr:view' },
      { href: '/hr/end-of-service', ar: 'نهاية الخدمة والمخالصة', en: 'End of service', icon: 'file', perm: 'hr:view' },
    ],
  },
  {
    ar: 'الإدارة',
    en: 'Administration',
    items: [
      { href: '/admin', ar: 'المستخدمون والصلاحيات', en: 'Users & permissions', icon: 'shield', perm: 'users:view' },
      { href: '/branches', ar: 'الفروع', en: 'Branches', icon: 'building', perm: 'branches:view' },
    ],
  },
];

/** Bottom dock shortcuts (the full menu stays one tap away under «الكل»). Only items the user may open are shown. */
const DOCK: { href: string; ar: string; en: string }[] = [
  { href: '/dashboard', ar: 'الرئيسية', en: 'Home' },
  { href: '/sales', ar: 'المبيعات', en: 'Sales' },
  { href: '/customers', ar: 'العملاء', en: 'Customers' },
  { href: '/crm', ar: 'الخدمة', en: 'Service' },
  { href: '/inventory', ar: 'المخزون', en: 'Stock' },
  { href: '/representatives', ar: 'المناديب', en: 'Reps' },
  { href: '/treasury', ar: 'الخزينة', en: 'Cash' },
  { href: '/accounting/journal', ar: 'المحاسبة', en: 'Accounts' },
  { href: '/reports', ar: 'التقارير', en: 'Reports' },
];
const NAV_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);

/** How many dock shortcuts fit: fewer on narrow screens. Starts small so server and first client render agree. */
function useDockCount(): number {
  const [count, setCount] = useState(4);
  useEffect(() => {
    const fit = () => setCount(window.innerWidth >= 1100 ? 9 : window.innerWidth >= 820 ? 6 : window.innerWidth >= 520 ? 4 : 3);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return count;
}

const TITLES: { prefix: string; ar: string; en: string }[] = [
  { prefix: '/dashboard', ar: 'لوحة التحكم', en: 'Dashboard' },
  { prefix: '/sales/orders', ar: 'عروض وأوامر البيع', en: 'Quotes & orders' },
  { prefix: '/sales', ar: 'المبيعات', en: 'Sales' },
  { prefix: '/purchases/orders', ar: 'أوامر الشراء', en: 'Purchase orders' },
  { prefix: '/purchases', ar: 'المشتريات', en: 'Purchases' },
  { prefix: '/customers', ar: 'العملاء', en: 'Customers' },
  { prefix: '/crm/tickets', ar: 'الشكاوى وطلبات الخدمة', en: 'Tickets' },
  { prefix: '/crm/follow-ups', ar: 'المتابعات', en: 'Follow-ups' },
  { prefix: '/visit-plans', ar: 'خطط زيارات المناديب', en: 'Visit plans' },
  { prefix: '/filters', ar: 'الفلاتر ومواعيد الشمع', en: 'Filters & cartridges' },
  { prefix: '/contracts', ar: 'العقود والأقساط', en: 'Contracts & installments' },
  { prefix: '/crm/opportunities', ar: 'العملاء المحتملون', en: 'Opportunities' },
  { prefix: '/crm/customers', ar: 'ملف العميل الشامل', en: 'Customer 360' },
  { prefix: '/crm', ar: 'خدمة العملاء', en: 'Customer service' },
  { prefix: '/suppliers', ar: 'الموردون', en: 'Suppliers' },
  { prefix: '/products', ar: 'الأصناف', en: 'Products' },
  { prefix: '/catalog', ar: 'الوحدات والتصنيفات', en: 'Units & categories' },
  { prefix: '/warehouses', ar: 'المخازن', en: 'Warehouses' },
  { prefix: '/inventory/batches', ar: 'الباتشات والصلاحية', en: 'Batches & expiry' },
  { prefix: '/inventory/counts', ar: 'الجرد المخزني', en: 'Stock counts' },
  { prefix: '/inventory', ar: 'المخزون', en: 'Inventory' },
  { prefix: '/representatives/monitor', ar: 'متابعة المناديب', en: 'Rep monitoring' },
  { prefix: '/representatives', ar: 'المناديب', en: 'Representatives' },
  { prefix: '/commission-rules', ar: 'قواعد العمولات', en: 'Commission rules' },
  { prefix: '/vehicles', ar: 'السيارات', en: 'Vehicles' },
  { prefix: '/routes', ar: 'خطوط السير', en: 'Routes' },
  { prefix: '/treasury', ar: 'الخزينة والبنوك', en: 'Treasury' },
  { prefix: '/accounting/accounts', ar: 'شجرة الحسابات', en: 'Chart of accounts' },
  { prefix: '/accounting/opening-balances', ar: 'الأرصدة الافتتاحية', en: 'Opening balances' },
  { prefix: '/accounting/recurring', ar: 'القيود الدورية', en: 'Recurring journals' },
  { prefix: '/accounting/journal', ar: 'القيود اليومية', en: 'Journal entries' },
  { prefix: '/accounting/ledger', ar: 'ميزان المراجعة والأستاذ', en: 'Trial balance' },
  { prefix: '/accounting/assets', ar: 'الأصول الثابتة', en: 'Fixed assets' },
  { prefix: '/accounting/budgets', ar: 'الموازنات', en: 'Budgets' },
  { prefix: '/accounting/year-end', ar: 'الإقفال السنوي', en: 'Year-end closing' },
  { prefix: '/reports', ar: 'التقارير', en: 'Reports' },
  { prefix: '/hr/employees', ar: 'ملفات الموظفين', en: 'Employees' },
  { prefix: '/hr/departments', ar: 'الإدارات والأقسام', en: 'Departments' },
  { prefix: '/hr/documents', ar: 'المستندات', en: 'Documents' },
  { prefix: '/hr/attendance-report', ar: 'تقرير الحضور الشهري', en: 'Monthly attendance' },
  { prefix: '/hr/attendance', ar: 'الحضور اليومي', en: 'Daily attendance' },
  { prefix: '/hr/fingerprint', ar: 'سحب البصمات', en: 'Fingerprint import' },
  { prefix: '/hr/shifts', ar: 'الورديات', en: 'Shifts' },
  { prefix: '/hr/leave-balances', ar: 'أرصدة الإجازات', en: 'Leave balances' },
  { prefix: '/hr/leaves', ar: 'طلبات الإجازات', en: 'Leave requests' },
  { prefix: '/hr/vacancies', ar: 'الوظائف الشاغرة', en: 'Job vacancies' },
  { prefix: '/hr/applicants', ar: 'المتقدمون', en: 'Applicants' },
  { prefix: '/hr/reviews', ar: 'تقييمات الأداء', en: 'Performance reviews' },
  { prefix: '/hr/promotions', ar: 'الترقيات', en: 'Promotions' },
  { prefix: '/hr/advances', ar: 'السلف', en: 'Advances' },
  { prefix: '/hr/payslips', ar: 'مفردات المرتب', en: 'Payslips' },
  { prefix: '/hr/payroll', ar: 'المرتبات', en: 'Payroll' },
  { prefix: '/hr/end-of-service', ar: 'نهاية الخدمة والمخالصة', en: 'End of service' },
  { prefix: '/hr', ar: 'الموارد البشرية', en: 'Human resources' },
  { prefix: '/admin', ar: 'الإدارة والصلاحيات', en: 'Administration' },
  { prefix: '/branches', ar: 'الفروع', en: 'Branches' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { tr, lang, toggleLang, theme, cycleTheme } = useApp();
  const me = useMe();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [navQ, setNavQ] = useState('');

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open]);
  const dockCount = useDockCount();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const visibleNav = useMemo(
    () =>
      // Never show protected navigation before permissions are loaded (fail closed).
      NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || (!!me && can(me, i.perm))) })).filter((g) => g.items.length > 0),
    [me],
  );

  const filteredNav = useMemo(() => {
    const q = navQ.trim().toLowerCase();
    if (!q) return visibleNav;
    return visibleNav
      .map((g) => {
        const groupMatch = `${g.ar} ${g.en}`.toLowerCase().includes(q);
        const items = groupMatch ? g.items : g.items.filter((i) => `${i.ar} ${i.en}`.toLowerCase().includes(q));
        return { ...g, items };
      })
      .filter((g) => g.items.length > 0);
  }, [visibleNav, navQ]);

  const isNavItemActive = (item: NavItem) =>
    item.exact || item.href === '/dashboard' || item.href === '/reports' || item.href === '/representatives'
      ? path === item.href
      : path.startsWith(item.href);
  const activeGroup = visibleNav.find((group) => group.items.some(isNavItemActive));
  useEffect(() => {
    if (activeGroup && !expandedGroups.includes(activeGroup.ar)) {
      setExpandedGroups((current) => current.includes(activeGroup.ar) ? current : [...current, activeGroup.ar]);
    }
  }, [activeGroup?.ar, path]);

  const dockItems = DOCK.map((d) => ({ d, item: NAV_ITEMS.find((i) => i.href === d.href) }))
    .filter((x): x is { d: (typeof DOCK)[number]; item: NavItem } => !!x.item && !!me && (!x.item.perm || can(me, x.item.perm)))
    .slice(0, dockCount);

  const title = TITLES.filter((t) => path.startsWith(t.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  const roleLabel = me?.roles?.[0] ? roleText(me.roles[0], tr) : '';

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  return (
    <div className="app">
      <div className="app-backdrop" aria-hidden="true"><ParticleField className="app-particles" /></div>
      <a className="skip-link" href="#main-content">{tr('تخطي إلى المحتوى', 'Skip to content')}</a>
      <div className={`side-overlay${open ? ' open' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`sidebar${open ? ' open' : ''}`} id="app-menu" aria-label={tr('القائمة الكاملة', 'Full menu')}>
        <div className="side-brand">
          <div className="brand-mark">
            <TrovaMark size={34} />
          </div>
          <div>
            <div className="brand-text">{'TROVA ERP'}</div>
            <div className="brand-sub">{tr('إدارة الأعمال والتوزيع', 'Business and distribution')}</div>
          </div>
        </div>
        <div className="side-scroll">
          <div className="nav-search">
            <SearchInput value={navQ} onChange={setNavQ} placeholder={tr('ابحث في القائمة…', 'Filter menu…')} />
          </div>
          {filteredNav.length === 0 ? (
            <div className="nav-empty">{tr('لا نتائج', 'No matches')}</div>
          ) : null}
          {filteredNav.map((group) => {
            const expanded = !!navQ.trim() || expandedGroups.includes(group.ar);
            return (
              <div className="nav-group" key={group.ar}>
                <button type="button" className="nav-group-title" onClick={() => setExpandedGroups((current) => current.includes(group.ar) ? current.filter((name) => name !== group.ar) : [...current, group.ar])} aria-expanded={expanded} title={tr(group.ar, group.en)}>
                  <span>{tr(group.ar, group.en)}</span>
                  <Icon name={expanded ? 'chevron-down' : 'chevron-end'} size={13} />
                </button>
                {expanded ? (
                  <div className="nav-group-items">
                    {group.items.map((item) => {
                      const active = isNavItemActive(item);
                      return (
                        <Link key={item.href} href={item.href} className={`nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
                          <Icon name={item.icon} />
                          <span>{tr(item.ar, item.en)}</span>
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="side-foot">
          <div className="user-chip">
            <div className="avatar">{initials(me?.email?.split('@')[0]?.replace(/[._]/g, ' '))}</div>
            <div className="user-meta">
              <div className="user-name">{me?.email?.split('@')[0] ?? '—'}</div>
              <div className="user-role">{roleLabel}</div>
            </div>
          </div>
        </div>
      </aside>

      <div className="main-wrap">
        <header className="topbar">
          <div>
            <div className="topbar-title">{title ? tr(title.ar, title.en) : 'TROVA ERP'}</div>
            <Breadcrumbs
              items={[
                { label: tr('الرئيسية', 'Home'), href: '/dashboard' },
                ...(activeGroup && (!title || activeGroup.ar !== title.ar)
                  ? [{ label: tr(activeGroup.ar, activeGroup.en) }]
                  : []),
                ...(title ? [{ label: tr(title.ar, title.en) }] : []),
              ]}
            />
          </div>
          <div className="topbar-spacer" />
          <button className="search-global" onClick={() => setSearchOpen(true)} style={{ cursor: 'pointer' }}>
            <Icon name="search" size={16} />
            <span style={{ flex: 1, textAlign: 'start' }}>{tr('بحث سريع…', 'Quick search…')}</span>
            <kbd style={{ fontSize: 10, opacity: .6 }}>Ctrl K</kbd>
          </button>
          <div style={{ position: 'relative' }}>
            <button className="btn ghost" onClick={() => setQuickOpen((v) => !v)}>
              <Icon name="plus" size={15} />
              {tr('إضافة', 'New')}
              <Icon name="chevron-down" size={13} />
            </button>
            {quickOpen ? (
              <div
                className="card"
                style={{ position: 'absolute', insetInlineEnd: 0, top: 44, width: 220, zIndex: 50, padding: 6, boxShadow: 'var(--shadow-lg)' }}
                onMouseLeave={() => setQuickOpen(false)}
              >
                {[
                  ['/sales?new=1', 'فاتورة بيع', 'Sales invoice', 'cart'],
                  ['/purchases?new=1', 'فاتورة شراء', 'Purchase invoice', 'truck'],
                  ['/treasury?tab=vouchers&new=1', 'سند قبض / صرف', 'Receipt / payment', 'receipt'],
                  ['/accounting/journal?new=1', 'قيد يومية', 'Journal entry', 'clipboard'],
                  ['/customers?new=1', 'عميل جديد', 'New customer', 'users'],
                  ...(me && can(me, 'hr:create') ? [['/hr/employees?new=1', 'موظف جديد', 'New employee', 'user']] : []),
                ].map(([href, ar, en, ic]) => (
                  <Link key={href} href={href} className="nav-item" style={{ color: 'var(--text)', padding: '8px 10px' }} onClick={() => setQuickOpen(false)}>
                    <Icon name={ic as IconName} size={16} />
                    <span>{tr(ar, en)}</span>
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
          <button className="icon-btn" onClick={toggleLang} title={tr('English', 'العربية')} aria-label={tr('تبديل اللغة', 'Switch language')}>
            <Icon name="globe" size={17} />
          </button>
          <button className="icon-btn" onClick={cycleTheme} title={tr('المظهر', 'Theme')} aria-label={tr('تبديل المظهر', 'Switch theme')}>
            <Icon name={theme === 'dark' ? 'moon' : 'sun'} size={17} />
          </button>
          <button className="icon-btn" onClick={logout} title={tr('خروج', 'Sign out')} aria-label={tr('تسجيل الخروج', 'Sign out')}>
            <Icon name="logout" size={17} />
          </button>
        </header>
        <main className="content" id="main-content">{children}</main>
      </div>

      <div className="dock">
        <nav className="dock-inner" aria-label={tr('تنقل سريع', 'Quick navigation')}>
          <button type="button" className="dock-btn dock-search" aria-label={tr('بحث سريع', 'Quick search')} onClick={() => { setOpen(false); setSearchOpen(true); }}>
            <Icon name="search" size={17} />
            <span className="lbl">{tr('بحث', 'Search')}</span>
            <kbd>Ctrl K</kbd>
          </button>
          <span className="dock-sep" />
          {dockItems.map(({ d, item }) => (
            <Link key={d.href} href={d.href} className="dock-btn" aria-label={tr(item.ar, item.en)} aria-current={isNavItemActive(item) ? 'page' : undefined}>
              <Icon name={item.icon} size={20} />
              <span className="dock-label" aria-hidden="true">{tr(d.ar, d.en)}</span>
            </Link>
          ))}
          <span className="dock-sep" />
          <button type="button" className="dock-btn" aria-label={tr('كل الأقسام', 'All sections')} aria-expanded={open} aria-controls="app-menu" onClick={() => setOpen((o) => !o)}>
            <Icon name="menu" size={20} />
            <span className="dock-label" aria-hidden="true">{tr('الكل', 'All')}</span>
          </button>
        </nav>
      </div>

      <QuickSearch open={searchOpen} onClose={() => setSearchOpen(false)} canSearchEmployees={!!me && can(me, 'hr:view')} />
    </div>
  );
}

function roleText(code: string, tr: (a: string, e: string) => string): string {
  const map: Record<string, [string, string]> = {
    SYSTEM_ADMIN: ['مدير النظام', 'System administrator'],
    GENERAL_MANAGER: ['المدير العام', 'General manager'],
    ACCOUNTANT: ['المحاسب', 'Accountant'],
    WAREHOUSE_KEEPER: ['أمين المخزن', 'Warehouse keeper'],
    SALES_MANAGER: ['مسؤول المبيعات', 'Sales manager'],
    PURCHASING_MANAGER: ['مسؤول المشتريات', 'Purchasing manager'],
    CUSTOMER_SERVICE: ['خدمة العملاء', 'Customer service'],
    REPRESENTATIVE: ['المندوب', 'Representative'],
    HR: ['الموارد البشرية', 'Human resources'],
  };
  const v = map[code];
  return v ? tr(v[0], v[1]) : code;
}

interface PartyHit {
  id: string;
  code: string;
  nameAr: string;
  nameEn?: string | null;
}
interface InvoiceHit {
  id: string;
  number: number;
  kind: string;
  status: string;
  customer?: { code: string; nameAr: string } | null;
  supplier?: { code: string; nameAr: string } | null;
}
interface SearchResponse {
  customers: PartyHit[];
  suppliers: PartyHit[];
  products: PartyHit[];
  salesInvoices: InvoiceHit[];
  purchaseInvoices: InvoiceHit[];
}
interface SearchRow {
  id: string;
  code: string;
  label: string;
  href: string;
}

function QuickSearch({ open, onClose, canSearchEmployees }: { open: boolean; onClose: () => void; canSearchEmployees: boolean }) {
  const { tr, lang } = useApp();
  const router = useRouter();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 300).trim();
  const inputRef = useRef<HTMLInputElement>(null);
  // One request: the API only searches the groups this user may view.
  const ready = open && debounced.length >= 2;
  const result = useApi<SearchResponse>(ready ? `search?q=${encodeURIComponent(debounced)}&limit=5` : null);
  const employees = useApi<{ items: { id: string; code: string; nameAr: string; nameEn?: string | null }[] }>(
    ready && canSearchEmployees ? `hr/employees?q=${encodeURIComponent(debounced)}&pageSize=5` : null,
  );

  useEffect(() => {
    if (open) {
      setQ('');
      window.setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const name = (r: PartyHit) => (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr);
  const party = (r: PartyHit, base: string): SearchRow => ({ id: r.id, code: r.code, label: name(r), href: `${base}?id=${r.id}` });
  const invoice = (r: InvoiceHit, base: string): SearchRow => {
    const who = r.customer ?? r.supplier;
    const kind = r.kind === 'RETURN' ? tr('مرتجع', 'Return') : '';
    const cancelled = r.status === 'CANCELLED' ? tr('ملغاة', 'Cancelled') : '';
    const extra = [kind, cancelled].filter(Boolean).join(' · ');
    return { id: r.id, code: `#${r.number}`, label: [who?.nameAr, extra].filter(Boolean).join(' · ') || tr('فاتورة', 'Invoice'), href: `${base}?id=${r.id}` };
  };
  const d = result.data;
  const groups: { title: string; rows: SearchRow[] }[] = [
    { title: tr('العملاء', 'Customers'), rows: (d?.customers ?? []).map((r) => party(r, '/customers')) },
    { title: tr('الموردون', 'Suppliers'), rows: (d?.suppliers ?? []).map((r) => party(r, '/suppliers')) },
    { title: tr('الأصناف', 'Products'), rows: (d?.products ?? []).map((r) => party(r, '/products')) },
    { title: tr('فواتير البيع', 'Sales invoices'), rows: (d?.salesInvoices ?? []).map((r) => invoice(r, '/sales')) },
    { title: tr('فواتير الشراء', 'Purchase invoices'), rows: (d?.purchaseInvoices ?? []).map((r) => invoice(r, '/purchases')) },
    {
      title: tr('الموظفون', 'Employees'),
      rows: (employees.data?.items ?? []).map((r) => ({ id: r.id, code: r.code, label: name(r), href: `/hr/employees?q=${encodeURIComponent(r.code || r.nameAr)}` })),
    },
  ];
  const none = groups.every((g) => g.rows.length === 0);

  // A <Link> to the page you are already on only changes the query string, which the page reads once on mount,
  // so in that case do a full navigation to make the deep link take effect.
  function go(e: React.MouseEvent, href: string) {
    onClose();
    if (window.location.pathname === href.split('?')[0]) {
      e.preventDefault();
      window.location.assign(href);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 620 }}>
        <div className="modal-body" style={{ padding: 0 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--line)' }}>
            <Icon name="search" size={18} />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const first = groups.find((g) => g.rows.length)?.rows[0];
                  if (first) {
                    onClose();
                    router.push(first.href);
                  }
                }
              }}
              placeholder={tr('عميل، مورد، صنف، باركود، أو رقم فاتورة أو موظف…', 'Customer, supplier, product, barcode, invoice no or employee…')}
              aria-label={tr('بحث', 'Search')}
              style={{ border: 0, outline: 0, background: 'transparent', color: 'var(--text)', fontSize: 15, width: '100%' }}
            />
            <button className="icon-btn" onClick={onClose} aria-label={tr('إغلاق', 'Close')}><Icon name="close" size={15} /></button>
          </div>
          <div style={{ maxHeight: 420, overflowY: 'auto', padding: 8 }}>
            {debounced.length < 2 ? (
              <div className="empty" style={{ padding: 28 }}>{tr('اكتب حرفين على الأقل للبحث', 'Type at least 2 characters to search')}</div>
            ) : result.error ? (
              <div className="empty" style={{ padding: 28 }}>{result.error}</div>
            ) : (result.loading && !d) || (employees.loading && none) ? (
              <div className="empty" style={{ padding: 28 }}>{tr('جارٍ البحث…', 'Searching…')}</div>
            ) : none ? (
              <div className="empty" style={{ padding: 28 }}>{tr('لا نتائج', 'No results')}</div>
            ) : (
              groups.map((g) =>
                g.rows.length ? (
                  <div key={g.title}>
                    <div className="nav-group-title" style={{ color: 'var(--sub)', padding: '8px 10px 4px' }}>{g.title}</div>
                    {g.rows.map((r) => (
                      <Link key={`${g.title}:${r.id}`} href={r.href} className="nav-item" style={{ color: 'var(--text)' }} onClick={(e: React.MouseEvent<HTMLAnchorElement>) => go(e, r.href)}>
                        <span className="tree-code">{r.code}</span>
                        <span>{r.label}</span>
                        <Icon name="chevron-end" size={14} style={{ marginInlineStart: 'auto', opacity: .5 }} />
                      </Link>
                    ))}
                  </div>
                ) : null,
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

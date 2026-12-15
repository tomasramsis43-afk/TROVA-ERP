import { Ionicons } from '@expo/vector-icons';
import { useNetInfo } from '@react-native-community/netinfo';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  AlertKind,
  buildDayKpis,
  customerCategory,
  salesByHour,
} from '../core/dashboard';
import { CustomerLike, dayPart, displayMoney, longDate, splitRoute, todayISO } from '../core/fieldDay';
import { topCustomersByBalance } from '../core/fieldDay';
import { getMonthlyTarget } from '../core/target';
import { TodayPlan, activePlan, planStops } from '../core/visitPlan';
import { DaySummary, summarizeDay } from '../core/receipts';
import { Customer, RepProfile, VisitToday, local, receiptsAll, receiptsForDate, store } from '../db/database';
import { CustomerPrice, Product } from '../core/cart';
import { OutboxItem } from '../core/outbox';
import { Receipt } from '../core/receipts';
import { Lang, getLang, pick, t } from '../i18n';
import { dueWork } from '../core/contracts';
import { loadContractViews } from './ContractsScreen';
import { useTheme } from './theme';

interface Props {
  version: number;
  onNewSale: (customerId?: string) => void;
  onCollection: () => void;
  onReturn: () => void;
  onCustomer: (customerId: string) => void;
  onVisit: (customerId?: string) => void;
  onExpense: () => void;
  onNewCustomer: () => void;
  onCloseDay: () => void;
  onSetTarget: () => void;
  onCustomers: () => void;
  onSync: () => void;
  onContracts: () => void;
}

interface Loaded {
  rep: RepProfile | null;
  customers: Customer[];
  visits: VisitToday[];
  receipts: Receipt[];
  allReceipts: Receipt[];
  outbox: OutboxItem[];
  products: Product[];
  prices: CustomerPrice[];
  stock: Map<string, string>;
  target: string | null;
  summary: DaySummary;
  plan: TodayPlan | null;
}

const money = (v: string | null | undefined) => displayMoney(v);

const ALERT_LABEL: Record<AlertKind, () => string> = {
  PENDING_SYNC: () => t('pending'),
  REJECTED: () => t('rejectAlert'),
  LOW_STOCK: () => t('lowStockAlert'),
  OVER_LIMIT: () => t('creditLimitAlert'),
  CLOSE_DAY: () => t('closeDayAlert'),
};

const ALERT_ICON: Record<AlertKind, keyof typeof Ionicons.glyphMap> = {
  PENDING_SYNC: 'cloud-upload-outline',
  REJECTED: 'alert-circle-outline',
  LOW_STOCK: 'cube-outline',
  OVER_LIMIT: 'warning-outline',
  CLOSE_DAY: 'lock-closed-outline',
};

/** Today is a real operating dashboard: every figure below comes from local receipts, snapshot or outbox. */
export function TodayScreen({
  version, onNewSale, onCollection, onReturn, onCustomer, onVisit, onExpense,
  onNewCustomer, onCloseDay, onSetTarget, onCustomers, onSync, onContracts,
}: Props) {
  const { c, font } = useTheme();
  const net = useNetInfo();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [contractsDue, setContractsDue] = useState<{ installments: number; visits: number }>({ installments: 0, visits: 0 });

  const load = useCallback(async () => {
    const date = todayISO();
    try {
      const [rep, cs, vs, receipts, allR, ob, products, prices, stock, plan] = await Promise.all([
        local.rep(), local.customers(), local.visitsToday(), receiptsForDate(date),
        receiptsAll(), store.loadOutbox(), local.products(), local.prices(), local.vanStock(), local.todayPlan(),
      ]);
      // Server-owned target wins when present; otherwise fall back to the local value (offline/legacy installs).
      const target = (rep?.monthlyTarget ?? null) || (await getMonthlyTarget(date.slice(0, 7)));
      const pendingVisits: VisitToday[] = ob
        .filter((o) => o.type === 'VISIT' && o.status === 'PENDING')
        .map((o) => ({ customerId: String((o.payload as { customerId?: unknown }).customerId ?? ''), outcome: 'PENDING' }));
      setData({
        rep,
        customers: cs,
        visits: [...vs, ...pendingVisits],
        receipts,
        allReceipts: allR,
        outbox: ob,
        products,
        prices,
        stock,
        target,
        summary: summarizeDay(receipts, date),
        plan: activePlan(plan, date),
      });
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load, version]);
  useEffect(() => {
    // Only what is due today or overdue; the contracts screen shows the coming week.
    void loadContractViews().then((vs) => {
      const due = dueWork(vs, todayISO(), 0, 0);
      setContractsDue({ installments: due.installments.length, visits: due.visits.length });
    }).catch(() => undefined);
  }, [version]);

  const now = useMemo(() => new Date(), [version]);
  const date = todayISO(now);
  const kpis = useMemo(() => data ? buildDayKpis({
    date,
    receipts: data.allReceipts,
    customers: data.customers as CustomerLike[],
    visits: data.visits,
    outbox: data.outbox,
    stock: data.stock,
    products: data.products,
    prices: data.prices,
    target: data.target,
    hour: now.getHours(),
  }) : null, [data, date, now]);
  const series = useMemo(() => data ? salesByHour(data.allReceipts, date, 8) : [], [data, date]);
  const route = useMemo(() => data ? splitRoute(data.customers as CustomerLike[], data.visits) : null, [data]);
  const upcoming = route?.pending.slice(0, 4) ?? [];
  const plan = useMemo(() => data ? planStops(data.plan, data.customers, data.visits) : null, [data]);
  const topCustomers = useMemo(() => data ? topCustomersByBalance(data.customers as CustomerLike[], 3) : [], [data]);
  const offline = net.isConnected === false;
  const syncLabel = offline ? t('offline') : (kpis?.pendingOps ?? 0) > 0 ? `${kpis?.pendingOps} ${t('pending')}` : t('allSynced');
  const syncTone = offline ? st.syncOff : (kpis?.pendingOps ?? 0) > 0 ? st.syncWait : st.syncOk;
  const greeting = t(dayPart(now.getHours()) === 'morning' ? 'greetingMorning' : dayPart(now.getHours()) === 'afternoon' ? 'greetingAfternoon' : 'greetingEvening');
  const peak = Math.max(1, ...series.map((s) => Number(s) || 0));

  if (error) {
    return (
      <View style={[st.screen, st.center]}>
        <Ionicons name="cloud-offline-outline" size={34} color={c.sub} />
        <Text style={st.meta}>{t('loadFailed')}</Text>
        <Pressable style={st.smallBtn} onPress={() => void load()} accessibilityRole="button">
          <Text style={st.smallBtnText}>{t('tryAgain')}</Text>
        </Pressable>
      </View>
    );
  }
  if (!data || !kpis || !route) {
    return (
      <View style={st.screen}>
        <View style={st.skeletonTall} />
        <View style={st.skeletonRow}><View style={st.skeleton} /><View style={st.skeleton} /></View>
        <View style={st.skeletonRow}><View style={st.skeleton} /><View style={st.skeleton} /></View>
      </View>
    );
  }

  return (
    <ScrollView style={st.screen} contentContainerStyle={st.content} showsVerticalScrollIndicator={false}>
      {now.getHours() >= 17 ? (
        <Pressable style={st.reminder} onPress={onCloseDay} accessibilityRole="button">
          <Ionicons name="lock-closed-outline" size={16} color="#fff" />
          <Text style={st.reminderText}>{t('closeDay')}</Text>
          <Ionicons name="chevron-back" size={16} color="#fff" />
        </Pressable>
      ) : null}
      <View style={st.header}>
        <View style={{ flex: 1 }}>
          <Text style={st.date}>{longDate(now, getLang() as Lang)}</Text>
          <Text style={st.hello} numberOfLines={1}>
            {greeting}{data.rep ? `، ${pick(data.rep.nameAr, data.rep.nameEn)}` : ''}
          </Text>
        </View>
        <Pressable style={syncTone} onPress={onSync} accessibilityRole="button" accessibilityLabel={t('sync')}>
          <View style={st.dot} />
          <Text style={st.syncText} numberOfLines={1}>{syncLabel}</Text>
        </Pressable>
      </View>

      <View style={st.hero}>
        <Text style={st.heroLabel}>{t('salesToday')}</Text>
        <Text style={st.heroValue}>{money(kpis.salesTotal)} <Text style={st.heroUnit}>{t('currency')}</Text></Text>
        <Text style={[st.heroDelta, { color: kpis.salesDelta.startsWith('-') ? '#ffd7d4' : '#d8ffe9' }]}>
          {kpis.hasYesterday ? `${kpis.salesDelta.startsWith('-') ? '' : '+'}${money(kpis.salesDelta)} ${t('vsYesterday')} (${kpis.salesDeltaPercent}%)` : t('noYesterday')}
        </Text>
      </View>

      {contractsDue.installments + contractsDue.visits > 0 ? (
        <Pressable style={st.card} onPress={onContracts} accessibilityRole="button" accessibilityLabel={t('contracts')}>
          <View style={st.row}>
            <View style={{ flex: 1 }}>
              <Text style={st.cardTitle}>{t('contractsBanner')}</Text>
              <Text style={st.cardSub}>
                {contractsDue.installments > 0 ? `${t('contractsDueInstallments')}: ${contractsDue.installments}` : ''}
                {contractsDue.installments > 0 && contractsDue.visits > 0 ? ' · ' : ''}
                {contractsDue.visits > 0 ? `${t('contractsDueVisits')}: ${contractsDue.visits}` : ''}
              </Text>
            </View>
            <Ionicons name="chevron-back" size={16} color={c.sub} />
          </View>
        </Pressable>
      ) : null}

      {plan && data.plan ? (
        <View style={st.card}>
          <View style={st.row}>
            <View style={{ flex: 1 }}>
              <Text style={st.cardTitle}>{t('planTitle')}</Text>
              <Text style={st.cardSub}>{t('planFromOffice')} · {plan.done} / {plan.total}</Text>
            </View>
            <View style={st.percentChip}><Text style={st.percentText}>{plan.percent}%</Text></View>
          </View>
          <View style={st.track}><View style={[st.fill, { width: `${plan.percent}%` }]} /></View>
          {data.plan.notes ? <Text style={[st.meta, { marginTop: 8 }]}>{data.plan.notes}</Text> : null}
          {plan.stops.map((stop) => {
            const name = stop.customer ? pick((stop.customer as Customer).nameAr, (stop.customer as Customer).nameEn) : t('planUnknownCustomer');
            const meta = [t(`purpose${stop.purpose}` as Parameters<typeof t>[0]), stop.timeWindow].filter(Boolean).join(' · ');
            return (
              <Pressable
                key={stop.customerId}
                style={st.visit}
                disabled={!stop.customer}
                onPress={() => (stop.done ? onCustomer(stop.customerId) : onVisit(stop.customerId))}
                accessibilityRole="button"
                accessibilityLabel={`${stop.sequence}. ${name}. ${meta}${stop.done ? `. ${t('planDone')}` : ''}`}
              >
                <View style={[st.avatar, stop.done ? { backgroundColor: c.successSoft } : null]}>
                  {stop.done
                    ? <Ionicons name="checkmark" size={16} color={c.primary} />
                    : <Text style={st.avatarText}>{stop.sequence}</Text>}
                </View>
                <View style={st.visitMain}>
                  <Text style={[st.visitName, stop.done ? { color: c.sub } : null]} numberOfLines={1}>{name}</Text>
                  <Text style={st.visitMeta} numberOfLines={1}>{meta}</Text>
                  {stop.note ? <Text style={st.visitMeta} numberOfLines={2}>{stop.note}</Text> : null}
                </View>
                <Text style={st.sectionLink}>{stop.done ? t('planDone') : t('planStart')}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={st.kpiGrid}>
        <Kpi icon="cash-outline" label={t('cashSales')} value={money(kpis.cashSales)} st={st} c={c} />
        <Kpi icon="document-text-outline" label={t('creditSales')} value={money(kpis.creditSales)} st={st} c={c} />
        <Kpi icon="trending-up-outline" label={t('collectedToday')} value={money(kpis.collections)} st={st} c={c} />
        <Kpi icon="return-down-back-outline" label={t('returnsToday')} value={money(kpis.returnsTotal)} st={st} c={c} />
        <Kpi icon="receipt-outline" label={t('expensesLabel')} value={money(kpis.expenses)} st={st} c={c} />
        <Kpi icon="wallet-outline" label={t('netCash')} value={money(kpis.netCash)} st={st} c={c} />
        <Kpi icon="people-outline" label={t('visitsLabel')} value={`${kpis.visited} / ${route.total}`} st={st} c={c} />
        <Kpi icon="cube-outline" label={t('goodsValue')} value={money(kpis.goodsValue)} st={st} c={c} />
        <Kpi icon="cart-outline" label={t('invoices')} value={String(kpis.invoiceCount)} st={st} c={c} />
        <Kpi icon="cloud-upload-outline" label={t('pendingOps')} value={String(kpis.pendingOps)} st={st} c={c} />
      </View>

      <View style={st.card}>
        <View style={st.sectionHead}>
          <Text style={st.cardTitle}>{t('salesChart')}</Text>
          <Text style={st.cardSub}>{t('hours')}</Text>
        </View>
        <View style={st.chart}>
          {series.map((value, i) => (
            <View key={i} style={st.chartCol}>
              <View style={[st.bar, { height: `${Math.max(4, (Number(value) / peak) * 100)}%` }]} />
              <Text style={st.barLabel}>{i * 3}</Text>
            </View>
          ))}
        </View>
      </View>

      <Pressable style={st.cta} onPress={() => onNewSale()} accessibilityRole="button">
        <Ionicons name="add" size={22} color="#fff" />
        <Text style={st.ctaText}>{t('newSale')}</Text>
      </Pressable>

      <View style={st.quick}>
        <QuickAction icon="cash-outline" label={t('collection')} onPress={onCollection} st={st} color={c.primary} />
        <QuickAction icon="return-down-back-outline" label={t('returns')} onPress={onReturn} st={st} color={c.primary} />
        <QuickAction icon="location-outline" label={t('visit')} onPress={() => onVisit()} st={st} color={c.primary} />
        <QuickAction icon="cube-outline" label={t('route')} onPress={onCustomers} st={st} color={c.primary} />
      </View>

      {kpis.alerts.length > 0 ? (
        <View style={st.card}>
          <Text style={st.cardTitle}>{t('alerts')}</Text>
          {kpis.alerts.map((a) => (
            <View key={a} style={st.alertRow}>
              <Ionicons name={ALERT_ICON[a]} size={15} color={c.amber} />
              <Text style={st.meta}>{ALERT_LABEL[a]()}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={st.progressCard}>
        <View style={st.row}>
          <View style={{ flex: 1 }}>
            <Text style={st.cardTitle}>{t('routeProgress')}</Text>
            <Text style={st.cardSub}>{kpis.visited} / {route.total} · {t('remaining')} {kpis.remaining}</Text>
          </View>
          <View style={st.percentChip}><Text style={st.percentText}>{route.percent}%</Text></View>
        </View>
        <View style={st.track}><View style={[st.fill, { width: `${route.percent}%` }]} /></View>
      </View>

      <View style={st.progressCard}>
        <View style={st.row}>
          <View style={{ flex: 1 }}>
            <Text style={st.cardTitle}>{t('monthlyTarget')}</Text>
            <Text style={st.cardSub}>{money(kpis.salesTotal)} / {money(data.target)}</Text>
          </View>
          <Pressable onPress={onSetTarget} hitSlop={8} accessibilityRole="button">
            <Text style={st.sectionLink}>{data.target ? t('change') : t('setTarget')}</Text>
          </Pressable>
        </View>
        <View style={st.track}><View style={[st.fill, { width: `${kpis.targetPercent}%` }]} /></View>
      </View>

      <View style={st.sectionHead}>
        <Text style={st.sectionTitle}>{t('upcomingVisits')}</Text>
        <Pressable onPress={onCustomers} accessibilityRole="button"><Text style={st.sectionLink}>{t('viewAll')}</Text></Pressable>
      </View>
      {upcoming.length === 0 ? (
        <View style={st.card}>
          <Text style={st.cardTitle}>{route.total === 0 ? t('noRoute') : t('routeDone')}</Text>
        </View>
      ) : upcoming.map((customer) => (
        <VisitRow key={customer.id} customer={customer} st={st} c={c} onPress={() => onCustomer(customer.id)} />
      ))}

      {topCustomers.length > 0 ? (
        <View style={st.card}>
          <Text style={st.cardTitle}>{t('topCustomers')}</Text>
          {topCustomers.map((cu) => (
            <Pressable key={cu.id} style={st.visit} onPress={() => onNewSale(cu.id)} accessibilityRole="button">
              <View style={st.avatar}><Text style={st.avatarText}>{(cu.nameAr || cu.code).trim().charAt(0)}</Text></View>
              <View style={st.visitMain}>
                <Text style={st.visitName} numberOfLines={1}>{pick(cu.nameAr, cu.nameEn)}</Text>
                <Text style={st.visitMeta} numberOfLines={1}>{customerCategory(cu as CustomerLike, false, false)}</Text>
              </View>
              <View style={st.chipDue}><Text style={[st.chipText, { color: c.danger }]} numberOfLines={1}>{money(cu.balance)}</Text></View>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={st.custodyCard}>
        <View style={st.custodyIcon}><Ionicons name="wallet-outline" size={18} color={c.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={st.cardSub}>{t('custody')}</Text>
          <Text style={st.custodyValue}>{money(data.rep?.custodyBalance)} {t('currency')}</Text>
        </View>
        <Text style={st.repChip}>{t('repRole')}</Text>
      </View>

      <View style={st.card}>
        <Text style={st.cardTitle}>{t('latestOperations')}</Text>
        <Text style={st.meta}>
          {kpis.lastOperation ? `${kpis.lastOperation.type} · ${kpis.lastOperation.at} · ${kpis.lastOperation.status}` : t('noOps')}
        </Text>
        {kpis.rejectedOps > 0 ? <Text style={st.error}>{t('rejectAlert')}: {kpis.rejectedOps}</Text> : null}
      </View>
    </ScrollView>
  );
}

function Kpi({ icon, label, value, st, c }: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  st: ReturnType<typeof makeStyles>;
  c: ReturnType<typeof useTheme>['c'];
}) {
  return (
    <View style={st.kpi}>
      <View style={st.kpiHead}>
        <Ionicons name={icon} size={14} color={c.primary} />
        <Text style={st.kpiLabel} numberOfLines={1}>{label}</Text>
      </View>
      <Text style={st.kpiValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function QuickAction({ icon, label, onPress, st, color }: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  st: ReturnType<typeof makeStyles>;
  color: string;
}) {
  return (
    <Pressable style={({ pressed }) => [st.quickItem, pressed ? st.quickPressed : null]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={19} color={color} />
      <Text style={st.quickLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function VisitRow({ customer, st, c, onPress }: {
  customer: CustomerLike;
  st: ReturnType<typeof makeStyles>;
  c: ReturnType<typeof useTheme>['c'];
  onPress: () => void;
}) {
  const category = customerCategory(customer, false, false);
  return (
    <Pressable style={({ pressed }) => [st.visit, pressed ? st.visitPressed : null]} onPress={onPress} accessibilityRole="button">
      <View style={st.avatar}><Text style={st.avatarText}>{(customer.nameAr || customer.code || '?').trim().charAt(0)}</Text></View>
      <View style={st.visitMain}>
        <Text style={st.visitName} numberOfLines={1}>{pick(customer.nameAr, customer.nameEn)}</Text>
        <Text style={st.visitMeta} numberOfLines={1}>
          {customer.address ?? customer.code}{customer.routeSequence != null ? ` · ${customer.routeSequence}` : ''}
        </Text>
      </View>
      <View style={st.chipDue}><Text style={[st.chipText, { color: category === 'ACTIVE' ? c.primary : c.danger }]} numberOfLines={1}>{money(customer.balance)}</Text></View>
      {customer.phone ? (
        <Pressable
          style={st.iconBtn}
          onPress={() => void Linking.openURL(`tel:${customer.phone}`)}
          accessibilityRole="button"
          accessibilityLabel={t('phone')}
          hitSlop={8}
        >
          <Ionicons name="call-outline" size={16} color={c.primary} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28 },
    center: { justifyContent: 'center', alignItems: 'center', gap: 12 },
    skeletonTall: { height: 120, borderRadius: 22, backgroundColor: c.cream, marginBottom: 12 },
    skeletonRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
    skeleton: { flex: 1, height: 64, borderRadius: 12, backgroundColor: c.cream },
    reminder: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.amber, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 12 },
    reminderText: { color: '#fff', fontSize: 12, fontFamily: font.bold, flex: 1 },
    header: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
    date: { color: c.sub, fontSize: 12, fontFamily: font.regular, marginBottom: 2 },
    hello: { color: c.text, fontSize: 21, fontFamily: font.extra },
    syncOk: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7, maxWidth: 150 },
    syncWait: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.amberSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7, maxWidth: 150 },
    syncOff: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.dangerSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7, maxWidth: 150 },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.primaryFill },
    syncText: { fontSize: 11.5, fontFamily: font.bold, color: c.primary, flexShrink: 1 },
    hero: { backgroundColor: c.primaryFill, borderRadius: 18, padding: 18, shadowColor: c.shadow, shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 5 },
    heroLabel: { color: 'rgba(255,255,255,0.82)', fontSize: 12, fontFamily: font.medium },
    heroValue: { color: '#fff', fontSize: 32, fontFamily: font.extra, marginTop: 2 },
    heroUnit: { fontSize: 13, fontFamily: font.semibold },
    heroDelta: { fontSize: 12, fontFamily: font.bold, marginTop: 4 },
    kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
    kpi: { width: '31%', minHeight: 70, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 9 },
    kpiHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    kpiLabel: { color: c.sub, fontSize: 11, fontFamily: font.bold, flexShrink: 1 },
    kpiValue: { color: c.text, fontSize: 14, fontFamily: font.extra, marginTop: 8 },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, marginTop: 10 },
    sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, marginBottom: 10, paddingHorizontal: 2 },
    sectionTitle: { color: c.text, fontSize: 15, fontFamily: font.extra },
    sectionLink: { color: c.primary, fontSize: 12, fontFamily: font.bold },
    cardTitle: { color: c.text, fontSize: 13, fontFamily: font.extra },
    cardSub: { color: c.sub, fontSize: 12, fontFamily: font.regular, marginTop: 3 },
    meta: { color: c.sub, fontSize: 12, fontFamily: font.regular, marginTop: 4 },
    error: { color: c.danger, fontSize: 12, fontFamily: font.bold, marginTop: 4 },
    chart: { flexDirection: 'row', alignItems: 'flex-end', height: 100, gap: 5, marginTop: 12 },
    chartCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
    bar: { width: '100%', backgroundColor: c.soft, borderTopLeftRadius: 4, borderTopRightRadius: 4, minHeight: 3 },
    barLabel: { color: c.sub, fontSize: 10, fontFamily: font.regular, marginTop: 4 },
    alertRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
    cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: c.primaryFill, borderRadius: 12, paddingVertical: 15, marginTop: 14 },
    ctaText: { color: '#fff', fontSize: 16, fontFamily: font.extra },
    quick: { flexDirection: 'row', gap: 8, marginTop: 8 },
    quickItem: { flex: 1, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 15, paddingVertical: 11, alignItems: 'center', gap: 5 },
    quickPressed: { backgroundColor: c.cream },
    quickLabel: { color: c.text, fontSize: 11, fontFamily: font.bold, maxWidth: 74, textAlign: 'center' },
    visit: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 11, marginBottom: 8 },
    visitPressed: { backgroundColor: c.cream },
    avatar: { width: 40, height: 40, borderRadius: 13, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
    avatarText: { color: c.primary, fontSize: 15, fontFamily: font.extra },
    visitMain: { flex: 1, minWidth: 0 },
    visitName: { color: c.text, fontSize: 13, fontFamily: font.extra },
    visitMeta: { color: c.sub, fontSize: 11.5, fontFamily: font.regular, marginTop: 3 },
    chipDue: { backgroundColor: c.dangerSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5, maxWidth: 96 },
    chipText: { fontSize: 11, fontFamily: font.bold },
    iconBtn: { width: 32, height: 32, borderRadius: 11, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    progressCard: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, marginTop: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    percentChip: { backgroundColor: c.soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    percentText: { color: c.primary, fontSize: 11.5, fontFamily: font.extra },
    track: { height: 6, backgroundColor: c.cream, borderRadius: 999, overflow: 'hidden', marginTop: 10 },
    fill: { height: '100%', backgroundColor: c.primaryFill, borderRadius: 999 },
    custodyCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, marginTop: 10 },
    custodyIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
    custodyValue: { color: c.text, fontSize: 15, fontFamily: font.extra, marginTop: 2 },
    repChip: { color: c.primary, fontSize: 11, fontFamily: font.bold, backgroundColor: c.soft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5 },
    smallBtn: { backgroundColor: c.primaryFill, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 },
    smallBtnText: { color: '#fff', fontFamily: font.bold, fontSize: 12 },
  });
}

import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { customerCategory, CustomerCategory } from '../core/dashboard';
import { CustomerLike, displayMoney } from '../core/fieldDay';
import { pendingNewCustomers, visitedTodayIds } from '../core/fieldOps';
import { useDebouncedValue } from '../core/hooks/useDebouncedValue';
import { normalizeText } from '../core/search';
import { Customer, RepProfile, VisitToday, local, store } from '../db/database';
import { OutboxItem } from '../core/outbox';
import { pick, t } from '../i18n';
import { useTheme } from './theme';

type Filter = 'all' | 'due' | 'overLimit' | 'notVisited' | 'new' | 'visited';

const FILTERS: { key: Filter; label: () => string }[] = [
  { key: 'all', label: () => t('allCustomers') },
  { key: 'due', label: () => t('dueOnly') },
  { key: 'overLimit', label: () => t('customerOverLimit') },
  { key: 'notVisited', label: () => t('notVisited') },
  { key: 'new', label: () => t('customerNew') },
  { key: 'visited', label: () => t('visitedFilter') },
];

const CATEGORY_LABEL: Record<CustomerCategory, () => string> = {
  NEW: () => t('customerNew'),
  OVER_LIMIT: () => t('customerOverLimit'),
  NOT_VISITED: () => t('customerNotVisited'),
  DUE: () => t('customerDue'),
  ACTIVE: () => t('customerActive'),
};

export function CustomersScreen({ onSell, onOpen, version }: {
  onSell: (customerId: string) => void;
  onOpen: (customerId: string) => void;
  version: number;
}) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [visits, setVisits] = useState<VisitToday[]>([]);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [rep, setRep] = useState<RepProfile | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const debounced = useDebouncedValue(q, 200);

  useEffect(() => {
    let alive = true;
    void Promise.all([local.customers(), local.visitsToday(), local.rep(), store.loadOutbox()])
      .then(([cs, vs, r, ob]) => {
        if (!alive) return;
        const pending = pendingNewCustomers(ob).map((p) => ({
          id: p.opId, code: p.code, nameAr: p.nameAr, nameEn: p.nameEn, phone: p.phone, address: p.address,
          creditLimit: '0.00', balance: '0.00', routeSequence: null,
        }));
        setCustomers([...cs, ...pending]);
        setNewIds(new Set(pending.map((p) => p.id)));
        setVisits(vs);
        setOutbox(ob);
        setRep(r);
        setLoaded(true);
        setError(false);
      })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [version]);

  const visited = useMemo(() => visitedTodayIds(visits, outbox), [visits, outbox]);

  const shown = useMemo(() => {
    const needle = normalizeText(debounced);
    return customers.filter((x) => {
      const category = customerCategory(x as CustomerLike, visited.has(x.id), newIds.has(x.id));
      if (filter === 'due' && category !== 'DUE' && category !== 'OVER_LIMIT') return false;
      if (filter === 'overLimit' && category !== 'OVER_LIMIT') return false;
      if (filter === 'notVisited' && category !== 'NOT_VISITED') return false;
      if (filter === 'new' && category !== 'NEW') return false;
      if (filter === 'visited' && !visited.has(x.id)) return false;
      if (!needle) return true;
      return normalizeText(`${x.code} ${x.nameAr} ${x.nameEn ?? ''} ${x.phone ?? ''}`).includes(needle);
    });
  }, [customers, debounced, filter, visited, newIds]);

  const onSale = useCallback((id: string) => onSell(id), [onSell]);
  const onOpenCustomer = useCallback((id: string) => onOpen(id), [onOpen]);
  const onCall = useCallback((phone: string) => { void Linking.openURL(`tel:${phone}`); }, []);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={st.header}>
        <View style={{ flex: 1 }}>
          <Text style={st.date}>{t('routeToday')}</Text>
          <Text style={st.title}>{t('customers')}</Text>
        </View>
        <View style={st.countChip}><Text style={st.countText}>{shown.length} / {customers.length}</Text></View>
      </View>

      <View style={st.search}>
        <Ionicons name="search-outline" size={18} color={c.sub} />
        <TextInput
          style={st.searchInput}
          placeholder={t('searchHint')}
          placeholderTextColor={c.sub}
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
          returnKeyType="search"
          maxLength={60}
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('clear')}>
            <Ionicons name="close-circle" size={18} color={c.sub} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        horizontal
        data={FILTERS}
        keyExtractor={(f) => f.key}
        style={st.filters}
        showsHorizontalScrollIndicator={false}
        renderItem={({ item }) => {
          const on = filter === item.key;
          return (
            <Pressable
              style={[st.filter, on ? st.filterOn : null]}
              onPress={() => setFilter(item.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[st.filterText, on ? st.filterTextOn : null]}>{item.label()}</Text>
            </Pressable>
          );
        }}
      />

      <FlatList
        data={shown}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={20}
        maxToRenderPerBatch={20}
        windowSize={7}
        removeClippedSubviews
        ListEmptyComponent={
          <View style={st.empty}>
            <Ionicons name={error ? 'alert-circle-outline' : loaded ? 'people-outline' : 'cloud-download-outline'} size={30} color={c.sub} />
            <Text style={st.emptyText}>{error ? t('loadFailed') : loaded ? (customers.length ? t('noResults') : t('noData')) : t('loading')}</Text>
            {rep && !error ? <Text style={st.emptySub}>{t('custody')}: {displayMoney(rep.custodyBalance)} {t('currency')}</Text> : null}
          </View>
        }
        renderItem={({ item }) => (
          <CustomerRow
            customer={item}
            category={customerCategory(item as CustomerLike, visited.has(item.id), newIds.has(item.id))}
            isVisited={visited.has(item.id)}
            st={st}
            c={c}
            onOpen={onOpenCustomer}
            onSale={onSale}
            onCall={onCall}
          />
        )}
      />
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
type Colors = ReturnType<typeof useTheme>['c'];

const CustomerRow = React.memo(function CustomerRow({ customer, category, isVisited, st, c, onOpen, onSale, onCall }: {
  customer: Customer;
  category: CustomerCategory;
  isVisited: boolean;
  st: Styles;
  c: Colors;
  onOpen: (id: string) => void;
  onSale: (id: string) => void;
  onCall: (phone: string) => void;
}) {
  const chipStyle = isVisited ? st.chipVisited : category === 'OVER_LIMIT' ? st.chipOver : category === 'ACTIVE' ? st.chipPaid : st.chipDue;
  const chipText = isVisited ? t('visited') : category === 'OVER_LIMIT' ? t('overLimit') : CATEGORY_LABEL[category]();
  const chipColor = isVisited ? c.sub : category === 'ACTIVE' ? c.primary : c.danger;
  const initial = (customer.nameAr || customer.code || '?').trim().charAt(0);
  return (
    <Pressable
      style={({ pressed }) => [st.card, pressed ? st.cardPressed : null]}
      onPress={() => onOpen(customer.id)}
      accessibilityRole="button"
      accessibilityLabel={pick(customer.nameAr, customer.nameEn)}
    >
      <View style={st.avatar}><Text style={st.avatarText}>{initial}</Text></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={st.nameRow}>
          <Text style={st.name} numberOfLines={1}>{pick(customer.nameAr, customer.nameEn)}</Text>
          <View style={chipStyle}><Text style={[st.chipText, { color: chipColor }]} numberOfLines={1}>{chipText}</Text></View>
        </View>
        <Text style={st.meta} numberOfLines={1}>
          {customer.code}{customer.address ? ` · ${customer.address}` : ''}{customer.phone ? ` · ${customer.phone}` : ''}
        </Text>
        <View style={st.moneyRow}>
          <Text style={st.money}>{t('balance')} <Text style={st.moneyValue}>{displayMoney(customer.balance)}</Text></Text>
          <Text style={st.money}>{t('creditLimit')} <Text style={st.moneyValue}>{displayMoney(customer.creditLimit)}</Text></Text>
        </View>
      </View>
      <View style={st.actions}>
        <Pressable style={st.actionBtn} onPress={() => onSale(customer.id)} accessibilityRole="button" accessibilityLabel={t('newSale')} hitSlop={6}>
          <Ionicons name="add" size={18} color={c.primary} />
        </Pressable>
        {customer.phone ? (
          <Pressable style={st.actionBtn} onPress={() => onCall(customer.phone!)} accessibilityRole="button" accessibilityLabel={t('phone')} hitSlop={6}>
            <Ionicons name="call-outline" size={16} color={c.primary} />
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
});

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10, gap: 10 },
    date: { color: c.sub, fontSize: 12, fontFamily: font.regular, marginBottom: 2 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra },
    countChip: { backgroundColor: c.soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
    countText: { color: c.primary, fontSize: 11.5, fontFamily: font.bold },
    search: {
      flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderWidth: 1,
      borderColor: c.border, borderRadius: 12, paddingHorizontal: 14, height: 48, marginHorizontal: 16,
    },
    searchInput: { flex: 1, color: c.text, fontSize: 13, fontFamily: font.regular, paddingVertical: 0 },
    filters: { paddingHorizontal: 16, paddingBottom: 10, flexGrow: 0 },
    filter: { borderWidth: 1, borderColor: c.border, backgroundColor: c.card, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, marginEnd: 7 },
    filterOn: { backgroundColor: c.primaryFill, borderColor: c.primaryFill },
    filterText: { color: c.sub, fontSize: 11.5, fontFamily: font.bold },
    filterTextOn: { color: '#fff' },
    card: {
      flexDirection: 'row', alignItems: 'flex-start', gap: 11, backgroundColor: c.card, borderWidth: 1,
      borderColor: c.border, borderRadius: 12, padding: 13, marginBottom: 8,
    },
    cardPressed: { backgroundColor: c.cream },
    avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
    avatarText: { color: c.primary, fontSize: 16, fontFamily: font.extra },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: { color: c.text, fontSize: 13, fontFamily: font.extra, flexShrink: 1 },
    meta: { color: c.sub, fontSize: 11.5, fontFamily: font.regular, marginTop: 3 },
    moneyRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
    money: { color: c.sub, fontSize: 11.5, fontFamily: font.regular },
    moneyValue: { color: c.text, fontSize: 12, fontFamily: font.bold },
    chipDue: { backgroundColor: c.dangerSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
    chipPaid: { backgroundColor: c.soft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
    chipOver: { backgroundColor: c.dangerSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
    chipVisited: { backgroundColor: c.cream, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
    chipText: { fontSize: 11, fontFamily: font.bold },
    actions: { gap: 6 },
    actionBtn: { width: 34, height: 34, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    empty: { alignItems: 'center', gap: 8, paddingTop: 60 },
    emptyText: { color: c.sub, fontSize: 13, fontFamily: font.regular, textAlign: 'center' },
    emptySub: { color: c.sub, fontSize: 12, fontFamily: font.regular },
  });
}

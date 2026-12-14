import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Allocation, OpenChargesResponse, allocationReceiptLines, distributeCollection } from '../core/collectionAllocation';
import { displayMoney } from '../core/fieldDay';
import { get } from '../api/client';
import { OutboxItem } from '../core/outbox';
import { isValidMoney, isValidDate, moneyFromInput } from '../core/validation';
import { Receipt } from '../core/receipts';
import { Customer, local, receiptsAll, saveOperation, store } from '../db/database';
import { pick, t } from '../i18n';
import { useDebouncedValue } from '../core/hooks/useDebouncedValue';
import { normalizeText } from '../core/search';
import { useTheme } from './theme';

/** Collections are always saved locally first; the server remains the authority on the posted voucher. */
export function CollectionScreen({ onSaved, customerId }: { onSaved: () => void; customerId?: string | null }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customer, setCustomer] = useState<string | null>(customerId ?? null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState<Receipt[]>([]);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<OpenChargesResponse | null | 'offline'>(null);
  const saving = useRef(false);
  const debounced = useDebouncedValue(q, 200);

  useEffect(() => {
    void Promise.all([local.customers(), receiptsAll(), store.loadOutbox()]).then(([cs, rs, ob]) => {
      const pending = new Set(ob.filter((o) => o.type === 'COLLECTION' && o.status === 'PENDING').map((o) => o.opId));
      setCustomers(cs);
      setRecent(rs.filter((r) => r.kind === 'COLLECTION').slice(-8).reverse());
      setPendingIds(pending);
    });
  }, []);

  // Open invoices come from the server (online only); offline the distribution is simply not shown.
  useEffect(() => {
    setOpen(null);
    if (!customer) return;
    let cancelled = false;
    get<OpenChargesResponse>(`/sync/customers/${customer}/open-charges`)
      .then((r) => { if (!cancelled) setOpen(r); })
      .catch(() => { if (!cancelled) setOpen('offline'); });
    return () => { cancelled = true; };
  }, [customer]);

  const dist = useMemo(() => {
    if (!open || open === 'offline' || !isValidMoney(amount, false)) return null;
    try { return distributeCollection(open.charges, moneyFromInput(amount)); } catch { return null; }
  }, [open, amount]);

  const who = customers.find((x) => x.id === customer) ?? null;
  const matches = useMemo(() => {
    const needle = normalizeText(debounced);
    const list = needle
      ? customers.filter((x) => normalizeText(`${x.code} ${x.nameAr} ${x.nameEn ?? ''} ${x.phone ?? ''}`).includes(needle))
      : customers;
    return list.slice(0, 50);
  }, [customers, debounced]);

  async function save() {
    if (saving.current) return;
    if (!customer) return Alert.alert(t('selectCustomer'));
    if (!isValidMoney(amount, false)) return Alert.alert(t('amount'));
    if (!isValidDate(date)) return Alert.alert(t('date'));
    const now = new Date();
    const opId = Crypto.randomUUID();
    const value = moneyFromInput(amount);
    const item: OutboxItem = {
      opId,
      type: 'COLLECTION',
      clientCreatedAt: now.toISOString(),
      status: 'PENDING',
      error: null,
      attempts: 0,
      payload: {
        customerId: customer,
        amount: value,
        date,
        ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}),
      },
    };
    const receipt: Receipt = {
      opId,
      kind: 'COLLECTION',
      date,
      createdAt: now.toISOString(),
      customerId: customer,
      customerName: who ? pick(who.nameAr, who.nameEn) : null,
      lines: dist ? allocationReceiptLines(dist, { charge: t('collectionCharge'), advance: t('collectionAdvance') }) : [],
      total: value,
    };
    saving.current = true;
    try {
      await saveOperation(item, receipt);
    } catch {
      saving.current = false;
      return Alert.alert(t('saveFailed'));
    }
    setPendingIds((prev) => new Set(prev).add(opId));
    setRecent((prev) => [receipt, ...prev].slice(0, 8));
    setAmount('');
    setNote('');
    setCustomer(null);
    saving.current = false;
    Alert.alert(t('savedOffline'), `${t('ref')}: ${opId.slice(0, 8)}`);
    onSaved();
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <Text style={st.title}>{t('collection')}</Text>

      {who ? (
        <View style={st.customerCard}>
          <View style={st.avatar}><Text style={st.avatarText}>{(who.nameAr || who.code).trim().charAt(0)}</Text></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.customerName} numberOfLines={1}>{pick(who.nameAr, who.nameEn)}</Text>
            <Text style={st.meta} numberOfLines={1}>{t('balance')}: {displayMoney(who.balance)} · {t('creditLimit')}: {displayMoney(who.creditLimit)}</Text>
          </View>
          <Pressable onPress={() => setCustomer(null)} hitSlop={8} accessibilityRole="button"><Text style={st.change}>{t('change')}</Text></Pressable>
        </View>
      ) : (
        <View style={st.card}>
          <Text style={st.cardTitle}>{t('selectCustomer')}</Text>
          <View style={st.search}>
            <Ionicons name="search-outline" size={17} color={c.sub} />
            <TextInput style={st.searchInput} placeholder={t('searchHint')} placeholderTextColor={c.sub} value={q} onChangeText={setQ} autoCorrect={false} maxLength={60} />
          </View>
          <FlatList
            data={matches}
            keyExtractor={(x) => x.id}
            style={{ maxHeight: 240 }}
            initialNumToRender={15}
            windowSize={5}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable style={st.personRow} onPress={() => setCustomer(item.id)} accessibilityRole="button">
                <Text style={st.personName} numberOfLines={1}>{pick(item.nameAr, item.nameEn)}</Text>
                <Text style={st.personMeta}>{displayMoney(item.balance)}</Text>
              </Pressable>
            )}
            ListEmptyComponent={<Text style={st.meta}>{t('noResults')}</Text>}
          />
        </View>
      )}

      <View style={st.card}>
        <Text style={st.cardTitle}>{t('amount')}</Text>
        <TextInput
          style={st.amountInput}
          placeholder="0.00"
          placeholderTextColor={c.sub}
          keyboardType="decimal-pad"
          maxLength={19}
          value={amount}
          onChangeText={setAmount}
        />
        <Text style={st.label}>{t('date')}</Text>
        <TextInput style={st.input} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor={c.sub} autoCapitalize="none" maxLength={10} />
        <Text style={st.label}>{t('customerNotes')}</Text>
        <TextInput style={[st.input, { height: 70, textAlignVertical: 'top' }]} value={note} onChangeText={setNote} placeholder={t('customerNotes')} placeholderTextColor={c.sub} multiline maxLength={300} />
        {customer && open ? (
          <View style={st.distBox}>
            <Text style={st.label}>{t('collectionDistribution')}</Text>
            {open === 'offline' ? <Text style={st.sub}>{t('collectionOffline')}</Text>
              : open.charges.length === 0 ? <Text style={st.sub}>{t('collectionNoOpen')}</Text>
              : (dist?.allocations ?? []).map((a: Allocation) => (
                <View key={a.ref} style={st.recentRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.meta} numberOfLines={1}>{t('collectionCharge')} {a.ref} · {a.date}</Text>
                    <Text style={st.sub}>{t('collectionLeft')}: {displayMoney(a.remainingAfter)}</Text>
                  </View>
                  <Text style={st.money}>{displayMoney(a.applied)}</Text>
                </View>
              ))}
            {dist && Number(dist.advance) > 0 ? (
              <View style={st.recentRow}><Text style={[st.meta, { flex: 1 }]}>{t('collectionAdvance')}</Text><Text style={st.money}>{displayMoney(dist.advance)}</Text></View>
            ) : null}
          </View>
        ) : null}
        <Pressable style={[st.button, (!customer || !amount) ? st.buttonDisabled : null]} onPress={() => void save()} disabled={!customer || !amount} accessibilityRole="button">
          <Text style={st.buttonText}>{t('collection')}</Text>
        </Pressable>
        <Text style={st.estimate}>{t('estimate')}</Text>
      </View>

      {recent.length > 0 ? (
        <View style={st.card}>
          <Text style={st.cardTitle}>{t('recentCollections')}</Text>
          {recent.map((r) => (
            <View key={r.opId} style={st.recentRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.meta} numberOfLines={1}>{r.customerName ?? '—'}</Text>
                <Text style={st.sub}>{r.date} · {r.opId.slice(0, 8)}{pendingIds.has(r.opId) ? ` · ${t('pending')}` : ''}</Text>
              </View>
              <Text style={st.money}>{displayMoney(r.total)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra, marginBottom: 14 },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginBottom: 10 },
    cardTitle: { color: c.text, fontSize: 13, fontFamily: font.extra, marginBottom: 8 },
    customerCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginBottom: 10 },
    avatar: { width: 42, height: 42, borderRadius: 10, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
    avatarText: { color: c.primary, fontSize: 16, fontFamily: font.extra },
    customerName: { color: c.text, fontSize: 13, fontFamily: font.extra },
    meta: { color: c.sub, fontSize: 10, fontFamily: font.regular, marginTop: 3 },
    sub: { color: c.sub, fontSize: 9, fontFamily: font.regular, marginTop: 2 },
    label: { color: c.sub, fontSize: 10, fontFamily: font.bold, marginTop: 10, marginBottom: 4 },
    change: { color: c.primary, fontSize: 10, fontFamily: font.bold },
    search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.bg, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 12, height: 42, marginBottom: 10 },
    searchInput: { flex: 1, color: c.text, fontSize: 12, fontFamily: font.regular, paddingVertical: 0 },
    personRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border },
    personName: { color: c.text, fontSize: 12, fontFamily: font.bold, flexShrink: 1 },
    personMeta: { color: c.sub, fontSize: 10, fontFamily: font.regular },
    amountInput: { backgroundColor: c.bg, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 14, fontSize: 24, fontFamily: font.extra, textAlign: 'center', marginBottom: 4 },
    input: { backgroundColor: c.bg, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, fontSize: 14, fontFamily: font.regular },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 12 },
    buttonDisabled: { opacity: 0.45 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
    distBox: { marginTop: 12, gap: 6 },
    estimate: { color: c.sub, fontSize: 9, fontFamily: font.regular, marginTop: 8 },
    recentRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderColor: c.border },
    money: { color: c.text, fontSize: 12, fontFamily: font.bold },
  });
}

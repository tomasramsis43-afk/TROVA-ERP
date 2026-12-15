import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ContractView, checkCollection, missingCartridges, pendingContractOps, takeCartridges, viewContract } from '../core/contracts';
import { displayMoney, todayISO } from '../core/fieldDay';
import { OutboxItem } from '../core/outbox';
import { Receipt } from '../core/receipts';
import { isValidDate, isValidMoney, moneyFromInput } from '../core/validation';
import { installmentReminder, whatsappLink } from '../core/whatsapp';
import { Customer, enqueue, local, saveOperation, store } from '../db/database';
import { pick, t } from '../i18n';
import { useTheme } from './theme';

const today = () => todayISO();

/**
 * One contract in the field: what is still owed, collecting an installment into the technician's custody and
 * confirming a maintenance visit. Both are saved on the phone first and sent with the next sync.
 */
export function ContractScreen({ contractId, onBack, onSaved }: { contractId: string; onBack: () => void; onSaved: () => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [view, setView] = useState<ContractView | null | 'missing'>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const saving = useRef(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [visitDate, setVisitDate] = useState(today());

  const load = useCallback(async () => {
    const [contracts, outbox, customers] = await Promise.all([local.contracts(), store.loadOutbox(), local.customers()]);
    const found = contracts.find((x) => x.id === contractId);
    if (!found) return setView('missing');
    const v = viewContract(found, pendingContractOps(outbox), today());
    setView(v);
    setCustomer(customers.find((x) => x.id === found.customerId) ?? null);
    setAmount((prev) => prev || (v.nextDue ? v.nextDue.open.replace(/\.00$/, '') : ''));
  }, [contractId]);

  useEffect(() => { void load(); }, [load]);

  if (view === null) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  if (view === 'missing') {
    return (
      <View style={[st.content, { flex: 1, backgroundColor: c.bg }]}>
        <Back onBack={onBack} st={st} color={c.primary} />
        <Text style={st.meta}>{t('contractNotOnPhone')}</Text>
      </View>
    );
  }
  const k = view.contract;
  const customerName = customer ? pick(customer.nameAr, customer.nameEn) : '—';

  async function collect() {
    if (saving.current || view === null || view === 'missing') return;
    if (!isValidMoney(amount, false)) return Alert.alert(t('amount'));
    const check = checkCollection(moneyFromInput(amount), view.owed);
    if (check === 'INVALID') return Alert.alert(t('amount'));
    if (check === 'TOO_MUCH') return Alert.alert(t('contractTooMuch'));
    if (!isValidDate(date)) return Alert.alert(t('date'));
    const now = new Date();
    const opId = Crypto.randomUUID();
    const value = moneyFromInput(amount);
    const item: OutboxItem = {
      opId, type: 'CONTRACT_COLLECTION', clientCreatedAt: now.toISOString(), status: 'PENDING', error: null, attempts: 0,
      payload: { contractId: k.id, amount: value, date, ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}) },
    };
    // Kept as an ordinary collection receipt, so it counts in the day's collections and the cash expected at closing.
    const receipt: Receipt = {
      opId, kind: 'COLLECTION', date, createdAt: now.toISOString(), customerId: k.customerId, customerName,
      lines: [{ name: `${t('contractNo')} #${k.number}`, quantity: '1', amount: value }], total: value,
    };
    saving.current = true;
    try {
      await saveOperation(item, receipt);
    } catch {
      saving.current = false;
      return Alert.alert(t('saveFailed'));
    }
    saving.current = false;
    setAmount('');
    setNote('');
    Alert.alert(t('contractCollected'), `${t('ref')}: ${opId.slice(0, 8)}`);
    onSaved();
    await load();
  }

  async function confirmVisit(visitId: string) {
    if (saving.current || view === null || view === 'missing') return;
    if (!isValidDate(visitDate)) return Alert.alert(t('date'));
    if (visitDate > today()) return Alert.alert(t('contractVisitFuture'));
    if (visitDate < view.contract.contractDate) return Alert.alert(t('contractVisitDate'));
    const visit = view.visits.find((v) => v.id === visitId);
    const van = await local.vanStock();
    if (visit) {
      const missing = missingCartridges(visit.stages, van);
      if (missing.length) {
        const products = new Map((await local.products()).map((p) => [p.id, p]));
        return Alert.alert(t('contractVisitNoStock'), missing.map((id) => (products.get(id) ? pick(products.get(id)!.nameAr, products.get(id)!.nameEn) : id)).join('\n'));
      }
    }
    saving.current = true;
    const opId = Crypto.randomUUID();
    try {
      await enqueue({ opId, type: 'CONTRACT_VISIT', clientCreatedAt: new Date().toISOString(), status: 'PENDING', error: null, attempts: 0, payload: { visitId, doneAt: visitDate } });
      if (visit) await local.setVanStock(takeCartridges(visit.stages, van));
    } catch {
      saving.current = false;
      return Alert.alert(t('saveFailed'));
    }
    saving.current = false;
    setConfirming(null);
    Alert.alert(t('contractVisitSaved'), `${t('ref')}: ${opId.slice(0, 8)}`);
    onSaved();
    await load();
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <Back onBack={onBack} st={st} color={c.primary} />
      <Text style={st.title}>{t('contractNo')} #{k.number}</Text>
      <Text style={st.meta}>
        {customerName} · {t(k.kind === 'DEVICE_SALE' ? 'kindDEVICE_SALE' : 'kindMAINTENANCE')}{k.filterName ? ` · ${pick(k.filterName.nameAr, k.filterName.nameEn)}` : ''}
      </Text>

      <View style={st.summary}>
        <View style={{ flex: 1 }}>
          <Text style={st.label}>{t('contractOwed')}</Text>
          <Text style={st.big}>{displayMoney(view.owed)} <Text style={st.meta}>{t('currency')}</Text></Text>
        </View>
        {view.nextDue ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={st.label}>{t('contractNextDue')}</Text>
            <Text style={[st.money, view.nextDue.overdue ? { color: c.danger } : null]}>{displayMoney(view.nextDue.open)}</Text>
            <Text style={[st.meta, view.nextDue.overdue ? { color: c.danger } : null]}>{view.nextDue.dueDate}{view.nextDue.overdue ? ` · ${t('contractOverdue')}` : ''}</Text>
          </View>
        ) : null}
      </View>
      {view.nextDue ? (() => {
        const link = whatsappLink(customer?.phone, installmentReminder({ name: customer?.nameAr ?? '', contractNo: k.number, amount: displayMoney(view.nextDue.open), dueDate: view.nextDue.dueDate, overdue: view.nextDue.overdue }));
        return link ? (
          <Pressable style={st.waBtn} onPress={() => void Linking.openURL(link).catch(() => Alert.alert(t('whatsappMissing')))} accessibilityRole="link">
            <Ionicons name="logo-whatsapp" size={16} color={c.primary} />
            <Text style={st.waText}>{t('whatsappRemind')}</Text>
          </Pressable>
        ) : null;
      })() : null}
      {view.pendingCollected !== '0.00' ? <Text style={st.pending}>{t('contractPendingCollected')}: {displayMoney(view.pendingCollected)}</Text> : null}
      {view.pendingVisits > 0 ? <Text style={st.pending}>{t('contractPendingVisits')}: {view.pendingVisits}</Text> : null}

      {view.visits.length > 0 ? (
        <View style={st.card}>
          <Text style={st.cardTitle}>{t('contractVisits')}</Text>
          {view.visits.map((v) => (
            <React.Fragment key={v.id}>
            <View style={st.visit}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[st.rowTitle, v.overdue ? { color: c.danger } : null]}>{t('contractVisit')} {v.sequence} · {v.plannedDate}{v.overdue ? ` · ${t('contractOverdue')}` : ''}</Text>
                <Text style={st.meta}>{t('contractStages')}: {v.stages.map((s) => `${s.stageNo}. ${pick(s.nameAr, s.nameEn)}`).join('، ') || '—'}</Text>
              </View>
              <Pressable style={st.smallBtn} onPress={() => { setConfirming(confirming === v.id ? null : v.id); setVisitDate(today()); }} accessibilityRole="button" accessibilityLabel={`${t('contractConfirmVisit')} ${v.sequence}`}>
                <Ionicons name="checkmark" size={15} color="#fff" />
                <Text style={st.smallBtnText}>{t('contractConfirmVisit')}</Text>
              </Pressable>
            </View>
            {confirming === v.id ? (
              <View style={st.confirm}>
                <Text style={st.meta}>{t('contractConfirmVisitQ')}</Text>
                <Text style={st.label}>{t('contractVisitDate')}</Text>
                <TextInput style={st.input} value={visitDate} onChangeText={setVisitDate} placeholder="YYYY-MM-DD" placeholderTextColor={c.sub} autoCapitalize="none" maxLength={10} />
                <Pressable style={st.button} onPress={() => void confirmVisit(v.id)} accessibilityRole="button">
                  <Text style={st.buttonText}>{t('contractConfirmVisit')}</Text>
                </Pressable>
              </View>
            ) : null}
            </React.Fragment>
          ))}
        </View>
      ) : null}

      {view.installments.length > 0 ? (
        <View style={st.card}>
          <Text style={st.cardTitle}>{t('contractCollect')}</Text>
          <TextInput style={st.amountInput} placeholder="0.00" placeholderTextColor={c.sub} keyboardType="decimal-pad" maxLength={19} value={amount} onChangeText={setAmount} accessibilityLabel={t('amount')} />
          <Text style={st.label}>{t('date')}</Text>
          <TextInput style={st.input} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor={c.sub} autoCapitalize="none" maxLength={10} />
          <Text style={st.label}>{t('customerNotes')}</Text>
          <TextInput style={st.input} value={note} onChangeText={setNote} placeholder={t('customerNotes')} placeholderTextColor={c.sub} maxLength={300} />
          <Pressable style={[st.button, !amount ? st.disabled : null]} onPress={() => void collect()} disabled={!amount} accessibilityRole="button">
            <Text style={st.buttonText}>{t('contractCollect')}</Text>
          </Pressable>
          <Text style={st.meta}>{t('contractCollectHint')}</Text>
        </View>
      ) : null}

      {view.installments.length > 0 ? (
        <View style={st.card}>
          <Text style={st.cardTitle}>{t('contractInstallments')}</Text>
          {view.installments.map((i) => (
            <View key={i.id} style={st.row}>
              <Text style={[st.rowTitle, i.overdue ? { color: c.danger } : null]}>{t('contractInstallment')} {i.sequence} · {i.dueDate}</Text>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={st.money}>{displayMoney(i.open)}</Text>
                {i.paidAmount !== '0.00' ? <Text style={st.meta}>{t('contractPaidPart')} {displayMoney(i.paidAmount)}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <Text style={st.meta}>{t('contractOfflineNote')}</Text>
    </ScrollView>
  );
}

function Back({ onBack, st, color }: { onBack: () => void; st: ReturnType<typeof makeStyles>; color: string }) {
  return (
    <Pressable style={st.back} onPress={onBack} accessibilityRole="button">
      <Ionicons name="chevron-forward" size={18} color={color} />
      <Text style={st.backText}>{t('contracts')}</Text>
    </Pressable>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    back: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8, alignSelf: 'flex-start' },
    backText: { color: c.primary, fontSize: 12, fontFamily: font.bold },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra },
    meta: { color: c.sub, fontSize: 11.5, fontFamily: font.regular, marginTop: 3 },
    pending: { color: c.primary, fontSize: 11.5, fontFamily: font.bold, marginTop: 6 },
    summary: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, marginTop: 12 },
    label: { color: c.sub, fontSize: 11.5, fontFamily: font.bold, marginTop: 8, marginBottom: 4 },
    big: { color: c.text, fontSize: 24, fontFamily: font.extra },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginTop: 10 },
    cardTitle: { color: c.text, fontSize: 13, fontFamily: font.extra, marginBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 7, borderTopWidth: 1, borderColor: c.border },
    rowTitle: { color: c.text, fontSize: 12, fontFamily: font.bold },
    money: { color: c.text, fontSize: 13, fontFamily: font.bold },
    confirm: { paddingBottom: 8 },
    visit: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: c.border },
    smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.primaryFill, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
    smallBtnText: { color: '#fff', fontSize: 12, fontFamily: font.bold },
    amountInput: { backgroundColor: c.bg, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 14, fontSize: 24, fontFamily: font.extra, textAlign: 'center' },
    input: { backgroundColor: c.bg, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, fontSize: 14, fontFamily: font.regular },
    waBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingVertical: 10, marginTop: 10 },
    waText: { color: c.primary, fontSize: 12, fontFamily: font.bold },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 12, marginBottom: 6 },
    disabled: { opacity: 0.45 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
  });
}

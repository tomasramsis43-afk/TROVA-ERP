import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ContractView, dueWork, pendingContractOps, viewContract } from '../core/contracts';
import { displayMoney } from '../core/fieldDay';
import { Customer, local, store } from '../db/database';
import { pick, t } from '../i18n';
import { useTheme } from './theme';

const today = () => new Date().toISOString().slice(0, 10);

/** Loads the technician's contracts as they stand now: the last sync minus what this phone did since. */
export async function loadContractViews(): Promise<ContractView[]> {
  const [contracts, outbox] = await Promise.all([local.contracts(), store.loadOutbox()]);
  const pending = pendingContractOps(outbox);
  return contracts.map((c) => viewContract(c, pending, today()));
}

/** What the technician has to collect and which maintenance visits are due, from the phone's own data. */
export function ContractsScreen({ version, onOpen }: { version: number; onOpen: (contractId: string) => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [views, setViews] = useState<ContractView[] | null>(null);
  const [customers, setCustomers] = useState<Map<string, Customer>>(new Map());

  useEffect(() => {
    void Promise.all([loadContractViews(), local.customers()]).then(([vs, cs]) => {
      setViews(vs);
      setCustomers(new Map(cs.map((x) => [x.id, x])));
    });
  }, [version]);

  const due = useMemo(() => (views ? dueWork(views, today()) : null), [views]);
  const who = (v: ContractView) => {
    const cu = customers.get(v.contract.customerId);
    return cu ? pick(cu.nameAr, cu.nameEn) : '—';
  };
  const open = (views ?? []).filter((v) => v.installments.length > 0 || v.visits.length > 0);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content}>
      <Text style={st.title}>{t('contracts')}</Text>
      <Text style={st.meta}>{t('contractsDueHint')}</Text>
      {views && views.length === 0 ? <View style={st.card}><Text style={st.meta}>{t('contractsNone')}</Text></View> : null}

      {due && views && views.length > 0 ? (
        <>
          <View style={st.card}>
            <Text style={st.cardTitle}>{t('contractsDueInstallments')} ({due.installments.length})</Text>
            {due.installments.length === 0 ? <Text style={st.meta}>{t('contractsNothingDue')}</Text> : null}
            {due.installments.map(({ view, installment }) => (
              <Pressable key={installment.id} style={st.row} onPress={() => onOpen(view.contract.id)} accessibilityRole="button">
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.rowTitle} numberOfLines={1}>{who(view)}</Text>
                  <Text style={[st.meta, installment.overdue ? { color: c.danger } : null]}>
                    {t('contractNo')} #{view.contract.number} · {t('contractInstallment')} {installment.sequence} · {installment.dueDate}{installment.overdue ? ` · ${t('contractOverdue')}` : ''}
                  </Text>
                </View>
                <Text style={st.money}>{displayMoney(installment.open)}</Text>
              </Pressable>
            ))}
          </View>

          <View style={st.card}>
            <Text style={st.cardTitle}>{t('contractsDueVisits')} ({due.visits.length})</Text>
            {due.visits.length === 0 ? <Text style={st.meta}>{t('contractsNothingDue')}</Text> : null}
            {due.visits.map(({ view, visit }) => (
              <Pressable key={visit.id} style={st.row} onPress={() => onOpen(view.contract.id)} accessibilityRole="button">
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.rowTitle} numberOfLines={1}>{who(view)}</Text>
                  <Text style={[st.meta, visit.overdue ? { color: c.danger } : null]}>
                    {visit.plannedDate}{visit.overdue ? ` · ${t('contractOverdue')}` : ''} · {visit.stages.map((s) => pick(s.nameAr, s.nameEn)).join('، ')}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>

          <View style={st.card}>
            <Text style={st.cardTitle}>{t('contractsAll')} ({open.length})</Text>
            {open.map((v) => (
              <Pressable key={v.contract.id} style={st.row} onPress={() => onOpen(v.contract.id)} accessibilityRole="button">
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.rowTitle} numberOfLines={1}>{who(v)}</Text>
                  <Text style={st.meta}>{t('contractNo')} #{v.contract.number} · {t(v.contract.kind === 'DEVICE_SALE' ? 'kindDEVICE_SALE' : 'kindMAINTENANCE')}</Text>
                </View>
                <Text style={st.money}>{displayMoney(v.owed)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra },
    meta: { color: c.sub, fontSize: 10, fontFamily: font.regular, marginTop: 3 },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginTop: 10 },
    cardTitle: { color: c.text, fontSize: 13, fontFamily: font.extra, marginBottom: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, borderTopWidth: 1, borderColor: c.border },
    rowTitle: { color: c.text, fontSize: 12, fontFamily: font.bold },
    money: { color: c.text, fontSize: 13, fontFamily: font.bold },
  });
}

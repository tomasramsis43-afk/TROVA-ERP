import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { custodyByDay, custodyMovements } from '../core/custody';
import { displayMoney } from '../core/fieldDay';
import { RepProfile, local, receiptsAll } from '../db/database';
import { Key, t } from '../i18n';
import { Receipt } from '../core/receipts';
import { useTheme } from './theme';

const KIND: Record<Receipt['kind'], Key> = {
  CASH_SALE: 'cashSales', CREDIT_SALE: 'creditSales', RETURN_GOOD: 'returnsGood', RETURN_DAMAGED: 'returnsDamaged',
  COLLECTION: 'collections', EXPENSE: 'expensesLabel',
};

/** Custody (cash in hand): the server balance as of the last sync plus the local cash movements since. */
export function CustodyScreen({ version }: { version: number }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [rep, setRep] = useState<RepProfile | null>(null);
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, all] = await Promise.all([local.rep(), receiptsAll()]);
      setRep(r);
      setReceipts(all);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load, version]);

  const today = new Date().toISOString().slice(0, 10);
  const days = useMemo(() => custodyByDay(receipts ?? []), [receipts]);
  const movements = useMemo(() => custodyMovements(receipts ?? []).slice(0, 30), [receipts]);
  const todayRow = days.find((d) => d.date === today);

  if (failed) return <View style={st.center}><Text style={st.sub}>{t('loadFailed')}</Text></View>;
  if (!receipts) return <View style={st.center}><ActivityIndicator color={c.primary} /></View>;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content}>
      <Text style={st.title}>{t('custodyTitle')}</Text>

      <View style={st.hero}>
        <Text style={st.sub}>{t('custodyServerBalance')}</Text>
        <Text style={st.big}>{rep ? displayMoney(rep.custodyBalance) : '—'} <Text style={st.sub}>{t('currency')}</Text></Text>
      </View>

      <Text style={st.section}>{t('custodyToday')}</Text>
      <View style={st.card}>
        <View style={st.line}><Text style={st.sub}>{t('custodyIn')}</Text><Text style={st.pos}>{todayRow?.moneyIn ?? '0.00'}</Text></View>
        <View style={st.line}><Text style={st.sub}>{t('custodyOut')}</Text><Text style={st.neg}>{todayRow?.moneyOut ?? '0.00'}</Text></View>
        <View style={st.line}><Text style={st.text}>{t('custodyNet')}</Text><Text style={st.text}>{todayRow?.net ?? '0.00'}</Text></View>
      </View>

      <Text style={st.section}>{t('custodyDays')}</Text>
      {days.length === 0 ? <Text style={st.sub}>{t('custodyNone')}</Text> : days.slice(0, 7).map((d) => (
        <View key={d.date} style={[st.card, st.line]}>
          <Text style={st.text}>{d.date}</Text>
          <Text style={st.sub}>{t('custodyIn')} {d.moneyIn} · {t('custodyOut')} {d.moneyOut}</Text>
          <Text style={st.text}>{d.net}</Text>
        </View>
      ))}

      <Text style={st.section}>{t('custodyMovements')}</Text>
      {movements.map((m) => (
        <View key={m.opId} style={[st.card, st.line]}>
          <View style={{ flex: 1 }}>
            <Text style={st.text}>{t(KIND[m.kind])}</Text>
            <Text style={st.sub}>{m.customerName ?? '—'} · {m.date}</Text>
          </View>
          <Text style={m.amount.startsWith('-') ? st.neg : st.pos}>{m.amount}</Text>
        </View>
      ))}
      <Text style={[st.sub, { marginTop: 10 }]}>{t('estimate')}</Text>
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra, letterSpacing: -0.4, marginBottom: 14 },
    hero: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 20, padding: 16, gap: 4 },
    big: { color: c.text, fontSize: 28, fontFamily: font.extra },
    section: { color: c.sub, fontSize: 11, fontFamily: font.bold, marginTop: 18, marginBottom: 8 },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 16, padding: 12, marginBottom: 8, gap: 6 },
    line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    text: { color: c.text, fontSize: 13, fontFamily: font.bold },
    sub: { color: c.sub, fontSize: 11, fontFamily: font.regular },
    pos: { color: c.primary, fontSize: 13, fontFamily: font.bold },
    neg: { color: c.danger, fontSize: 13, fontFamily: font.bold },
  });
}

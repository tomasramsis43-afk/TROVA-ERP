import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FilterView, dueCartridges } from '../core/filters';
import { Customer, local } from '../db/database';
import { pick, t } from '../i18n';
import { loadFilterViews } from './CustomerFilters';
import { useTheme } from './theme';

const today = () => new Date().toISOString().slice(0, 10);

/** The customers whose cartridges are due, from the phone's own data; a row opens the customer to record the change. */
export function CartridgesScreen({ version, onCustomer }: { version: number; onCustomer: (customerId: string) => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [views, setViews] = useState<FilterView[] | null>(null);
  const [customers, setCustomers] = useState<Map<string, Customer>>(new Map());

  useEffect(() => {
    void Promise.all([loadFilterViews(), local.customers()]).then(([vs, cs]) => {
      setViews(dueCartridges(vs, today()));
      setCustomers(new Map(cs.map((x) => [x.id, x])));
    });
  }, [version]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content}>
      <Text style={st.title}>{t('cartridges')}</Text>
      <Text style={st.meta}>{t('cartridgesDueHint')}</Text>
      {views && views.length === 0 ? <View style={st.card}><Text style={st.meta}>{t('cartridgesNone')}</Text></View> : null}
      {(views ?? []).map((v) => {
        const cu = customers.get(v.filter.customerId);
        return (
          <Pressable key={v.filter.id} style={st.card} onPress={() => onCustomer(v.filter.customerId)} accessibilityRole="button">
            <Text style={st.rowTitle} numberOfLines={1}>{cu ? pick(cu.nameAr, cu.nameEn) : '—'}</Text>
            <Text style={st.meta}>{pick(v.filter.model.nameAr, v.filter.model.nameEn)}{cu?.address ? ` · ${cu.address}` : ''}</Text>
            {v.dueStages.map((s) => (
              <View key={s.stageNo} style={st.row}>
                <Text style={[st.stage, { color: s.state === 'OVERDUE' ? c.danger : c.text }]}>{s.stageNo}. {pick(s.nameAr, s.nameEn)}</Text>
                <Text style={[st.meta, { color: s.state === 'OVERDUE' ? c.danger : c.sub }]}>{s.dueDate}{s.state === 'OVERDUE' ? ` · ${t('stateOVERDUE')}` : ''}</Text>
              </View>
            ))}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra },
    meta: { color: c.sub, fontSize: 10, fontFamily: font.regular, marginTop: 3 },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginTop: 10 },
    rowTitle: { color: c.text, fontSize: 13, fontFamily: font.extra },
    row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingTop: 6, marginTop: 6, borderTopWidth: 1, borderColor: c.border },
    stage: { flex: 1, fontSize: 12, fontFamily: font.bold },
  });
}

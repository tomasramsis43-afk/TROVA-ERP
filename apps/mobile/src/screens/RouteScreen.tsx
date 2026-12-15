import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CustomerLike, displayMoney, safeScaled, splitRoute } from '../core/fieldDay';
import { visitedTodayIds } from '../core/fieldOps';
import { OutboxItem } from '../core/outbox';
import { Customer, VisitToday, local, store } from '../db/database';
import { pick, t } from '../i18n';
import { useTheme } from './theme';

/**
 * Route management without a map dependency: order always comes from the server's routeSequence, and an offline
 * visit is shown immediately. If maps are unavailable the screen still works — it is a plain ordered checklist.
 */
export function RouteScreen({ version, onVisit, onCustomer }: {
  version: number;
  onVisit: (customerId?: string) => void;
  onCustomer: (customerId: string) => void;
}) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [visits, setVisits] = useState<VisitToday[]>([]);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void Promise.all([local.customers(), local.visitsToday(), store.loadOutbox()]).then(([cs, vs, ob]) => {
      if (!alive) return;
      setCustomers(cs);
      setVisits(vs);
      setOutbox(ob);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [version]);

  const visitedIds = useMemo(() => visitedTodayIds(visits, outbox), [visits, outbox]);
  const route = useMemo(() => splitRoute(customers as CustomerLike[], [...visits, ...[...visitedIds]
    .filter((id) => !visits.some((v) => v.customerId === id))
    .map((id) => ({ customerId: id, outcome: 'PENDING' }))]), [customers, visits, visitedIds]);
  const atRisk = useMemo(() => route.pending.filter((x) => safeScaled(x.creditLimit) > 0n && safeScaled(x.balance) > safeScaled(x.creditLimit)), [route.pending]);
  const visit = useCallback((id: string) => onVisit(id), [onVisit]);
  const open = useCallback((id: string) => onCustomer(id), [onCustomer]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content}>
      <Text style={st.title}>{t('routeManagement')}</Text>
      <View style={st.progressCard}>
        <View style={st.row}>
          <View style={{ flex: 1 }}>
            <Text style={st.cardTitle}>{t('routeCompletion')}</Text>
            <Text style={st.meta}>{route.visitedCount} / {route.total} · {t('remaining')} {route.pending.length}</Text>
          </View>
          <View style={st.percentChip}><Text style={st.percentText}>{route.percent}%</Text></View>
        </View>
        <View style={st.track}><View style={[st.fill, { width: `${route.percent}%` }]} /></View>
      </View>

      {atRisk.length > 0 ? (
        <View style={[st.card, { borderColor: c.danger }]}>
          <Text style={[st.cardTitle, { color: c.danger }]}>{t('overdueCustomers')}</Text>
          {atRisk.slice(0, 5).map((x) => (
            <Pressable key={x.id} style={st.miniRow} onPress={() => open(x.id)} accessibilityRole="button">
              <Text style={st.meta} numberOfLines={1}>{pick(x.nameAr, x.nameEn)}</Text>
              <Text style={st.money}>{displayMoney(x.balance)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={st.section}>{t('visitOrder')} · {route.pending.length}</Text>
      {!loaded ? (
        <View style={st.card}><Text style={st.meta}>{t('loading')}</Text></View>
      ) : route.pending.length === 0 ? (
        <View style={st.card}><Text style={st.meta}>{route.total === 0 ? t('noRoute') : t('routeDone')}</Text></View>
      ) : (
        <FlatList
          data={route.pending}
          keyExtractor={(x) => x.id}
          scrollEnabled={false}
          initialNumToRender={20}
          renderItem={({ item, index }) => (
            <View style={st.rowCard}>
              <View style={st.order}><Text style={st.orderText}>{index + 1}</Text></View>
              <Pressable style={{ flex: 1, minWidth: 0 }} onPress={() => open(item.id)} accessibilityRole="button">
                <Text style={st.name} numberOfLines={1}>{pick(item.nameAr, item.nameEn)}</Text>
                <Text style={st.meta} numberOfLines={1}>{item.code} · {displayMoney(item.balance)}</Text>
              </Pressable>
              <Pressable style={st.visitBtn} onPress={() => visit(item.id)} accessibilityRole="button" accessibilityLabel={t('startVisit')}>
                <Ionicons name="location-outline" size={16} color={c.primary} />
              </Pressable>
            </View>
          )}
        />
      )}

      {route.visited.length > 0 ? (
        <>
          <Text style={st.section}>{t('visitedFilter')} · {route.visited.length}</Text>
          {route.visited.map((x) => (
            <Pressable key={x.id} style={st.rowCard} onPress={() => open(x.id)} accessibilityRole="button">
              <View style={[st.order, st.orderDone]}><Ionicons name="checkmark" size={14} color="#fff" /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.name} numberOfLines={1}>{pick(x.nameAr, x.nameEn)}</Text>
                <Text style={st.meta} numberOfLines={1}>{x.code}</Text>
              </View>
            </Pressable>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra, marginBottom: 14 },
    section: { color: c.sub, fontSize: 12, fontFamily: font.bold, marginTop: 18, marginBottom: 8 },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, marginBottom: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    cardTitle: { color: c.text, fontSize: 13, fontFamily: font.extra },
    meta: { color: c.sub, fontSize: 11.5, fontFamily: font.regular, marginTop: 3 },
    money: { color: c.text, fontSize: 12, fontFamily: font.bold },
    rowCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 11, marginBottom: 8 },
    order: { width: 30, height: 30, borderRadius: 10, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
    orderDone: { backgroundColor: c.primaryFill },
    orderText: { color: c.primary, fontSize: 12, fontFamily: font.extra },
    name: { color: c.text, fontSize: 13, fontFamily: font.extra },
    visitBtn: { width: 36, height: 36, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    miniRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 },
    progressCard: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, marginBottom: 10 },
    percentChip: { backgroundColor: c.soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    percentText: { color: c.primary, fontSize: 11.5, fontFamily: font.extra },
    track: { height: 6, backgroundColor: c.cream, borderRadius: 999, overflow: 'hidden', marginTop: 10 },
    fill: { height: '100%', backgroundColor: c.primaryFill, borderRadius: 999 },
  });
}

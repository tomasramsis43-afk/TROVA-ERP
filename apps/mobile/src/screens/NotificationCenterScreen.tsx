import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { OutboxItem } from '../core/outbox';
import { displayMoney, safeScaled } from '../core/fieldDay';
import { Product } from '../core/cart';
import { Customer, local, store } from '../db/database';
import { t } from '../i18n';
import { useTheme } from './theme';

const READ_KEY = 'erp.notifications.read.v1';
export type NotificationTarget = 'sync' | 'van' | 'close' | 'today';

interface Notice {
  id: string;
  kind: NotificationTarget;
  title: string;
  detail: string;
  tone: 'warn' | 'danger' | 'info';
  icon: keyof typeof Ionicons.glyphMap;
}

/** Derived from real local state only. Server push notifications are not available until the API exposes them. */
export function NotificationCenterScreen({ onOpen }: { onOpen?: (target: NotificationTarget) => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [read, setRead] = useState<Set<string>>(new Set());
  const [customers, setCustomers] = useState<Customer[]>([]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const ob: OutboxItem[] = await store.loadOutbox();
      const [products, stock, lastSync, cs, storedRead] = await Promise.all([
        local.products(), local.vanStock(), local.lastSync(), local.customers(), SecureStore.getItemAsync(READ_KEY),
      ]);
      if (!alive) return;
      const pending = ob.filter((o) => o.status === 'PENDING');
      const rejected = ob.filter((o) => o.status === 'REJECTED');
      const low = products
        .map((p: Product) => ({ product: p, qty: stock.get(p.id) ?? '0' }))
        .filter((x) => safeScaled(x.qty) > 0n && safeScaled(x.qty) < safeScaled('5'))
        .slice(0, 8);
      const overLimit = cs.filter((x) => safeScaled(x.creditLimit) > 0n && safeScaled(x.balance) > safeScaled(x.creditLimit)).slice(0, 5);
      const out: Notice[] = [];
      if (pending.length) out.push({ id: 'pending', kind: 'sync', title: t('pending'), detail: `${pending.length} ${t('pending')}`, tone: 'warn', icon: 'cloud-upload-outline' });
      if (rejected.length) out.push({ id: 'rejected', kind: 'sync', title: t('rejectAlert'), detail: rejected.slice(0, 3).map((r) => `${r.type}: ${r.error}`).join('\n'), tone: 'danger', icon: 'alert-circle-outline' });
      if (low.length) out.push({ id: 'lowStock', kind: 'van', title: t('lowStockAlert'), detail: low.map((x) => `${x.product.nameAr}: ${x.qty}`).join('\n'), tone: 'warn', icon: 'cube-outline' });
      if (overLimit.length) out.push({ id: 'overLimit', kind: 'today', title: t('creditLimitAlert'), detail: overLimit.map((x) => `${x.nameAr}: ${displayMoney(x.balance)}`).join('\n'), tone: 'danger', icon: 'warning-outline' });
      if (new Date().getHours() >= 17) out.push({ id: 'close', kind: 'close', title: t('closeDay'), detail: t('needOnline'), tone: 'warn', icon: 'lock-closed-outline' });
      out.push({ id: 'lastSync', kind: 'sync', title: t('lastSync'), detail: lastSync ?? t('never'), tone: 'info', icon: 'time-outline' });
      setNotices(out);
      setCustomers(cs);
      try { setRead(new Set<string>(storedRead ? JSON.parse(storedRead) as string[] : [])); } catch { setRead(new Set()); }
    })();
    return () => { alive = false; };
  }, []);

  const unread = notices.filter((n) => !read.has(n.id)).length;

  async function open(n: Notice) {
    if (!read.has(n.id)) {
      const next = new Set(read).add(n.id);
      setRead(next);
      try { await SecureStore.setItemAsync(READ_KEY, JSON.stringify([...next])); } catch { /* non-fatal */ }
    }
    onOpen?.(n.kind);
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content}>
      <View style={st.head}>
        <Text style={st.title}>{t('notifications')}</Text>
        <View style={[st.badge, unread === 0 ? st.badgeMuted : null]}>
          <Text style={st.badgeText}>{unread} {t('unread')}</Text>
        </View>
      </View>
      {notices.length === 0 ? (
        <View style={st.empty}><Ionicons name="checkmark-circle-outline" size={30} color={c.primary} /><Text style={st.meta}>{t('allRead')}</Text></View>
      ) : notices.map((n) => {
        const isRead = read.has(n.id);
        const color = n.tone === 'danger' ? c.danger : n.tone === 'warn' ? c.amber : c.primary;
        return (
          <Pressable
            key={n.id}
            style={[st.card, isRead ? st.cardRead : null]}
            onPress={() => void open(n)}
            accessibilityRole="button"
            accessibilityLabel={n.title}
          >
            <View style={[st.icon, { backgroundColor: `${color}20` }]}>
              <Ionicons name={n.icon} size={19} color={color} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={st.row}>
                <Text style={st.cardTitle}>{n.title}</Text>
                {!isRead ? <View style={st.dot} /> : null}
              </View>
              <Text style={st.meta} numberOfLines={3}>{n.detail}</Text>
            </View>
            <Ionicons name="chevron-back" size={15} color={c.sub} />
          </Pressable>
        );
      })}
      <Text style={st.footnote}>{t('allRead')} · {customers.length} {t('customers')}</Text>
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra },
    badge: { backgroundColor: c.primaryFill, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    badgeMuted: { backgroundColor: c.soft },
    badgeText: { color: '#fff', fontSize: 11.5, fontFamily: font.bold },
    card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginBottom: 9 },
    cardRead: { opacity: 0.65 },
    icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    cardTitle: { color: c.text, fontSize: 13, fontFamily: font.extra, flexShrink: 1 },
    meta: { color: c.sub, fontSize: 12, fontFamily: font.regular, marginTop: 3 },
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.danger },
    empty: { alignItems: 'center', gap: 8, paddingTop: 60 },
    footnote: { color: c.sub, fontSize: 11, fontFamily: font.regular, textAlign: 'center', marginTop: 16 },
  });
}

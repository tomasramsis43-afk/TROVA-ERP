import * as Crypto from 'expo-crypto';
import { todayISO } from '../core/fieldDay';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Product } from '../core/cart';
import { useDebouncedValue } from '../core/hooks/useDebouncedValue';
import { OutboxItem } from '../core/outbox';
import { filterProducts } from '../core/search';
import { buildCountLines } from '../core/stocktake';
import { enqueue, local } from '../db/database';
import { pick, t } from '../i18n';
import { useTheme } from './theme';

/**
 * Physical count of the van. The phone only records what was counted and queues one STOCKTAKE operation; the server
 * opens a DRAFT count on the representative's own van. Stock never changes until management approves it.
 */
export function StocktakeScreen({ version, onSaved }: { version: number; onSaved: () => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stock, setStock] = useState<Map<string, string>>(new Map());
  const [entries, setEntries] = useState<Map<string, string>>(new Map());
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const debounced = useDebouncedValue(q, 200);

  useEffect(() => {
    let alive = true;
    void Promise.all([local.products(), local.vanStock()]).then(([p, s]) => {
      if (!alive) return;
      setProducts(p);
      setStock(s);
    });
    return () => { alive = false; };
  }, [version]);

  // Only products the system believes are on the van, plus anything already typed, so a surplus can still be entered by search.
  const rows = useMemo(() => {
    const matched = filterProducts(products, debounced, 500);
    return debounced.trim() ? matched : matched.filter((p) => (stock.get(p.id) ?? '0') !== '0' || entries.has(p.id));
  }, [products, stock, entries, debounced]);

  const countedCount = useMemo(() => [...entries.values()].filter((v) => v.trim() !== '').length, [entries]);

  function setEntry(id: string, v: string) {
    setEntries((prev) => new Map(prev).set(id, v));
  }

  async function submit() {
    if (savingRef.current) return;
    const built = buildCountLines(entries);
    if (!built.ok) {
      return Alert.alert(built.invalidProductId ? t('stocktakeBadQty') : t('stocktakeNone'));
    }
    const now = new Date();
    const item: OutboxItem = {
      opId: Crypto.randomUUID(),
      type: 'STOCKTAKE',
      clientCreatedAt: now.toISOString(),
      status: 'PENDING',
      error: null,
      attempts: 0,
      payload: { date: todayISO(now), lines: built.lines },
    };
    savingRef.current = true;
    setSaving(true);
    try {
      await enqueue(item);
    } catch {
      savingRef.current = false;
      setSaving(false);
      return Alert.alert(t('opFailed'));
    }
    setEntries(new Map());
    savingRef.current = false;
    setSaving(false);
    Alert.alert(t('stocktakeSent'), `${t('ref')}: ${item.opId.slice(0, 8)}`);
    onSaved();
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={st.head}>
        <Text style={st.title}>{t('stocktake')}</Text>
        <Text style={st.count}>{t('stocktakeCounted')}: {countedCount}</Text>
      </View>
      <Text style={st.hint}>{t('stocktakeHint')}</Text>
      <TextInput style={st.search} placeholder={t('searchHint')} placeholderTextColor={c.sub} value={q} onChangeText={setQ} maxLength={60} />
      <FlatList
        data={rows}
        keyExtractor={(p) => p.id}
        initialNumToRender={20}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}
        ListEmptyComponent={<View style={st.empty}><Text style={st.meta}>{t('noItems')}</Text></View>}
        renderItem={({ item }) => (
          <View style={st.card}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.name} numberOfLines={1}>{pick(item.nameAr, item.nameEn)}</Text>
              {/* The system balance is deliberately not shown as a prefill: a blind count is the point of a stocktake. */}
              <Text style={st.meta} numberOfLines={1}>{item.code}</Text>
            </View>
            <TextInput
              style={st.qty}
              keyboardType="decimal-pad"
              maxLength={19}
              value={entries.get(item.id) ?? ''}
              onChangeText={(v) => setEntry(item.id, v)}
              placeholder="—"
              placeholderTextColor={c.sub}
            />
          </View>
        )}
      />
      <Pressable
        style={[st.button, saving || countedCount === 0 ? st.buttonDisabled : null]}
        onPress={submit}
        disabled={saving || countedCount === 0}
        accessibilityRole="button"
      >
        <Text style={st.buttonText}>{saving ? t('savingOp') : t('stocktakeSubmit')}</Text>
      </Pressable>
    </View>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra, letterSpacing: -0.4 },
    count: { color: c.sub, fontSize: 12, fontFamily: font.bold },
    hint: { color: c.sub, fontSize: 12, fontFamily: font.regular, paddingHorizontal: 18, marginTop: 6 },
    search: { backgroundColor: c.card, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, margin: 16, marginBottom: 8, fontSize: 14, fontFamily: font.regular },
    card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, marginBottom: 8 },
    name: { color: c.text, fontSize: 14, fontFamily: font.bold },
    meta: { color: c.sub, fontSize: 11, fontFamily: font.regular },
    qty: { width: 90, textAlign: 'center', backgroundColor: c.bg, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingVertical: 8, fontSize: 15, fontFamily: font.bold },
    empty: { alignItems: 'center', padding: 24 },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 15, alignItems: 'center', margin: 16 },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
  });
}

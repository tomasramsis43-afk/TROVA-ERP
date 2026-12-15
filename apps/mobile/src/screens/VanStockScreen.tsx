import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Product } from '../core/cart';
import { displayMoney, safeScaled } from '../core/fieldDay';
import { useDebouncedValue } from '../core/hooks/useDebouncedValue';
import { filterProducts } from '../core/search';
import { Receipt } from '../core/receipts';
import { local, receiptsAll } from '../db/database';
import { pick, t } from '../i18n';
import { useTheme } from './theme';

/** Read-only view of the van. Stock is never changed here: only the server posts stock movements. */
export function VanStockScreen({ version }: { version: number }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stock, setStock] = useState<Map<string, string>>(new Map());
  const [movements, setMovements] = useState<Receipt[]>([]);
  const [q, setQ] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const debounced = useDebouncedValue(q, 200);

  useEffect(() => {
    let alive = true;
    void Promise.all([local.products(), local.vanStock(), receiptsAll()]).then(([p, s, rs]) => {
      if (!alive) return;
      setProducts(p);
      setStock(s);
      setMovements(rs.filter((r) => r.kind !== 'EXPENSE' && r.kind !== 'COLLECTION').slice(-40).reverse());
    });
    return () => { alive = false; };
  }, [version]);

  const rows = useMemo(() => {
    const matched = filterProducts(products, debounced, 500);
    return matched.filter((p) => {
      const qty = safeScaled(stock.get(p.id) ?? '0');
      return onlyLow ? qty > 0n && qty < safeScaled('5') : qty > 0n;
    });
  }, [products, stock, debounced, onlyLow]);
  const lowCount = useMemo(() => products.filter((p) => {
    const qty = safeScaled(stock.get(p.id) ?? '0');
    return qty > 0n && qty < safeScaled('5');
  }).length, [products, stock]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={st.head}>
        <Text style={st.title}>{t('vanStock')}</Text>
        <Text style={st.count}>{rows.length} / {products.length}</Text>
      </View>
      <View style={st.search}>
        <TextInput style={st.searchInput} placeholder={t('searchHint')} placeholderTextColor={c.sub} value={q} onChangeText={setQ} maxLength={60} />
        <Pressable
          style={[st.filterBtn, onlyLow ? st.filterOn : null]}
          onPress={() => setOnlyLow((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ selected: onlyLow }}
        >
          <Text style={[st.filterText, onlyLow ? st.filterTextOn : null]}>{t('lowStock')} ({lowCount})</Text>
        </Pressable>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(p) => p.id}
        initialNumToRender={20}
        maxToRenderPerBatch={20}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}
        ListEmptyComponent={<View style={st.empty}><Text style={st.meta}>{t('noItems')}</Text></View>}
        renderItem={({ item }) => {
          const qty = safeScaled(stock.get(item.id) ?? '0');
          return (
            <View style={st.card}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.name} numberOfLines={1}>{pick(item.nameAr, item.nameEn)}</Text>
                <Text style={st.meta} numberOfLines={1}>{item.code} · {item.baseUnitId.slice(0, 8)}</Text>
              </View>
              <View style={[st.qtyChip, qty < 5n ? st.qtyLow : null]}>
                <Text style={st.qtyText}>{stock.get(item.id) ?? '0'}</Text>
              </View>
            </View>
          );
        }}
      />
      {movements.length > 0 ? (
        <View style={st.history}>
          <Text style={st.section}>{t('movementHistory')}</Text>
          <FlatList
            data={movements}
            keyExtractor={(r) => r.opId}
            initialNumToRender={10}
            renderItem={({ item }) => (
              <View style={st.historyRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.meta} numberOfLines={1}>{item.date} · {item.kind}</Text>
                  <Text style={st.sub} numberOfLines={1}>{item.lines.map((l) => l.name).join(', ')}</Text>
                </View>
                <Text style={st.money}>{displayMoney(item.total)}</Text>
              </View>
            )}
          />
        </View>
      ) : null}
    </View>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra },
    count: { color: c.primary, fontSize: 11.5, fontFamily: font.bold, backgroundColor: c.soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    search: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 16, paddingBottom: 10 },
    searchInput: { flex: 1, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 12, height: 42, color: c.text, fontFamily: font.regular, fontSize: 13 },
    filterBtn: { borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9 },
    filterOn: { backgroundColor: c.primaryFill, borderColor: c.primaryFill },
    filterText: { color: c.sub, fontSize: 11.5, fontFamily: font.bold },
    filterTextOn: { color: '#fff' },
    card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 11, marginBottom: 8 },
    name: { color: c.text, fontSize: 13, fontFamily: font.extra },
    meta: { color: c.sub, fontSize: 11.5, fontFamily: font.regular, marginTop: 3 },
    sub: { color: c.sub, fontSize: 11, fontFamily: font.regular, marginTop: 2 },
    qtyChip: { backgroundColor: c.soft, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
    qtyLow: { backgroundColor: c.dangerSoft },
    qtyText: { color: c.primary, fontSize: 13, fontFamily: font.extra },
    money: { color: c.text, fontSize: 12, fontFamily: font.bold },
    history: { maxHeight: 220, borderTopWidth: 1, borderColor: c.border, paddingHorizontal: 16, paddingTop: 8 },
    historyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderColor: c.border },
    section: { color: c.sub, fontSize: 12, fontFamily: font.bold, marginBottom: 6 },
    empty: { alignItems: 'center', paddingTop: 30 },
  });
}

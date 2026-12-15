import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CartLine, CustomerPrice, Product, applySale } from '../core/cart';
import { ContractKind, FilterModelOption, MONTH_CHOICES, SignForm, checkSign, preview, signPayload } from '../core/contractSign';
import { displayMoney } from '../core/fieldDay';
import { FilterView } from '../core/filters';
import { Customer, enqueue, local } from '../db/database';
import { pick, t } from '../i18n';
import { loadFilterViews } from './CustomerFilters';
import { ProductPicker } from './ProductPicker';
import { useTheme } from './theme';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Signing an installment contract at the customer's door, offline. The technician chooses what is sold (from their
 * own van, at the customer's price) or which installed filter is maintained, the length and the down payment.
 * The server adds the van, the custody box and the technician, so none of those can be changed here.
 */
export function NewContractScreen({ customerId, onBack, onSaved }: { customerId: string; onBack: () => void; onSaved: () => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [prices, setPrices] = useState<CustomerPrice[]>([]);
  const [vanStock, setVanStock] = useState<Map<string, string>>(new Map());
  const [models, setModels] = useState<FilterModelOption[]>([]);
  const [filters, setFilters] = useState<FilterView[]>([]);
  const [picking, setPicking] = useState(false);
  const saving = useRef(false);
  const [form, setForm] = useState<SignForm>({
    kind: 'DEVICE_SALE', customerId, contractDate: today(), months: '12', firstDueDate: '', downPayment: '', note: '',
    lines: [], installFilterModelId: null, totalValue: '', customerFilterId: null,
  });
  const set = <K extends keyof SignForm>(k: K, v: SignForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    void (async () => {
      const [cs, ps, pr, stock, ms, fs] = await Promise.all([
        local.customers(), local.products(), local.prices(), local.vanStock(), local.filterModels(), loadFilterViews(),
      ]);
      setCustomer(cs.find((x) => x.id === customerId) ?? null);
      setProducts(ps);
      setPrices(pr);
      setVanStock(stock);
      setModels(ms);
      const mine = fs.filter((v) => v.filter.customerId === customerId);
      setFilters(mine);
      if (mine.length === 1) setForm((f) => ({ ...f, customerFilterId: mine[0].filter.id }));
    })();
  }, [customerId]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  // Only what is on the van can be sold from it.
  const onVan = useMemo(() => products.filter((p) => Number(vanStock.get(p.id) ?? '0') > 0), [products, vanStock]);
  const ctx = { today: today(), products: byId, prices, vanStock };
  const pv = preview(form, ctx);

  function add(p: Product, unitId?: string) {
    setForm((f) => (f.lines.some((l) => l.productId === p.id) ? f : { ...f, lines: [...f.lines, { productId: p.id, quantity: '1', ...(unitId ? { unitId } : {}) }] }));
    setPicking(false);
  }
  const setQty = (productId: string, quantity: string) => set('lines', form.lines.map((l) => (l.productId === productId ? { ...l, quantity } : l)));
  const remove = (productId: string) => set('lines', form.lines.filter((l) => l.productId !== productId));

  function confirm() {
    if (saving.current) return;
    const err = checkSign(form, ctx);
    if (err) return Alert.alert(t(`signErr${err}` as 'signErrNO_LINES'));
    if (!pv) return;
    Alert.alert(
      t('signConfirmTitle'),
      `${customer ? pick(customer.nameAr, customer.nameEn) : ''}\n${t('signTotal')}: ${displayMoney(pv.total)}\n${t('signDown')}: ${displayMoney(pv.down)}\n${t('signInstallment')}: ${displayMoney(pv.installment)} × ${form.months}\n${t('signEstimate')}`,
      [{ text: t('cancel'), style: 'cancel' }, { text: t('signSave'), onPress: () => void save() }],
    );
  }

  async function save() {
    if (saving.current) return;
    saving.current = true;
    try {
      await enqueue({
        opId: Crypto.randomUUID(), type: 'CONTRACT_SIGN', clientCreatedAt: new Date().toISOString(), status: 'PENDING', error: null, attempts: 0,
        payload: signPayload(form),
      });
      // The device leaves the van now, so later sales on this phone see what is really left.
      if (form.kind === 'DEVICE_SALE') await local.setVanStock(applySale(vanStock, byId, form.lines as CartLine[]));
    } catch {
      saving.current = false;
      return Alert.alert(t('saveFailed'));
    }
    saving.current = false;
    Alert.alert(t('signSaved'));
    onSaved();
    onBack();
  }

  const Chip = ({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) => (
    <Pressable style={[st.chip, on ? st.chipOn : null]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <Text style={[st.chipText, on ? st.chipTextOn : null]}>{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <Pressable style={st.back} onPress={onBack} accessibilityRole="button">
        <Ionicons name="chevron-forward" size={18} color={c.primary} />
        <Text style={st.backText}>{customer ? pick(customer.nameAr, customer.nameEn) : t('customers')}</Text>
      </Pressable>
      <Text style={st.title}>{t('signTitle')}</Text>

      <View style={st.row}>
        {(['DEVICE_SALE', 'MAINTENANCE'] as ContractKind[]).map((k) => (
          <Chip key={k} on={form.kind === k} label={t(k === 'DEVICE_SALE' ? 'signKindDevice' : 'signKindMaint')} onPress={() => set('kind', k)} />
        ))}
      </View>

      {form.kind === 'DEVICE_SALE' ? (
        <View style={st.card}>
          <Text style={st.label}>{t('signItems')}</Text>
          {form.lines.map((l) => {
            const p = byId.get(l.productId);
            return (
              <View key={l.productId} style={st.line}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.lineTitle} numberOfLines={1}>{p ? pick(p.nameAr, p.nameEn) : l.productId}</Text>
                  <Text style={st.meta}>{t('available')} {vanStock.get(l.productId) ?? '0'}</Text>
                </View>
                <TextInput style={[st.input, st.qty]} value={l.quantity} onChangeText={(v) => setQty(l.productId, v)} keyboardType="decimal-pad" maxLength={12} accessibilityLabel={t('quantity')} />
                <Pressable onPress={() => remove(l.productId)} accessibilityRole="button" accessibilityLabel={t('cancel')} hitSlop={8}>
                  <Ionicons name="close-circle-outline" size={22} color={c.sub} />
                </Pressable>
              </View>
            );
          })}
          <Pressable style={[st.button, st.ghost]} onPress={() => setPicking(true)} accessibilityRole="button">
            <Text style={[st.buttonText, { color: c.primary }]}>{t('signAddItem')}</Text>
          </Pressable>

          <Text style={st.label}>{t('signInstallModel')}</Text>
          <View style={st.wrap}>
            <Chip on={!form.installFilterModelId} label={t('signNoInstall')} onPress={() => set('installFilterModelId', null)} />
            {models.map((m) => (
              <Chip key={m.id} on={form.installFilterModelId === m.id} label={pick(m.nameAr, m.nameEn)} onPress={() => set('installFilterModelId', m.id)} />
            ))}
          </View>
        </View>
      ) : (
        <View style={st.card}>
          <Text style={st.label}>{t('signFilter')}</Text>
          {filters.length === 0 ? (
            <Text style={st.meta}>{t('signNoFilters')}</Text>
          ) : (
            <View style={st.wrap}>
              {filters.map((v) => (
                <Chip
                  key={v.filter.id}
                  on={form.customerFilterId === v.filter.id}
                  label={`${pick(v.filter.model.nameAr, v.filter.model.nameEn)} · ${v.filter.installedAt}`}
                  onPress={() => set('customerFilterId', v.filter.id)}
                />
              ))}
            </View>
          )}
          <Text style={st.label}>{t('signValue')}</Text>
          <TextInput style={st.input} value={form.totalValue} onChangeText={(v) => set('totalValue', v)} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={c.sub} maxLength={16} />
        </View>
      )}

      <View style={st.card}>
        <Text style={st.label}>{t('signMonths')}</Text>
        <View style={st.wrap}>
          {MONTH_CHOICES.map((m) => <Chip key={m} on={form.months === String(m)} label={String(m)} onPress={() => set('months', String(m))} />)}
          <TextInput style={[st.input, st.qty]} value={form.months} onChangeText={(v) => set('months', v)} keyboardType="number-pad" maxLength={3} accessibilityLabel={t('signMonths')} />
        </View>
        <Text style={st.label}>{t('signDown')}</Text>
        <TextInput style={st.input} value={form.downPayment} onChangeText={(v) => set('downPayment', v)} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={c.sub} maxLength={16} />
        <Text style={st.label}>{t('signDate')}</Text>
        <TextInput style={st.input} value={form.contractDate} onChangeText={(v) => set('contractDate', v)} placeholder="YYYY-MM-DD" placeholderTextColor={c.sub} autoCapitalize="none" maxLength={10} />
        <Text style={st.label}>{t('signFirstDue')}</Text>
        <TextInput style={st.input} value={form.firstDueDate} onChangeText={(v) => set('firstDueDate', v)} placeholder="YYYY-MM-DD" placeholderTextColor={c.sub} autoCapitalize="none" maxLength={10} />
        <Text style={st.label}>{t('customerNotes')}</Text>
        <TextInput style={st.input} value={form.note} onChangeText={(v) => set('note', v)} placeholder={t('customerNotes')} placeholderTextColor={c.sub} maxLength={500} />
      </View>

      {pv ? (
        <View style={st.card}>
          <View style={st.sum}><Text style={st.meta}>{t('signTotal')}</Text><Text style={st.money}>{displayMoney(pv.total)}</Text></View>
          <View style={st.sum}><Text style={st.meta}>{t('signDown')}</Text><Text style={st.money}>{displayMoney(pv.down)}</Text></View>
          <View style={st.sum}><Text style={st.meta}>{t('signFinanced')}</Text><Text style={st.money}>{displayMoney(pv.financed)}</Text></View>
          <View style={st.sum}>
            <Text style={st.meta}>{t('signInstallment')}</Text>
            <Text style={[st.money, { color: c.primary }]}>{displayMoney(pv.installment)}</Text>
          </View>
          {pv.lastInstallment !== pv.installment ? (
            <View style={st.sum}><Text style={st.meta}>{t('signLast')}</Text><Text style={st.money}>{displayMoney(pv.lastInstallment)}</Text></View>
          ) : null}
          <Text style={st.meta}>{t('signFrom')} {pv.firstDue} {t('signTo')} {pv.lastDue}</Text>
          <Text style={[st.meta, { marginTop: 6 }]}>{t('signEstimate')}</Text>
        </View>
      ) : null}

      <Pressable style={st.button} onPress={confirm} accessibilityRole="button">
        <Text style={st.buttonText}>{t('signSave')}</Text>
      </Pressable>

      <ProductPicker visible={picking} products={onVan} stock={vanStock} onPick={add} onClose={() => setPicking(false)} />
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
    back: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, alignSelf: 'flex-start' },
    backText: { color: c.primary, fontSize: 13, fontFamily: font.bold },
    title: { color: c.text, fontSize: 21, fontFamily: font.extra, letterSpacing: -0.4, marginVertical: 10 },
    row: { flexDirection: 'row', gap: 8, marginBottom: 10 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
    chip: { borderWidth: 1, borderColor: c.border, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: c.card },
    chipOn: { backgroundColor: c.soft, borderColor: c.primary },
    chipText: { color: c.text, fontSize: 12, fontFamily: font.bold },
    chipTextOn: { color: c.primary },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginBottom: 10 },
    label: { color: c.sub, fontSize: 11, fontFamily: font.bold, marginTop: 10, marginBottom: 6 },
    meta: { color: c.sub, fontSize: 11, fontFamily: font.regular },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderColor: c.border },
    lineTitle: { color: c.text, fontSize: 13, fontFamily: font.bold },
    input: { backgroundColor: c.bg, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 11, fontSize: 14, fontFamily: font.regular },
    qty: { width: 70, textAlign: 'center', paddingVertical: 8 },
    sum: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
    money: { color: c.text, fontSize: 14, fontFamily: font.extra },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 10 },
    ghost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: c.border },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
  });
}

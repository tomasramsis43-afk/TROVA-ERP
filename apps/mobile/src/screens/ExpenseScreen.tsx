import * as Crypto from 'expo-crypto';
import { todayISO } from '../core/fieldDay';
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { EXPENSE_CATEGORIES, ExpenseCategory } from '../core/fieldOps';
import { OutboxItem } from '../core/outbox';
import { Receipt } from '../core/receipts';
import { isValidDate, isValidMoney, moneyFromInput } from '../core/validation';
import { saveOperation } from '../db/database';
import { pick, t } from '../i18n';
import { useTheme } from './theme';


function catMeta(cat: ExpenseCategory): { label: string; icon: keyof typeof Ionicons.glyphMap } {
  switch (cat) {
    case 'FUEL': return { label: t('catFuel'), icon: 'car-outline' };
    case 'MAINTENANCE': return { label: t('catMaintenance'), icon: 'construct-outline' };
    case 'LICENSE': return { label: t('catLicense'), icon: 'document-text-outline' };
    case 'INSURANCE': return { label: t('catInsurance'), icon: 'shield-checkmark-outline' };
    case 'OTHER': return { label: t('catOther'), icon: 'ellipsis-horizontal-circle-outline' };
  }
}

export function ExpenseScreen({ onSaved }: { onSaved: () => void }) {
  const { c, font } = useTheme();
  const st = React.useMemo(() => makeStyles(c, font), [c, font]);
  const [category, setCategory] = useState<ExpenseCategory>('FUEL');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  async function save() {
    if (savingRef.current) return;
    if (!isValidMoney(amount, false)) return Alert.alert(t('amount'));
    if (!isValidDate(date)) return Alert.alert(t('date'));
    const now = new Date();
    const opId = Crypto.randomUUID();
    const value = moneyFromInput(amount);
    const item: OutboxItem = {
      opId,
      type: 'EXPENSE',
      clientCreatedAt: now.toISOString(),
      status: 'PENDING',
      error: null,
      attempts: 0,
      payload: { category, date, amount: value, ...(description.trim() ? { description: description.trim().slice(0, 300) } : {}) },
    };
    const receipt: Receipt = {
      opId,
      kind: 'EXPENSE',
      date,
      createdAt: now.toISOString(),
      customerId: null,
      customerName: null,
      lines: [{ name: catMeta(category).label, quantity: '1', amount: value }],
      total: value,
    };
    savingRef.current = true;
    setSaving(true);
    try {
      await saveOperation(item, receipt);
    } catch {
      savingRef.current = false;
      setSaving(false);
      return Alert.alert(t('opFailed'));
    }
    setAmount('');
    setDescription('');
    savingRef.current = false;
    setSaving(false);
    Alert.alert(t('opSaved'), `${t('ref')}: ${opId.slice(0, 8)}`);
    onSaved();
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <Text style={st.title}>{t('expenseNew')}</Text>

      <Text style={st.label}>{t('expenseCategory')}</Text>
      <View style={st.grid}>
        {EXPENSE_CATEGORIES.map((cat) => {
          const on = category === cat;
          return (
            <Pressable
              key={cat}
              style={[st.cat, on ? st.catOn : null]}
              onPress={() => setCategory(cat)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              {(() => { const m = catMeta(cat); return (<><Ionicons name={m.icon} size={20} color={on ? '#fff' : c.primary} /><Text style={[st.catText, on ? { color: '#fff' } : null]}>{m.label}</Text></>); })()}
            </Pressable>
          );
        })}
      </View>

      <Text style={st.label}>{t('expenseAmount')}</Text>
      <TextInput
        style={st.input}
        keyboardType="decimal-pad"
        maxLength={19}
        value={amount}
        onChangeText={setAmount}
        placeholder="0.00"
        placeholderTextColor={c.sub}
      />

      <Text style={st.label}>{t('expenseDate')}</Text>
      <TextInput
        style={st.input}
        value={date}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={c.sub}
        autoCapitalize="none"
        maxLength={10}
      />

      <Text style={st.label}>{t('expenseDescription')}</Text>
      <TextInput
        style={[st.input, { height: 90, textAlignVertical: 'top' }]}
        value={description}
        onChangeText={setDescription}
        maxLength={300}
        placeholder={t('expenseDescription')}
        placeholderTextColor={c.sub}
        multiline
      />

      <Pressable style={[st.button, saving ? st.buttonDisabled : null]} onPress={save} disabled={saving} accessibilityRole="button">
        <Text style={st.buttonText}>{saving ? t('savingOp') : t('save')}</Text>
      </Pressable>
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra, letterSpacing: -0.4, marginBottom: 14 },
    label: { color: c.sub, fontSize: 12, fontFamily: font.bold, marginBottom: 6, marginTop: 10 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    cat: { width: '31%', backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingVertical: 12, alignItems: 'center', gap: 6 },
    catOn: { backgroundColor: c.primaryFill, borderColor: c.primaryFill },
    catText: { color: c.text, fontSize: 11.5, fontFamily: font.bold },
    input: { backgroundColor: c.card, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, fontSize: 15, fontFamily: font.regular },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 18 },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
  });
}

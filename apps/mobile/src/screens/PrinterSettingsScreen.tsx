import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import {
  DEFAULT_PRINTER_SETTINGS, MAX_COPIES, MAX_TEXT, PAPER_SIZES, PaperSize, PrinterSettings, sanitizePrinterSettings,
} from '../core/printerSettings';
import { getPrinterSettings, savePrinterSettings } from '../db/database';
import { Key, t } from '../i18n';
import { useTheme } from './theme';

const PAPER_LABEL: Record<PaperSize, Key> = { A4: 'paperA4', ROLL_80: 'paperRoll80', ROLL_58: 'paperRoll58' };

/** Paper size, copies, header and footer used for every receipt printed or shared as PDF from this device. */
export function PrinterSettingsScreen({ onDone }: { onDone: () => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [s, setS] = useState<PrinterSettings>(DEFAULT_PRINTER_SETTINGS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getPrinterSettings().then(setS).catch(() => setS(DEFAULT_PRINTER_SETTINGS));
  }, []);

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await savePrinterSettings(sanitizePrinterSettings(s));
      Alert.alert(t('settingsSaved'));
      onDone();
    } catch {
      Alert.alert(t('opFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <Text style={st.title}>{t('printerSettings')}</Text>

      <Text style={st.label}>{t('paperSize')}</Text>
      <View style={st.row}>
        {PAPER_SIZES.map((p) => {
          const on = s.paper === p;
          return (
            <Pressable key={p} style={[st.chip, on ? st.chipOn : null]} onPress={() => setS({ ...s, paper: p })} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[st.chipText, on ? { color: '#fff' } : null]}>{t(PAPER_LABEL[p])}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={st.label}>{t('printCopies')}</Text>
      <View style={st.stepper}>
        <Pressable style={st.step} onPress={() => setS({ ...s, copies: Math.max(1, s.copies - 1) })} accessibilityRole="button" accessibilityLabel="-">
          <Text style={st.stepText}>−</Text>
        </Pressable>
        <Text style={st.copies}>{s.copies}</Text>
        <Pressable style={st.step} onPress={() => setS({ ...s, copies: Math.min(MAX_COPIES, s.copies + 1) })} accessibilityRole="button" accessibilityLabel="+">
          <Text style={st.stepText}>+</Text>
        </Pressable>
      </View>

      <Text style={st.label}>{t('printHeader')}</Text>
      <TextInput style={st.input} value={s.header} onChangeText={(v) => setS({ ...s, header: v })} maxLength={MAX_TEXT} placeholderTextColor={c.sub} />

      <Text style={st.label}>{t('printFooter')}</Text>
      <TextInput style={st.input} value={s.footer} onChangeText={(v) => setS({ ...s, footer: v })} maxLength={MAX_TEXT} placeholderTextColor={c.sub} />

      <View style={[st.row, { justifyContent: 'space-between', marginTop: 16 }]}>
        <Text style={st.switchLabel}>{t('printShowRef')}</Text>
        <Switch value={s.showRef} onValueChange={(v) => setS({ ...s, showRef: v })} />
      </View>

      <Pressable style={[st.button, saving ? { opacity: 0.5 } : null]} onPress={save} disabled={saving} accessibilityRole="button">
        <Text style={st.buttonText}>{t('save')}</Text>
      </Pressable>
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra, letterSpacing: -0.4, marginBottom: 14 },
    label: { color: c.sub, fontSize: 12, fontFamily: font.bold, marginBottom: 6, marginTop: 14 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    chip: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 },
    chipOn: { backgroundColor: c.primaryFill, borderColor: c.primaryFill },
    chipText: { color: c.text, fontSize: 12, fontFamily: font.bold },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    step: { width: 44, height: 44, borderRadius: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    stepText: { color: c.text, fontSize: 20, fontFamily: font.bold },
    copies: { color: c.text, fontSize: 18, fontFamily: font.extra, minWidth: 24, textAlign: 'center' },
    input: { backgroundColor: c.card, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, fontSize: 15, fontFamily: font.regular },
    switchLabel: { color: c.text, fontSize: 13, fontFamily: font.bold },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 22 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
  });
}

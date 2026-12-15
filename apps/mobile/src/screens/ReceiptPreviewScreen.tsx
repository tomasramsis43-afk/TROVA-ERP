import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DEFAULT_PRINTER_SETTINGS, PAPER_WIDTH_MM, PrinterSettings } from '../core/printerSettings';
import { receiptHtml } from '../core/receiptHtml';
import { Receipt, ReceiptLabels } from '../core/receipts';
import { getPrinterSettings } from '../db/database';
import { getLang, t } from '../i18n';
import { useTheme } from './theme';

const kindKey = {
  CASH_SALE: 'receiptCashSale', CREDIT_SALE: 'receiptCreditSale', RETURN_GOOD: 'receiptReturnGood',
  RETURN_DAMAGED: 'receiptReturnDamaged', COLLECTION: 'receiptCollection', EXPENSE: 'receiptExpense',
} as const;

function labels(): ReceiptLabels {
  const title = {} as ReceiptLabels['title'];
  for (const [kind, key] of Object.entries(kindKey)) title[kind as Receipt['kind']] = t(key);
  return { title, customer: t('customers'), date: t('date'), total: t('total'), estimate: t('estimate'), ref: t('ref') };
}

/** Shows the document as it will print (paper width, header, footer, copies) before printing or sharing it. */
export function ReceiptPreviewScreen({ receipt, onBack }: { receipt: Receipt; onBack: () => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [opts, setOpts] = useState<PrinterSettings>(DEFAULT_PRINTER_SETTINGS);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getPrinterSettings().then(setOpts).catch(() => setOpts(DEFAULT_PRINTER_SETTINGS));
  }, []);

  const L = labels();
  const html = () => receiptHtml(receipt, L, getLang() === 'ar' ? 'rtl' : 'ltr', opts);
  const widthMm = PAPER_WIDTH_MM[opts.paper];

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try { await action(); } catch { Alert.alert(t('pdfFailed')); } finally { setBusy(false); }
  }

  const doPrint = () => run(async () => { await Print.printAsync({ html: html() }); });
  const doPdf = () => run(async () => {
    const { uri } = await Print.printToFileAsync({ html: html() });
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    else Alert.alert(t('pdfFailed'));
  });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content}>
      <Text style={st.title}>{t('previewTitle')}</Text>
      <View style={[st.paper, widthMm ? { width: widthMm * 4, alignSelf: 'center' } : null]}>
        {Array.from({ length: opts.copies }, (_, i) => (
          <View key={i} style={i > 0 ? st.copyGap : null}>
            {opts.header ? <Text style={st.brand}>{opts.header}</Text> : null}
            <Text style={st.h1}>{L.title[receipt.kind]}</Text>
            <Text style={st.meta}>{L.date}: {receipt.date}{receipt.customerName ? ` · ${L.customer}: ${receipt.customerName}` : ''}</Text>
            {receipt.lines.map((l, k) => (
              <View key={k} style={st.line}>
                <Text style={[st.cell, { flex: 1 }]}>{l.name}</Text>
                <Text style={st.cell}>{l.quantity}</Text>
                <Text style={st.cell}>{l.amount ?? ''}</Text>
              </View>
            ))}
            <Text style={st.total}>{L.total}: {receipt.total}</Text>
            <Text style={st.note}>{L.estimate}{opts.showRef ? ` · ${L.ref}: ${receipt.opId.slice(0, 8)}` : ''}</Text>
            {opts.footer ? <Text style={st.foot}>{opts.footer}</Text> : null}
          </View>
        ))}
      </View>

      <Pressable style={[st.button, busy ? { opacity: 0.5 } : null]} onPress={doPrint} disabled={busy} accessibilityRole="button">
        <Text style={st.buttonText}>{t('print')}</Text>
      </Pressable>
      <Pressable style={[st.ghost, busy ? { opacity: 0.5 } : null]} onPress={doPdf} disabled={busy} accessibilityRole="button">
        <Text style={{ color: c.primary, fontFamily: font.bold }}>{t('pdf')}</Text>
      </Pressable>
      <Pressable style={st.ghost} onPress={onBack} accessibilityRole="button">
        <Text style={{ color: c.sub, fontFamily: font.bold }}>{t('cancel')}</Text>
      </Pressable>
    </ScrollView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    title: { color: c.text, fontSize: 22, fontFamily: font.extra, letterSpacing: -0.4, marginBottom: 14 },
    // The preview is always black on white, like the printed page, in light and dark mode.
    paper: { backgroundColor: '#fff', borderRadius: 8, padding: 14, borderWidth: 1, borderColor: c.border },
    copyGap: { marginTop: 18, paddingTop: 18, borderTopWidth: 1, borderStyle: 'dashed', borderColor: '#999' },
    brand: { color: '#111', fontSize: 14, fontFamily: font.bold, textAlign: 'center', marginBottom: 4 },
    h1: { color: '#111', fontSize: 17, fontFamily: font.extra },
    meta: { color: '#555', fontSize: 12, fontFamily: font.regular, marginVertical: 6 },
    line: { flexDirection: 'row', gap: 8, borderBottomWidth: 1, borderColor: '#ddd', paddingVertical: 4 },
    cell: { color: '#111', fontSize: 12, fontFamily: font.regular },
    total: { color: '#111', fontSize: 15, fontFamily: font.extra, marginTop: 8 },
    note: { color: '#777', fontSize: 11.5, fontFamily: font.regular, marginTop: 6 },
    foot: { color: '#111', fontSize: 12, fontFamily: font.regular, textAlign: 'center', marginTop: 8 },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 18 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
    ghost: { alignItems: 'center', padding: 12 },
  });
}

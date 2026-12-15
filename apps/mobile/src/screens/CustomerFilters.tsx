import * as Crypto from 'expo-crypto';
import { todayISO } from '../core/fieldDay';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { FilterView, checkChange, pendingFilterChanges, pendingFilterRemovals, viewFilter } from '../core/filters';
import { FilterModelOption, pendingInstalls } from '../core/contractSign';
import { enqueue, local, store } from '../db/database';
import { pick, t } from '../i18n';
import { useTheme } from './theme';

const today = () => todayISO();

/** Loads the filters as they stand now: the last sync plus the cartridge changes this phone recorded since. */
export async function loadFilterViews(): Promise<FilterView[]> {
  const [filters, outbox] = await Promise.all([local.filters(), store.loadOutbox()]);
  const pending = pendingFilterChanges(outbox);
  const removed = pendingFilterRemovals(outbox);
  return filters.filter((f) => !removed.has(f.id)).map((f) => viewFilter(f, pending, today()));
}

/** A customer's installed filters, every cartridge's next change, and recording a change (saved offline, sent on sync). */
export function CustomerFilters({ customerId, onSaved }: { customerId: string; onSaved?: () => void }) {
  const { c, font } = useTheme();
  const st = useMemo(() => makeStyles(c, font), [c, font]);
  const [views, setViews] = useState<FilterView[]>([]);
  const [recording, setRecording] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [models, setModels] = useState<FilterModelOption[]>([]);
  const [installing, setInstalling] = useState(false);
  const [modelId, setModelId] = useState<string | null>(null);
  const [installedAt, setInstalledAt] = useState(today());
  const [serial, setSerial] = useState('');
  const [waiting, setWaiting] = useState<{ opId: string; filterModelId: string; installedAt: string }[]>([]);

  const load = useCallback(async () => {
    const [vs, ms, ob] = await Promise.all([loadFilterViews(), local.filterModels(), store.loadOutbox()]);
    setViews(vs.filter((v) => v.filter.customerId === customerId));
    setModels(ms);
    setWaiting(pendingInstalls(ob).filter((p) => p.customerId === customerId));
  }, [customerId]);
  useEffect(() => { void load(); }, [load]);
  const tone = (s: 'OVERDUE' | 'DUE_SOON' | 'OK') => (s === 'OVERDUE' ? c.danger : s === 'DUE_SOON' ? '#b7791f' : c.primary);

  function start(v: FilterView) {
    setRecording(v.filter.id);
    setPicked(new Set(v.dueStages.map((s) => s.stageNo)));
    setDate(today());
    setNote('');
  }

  /** A filter installed at this customer (outside a contract): its cartridge schedule starts on the installation day. */
  async function install() {
    if (!modelId) return Alert.alert(t('installPickModel'));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(installedAt) || Number.isNaN(Date.parse(`${installedAt}T00:00:00Z`))) return Alert.alert(t('signErrBAD_DATE'));
    if (installedAt > today()) return Alert.alert(t('installFuture'));
    try {
      await enqueue({
        opId: Crypto.randomUUID(), type: 'FILTER_INSTALL', clientCreatedAt: new Date().toISOString(), status: 'PENDING', error: null, attempts: 0,
        payload: { customerId, filterModelId: modelId, installedAt, ...(serial.trim() ? { serialNo: serial.trim().slice(0, 60) } : {}) },
      });
    } catch {
      return Alert.alert(t('saveFailed'));
    }
    setInstalling(false);
    setModelId(null);
    setSerial('');
    Alert.alert(t('installSaved'));
    onSaved?.();
    await load();
  }

  /** The filter was taken away from the customer: its cartridges stop falling due once the office receives it. */
  function remove(v: FilterView) {
    Alert.alert(t('filterRemoveTitle'), t('filterRemoveConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('filterRemove'), style: 'destructive', onPress: () => void (async () => {
          try {
            await enqueue({
              opId: Crypto.randomUUID(), type: 'FILTER_REMOVE', clientCreatedAt: new Date().toISOString(), status: 'PENDING', error: null, attempts: 0,
              payload: { filterId: v.filter.id },
            });
          } catch {
            return Alert.alert(t('saveFailed'));
          }
          Alert.alert(t('filterRemoved'));
          onSaved?.();
          await load();
        })(),
      },
    ]);
  }

  async function save(v: FilterView) {
    const stageNos = [...picked].sort((a, b) => a - b);
    const check = checkChange(stageNos, date, v.filter.installedAt, today());
    if (check === 'NO_STAGE') return Alert.alert(t('filterNoStage'));
    if (check === 'BAD_DATE') return Alert.alert(t('date'));
    if (check === 'BEFORE_INSTALL') return Alert.alert(t('filterBeforeInstall'));
    if (check === 'FUTURE') return Alert.alert(t('filterFuture'));
    const opId = Crypto.randomUUID();
    try {
      await enqueue({
        opId, type: 'FILTER_CHANGE', clientCreatedAt: new Date().toISOString(), status: 'PENDING', error: null, attempts: 0,
        payload: { filterId: v.filter.id, changedAt: date, stageNos, ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}) },
      });
    } catch {
      return Alert.alert(t('saveFailed'));
    }
    setRecording(null);
    Alert.alert(t('filterSaved'), `${t('ref')}: ${opId.slice(0, 8)}`);
    onSaved?.();
    await load();
  }

  return (
    <>
      {views.map((v) => (
        <View key={v.filter.id} style={st.card}>
          <Text style={st.cardTitle}>{t('filterTitle')}</Text>
          <Text style={st.meta}>
            {pick(v.filter.model.nameAr, v.filter.model.nameEn)}{v.filter.serialNo ? ` · ${t('filterSerial')} ${v.filter.serialNo}` : ''} · {t('filterInstalled')} {v.filter.installedAt}
          </Text>
          {v.pendingChanges > 0 ? <Text style={st.pending}>{t('filterPending')}: {v.pendingChanges}</Text> : null}
          {v.stages.map((s) => (
            <View key={s.stageNo} style={st.row}>
              <Text style={st.stageNo}>{s.stageNo}</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.rowTitle} numberOfLines={1}>{pick(s.nameAr, s.nameEn)}</Text>
                <Text style={st.meta}>{s.lastChangedAt ? `${t('filterLastChange')} ${s.lastChangedAt}` : t('filterNever')}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[st.rowTitle, { color: tone(s.state) }]}>{t(`state${s.state}` as 'stateOK')}</Text>
                <Text style={st.meta}>{t('filterStageDue')} {s.dueDate}</Text>
              </View>
            </View>
          ))}
          {recording === v.filter.id ? (
            <View style={st.panel}>
              <Text style={st.label}>{t('filterPickStages')}</Text>
              {v.stages.map((s) => {
                const on = picked.has(s.stageNo);
                return (
                  <Pressable
                    key={s.stageNo}
                    style={st.pick}
                    onPress={() => setPicked((prev) => { const n = new Set(prev); if (on) n.delete(s.stageNo); else n.add(s.stageNo); return n; })}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? c.primary : c.sub} />
                    <Text style={st.rowTitle}>{s.stageNo}. {pick(s.nameAr, s.nameEn)}</Text>
                  </Pressable>
                );
              })}
              <Text style={st.label}>{t('date')}</Text>
              <TextInput style={st.input} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor={c.sub} autoCapitalize="none" maxLength={10} />
              <Text style={st.label}>{t('customerNotes')}</Text>
              <TextInput style={st.input} value={note} onChangeText={setNote} placeholder={t('customerNotes')} placeholderTextColor={c.sub} maxLength={300} />
              <View style={st.buttons}>
                <Pressable style={[st.button, { flex: 1 }]} onPress={() => void save(v)} accessibilityRole="button"><Text style={st.buttonText}>{t('save')}</Text></Pressable>
                <Pressable style={[st.button, st.ghost]} onPress={() => setRecording(null)} accessibilityRole="button"><Text style={[st.buttonText, { color: c.primary }]}>{t('cancel')}</Text></Pressable>
              </View>
            </View>
          ) : (
            <View style={st.buttons}>
              <Pressable style={[st.button, { flex: 1 }]} onPress={() => start(v)} accessibilityRole="button">
                <Text style={st.buttonText}>{t('filterRecordChange')}</Text>
              </Pressable>
              <Pressable style={[st.button, st.ghost]} onPress={() => remove(v)} accessibilityRole="button">
                <Text style={[st.buttonText, { color: c.danger }]}>{t('filterRemove')}</Text>
              </Pressable>
            </View>
          )}
        </View>
      ))}

      <View style={st.card}>
        <Text style={st.cardTitle}>{t('installTitle')}</Text>
        {waiting.map((w) => (
          <Text key={w.opId} style={st.pending}>
            {t('installPending')}: {pick(models.find((m) => m.id === w.filterModelId)?.nameAr ?? '', models.find((m) => m.id === w.filterModelId)?.nameEn ?? null)} · {w.installedAt}
          </Text>
        ))}
        {models.length === 0 ? (
          <Text style={st.meta}>{t('installNoModels')}</Text>
        ) : installing ? (
          <View>
            <Text style={st.label}>{t('installModel')}</Text>
            {models.map((m) => (
              <Pressable key={m.id} style={st.pick} onPress={() => setModelId(m.id)} accessibilityRole="radio" accessibilityState={{ selected: modelId === m.id }}>
                <Ionicons name={modelId === m.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={modelId === m.id ? c.primary : c.sub} />
                <Text style={st.rowTitle}>{pick(m.nameAr, m.nameEn)} · {m.stages.length}</Text>
              </Pressable>
            ))}
            <Text style={st.label}>{t('installDate')}</Text>
            <TextInput style={st.input} value={installedAt} onChangeText={setInstalledAt} placeholder="YYYY-MM-DD" placeholderTextColor={c.sub} autoCapitalize="none" maxLength={10} />
            <Text style={st.label}>{t('installSerial')}</Text>
            <TextInput style={st.input} value={serial} onChangeText={setSerial} placeholder={t('installSerial')} placeholderTextColor={c.sub} autoCapitalize="characters" maxLength={60} />
            <View style={st.buttons}>
              <Pressable style={[st.button, { flex: 1 }]} onPress={() => void install()} accessibilityRole="button"><Text style={st.buttonText}>{t('save')}</Text></Pressable>
              <Pressable style={[st.button, st.ghost]} onPress={() => setInstalling(false)} accessibilityRole="button"><Text style={[st.buttonText, { color: c.primary }]}>{t('cancel')}</Text></Pressable>
            </View>
          </View>
        ) : (
          <Pressable style={[st.button, st.ghost, { marginTop: 8 }]} onPress={() => { setInstalledAt(today()); setInstalling(true); }} accessibilityRole="button">
            <Text style={[st.buttonText, { color: c.primary }]}>{t('installTitle')}</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['c'], font: ReturnType<typeof useTheme>['font']) {
  return StyleSheet.create({
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginBottom: 10 },
    cardTitle: { color: c.text, fontSize: 13, fontFamily: font.extra, marginBottom: 4 },
    meta: { color: c.sub, fontSize: 11.5, fontFamily: font.regular, marginTop: 2 },
    pending: { color: c.primary, fontSize: 11.5, fontFamily: font.bold, marginTop: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: c.border, marginTop: 6 },
    stageNo: { width: 22, height: 22, borderRadius: 11, textAlign: 'center', textAlignVertical: 'center', backgroundColor: c.soft, color: c.primary, fontSize: 12, fontFamily: font.extra, overflow: 'hidden', lineHeight: 22 },
    rowTitle: { color: c.text, fontSize: 12, fontFamily: font.bold },
    panel: { marginTop: 10, borderTopWidth: 1, borderColor: c.border, paddingTop: 6 },
    label: { color: c.sub, fontSize: 11.5, fontFamily: font.bold, marginTop: 10, marginBottom: 4 },
    pick: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
    input: { backgroundColor: c.bg, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, fontSize: 14, fontFamily: font.regular },
    buttons: { flexDirection: 'row', gap: 8, marginTop: 12 },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 13, alignItems: 'center' },
    ghost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: c.border },
    buttonText: { color: '#fff', fontSize: 14, fontFamily: font.bold },
  });
}

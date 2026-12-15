import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Coords, isValidCoords, roundCoords } from '../core/location';
import { enqueue } from '../db/database';
import { t } from '../i18n';
import { useTheme } from './theme';

export function NewCustomerScreen({ onSaved }: { onSaved: () => void }) {
  const { c, font } = useTheme();
  const st = React.useMemo(() => makeStyles(c, font), [c, font]);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [spot, setSpot] = useState<Coords | null>(null);
  const [locating, setLocating] = useState(false);

  /** Standing at the new customer's door is the best moment to pin them on the map. */
  async function takeLocation() {
    if (locating) return;
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { Alert.alert(t('pinDenied')); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const here = roundCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      if (!isValidCoords(here.latitude, here.longitude)) { Alert.alert(t('pinFailed')); return; }
      if ((pos.coords.accuracy ?? 0) > 100) Alert.alert(t('pinWeak'), t('pinWeakBody').replace('{m}', String(Math.round(pos.coords.accuracy ?? 0))));
      setSpot(here);
    } catch {
      Alert.alert(t('pinFailed'));
    } finally {
      setLocating(false);
    }
  }
  const savingRef = useRef(false);

  async function save() {
    if (savingRef.current) return;
    if (!nameAr.trim()) return Alert.alert(t('customerNameAr'));
    savingRef.current = true;
    setSaving(true);
    try {
      await enqueue({
        opId: Crypto.randomUUID(),
        type: 'CUSTOMER',
        clientCreatedAt: new Date().toISOString(),
        status: 'PENDING',
        error: null,
        attempts: 0,
        // Only server-whitelisted fields are sent; lengths match NewCustomerPayload so sync cannot reject it.
        payload: {
          nameAr: nameAr.trim().slice(0, 200),
          ...(nameEn.trim() ? { nameEn: nameEn.trim().slice(0, 200) } : {}),
          ...(phone.trim() ? { phone: phone.trim().slice(0, 60) } : {}),
          ...(address.trim() ? { address: address.trim().slice(0, 300) } : {}),
          ...(spot ? { latitude: spot.latitude, longitude: spot.longitude } : {}),
        },
      });
    } catch {
      savingRef.current = false;
      setSaving(false);
      return Alert.alert(t('opFailed'));
    }
    savingRef.current = false;
    setSaving(false);
    Alert.alert(t('customerCreated'));
    onSaved();
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <Text style={st.title}>{t('newCustomerTitle')}</Text>

      <Text style={st.label}>{t('customerNameAr')} *</Text>
      <TextInput style={st.input} value={nameAr} onChangeText={setNameAr} placeholder={t('customerNameAr')} placeholderTextColor={c.sub} maxLength={200} />

      <Text style={st.label}>{t('customerNameEn')}</Text>
      <TextInput style={st.input} value={nameEn} onChangeText={setNameEn} placeholder={t('customerNameEn')} placeholderTextColor={c.sub} maxLength={200} />

      <Text style={st.label}>{t('customerPhone')}</Text>
      <TextInput style={st.input} value={phone} onChangeText={setPhone} placeholder={t('customerPhone')} placeholderTextColor={c.sub} keyboardType="phone-pad" maxLength={60} />

      <Text style={st.label}>{t('customerAddress')}</Text>
      <TextInput style={[st.input, { height: 90, textAlignVertical: 'top' }]} value={address} onChangeText={setAddress} placeholder={t('customerAddress')} placeholderTextColor={c.sub} multiline maxLength={300} />

      <Pressable style={[st.pin, locating ? st.buttonDisabled : null]} onPress={() => void takeLocation()} disabled={locating} accessibilityRole="button" accessibilityLabel={t('pinHere')}>
        <Ionicons name={spot ? 'pin' : 'pin-outline'} size={18} color={c.primary} />
        <Text style={st.pinText}>{locating ? t('pinSaving') : spot ? `${t('pinTaken')} · ${spot.latitude.toFixed(5)}, ${spot.longitude.toFixed(5)}` : t('pinHere')}</Text>
      </Pressable>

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
    input: { backgroundColor: c.card, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, fontSize: 15, fontFamily: font.regular },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 18 },
    buttonDisabled: { opacity: 0.5 },
    pin: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, marginTop: 14, backgroundColor: c.card },
    pinText: { color: c.primary, fontSize: 13, fontFamily: font.bold, flexShrink: 1 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
  });
}

import { BlurView } from 'expo-blur';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, GestureResponderEvent, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { login } from '../api/client';
import { FilterHero, HERO_COLORS } from '../components/FilterHero';
import { ParticleField, ParticleFieldHandle } from '../components/ParticleField';
import { t } from '../i18n';
import { font, useTheme } from './theme';

/** The API address is built into the app (app.json `extra.apiUrl`), so the form asks only for the account. */
export function LoginScreen({ onDone }: { onDone: () => void }) {
  const { c } = useTheme();
  const particles = useRef<ParticleFieldHandle>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      onDone();
    } catch (e) {
      setError(`${t('loginFailed')}: ${e instanceof Error ? e.message : ''}`);
    } finally {
      setBusy(false);
    }
  }

  // Touches anywhere on the screen (inputs included) stir the particles; the responder stays with the touched control.
  const stir = (e: GestureResponderEvent) => particles.current?.touch(e.nativeEvent.pageX, e.nativeEvent.pageY);

  return (
    <View style={styles.page} onTouchStart={stir} onTouchMove={stir}>
      <ParticleField ref={particles} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <FilterHero headline={t('loginHeadline')} sub={t('loginSub')} />
          <View style={styles.glassWrap}>
            <BlurView intensity={40} tint="dark" experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
            <View style={styles.glassShine} />
            <View style={styles.glass}>
              <Text style={styles.title}>{t('login')}</Text>
              <TextInput
                style={styles.input}
                placeholder={t('email')}
                placeholderTextColor="rgba(216, 236, 247, 0.55)"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                accessibilityLabel={t('email')}
              />
              <TextInput
                style={styles.input}
                placeholder={t('password')}
                placeholderTextColor="rgba(216, 236, 247, 0.55)"
                secureTextEntry
                autoComplete="password"
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={() => void submit()}
                accessibilityLabel={t('password')}
              />
              {busy ? <Text style={styles.note}>{t('waking')}</Text> : null}
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Pressable
                style={({ pressed }) => [styles.button, { backgroundColor: c.primaryFill, opacity: pressed || busy ? 0.85 : 1 }]}
                onPress={() => void submit()}
                disabled={busy}
                accessibilityRole="button"
              >
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{t('login')}</Text>}
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: HERO_COLORS.deep },
  content: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  glassWrap: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  glassShine: { position: 'absolute', top: 0, start: 0, end: 0, height: 1, backgroundColor: 'rgba(255, 255, 255, 0.35)' },
  glass: { padding: 22 },
  title: { color: '#ffffff', fontFamily: font.extra, fontSize: 22, marginBottom: 14 },
  input: {
    backgroundColor: 'rgba(4, 21, 43, 0.45)',
    color: '#ffffff',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: font.regular,
    marginBottom: 12,
  },
  note: { color: HERO_COLORS.sub, fontFamily: font.regular, textAlign: 'center', marginBottom: 8 },
  error: { color: '#ffb4ad', fontFamily: font.medium, marginBottom: 10 },
  button: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  buttonText: { color: '#ffffff', fontFamily: font.bold, fontSize: 16 },
});

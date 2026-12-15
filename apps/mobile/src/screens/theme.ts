import { StyleSheet, useColorScheme } from 'react-native';

/** Font families loaded once in App.tsx. Keeping them in the shared styles makes every screen consistent. */
export const font = {
  regular: 'Cairo_400Regular',
  medium: 'Cairo_500Medium',
  semibold: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
  extra: 'Cairo_800ExtraBold',
} as const;

export function useTheme() {
  const dark = useColorScheme() === 'dark';
  // One blue accent on neutral surfaces (same palette as the web app).
  // primary = text and icons; primaryFill = solid fills that carry white text (same in both themes, 6:1 with white).
  const c = dark
    ? {
        bg: '#1e1e20',
        card: '#2a2a2d',
        text: '#f5f5f7',
        sub: '#b4b4ba',
        primary: '#4da3ff',
        primaryDark: '#0a63d1',
        primaryFill: '#0a63d1',
        danger: '#ff7a73',
        border: '#3a3a3e',
        cream: '#232326',
        soft: '#14304f',
        successSoft: '#173324',
        dangerSoft: '#3d1b1c',
        amber: '#ffb454',
        amberSoft: '#3a2a12',
        white: '#ffffff',
        shadow: '#000000',
      }
    : {
        bg: '#f5f5f7',
        card: '#ffffff',
        text: '#1d1d1f',
        sub: '#55555a',
        primary: '#0a63d1',
        primaryDark: '#084fa8',
        primaryFill: '#0a63d1',
        danger: '#a4161a',
        border: '#e5e5ea',
        cream: '#f5f5f7',
        soft: '#e6f0fd',
        successSoft: '#e6f5ea',
        dangerSoft: '#fdecec',
        amber: '#8a4b00',
        amberSoft: '#fff1e0',
        white: '#ffffff',
        shadow: '#000000',
      };

  const s = StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg, padding: 16 },
    card: {
      backgroundColor: c.card,
      borderRadius: 12,
      padding: 14,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: c.border,
    },
    title: { color: c.text, fontSize: 22, fontFamily: font.bold, marginBottom: 12, letterSpacing: -0.3 },
    text: { color: c.text, fontSize: 15, fontFamily: font.regular },
    strong: { color: c.text, fontSize: 15, fontFamily: font.bold },
    sub: { color: c.sub, fontSize: 12, fontFamily: font.regular },
    input: {
      backgroundColor: c.card,
      color: c.text,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 10,
      padding: 12,
      fontSize: 15,
      fontFamily: font.regular,
      marginBottom: 10,
    },
    button: { backgroundColor: c.primaryFill, borderRadius: 12, padding: 15, alignItems: 'center', marginVertical: 6 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
    ghost: {
      borderRadius: 10,
      padding: 12,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
      marginVertical: 4,
      backgroundColor: c.card,
    },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    error: { color: c.danger, marginVertical: 6, fontFamily: font.regular, fontSize: 12 },
    chip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, fontSize: 11.5, fontFamily: font.bold },
    divider: { height: 1, backgroundColor: c.border, marginVertical: 10 },
  });
  return { c, s, font };
}

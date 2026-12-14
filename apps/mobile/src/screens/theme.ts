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
  const c = dark
    ? {
        bg: '#070d1d',
        card: '#101a33',
        text: '#eaf0ff',
        sub: '#9aabc9',
        primary: '#6b95ff',
        primaryDark: '#3d74ff',
        danger: '#ff7b81',
        border: '#22304f',
        cream: '#0b1428',
        soft: '#16213e',
        successSoft: '#123a30',
        dangerSoft: '#3a1d24',
        amber: '#ffc266',
        amberSoft: '#3a2f18',
        white: '#ffffff',
        shadow: '#000000',
      }
    : {
        bg: '#f5f7fd',
        card: '#ffffff',
        text: '#0d1b3e',
        sub: '#5c6b8a',
        primary: '#2f6bff',
        primaryDark: '#1f4fd8',
        danger: '#e0454a',
        border: '#e6eaf4',
        cream: '#f2f5fc',
        soft: '#eef3ff',
        successSoft: '#e7f7ef',
        dangerSoft: '#fdecec',
        amber: '#d98300',
        amberSoft: '#fdf3e3',
        white: '#ffffff',
        shadow: '#10234a',
      };

  const s = StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg, padding: 16 },
    card: {
      backgroundColor: c.card,
      borderRadius: 18,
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
      borderRadius: 14,
      padding: 12,
      fontSize: 15,
      fontFamily: font.regular,
      marginBottom: 10,
    },
    button: { backgroundColor: c.primary, borderRadius: 16, padding: 15, alignItems: 'center', marginVertical: 6 },
    buttonText: { color: '#fff', fontSize: 15, fontFamily: font.bold },
    ghost: {
      borderRadius: 14,
      padding: 12,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
      marginVertical: 4,
      backgroundColor: c.card,
    },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    error: { color: c.danger, marginVertical: 6, fontFamily: font.regular, fontSize: 12 },
    chip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, fontSize: 10, fontFamily: font.bold },
    divider: { height: 1, backgroundColor: c.border, marginVertical: 10 },
  });
  return { c, s, font };
}

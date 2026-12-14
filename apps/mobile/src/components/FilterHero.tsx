import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { font } from '../screens/theme';

/**
 * Login hero: a seven-stage water filter that stacks itself, then a drop
 * runs through it from murky to clean. Native-driver transforms only, and
 * everything stays still when the OS asks for reduced motion.
 */
const STAGE_COLORS = ['#b48a52', '#a79066', '#97967c', '#879d93', '#77a6ab', '#6bb6c6', '#5fd8ee'];
const STAGE_H = 16;
const GAP = 5;
export const HERO_COLORS = { deep: '#04152b', mid: '#0a2a52', ink: '#d8ecf7', sub: '#8fb1cc', clear: '#5fd8ee' };

export function FilterHero({ headline, sub }: { headline: string; sub: string }) {
  const [still, setStill] = useState(false);
  const stages = useMemo(() => STAGE_COLORS.map(() => new Animated.Value(0)), []);
  const drop = useRef(new Animated.Value(0)).current;
  const sway = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;
    let loops: Animated.CompositeAnimation[] = [];
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) {
        setStill(true);
        stages.forEach((v) => v.setValue(1));
        return;
      }
      Animated.stagger(
        110,
        stages.map((v) => Animated.spring(v, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true })),
      ).start();
      const dropLoop = Animated.loop(
        Animated.sequence([
          Animated.delay(900),
          Animated.timing(drop, { toValue: 1, duration: 2200, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.timing(drop, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      );
      const swayLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(sway, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(sway, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      );
      loops = [dropLoop, swayLoop];
      loops.forEach((l) => l.start());
    });
    return () => {
      cancelled = true;
      loops.forEach((l) => l.stop());
    };
  }, [stages, drop, sway]);

  const columnHeight = STAGE_COLORS.length * (STAGE_H + GAP);
  const rotate = sway.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] });

  return (
    <View style={styles.wrap} accessibilityRole="header">
      <View style={styles.glow} />
      <Animated.View style={[styles.column, { height: columnHeight + 22, transform: [{ rotate }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.cap} />
        {STAGE_COLORS.map((color, i) => (
          <Animated.View
            key={color}
            style={[
              styles.stage,
              {
                backgroundColor: color,
                opacity: stages[i],
                transform: [
                  { translateY: stages[i].interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) },
                  { scaleX: stages[i].interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
                ],
              },
            ]}
          >
            <View style={styles.stageShine} />
          </Animated.View>
        ))}
        {still ? null : (
          <Animated.View
            style={[
              styles.drop,
              {
                opacity: drop.interpolate({ inputRange: [0, 0.08, 0.9, 1], outputRange: [0, 1, 1, 0] }),
                transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [0, columnHeight + 16] }) }],
              },
            ]}
          />
        )}
      </Animated.View>
      <Text style={styles.brand}>TROVA ERP</Text>
      <Text style={styles.headline}>{headline}</Text>
      <Text style={styles.sub}>{sub}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: HERO_COLORS.mid,
    borderRadius: 22,
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: 18,
  },
  glow: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: HERO_COLORS.deep,
    opacity: 0.55,
    bottom: -150,
  },
  column: { width: 78, alignItems: 'center', marginBottom: 12 },
  cap: { width: 52, height: 10, borderRadius: 5, backgroundColor: '#9fb7d3', marginBottom: 4 },
  stage: { width: 78, height: STAGE_H, borderRadius: 8, marginBottom: GAP, overflow: 'hidden' },
  stageShine: { position: 'absolute', top: 2, start: 8, width: 22, height: 4, borderRadius: 2, backgroundColor: '#ffffff', opacity: 0.35 },
  drop: { position: 'absolute', top: 10, width: 9, height: 12, borderRadius: 6, backgroundColor: HERO_COLORS.clear },
  brand: { color: HERO_COLORS.sub, fontFamily: font.semibold, fontSize: 12, letterSpacing: 1 },
  headline: { color: HERO_COLORS.ink, fontFamily: font.extra, fontSize: 24, marginTop: 2, textAlign: 'center' },
  sub: { color: HERO_COLORS.sub, fontFamily: font.regular, fontSize: 13, marginTop: 4, textAlign: 'center' },
});

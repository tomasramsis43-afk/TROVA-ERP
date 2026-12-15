import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { dotY } from '../core/particles';
import { HERO_COLORS } from './FilterHero';

/**
 * Login background: water particles rising through the screen. `touch(x, y)` pushes the
 * particles near a finger away and draws a ripple there. Native-driver animations only;
 * nothing moves when the OS asks for reduced motion.
 */
export interface ParticleFieldHandle {
  touch: (x: number, y: number) => void;
}

const COUNT = 28;
const REACH = 130;

interface Dot {
  x: number;
  size: number;
  opacity: number;
  /** One trip from the bottom to the top, in ms. */
  duration: number;
  /** Where in its trip (0..1) the particle starts. */
  phase: number;
  rise: Animated.Value;
  push: Animated.ValueXY;
}

export const ParticleField = forwardRef<ParticleFieldHandle>(function ParticleField(_props, ref) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [still, setStill] = useState(false);
  const startedAt = useRef(Date.now());
  const lastTouch = useRef(0);
  const ripple = useRef({ x: new Animated.Value(-500), y: new Animated.Value(-500), t: new Animated.Value(1) }).current;

  const dots = useMemo<Dot[]>(() => {
    if (!box.width) return [];
    return Array.from({ length: COUNT }, () => {
      const phase = Math.random();
      return {
        x: Math.random() * box.width,
        size: 3 + Math.random() * 5,
        opacity: 0.3 + Math.random() * 0.55,
        duration: 9000 + Math.random() * 10000,
        phase,
        rise: new Animated.Value(phase),
        push: new Animated.ValueXY({ x: 0, y: 0 }),
      };
    });
  }, [box.width, box.height]);

  useEffect(() => {
    let cancelled = false;
    const running: Animated.CompositeAnimation[] = [];
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      setStill(reduce);
      if (reduce) return;
      startedAt.current = Date.now();
      for (const d of dots) {
        const anim = Animated.sequence([
          Animated.timing(d.rise, { toValue: 1, duration: d.duration * (1 - d.phase), easing: Easing.linear, useNativeDriver: true }),
          Animated.loop(Animated.sequence([
            Animated.timing(d.rise, { toValue: 0, duration: 0, useNativeDriver: true }),
            Animated.timing(d.rise, { toValue: 1, duration: d.duration, easing: Easing.linear, useNativeDriver: true }),
          ])),
        ]);
        running.push(anim);
        anim.start();
      }
    });
    return () => {
      cancelled = true;
      running.forEach((a) => a.stop());
    };
  }, [dots]);

  useImperativeHandle(ref, () => ({
    touch(x, y) {
      if (still || !box.height) return;
      const now = Date.now();
      if (now - lastTouch.current < 60) return;
      lastTouch.current = now;
      ripple.x.setValue(x - 60);
      ripple.y.setValue(y - 60);
      ripple.t.setValue(0);
      Animated.timing(ripple.t, { toValue: 1, duration: 750, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      const elapsed = now - startedAt.current;
      for (const d of dots) {
        const dx = d.x - x;
        const dy = dotY(d, box.height, elapsed) - y;
        const dist = Math.hypot(dx, dy);
        if (dist > REACH || dist < 1) continue;
        const force = (1 - dist / REACH) * 80;
        Animated.sequence([
          Animated.spring(d.push, { toValue: { x: (dx / dist) * force, y: (dy / dist) * force }, speed: 40, bounciness: 4, useNativeDriver: true }),
          Animated.spring(d.push, { toValue: { x: 0, y: 0 }, speed: 2, bounciness: 2, useNativeDriver: true }),
        ]).start();
      }
    },
  }), [dots, still, ripple, box.height]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - box.width) > 1 || Math.abs(height - box.height) > 1) setBox({ width, height });
  };

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View
        style={[styles.ripple, {
          opacity: ripple.t.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
          transform: [
            { translateX: ripple.x },
            { translateY: ripple.y },
            { scale: ripple.t.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1.5] }) },
          ],
        }]}
      />
      {dots.map((d, i) => (
        <Animated.View
          key={i}
          style={[styles.dot, {
            width: d.size,
            height: d.size,
            borderRadius: d.size / 2,
            opacity: d.opacity,
            left: d.x,
            transform: [
              { translateX: d.push.x },
              { translateY: Animated.add(d.push.y, d.rise.interpolate({ inputRange: [0, 1], outputRange: [box.height + 10, -10] })) },
            ],
          }]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  dot: { position: 'absolute', top: 0, backgroundColor: HERO_COLORS.clear },
  ripple: { position: 'absolute', left: 0, top: 0, width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: HERO_COLORS.clear },
});

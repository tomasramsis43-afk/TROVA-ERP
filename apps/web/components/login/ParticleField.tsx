'use client';

import React, { useEffect, useRef } from 'react';

/**
 * Login background: drifting water particles joined by faint lines. The pointer
 * pushes nearby particles away and links to them, like a hand moving through water.
 * Draws one still frame when the user prefers reduced motion, and pauses while the tab is hidden.
 */
const DOT = '95, 216, 238'; // --water-clear
const LINK_DISTANCE = 118;
const POINTER_RADIUS = 160;

interface Particle { x: number; y: number; vx: number; vy: number; r: number; hx: number; hy: number }

export function ParticleField({ className = 'login-particles' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];
    let frame = 0;
    const pointer = { x: -9999, y: -9999, active: false };

    const seed = () => {
      const count = Math.min(120, Math.max(36, Math.round((width * height) / 13000)));
      particles = Array.from({ length: count }, () => {
        const x = Math.random() * width;
        const y = Math.random() * height;
        return { x, y, hx: x, hy: y, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, r: 1 + Math.random() * 1.8 };
      });
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      if (still) draw();
    };

    const step = () => {
      for (const p of particles) {
        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < POINTER_RADIUS && d > 0.1) {
            const force = (1 - d / POINTER_RADIUS) * 1.4;
            p.vx += (dx / d) * force;
            p.vy += (dy / d) * force;
          }
        }
        p.vx *= 0.94;
        p.vy *= 0.94;
        // A gentle current keeps everything alive even without the pointer.
        p.vx += (Math.random() - 0.5) * 0.04;
        p.vy += (Math.random() - 0.5) * 0.04 - 0.004;
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -10) p.x = width + 10; else if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10; else if (p.y > height + 10) p.y = -10;
      }
    };

    // The colour follows the --particle-rgb custom property (light vs dark backdrop); re-read about once a second.
    let tint = DOT;
    let tintAge = 0;
    const readTint = () => {
      tint = getComputedStyle(canvas).getPropertyValue('--particle-rgb').trim() || DOT;
    };
    readTint();

    const draw = () => {
      if (++tintAge > 60) { tintAge = 0; readTint(); }
      const DOT = tint;
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < LINK_DISTANCE) {
            ctx.strokeStyle = `rgba(${DOT}, ${(1 - d / LINK_DISTANCE) * 0.22})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
        if (pointer.active) {
          const d = Math.hypot(a.x - pointer.x, a.y - pointer.y);
          if (d < POINTER_RADIUS * 1.25) {
            ctx.strokeStyle = `rgba(${DOT}, ${(1 - d / (POINTER_RADIUS * 1.25)) * 0.5})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }
      for (const p of particles) {
        ctx.fillStyle = `rgba(${DOT}, 0.85)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (pointer.active) {
        const glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, POINTER_RADIUS);
        glow.addColorStop(0, `rgba(${DOT}, 0.12)`);
        glow.addColorStop(1, `rgba(${DOT}, 0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(pointer.x - POINTER_RADIUS, pointer.y - POINTER_RADIUS, POINTER_RADIUS * 2, POINTER_RADIUS * 2);
      }
    };

    const loop = () => {
      step();
      draw();
      frame = window.requestAnimationFrame(loop);
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };
    const onLeave = () => { pointer.active = false; };
    const onVisibility = () => {
      window.cancelAnimationFrame(frame);
      if (!document.hidden && !still) frame = window.requestAnimationFrame(loop);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    if (!still) {
      window.addEventListener('pointermove', onMove, { passive: true });
      document.documentElement.addEventListener('pointerleave', onLeave);
      document.addEventListener('visibilitychange', onVisibility);
      frame = window.requestAnimationFrame(loop);
    }
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

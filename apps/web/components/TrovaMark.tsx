import React from 'react';

/**
 * Trova "four petals" mark — the shared logo of every Trova product (Trova Design System).
 * The navy petal follows `--trova-mark-ink` (light in the dark theme); `light` forces white for dark or accent surfaces.
 */
export function TrovaMark({ size = 32, light = false, className }: { size?: number; light?: boolean; className?: string }) {
  const petal = 'M30 30C30 15 19 4 4 4C4 19 15 30 30 30Z';
  return (
    <svg
      className={['trova-mark', className].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <path d={petal} fill="#8DB9F0" />
      <path d={petal} fill="#F5B69E" transform="rotate(90 32 32)" />
      <path d={petal} style={{ fill: light ? '#FFFFFF' : 'var(--trova-mark-ink, #2E2A6B)' }} transform="rotate(180 32 32)" />
      <path d={petal} fill="#B7A6EE" transform="rotate(270 32 32)" />
    </svg>
  );
}

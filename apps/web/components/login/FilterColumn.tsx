'use client';

import React from 'react';

/** The seven stages of a typical home RO filter, from raw water to drinking water. */
const STAGES = [
  { ar: 'رواسب', en: 'Sediment' },
  { ar: 'كربون حبيبي', en: 'Granular carbon' },
  { ar: 'كربون مضغوط', en: 'Carbon block' },
  { ar: 'غشاء RO', en: 'RO membrane' },
  { ar: 'كربون نهائي', en: 'Post carbon' },
  { ar: 'أملاح معدنية', en: 'Minerals' },
  { ar: 'قلوي', en: 'Alkaline' },
] as const;

/**
 * Decorative 3D filter column for the sign-in screen: seven stacked cartridges that turn slowly while a drop
 * travels through them and leaves clear. Pure CSS (transforms only), hidden from assistive technology, and
 * static when the user prefers reduced motion.
 */
export function FilterColumn({ lang }: { lang: 'ar' | 'en' }) {
  return (
    <div className="filter3d" aria-hidden="true">
      <div className="filter3d-col">
        <div className="filter3d-cap" />
        {STAGES.map((stage, i) => (
          <div className="filter3d-stage" key={stage.en} style={{ '--i': i } as React.CSSProperties}>
            <div className="filter3d-body">
              <span className="filter3d-top" />
            </div>
            <span className="filter3d-label">
              <b>{i + 1}</b>
              {lang === 'ar' ? stage.ar : stage.en}
            </span>
          </div>
        ))}
        <div className="filter3d-drop" />
        <div className="filter3d-drop filter3d-drop--late" />
      </div>
      <div className="filter3d-pool">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

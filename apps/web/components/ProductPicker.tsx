'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from './Providers';
import { Input, Money } from './ui';
import { get } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';

export interface ProductLite {
  id: string;
  code: string;
  barcode?: string | null;
  nameAr: string;
  nameEn: string;
  baseUnitId: string;
  baseUnit?: { id: string; nameAr: string; nameEn: string };
  units?: { unitId: string; factor: string; unit?: { id: string; nameAr: string; nameEn: string } }[];
  retailPrice: string;
  wholesalePrice: string;
  purchasePrice: string;
}

// Module-level cache so opening multiple invoice lines or modals is instant.
let cachedProducts: ProductLite[] | null = null;
let cachePromise: Promise<ProductLite[]> | null = null;

async function loadCatalog(): Promise<ProductLite[]> {
  if (cachedProducts) return cachedProducts;
  if (!cachePromise) {
    cachePromise = get<{ items: ProductLite[] }>('products?pageSize=250&active=true')
      .then((res) => {
        cachedProducts = res.items ?? [];
        return cachedProducts;
      })
      .catch(() => {
        cachePromise = null;
        return [];
      });
  }
  return cachePromise;
}

export function invalidateProductPickerCache() {
  cachedProducts = null;
  cachePromise = null;
}

/** Fast, portal-rendered searchable product select used by document lines. */
export function ProductPicker({ value, onPick }: { value: ProductLite | null; onPick: (p: ProductLite | null) => void }) {
  const { tr, lang } = useApp();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<ProductLite[]>(cachedProducts ?? []);
  const [remoteItems, setRemoteItems] = useState<ProductLite[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 320 });

  const debounced = useDebounced(q, 180);
  const boxRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    loadCatalog().then((items) => {
      if (alive) setCatalog(items);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Update floating dropdown position whenever opened or scrolled/resized.
  useEffect(() => {
    if (!open || value) return;
    const updatePos = () => {
      if (!boxRef.current) return;
      const r = boxRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 320) });
    };
    updatePos();
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open, value]);

  // Close on outside click (checking both trigger box and portal menu).
  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      const target = e.target as Node;
      if (boxRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  // Instant local filtering from preloaded catalog.
  const localMatches = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return catalog.slice(0, 30);
    return catalog
      .filter(
        (p) =>
          p.code.toLowerCase().includes(term) ||
          p.nameAr.toLowerCase().includes(term) ||
          p.nameEn.toLowerCase().includes(term) ||
          (p.barcode && p.barcode.toLowerCase().includes(term)),
      )
      .slice(0, 30);
  }, [catalog, q]);

  // If catalog is large (>= 250) and local search finds nothing, query server.
  useEffect(() => {
    const term = debounced.trim();
    if (!open || !term || catalog.length < 250 || localMatches.length > 0) {
      setRemoteItems(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    get<{ items: ProductLite[] }>(`products?q=${encodeURIComponent(term)}&pageSize=20&active=true`)
      .then((res) => {
        if (!cancelled) setRemoteItems(res.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setRemoteItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, debounced, catalog.length, localMatches.length]);

  const items = remoteItems ?? localMatches;

  useEffect(() => {
    setActiveIdx(0);
  }, [q, open]);

  function selectProduct(p: ProductLite) {
    onPick(p);
    setOpen(false);
    setQ('');
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') setOpen(true);
      return;
    }
    if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, Math.max(0, items.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && items[activeIdx]) {
      e.preventDefault();
      selectProduct(items[activeIdx]);
    }
  }

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      {value ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid var(--line)', borderRadius: 8, padding: '0 8px', height: 38, background: 'var(--card)' }}>
          <span className="tree-code">{value.code}</span>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {lang === 'ar' ? value.nameAr : value.nameEn}
          </span>
          <button type="button" className="mini-btn" onClick={() => { onPick(null); setQ(''); setOpen(true); }} title={tr('تغيير', 'Change')}>
            ×
          </button>
        </div>
      ) : (
        <Input
          value={q}
          placeholder={tr('ابحث بالكود أو الاسم أو الباركود…', 'Search code, name or barcode…')}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onKeyDown={handleKeyDown}
        />
      )}
      {open && !value && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              className="card"
              style={{
                position: 'fixed',
                top: pos.top,
                left: pos.left,
                width: pos.width,
                zIndex: 9999,
                padding: 4,
                maxHeight: 280,
                overflowY: 'auto',
                boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
              }}
            >
              {loading ? (
                <div className="hint" style={{ padding: 10 }}>{tr('جارٍ البحث…', 'Searching…')}</div>
              ) : items.length === 0 ? (
                <div className="hint" style={{ padding: 10 }}>{tr('لا نتائج مطابقة', 'No matching products')}</div>
              ) : (
                items.map((p, idx) => (
                  <button
                    type="button"
                    key={p.id}
                    className="nav-item"
                    style={{
                      color: 'var(--text)',
                      width: '100%',
                      background: idx === activeIdx ? 'var(--bg-soft, rgba(128,128,128,0.12))' : 'none',
                      border: 0,
                      cursor: 'pointer',
                      borderRadius: 6,
                    }}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => selectProduct(p)}
                  >
                    <span className="tree-code">{p.code}</span>
                    <span style={{ flex: 1, textAlign: 'start', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {lang === 'ar' ? p.nameAr : p.nameEn}
                    </span>
                    <Money value={p.retailPrice} />
                  </button>
                ))
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

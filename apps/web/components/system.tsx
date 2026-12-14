'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Icon, IconName } from './Icon';
import { Card, CardHead } from './ui';

/* ------------------------------------------------------------------ helpers */

function useOutside<T extends HTMLElement>(
  ref: React.RefObject<T | null>,
  onOutside: () => void,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [ref, onOutside, active]);
}

function useEscape(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [active, onEscape]);
}

/* ------------------------------------------------------------------ inputs */

export function SearchInput({
  value,
  onChange,
  placeholder = 'بحث…',
  className = '',
  ...rest
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <div className={`search-input ${className}`}>
      <Icon name="search" size={16} />
      <input
        {...rest}
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {value ? (
        <button type="button" className="search-clear" aria-label="مسح البحث" onClick={() => onChange('')}>
          <Icon name="close" size={13} />
        </button>
      ) : null}
    </div>
  );
}

export const NumberInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function NumberInput({ className = '', ...rest }, ref) {
    return <input ref={ref} {...rest} type="number" inputMode="decimal" className={`input num-input ${className}`} />;
  },
);

const moneyFormat = (raw: string | number): string => {
  const n = Number(String(raw).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export function CurrencyInput({
  value,
  onChange,
  currency = 'ج.م',
  placeholder = '0.00',
  disabled,
  id,
  className = '',
}: {
  value: string | number | null | undefined;
  onChange: (v: string) => void;
  currency?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}) {
  const [text, setText] = useState(() => (value === null || value === undefined || value === '' ? '' : moneyFormat(value)));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(value === null || value === undefined || value === '' ? '' : moneyFormat(value));
  }, [value, focused]);

  return (
    <div className={`input-affix ${className}`}>
      <input
        id={id}
        className="input mono"
        dir="ltr"
        inputMode="decimal"
        disabled={disabled}
        placeholder={placeholder}
        value={text}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value.replace(/[^\d.-]/g, ''));
        }}
        onBlur={() => {
          setFocused(false);
          setText(value === null || value === undefined || value === '' ? '' : moneyFormat(value));
        }}
      />
      <span className="affix" aria-hidden="true">{currency}</span>
    </div>
  );
}

export const DateInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function DateInput({ className = '', ...rest }, ref) {
    return <input ref={ref} {...rest} type="date" className={`input mono ${className}`} />;
  },
);

export function DateRange({
  from,
  to,
  onChange,
  className = '',
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  className?: string;
}) {
  return (
    <div className={`date-range ${className}`}>
      <DateInput aria-label="من تاريخ" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} />
      <span className="date-sep" aria-hidden="true">—</span>
      <DateInput aria-label="إلى تاريخ" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} />
    </div>
  );
}

export type Option = { value: string; label: React.ReactNode };

export function MultiSelect({
  options,
  value,
  onChange,
  placeholder = 'اختر…',
  disabled,
  className = '',
}: {
  options: Option[];
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false), open);
  useEscape(open, () => setOpen(false));

  const toggle = (v: string) => {
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  };

  const selected = options.filter((o) => value.includes(o.value));

  return (
    <div className={`multi-select ${className}`} ref={ref}>
      <button
        type="button"
        className={`select multi-trigger${open ? ' open' : ''}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={selected.length ? 'multi-value' : 'multi-placeholder'}>
          {selected.length ? selected.map((o) => o.label).filter(Boolean).join('، ') : placeholder}
        </span>
        <Icon name="chevron-down" size={15} />
      </button>
      {open ? (
        <div className="multi-pop" role="listbox" aria-multiselectable="true">
          {options.length === 0 ? <div className="multi-empty">لا توجد خيارات</div> : null}
          {options.map((o) => {
            const checked = value.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={checked}
                className={`multi-option${checked ? ' selected' : ''}`}
                onClick={() => toggle(o.value)}
              >
                <span className={`multi-check${checked ? ' on' : ''}`}>{checked ? <Icon name="check" size={12} /> : null}</span>
                <span>{o.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: React.ReactNode;
  disabled?: boolean;
  id?: string;
}) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <label className={`switch${disabled ? ' disabled' : ''}`} htmlFor={inputId}>
      <input id={inputId} type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
      {label ? <span className="switch-label">{label}</span> : null}
    </label>
  );
}

export function RadioGroup({
  name,
  value,
  onChange,
  options,
  label,
  disabled,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  label?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <fieldset className="radio-group">
      {label ? <legend>{label}</legend> : null}
      {options.map((o) => (
        <label key={o.value} className={`radio${disabled ? ' disabled' : ''}`}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            disabled={disabled}
            onChange={() => onChange(o.value)}
          />
          <span className="radio-mark" aria-hidden="true" />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/* ------------------------------------------------------------------ overlays */

export function Tooltip({
  label,
  children,
  side = 'top',
}: {
  label: string;
  children: React.ReactNode;
  side?: 'top' | 'bottom';
}) {
  return (
    <span className="tt" data-tip={label} data-side={side} title={label}>
      {children}
    </span>
  );
}

export type MenuItem = {
  label: React.ReactNode;
  icon?: IconName;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
};

export function DropdownMenu({
  trigger,
  items,
  align = 'end',
  className = '',
}: {
  trigger: React.ReactNode;
  items: MenuItem[];
  align?: 'start' | 'end';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false), open);
  useEscape(open, () => setOpen(false));

  return (
    <div className={`dropdown ${className}`} ref={ref}>
      <span onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        {trigger}
      </span>
      {open ? (
        <div className={`menu menu-${align}`} role="menu">
          {items.map((it, i) =>
            it.separator ? (
              <div key={`sep-${i}`} className="menu-sep" role="separator" />
            ) : (
              <button
                key={i}
                type="button"
                role="menuitem"
                disabled={it.disabled}
                className={`menu-item${it.danger ? ' danger' : ''}`}
                onClick={() => {
                  setOpen(false);
                  it.onClick?.();
                }}
              >
                {it.icon ? <Icon name={it.icon} size={15} /> : null}
                {it.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 420,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  useEscape(open, onClose);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" style={{ width: `min(${width}px, 100vw)` }} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="drawer-head">
          <div>
            <div className="drawer-title">{title}</div>
            {subtitle ? <div className="drawer-sub">{subtitle}</div> : null}
          </div>
          <button type="button" className="icon-btn" aria-label="إغلاق" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer ? <div className="drawer-foot">{footer}</div> : null}
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ feedback */

export function Skeleton({
  width = '100%',
  height = 12,
  radius = 6,
  className = '',
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  className?: string;
}) {
  return <span className={`skeleton ${className}`} style={{ width, height, borderRadius: radius }} aria-hidden="true" />;
}

export function SkeletonTable({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="skeleton-table" role="status" aria-label="جارٍ التحميل">
      {Array.from({ length: rows }).map((_, r) => (
        <div className="skeleton-row" key={r}>
          {Array.from({ length: cols }).map((__, c) => (
            <Skeleton key={c} height={14} width={c === 0 ? '60%' : c === cols - 1 ? '40%' : '80%'} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Progress({
  value,
  max = 100,
  tone = 'primary',
  label,
}: {
  value: number;
  max?: number;
  tone?: 'primary' | 'ok' | 'warn' | 'danger';
  label?: React.ReactNode;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="progress-wrap">
      {label ? <div className="progress-label">{label}</div> : null}
      <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        <span className={`progress-bar ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export type TimelineItem = {
  title: React.ReactNode;
  sub?: React.ReactNode;
  time?: React.ReactNode;
  tone?: 'ok' | 'warn' | 'danger' | 'info' | 'muted';
};

export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="timeline">
      {items.map((it, i) => (
        <li className="timeline-item" key={i}>
          <span className={`timeline-dot ${it.tone ?? 'info'}`} aria-hidden="true" />
          <div className="timeline-body">
            <div className="timeline-title">{it.title}</div>
            {it.sub ? <div className="timeline-sub">{it.sub}</div> : null}
          </div>
          {it.time ? <div className="timeline-time">{it.time}</div> : null}
        </li>
      ))}
    </ol>
  );
}

export function ActivityFeed({ items }: { items: TimelineItem[] }) {
  return <Timeline items={items} />;
}

export function ErrorState({
  message = 'تعذّر تحميل البيانات.',
  onRetry,
}: {
  message?: React.ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div className="error-state" role="alert">
      <Icon name="alert" size={28} />
      <div className="error-state-msg">{message}</div>
      {onRetry ? (
        <button type="button" className="btn ghost sm" onClick={onRetry}>
          <Icon name="refresh" size={14} /> إعادة المحاولة
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ files */

export function FileUpload({
  onFiles,
  accept,
  multiple = false,
  label = 'اسحب الملف هنا أو اضغط للاختيار',
  hint,
  disabled,
}: {
  onFiles: (files: FileList) => void;
  accept?: string;
  multiple?: boolean;
  label?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  return (
    <div
      className={`file-upload${drag ? ' drag' : ''}${disabled ? ' disabled' : ''}`}
      onDragOver={(e) => {
        if (disabled) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (disabled) return;
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
      }}
      onClick={() => !disabled && inputRef.current?.click()}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
    >
      <Icon name="upload" size={26} />
      <div className="file-upload-label">{label}</div>
      {hint ? <div className="file-upload-hint">{hint}</div> : null}
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          if (e.target.files?.length) onFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ navigation */

export function FilterBar({
  children,
  onClear,
  className = '',
}: {
  children: React.ReactNode;
  onClear?: () => void;
  className?: string;
}) {
  return (
    <div className={`filter-bar ${className}`}>
      <div className="filter-fields">{children}</div>
      {onClear ? (
        <button type="button" className="btn ghost sm" onClick={onClear}>
          <Icon name="close" size={13} /> مسح الفلاتر
        </button>
      ) : null}
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: React.ReactNode; href?: string }[] }) {
  return (
    <nav className="breadcrumbs" aria-label="مسار التنقل">
      {items.map((it, i) => {
        const last = i === items.length - 1;
        return (
          <span key={i} className="crumb">
            {it.href && !last ? (
              <a href={it.href}>{it.label}</a>
            ) : (
              <span aria-current={last ? 'page' : undefined}>{it.label}</span>
            )}
            {!last ? <Icon name="chevron-start" size={12} className="crumb-sep" /> : null}
          </span>
        );
      })}
    </nav>
  );
}

/* ------------------------------------------------------------------ charts */

export function ChartCard({
  title,
  sub,
  actions,
  children,
  className = '',
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={`chart-card ${className}`}>
      <CardHead title={title} sub={sub}>{actions}</CardHead>
      <div className="card-body">{children}</div>
    </Card>
  );
}

export function Legend({ items }: { items: { label: React.ReactNode; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((it, i) => (
        <span className="legend-item" key={i}>
          <span className="legend-swatch" style={{ background: it.color }} aria-hidden="true" />
          {it.label}
        </span>
      ))}
    </div>
  );
}

export function BarChart({
  data,
  height = 190,
  format,
  ariaLabel,
}: {
  data: { label: React.ReactNode; value: number }[];
  height?: number;
  format?: (n: number) => string;
  ariaLabel?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bar-chart" style={{ height }} role="img" aria-label={ariaLabel ?? 'رسم أعمدة'}>
      {data.map((d, i) => (
        <div className="bar-col" key={i}>
          <span className="bar-value">{format ? format(d.value) : d.value}</span>
          <span className="bar-fill" style={{ height: `${Math.max(2, (d.value / max) * 100)}%` }} />
          <span className="bar-label">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export function LineChart({
  data,
  height = 190,
  ariaLabel,
}: {
  data: { label: React.ReactNode; value: number }[];
  height?: number;
  ariaLabel?: string;
}) {
  const W = 100;
  const H = 40;
  const max = Math.max(1, ...data.map((d) => d.value));
  const min = Math.min(0, ...data.map((d) => d.value));
  const span = max - min || 1;
  const pts = data.map((d, i) => {
    const x = data.length <= 1 ? 0 : (i / (data.length - 1)) * W;
    const y = H - ((d.value - min) / span) * (H - 4) - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const area = `0,${H} ${pts.join(' ')} ${W},${H}`;

  return (
    <div className="line-chart" role="img" aria-label={ariaLabel ?? 'رسم خطي'}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height }}>
        <line x1="0" y1="10" x2={W} y2="10" className="lc-grid" />
        <line x1="0" y1="20" x2={W} y2="20" className="lc-grid" />
        <line x1="0" y1="30" x2={W} y2="30" className="lc-grid" />
        <polygon points={area} className="lc-area" />
        <polyline points={pts.join(' ')} className="lc-line" />
      </svg>
      <div className="line-labels">
        {data.map((d, i) => (
          <span key={i}>{d.label}</span>
        ))}
      </div>
    </div>
  );
}

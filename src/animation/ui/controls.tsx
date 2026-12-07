import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export function Section({ title, children, defaultOpen = true, actions, badge }: { title: string; children: ReactNode; defaultOpen?: boolean; actions?: ReactNode; badge?: string | number }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="ams-section">
      <header onClick={() => setOpen(!open)}>
        <Icon name={open ? 'chevD' : 'chevR'} size={12} /><span>{title}</span>{badge !== undefined && <em>{badge}</em>}
        <div className="ams-section-actions" onClick={(e) => e.stopPropagation()}>{actions}</div>
      </header>
      {open && <div className="ams-section-body">{children}</div>}
    </section>
  );
}
export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="ams-row" title={hint}><span>{label}</span><div>{children}</div></label>;
}
export function Num({ value, onChange, step = 1, min, max, unit, width, ariaLabel }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit?: string; width?: number; ariaLabel?: string }) {
  const [text, setText] = useState(String(round(value)));
  useEffect(() => setText(String(round(value))), [value]);
  const commit = (s: string) => { const n = Number(s); if (s.trim() !== '' && Number.isFinite(n)) onChange(clamp(n, min, max)); else setText(String(round(value))); };
  return (
    <span className="ams-num" style={width ? { width } : undefined}>
      <input type="text" inputMode="decimal" aria-label={ariaLabel} value={text} onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const n = clamp(round(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)), min, max); setText(String(n)); onChange(n); } }} />
      {unit && <i>{unit}</i>}
    </span>
  );
}
const round = (v: number) => Math.round(v * 10000) / 10000;
const clamp = (v: number, min?: number, max?: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));

export function Slider({ value, onChange, min = 0, max = 1, step = 0.01, ariaLabel }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; ariaLabel?: string }) {
  return <input className="ams-slider" type="range" aria-label={ariaLabel} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />;
}
export function Select<T extends string>({ value, onChange, options, ariaLabel }: { value: T; onChange: (v: T) => void; options: readonly (T | { value: T; label: string })[]; ariaLabel?: string }) {
  return (
    <select className="ams-select" aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => { const v = typeof o === 'string' ? o : o.value, l = typeof o === 'string' ? o : o.label; return <option key={v} value={v}>{l}</option>; })}
    </select>
  );
}
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={value} aria-label={label} className={`ams-toggle${value ? ' on' : ''}`} onClick={() => onChange(!value)}><i /></button>;
}
export function Text({ value, onChange, placeholder, mono, invalid }: { value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean; invalid?: boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <input className={`ams-text${mono ? ' mono' : ''}${invalid ? ' invalid' : ''}`} value={text} placeholder={placeholder} spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onChange(text)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}
export function IconButton({ icon, label, onClick, active, disabled, size = 15, tone }: { icon: IconName; label: string; onClick?: () => void; active?: boolean; disabled?: boolean; size?: number; tone?: 'danger' }) {
  return <button type="button" className={`ams-ib${active ? ' on' : ''}${tone ? ' ' + tone : ''}`} title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}><Icon name={icon} size={size} /></button>;
}
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: readonly { value: T; label: string; icon?: IconName }[] }) {
  return <div className="ams-seg" role="group">{options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.icon && <Icon name={o.icon} size={13} />}{o.label}</button>)}</div>;
}
export function Note({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return <div className={`ams-note ${tone}`}><Icon name={tone === 'info' ? 'info' : 'warn'} size={13} /><span>{children}</span></div>;
}

import type { TxParam, TxParamValue } from '@/lib/transitions';

/** Small, accessible form controls shared by the transition panel. Each row is a label, the control and a live value. */
export function Row({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={`tx-row${wide ? ' wide' : ''}`} title={hint}><span className="tx-lab">{label}</span>{children}</label>;
}
export function Range({ label, hint, value, min, max, step = 0.01, unit, onChange }: { label: string; hint?: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  const dec = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return <Row label={label} hint={hint}>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} aria-label={label} />
    <output>{Number(value).toFixed(dec)}{unit ?? ''}</output>
  </Row>;
}
export function Switch({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return <Row label={label} hint={hint}><input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} aria-label={label} /></Row>;
}
export function Select<T extends string | number>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <Row label={label} hint={hint}>
    <select value={String(value)} aria-label={label} onChange={(e) => { const o = options.find((x) => String(x[0]) === e.target.value); if (o) onChange(o[0]); }}>
      {options.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
    </select>
  </Row>;
}

/** Renders one effect parameter from its schema. */
export function ParamField({ P, value, onChange }: { P: TxParam; value: TxParamValue; onChange: (v: TxParamValue) => void }) {
  const label = P.label ?? P.k;
  if (P.t === 'f') return <Range label={label} value={value as number} min={P.min ?? 0} max={P.max ?? 1} step={P.step ?? 0.01} unit={P.u} onChange={onChange} />;
  if (P.t === 'b') return <Switch label={label} value={value === 1} onChange={(v) => onChange(v ? 1 : 0)} />;
  if (P.t === 's') return <Select label={label} value={value as number} options={(P.opts ?? []).map((o) => [o[0], o[1] ?? String(o[0])] as [number, string])} onChange={onChange} />;
  if (P.t === 'c') return <Row label={label}><input type="color" value={value as string} aria-label={label} onChange={(e) => onChange(e.target.value)} /><output>{String(value)}</output></Row>;
  if (P.t === 'pt') {
    const v = value as [number, number];
    return <div className="tx-pt"><Range label={`${label} · X`} value={v[0]} min={0} max={1} step={0.01} onChange={(x) => onChange([x, v[1]])} /><Range label={`${label} · Y`} value={v[1]} min={0} max={1} step={0.01} onChange={(y) => onChange([v[0], y])} /></div>;
  }
  return null;
}

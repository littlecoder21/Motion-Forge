import { useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Animation, DeepPartial, EasingSpec, ScrollAnchor, ScrollConfig, Stagger, Target, TargetKind, Timeline } from '../project/types';
import { CHANNELS, GROUP_LABEL, channelMeta, isVarChannel, type ChannelGroup } from '../project/channels';
import { defaultContainerTransition, scrollDefaultsFor } from '../project/defaults';
import * as ops from '../project/ops';
import { validateProject } from '../project/schema';
import { EasingEditor } from './EasingEditor';
import { RangeDiagram } from './RangeDiagram';
import { IconButton, Note, Num, Row, Section, Segmented, Select, Slider, Text, Toggle } from './controls';
import { Icon } from './icons';
import type { Studio } from './use-studio';

const ANCHOR_PRESETS = [{ value: '0', label: 'Top' }, { value: '0.5', label: 'Center' }, { value: '1', label: 'Bottom' }] as const;

function AnchorEditor({ label, a, onChange }: { label: string; a: ScrollAnchor; onChange: (a: ScrollAnchor) => void }) {
  const pick = (v: number) => (ANCHOR_PRESETS.some((p) => Number(p.value) === v) ? String(v) : 'custom');
  return (
    <div className="ams-anchor">
      <h5>{label}</h5>
      <Row label="Element"><Select value={pick(a.trigger)} onChange={(v) => v !== 'custom' && onChange({ ...a, trigger: Number(v) })} options={[...ANCHOR_PRESETS, { value: 'custom', label: 'Custom' }]} ariaLabel={`${label} element anchor`} /><Num value={Math.round(a.trigger * 100)} unit="%" min={-100} max={200} onChange={(v) => onChange({ ...a, trigger: v / 100 })} width={70} ariaLabel={`${label} element percent`} /></Row>
      <Row label="Viewport"><Select value={pick(a.viewport)} onChange={(v) => v !== 'custom' && onChange({ ...a, viewport: Number(v) })} options={[...ANCHOR_PRESETS, { value: 'custom', label: 'Custom' }]} ariaLabel={`${label} viewport anchor`} /><Num value={Math.round(a.viewport * 100)} unit="%" min={-100} max={200} onChange={(v) => onChange({ ...a, viewport: v / 100 })} width={70} ariaLabel={`${label} viewport percent`} /></Row>
      <Row label="Offset"><Num value={a.offset} unit="px" onChange={(v) => onChange({ ...a, offset: v })} /></Row>
    </div>
  );
}

function toHex(c: string): string {
  const m = /^#([0-9a-f]{6})/i.exec(c.trim()); if (m) return `#${m[1]}`;
  const s = /^#([0-9a-f]{3})$/i.exec(c.trim()); if (s) return `#${s[1].split('').map((x) => x + x).join('')}`;
  const r = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(c); if (r) return `#${[r[1], r[2], r[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  return '#000000';
}

export function Inspector({ studio, children, className = '', style }: { studio: Studio; children?: ReactNode; className?: string; style?: CSSProperties }) {
  const [tab, setTab] = useState<'item' | 'project'>('item');
  return (
    <aside className={`ams-inspector ${className}`} style={style} aria-label="Inspector">
      {children}
      <div className="ams-tabs"><Segmented value={tab} onChange={setTab} options={[{ value: 'item', label: 'Selection' }, { value: 'project', label: 'Project' }]} /></div>
      {tab === 'item' ? <ItemInspector studio={studio} /> : <ProjectInspector studio={studio} />}
    </aside>
  );
}

function ItemInspector({ studio }: { studio: Studio }) {
  const { animation, target, sel } = studio;
  if (animation) return <AnimationInspector studio={studio} a={animation} />;
  if (target) return <TargetInspector studio={studio} t={target} />;
  void sel;
  return <div className="ams-empty pad"><Icon name="cursor" size={20} /><p>Select a target or an animation in the scene, or pick an element straight from the preview.</p></div>;
}

/* ---------------------------------------------------------------- target */

function TargetInspector({ studio, t }: { studio: Studio; t: Target }) {
  const { project, commit, frame } = studio;
  const info = frame?.targets[t.id];
  const anims = project.animations.filter((a) => a.targetId === t.id);
  const up = (patch: Partial<Target>) => commit((p) => ops.updateTarget(p, t.id, patch), `t:${t.id}`);
  const parents = project.targets.filter((x) => x.id !== t.id && x.kind !== 'group');
  return (
    <>
      <Section title="Target">
        <Row label="Name"><Text value={t.name} onChange={(name) => up({ name })} /></Row>
        <Row label="Kind"><Select value={t.kind} onChange={(kind: TargetKind) => up({ kind })} options={[{ value: 'page', label: 'Page' }, { value: 'section', label: 'Section' }, { value: 'element', label: 'Element' }, { value: 'selector', label: 'All matches' }, { value: 'children', label: 'Children of' }, { value: 'group', label: 'Group' }, { value: 'component', label: 'Component instances' }]} /></Row>
        {t.kind !== 'group' && <Row label="Selector"><Text mono value={t.selector ?? ''} onChange={(selector) => up({ selector })} invalid={!!info?.error} placeholder="#id .class" /></Row>}
        {info && (info.error ? <Note tone="error">{info.error}</Note> : <div className="ams-hint">{info.count} element{info.count === 1 ? '' : 's'} matched</div>)}
        {t.kind === 'group' && <Row label="Members"><div className="ams-chips">{(t.members ?? []).map((m) => <span key={m} className="ams-chip">{project.targets.find((x) => x.id === m)?.name ?? m}<button type="button" aria-label="Remove from group" onClick={() => up({ members: (t.members ?? []).filter((x) => x !== m) })}>×</button></span>)}
          <Select value="" onChange={(v) => v && up({ members: [...(t.members ?? []), v] })} options={[{ value: '', label: 'Add…' }, ...project.targets.filter((x) => x.id !== t.id && !(t.members ?? []).includes(x.id)).map((x) => ({ value: x.id, label: x.name }))]} /></div></Row>}
        <Row label="Parent"><Select value={t.parentId ?? ''} onChange={(v) => commit((p) => ops.moveTarget(p, t.id, v || null))} options={[{ value: '', label: '(top level)' }, ...parents.filter((x) => !isDescendant(project.targets, x.id, t.id)).map((x) => ({ value: x.id, label: x.name }))]} /></Row>
        <Row label="Locked"><Toggle value={!!t.locked} onChange={(locked) => up({ locked })} label="Locked" /></Row>
        <div className="ams-actions"><button type="button" className="ams-btn danger" onClick={() => commit((p) => ops.removeTarget(p, t.id))}>Delete target{anims.length ? ` and ${anims.length} animation${anims.length === 1 ? '' : 's'}` : ''}</button></div>
      </Section>
      <Section title="Animations" badge={anims.length} actions={<button type="button" className="ams-btn small primary" onClick={() => studio.setAddMenuFor(t.id)}>+ Add</button>}>
        {!anims.length && <div className="ams-empty">Nothing animates this target yet.</div>}
        {anims.map((a) => <button key={a.id} type="button" className="ams-listbtn" onClick={() => studio.selectAnimation(a.id)}><Icon name={a.driver === 'scroll' ? 'scroll' : 'clock'} size={13} /><span>{a.name}</span><small>{a.tracks.length} propert{a.tracks.length === 1 ? 'y' : 'ies'}</small></button>)}
      </Section>
    </>
  );
}
const isDescendant = (ts: Target[], id: string, ancestor: string): boolean => { for (let cur = ts.find((t) => t.id === id)?.parentId; cur; cur = ts.find((t) => t.id === cur)?.parentId) if (cur === ancestor) return true; return false; };

/* ---------------------------------------------------------------- animation */

function AnimationInspector({ studio, a }: { studio: Studio; a: Animation }) {
  const { project, commit, frame } = studio;
  const locked = !!a.ui?.locked || !!project.targets.find((t) => t.id === a.targetId)?.locked;
  const upd = (patch: ops.AnimationPatch, key?: string) => commit((p) => ops.updateAnimation(p, a.id, patch), key ?? `a:${a.id}`);
  const raf = a.driver === 'raf', sc = a.scroll;
  const trigger = raf || sc?.mode === 'trigger';
  const state = frame?.animations[a.id];
  const conflicts = ops.findConflicts(project).filter((c) => c.animationIds.includes(a.id));
  const p = studio.playheadProgress(a);
  const hasTracks = a.tracks.length > 0;
  return (
    <fieldset className="ams-fieldset" disabled={locked}>
      {locked && <Note>This animation is locked.</Note>}
      {state?.error && <Note tone="error">{state.error}</Note>}
      {conflicts.map((c) => <Note key={c.property} tone="warn">Another animation also replaces “{c.property}” on this target. The later or higher-priority one wins.</Note>)}
      <Section title="Animation">
        <Row label="Name"><Text value={a.name} onChange={(name) => upd({ name })} /></Row>
        <Row label="Driver"><span className="ams-pill"><Icon name={raf ? 'clock' : 'scroll'} size={12} />{raf ? 'Time-based' : 'Scroll-driven'}</span></Row>
        <Row label="Method"><Select value={a.method ?? 'keyframes'} onChange={(method) => upd(method === 'container' ? { method, containerTransition: a.containerTransition ?? defaultContainerTransition(), driver: 'scroll', scroll: sc ?? scrollDefaultsFor('scrub') } : { method, containerTransition: undefined })} options={[{ value: 'keyframes', label: 'Keyframes' }, { value: 'container', label: 'Container transition' }]} /></Row>
        <Row label="Target"><Select value={a.targetId} onChange={(targetId) => upd({ targetId })} options={project.targets.map((t) => ({ value: t.id, label: t.name }))} /></Row>
        <Row label="Enabled"><Toggle value={a.enabled} onChange={(enabled) => upd({ enabled })} label="Enabled" /></Row>
        {raf && <Row label="Timeline"><Select value={a.timelineId} onChange={(timelineId) => upd({ timelineId })} options={project.timelines.map((t) => ({ value: t.id, label: t.name }))} /></Row>}
        <div className="ams-actions">
          <button type="button" className="ams-btn small" onClick={() => { const name = prompt('Component name', a.name); if (name) commit((pr) => ops.createComponent(pr, a.id, name).project); }}>Save as component</button>
          <button type="button" className="ams-btn small" onClick={() => commit((pr) => ops.setAnimationUi(pr, a.id, { locked: !a.ui?.locked }))}>{a.ui?.locked ? 'Unlock' : 'Lock'}</button>
        </div>
      </Section>

      {sc && <ScrollSection a={a} sc={sc} studio={studio} upd={upd} />}
      {(a.method === 'container' || a.containerTransition) && <ContainerTransitionSection a={a} studio={studio} upd={upd} />}

      <Section title="Properties" badge={a.tracks.length} actions={<AddProperty a={a} studio={studio} />}>
        {sc?.mode === 'horizontal' && <Note>The strip’s sideways movement is generated from the page layout. Tracks here add to it.</Note>}
        {!hasTracks && <div className="ams-empty">No properties yet. Add one, or pick a preset when you add the animation.</div>}
        {(['transform', 'visual', 'clip', 'style'] as ChannelGroup[]).map((g) => {
          const tracks = a.tracks.filter((t) => (channelMeta(t.property)?.group ?? 'style') === g);
          return tracks.length ? <div key={g} className="ams-group"><h5>{GROUP_LABEL[g]}</h5>{tracks.map((t) => <PropertyRow key={t.id} a={a} track={t} p={p} studio={studio} />)}</div> : null;
        })}
        {hasTracks && <div className="ams-hint">Values show the animation at the playhead. Editing one sets a keyframe there.</div>}
      </Section>

      {studio.sel.kf && studio.sel.kf.animId === a.id && <KeyframeSection a={a} studio={studio} />}

      <Section title="Timing" defaultOpen={raf || sc?.mode === 'trigger'}>
        {trigger && <>
          <Row label="Duration"><Num value={a.timing.duration} unit="ms" min={0} step={50} onChange={(duration) => upd({ timing: { duration } }, `d:${a.id}`)} /></Row>
          <Row label="Delay"><Num value={a.timing.delay} unit="ms" min={0} step={50} onChange={(delay) => upd({ timing: { delay } }, `dl:${a.id}`)} /></Row>
        </>}
        <div className="ams-sub"><h5>{trigger ? 'Easing' : 'Easing between keyframes'}</h5><EasingEditor value={a.timing.easing} onChange={(easing) => upd({ timing: { easing } }, `e:${a.id}`)} onMatchDuration={trigger ? (ms) => upd({ timing: { duration: ms } }) : undefined} /></div>
        {trigger && <>
          <Row label="Repeat"><Num value={a.timing.repeat < 0 ? 0 : a.timing.repeat} min={0} max={100} onChange={(repeat) => upd({ timing: { repeat: Math.round(repeat) } })} /><label className="ams-inline"><Toggle value={a.timing.repeat < 0} onChange={(on) => upd({ timing: { repeat: on ? -1 : 0 } })} label="Repeat forever" /> forever</label></Row>
          <Row label="Yoyo"><Toggle value={a.timing.yoyo} onChange={(yoyo) => upd({ timing: { yoyo } })} label="Yoyo" /></Row>
          <Row label="Reverse"><Toggle value={a.timing.reverse} onChange={(reverse) => upd({ timing: { reverse } })} label="Reverse" /></Row>
          <Row label="Direction"><Select value={a.timing.direction} onChange={(direction) => upd({ timing: { direction } })} options={['normal', 'reverse', 'alternate', 'alternate-reverse'] as const} /></Row>
        </>}
        <Row label="Fill" hint="What the element shows before the animation starts and after it ends"><Select value={a.timing.fill} onChange={(fill) => upd({ timing: { fill } })} options={['both', 'forwards', 'backwards', 'none'] as const} /></Row>
      </Section>

      <StaggerSection a={a} upd={upd} />
      <Section title="Text" defaultOpen={!!a.text} badge={a.text ? a.text.split : undefined}>
        <Row label="Split"><Select value={a.text?.split ?? 'none'} onChange={(split) => upd({ text: split === 'none' ? null : { split, mask: a.text?.mask ?? false } })} options={['none', 'words', 'chars', 'lines'] as const} /></Row>
        {a.text && <Row label="Mask" hint="Each unit slides out of an overflow-hidden wrapper"><Toggle value={a.text.mask} onChange={(mask) => upd({ text: { split: a.text!.split, mask } })} label="Mask" /></Row>}
        {a.text && <div className="ams-hint">Text is read as normal by screen readers; the split copy is hidden from them and reverts on cleanup.</div>}
      </Section>

      <Section title="Composition" defaultOpen={false}>
        <Row label="Mode" hint="How this animation combines with others that animate the same property"><Select value={a.composition} onChange={(composition) => upd({ composition })} options={['replace', 'add', 'multiply', 'blend'] as const} /></Row>
        <Row label="Priority"><Num value={a.priority} min={-1000} max={1000} onChange={(priority) => upd({ priority })} /></Row>
        {a.composition === 'blend' && <Row label="Weight"><Slider value={a.weight} onChange={(weight) => upd({ weight })} /><Num value={a.weight} min={0} max={1} step={0.05} width={60} onChange={(weight) => upd({ weight })} /></Row>}
        <Row label="Reduced motion" hint="What happens when the visitor asks their device for less motion"><Select value={a.reducedMotion} onChange={(reducedMotion) => upd({ reducedMotion })} options={[{ value: '', label: `Project default (${project.settings.reducedMotion})` }, { value: 'disable', label: 'Disable (stay still)' }, { value: 'instant', label: 'Jump to the end' }, { value: 'simplify', label: 'Keep fades, drop movement' }, { value: 'ignore', label: 'Always animate' }]} /></Row>
      </Section>
      <ResponsiveSection a={a} studio={studio} />
    </fieldset>
  );
}

function AddProperty({ a, studio }: { a: Animation; studio: Studio }) {
  const [custom, setCustom] = useState('');
  const free = CHANNELS.filter((c) => !a.tracks.some((t) => t.property === c.id));
  const add = (property: string) => studio.commit((p) => ops.addTrack(p, a.id, property));
  return (
    <span className="ams-addprop" onClick={(e) => e.stopPropagation()}>
      <select className="ams-select small" value="" aria-label="Add property" onChange={(e) => { if (e.target.value) add(e.target.value); }}>
        <option value="">+ Property</option>
        {(['transform', 'visual', 'clip', 'style'] as ChannelGroup[]).map((g) => <optgroup key={g} label={GROUP_LABEL[g]}>{free.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>)}
      </select>
      <input className="ams-text mono small" placeholder="--custom-var" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && /^--[\w-]+$/.test(custom)) { add(`var:${custom}`); setCustom(''); } }} aria-label="Custom CSS property" />
    </span>
  );
}

function PropertyRow({ a, track, p, studio }: { a: Animation; track: Animation['tracks'][number]; p: number; studio: Studio }) {
  const meta = channelMeta(track.property)!;
  const value = ops.valueAt(a, track.property, p) ?? meta.def ?? 0;
  const hasKf = track.keyframes.some((k) => Math.abs(k.t - p) < 0.0005);
  const setValue = (v: number | string) => studio.commit((pr) => ops.setKeyframe(pr, a.id, track.property, p, v).project, `v:${a.id}:${track.property}`);
  const selected = studio.sel.kf?.animId === a.id && studio.sel.kf.property === track.property;
  return (
    <div className={`ams-prop${selected ? ' sel' : ''}`}>
      <button type="button" className="ams-prop-name" onClick={() => studio.selectKeyframe({ animId: a.id, property: track.property, kfId: (track.keyframes.find((k) => Math.abs(k.t - p) < 0.0005) ?? track.keyframes[0]).id })} title="Edit keyframes">{meta.label}</button>
      {meta.color
        ? <><input type="color" aria-label={`${meta.label} colour`} value={toHex(String(value))} onChange={(e) => setValue(e.target.value)} /><Text mono value={String(value)} onChange={setValue} /></>
        : <Num value={typeof value === 'number' ? value : Number(value) || 0} step={meta.step} min={meta.min} max={meta.max} onChange={setValue} ariaLabel={meta.label} />}
      {meta.units && !meta.color ? <select className="ams-select tiny" aria-label={`${meta.label} unit`} value={track.unit ?? meta.unit} onChange={(e) => studio.commit((pr) => ops.updateTrack(pr, a.id, track.property, { unit: e.target.value }))}>{meta.units.map((u) => <option key={u}>{u}</option>)}</select> : <i className="ams-unit">{track.unit ?? meta.unit}</i>}
      <IconButton icon="diamond" label={hasKf ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'} size={13} active={hasKf} onClick={() => hasKf ? studio.commit((pr) => ops.removeKeyframe(pr, a.id, track.property, track.keyframes.find((k) => Math.abs(k.t - p) < 0.0005)!.id)) : setValue(value)} />
      <IconButton icon="trash" label={`Remove ${meta.label}`} size={13} tone="danger" onClick={() => studio.commit((pr) => ops.removeTrack(pr, a.id, track.property))} />
      {isVarChannel(track.property) && <small className="ams-prop-note">custom property</small>}
    </div>
  );
}

function KeyframeSection({ a, studio }: { a: Animation; studio: Studio }) {
  const ref = studio.sel.kf!;
  const track = a.tracks.find((t) => t.property === ref.property);
  const kf = track?.keyframes.find((k) => k.id === ref.kfId);
  if (!track || !kf) return null;
  const meta = channelMeta(track.property)!;
  const upd = (patch: Partial<Omit<typeof kf, 'id'>>) => studio.commit((p) => ops.updateKeyframe(p, a.id, track.property, kf.id, patch), `k:${kf.id}`);
  const raf = a.driver === 'raf';
  const idx = track.keyframes.findIndex((k) => k.id === kf.id), last = idx === track.keyframes.length - 1;
  return (
    <Section title={`Keyframe · ${meta.label}`} actions={<IconButton icon="trash" label="Delete keyframe" size={13} tone="danger" onClick={() => studio.commit((p) => ops.removeKeyframe(p, a.id, track.property, kf.id))} />}>
      <Row label={raf ? 'Time' : 'Position'}>{raf
        ? <Num value={Math.round(kf.t * a.timing.duration)} unit="ms" min={0} max={a.timing.duration} onChange={(ms) => studio.commit((p) => ops.moveKeyframe(p, a.id, track.property, kf.id, a.timing.duration ? ms / a.timing.duration : 0), `kt:${kf.id}`)} />
        : <Num value={Math.round(kf.t * 1000) / 10} unit="%" min={0} max={100} onChange={(v) => studio.commit((p) => ops.moveKeyframe(p, a.id, track.property, kf.id, v / 100), `kt:${kf.id}`)} />}</Row>
      <Row label="Value">{meta.color ? <Text mono value={String(kf.v)} onChange={(v) => upd({ v })} /> : <Num value={Number(kf.v)} step={meta.step} min={meta.min} max={meta.max} unit={track.unit ?? meta.unit} onChange={(v) => upd({ v })} />}</Row>
      <Row label="Hold" hint="Keep this value until the next keyframe instead of interpolating"><Toggle value={!!kf.hold} onChange={(hold) => upd({ hold })} label="Hold" /></Row>
      {!last && !kf.hold && <div className="ams-sub"><h5>Easing to the next keyframe</h5>
        <Row label="Use"><Select value={kf.e === undefined ? 'inherit' : 'own'} onChange={(v) => upd({ e: v === 'inherit' ? undefined : (kf.e ?? a.timing.easing) })} options={[{ value: 'inherit', label: 'Animation default' }, { value: 'own', label: 'This keyframe’s own' }]} /></Row>
        {kf.e !== undefined && <EasingEditor value={kf.e as EasingSpec} onChange={(e) => upd({ e })} />}</div>}
    </Section>
  );
}

function StaggerSection({ a, upd }: { a: Animation; upd: (patch: ops.AnimationPatch, key?: string) => void }) {
  const st = a.stagger, scroll = a.driver === 'scroll' && a.scroll?.mode !== 'trigger';
  const set = (patch: Partial<Stagger>) => upd({ stagger: { each: scroll ? 0.08 : 80, from: 'start', direction: 'forward', ...st, ...patch } }, `s:${a.id}`);
  const fromValue = typeof st?.from === 'number' ? 'index' : (st?.from ?? 'start');
  return (
    <Section title="Stagger" defaultOpen={!!st} badge={st ? 'on' : undefined} actions={<Toggle value={!!st} onChange={(on) => upd({ stagger: on ? { each: scroll ? 0.08 : 80, from: 'start', direction: 'forward' } : null })} label="Stagger" />}>
      {!st ? <div className="ams-hint">Offsets each matched element (or text unit) from the next.</div> : <>
        <Row label={scroll ? 'Spread / item' : 'Delay / item'}><Num value={scroll ? Math.round(st.each * 1000) / 10 : st.each} unit={scroll ? '%' : 'ms'} min={0} step={scroll ? 1 : 10} onChange={(v) => set({ each: scroll ? v / 100 : v })} /></Row>
        <Row label="From"><Select value={fromValue} onChange={(v) => set({ from: v === 'index' ? 0 : (v as Stagger['from']) })} options={['start', 'end', 'center', 'edges', 'random', 'index', 'custom'] as const} /></Row>
        {typeof st.from === 'number' && <Row label="Index"><Num value={st.from} min={0} onChange={(from) => set({ from: Math.round(from) })} /></Row>}
        {st.from === 'random' && <Row label="Seed"><Num value={st.seed ?? 1} onChange={(seed) => set({ seed: Math.round(seed) })} /></Row>}
        {st.from === 'custom' && <Row label="Order"><Text mono value={(st.order ?? []).join(', ')} placeholder="2, 0, 1, 3" onChange={(v) => set({ order: v.split(',').map((x) => Number(x.trim())).filter((n) => Number.isFinite(n)) })} /></Row>}
        <Row label="Direction"><Select value={st.direction} onChange={(direction) => set({ direction })} options={['forward', 'reverse'] as const} /></Row>
        <Row label="Grid columns" hint="Stagger across a grid instead of a line"><Num value={st.grid?.cols ?? 0} min={0} max={100} onChange={(cols) => set({ grid: cols >= 1 ? { cols: Math.round(cols), rows: st.grid?.rows ?? 0 } : null })} /></Row>
        <Row label="Spacing curve"><Select value={typeof st.ease === 'string' ? st.ease : 'linear'} onChange={(ease) => set({ ease })} options={['linear', 'quadIn', 'quadOut', 'quadInOut', 'expoOut'] as const} /></Row>
      </>}
    </Section>
  );
}

function ContainerTransitionSection({ a, studio, upd }: { a: Animation; studio: Studio; upd: (patch: ops.AnimationPatch, key?: string) => void }) {
  const ct = a.containerTransition ?? defaultContainerTransition();
  const set = (next: typeof ct) => {
    studio.commit((p) => ops.updateAnimation(p, a.id, { method: 'container', containerTransition: next }), `ct:${a.id}`);
  };
  return (
    <Section title="Container transition" defaultOpen badge={ct.strategy.toUpperCase()}>
      <Note>Geometry is measured from the live page and recalculated on resize. The FLIP method keeps the original DOM element.</Note>
      <Row label="Strategy" hint="Automatic uses the lightest method that cannot be clipped or covered."><Select value={ct.strategy} onChange={(strategy) => set({ ...ct, strategy })} options={[{ value: 'auto', label: 'Automatic (recommended)' }, { value: 'flip', label: 'FLIP / transform' }, { value: 'overlay', label: 'Overlay / flight layer' }, { value: 'reparent', label: 'Reparent (moves the real element)' }]} /></Row>
      <Row label="Source container"><Text mono value={ct.source.container ?? ''} placeholder=".source-section" onChange={(container) => set({ ...ct, source: { ...ct.source, container: container.trim() || null } })} /></Row>
      <Row label="Source alignment"><Select value={ct.source.alignment} onChange={(alignment) => set({ ...ct, source: { ...ct.source, alignment } })} options={[{ value: 'start', label: 'Start' }, { value: 'center', label: 'Center' }, { value: 'end', label: 'End' }]} /></Row>
      <Row label="Source offset X"><Num value={ct.source.offsetX} unit="px" onChange={(offsetX) => set({ ...ct, source: { ...ct.source, offsetX } })} /></Row>
      <Row label="Source offset Y"><Num value={ct.source.offsetY} unit="px" onChange={(offsetY) => set({ ...ct, source: { ...ct.source, offsetY } })} /></Row>
      <Row label="Source width"><Num value={ct.source.width ?? 0} unit="px" min={0} onChange={(width) => set({ ...ct, source: { ...ct.source, width: width || null } })} /></Row>
      <Row label="Source height"><Num value={ct.source.height ?? 0} unit="px" min={0} onChange={(height) => set({ ...ct, source: { ...ct.source, height: height || null } })} /></Row>
      <Row label="Destination container"><Text mono value={ct.destination.container ?? ''} placeholder=".destination-card" onChange={(container) => set({ ...ct, destination: { ...ct.destination, container: container.trim() || null } })} /></Row>
      {!ct.destination.container && <Note tone="warn">Set a destination selector before previewing or exporting this transition.</Note>}
      <Row label="Destination alignment"><Select value={ct.destination.alignment} onChange={(alignment) => set({ ...ct, destination: { ...ct.destination, alignment } })} options={[{ value: 'start', label: 'Start' }, { value: 'center', label: 'Center' }, { value: 'end', label: 'End' }]} /></Row>
      <Row label="Destination offset X"><Num value={ct.destination.offsetX} unit="px" onChange={(offsetX) => set({ ...ct, destination: { ...ct.destination, offsetX } })} /></Row>
      <Row label="Destination offset Y"><Num value={ct.destination.offsetY} unit="px" onChange={(offsetY) => set({ ...ct, destination: { ...ct.destination, offsetY } })} /></Row>
      <Row label="Destination width"><Num value={ct.destination.width ?? 0} unit="px" min={0} onChange={(width) => set({ ...ct, destination: { ...ct.destination, width: width || null } })} /></Row>
      <Row label="Destination height"><Num value={ct.destination.height ?? 0} unit="px" min={0} onChange={(height) => set({ ...ct, destination: { ...ct.destination, height: height || null } })} /></Row>
      <div className="ams-sub"><h5>Starting transform</h5>
        <Row label="Move X"><Num value={ct.startTransform.translateX} unit="px" onChange={(translateX) => set({ ...ct, startTransform: { ...ct.startTransform, translateX } })} /></Row>
        <Row label="Move Y"><Num value={ct.startTransform.translateY} unit="px" onChange={(translateY) => set({ ...ct, startTransform: { ...ct.startTransform, translateY } })} /></Row>
        <Row label="Scale X"><Num value={ct.startTransform.scaleX} min={0.0001} step={0.01} onChange={(scaleX) => set({ ...ct, startTransform: { ...ct.startTransform, scaleX } })} /></Row>
        <Row label="Scale Y"><Num value={ct.startTransform.scaleY} min={0.0001} step={0.01} onChange={(scaleY) => set({ ...ct, startTransform: { ...ct.startTransform, scaleY } })} /></Row>
        <Row label="Rotate Z"><Num value={ct.startTransform.rotateZ} unit="deg" onChange={(rotateZ) => set({ ...ct, startTransform: { ...ct.startTransform, rotateZ } })} /></Row>
        <Row label="Opacity"><Num value={ct.startTransform.opacity} min={0} max={1} step={0.01} onChange={(opacity) => set({ ...ct, startTransform: { ...ct.startTransform, opacity } })} /></Row>
      </div>
      <div className="ams-sub"><h5>Ending transform</h5>
        <Row label="Move X"><Num value={ct.endTransform.translateX} unit="px" onChange={(translateX) => set({ ...ct, endTransform: { ...ct.endTransform, translateX } })} /></Row>
        <Row label="Move Y"><Num value={ct.endTransform.translateY} unit="px" onChange={(translateY) => set({ ...ct, endTransform: { ...ct.endTransform, translateY } })} /></Row>
        <Row label="Scale X"><Num value={ct.endTransform.scaleX} min={0.0001} step={0.01} onChange={(scaleX) => set({ ...ct, endTransform: { ...ct.endTransform, scaleX } })} /></Row>
        <Row label="Scale Y"><Num value={ct.endTransform.scaleY} min={0.0001} step={0.01} onChange={(scaleY) => set({ ...ct, endTransform: { ...ct.endTransform, scaleY } })} /></Row>
        <Row label="Rotate Z"><Num value={ct.endTransform.rotateZ} unit="deg" onChange={(rotateZ) => set({ ...ct, endTransform: { ...ct.endTransform, rotateZ } })} /></Row>
        <Row label="Opacity"><Num value={ct.endTransform.opacity} min={0} max={1} step={0.01} onChange={(opacity) => set({ ...ct, endTransform: { ...ct.endTransform, opacity } })} /></Row>
      </div>
      <Row label="Preserve ratio"><Toggle value={ct.preserveAspectRatio} onChange={(preserveAspectRatio) => set({ ...ct, preserveAspectRatio })} label="Preserve aspect ratio" /></Row>
      <Row label="Scroll range"><Toggle value={ct.autoRange} onChange={(autoRange) => set({ ...ct, autoRange })} label="Estimate source-to-destination range" /></Row>
      {ct.strategy === 'auto' && <Note>Automatic moves the real element in place when nothing can clip or cover it, and switches to the flight layer when a parent has overflow hidden, a stacking context, or sticky or fixed positioning.</Note>}
      {ct.strategy === 'flip' && <Note>FLIP moves the real element in place. If a parent would clip or cover it, the runtime uses the flight layer instead and reports why.</Note>}
      {ct.strategy === 'overlay' && <Note>Overlay keeps the original DOM untouched. A visual copy travels in a layer above the page, so nothing can clip it; the original is hidden only while the copy travels.</Note>}
      {ct.strategy === 'reparent' && <Note tone="warn">Reparent flies a copy, then moves the real element into the destination when the journey ends (and back when you scroll up). It sits where the destination's own CSS puts it, so the destination alignment and size settings are ignored. Avoid it for videos and iframes: moving them restarts playback.</Note>}
    </Section>
  );
}

function ScrollSection({ a, sc, studio, upd }: { a: Animation; sc: ScrollConfig; studio: Studio; upd: (patch: ops.AnimationPatch, key?: string) => void }) {
  const set = (patch: DeepPartial<ScrollConfig>) => upd({ scroll: patch }, `sc:${a.id}`);
  const targets = studio.project.targets;
  const range = studio.frame?.animations[a.id]?.range;
  const changeMode = (mode: ScrollConfig['mode']) => { const d = scrollDefaultsFor(mode); upd({ scroll: { mode, start: d.start, end: d.end, pin: { ...sc.pin, enabled: d.pin.enabled }, actions: d.actions } }); };
  const modes = [{ value: 'scrub', label: 'Scrub' }, { value: 'trigger', label: 'Trigger' }, { value: 'progress', label: 'Page progress' }, { value: 'pin', label: 'Pin' }, { value: 'horizontal', label: 'Horizontal' }, { value: 'sticky', label: 'Sticky' }] as const;
  const usesRange = sc.mode !== 'progress' && sc.mode !== 'sticky';
  return (
    <Section title="Scroll">
      <Row label="Mode" hint="Scrub links progress to the scrollbar. Trigger plays on a timer when you reach it."><Select value={sc.mode} onChange={changeMode} options={modes} /></Row>
      <div className="ams-hint">{{ scrub: 'Progress follows the scrollbar.', trigger: 'Plays by time when scrolled to, with actions for entering and leaving.', progress: 'Progress follows how far the whole page has scrolled.', pin: 'Holds an element in place while the animation scrubs.', horizontal: 'Vertical scrolling moves a sideways strip. Target the strip.', sticky: 'Sticks the element inside its container while progress runs.' }[sc.mode]}</div>
      {sc.mode !== 'progress' && <Row label="Trigger"><Select value={sc.trigger ?? ''} onChange={(v) => set({ trigger: v || null })} options={[{ value: '', label: 'The animated element' }, ...targets.map((t) => ({ value: t.id, label: t.name }))]} /></Row>}
      <Row label="Scroller" hint="CSS selector of a scrolling container; empty means the page"><Text mono value={sc.container} placeholder="(the page)" onChange={(container) => set({ container })} /></Row>
      <Row label="Axis"><Segmented value={sc.axis} onChange={(axis) => set({ axis })} options={[{ value: 'y', label: 'Vertical' }, { value: 'x', label: 'Horizontal' }]} /></Row>
      {usesRange && <>
        <RangeDiagram scroll={sc} />
        <AnchorEditor label="Start" a={sc.start} onChange={(start) => set({ start })} />
        <div className="ams-anchor"><h5>End</h5>
          <Row label="Defined by"><Segmented value={sc.end.mode} onChange={(mode) => set({ end: { mode } })} options={[{ value: 'position', label: 'Position' }, { value: 'distance', label: 'Distance' }]} /></Row>
          {sc.end.mode === 'distance'
            ? <Row label="Distance"><Num value={sc.end.distance} min={0} onChange={(distance) => set({ end: { distance } })} width={80} /><Select value={sc.end.unit} onChange={(unit) => set({ end: { unit } })} options={['vh', 'px', '%'] as const} /></Row>
            : <AnchorEditor label="" a={sc.end} onChange={(end) => set({ end })} />}
        </div>
        {range && <div className="ams-hint">Measured: {Math.round(range.start)}px → {Math.round(range.end)}px ({Math.round(range.end - range.start)}px long)</div>}
        <Row label="Span" hint="The slice of the range this animation occupies. Several animations on one trigger with different spans make a sequence."><Num value={Math.round(sc.span[0] * 100)} unit="%" min={0} max={99} width={64} onChange={(v) => set({ span: [Math.min(v / 100, sc.span[1] - 0.01), sc.span[1]] })} /><Num value={Math.round(sc.span[1] * 100)} unit="%" min={1} max={100} width={64} onChange={(v) => set({ span: [sc.span[0], Math.max(v / 100, sc.span[0] + 0.01)] })} /></Row>
      </>}
      {sc.mode === 'sticky' && <Row label="Stick at"><Num value={sc.sticky.top} unit="px" onChange={(top) => set({ sticky: { top } })} /></Row>}
      {sc.mode === 'horizontal' && <Row label="Extra distance"><Num value={sc.horizontal.extra} unit="px" onChange={(extra) => set({ horizontal: { extra } })} /></Row>}
      {sc.mode !== 'trigger' && <>
        <Row label="Smoothing" hint="Seconds the animation takes to catch up with the scrollbar. 0 locks it exactly."><Slider value={sc.smooth} min={0} max={2} step={0.05} onChange={(smooth) => set({ smooth })} /><Num value={sc.smooth} unit="s" min={0} max={5} step={0.1} width={64} onChange={(smooth) => set({ smooth })} /></Row>
        <Row label="Direction" hint="One-way modes never retract"><Select value={sc.direction} onChange={(direction) => set({ direction })} options={[{ value: 'both', label: 'Both ways' }, { value: 'down', label: 'Only forward' }, { value: 'up', label: 'Only backward' }]} /></Row>
      </>}
      {sc.mode === 'trigger' && <div className="ams-sub"><h5>When the trigger…</h5>
        {([['enter', 'Enters'], ['leave', 'Leaves'], ['enterBack', 'Re-enters (scrolling up)'], ['leaveBack', 'Leaves going up']] as const).map(([k, l]) => <Row key={k} label={l}><Select value={sc.actions[k]} onChange={(v) => set({ actions: { [k]: v } as DeepPartial<ScrollConfig['actions']> })} options={['none', 'play', 'pause', 'resume', 'reverse', 'restart', 'reset', 'complete'] as const} /></Row>)}
        <Row label="Direction"><Select value={sc.direction} onChange={(direction) => set({ direction })} options={[{ value: 'both', label: 'Both ways' }, { value: 'down', label: 'Only scrolling down' }, { value: 'up', label: 'Only scrolling up' }]} /></Row></div>}
      {(sc.mode === 'pin' || sc.mode === 'horizontal') && <div className="ams-sub"><h5>Pinning</h5>
        <Row label="Pin"><Select value={sc.pin.target ?? ''} onChange={(v) => set({ pin: { target: v || null, enabled: true } })} options={[{ value: '', label: 'The trigger' }, ...targets.map((t) => ({ value: t.id, label: t.name }))]} /></Row>
        <Row label="Spacing" hint="How the pinned distance is reserved in the layout"><Select value={sc.pin.spacing} onChange={(spacing) => set({ pin: { spacing } })} options={['margin', 'padding', 'none'] as const} /></Row>
        <Row label="Method" hint="Fixed positioning is smoothest; transform works inside any scroller"><Select value={sc.pin.type} onChange={(type) => set({ pin: { type } })} options={[{ value: 'auto', label: 'Automatic' }, { value: 'fixed', label: 'Fixed' }, { value: 'transform', label: 'Transform' }]} /></Row></div>}
      <div className="ams-sub"><h5>Re-measure on</h5><div className="ams-checks">
        {(['resize', 'fonts', 'images', 'mutations'] as const).map((k) => <label key={k}><input type="checkbox" checked={sc.refresh[k]} onChange={(e) => set({ refresh: { [k]: e.target.checked } as DeepPartial<ScrollConfig['refresh']> })} /> {{ resize: 'Resize', fonts: 'Fonts loaded', images: 'Images loaded', mutations: 'DOM changes' }[k]}</label>)}</div></div>
      <button type="button" className="ams-btn small" onClick={() => studio.stage.current?.cmd('refresh')}><Icon name="refresh" size={12} /> Re-measure now</button>
    </Section>
  );
}

function ResponsiveSection({ a, studio }: { a: Animation; studio: Studio }) {
  const [bp, setBp] = useState<'tablet' | 'mobile'>('tablet');
  const ov = a.responsive[bp] ?? {};
  const [json, setJson] = useState<string | null>(null);
  const setO = (patch: NonNullable<Animation['responsive']['tablet']> | null) => studio.commit((p) => ops.setOverride(p, a.id, bp, patch ? { ...ov, ...patch } : null), `r:${a.id}:${bp}`);
  const bps = studio.project.settings.breakpoints;
  const has = (b: 'tablet' | 'mobile') => !!a.responsive[b];
  return (
    <Section title="Responsive" defaultOpen={has('tablet') || has('mobile')} badge={[has('tablet') && 'T', has('mobile') && 'M'].filter(Boolean).join(' ') || undefined}>
      <Segmented value={bp} onChange={(v) => { setBp(v); setJson(null); }} options={[{ value: 'tablet', label: `Tablet ≤${bps.tablet}`, icon: 'tablet' }, { value: 'mobile', label: `Mobile ≤${bps.mobile}`, icon: 'mobile' }]} />
      <div className="ams-hint">Desktop is the base. {bp === 'mobile' ? 'Mobile inherits tablet overrides, then applies its own.' : 'Overrides apply at this width and below.'}</div>
      <Row label="Disable here"><Toggle value={!!ov.disabled} onChange={(disabled) => setO(disabled ? { disabled: true } : { disabled: undefined })} label="Disable at this breakpoint" /></Row>
      {!ov.disabled && <>
        {a.driver === 'raf' || a.scroll?.mode === 'trigger' ? <>
          <Row label="Duration"><Num value={ov.timing?.duration ?? a.timing.duration} unit="ms" min={0} step={50} onChange={(duration) => setO({ timing: { ...ov.timing, duration } })} /></Row>
          <Row label="Delay"><Num value={ov.timing?.delay ?? a.timing.delay} unit="ms" min={0} step={50} onChange={(delay) => setO({ timing: { ...ov.timing, delay } })} /></Row>
        </> : a.scroll && <>
          <Row label="Start offset"><Num value={(ov.scroll?.start as ScrollAnchor | undefined)?.offset ?? a.scroll.start.offset} unit="px" onChange={(offset) => setO({ scroll: { ...ov.scroll, start: { ...(ov.scroll?.start ?? {}), offset } } })} /></Row>
          <Row label="End distance" hint="Only for distance-based ends"><Num value={(ov.scroll?.end as { distance?: number } | undefined)?.distance ?? a.scroll.end.distance} onChange={(distance) => setO({ scroll: { ...ov.scroll, end: { ...(ov.scroll?.end ?? {}), distance } } })} /></Row>
        </>}
        <Row label="Stagger"><Num value={ov.stagger?.each ?? a.stagger?.each ?? 0} step={a.driver === 'scroll' ? 0.01 : 10} min={0} onChange={(each) => setO({ stagger: { ...ov.stagger, each } })} /></Row>
      </>}
      <div className="ams-actions">
        <button type="button" className="ams-btn small" onClick={() => setJson(JSON.stringify(a.responsive[bp] ?? {}, null, 2))}>Edit as JSON (keyframes and more)</button>
        {has(bp) && <button type="button" className="ams-btn small danger" onClick={() => { setO(null); setJson(null); }}>Clear {bp}</button>}
      </div>
      {json !== null && (
        <div className="ams-json">
          <textarea spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} rows={10} aria-label="Override JSON" />
          <button type="button" className="ams-btn small primary" onClick={() => {
            try {
              const parsed = JSON.parse(json); const probe = validateProject({ targets: [{ id: 't', name: 't', kind: 'element', selector: 'x' }], animations: [{ ...a, id: 'probe', targetId: 't', ui: undefined, responsive: { [bp]: parsed } }] });
              studio.commit((p) => ops.setOverride(p, a.id, bp, probe.project.animations[0]?.responsive[bp] ?? null)); setJson(null);
            } catch (e) { studio.setToast(`Not valid JSON: ${(e as Error).message}`); }
          }}>Apply</button>
        </div>
      )}
    </Section>
  );
}

/* ---------------------------------------------------------------- project */

function ProjectInspector({ studio }: { studio: Studio }) {
  const { project, commit, diagnostics } = studio;
  const tl = project.timelines;
  const upTl = (id: string, patch: Partial<Omit<Timeline, 'id'>>) => commit((p) => ops.updateTimeline(p, id, patch), `tl:${id}`);
  const counts = useMemo(() => ({ e: diagnostics.filter((d) => d.level === 'error').length, w: diagnostics.filter((d) => d.level === 'warning').length }), [diagnostics]);
  return (
    <>
      <Section title="Project">
        <Row label="Name"><Text value={project.name} onChange={(name) => commit((p) => ({ ...p, name }))} /></Row>
        <Row label="Reduced motion" hint="Default for animations that do not set their own"><Select value={project.settings.reducedMotion} onChange={(reducedMotion) => commit((p) => ({ ...p, settings: { ...p.settings, reducedMotion } }))} options={[{ value: 'disable', label: 'Disable (stay still)' }, { value: 'instant', label: 'Jump to the end' }, { value: 'simplify', label: 'Keep fades, drop movement' }, { value: 'ignore', label: 'Always animate' }]} /></Row>
        <Row label="Tablet up to"><Num value={project.settings.breakpoints.tablet} unit="px" min={320} max={4000} step={10} onChange={(tablet) => commit((p) => ({ ...p, settings: { ...p.settings, breakpoints: { tablet, mobile: Math.min(p.settings.breakpoints.mobile, tablet - 1) } } }))} /></Row>
        <Row label="Mobile up to"><Num value={project.settings.breakpoints.mobile} unit="px" min={200} max={project.settings.breakpoints.tablet - 1} step={10} onChange={(mobile) => commit((p) => ({ ...p, settings: { ...p.settings, breakpoints: { ...p.settings.breakpoints, mobile } } }))} /></Row>
        <div className="ams-actions"><button type="button" className="ams-btn small primary" onClick={() => confirm('Replace this project with the two-section image starter?') && studio.loadStarter()}>Load starter</button><button type="button" className="ams-btn small" onClick={() => confirm('Replace this project with the demo?') && studio.loadSample()}>Load demo</button><button type="button" className="ams-btn small" onClick={() => confirm('Start an empty project? Your current one will be replaced.') && studio.newBlank()}>New empty project</button></div>
      </Section>
      <Section title="Timelines" badge={tl.length} actions={<button type="button" className="ams-btn small" onClick={() => commit((p) => ops.addTimeline(p).project)}>+ Nested</button>}>
        {tl.map((t) => (
          <div key={t.id} className="ams-timeline-row">
            <Text value={t.name} onChange={(name) => upTl(t.id, { name })} />
            {t.id !== 'main' && <Row label="Inside"><Select value={t.parentId ?? 'main'} onChange={(parentId) => upTl(t.id, { parentId })} options={tl.filter((x) => x.id !== t.id).map((x) => ({ value: x.id, label: x.name }))} /></Row>}
            {t.id !== 'main' && <Row label="Starts at"><Num value={t.offset} unit="ms" min={0} step={50} onChange={(offset) => upTl(t.id, { offset })} /></Row>}
            <Row label="Speed"><Num value={t.speed} unit="×" min={0.05} max={20} step={0.25} onChange={(speed) => upTl(t.id, { speed })} /></Row>
            <Row label="Loops"><Num value={t.loop < 0 ? 0 : t.loop} min={0} max={100} onChange={(loop) => upTl(t.id, { loop: Math.round(loop) })} /><label className="ams-inline"><Toggle value={t.loop < 0} onChange={(on) => upTl(t.id, { loop: on ? -1 : 0 })} label="Loop forever" /> forever</label></Row>
            <Row label="Yoyo"><Toggle value={t.yoyo} onChange={(yoyo) => upTl(t.id, { yoyo })} label="Yoyo" /></Row>
            <Row label="Autoplay"><Toggle value={t.autoplay} onChange={(autoplay) => upTl(t.id, { autoplay })} label="Autoplay" /></Row>
            {t.id !== 'main' && <button type="button" className="ams-btn small danger" onClick={() => commit((p) => ops.removeTimeline(p, t.id))}>Remove timeline</button>}
          </div>
        ))}
      </Section>
      <Section title="Page" defaultOpen={false}><PageImport studio={studio} /></Section>
      <Section title="Diagnostics" badge={counts.e ? `${counts.e} error${counts.e === 1 ? '' : 's'}` : counts.w ? `${counts.w} warning${counts.w === 1 ? '' : 's'}` : 'ok'}>
        {!diagnostics.length && <div className="ams-empty">Nothing to report.</div>}
        <ul className="ams-diag">{diagnostics.map((d, i) => (
          <li key={i} className={d.level}><Icon name={d.level === 'info' ? 'info' : 'warn'} size={13} />
            <span>{d.message}</span>
            {(d.animationId || d.targetId) && <button type="button" className="ams-link" onClick={() => d.animationId ? studio.selectAnimation(d.animationId) : studio.selectTarget(d.targetId!)}>Show</button>}</li>
        ))}</ul>
      </Section>
    </>
  );
}

function PageImport({ studio }: { studio: Studio }) {
  const [html, setHtml] = useState(''), [url, setUrl] = useState(''), [busy, setBusy] = useState(false);
  const apply = (doc: string, baseUrl?: string) => { studio.commit((p) => ({ ...p, page: { kind: 'custom', html: doc, ...(baseUrl ? { baseUrl } : {}) } })); studio.setToast('Page loaded. Add targets with the pick tool or CSS selectors.'); };
  const wrap = (s: string) => (/<html[\s>]/i.test(s) ? s : `<!doctype html><html><head><meta charset="utf-8"></head><body>${s}</body></html>`);
  return (
    <div>
      <div className="ams-hint">Paste markup, upload a file, or fetch a URL. The page runs in a sandbox; your animations target it by CSS selector.</div>
      <textarea className="ams-textarea" rows={6} spellCheck={false} placeholder="<section id=&quot;hero&quot;>…</section>" value={html} onChange={(e) => setHtml(e.target.value)} aria-label="Page HTML" />
      <div className="ams-actions">
        <button type="button" className="ams-btn small primary" disabled={!html.trim()} onClick={() => apply(wrap(html))}>Use pasted HTML</button>
        <label className="ams-btn small">Upload .html<input type="file" accept=".html,.htm,text/html" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) apply(wrap(await f.text())); e.target.value = ''; }} /></label>
      </div>
      <Row label="URL"><Text mono value={url} placeholder="https://example.com" onChange={setUrl} /></Row>
      <div className="ams-actions"><button type="button" className="ams-btn small" disabled={!/^https?:\/\//.test(url) || busy} onClick={async () => {
        setBusy(true);
        try { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); apply(wrap(await r.text()), url); }
        catch (e) { studio.setToast(`Could not fetch it (${(e as Error).message}). Most sites block this. Paste or upload the HTML instead, or use the integration export on the live site.`); }
        setBusy(false);
      }}>{busy ? 'Fetching…' : 'Fetch page'}</button></div>
      <div className="ams-hint">To animate a site you already run, you do not need to import it: build against a copy here, then use <b>Export → Integration</b> and the selectors carry over.</div>
    </div>
  );
}

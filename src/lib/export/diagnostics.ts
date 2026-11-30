import type { Project } from '../model';
import type { Diagnostics, ExportPlan, Notice, SizeReport } from './types';

const KB = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`);
export const formatBytes = KB;

/** Everything here is read from the configuration or measured from the generated code. Nothing is an estimate of speed. */
export function buildDiagnostics(p: Project, plan: ExportPlan, sizes: SizeReport, notices: Notice[], engineFromSource: boolean): Diagnostics {
  const f = plan.features, facts = f.facts, lite = plan.runtime === 'lite';
  const included: string[] = [...f.used];
  const omitted: string[] = [];
  if (lite) {
    const gone = (cond: boolean, label: string) => { if (!cond) omitted.push(label); };
    gone(plan.features.layouts.includes('spatial'), 'Spatial formations, camera and pointer tilt');
    omitted.push('Motion Engine kit (paths, secondary motion, per-property timing)');
    gone(facts.pointer || !!plan.flags.pointer, 'Drag and swipe tracking');
    gone(facts.wheel || !!plan.flags.wheel, 'Wheel / touchpad input');
    gone(facts.spring || !!plan.flags.spring, 'Spring physics');
    gone(facts.autoplay || !!plan.flags.autoplay, 'Autoplay timer');
    gone(facts.keyboard || !!plan.flags.keyboard, 'Keyboard handler');
    const unusedMotions = ['fade', 'zoom', 'lift', 'zoomthrough', 'flip', 'tilt', 'depthpush', 'wipe', 'circle', 'blinds', 'blur', 'parallax'].filter((m) => !f.motions.includes(m as never) && !(m === 'wipe' && f.motions.some((x) => x === 'diagonal' || x === 'wave')));
    if (unusedMotions.length) omitted.push(`Unused transitions (${unusedMotions.length}): ${unusedMotions.join(', ')}`);
    const unusedLayouts = ['multi', 'centered', 'coverflow', 'stack', 'spotlight', 'fan', 'wheel', 'deck'].filter((l) => !f.layouts.includes(l as never));
    if (unusedLayouts.length) omitted.push(`Unused layouts (${unusedLayouts.length})`);
    omitted.push('Stagger / position history');
  } else {
    omitted.push('Nothing is removed: the complete engine ships so the export matches the preview exactly.');
  }

  const dependencies = ['None — no framework or library is required'];
  if (lite && plan.flags.waapi) dependencies.push('Web Animations API for one-slide moves (feature-detected; falls back to the JS engine)');
  dependencies.push('Browser APIs: Pointer Events, ResizeObserver, IntersectionObserver, matchMedia');

  const cardsStyled = plan.features.paged ? 'up to 2 cards (cards off-stage are skipped)' : `${Math.min(f.facts.slides, p.layout === 'multi' ? p.visible + 1 : f.facts.slides)} of ${f.facts.slides}`;
  const runtimeFacts: string[] = lite
    ? [
      'Frame loop: requestAnimationFrame runs only while something moves; idle = zero frames.',
      plan.flags.waapi ? 'One-slide moves run on the Web Animations API (compositor); drags, jumps and release physics use the JS tween.' : 'All motion is driven by the JS tween / spring.',
      facts.autoplay ? 'Autoplay uses a timer that pauses while hidden, off-screen, hovered, focused, dragging or moving. No frame loop while it waits.' : 'No autoplay timer is included.',
      `Cards styled per frame: ${cardsStyled}.`,
      'Layout is measured on resize only; the frame loop never reads layout.',
      'Pointer samples go through a fixed ring buffer (no allocation while dragging).',
      facts.images ? 'Images for neighbouring slides are decoded ahead of time.' : 'No images to preload.',
    ]
    : [
      'Complete engine, identical to the editor preview.',
      facts.autoplay ? 'This engine keeps a frame loop running while autoplay is on, even between slides.' : 'The frame loop stops when nothing moves.',
      engineFromSource ? 'Engine source is included with its comments and original names.' : 'Engine code is a compiled copy (the readable source could not be used as-is).',
    ];

  const compatibility = ['Evergreen browsers from 2021 on (CSS aspect-ratio and inset, Pointer Events, ResizeObserver).'];
  if (p.look.reflect > 0) compatibility.push('Floor reflection (-webkit-box-reflect) is ignored by Firefox.');
  if (facts.clip) compatibility.push('Reveal masks use clip-path / mask-image, supported in all current browsers.');
  compatibility.push('Several sliders from this export can share a page. Different MotionForge exports on one page share the mf- class names.');

  const accessibility: Diagnostics['accessibility'] = [
    { label: 'Carousel and slide roles, labelled slides', status: 'ok' },
    { label: 'Screen-reader announcements on slide change (paused while autoplay runs)', status: 'ok' },
    { label: 'Honours prefers-reduced-motion (instant moves, autoplay off)', status: 'ok' },
    { label: p.nav.keyboard ? 'Keyboard: arrows, Home and End' : 'Keyboard navigation is off', status: p.nav.keyboard ? 'ok' : 'warn' },
    { label: p.autoplay ? 'Autoplay has a Pause button and pauses on hover and keyboard focus' : 'No autoplay to pause', status: p.autoplay ? 'ok' : 'info' },
    { label: 'Slide photos are CSS backgrounds: the title and text carry the meaning', status: 'info' },
  ];

  const performance: string[] = [];
  if (facts.blur) performance.push('Blur filters are costly on low-end GPUs.');
  if (facts.clip) performance.push('Reveal masks repaint every frame; they cannot run on the compositor alone.');
  if (p.look.grain > 0) performance.push('Film grain draws a full-size filter overlay.');
  if (p.look.reflect > 0) performance.push('Floor reflection duplicates each card for painting.');
  if (facts.threeD) performance.push('3D transforms promote each card to its own layer; keep slide counts moderate.');
  if (facts.slides > 30) performance.push(`${facts.slides} slides: every card exists in the DOM.`);
  if (!performance.length) performance.push('No expensive effects detected.');

  return { tier: plan.tier, tierName: plan.tierName, runtime: plan.runtime, reasons: plan.reasons, included, omitted, dependencies, sizes, runtimeFacts, compatibility, accessibility, performance, notices };
}

export function reportMarkdown(d: Diagnostics, name: string): string {
  const list = (a: string[]) => a.map((x) => `- ${x}`).join('\n');
  return `# Export report — ${name}

**Runtime:** ${d.tierName} (tier ${d.tier} of 5, ${d.runtime === 'lite' ? 'lightweight engine' : 'full engine'})

## Why this runtime
${list(d.reasons)}

## Size (measured from the generated files)
- Standalone page: ${KB(d.sizes.html)} (${KB(d.sizes.gzip)} gzipped)
- Stylesheet: ${KB(d.sizes.css)} · JavaScript: ${KB(d.sizes.js)} · Slide data: ${KB(d.sizes.data)}
- The full engine alone would add ${KB(d.sizes.fullEngine)}${d.runtime === 'lite' ? `, so this export's JavaScript is ${Math.max(0, Math.round((1 - d.sizes.js / d.sizes.fullEngine) * 100))}% smaller` : ''}.

## Included
${list(d.included)}

## Left out
${list(d.omitted)}

## How it runs
${list(d.runtimeFacts)}

## Compatibility
${list(d.compatibility)}

## Accessibility
${d.accessibility.map((a) => `- ${a.status === 'ok' ? '✓' : a.status === 'warn' ? '⚠' : 'ℹ'} ${a.label}`).join('\n')}

## Performance notes
${list(d.performance)}

## Checks
${d.notices.length ? d.notices.map((n) => `- [${n.level}] ${n.message}`).join('\n') : '- No issues found.'}
`;
}

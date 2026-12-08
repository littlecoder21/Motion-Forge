import type { Animation, Project, Target } from './types';
import { SCHEMA_ID, SCHEMA_VERSION } from './types';
import { defaultContainerTransition, defaultScroll, defaultSettings, defaultTimeline, uid } from './defaults';
import { PRESET_BY_ID } from './presets';
import { addAnimation } from './ops';

/** A self-contained demo page: no external requests, every section built to show one kind of animation. */
export const SAMPLE_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Atlas Coffee</title>
<style>
  :root{--ink:#1d1a16;--paper:#f6f1e9;--accent:#c4511d;--soft:#e9dfcf}
  *{box-sizing:border-box} html{scroll-behavior:auto}
  body{margin:0;font:18px/1.55 Georgia,'Times New Roman',serif;color:var(--ink);background:var(--paper)}
  h1,h2,h3{font-family:'Helvetica Neue',Arial,sans-serif;letter-spacing:-.02em;line-height:1.05;margin:0}
  #bar{position:fixed;left:0;top:0;height:4px;width:100%;background:var(--accent);transform-origin:0 50%;transform:scaleX(0);z-index:50}
  nav{position:absolute;inset:0 0 auto 0;display:flex;justify-content:space-between;padding:22px 5vw;font:600 14px 'Helvetica Neue',Arial,sans-serif;z-index:5}
  #hero{position:relative;min-height:100vh;display:grid;align-content:center;padding:0 5vw;overflow:hidden}
  #hero .bg{position:absolute;inset:-12% -5%;background:radial-gradient(60% 60% at 75% 35%,#f0b27a 0,transparent 60%),radial-gradient(50% 60% at 15% 80%,#d9a679 0,transparent 60%),var(--soft)}
  #hero .copy{position:relative;max-width:760px}
  #hero h1{font-size:clamp(44px,8.5vw,112px)} #hero p{font-size:clamp(18px,2vw,24px);max-width:520px;margin:24px 0 32px}
  .btn{display:inline-block;background:var(--ink);color:var(--paper);padding:16px 28px;border-radius:99px;font:600 15px 'Helvetica Neue',Arial,sans-serif;text-decoration:none}
  #features{padding:18vh 5vw 14vh} #features h2{font-size:clamp(32px,5vw,64px);margin-bottom:48px;max-width:12em}
  .cards{display:grid;grid-template-columns:repeat(3,1fr);gap:24px} .card{background:#fff;border-radius:20px;padding:32px;min-height:260px;box-shadow:0 1px 0 #0001}
  .card b{display:block;font:700 40px 'Helvetica Neue',Arial,sans-serif;color:var(--accent);margin-bottom:12px}
  #gallery{padding:6vh 5vw 14vh;display:grid;grid-template-columns:1.3fr 1fr;gap:24px;align-items:end}
  .tile{border-radius:24px;aspect-ratio:4/5;background:linear-gradient(160deg,#c4511d,#6b2d12)} .tile.alt{aspect-ratio:1/1;background:linear-gradient(160deg,#2f4a3a,#16261d)}
  #story{height:100vh;background:var(--ink);color:var(--paper);display:grid;place-items:center;text-align:center;padding:0 8vw}
  #story h2{font-size:clamp(36px,7vw,96px)} #story p{max-width:36em;opacity:.8;margin:20px auto 0}
  #hscroll{height:100vh;overflow:hidden;background:var(--soft)} #hscroll .track{display:flex;height:100%;width:max-content}
  #hscroll .panel{width:70vw;height:100%;flex:none;display:grid;place-items:center;font:700 clamp(40px,7vw,96px) 'Helvetica Neue',Arial,sans-serif;border-right:1px solid #0002}
  #hscroll .panel:nth-child(even){background:#e2d4bd}
  footer{padding:20vh 5vw;text-align:center} footer h2{font-size:clamp(40px,7vw,96px)}
  @media (max-width:720px){.cards,#gallery{grid-template-columns:1fr}}
</style></head>
<body>
<div id="bar"></div>
<nav><span>ATLAS</span><span>Menu</span></nav>
<section id="hero"><div class="bg"></div><div class="copy"><h1>Coffee, slowly and on purpose.</h1><p>Small-batch roasting from three farms we visit every year.</p><a class="btn" href="#features">See the beans</a></div></section>
<section id="features"><h2>Three farms. One careful roast.</h2><div class="cards"><div class="card"><b>01</b><h3>Huila</h3><p>Red fruit, panela, a clean finish.</p></div><div class="card"><b>02</b><h3>Sidama</h3><p>Jasmine, bergamot, tea-like body.</p></div><div class="card"><b>03</b><h3>Cerrado</h3><p>Hazelnut, cocoa, long and sweet.</p></div></div></section>
<section id="gallery"><div class="tile"></div><div class="tile alt"></div></section>
<section id="story"><div><h2>Roasted the morning it ships.</h2><p>Every bag carries its roast date and the name of the person who roasted it.</p></div></section>
<section id="hscroll"><div class="track"><div class="panel">Pick</div><div class="panel">Dry</div><div class="panel">Roast</div><div class="panel">Rest</div><div class="panel">Ship</div></div></section>
<footer><h2>Taste the difference.</h2></footer>
</body></html>`;

function t(id: string, name: string, kind: Target['kind'], selector: string | undefined, parentId: string | null, extra: Partial<Target> = {}): Target {
  return { id, name, kind, ...(selector !== undefined ? { selector } : {}), parentId, ...extra };
}

export function sampleTargets(): Target[] {
  return [
    t('page', 'Page', 'page', 'body', null),
    t('bar', 'Progress bar', 'element', '#bar', 'page'),
    t('hero', 'Hero', 'section', '#hero', 'page'),
    t('heroBg', 'Hero background', 'element', '#hero .bg', 'hero'),
    t('headline', 'Headline', 'element', '#hero h1', 'hero'),
    t('sub', 'Subhead', 'element', '#hero p', 'hero'),
    t('cta', 'Button', 'element', '#hero .btn', 'hero'),
    t('features', 'Features', 'section', '#features', 'page'),
    t('featTitle', 'Features title', 'element', '#features h2', 'features'),
    t('cards', 'Cards', 'children', '#features .cards', 'features'),
    t('gallery', 'Gallery', 'section', '#gallery', 'page'),
    t('tile1', 'Tile one', 'element', '#gallery .tile:not(.alt)', 'gallery'),
    t('tile2', 'Tile two', 'element', '#gallery .tile.alt', 'gallery'),
    t('story', 'Story', 'section', '#story', 'page'),
    t('storyText', 'Story text', 'element', '#story > div', 'story'),
    t('hscroll', 'Process', 'section', '#hscroll', 'page'),
    t('track', 'Process strip', 'element', '#hscroll .track', 'hscroll'),
  ];
}

/** The demo project: one example of each kind of animation, all editable. */
export function sampleProject(): Project {
  let p: Project = { schema: SCHEMA_ID, version: SCHEMA_VERSION, id: uid('proj'), name: 'Atlas Coffee demo', page: { kind: 'sample', html: SAMPLE_PAGE }, targets: sampleTargets(), animations: [], timelines: [defaultTimeline()], components: [], settings: defaultSettings() };
  const add = (presetId: string, targetId: string, over: Partial<Animation> = {}) => {
    const base = PRESET_BY_ID[presetId].make(targetId);
    p = addAnimation(p, targetId, { ...base, ...over }).project;
  };
  add('progress-bar', 'bar', { name: 'Page progress' });
  add('words-rise', 'headline', { name: 'Headline words rise', timing: { duration: 800, delay: 150, easing: 'emphasized', repeat: 0, yoyo: false, reverse: false, direction: 'normal', fill: 'both' } });
  add('fade-in', 'sub', { name: 'Subhead fade', timing: { duration: 800, delay: 700, easing: 'easeOut', repeat: 0, yoyo: false, reverse: false, direction: 'normal', fill: 'both' } });
  add('spring-pop', 'cta', { name: 'Button pop', timing: { duration: 900, delay: 1000, easing: { type: 'spring', stiffness: 220, damping: 14, mass: 1 }, repeat: 0, yoyo: false, reverse: false, direction: 'normal', fill: 'both' } });
  add('parallax', 'heroBg', { name: 'Hero parallax', scroll: { ...PRESET_BY_ID.parallax.make('heroBg').scroll!, trigger: 'hero', start: { trigger: 0, viewport: 0, offset: 0 }, end: { mode: 'position', trigger: 1, viewport: 0, offset: 0, distance: 100, unit: 'vh' } } });
  add('scrub-rise', 'featTitle', { name: 'Title rise' });
  add('stagger-scroll', 'cards', { name: 'Cards stagger in' });
  add('image-reveal', 'tile1', { name: 'Tile reveal' });
  add('circle-reveal', 'tile2', { name: 'Tile circle reveal' });
  const story = p.targets.find((x) => x.id === 'story')!; void story;
  add('pin-scrub', 'storyText', { name: 'Story pin', scroll: { ...PRESET_BY_ID['pin-scrub'].make('storyText').scroll!, trigger: 'story', pin: { enabled: true, target: 'story', spacing: 'margin', type: 'auto' }, end: { mode: 'distance', trigger: 1, viewport: 0, offset: 0, distance: 120, unit: 'vh' } } });
  add('horizontal', 'track', { name: 'Process strip', scroll: { ...PRESET_BY_ID.horizontal.make('track').scroll!, trigger: 'hscroll', pin: { enabled: true, target: 'hscroll', spacing: 'margin', type: 'auto' } } });
  return p;
}

export function blankProject(): Project {
  return { schema: SCHEMA_ID, version: SCHEMA_VERSION, id: uid('proj'), name: 'Untitled animation', page: { kind: 'custom', html: '<!doctype html><html><head><meta charset="utf-8"><title>Page</title></head><body></body></html>' }, targets: [t('page', 'Page', 'page', 'body', null)], animations: [], timelines: [defaultTimeline()], components: [], settings: defaultSettings() };
}

export const STARTER_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Two-section image transition</title>
<style>
  *{box-sizing:border-box}
  html{scroll-behavior:auto}
  body{margin:0;font:16px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;color:#f5f2e9;background:#15251d}
  h1,h2,p{margin:0}
  h1,h2{font-size:clamp(38px,7vw,86px);line-height:.98;letter-spacing:-.055em}
  .scene{position:relative;min-height:100vh;min-height:100svh;display:flex;align-items:center;justify-content:space-between;gap:8vw;padding:clamp(28px,7vw,100px);overflow:hidden}
  #section-1{background:radial-gradient(ellipse at 75% 50%,#354e3d 0,transparent 42%),#15251d}
  #section-2{background:radial-gradient(ellipse at 25% 52%,#f4bc82 0,transparent 42%),#f3e7d2;color:#25382b}
  .copy{position:relative;z-index:1;max-width:560px}
  .step{display:inline-flex;align-items:center;gap:9px;margin-bottom:24px;color:#c5d0c0;font-size:12px;font-weight:700;letter-spacing:.13em;text-transform:uppercase}
  .step:before{content:'';width:24px;height:1px;background:currentColor}
  #section-2 .step{color:#60745d}
  .copy p{max-width:390px;margin-top:22px;color:#bdc8bc;font-size:clamp(15px,1.8vw,19px)}
  #section-2 .copy p{color:#657163}
  .slot{position:relative;z-index:2;display:grid;place-items:center;flex:none;width:min(34vw,360px);aspect-ratio:1;border-radius:32px}
  #source-slot{background:#ffffff0b;box-shadow:0 30px 90px #07120b55}
  #destination-slot{border:1px dashed #82917b;border-radius:36px;background:#ffffff38}
  #feature-image{display:block;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 26px 26px #07120b45)}
  .scroll-note{position:absolute;left:clamp(28px,7vw,100px);bottom:24px;color:#9eaf9d;font-size:11px;letter-spacing:.08em;text-transform:uppercase}
  #section-2 .scroll-note{color:#778273}
  @media(max-width:700px){
    .scene{min-height:100vh;min-height:100svh;flex-direction:column;justify-content:center;gap:22px;padding:52px 24px 64px;text-align:center}
    .copy{max-width:520px}
    .step{margin-bottom:14px}
    .copy p{margin:14px auto 0}
    .slot{width:min(58vw,280px);border-radius:24px}
    .scroll-note{left:0;right:0;bottom:18px}
  }
</style></head>
<body>
<section id="section-1" class="scene">
  <div class="copy"><span class="step">Section 01 · Start</span><h1>One image.<br>Two scenes.</h1><p>Scroll down and watch the same image travel from the first section into its destination.</p></div>
  <div id="source-slot" class="slot" aria-label="Image starting position">
    <svg id="feature-image" viewBox="0 0 400 400" role="img" aria-label="Abstract sunset artwork">
      <defs>
        <linearGradient id="art-bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f8c46f"/><stop offset="1" stop-color="#eb7447"/></linearGradient>
        <linearGradient id="art-hill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#435b43"/><stop offset="1" stop-color="#1b342a"/></linearGradient>
      </defs>
      <rect x="14" y="14" width="372" height="372" rx="34" fill="url(#art-bg)"/>
      <circle cx="278" cy="126" r="57" fill="#fff0bd"/>
      <path d="M22 266 118 155l76 83 63-75 121 132v77H22z" fill="#ba5941"/>
      <path d="m22 300 105-83 70 60 81-71 100 87v93H22z" fill="url(#art-hill)"/>
      <path d="M58 324c53-25 101-26 145 0s91 26 140 0" fill="none" stroke="#f4c985" stroke-width="8" stroke-linecap="round" opacity=".8"/>
      <circle cx="95" cy="105" r="5" fill="#fff4d6" opacity=".8"/><circle cx="133" cy="77" r="3" fill="#fff4d6" opacity=".7"/>
    </svg>
  </div>
  <span class="scroll-note">Scroll to move the image ↓</span>
</section>
<section id="section-2" class="scene">
  <div id="destination-slot" class="slot" aria-label="Image destination"></div>
  <div class="copy"><span class="step">Section 02 · Destination</span><h2>It lands<br>right here.</h2><p>The transition follows your scroll in both directions. Keep scrolling back to return it to the first scene.</p></div>
  <span class="scroll-note">Scroll back to reverse ↑</span>
</section>
</body></html>`;

export function starterProject(): Project {
  const targets = [
    t('page', 'Page', 'page', 'body', null),
    t('section1', 'Section 1', 'section', '#section-1', 'page'),
    t('sourceSlot', 'Image source', 'element', '#source-slot', 'section1'),
    t('featureImage', 'Moving image', 'element', '#feature-image', 'sourceSlot'),
    t('section2', 'Section 2', 'section', '#section-2', 'page'),
    t('destinationSlot', 'Image destination', 'element', '#destination-slot', 'section2'),
  ];
  const transition = defaultContainerTransition();
  transition.source.container = '#source-slot';
  transition.destination.container = '#destination-slot';
  const animation: Animation = {
    id: uid('anim'), name: 'Image: section 1 → section 2', targetId: 'featureImage', driver: 'scroll', enabled: true, timelineId: 'main',
    method: 'container', containerTransition: transition, tracks: [],
    timing: { duration: 1000, delay: 0, easing: 'linear', repeat: 0, yoyo: false, reverse: false, direction: 'normal', fill: 'both' },
    scroll: { ...defaultScroll('scrub'), trigger: 'section1' },
    stagger: null, text: null, priority: 0, composition: 'replace', weight: 1, reducedMotion: '', responsive: {},
  };
  return {
    schema: SCHEMA_ID, version: SCHEMA_VERSION, id: uid('proj'), name: 'Two-section image transition',
    page: { kind: 'sample', html: STARTER_PAGE }, targets, animations: [animation],
    timelines: [defaultTimeline()], components: [], settings: defaultSettings(),
  };
}

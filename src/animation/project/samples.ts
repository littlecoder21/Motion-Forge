import type { Animation, Project, Target } from './types';
import { SCHEMA_ID, SCHEMA_VERSION } from './types';
import { defaultSettings, defaultTimeline, uid } from './defaults';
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

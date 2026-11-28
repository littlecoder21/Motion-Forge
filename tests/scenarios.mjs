// Shared scenario runner: drives a carousel through a script on the manual clock and returns style snapshots.
import { makeRig } from './dom-stub.mjs';

const ev = (type, x, y, extra = {}) => ({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: y, target: { closest: () => null }, ...extra });

/** script steps: 'go:1' 'goto:3' 'frames:250' 'snap' 'drag:dx,dy,steps,msPerStep' 'wheel:dx,dy' 'play:1' */
export function run(createCarousel, cfg, script, opts = {}) {
  const rig = makeRig(createCarousel, cfg, opts);
  const out = [];
  for (const step of script) {
    const [cmd, arg = ''] = step.split(':');
    if (cmd === 'go') rig.api.go(Number(arg));
    else if (cmd === 'goto') rig.api.goTo(Number(arg));
    else if (cmd === 'frames') rig.frames(Number(arg));
    else if (cmd === 'snap') out.push(rig.snap());
    else if (cmd === 'play') rig.api.setPlaying(arg === '1');
    else if (cmd === 'drag') {
      const [dx, dy, steps, ms] = arg.split(',').map(Number);
      rig.root.emit('pointerdown', ev('pointerdown', 500, 300));
      for (let i = 1; i <= steps; i++) { rig.root.emit('pointermove', ev('pointermove', 500 + (dx * i) / steps, 300 + (dy * i) / steps)); rig.frames(ms); }
      rig.root.emit('pointerup', ev('pointerup', 500 + dx, 300 + dy));
    } else if (cmd === 'wheel') {
      const [dx, dy] = arg.split(',').map(Number);
      for (let i = 0; i < 6; i++) { rig.root.emit('wheel', { deltaX: dx, deltaY: dy, deltaMode: 0, preventDefault() {} }); rig.frames(16); }
    } else throw new Error('unknown step ' + step);
  }
  rig.api.destroy?.();
  return out;
}
export { makeRig };
export const TRANSITION = ['frames:60', 'snap', 'go:1', 'frames:90', 'snap', 'frames:260', 'snap', 'frames:1400', 'snap', 'go:-1', 'frames:180', 'snap', 'frames:1400', 'snap'];

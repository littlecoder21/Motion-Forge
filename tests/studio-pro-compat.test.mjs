// Backward compatibility guard. The shader the ORIGINAL kit produced for each original effect (alone, and in a few multi-layer stacks)
// is hashed here; the current kit must still emit byte-identical GLSL for them, so nothing built before the Pro pack changes a pixel
// or pays for the new helpers. If you change the kit on purpose, regenerate the hashes from a checkout of the old kit, not the new one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const { default: factory } = await load('src/lib/transitions/kit.js');
const { HELPERS, MODULES } = await load('src/lib/transitions/modules.js');
const { HELPERS_PRO } = await load('src/lib/studio/helpers-pro.js');
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);

// [sha1 prefix of the balanced-quality fragment shader, layers]
const GOLDEN = {
  "d_wave": ['63b29074c6e30f58', [{"m":"r_linear"},{"m":"d_wave"}]],
  "d_ripple": ['aba36514fb601080', [{"m":"r_linear"},{"m":"d_ripple"}]],
  "d_swirl": ['485d130dc58ddc89', [{"m":"r_linear"},{"m":"d_swirl"}]],
  "d_radial": ['cefdde75a13c5cde', [{"m":"r_linear"},{"m":"d_radial"}]],
  "d_lens": ['9d7a9820b8f76943', [{"m":"r_linear"},{"m":"d_lens"}]],
  "d_field": ['b949bd46da5f5a01', [{"m":"r_linear"},{"m":"d_field"}]],
  "d_flow": ['57be22e5977bbcf2', [{"m":"r_linear"},{"m":"d_flow"}]],
  "d_stretch": ['81ae48708b903a20', [{"m":"r_linear"},{"m":"d_stretch"}]],
  "d_bend": ['5c0e5bc6ccd20901', [{"m":"r_linear"},{"m":"d_bend"}]],
  "d_persp": ['833d176995747f46', [{"m":"r_linear"},{"m":"d_persp"}]],
  "d_cells": ['d6a44a6bbc32bdec', [{"m":"r_linear"},{"m":"d_cells"}]],
  "d_slices": ['8073925aa0831075', [{"m":"r_linear"},{"m":"d_slices"}]],
  "d_pixel": ['5fcc76949e613d7f', [{"m":"r_linear"},{"m":"d_pixel"}]],
  "d_glitch": ['ac19851e902fab4b', [{"m":"r_linear"},{"m":"d_glitch"}]],
  "c_split": ['f57cf6ca20771a78', [{"m":"r_linear"},{"m":"c_split"}]],
  "b_blur": ['b564c8c3489bf9dd', [{"m":"r_linear"},{"m":"b_blur"}]],
  "b_dir": ['d7f5855cc24764a5', [{"m":"r_linear"},{"m":"b_dir"}]],
  "b_zoom": ['e6a8d29f19c3f127', [{"m":"r_linear"},{"m":"b_zoom"}]],
  "r_fade": ['3d20d3981d3369e5', [{"m":"r_fade"}]],
  "r_linear": ['325a1c2d72451983', [{"m":"r_linear"}]],
  "r_radial": ['30d6ff27985f5296', [{"m":"r_radial"}]],
  "r_angular": ['bee29def13f776ac', [{"m":"r_angular"}]],
  "r_noise": ['b10ee7c6cf4ac80c', [{"m":"r_noise"}]],
  "r_voronoi": ['92dcf5f69fa5a1d2', [{"m":"r_voronoi"}]],
  "r_cells": ['1c7ed39ca849d0d6', [{"m":"r_cells"}]],
  "r_strips": ['2d65183ae868dae6', [{"m":"r_strips"}]],
  "r_shape": ['9c7ec69cf010fa02', [{"m":"r_shape"}]],
  "r_blobs": ['40ad73771a345c09', [{"m":"r_blobs"}]],
  "r_dissolve": ['f6ce25d32d3dcb29', [{"m":"r_dissolve"}]],
  "fx_flash": ['1299f10fd8237e97', [{"m":"r_linear"},{"m":"fx_flash"}]],
  "fx_edge": ['b2e1d35842776c12', [{"m":"r_linear"},{"m":"fx_edge"}]],
  "fx_tint": ['0b4104583407eade', [{"m":"r_linear"},{"m":"fx_tint"}]],
  "fx_grade": ['1c876773dc90934d', [{"m":"r_linear"},{"m":"fx_grade"}]],
  "fx_grain": ['de4877615dda3571', [{"m":"r_linear"},{"m":"fx_grain"}]],
  "fx_scan": ['19937ec3eb740106', [{"m":"r_linear"},{"m":"fx_scan"}]],
  "fx_leak": ['d4722bc2799cf3a4', [{"m":"r_linear"},{"m":"fx_leak"}]],
  "fx_sweep": ['afc4057df8688263', [{"m":"r_linear"},{"m":"fx_sweep"}]],
  "fx_glow": ['26d7e27c54ee07a3', [{"m":"r_linear"},{"m":"fx_glow"}]],
  "combo:masks-blend": ['078664b01e7b9587', [{"m":"r_noise"},{"m":"r_cells","bl":"max"},{"m":"r_strips","bl":"mul"},{"m":"r_radial","bl":"sub"},{"m":"r_shape","bl":"screen"}]],
  "combo:everything": ['d771993ef508af76', [{"m":"r_linear"},{"m":"d_wave"},{"m":"c_split"},{"m":"b_dir"},{"m":"fx_edge","tgt":"result"},{"m":"fx_grade","tgt":"out"}]],
  "combo:two-warps": ['e11eb78dedabd8ad', [{"m":"r_voronoi"},{"m":"d_field"},{"m":"d_flow"},{"m":"b_zoom"},{"m":"fx_leak","tgt":"in"}]],
};

const kit = factory(MODULES, { ...HELPERS, ...HELPERS_PRO });
for (const [name, [hash, layers]] of Object.entries(GOLDEN)) {
  test('unchanged shader: ' + name, () => {
    const cfg = kit.normalize({ on: true, layers });
    assert.equal(sha(kit.buildShader(kit.prepare(cfg), kit.QUALITY.balanced)), hash);
  });
}

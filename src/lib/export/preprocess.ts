/**
 * Feature-block preprocessor for the runtime sources.
 *
 *   //#if drag || touch      keep the block when the expression is true
 *   //#else                  optional
 *   //#endif
 *
 * Expressions use feature flag names, `!`, `&&`, `||` and parentheses. An unknown flag is an error (not "false"),
 * so a typo in a runtime source can never silently delete a feature.
 */
export type FlagSet = Record<string, boolean>;

type Token = { t: 'id' | 'op'; v: string };

function tokenize(expr: string, line: number): Token[] {
  const out: Token[] = [];
  const re = /\s*(&&|\|\||!|\(|\)|[A-Za-z_][A-Za-z0-9_]*)/y;
  let pos = 0;
  while (pos < expr.length) {
    re.lastIndex = pos;
    const m = re.exec(expr);
    if (!m) { if (expr.slice(pos).trim() === '') break; throw new Error(`preprocess: cannot read "${expr.slice(pos).trim()}" on line ${line}`); }
    out.push({ t: /^[A-Za-z_]/.test(m[1]) ? 'id' : 'op', v: m[1] });
    pos = re.lastIndex;
  }
  return out;
}

export function evalExpr(expr: string, flags: FlagSet, line = 0): boolean {
  const tokens = tokenize(expr, line);
  let i = 0;
  const parseOr = (): boolean => { let v = parseAnd(); while (tokens[i]?.v === '||') { i++; const r = parseAnd(); v = v || r; } return v; };
  const parseAnd = (): boolean => { let v = parseNot(); while (tokens[i]?.v === '&&') { i++; const r = parseNot(); v = v && r; } return v; };
  const parseNot = (): boolean => { if (tokens[i]?.v === '!') { i++; return !parseNot(); } return parseAtom(); };
  const parseAtom = (): boolean => {
    const tok = tokens[i++];
    if (!tok) throw new Error(`preprocess: unexpected end of expression "${expr}" on line ${line}`);
    if (tok.v === '(') { const v = parseOr(); if (tokens[i++]?.v !== ')') throw new Error(`preprocess: missing ) in "${expr}" on line ${line}`); return v; }
    if (tok.t !== 'id') throw new Error(`preprocess: unexpected "${tok.v}" in "${expr}" on line ${line}`);
    if (!(tok.v in flags)) throw new Error(`preprocess: unknown feature flag "${tok.v}" on line ${line}`);
    return !!flags[tok.v];
  };
  const result = parseOr();
  if (i < tokens.length) throw new Error(`preprocess: trailing "${tokens[i].v}" in "${expr}" on line ${line}`);
  return result;
}

/** Every flag name a source mentions — used by tests to prove the compiler defines all of them. */
export function flagsUsed(source: string): string[] {
  const found = new Set<string>();
  source.split('\n').forEach((line) => {
    const m = /^\s*\/\/#if\s+(.+?)\s*$/.exec(line);
    if (m) (m[1].match(/[A-Za-z_][A-Za-z0-9_]*/g) || []).forEach((id) => found.add(id));
  });
  return [...found].sort();
}

export function prune(source: string, flags: FlagSet): string {
  const out: string[] = [];
  const stack: { parent: boolean; cond: boolean; seenElse: boolean; line: number }[] = [];
  const active = () => stack.every((f) => f.cond);
  source.split('\n').forEach((raw, index) => {
    const line = index + 1;
    let m: RegExpExecArray | null;
    if ((m = /^\s*\/\/#if\s+(.+?)\s*$/.exec(raw))) {
      const parent = active();
      stack.push({ parent, cond: parent ? evalExpr(m[1], flags, line) : false, seenElse: false, line });
    } else if (/^\s*\/\/#else\s*$/.test(raw)) {
      const f = stack[stack.length - 1];
      if (!f || f.seenElse) throw new Error(`preprocess: stray //#else on line ${line}`);
      f.seenElse = true; f.cond = f.parent ? !f.cond : false;
    } else if (/^\s*\/\/#endif\s*$/.test(raw)) {
      if (!stack.pop()) throw new Error(`preprocess: stray //#endif on line ${line}`);
    } else if (active()) out.push(raw);
  });
  if (stack.length) throw new Error(`preprocess: //#if on line ${stack[stack.length - 1].line} is never closed`);
  return out.join('\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
}

/**
 * Optional "light" minification: removes comment-only lines, blank lines and indentation. It never touches identifiers
 * and leaves anything inside a template literal alone, so the output stays debuggable.
 */
export function lightMinify(js: string): string {
  const out: string[] = [];
  let inTemplate = false, inBlock = false;
  for (const raw of js.split('\n')) {
    if (inTemplate) { out.push(raw); inTemplate = toggles(raw, inTemplate); continue; }
    const t = raw.trim();
    if (inBlock) { if (t.includes('*/')) inBlock = false; continue; }
    if (!t || t.startsWith('//')) continue;
    if (t.startsWith('/*')) { if (!t.includes('*/')) inBlock = true; continue; }
    out.push(t);
    inTemplate = toggles(t, inTemplate);
  }
  return out.join('\n');
}
function toggles(line: string, state: boolean): boolean {
  let s = state;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\') i++;
    else if (ch === '`') s = !s;
  }
  return s;
}

// Numeric-tolerant comparison of style snapshots (strings with numbers): same skeleton, numbers within `tol`.
const NUM = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
export function closeStr(a, b, tol) {
  if (a === b) return null;
  if (typeof a !== 'string' || typeof b !== 'string') return `type ${a} vs ${b}`;
  if (a.replace(NUM, '#') !== b.replace(NUM, '#')) return `shape\n  ${a}\n  ${b}`;
  const na = a.match(NUM) || [], nb = b.match(NUM) || [];
  for (let i = 0; i < na.length; i++) if (Math.abs(Number(na[i]) - Number(nb[i])) > tol) return `number ${na[i]} vs ${nb[i]} in\n  ${a}\n  ${b}`;
  return null;
}
export function diffSnaps(A, B, tol = 0.02) {
  const out = [];
  A.forEach((sa, si) => sa.forEach((ca, ci) => { if (ca.vis === 'hidden' && B[si][ci].vis === 'hidden') return; for (const k in ca) { const d = closeStr(ca[k], B[si][ci][k], k === 'z' ? 0 : tol); if (d) out.push(`snap ${si} card ${ci} ${k}: ${d}`); } }));
  return out;
}

#!/usr/bin/env node
// Audit: every API call made by the web app (and mobile) must match a route declared by an API controller.
// Usage: node scripts/audit-web-api.mjs [--json]   Exit code 1 when a call has no matching route.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    if (['node_modules', '.next', 'dist', '.git'].includes(name)) continue;
    const p = join(dir, name);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};

// ---- API routes -------------------------------------------------------------------------------------------
const routes = [];
for (const file of walk(join(root, 'apps/api/src')).filter((f) => f.endsWith('.controller.ts'))) {
  const src = readFileSync(file, 'utf8');
  const base = /@Controller\(\s*(?:'([^']*)'|"([^"]*)")?\s*\)/.exec(src);
  const prefix = (base?.[1] ?? base?.[2] ?? '').replace(/^\/|\/$/g, '');
  for (const m of src.matchAll(/@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)'|"([^"]*)")?\s*\)([\s\S]*?)\)\s*(?::[^{]*)?\{/g)) {
    const sub = (m[2] ?? m[3] ?? '').replace(/^\/|\/$/g, '');
    const body = /@Body\([^)]*\)\s*\w+\s*:\s*([A-Za-z0-9_]+)/.exec(m[4])?.[1] ?? null;
    routes.push({ method: m[1].toUpperCase(), path: [prefix, sub].filter(Boolean).join('/'), file: relative(root, file), body });
  }
}
// A call segment that is interpolated (':p') may be a literal or a parameter on the route side.
const callRegex = (p) => new RegExp('^' + p.split('/').map((seg) => (seg === ':p' ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/') + '$');
const routeRegex = (p) => new RegExp('^' + p.split('/').map((s) => (s.startsWith(':') ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/') + '$');
const compiled = routes.map((r) => ({ ...r, re: routeRegex(r.path) }));

// ---- Web / mobile calls -----------------------------------------------------------------------------------
const calls = [];
const fnMethod = { get: 'GET', post: 'POST', patch: 'PATCH', put: 'PUT', del: 'DELETE', download: 'GET' };
const normalize = (raw) =>
  raw
    // `x${query(...)}` / nested templates: anything interpolated right after a literal segment is a query string.
    .replace(/(?<=[^/])\$\{[\s\S]*$/, '')
    .replace(/\$\{[^}]*\}/g, ':p')
    .split('?')[0]
    .replace(/^\/+|\/+$/g, '')
    .replace(/^api\/proxy\//, '');
const scan = (dir, label) => {
  for (const file of walk(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.spec\./.test(f) && !/db[\\/]database\.ts$/.test(f))) {
    const src = readFileSync(file, 'utf8');
    const rel = relative(root, file);
    // get<T>('/x'), post(`/x/${id}`, ...), del(...), download(...)
    for (const m of src.matchAll(/\b(get|post|patch|put|del|download)\s*(?:<[^()]*?>)?\(\s*(['"`])((?:\\.|(?!\2).)*)\2/g)) {
      if (!m[3].startsWith('/') && !/^[a-z]/i.test(m[3])) continue;
      calls.push({ method: fnMethod[m[1]], path: normalize(m[3]), file: rel, label });
    }
    // useApi<T>('x'), endpoint="x" / endpoint={`x`}
    for (const m of src.matchAll(/\buseApi\s*(?:<[^()]*?>)?\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)) calls.push({ method: 'GET', path: normalize(m[2]), file: rel, label });
    for (const m of src.matchAll(/\bendpoint=\{?\s*(['"`])((?:\\.|(?!\1).)*)\1/g)) calls.push({ method: 'GET', path: normalize(m[2]), file: rel, label });
    // api<T>('/x', { method: 'POST' })
    for (const m of src.matchAll(/\bapi\s*(?:<[^()]*?>)?\(\s*(['"`])((?:\\.|(?!\1).)*)\1\s*(?:,\s*\{([^}]*)\})?/g)) {
      const method = /method:\s*['"](\w+)['"]/.exec(m[3] ?? '')?.[1]?.toUpperCase() ?? 'GET';
      calls.push({ method, path: normalize(m[2]), file: rel, label });
    }
  }
};
scan(join(root, 'apps/web'), 'web');
scan(join(root, 'apps/mobile/src'), 'mobile');

// ---- DTO classes ------------------------------------------------------------------------------------------
const dtos = new Map(); // name -> { fields:Set, parents:[], open:boolean }
for (const file of walk(join(root, 'apps/api/src')).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/export\s+class\s+(\w+)(?:\s+extends\s+([\w()<>, .]+?))?\s*\{/g)) {
    // class body by brace matching
    let depth = 1, i = m.index + m[0].length;
    for (; i < src.length && depth > 0; i++) depth += src[i] === '{' ? 1 : src[i] === '}' ? -1 : 0;
    const body = src.slice(m.index + m[0].length, i - 1);
    const fields = new Set();
    for (const f of body.matchAll(/^\s{2}(?:readonly\s+)?(\w+)[!?]?\s*[:=]/gm)) fields.add(f[1]);
    const parents = [...(m[2] ?? '').matchAll(/\b([A-Z]\w*Dto|[A-Z]\w*Body)\b/g)].map((x) => x[1]);
    dtos.set(m[1], { fields, parents, indexSig: /\[key:\s*string\]/.test(body) });
  }
}
const dtoFields = (name, seen = new Set()) => {
  const d = dtos.get(name);
  if (!d || seen.has(name)) return null;
  seen.add(name);
  const all = new Set(d.fields);
  for (const p of d.parents) { const f = dtoFields(p, seen); if (f) f.forEach((x) => all.add(x)); }
  return d.indexSig ? null : all;
};

// ---- Literal request bodies in web code --------------------------------------------------------------------
const bodyCalls = [];
const topLevelKeys = (lit) => {
  // lit starts after '{' ; returns keys at depth 0, or null when a spread makes it unknowable
  const keys = []; let depth = 0, i = 0, tok = '';
  const flush = () => { const t = tok.trim(); tok = ''; if (!t) return true; if (t.startsWith('...')) return false;
    const k = /^(?:['"]([^'"]+)['"]|(\w+))\s*(?::|$|\()/.exec(t); if (k) keys.push(k[1] ?? k[2]); return true; };
  for (; i < lit.length; i++) {
    const ch = lit[i];
    if ('{[('.includes(ch)) depth++;
    if ('}])'.includes(ch)) { if (depth === 0) break; depth--; }
    if (ch === ',' && depth === 0) { if (!flush()) return null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { const q = ch; tok += ch; for (i++; i < lit.length && lit[i] !== q; i++) { tok += lit[i]; if (lit[i] === '\\') tok += lit[++i] ?? ''; } tok += q; continue; }
    tok += ch;
  }
  return flush() ? keys : null;
};
for (const file of walk(join(root, 'apps/web')).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.spec\./.test(f))) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/\b(post|patch|put)\s*(?:<[^()]*?>)?\(\s*(['"`])((?:\\.|(?!\2).)*)\2\s*,\s*\{/g)) {
    const keys = topLevelKeys(src.slice(m.index + m[0].length));
    if (keys) bodyCalls.push({ method: m[1].toUpperCase(), path: normalize(m[3]), keys, file: relative(root, file), line: src.slice(0, m.index).split('\n').length });
  }
}
// Bodies built in a local variable first: post('x', body) with `const body = { ... }` earlier in the same file.
for (const file of walk(join(root, 'apps/web')).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.spec\./.test(f))) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/\b(post|patch|put)\s*(?:<[^()]*?>)?\(\s*(['"`])((?:\\.|(?!\2).)*)\2\s*,\s*([A-Za-z_]\w*)\s*[,)]/g)) {
    // The nearest declaration above the call (the same name is often reused by other handlers in the file).
    const decl = [...src.slice(0, m.index).matchAll(new RegExp('(?:const|let)\\s+' + m[4] + '(?:\\s*:[^=]+)?\\s*=\\s*\\{', 'g'))].pop();
    if (!decl) continue;
    const keys = topLevelKeys(src.slice(decl.index + decl[0].length));
    if (keys) bodyCalls.push({ method: m[1].toUpperCase(), path: normalize(m[3]), keys, file: relative(root, file), line: src.slice(0, m.index).split('\n').length });
  }
}
const badBodies = [];
for (const b of bodyCalls) {
  const matches = compiled.filter((r) => r.method === b.method && (r.re.test(b.path) || callRegex(b.path).test(r.path.replace(/:[A-Za-z]+/g, ':p'))));
  if (matches.length !== 1 || !matches[0].body) continue; // ambiguous or no typed body: skip
  const fields = dtoFields(matches[0].body);
  if (!fields) continue;
  const unknown = b.keys.filter((k) => !fields.has(k));
  if (unknown.length) badBodies.push({ ...b, dto: matches[0].body, unknown });
}

// ---- Compare ----------------------------------------------------------------------------------------------
const missing = [];
const seen = new Set();
for (const c of calls) {
  if (!c.path || c.path === ':p' || c.path.startsWith('http') || /^[a-z]+\.[a-z.]+$/i.test(c.path)) continue;
  const key = `${c.method} ${c.path} ${c.file}`;
  if (seen.has(key)) continue;
  seen.add(key);
  const byPath = compiled.filter((r) => r.re.test(c.path) || callRegex(c.path).test(r.path.replace(/:[A-Za-z]+/g, ':p')));
  if (byPath.length === 0) missing.push({ ...c, reason: 'no route with this path' });
  else if (!byPath.some((r) => r.method === c.method)) missing.push({ ...c, reason: `path exists but only for ${byPath.map((r) => r.method).join('/')}` });
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ routes: routes.length, calls: seen.size, missing, badBodies }, null, 2));
} else {
  console.log(`API routes: ${routes.length}   distinct web/mobile calls: ${seen.size}   unmatched: ${missing.length}`);
  for (const m of missing) console.log(`  ✗ ${m.method} /${m.path}  (${m.reason})  ← ${m.file}`);
}
console.log(`Literal request bodies checked against DTOs: ${bodyCalls.length}   with fields the DTO rejects: ${badBodies.length}`);
for (const b of badBodies) console.log(`  ✗ ${b.method} /${b.path} sends {${b.unknown.join(', ')}} not in ${b.dto}  ← ${b.file}:${b.line}`);
process.exit(missing.length || badBodies.length ? 1 : 0);

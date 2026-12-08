// Static checks: every local file referenced exists; no inline scripts/handlers/style attributes (CSP).
// Usage: npm run verify -- <path-to-frontend>
import { readdir, readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), process.argv[2] ?? '../frontend');
const problems = []; const exists = (p) => access(p).then(() => true, () => false);
async function walk(d) { const o = []; for (const e of await readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? o.push(...await walk(p)) : o.push(p); } return o; }
const files = await walk(root);
for (const f of files) {
  const rel = path.relative(root, f);
  if (f.endsWith('.html')) {
    const h = await readFile(f, 'utf8');
    if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(h)) problems.push(`${rel}: inline <script> (blocked by CSP)`);
    if (/\son[a-z]+\s*=\s*["']/i.test(h)) problems.push(`${rel}: inline event handler attribute`);
    if (/\sstyle\s*=\s*["']/i.test(h)) problems.push(`${rel}: inline style attribute`);
    for (const m of h.matchAll(/(?:src|href)="(?!https?:|#|data:)([^"]+)"/g)) if (!m[1].endsWith('.html') || true) if (!(await exists(path.join(path.dirname(f), m[1].split('?')[0])))) problems.push(`${rel}: missing ${m[1]}`);
  }
  if (f.endsWith('.js') && !rel.includes('vendor')) {
    const j = await readFile(f, 'utf8');
    for (const m of j.matchAll(/(?:from\s+|import\()\s*['"](\.[^'"]+)['"]/g)) if (!(await exists(path.join(path.dirname(f), m[1])))) problems.push(`${rel}: missing import ${m[1]}`);
    if (/localStorage|sessionStorage/.test(j)) problems.push(`${rel}: uses web storage`);
  }
}
for (const v of ['three.module.js', 'OrbitControls.js']) if (!(await exists(path.join(root, 'assets/vendor/three', v)))) problems.push(`vendor missing: ${v} (run npm run setup)`);
for (const i of ['woliso-main-gate.jpg', 'woliso-academic-building.jpg', 'woliso-campus-aerial-1.jpg', 'woliso-campus-aerial-2.jpg']) if (!(await exists(path.join(root, 'assets/images', i)))) problems.push(`image missing (optional): ${i}`);
console.log(problems.length ? problems.map((p) => '- ' + p).join('\n') : 'All static checks passed.');
process.exit(problems.some((p) => !p.includes('optional')) ? 1 : 0);

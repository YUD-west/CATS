// Copies Three.js 0.160.0 into frontend/assets/vendor/three/ and fixes OrbitControls' bare import
// (the backend CSP allows only 'self' scripts, so import maps / CDNs cannot be used).
// Usage: npm install && npm run setup -- <path-to-frontend>      (default: ../frontend)
import { cp, readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, process.argv[2] ?? '../frontend');
const out = path.join(frontend, 'assets/vendor/three');
const src = path.join(here, 'node_modules/three');
try { await access(path.join(src, 'build/three.module.js')); } catch { console.error('Run "npm install" first (three@0.160.0 not found).'); process.exit(1); }
await mkdir(out, { recursive: true });
await cp(path.join(src, 'build/three.module.js'), path.join(out, 'three.module.js'));
let oc = await readFile(path.join(src, 'examples/jsm/controls/OrbitControls.js'), 'utf8');
oc = oc.replace(/from\s+['"]three['"]/g, "from './three.module.js'");
await writeFile(path.join(out, 'OrbitControls.js'), oc);
console.log('Vendored Three.js into', out);

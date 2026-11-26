// Production build with esbuild (Vite is not installable in this offline environment).
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';

const dev = process.argv.includes('--dev');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

const r = await build({
  entryPoints: { app: 'src/main.tsx' },
  bundle: true,
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  target: ['safari15', 'es2020'],
  charset: 'utf8', // keep Vietnamese/Chinese/Korean text as UTF-8 (smaller than \u escapes)
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  outdir: 'dist',
  define: { 'process.env.NODE_ENV': dev ? '"development"' : '"production"', global: 'globalThis', __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  logLevel: 'warning',
  metafile: true,
});

cpSync('public', 'dist', { recursive: true });
const digest = createHash('sha256');
for (const file of readdirSync('dist', { recursive: true }).sort()) {
  if (statSync('dist/' + file).isFile()) digest.update(file).update(readFileSync('dist/' + file));
}
const hash = digest.digest('hex').slice(0, 10);
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
for (const f of ['dist/index.html', 'dist/sw.js']) writeFileSync(f, readFileSync(f, 'utf8').replaceAll('__BUILD__', hash).replaceAll('__APP_VERSION__', version));

const size = (p) => statSync(p).size;
const files = readdirSync('dist', { recursive: true }).filter((f) => statSync('dist/' + f).isFile());
console.log(`build v${version} ${hash}: app.js ${(size('dist/app.js') / 1024).toFixed(0)} KB, app.css ${(size('dist/app.css') / 1024).toFixed(0)} KB, ${files.length} files`);
if (r.warnings.length) console.log(r.warnings.length, 'warnings');

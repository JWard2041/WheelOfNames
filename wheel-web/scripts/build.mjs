// Bundles src/ into one self-contained page, WheelOfNames.html.
//   node scripts/build.mjs           build once
//   node scripts/build.mjs --serve   build, serve on http://localhost:5173, rebuild on change
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'WheelOfNames.html');

async function bundle(entry) {
  const result = await build({
    entryPoints: [path.join(root, 'src', entry)],
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    charset: 'utf8',
    loader: { '.woff2': 'dataurl', '.mp3': 'dataurl', '.wav': 'dataurl' },
    logLevel: 'warning',
  });
  return result.outputFiles[0].text;
}

export async function buildPage() {
  const [html, js, css] = await Promise.all([
    readFile(path.join(root, 'src/index.html'), 'utf8'),
    bundle('main.js'),
    bundle('styles.css'),
  ]);
  const page = html
    .replace('<!-- build:css -->', () => `<style>${css.trim()}</style>`)
    .replace('<!-- build:js -->', () => `<script>${js.trim().replace(/<\/(script)/gi, '<\\/$1')}</script>`);
  await writeFile(outFile, page);
  console.log(`Built WheelOfNames.html (${Math.round(Buffer.byteLength(page) / 1024)} KB)`);
}

await buildPage();

if (process.argv.includes('--serve')) {
  const port = Number(process.env.PORT) || 5173;
  createServer(async (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(await readFile(outFile));
  }).listen(port, '127.0.0.1', () => console.log(`Open http://localhost:${port}`));
  let pending;
  watch(path.join(root, 'src'), { recursive: true }, () => {
    clearTimeout(pending);
    pending = setTimeout(() => buildPage().catch((err) => console.error(err.message)), 80);
  });
}

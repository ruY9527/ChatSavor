// Zero-dependency release packager for Chrome Web Store / Edge Add-ons.
// Usage: node scripts/pack-release.cjs [--dry-run]
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(extRoot, 'manifest.json'), 'utf8'));

if (manifest.version !== pkg.version) {
  console.error(`[pack-release] version mismatch: manifest(${manifest.version}) != package(${pkg.version})`);
  process.exit(1);
}

const EXCLUDE_DIRS = new Set(['node_modules', 'tests', 'scripts', 'dist', '.git']);
const EXCLUDE_FILES = new Set(['package.json', 'package-lock.json', '.gitignore', '.DS_Store']);

function collectFiles(dir, relPrefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || EXCLUDE_DIRS.has(entry.name)) continue;
      out.push(...collectFiles(path.join(dir, entry.name), relPrefix ? `${relPrefix}/${entry.name}` : entry.name));
    } else if (entry.isFile()) {
      if (entry.name.startsWith('.') || EXCLUDE_FILES.has(entry.name) || entry.name.endsWith('.pem') || entry.name.endsWith('.crx')) continue;
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      out.push({ name: rel, fullPath: path.join(dir, entry.name) });
    }
  }
  return out;
}

// Reuse the extension's own zero-dependency UTF-8 ZIP packer (src/lib/zip.js).
const zipSource = fs.readFileSync(path.join(extRoot, 'src/lib/zip.js'), 'utf8');
const sandbox = { Blob: globalThis.Blob, TextEncoder: globalThis.TextEncoder, Uint8Array, DataView, ArrayBuffer };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.runInNewContext(zipSource, sandbox);
const zipApi = sandbox.ChatSavorZip;

const files = collectFiles(extRoot);
const entries = files.map(f => ({ name: f.name, data: new Uint8Array(fs.readFileSync(f.fullPath)) }));
const zipBytes = zipApi.packBytes(entries);

const dryRun = process.argv.includes('--dry-run');
const outDir = path.join(extRoot, 'dist');
const outFile = path.join(outDir, `ChatSavor-v${pkg.version}.zip`);

if (!dryRun) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outFile, Buffer.from(zipBytes));
}

console.log(`[pack-release] ${dryRun ? 'dry-run' : 'created'} ${path.basename(outFile)} (${files.length} files, ${(zipBytes.length / 1024).toFixed(1)} KB)`);

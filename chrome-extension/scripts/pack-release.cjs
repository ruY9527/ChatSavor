// Zero-dependency release packager for Chrome Web Store / Edge Add-ons / Firefox AMO.
// Usage: node scripts/pack-release.cjs [--dry-run] [--target=chrome|edge|firefox|all]
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8'));
const baseManifest = JSON.parse(fs.readFileSync(path.join(extRoot, 'manifest.json'), 'utf8'));

if (baseManifest.version !== pkg.version) {
  console.error(`[pack-release] version mismatch: manifest(${baseManifest.version}) != package(${pkg.version})`);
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

function patchManifestForTarget(sourceManifest, target) {
  const m = JSON.parse(JSON.stringify(sourceManifest));
  if (target === 'firefox') {
    // Firefox MV3 uses background.scripts instead of service_worker, and sidebar_action instead of side_panel.
    const sw = m.background && m.background.service_worker;
    if (sw) {
      m.background = { scripts: [sw] };
    }
    if (Array.isArray(m.permissions)) {
      m.permissions = m.permissions.filter((p) => p !== 'sidePanel');
    }
    if (m.side_panel && m.side_panel.default_path) {
      m.sidebar_action = {
        default_title: m.name || 'ChatSavor',
        default_panel: m.side_panel.default_path,
        default_icon: m.action && m.action.default_icon ? m.action.default_icon : m.icons
      };
      delete m.side_panel;
    }
    m.browser_specific_settings = {
      gecko: {
        id: 'chatsavor@ruy9527.github.io',
        strict_min_version: '121.0'
      }
    };
  }
  return m;
}

function parseTargets(argv) {
  const arg = argv.find((a) => a.startsWith('--target='));
  if (!arg) return ['chrome'];
  const val = arg.slice('--target='.length).trim().toLowerCase();
  if (val === 'all') return ['chrome', 'edge', 'firefox'];
  if (val === 'chrome' || val === 'edge' || val === 'firefox') return [val];
  console.error(`[pack-release] unknown target "${val}". Expected chrome | edge | firefox | all.`);
  process.exit(1);
}

// Reuse the extension's own zero-dependency UTF-8 ZIP packer (src/lib/zip.js).
const zipSource = fs.readFileSync(path.join(extRoot, 'src/lib/zip.js'), 'utf8');
const sandbox = { Blob: globalThis.Blob, TextEncoder: globalThis.TextEncoder, Uint8Array, DataView, ArrayBuffer };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.runInNewContext(zipSource, sandbox);
const zipApi = sandbox.ChatSavorZip;

const files = collectFiles(extRoot);
const dryRun = process.argv.includes('--dry-run');
const targets = parseTargets(process.argv);
const outDir = path.join(extRoot, 'dist');

for (const target of targets) {
  const patchedManifest = patchManifestForTarget(baseManifest, target);
  const manifestBytes = new Uint8Array(Buffer.from(JSON.stringify(patchedManifest, null, 2) + '\n', 'utf8'));
  const entries = files.map((f) => {
    if (f.name === 'manifest.json') {
      return { name: f.name, data: manifestBytes };
    }
    return { name: f.name, data: new Uint8Array(fs.readFileSync(f.fullPath)) };
  });
  const zipBytes = zipApi.packBytes(entries);

  const fileName = targets.length === 1 && target === 'chrome'
    ? `ChatSavor-v${pkg.version}.zip`
    : `ChatSavor-v${pkg.version}-${target}.zip`;
  const outFile = path.join(outDir, fileName);

  if (!dryRun) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(outFile, Buffer.from(zipBytes));
  }
  console.log(`[pack-release] ${dryRun ? 'dry-run' : 'created'} ${fileName} (${files.length} files, ${(zipBytes.length / 1024).toFixed(1)} KB)`);
}

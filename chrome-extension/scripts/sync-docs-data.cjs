// Single source of truth:
// 1. docs/data/*.json -> docs/data/bundle.js (offline file:// safe, zero CORS)
// 2. chrome-extension/src/config/lazy-modules.json <-> lazy-loader.js & background.js parity check
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const dataDir = path.join(repoRoot, 'docs/data');
const bundlePath = path.join(dataDir, 'bundle.js');
const lazyConfigPath = path.join(extRoot, 'src/config/lazy-modules.json');
const lazyLoaderPath = path.join(extRoot, 'src/lib/lazy-loader.js');
const backgroundPath = path.join(extRoot, 'src/background.js');

const checkOnly = process.argv.includes('--check');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function buildBundleSource() {
  const i18n = readJson(path.join(dataDir, 'i18n.json'));
  const formatMeta = readJson(path.join(dataDir, 'format-meta.json'));
  const samples = readJson(path.join(dataDir, 'samples.json'));
  const changelog = readJson(path.join(dataDir, 'changelog.json'));
  const payload = {
    I18N: i18n,
    FORMAT_META: formatMeta,
    DECK_SLIDES: samples.deckSlides,
    Q_STYLES: samples.qStyles,
    FM_SAMPLES: samples.fmSamples,
    CHANGELOG_DATA: changelog,
  };
  return (
    '/* Auto-generated from docs/data/*.json by chrome-extension/scripts/sync-docs-data.cjs */\n' +
    '/* Do not edit directly — edit the JSON files under docs/data/ and re-run npm --prefix chrome-extension run sync:docs-data */\n' +
    'window.ChatSavorDocsData = ' + JSON.stringify(payload, null, 2) + ';\n'
  );
}

function extractObjectLiteral(source, anchor) {
  const start = source.indexOf(anchor);
  if (start === -1) return null;
  let i = source.indexOf('{', start);
  if (i === -1) return null;
  let depth = 0;
  let inStr = null;
  let esc = false;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'") { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return vm.runInNewContext('(' + source.slice(i, j + 1) + ')');
    }
  }
  return null;
}

function checkLazyModulesParity() {
  const diffs = [];
  if (!fs.existsSync(lazyConfigPath)) {
    diffs.push('missing src/config/lazy-modules.json');
    return diffs;
  }
  const config = readJson(lazyConfigPath);
  const lazyRaw = fs.readFileSync(lazyLoaderPath, 'utf8');
  const loaderMap = extractObjectLiteral(lazyRaw, 'var MODULE_MAP = ');
  if (!loaderMap) {
    diffs.push('could not parse MODULE_MAP in src/lib/lazy-loader.js');
  } else if (JSON.stringify(loaderMap) !== JSON.stringify(config)) {
    diffs.push('src/lib/lazy-loader.js MODULE_MAP differs from src/config/lazy-modules.json');
  }

  const expectedFiles = new Set();
  Object.keys(config).forEach((k) => {
    const entry = config[k];
    if (entry && Array.isArray(entry.files)) {
      entry.files.forEach((f) => expectedFiles.add(f));
    }
  });

  const bgRaw = fs.readFileSync(backgroundPath, 'utf8');
  const bgAnchor = bgRaw.indexOf("if (message.type === 'CHATSAVOR_INJECT_MODULES')");
  const bgAllowed = bgAnchor !== -1 ? extractObjectLiteral(bgRaw.slice(bgAnchor), 'var allowed = ') : null;
  if (!bgAllowed) {
    diffs.push('could not parse CHATSAVOR_INJECT_MODULES allowed map in src/background.js');
  } else {
    const bgFiles = Object.keys(bgAllowed).filter((f) => bgAllowed[f]);
    const bgSet = new Set(bgFiles);
    for (const f of expectedFiles) {
      if (!bgSet.has(f)) diffs.push(`background.js allowed map missing lazy module file: ${f}`);
    }
    for (const f of bgSet) {
      if (!expectedFiles.has(f)) diffs.push(`background.js allowed map has extra file not in lazy-modules.json: ${f}`);
    }
  }
  return diffs;
}

const nextBundle = buildBundleSource();
const diffs = [];

if (checkOnly) {
  if (!fs.existsSync(bundlePath)) {
    diffs.push('docs/data/bundle.js is missing');
  } else {
    const current = fs.readFileSync(bundlePath, 'utf8').replace(/\r\n/g, '\n');
    if (current !== nextBundle) {
      diffs.push('docs/data/bundle.js is out of sync with docs/data/*.json');
    }
  }
  diffs.push(...checkLazyModulesParity());
  if (diffs.length) {
    console.error('[sync-docs-data] mismatch:\n  ' + diffs.join('\n  '));
    process.exit(1);
  }
  console.log('[sync-docs-data] docs/data/bundle.js and lazy-modules.json are in sync');
  process.exit(0);
}

const prevBundle = fs.existsSync(bundlePath) ? fs.readFileSync(bundlePath, 'utf8').replace(/\r\n/g, '\n') : null;
let changed = false;
if (prevBundle !== nextBundle) {
  fs.writeFileSync(bundlePath, nextBundle, 'utf8');
  changed = true;
}
const lazyDiffs = checkLazyModulesParity();
if (lazyDiffs.length) {
  console.error('[sync-docs-data] lazy-modules parity error:\n  ' + lazyDiffs.join('\n  '));
  process.exit(1);
}
console.log(`[sync-docs-data] ${changed ? 'updated docs/data/bundle.js' : 'docs/data/bundle.js already up to date'}; lazy-modules.json in sync`);

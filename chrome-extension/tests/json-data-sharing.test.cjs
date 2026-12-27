const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const dataDir = path.join(repoRoot, 'docs/data');

test('JSON data: docs/data/*.json parse cleanly and contain expected sections', () => {
  const i18n = JSON.parse(fs.readFileSync(path.join(dataDir, 'i18n.json'), 'utf8'));
  const formatMeta = JSON.parse(fs.readFileSync(path.join(dataDir, 'format-meta.json'), 'utf8'));
  const samples = JSON.parse(fs.readFileSync(path.join(dataDir, 'samples.json'), 'utf8'));
  const changelog = JSON.parse(fs.readFileSync(path.join(dataDir, 'changelog.json'), 'utf8'));

  assert.ok(i18n.zh && i18n.en);
  assert.ok(i18n.zh['hero.badge'] && i18n.en['hero.badge']);
  assert.ok(formatMeta.md && formatMeta.docx && formatMeta.pdf);
  assert.ok(samples.deckSlides && samples.qStyles && samples.fmSamples);
  assert.ok(Array.isArray(changelog) && changelog.length >= 4);
  assert.ok(changelog[0].items.some((it) => it.latest === true));
});

test('JSON data: sync-docs-data --check confirms bundle.js and lazy-modules.json parity', () => {
  const out = execFileSync(process.execPath, [path.join(extRoot, 'scripts/sync-docs-data.cjs'), '--check'], {
    encoding: 'utf8',
  });
  assert.match(out, /in sync/);
});

test('JSON data: lazy-modules.json matches lazy-loader.js and background.js whitelist', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(extRoot, 'src/config/lazy-modules.json'), 'utf8'));
  const loaderCtx = {};
  vm.runInNewContext(fs.readFileSync(path.join(extRoot, 'src/lib/lazy-loader.js'), 'utf8'), loaderCtx);
  assert.deepEqual(JSON.parse(JSON.stringify(loaderCtx.ChatSavorLazyLoader.MODULE_MAP)), cfg);

  const bgRaw = fs.readFileSync(path.join(extRoot, 'src/background.js'), 'utf8');
  const expectedFiles = new Set();
  Object.values(cfg).forEach((entry) => entry.files.forEach((f) => expectedFiles.add(f)));
  for (const file of expectedFiles) {
    assert.ok(bgRaw.includes(`'${file}': true`), `background.js missing ${file}`);
  }
});

test('JSON data: docs/index.html loads data/bundle.js before app.js', () => {
  const html = fs.readFileSync(path.join(repoRoot, 'docs/index.html'), 'utf8');
  const bundleIdx = html.indexOf('<script src="./data/bundle.js"');
  const appIdx = html.indexOf('<script src="./app.js"');
  assert.ok(bundleIdx !== -1, 'missing bundle.js script tag');
  assert.ok(appIdx !== -1, 'missing app.js script tag');
  assert.ok(bundleIdx < appIdx, 'bundle.js must load before app.js');
});

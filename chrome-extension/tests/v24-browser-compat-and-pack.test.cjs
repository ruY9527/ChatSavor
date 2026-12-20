'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const extRoot = path.resolve(__dirname, '..');

function loadIntoSandbox(relPath, extra) {
  const code = fs.readFileSync(path.join(extRoot, relPath), 'utf8');
  const sandbox = Object.assign({
    console,
    URL,
    Blob,
    Uint8Array,
    DataView,
    ArrayBuffer,
    TextEncoder,
    setTimeout,
    clearTimeout
  }, extra || {});
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: relPath });
  return sandbox;
}

test('V24-COMPAT-1 detects browsers and reports accurate vault fallback', () => {
  const ctx = loadIntoSandbox('src/lib/browser-compat.js');
  const compat = ctx.ChatSavorBrowserCompat;

  assert.equal(compat.detectBrowser('Mozilla/5.0 Firefox/126.0'), 'firefox');
  assert.equal(compat.detectBrowser('Mozilla/5.0 Chrome/126.0 Edg/126.0'), 'edge');
  assert.equal(compat.detectBrowser('Mozilla/5.0 Chrome/126.0 Safari/537.36'), 'chrome');

  const ffCaps = compat.getCapabilities({
    userAgent: 'Mozilla/5.0 Firefox/126.0',
    win: {},
    api: { runtime: {}, downloads: { download: () => {} }, sidebarAction: { open: () => Promise.resolve() } }
  });
  assert.equal(ffCaps.browser, 'firefox');
  assert.equal(ffCaps.fileSystemAccess, false);
  assert.equal(ffCaps.vaultFallback, 'downloads');
  assert.equal(ffCaps.sidebarAction, true);
  assert.match(compat.getVaultCapabilityHint(ffCaps), /降级/);

  const chromeCaps = compat.getCapabilities({
    userAgent: 'Mozilla/5.0 Chrome/126.0',
    win: { showDirectoryPicker: () => {} },
    api: { runtime: {}, sidePanel: { open: () => Promise.resolve() } }
  });
  assert.equal(chromeCaps.fileSystemAccess, true);
  assert.equal(chromeCaps.vaultFallback, 'native');
  assert.equal(chromeCaps.sidePanel, true);
});

test('V24-COMPAT-2 openSidePanel falls back from sidePanel to sidebarAction', async () => {
  const ctx = loadIntoSandbox('src/lib/browser-compat.js');
  const compat = ctx.ChatSavorBrowserCompat;

  let called = '';
  const r1 = await compat.openSidePanel(7, {
    runtime: {},
    sidePanel: { open: (opts) => { called = 'sp:' + opts.tabId; return Promise.resolve(); } }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(r1)), { ok: true, mode: 'sidePanel' });
  assert.equal(called, 'sp:7');

  const r2 = await compat.openSidePanel(7, {
    runtime: {},
    sidebarAction: { open: () => { called = 'sa'; return Promise.resolve(); } }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(r2)), { ok: true, mode: 'sidebarAction' });
  assert.equal(called, 'sa');

  const r3 = await compat.openSidePanel(7, { runtime: {} });
  assert.equal(r3.ok, false);
  assert.equal(r3.mode, 'unsupported');
});

test('V24-COMPAT-3 sanitizeRelativeDownloadPath strips traversal and illegal chars', () => {
  const ctx = loadIntoSandbox('src/lib/browser-compat.js');
  const compat = ctx.ChatSavorBrowserCompat;
  assert.equal(compat.sanitizeRelativeDownloadPath('../../etc/passwd'), 'etc/passwd');
  assert.equal(compat.sanitizeRelativeDownloadPath('notes\\a:b*c?.md'), 'notes/a_b_c_.md');
});

test('V24-LAZY-1 resolves only missing whitelisted modules and rejects unknown keys', async () => {
  const ctx = loadIntoSandbox('src/lib/lazy-loader.js', { ChatSavorDocx: {} });
  const loader = ctx.ChatSavorLazyLoader;

  assert.deepEqual(JSON.parse(JSON.stringify(loader.resolveFiles(['docx', 'unknown']))), []);
  assert.deepEqual(JSON.parse(JSON.stringify(loader.resolveFiles(['pptx']))), ['src/lib/zip.js', 'src/lib/pptx-builder.js']);

  let sent = null;
  const res = await loader.ensureLoaded(['pptx', 'evil'], (msg) => {
    sent = msg;
    return { ok: true };
  });
  assert.equal(res.ok, true);
  assert.equal(sent.type, 'CHATSAVOR_INJECT_MODULES');
  assert.deepEqual(JSON.parse(JSON.stringify(sent.files)), ['src/lib/zip.js', 'src/lib/pptx-builder.js']);
});

test('V24-PACK-1 multi-target packager supports chrome, edge and firefox dry-run', () => {
  const out = execFileSync(process.execPath, [path.join(extRoot, 'scripts/pack-release.cjs'), '--dry-run', '--target=all'], {
    cwd: extRoot,
    encoding: 'utf8'
  });
  assert.match(out, /ChatSavor-v[\d.]+-chrome\.zip/);
  assert.match(out, /ChatSavor-v[\d.]+-edge\.zip/);
  assert.match(out, /ChatSavor-v[\d.]+-firefox\.zip/);
});

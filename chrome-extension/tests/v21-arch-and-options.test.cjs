const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('V21-P1-1 prefs-store and export-runner are registered before core.js in manifest', () => {
  const scripts = manifest.content_scripts[0].js;
  const iPrefs = scripts.indexOf('src/content/prefs-store.js');
  const iRunner = scripts.indexOf('src/content/export-runner.js');
  const iCore = scripts.indexOf('src/content/core.js');
  assert.ok(iPrefs !== -1 && iRunner !== -1 && iCore !== -1);
  assert.ok(iPrefs < iCore, 'prefs-store must load before core');
  assert.ok(iRunner < iCore, 'export-runner must load before core');
});

test('V21-P1-2 ChatSavorPrefs syncs, persists and applies patches', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const store = { prefs: JSON.stringify({ frontmatter: true, quickAction: 'save-vault', lang: 'en' }) };
  dom.window.chrome = {
    storage: {
      local: {
        get(key, cb) { cb({ [key]: store[key] }); },
        set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
      },
      onChanged: { addListener() {} },
    },
  };
  dom.window.eval(fs.readFileSync(path.join(root, 'src/content/prefs-store.js'), 'utf8'));
  const prefs = dom.window.ChatSavorPrefs;
  assert.equal(prefs.get('frontmatter'), true);
  assert.equal(prefs.get('quickAction'), 'save-vault');
  assert.equal(prefs.get('lang'), 'en');
  prefs.persistPatch({ theme: 'dark', wideModal: true });
  assert.equal(prefs.get('theme'), 'dark');
  assert.equal(prefs.get('wideModal'), true);
  assert.equal(JSON.parse(store.prefs).theme, 'dark');
});

test('V21-P1-3 ChatSavorExportRunner renders singleFileHtml with escaped title', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root, 'src/content/export-runner.js'), 'utf8'));
  const html = dom.window.ChatSavorExportRunner.singleFileHtml('<p>Hello</p>', '<script>alert(1)</script>');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('<p>Hello</p>'));
});

test('V21-P1-4 options sidebar navigation, hash routing, template live preview and redact sandbox work', t => {
  const html = fs.readFileSync(path.join(root, 'src/options/options.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://chrome-extension.local/options.html#templates', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const store = {};
  dom.window.chrome = {
    storage: {
      local: {
        get(key, cb) { cb({ [key]: store[key] }); },
        set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
      },
    },
  };
  for (const s of ['src/lib/template-engine.js', 'src/lib/redactor.js', 'src/options/options.js']) {
    dom.window.eval(fs.readFileSync(path.join(root, s), 'utf8'));
  }
  const doc = dom.window.document;
  // Hash #templates should activate templates panel
  assert.equal(doc.querySelector('[data-panel="templates"]').hidden, false);
  assert.equal(doc.querySelector('[data-panel="prefs"]').hidden, true);

  // Template live preview reacts to filenameTemplate and frontmatterStyle
  doc.getElementById('filenameTemplate').value = '{{platform}}/{{date}}_{{title}}';
  doc.getElementById('filenameTemplate').dispatchEvent(new dom.window.Event('input'));
  assert.match(doc.getElementById('templatePreviewFilename').textContent, /^ChatGPT\/2026-12-09_/);

  doc.getElementById('frontmatterStyle').value = 'logseq';
  doc.getElementById('frontmatterStyle').dispatchEvent(new dom.window.Event('change'));
  assert.match(doc.getElementById('templatePreviewFrontmatter').textContent, /title::/);

  // Clicking privacy tab reveals redaction sandbox and runs live redaction
  doc.querySelector('[data-tab="privacy"]').click();
  assert.equal(doc.querySelector('[data-panel="privacy"]').hidden, false);
  doc.getElementById('redactSandboxInput').value = 'mail: alice@example.com, key: sk-1234567890abcdef123456';
  doc.getElementById('redactSandboxInput').dispatchEvent(new dom.window.Event('input'));
  assert.ok(doc.getElementById('redactSandboxOutput').value.includes('[REDACTED_EMAIL]'));
  assert.ok(doc.getElementById('redactSandboxOutput').value.includes('[REDACTED_KEY]'));
  assert.match(doc.getElementById('redactSandboxCount').textContent, /命中 2 处/);

  // Saving quickAction and lang persists to prefs
  doc.getElementById('quickAction').value = 'save-vault';
  doc.getElementById('lang').value = 'en';
  doc.getElementById('save').click();
  const saved = JSON.parse(store.prefs);
  assert.equal(saved.quickAction, 'save-vault');
  assert.equal(saved.lang, 'en');
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('V34-NAMI-1 manifest registers nami (n.cn) adapter as the 20th platform module', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.ok(manifest.host_permissions.includes('https://n.cn/*'));
  assert.ok(manifest.content_scripts[0].matches.includes('https://n.cn/*'));
  assert.ok(manifest.content_scripts[0].js.includes('src/content/platforms/nami.js'));

  const platformFiles = fs.readdirSync(path.join(extRoot, 'src/content/platforms')).filter(f => f.endsWith('.js'));
  assert.equal(platformFiles.length, 20, 'should now have 20 dedicated platform adapters');
});

test('V34-ICON-1 extension and docs SVG logos match with new indigo-violet-cyan palette', () => {
  const extSvg = fs.readFileSync(path.join(extRoot, 'assets/icon.svg'), 'utf8');
  const docsSvg = fs.readFileSync(path.join(repoRoot, 'docs/assets/icon.svg'), 'utf8');
  assert.equal(extSvg, docsSvg);
  assert.match(extSvg, /#4F46E5/);
  assert.match(extSvg, /#7C3AED/);
  assert.match(extSvg, /#38BDF8/);
});

test('V34-SHARE-1 exportRuleAsPack produces a valid chatsavor-eco-pack JSON snippet', () => {
  const sandbox = { console, location: { hostname: 'chat.example.com' } };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/content/rule-picker.js'), sandbox, { filename: 'src/content/rule-picker.js' });
  vm.runInNewContext(read('src/lib/eco-pack.js'), sandbox, { filename: 'src/lib/eco-pack.js' });

  const exported = sandbox.ChatSavorRulePicker.exportRuleAsPack({
    hostPattern: 'chat.example.com',
    responseSelector: '.assistant-msg',
    userSelector: '.user-msg'
  });
  assert.equal(exported.ok, true);
  assert.match(exported.filename, /\.chatsavor\.json$/);
  const check = sandbox.ChatSavorEcoPack.validatePack(exported.json);
  assert.equal(check.ok, true);
  assert.equal(check.pack.siteRules[0].hostPattern, 'chat.example.com');

  assert.equal(sandbox.ChatSavorRulePicker.exportRuleAsPack({}).ok, false);
});

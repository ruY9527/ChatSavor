'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');

test('V25-UI-1 manifest keeps core libraries and lazy-loader registers v2.6/v2.7 exporters', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extRoot, 'manifest.json'), 'utf8'));
  const scripts = manifest.content_scripts[0].js;
  for (const required of [
    'src/lib/browser-compat.js',
    'src/lib/eco-pack.js',
    'src/lib/platform-health.js',
    'src/lib/dev-hub.js',
    'src/lib/lazy-loader.js'
  ]) {
    assert.ok(scripts.includes(required), `manifest missing core ${required}`);
  }
  const filename = path.join(extRoot, 'src/lib/lazy-loader.js');
  const sandbox = { console };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  const lazyFiles = sandbox.ChatSavorLazyLoader.getAllowedFiles();
  for (const required of [
    'src/lib/social-formatter.js',
    'src/lib/anki-builder.js',
    'src/lib/digest-report.js',
    'src/lib/docx-builder.js',
    'src/lib/pptx-builder.js',
    'src/lib/card-image.js'
  ]) {
    assert.ok(lazyFiles.includes(required), `lazy-loader missing ${required}`);
    assert.ok(!scripts.includes(required), `${required} must not be injected permanently`);
  }
});

test('V25-UI-2 core.js wires policyRules, dev-hub buttons and audit export', () => {
  const core = fs.readFileSync(path.join(extRoot, 'src/content/core.js'), 'utf8');
  assert.match(core, /policyRules:\s*policy/);
  assert.match(core, /导出变更 \.patch/);
  assert.match(core, /工程文档/);
  assert.match(core, /脱敏审计 \.md/);
  assert.match(core, /buildAuditSummary/);
});

test('V25-UI-3 popup loads platform-health.js and attaches report.health', () => {
  const html = fs.readFileSync(path.join(extRoot, 'src/popup/popup.html'), 'utf8');
  const ctrl = fs.readFileSync(path.join(extRoot, 'src/popup/controller.js'), 'utf8');
  assert.match(html, /platform-health\.js/);
  assert.match(ctrl, /report\.health\s*=\s*window\.ChatSavorPlatformHealth\.inspect/);
});

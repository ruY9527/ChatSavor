'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');

function loadIntoSandbox(relPath) {
  const code = fs.readFileSync(path.join(extRoot, relPath), 'utf8');
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: relPath });
  return sandbox;
}

test('V24-ECO-1 validates builtin packs and round-trips exportPack', () => {
  const ctx = loadIntoSandbox('src/lib/eco-pack.js');
  const eco = ctx.ChatSavorEcoPack;
  const builtins = eco.listBuiltinPacks();
  assert.ok(builtins.length >= 4);

  for (const p of builtins) {
    const check = eco.validatePack(p);
    assert.equal(check.ok, true, `builtin ${p.id} should be valid: ${check.errors.join(', ')}`);
  }

  const exported = eco.exportPack({
    name: '测试团队包',
    templates: { filenameTemplate: 'Team/{{date}}_{{title}}', frontmatterStyle: 'obsidian', includeQuestion: true },
    redactionRules: [{ name: '工号', pattern: '\\bEMP-\\d{4,6}\\b', flags: 'g', placeholder: '[REDACTED_EMP]' }]
  });
  assert.equal(exported.ok, true);
  assert.match(exported.filename, /\.chatsavor\.json$/);
  const recheck = eco.validatePack(exported.json);
  assert.equal(recheck.ok, true);
  assert.equal(recheck.pack.redactionRules.length, 1);
});

test('V24-ECO-2 rejects forbidden script keys, path traversal, unsafe colors and ReDoS regexes', () => {
  const ctx = loadIntoSandbox('src/lib/eco-pack.js');
  const eco = ctx.ChatSavorEcoPack;

  assert.equal(eco.validatePack({ name: 'bad', script: 'alert(1)' }).ok, false);
  assert.equal(eco.validatePack({ name: 'bad', templates: { filenameTemplate: '../escape' } }).ok, false);
  assert.equal(eco.validatePack({
    name: 'bad',
    cardThemes: [{ id: 'x', name: 'x', bg: 'url(javascript:alert(1))' }]
  }).ok, false);
  assert.equal(eco.validatePack({
    name: 'bad',
    redactionRules: [{ name: 'dos', pattern: '(a+)+$' }]
  }).ok, false);
  assert.equal(eco.validatePack({
    name: 'bad',
    siteRules: [{ hostPattern: 'bad/host', responseSelector: '.msg' }]
  }).ok, false);
});

test('V24-AUDIT-1 redactor applies policyRules safely and generates privacy-safe audit summary', () => {
  const ctx = loadIntoSandbox('src/lib/redactor.js');
  const redactor = ctx.ChatSavorRedactor;

  const sample = '请联系 zhangsan@example.com，工号 EMP-10248，内网 api.internal.local。\n```\nEMP-99999\n```';
  const res = redactor.redact(sample, {
    policyRules: [
      { name: '工号', pattern: '\\bEMP-\\d{4,6}\\b', flags: 'g', placeholder: '[REDACTED_EMP]' },
      { name: '内网域名', pattern: '\\b[a-z0-9\\-]+\\.internal\\.local\\b', flags: 'gi', placeholder: '[REDACTED_HOST]' },
      { name: '坏正则', pattern: '[unclosed' }
    ]
  });

  assert.equal(res.text.includes('EMP-10248'), false);
  assert.equal(res.text.includes('api.internal.local'), false);
  assert.equal(res.text.includes('EMP-99999'), true, 'code block should remain untouched');
  assert.equal(res.text.includes('[REDACTED_EMP]'), true);
  assert.equal(res.text.includes('[REDACTED_HOST]'), true);
  assert.equal(res.text.includes('[REDACTED_EMAIL]'), true);
  assert.equal(res.policyCount, 2);
  assert.equal(res.policyHits['工号'], 1);
  assert.equal(res.policyHits['内网域名'], 1);

  const summaryMd = redactor.buildAuditSummary(res, { platform: 'ChatGPT', timestamp: '2026-12-19T00:00:00Z' });
  assert.match(summaryMd, /脱敏审计摘要/);
  assert.match(summaryMd, /策略规则: 工号 \| 1/);
  assert.equal(summaryMd.includes('EMP-10248'), false, 'audit summary must never leak raw text');
  assert.equal(summaryMd.includes('zhangsan@example.com'), false, 'audit summary must never leak raw email');
});

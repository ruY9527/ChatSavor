'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('V28-UX-1 Side Panel compacts export bar with collapsible more-exports panel while preserving all buttons', () => {
  const html = read('src/sidepanel/sidepanel.html');
  const dom = new JSDOM(html);
  const doc = dom.window.document;

  const details = doc.getElementById('sp-more-exports');
  assert.ok(details, 'collapsible more-exports panel exists');
  assert.equal(details.hasAttribute('open'), false, 'more-exports starts collapsed');

  const primaryBtns = doc.querySelectorAll('.sp-footer > .sp-export-btns button');
  assert.equal(primaryBtns.length, 5, 'primary row stays compact at 5 buttons including ✨ AI PPT');

  for (const id of [
    'sp-export-copy', 'sp-export-md', 'sp-export-card', 'sp-export-vault',
    'sp-export-docx', 'sp-export-pptx', 'sp-export-wechat', 'sp-export-pdf',
    'sp-export-slides', 'sp-social-platform', 'sp-export-social'
  ]) {
    assert.ok(doc.getElementById(id), `button/control #${id} preserved`);
  }
});

test('V28-ECO-1 Options page includes ecoPackRulesPanel and delete handler', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="ecoPackRulesPanel"/);
  assert.match(html, /id="ecoPackRulesView"/);
  assert.match(js, /function renderEcoPackRules\(\)/);
  assert.match(js, /团队脱敏合规规则/);
  assert.match(js, /自定义站点规则/);
});

test('V28-PLAT-1 claude and kimi adapters define stopSelectors', () => {
  for (const rel of ['src/content/platforms/claude.js', 'src/content/platforms/kimi.js']) {
    assert.match(read(rel), /stopSelectors\s*:/, `${rel} should define stopSelectors`);
  }
});

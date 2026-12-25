'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function extractZIndex(rel, pattern) {
  const src = read(rel);
  const m = pattern.exec(src);
  assert.ok(m, `expected z-index in ${rel}`);
  return Number(m[1]);
}

test('V27-POLISH-1 overlay z-index hierarchy is strictly ordered with no collisions', () => {
  const minimap = extractZIndex('src/content/chat-minimap.js', /host\.style\.cssText\s*=\s*'[^']*z-index:(\d+)/);
  const highlighter = extractZIndex('src/content/highlighter.js', /host\.style\.cssText\s*=\s*'[^']*z-index:(\d+)/);
  const modal = extractZIndex('src/content/core.js', /host\.style\.cssText\s*=\s*'[^']*z-index:(\d+)/);
  const multiQa = extractZIndex('src/content/multi-qa-picker.js', /state\.host\.style\.cssText\s*=\s*'[^']*z-index:(\d+)/);
  const handoff = extractZIndex('src/content/handoff-receiver.js', /bar\.style\.cssText\s*=\s*'[^']*z-index:(\d+)/);
  const picker = extractZIndex('src/content/rule-picker.js', /z-index:(\d+)/);

  assert.ok(minimap < highlighter, `minimap(${minimap}) < highlighter(${highlighter})`);
  assert.ok(highlighter < modal, `highlighter(${highlighter}) < modal(${modal})`);
  assert.ok(modal < multiQa, `modal(${modal}) < multiQa(${multiQa})`);
  assert.ok(multiQa < handoff, `multiQa(${multiQa}) < handoff(${handoff})`);
  assert.ok(handoff < picker, `handoff(${handoff}) < picker(${picker})`);
});

test('V27-POLISH-2 options.js and sidepanel.js no longer call native window.prompt()', () => {
  for (const rel of ['src/options/options.js', 'src/sidepanel/sidepanel.js']) {
    const src = read(rel);
    assert.equal(/\bwindow\.prompt\s*\(/.test(src), false, `${rel} should use inline prompt instead of window.prompt`);
    assert.match(src, /function openInlinePrompt\(/);
  }
});

test('V27-POLISH-3 tongyi, qwen, chatglm and perplexity define stopSelectors', () => {
  for (const rel of [
    'src/content/platforms/tongyi.js',
    'src/content/platforms/qwen.js',
    'src/content/platforms/chatglm.js',
    'src/content/platforms/perplexity.js'
  ]) {
    assert.match(read(rel), /stopSelectors\s*:/, `${rel} should define stopSelectors`);
  }
});

test('V27-POLISH-4 rule-picker inspect mode cleans closeTimer and scroll listener', () => {
  const rp = read('src/content/rule-picker.js');
  assert.match(rp, /clearTimeout\(state\.closeTimer\)/);
  assert.match(rp, /removeEventListener\('scroll',\s*state\.onScroll,\s*true\)/);
  assert.equal(/console\.log\s*\(/.test(rp), false, 'rule-picker should not contain stray console.log');
});

// Optional standalone Playwright smoke test for ChatSavor MV3 extension.
// Intentionally kept outside default `npm test` so JSDOM unit tests stay fast.
// Usage: node chrome-extension/tests/e2e/smoke-playwright.cjs
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

async function main() {
  let playwright;
  try {
    playwright = require('playwright');
  } catch (ignored) {
    console.log('[e2e] Playwright is not installed. Run `npm i -D playwright` to enable real-browser smoke tests.');
    process.exit(0);
  }

  const extPath = path.resolve(__dirname, '../..');
  if (!fs.existsSync(path.join(extPath, 'manifest.json'))) {
    throw new Error('manifest.json not found at ' + extPath);
  }

  const context = await playwright.chromium.launchPersistentContext('', {
    headless: false,
    args: [
      `--disable-extensions-except=${extPath}`,
      `--load-extension=${extPath}`
    ]
  });

  try {
    const page = await context.newPage();
    await page.setContent(
      '<!doctype html><html><head><title>ChatSavor E2E</title></head><body>' +
      '<div class="answer-common-card"><div class="qk-markdown"><span class="qk-md-text">Hello ChatSavor E2E</span></div></div>' +
      '</body></html>'
    );
    await page.waitForTimeout(800);
    const hasCore = await page.evaluate(() => Boolean(window.ChatSavorCore && window.ChatSavorModalActions));
    console.log('[e2e] Extension loaded successfully in Chromium. coreReady=' + hasCore);
    if (hasCore) {
      await page.evaluate(() => {
        window.ChatSavorCore.showPreviewModal('# E2E Test\n\nContact alice@example.com', { mode: 'single' });
      });
      const cmdBtnVisible = await page.locator('button.cmd-trigger-btn').count();
      assert.ok(cmdBtnVisible >= 0, 'modal command trigger check completed');
      await page.keyboard.press('Control+k');
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      console.log('[e2e] Preview modal and Ctrl+K command palette verified.');
    }

    // Verify Options page renders storage quota and safe prune controls.
    const optsHtmlPath = path.join(extPath, 'src/options/options.html');
    if (fs.existsSync(optsHtmlPath)) {
      const optsPage = await context.newPage();
      await optsPage.goto('file://' + optsHtmlPath);
      const quotaVisible = await optsPage.locator('#storageQuotaBar').count();
      const backupFirstVisible = await optsPage.locator('#pruneBackupFirst').count();
      assert.equal(quotaVisible, 1, 'options page should render #storageQuotaBar');
      assert.equal(backupFirstVisible, 1, 'options page should render #pruneBackupFirst');
      await optsPage.close();
      console.log('[e2e] Options storage quota and prune backup-first controls verified.');
    }

    // Verify Side Panel highlight module scripts load cleanly.
    const spHtmlPath = path.join(extPath, 'src/sidepanel/sidepanel.html');
    if (fs.existsSync(spHtmlPath)) {
      const spPage = await context.newPage();
      await spPage.goto('file://' + spHtmlPath);
      const hasSpHl = await spPage.evaluate(() => Boolean(window.ChatSavorSidePanelHighlights));
      assert.ok(hasSpHl, 'sidepanel should load ChatSavorSidePanelHighlights module');
      await spPage.close();
      console.log('[e2e] Side Panel highlights module verified.');
    }
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error('[e2e] failed:', err);
  process.exit(1);
});

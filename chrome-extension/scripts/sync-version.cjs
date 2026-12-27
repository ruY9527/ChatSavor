// Single source of truth: package.json version -> manifest.json + bridge.js SCRIPT_VERSION.
// In --check mode, also validates README.md, USER_USE.md (and embed parity), and docs/index.html.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const repoRoot = path.resolve(root, '..');
const pkgPath = path.join(root, 'package.json');
const manifestPath = path.join(root, 'manifest.json');
const bridgePath = path.join(root, 'src/content/bridge.js');
const readmePath = path.join(repoRoot, 'README.md');
const userUsePath = path.join(repoRoot, 'USER_USE.md');
const docsHtmlPath = path.join(repoRoot, 'docs/index.html');
const docsI18nPath = path.join(repoRoot, 'docs/data/i18n.json');
const docsChangelogPath = path.join(repoRoot, 'docs/data/changelog.json');
const docsBundlePath = path.join(repoRoot, 'docs/data/bundle.js');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const version = pkg.version;
const checkOnly = process.argv.includes('--check');

const manifestRaw = fs.readFileSync(manifestPath, 'utf8');
const bridgeRaw = fs.readFileSync(bridgePath, 'utf8');
const manifestVersion = JSON.parse(manifestRaw).version;
const bridgeMatch = /var SCRIPT_VERSION\s*=\s*'([^']+)'/.exec(bridgeRaw);
const bridgeVersion = bridgeMatch ? bridgeMatch[1] : null;

if (checkOnly) {
  const diffs = [];
  if (manifestVersion !== version) diffs.push(`manifest.json: ${manifestVersion} != ${version}`);
  if (bridgeVersion !== version) diffs.push(`bridge.js SCRIPT_VERSION: ${bridgeVersion} != ${version}`);

  if (fs.existsSync(userUsePath) && fs.existsSync(readmePath)) {
    const userUseRaw = fs.readFileSync(userUsePath, 'utf8').replace(/\r\n/g, '\n').trim();
    const readmeRaw = fs.readFileSync(readmePath, 'utf8').replace(/\r\n/g, '\n');
    const headerMatch = /适用版本：v([0-9]+\.[0-9]+\.[0-9]+)/.exec(userUseRaw);
    if (!headerMatch || headerMatch[1] !== version) {
      diffs.push(`USER_USE.md version: ${headerMatch ? headerMatch[1] : 'missing'} != ${version}`);
    }
    const readmeVerMatch = /当前版本：\*\*v([0-9]+\.[0-9]+\.[0-9]+)\*\*/.exec(readmeRaw);
    if (!readmeVerMatch || readmeVerMatch[1] !== version) {
      diffs.push(`README.md version: ${readmeVerMatch ? readmeVerMatch[1] : 'missing'} != ${version}`);
    }
    const planReadmePath = path.join(repoRoot, 'plan/README.md');
    if (fs.existsSync(planReadmePath)) {
      const planReadmeRaw = fs.readFileSync(planReadmePath, 'utf8');
      if (!planReadmeRaw.includes(`v${version}`)) {
        diffs.push(`plan/README.md missing entry for v${version}`);
      }
    }
    const startTag = '<!-- USER_USE_EMBED_START -->';
    const endTag = '<!-- USER_USE_EMBED_END -->';
    const si = readmeRaw.indexOf(startTag);
    const ei = readmeRaw.indexOf(endTag);
    if (si !== -1 && ei !== -1 && ei > si) {
      const embedded = readmeRaw.slice(si + startTag.length, ei).trim();
      if (embedded !== userUseRaw) {
        diffs.push('README.md USER_USE embed block content mismatch');
      }
    }
  }
  if (fs.existsSync(docsHtmlPath)) {
    const docsRaw = fs.readFileSync(docsHtmlPath, 'utf8');
    const pillMatch = /class="version-pill">v([0-9]+\.[0-9]+\.[0-9]+)<\/span>/.exec(docsRaw);
    if (!pillMatch || pillMatch[1] !== version) {
      diffs.push(`docs/index.html version-pill: ${pillMatch ? pillMatch[1] : 'missing'} != ${version}`);
    }
    const heroHtmlMatch = /data-i18n="hero\.badge">v([0-9]+\.[0-9]+\.[0-9]+)/.exec(docsRaw);
    if (!heroHtmlMatch || heroHtmlMatch[1] !== version) {
      diffs.push(`docs/index.html hero.badge: ${heroHtmlMatch ? heroHtmlMatch[1] : 'missing'} != ${version}`);
    }
  }
  if (fs.existsSync(docsI18nPath)) {
    const i18nData = JSON.parse(fs.readFileSync(docsI18nPath, 'utf8'));
    for (const lang of ['zh', 'en']) {
      const badge = i18nData[lang] && i18nData[lang]['hero.badge'];
      const m = badge ? /^v([0-9]+\.[0-9]+\.[0-9]+)/.exec(badge) : null;
      if (!m || m[1] !== version) {
        diffs.push(`docs/data/i18n.json ${lang}.hero.badge: ${m ? m[1] : 'missing'} != ${version}`);
      }
    }
  }
  if (fs.existsSync(docsChangelogPath)) {
    const changelogData = JSON.parse(fs.readFileSync(docsChangelogPath, 'utf8'));
    const hasVer = changelogData.some((g) => Array.isArray(g.items) && g.items.some((it) => it.version === `v${version}`));
    if (!hasVer) {
      diffs.push(`docs/data/changelog.json missing entry for v${version}`);
    }
  }
  if (fs.existsSync(docsBundlePath) && fs.existsSync(docsChangelogPath)) {
    const bundleRaw = fs.readFileSync(docsBundlePath, 'utf8');
    if (!bundleRaw.includes(`"version": "v${version}"`)) {
      diffs.push(`docs/data/bundle.js out of sync (missing v${version}; run npm --prefix chrome-extension run sync:docs-data)`);
    }
  }

  if (diffs.length) {
    console.error('[sync-version] version mismatch:\n  ' + diffs.join('\n  '));
    process.exit(1);
  }
  console.log(`[sync-version] all versions aligned at ${version}`);
  process.exit(0);
}

let changed = false;
if (manifestVersion !== version) {
  const next = manifestRaw.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`);
  fs.writeFileSync(manifestPath, next);
  changed = true;
}
if (bridgeVersion !== version) {
  const next = bridgeRaw.replace(/(var SCRIPT_VERSION\s*=\s*')[^']+(')/, `$1${version}$2`);
  fs.writeFileSync(bridgePath, next);
  changed = true;
}
if (fs.existsSync(userUsePath) && fs.existsSync(readmePath)) {
  const userUseRaw = fs.readFileSync(userUsePath, 'utf8').replace(/\r\n/g, '\n').trim();
  const readmeRaw = fs.readFileSync(readmePath, 'utf8').replace(/\r\n/g, '\n');
  const startTag = '<!-- USER_USE_EMBED_START -->';
  const endTag = '<!-- USER_USE_EMBED_END -->';
  const si = readmeRaw.indexOf(startTag);
  const ei = readmeRaw.indexOf(endTag);
  if (si !== -1 && ei !== -1 && ei > si) {
    const nextReadme = readmeRaw.slice(0, si + startTag.length) + '\n' + userUseRaw + '\n' + readmeRaw.slice(ei);
    if (nextReadme !== readmeRaw) {
      fs.writeFileSync(readmePath, nextReadme);
      changed = true;
    }
  }
}
console.log(`[sync-version] ${changed ? 'updated version references and embedded guide' : 'already aligned'} at ${version}`);

'use strict';

// Legacy regression suites intentionally exercise the full pre-v2.7 sandbox.
// Production loads these files on demand; tests append the exact lazy-loader
// whitelist so their existing direct-global assertions remain just as strict.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');
let lazyFiles = null;

module.exports = function contentScriptsForFullSandbox(manifest) {
  const scripts = manifest.content_scripts[0].js.slice();
  if (!lazyFiles) {
    const filename = path.join(root, 'src/lib/lazy-loader.js');
    const sandbox = { console };
    sandbox.globalThis = sandbox;
    sandbox.window = sandbox;
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
    lazyFiles = sandbox.ChatSavorLazyLoader.getAllowedFiles();
  }
  const missing = lazyFiles.filter(file => !scripts.includes(file));
  const coreIndex = scripts.indexOf('src/content/core.js');
  scripts.splice(coreIndex === -1 ? scripts.length : coreIndex, 0, ...missing);
  return scripts;
};

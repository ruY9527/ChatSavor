// ChatSavor Options — eco-pack rule summary & local AI loopback validation helpers.
// Zero-build standalone module loaded before options.js.
(function (root) {
  'use strict';

  function isSafeLoopbackUrl(rawUrl) {
    try {
      var u = new URL(String(rawUrl || '').trim());
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      var host = u.hostname.toLowerCase();
      return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
    } catch (ignored) {
      return false;
    }
  }

  function summarizeEcoPackRules(pack) {
    var p = pack || {};
    var autoRules = Array.isArray(p.autoRules) ? p.autoRules.length : 0;
    var redactRules = Array.isArray(p.redactionPolicyRules) ? p.redactionPolicyRules.length : 0;
    var presets = Array.isArray(p.customPresets) ? p.customPresets.length : 0;
    var siteRules = Array.isArray(p.customSiteRules) ? p.customSiteRules.length : 0;
    return {
      autoRules: autoRules,
      redactRules: redactRules,
      presets: presets,
      siteRules: siteRules,
      total: autoRules + redactRules + presets + siteRules
    };
  }

  root.ChatSavorOptionsEcoAI = {
    isSafeLoopbackUrl: isSafeLoopbackUrl,
    summarizeEcoPackRules: summarizeEcoPackRules
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

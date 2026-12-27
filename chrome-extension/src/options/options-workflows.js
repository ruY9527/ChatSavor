// ChatSavor Options — custom workflow manipulation & basket flattening helpers.
// Zero-build standalone module loaded before options.js.
(function (root) {
  'use strict';

  function moveWorkflow(list, index, delta) {
    var arr = Array.isArray(list) ? list.slice() : [];
    var target = index + delta;
    if (index < 0 || index >= arr.length || target < 0 || target >= arr.length) return arr;
    var tmp = arr[target];
    arr[target] = arr[index];
    arr[index] = tmp;
    return arr;
  }

  function mergeIncomingWorkflows(currentList, incomingRaw, normalizeFn) {
    var current = Array.isArray(currentList) ? currentList.slice() : [];
    var incoming = Array.isArray(incomingRaw)
      ? incomingRaw
      : (Array.isArray(incomingRaw && incomingRaw.workflows) ? incomingRaw.workflows : []);
    var seen = Object.create(null);
    current.forEach(function (w) { if (w && w.id) seen[w.id] = true; });
    var added = 0;
    incoming.forEach(function (raw) {
      var norm = typeof normalizeFn === 'function'
        ? normalizeFn(raw)
        : (raw && raw.id && raw.name && Array.isArray(raw.steps) ? Object.assign({}, raw) : null);
      if (!norm || seen[norm.id]) return;
      norm.builtin = false;
      seen[norm.id] = true;
      current.push(norm);
      added += 1;
    });
    return { workflows: current, added: added };
  }

  function flattenBasketItems(rawStoreVal) {
    var parsed = rawStoreVal;
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch (ignored) { return []; }
    }
    var baskets = [];
    if (Array.isArray(parsed)) baskets = parsed;
    else if (parsed && Array.isArray(parsed.baskets)) baskets = parsed.baskets;
    var out = [];
    baskets.forEach(function (b) {
      if (!b || !Array.isArray(b.items)) return;
      b.items.forEach(function (item) { if (item) out.push(item); });
    });
    return out;
  }

  root.ChatSavorOptionsWorkflows = {
    moveWorkflow: moveWorkflow,
    mergeIncomingWorkflows: mergeIncomingWorkflows,
    flattenBasketItems: flattenBasketItems
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

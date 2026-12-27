// ChatSavor Preview Modal — X Thread split preview renderer.
// Zero-build standalone module loaded before core.js.
(function (root) {
  'use strict';

  function renderThreadPreview(threadPanel, items, deps) {
    if (!threadPanel) return;
    var d = deps || {};
    var makeBtn = d.makeBtn;
    var setBtnLabel = d.setBtnLabel || function (el, txt) { if (el) el.textContent = txt; };
    var copyPlainText = d.copyPlainText;
    var onStatus = d.onStatus || function () {};
    var listItems = Array.isArray(items) ? items : [];

    threadPanel.textContent = '';
    var head = document.createElement('div');
    head.className = 'cs-thread-head';
    var summary = document.createElement('strong');
    summary.textContent = 'X Thread · 共 ' + listItems.length + ' 条';
    head.appendChild(summary);

    if (typeof makeBtn === 'function') {
      var copyAll = makeBtn('复制全部', 'btn btn-format cs-thread-copy-all', function () {
        Promise.resolve(copyPlainText(listItems.map(function (item) { return item.text; }).join('\n\n---\n\n'))).then(function () {
          setBtnLabel(copyAll, '✓ 已复制');
          onStatus('✅ 已复制全部 ' + listItems.length + ' 条 Thread。');
          setTimeout(function () { setBtnLabel(copyAll, '复制全部'); }, 1500);
        }).catch(function (error) {
          onStatus('复制 Thread 失败：' + String(error && error.message || error));
        });
      });
      head.appendChild(copyAll);
      var closeThread = makeBtn('收起', 'btn btn-format cs-thread-close', function () {
        threadPanel.hidden = true;
      });
      head.appendChild(closeThread);
    }
    threadPanel.appendChild(head);

    var list = document.createElement('div');
    list.className = 'cs-thread-list';
    listItems.forEach(function (item, index) {
      var row = document.createElement('article');
      row.className = 'cs-thread-item' + (item.weight > 280 ? ' is-overweight' : '');
      row.dataset.index = String(index + 1);
      var meta = document.createElement('div');
      meta.className = 'cs-thread-meta';
      var number = document.createElement('span');
      number.textContent = '第 ' + (index + 1) + ' 条';
      meta.appendChild(number);
      var weight = document.createElement('span');
      weight.className = 'cs-thread-weight';
      weight.textContent = item.weight + '/280';
      if (item.weight > 280) weight.title = '代码块保持完整，超过 280 权重，请手动拆分后再发布';
      meta.appendChild(weight);
      if (typeof makeBtn === 'function') {
        var copyOne = makeBtn('复制', 'btn btn-format cs-thread-copy-one', function () {
          Promise.resolve(copyPlainText(item.text)).then(function () {
            setBtnLabel(copyOne, '✓ 已复制');
            onStatus('✅ 已复制第 ' + (index + 1) + ' 条 Thread。');
            setTimeout(function () { setBtnLabel(copyOne, '复制'); }, 1500);
          }).catch(function (error) {
            onStatus('复制 Thread 失败：' + String(error && error.message || error));
          });
        });
        meta.appendChild(copyOne);
      }
      row.appendChild(meta);
      var text = document.createElement('pre');
      text.textContent = item.text;
      row.appendChild(text);
      list.appendChild(row);
    });
    threadPanel.appendChild(list);
    threadPanel.hidden = false;
  }

  root.ChatSavorModalThread = {
    renderThreadPreview: renderThreadPreview
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

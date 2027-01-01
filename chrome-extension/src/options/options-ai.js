// ChatSavor v6.4.0 — Dedicated Options AI Model & API Config module.
// Completely decoupled from options.js. Manages independent Local AI & Cloud BYOK profiles.
// Exposed as globalThis.ChatSavorOptionsAi.
(function (root) {
  'use strict';

  var BYOK_PRESETS = {
    openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com', model: 'gpt-4o-mini' },
    deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
    qwen: { label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode', model: 'qwen-plus' },
    siliconflow: { label: 'SiliconFlow', baseUrl: 'https://api.siliconflow.cn', model: 'Qwen/Qwen2.5-7B-Instruct' },
    zhipu: { label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
    moonshot: { label: 'Kimi (Moonshot)', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
    openrouter: { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
    gemini: { label: 'Gemini 兼容', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
    custom: { label: '自定义端点', baseUrl: '', model: '' }
  };

  function resolveProfiles(cfg, aiApi) {
    var src = cfg && typeof cfg === 'object' ? cfg : (aiApi && aiApi.DEFAULT_CONFIG ? aiApi.DEFAULT_CONFIG : {});
    var local = src.local && typeof src.local === 'object'
      ? Object.assign({}, src.local)
      : {
        provider: (src.provider && src.provider !== 'byok') ? src.provider : 'ollama',
        baseUrl: (src.provider && src.provider !== 'byok') ? (src.baseUrl || 'http://127.0.0.1:11434') : 'http://127.0.0.1:11434',
        model: (src.provider && src.provider !== 'byok') ? (src.model || 'qwen2.5:7b') : 'qwen2.5:7b'
      };
    var byok = src.byok && typeof src.byok === 'object'
      ? Object.assign({}, src.byok)
      : {
        baseUrl: src.provider === 'byok' ? (src.baseUrl || 'https://api.openai.com') : 'https://api.openai.com',
        model: src.provider === 'byok' ? (src.model || 'gpt-4o-mini') : 'gpt-4o-mini',
        apiKey: src.apiKey || '',
        timeoutMs: Number(src.timeoutMs) || 25000,
        temperature: typeof src.temperature === 'number' ? src.temperature : 0.3
      };
    var activeMode = (src.activeMode === 'byok' || src.provider === 'byok') ? 'byok' : 'local';
    return { enabled: src.enabled === true, activeMode: activeMode, local: local, byok: byok };
  }

  function mount(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var prefs = ctx.prefs || {};
    var savePrefs = ctx.savePrefs || function () {};
    var aiApi = root.ChatSavorLocalAI || null;
    var ecoAiMod = root.ChatSavorOptionsEcoAI || null;

    var state = resolveProfiles(prefs.localAi, aiApi);

    function setAiStatus(text, isErr) {
      var el = $('localAiStatus');
      if (!el) return;
      el.textContent = text || '';
      el.style.color = isErr ? 'var(--cs-danger, #ef4444)' : 'var(--cs-muted)';
    }

    function syncProviderFields() {
      var pv = $('localAiProvider') ? $('localAiProvider').value : 'ollama';
      var isPrompt = pv === 'prompt-api';
      if ($('localAiBaseUrl')) $('localAiBaseUrl').disabled = isPrompt;
      if ($('localAiModel')) $('localAiModel').disabled = isPrompt;
    }

    function syncAiModeUi() {
      var isByok = state.activeMode === 'byok';
      if ($('aiPanelLocal')) $('aiPanelLocal').hidden = isByok;
      if ($('aiPanelByok')) $('aiPanelByok').hidden = !isByok;
      if ($('aiModeTabLocal')) {
        $('aiModeTabLocal').style.background = isByok ? 'transparent' : 'var(--cs-accent, #4f46e5)';
        $('aiModeTabLocal').style.color = isByok ? 'var(--cs-text)' : '#fff';
        $('aiModeTabLocal').setAttribute('aria-selected', String(!isByok));
      }
      if ($('aiModeTabByok')) {
        $('aiModeTabByok').style.background = isByok ? 'var(--cs-accent, #4f46e5)' : 'transparent';
        $('aiModeTabByok').style.color = isByok ? '#fff' : 'var(--cs-text)';
        $('aiModeTabByok').setAttribute('aria-selected', String(isByok));
      }
      if ($('aiActiveModeBadge')) {
        $('aiActiveModeBadge').textContent = isByok ? '当前模式：云端 API Key（BYOK）' : '当前模式：本机离线 AI';
      }
    }

    function readAiForm() {
      var curLocal = {
        provider: ($('localAiProvider') && $('localAiProvider').value) || 'ollama',
        baseUrl: ($('localAiBaseUrl') && $('localAiBaseUrl').value || '').trim() || 'http://127.0.0.1:11434',
        model: ($('localAiModel') && $('localAiModel').value || '').trim() || 'qwen2.5:7b'
      };
      var timeoutSec = Number($('byokTimeoutSec') && $('byokTimeoutSec').value);
      var tempVal = Number($('byokTemperature') && $('byokTemperature').value);
      var curByok = {
        baseUrl: ($('byokBaseUrl') && $('byokBaseUrl').value || '').trim() || 'https://api.openai.com',
        model: ($('byokModel') && $('byokModel').value || '').trim() || 'gpt-4o-mini',
        apiKey: ($('localAiApiKey') && $('localAiApiKey').value || '').trim(),
        timeoutMs: Number.isFinite(timeoutSec) && timeoutSec >= 5 ? Math.min(60, timeoutSec) * 1000 : 25000,
        temperature: Number.isFinite(tempVal) ? Math.max(0, Math.min(1.5, tempVal)) : 0.3
      };
      var isByok = state.activeMode === 'byok';
      return {
        enabled: Boolean($('localAiEnabled') && $('localAiEnabled').checked),
        activeMode: state.activeMode,
        provider: isByok ? 'byok' : curLocal.provider,
        baseUrl: isByok ? curByok.baseUrl : curLocal.baseUrl,
        model: isByok ? curByok.model : curLocal.model,
        apiKey: isByok ? curByok.apiKey : '',
        timeoutMs: isByok ? curByok.timeoutMs : 15000,
        temperature: isByok ? curByok.temperature : 0.2,
        local: curLocal,
        byok: curByok
      };
    }

    // Hydrate form inputs
    if ($('localAiEnabled')) $('localAiEnabled').checked = state.enabled;
    if ($('localAiProvider')) $('localAiProvider').value = state.local.provider || 'ollama';
    if ($('localAiBaseUrl')) $('localAiBaseUrl').value = state.local.baseUrl || 'http://127.0.0.1:11434';
    if ($('localAiModel')) $('localAiModel').value = state.local.model || 'qwen2.5:7b';
    if ($('byokBaseUrl')) $('byokBaseUrl').value = state.byok.baseUrl || 'https://api.openai.com';
    if ($('byokModel')) $('byokModel').value = state.byok.model || 'gpt-4o-mini';
    if ($('localAiApiKey')) $('localAiApiKey').value = state.byok.apiKey || '';
    if ($('byokTimeoutSec')) $('byokTimeoutSec').value = Math.round((Number(state.byok.timeoutMs) || 25000) / 1000);
    if ($('byokTemperature')) $('byokTemperature').value = typeof state.byok.temperature === 'number' ? state.byok.temperature : 0.3;

    syncProviderFields();
    syncAiModeUi();

    if ($('aiModeTabLocal')) $('aiModeTabLocal').addEventListener('click', function () { state.activeMode = 'local'; syncAiModeUi(); });
    if ($('aiModeTabByok')) $('aiModeTabByok').addEventListener('click', function () { state.activeMode = 'byok'; syncAiModeUi(); });

    if ($('localAiProvider')) {
      $('localAiProvider').addEventListener('change', function () {
        var pv = $('localAiProvider').value;
        if (pv === 'openai-compat' && $('localAiBaseUrl') && /11434/.test($('localAiBaseUrl').value)) {
          $('localAiBaseUrl').value = 'http://127.0.0.1:1234';
        } else if (pv === 'ollama' && $('localAiBaseUrl') && /1234/.test($('localAiBaseUrl').value)) {
          $('localAiBaseUrl').value = 'http://127.0.0.1:11434';
        }
        syncProviderFields();
      });
    }

    document.querySelectorAll('.ai-byok-preset').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-preset');
        var preset = BYOK_PRESETS[key];
        if (!preset) return;
        if (key === 'custom') {
          if ($('byokBaseUrl')) $('byokBaseUrl').focus();
          setAiStatus('自定义模式：请填写任意 OpenAI 兼容 HTTPS 地址（如 OneAPI / LiteLLM / vLLM）及模型名。', false);
          return;
        }
        if ($('byokBaseUrl')) $('byokBaseUrl').value = preset.baseUrl;
        if ($('byokModel')) $('byokModel').value = preset.model;
        setAiStatus('已填充 ' + preset.label + ' 预设，请输入 API Key 后保存。', false);
      });
    });

    if ($('toggleByokKeyVis') && $('localAiApiKey')) {
      $('toggleByokKeyVis').addEventListener('click', function () {
        var inp = $('localAiApiKey');
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        $('toggleByokKeyVis').textContent = show ? '隐藏' : '显示';
      });
    }

    if ($('clearByokKeyBtn') && $('localAiApiKey')) {
      $('clearByokKeyBtn').addEventListener('click', function () {
        $('localAiApiKey').value = '';
        setAiStatus('已清空 API Key 输入框，点击「保存 AI 配置」生效。', false);
      });
    }

    if ($('saveLocalAi')) {
      $('saveLocalAi').addEventListener('click', function () {
        var next = readAiForm();
        var isLoopbackOk = ecoAiMod && typeof ecoAiMod.isSafeLoopbackUrl === 'function'
          ? ecoAiMod.isSafeLoopbackUrl(next.baseUrl)
          : (aiApi ? aiApi.isAllowedEndpoint(next.baseUrl) : true);
        if (next.activeMode === 'byok') {
          if (!aiApi || !aiApi.isAllowedByokEndpoint(next.byok.baseUrl)) {
            setAiStatus('BYOK 安全限制：云端端点必须使用 HTTPS（本机回环可用 HTTP）。', true);
            return;
          }
          if (next.enabled && !next.byok.apiKey) {
            setAiStatus('启用 BYOK 模式请填写 API Key。', true);
            return;
          }
        } else if (next.local.provider !== 'prompt-api' && !isLoopbackOk) {
          setAiStatus('安全限制：本机模式仅允许回环地址（127.0.0.1 / localhost / [::1]）。', true);
          return;
        }
        prefs.localAi = next;
        savePrefs(function () {
          var modeLabel = next.activeMode === 'byok' ? '云端 BYOK API' : '本机离线 AI';
          setAiStatus(next.enabled ? ('已保存并启用「' + modeLabel + '」配置（两套配置独立保存）。') : '已保存两套配置（当前保持关闭，零网络请求）。', false);
        });
      });
    }

    if ($('testLocalAi')) {
      $('testLocalAi').addEventListener('click', function () {
        if (!aiApi) { setAiStatus('AI 模块未加载。', true); return; }
        var next = readAiForm();
        setAiStatus(next.activeMode === 'byok' ? '正在测试云端 BYOK 端点…' : '正在测试本机连接…', false);
        aiApi.testConnection(next).then(function (res) {
          var modelsBox = $('aiDetectedModels');
          if (res && res.ok) {
            var list = Array.isArray(res.models) ? res.models : [];
            setAiStatus('连接成功！检测到 ' + list.length + ' 个可用模型。', false);
            if (modelsBox) {
              modelsBox.textContent = '';
              if (list.length) {
                modelsBox.hidden = false;
                var hint = document.createElement('span');
                hint.style.cssText = 'font-size:11.5px;color:var(--cs-muted);align-self:center;';
                hint.textContent = '点击快速选用模型：';
                modelsBox.appendChild(hint);
                list.slice(0, 8).forEach(function (modelId) {
                  var chip = document.createElement('button');
                  chip.type = 'button';
                  chip.className = 'btn secondary';
                  chip.style.cssText = 'margin:0;padding:2px 8px;font-size:11.5px;';
                  chip.textContent = modelId;
                  chip.addEventListener('click', function () {
                    var target = next.activeMode === 'byok' ? $('byokModel') : $('localAiModel');
                    if (target) target.value = modelId;
                    setAiStatus('已选用模型：' + modelId + '，记得点击「保存 AI 配置」。', false);
                  });
                  modelsBox.appendChild(chip);
                });
              } else {
                modelsBox.hidden = true;
              }
            }
          } else {
            if (modelsBox) modelsBox.hidden = true;
            setAiStatus('未连通（已安全降级）：' + ((res && res.error) || '请确认服务已启动或 Key 正确'), true);
          }
        });
      });
    }

    if ($('openAiPptxFromOptions')) {
      $('openAiPptxFromOptions').addEventListener('click', function () {
        var modal = root.ChatSavorAiPptxModal;
        if (!modal || typeof modal.open !== 'function') {
          setAiStatus('AI PPT 弹窗模块未加载。', true);
          return;
        }
        modal.open('', { aiConfig: readAiForm() });
      });
    }

    return { readAiForm: readAiForm, resolveProfiles: resolveProfiles };
  }

  root.ChatSavorOptionsAi = {
    BYOK_PRESETS: BYOK_PRESETS,
    resolveProfiles: resolveProfiles,
    mount: mount
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

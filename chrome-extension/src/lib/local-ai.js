// ChatSavor — Optional AI helper (STRICTLY OPT-IN, default disabled).
// Scheme A (local offline): Ollama (127.0.0.1:11434), LM Studio / OpenAI-compat local (127.0.0.1:1234),
// or Chrome built-in Prompt API (LanguageModel / ai.languageModel).
// Scheme B (BYOK cloud, opt-in): provider === 'byok' with HTTPS endpoint + user-supplied apiKey stored locally.
(function (root) {
  'use strict';

  var DEFAULT_CONFIG = {
    enabled: false,
    provider: 'ollama', // 'ollama' | 'openai-compat' | 'prompt-api' | 'byok'
    baseUrl: 'http://127.0.0.1:11434',
    model: 'qwen2.5:7b',
    apiKey: '',
    timeoutMs: 15000
  };

  function isAllowedEndpoint(urlStr) {
    if (!urlStr || typeof urlStr !== 'string') return false;
    var u;
    try {
      u = new URL(urlStr.trim());
    } catch (ignored) {
      return false;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    var host = (u.hostname || '').toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1';
  }

  function isAllowedByokEndpoint(urlStr) {
    if (!urlStr || typeof urlStr !== 'string') return false;
    var u;
    try {
      u = new URL(urlStr.trim());
    } catch (ignored) {
      return false;
    }
    if (u.protocol === 'https:') return true;
    // Allow plain HTTP only for loopback even in BYOK mode so keys are never sent over plaintext network.
    return u.protocol === 'http:' && isAllowedEndpoint(urlStr);
  }

  function normalizeConfig(input) {
    var src = input || {};
    var provider = (src.provider === 'openai-compat' || src.provider === 'prompt-api' || src.provider === 'byok') ? src.provider : 'ollama';
    var defaultUrl = provider === 'openai-compat' ? 'http://127.0.0.1:1234'
      : (provider === 'byok' ? 'https://api.openai.com' : 'http://127.0.0.1:11434');
    var defaultModel = provider === 'byok' ? 'gpt-4o-mini' : DEFAULT_CONFIG.model;
    return {
      enabled: src.enabled === true,
      provider: provider,
      baseUrl: String(src.baseUrl || defaultUrl).replace(/\/+$/, ''),
      model: String(src.model || defaultModel).trim(),
      apiKey: String(src.apiKey || '').trim(),
      temperature: typeof src.temperature === 'number' && Number.isFinite(src.temperature)
        ? Math.max(0, Math.min(1.5, src.temperature))
        : 0.3,
      timeoutMs: Math.max(1000, Math.min(60000, Number(src.timeoutMs) || DEFAULT_CONFIG.timeoutMs))
    };
  }

  function buildAuthHeaders(cfg) {
    var headers = { 'Content-Type': 'application/json' };
    if (cfg && cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;
    return headers;
  }

  function resolveChatCompletionsUrl(baseUrl) {
    var b = String(baseUrl || '').replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(b)) return b;
    if (/\/v1$/i.test(b)) return b + '/chat/completions';
    return b + '/v1/chat/completions';
  }

  function resolveModelsUrl(baseUrl) {
    var b = String(baseUrl || '').replace(/\/+$/, '');
    if (/\/models$/i.test(b)) return b;
    if (/\/v1$/i.test(b)) return b + '/models';
    return b + '/v1/models';
  }

  function safeFetch(url, init, timeoutMs, fetchImpl) {
    var fn = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fn) return Promise.reject(new Error('FETCH_UNAVAILABLE'));
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = null;
    var opts = Object.assign({}, init || {});
    if (controller) {
      opts.signal = controller.signal;
      timer = setTimeout(function () { controller.abort(); }, timeoutMs || 15000);
    }
    return Promise.resolve().then(function () {
      return fn(url, opts);
    }).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function chatCompletion(promptText, configInput, deps) {
    var cfg = normalizeConfig(configInput);
    var d = deps || {};
    if (!cfg.enabled) {
      return Promise.resolve({ ok: false, fallback: true, error: 'LOCAL_AI_DISABLED' });
    }

    if (cfg.provider === 'prompt-api') {
      var api = root.LanguageModel || (root.ai && root.ai.languageModel) || null;
      if (!api || typeof api.create !== 'function') {
        return Promise.resolve({ ok: false, fallback: true, error: 'PROMPT_API_UNAVAILABLE' });
      }
      return Promise.resolve().then(function () {
        return api.create();
      }).then(function (session) {
        return Promise.resolve(session.prompt(promptText)).then(function (text) {
          if (session && typeof session.destroy === 'function') session.destroy();
          return { ok: true, text: String(text || '').trim(), provider: 'prompt-api' };
        });
      }).catch(function (err) {
        return { ok: false, fallback: true, error: String(err && err.message || err) };
      });
    }

    if (cfg.provider === 'byok') {
      if (!isAllowedByokEndpoint(cfg.baseUrl)) {
        return Promise.resolve({ ok: false, fallback: true, error: 'BYOK_ENDPOINT_REQUIRES_HTTPS' });
      }
      if (!cfg.apiKey) {
        return Promise.resolve({ ok: false, fallback: true, error: 'API_KEY_REQUIRED' });
      }
      var temp = typeof cfg.temperature === 'number' && Number.isFinite(cfg.temperature)
        ? Math.max(0, Math.min(1.5, cfg.temperature))
        : 0.3;
      return safeFetch(resolveChatCompletionsUrl(cfg.baseUrl), {
        method: 'POST',
        headers: buildAuthHeaders(cfg),
        body: JSON.stringify({
          model: cfg.model,
          messages: [{ role: 'user', content: promptText }],
          temperature: temp
        })
      }, Math.max(cfg.timeoutMs, 25000), d.fetch).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP_' + (res ? res.status : 0));
        return res.json();
      }).then(function (data) {
        var text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        return { ok: true, text: String(text || '').trim(), provider: 'byok', model: cfg.model };
      }).catch(function (err) {
        return { ok: false, fallback: true, error: String(err && err.message || err) };
      });
    }

    if (!isAllowedEndpoint(cfg.baseUrl)) {
      return Promise.resolve({ ok: false, fallback: true, error: 'ENDPOINT_NOT_LOCAL' });
    }

    if (cfg.provider === 'openai-compat') {
      return safeFetch(resolveChatCompletionsUrl(cfg.baseUrl), {
        method: 'POST',
        headers: buildAuthHeaders(cfg),
        body: JSON.stringify({
          model: cfg.model,
          messages: [{ role: 'user', content: promptText }],
          temperature: 0.2
        })
      }, cfg.timeoutMs, d.fetch).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP_' + (res ? res.status : 0));
        return res.json();
      }).then(function (data) {
        var text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        return { ok: true, text: String(text || '').trim(), provider: 'openai-compat', model: cfg.model };
      }).catch(function (err) {
        return { ok: false, fallback: true, error: String(err && err.message || err) };
      });
    }

    // Default: Ollama
    return safeFetch(cfg.baseUrl + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: cfg.model,
        stream: false,
        messages: [{ role: 'user', content: promptText }]
      })
    }, cfg.timeoutMs, d.fetch).then(function (res) {
      if (!res || !res.ok) throw new Error('HTTP_' + (res ? res.status : 0));
      return res.json();
    }).then(function (data) {
      var text = data && data.message && data.message.content;
      return { ok: true, text: String(text || '').trim(), provider: 'ollama', model: cfg.model };
    }).catch(function (err) {
      return { ok: false, fallback: true, error: String(err && err.message || err) };
    });
  }

  function testConnection(configInput, deps) {
    var cfg = normalizeConfig(configInput);
    var d = deps || {};
    if (cfg.provider === 'prompt-api') {
      var available = Boolean(root.LanguageModel || (root.ai && root.ai.languageModel));
      return Promise.resolve(available
        ? { ok: true, provider: 'prompt-api', models: ['gemini-nano'] }
        : { ok: false, fallback: true, error: 'PROMPT_API_UNAVAILABLE' });
    }
    if (cfg.provider === 'byok') {
      if (!isAllowedByokEndpoint(cfg.baseUrl)) {
        return Promise.resolve({ ok: false, fallback: true, error: 'BYOK_ENDPOINT_REQUIRES_HTTPS' });
      }
      if (!cfg.apiKey) {
        return Promise.resolve({ ok: false, fallback: true, error: 'API_KEY_REQUIRED' });
      }
      return safeFetch(resolveModelsUrl(cfg.baseUrl), {
        method: 'GET',
        headers: buildAuthHeaders(cfg)
      }, Math.min(cfg.timeoutMs, 8000), d.fetch).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP_' + (res ? res.status : 0));
        return res.json();
      }).then(function (data) {
        var models = [];
        if (Array.isArray(data && data.models)) models = data.models.map(function (m) { return m.name || m.id; }).filter(Boolean);
        else if (Array.isArray(data && data.data)) models = data.data.map(function (m) { return m.id; }).filter(Boolean);
        return { ok: true, provider: 'byok', models: models };
      }).catch(function (err) {
        return { ok: false, fallback: true, error: String(err && err.message || err) };
      });
    }
    if (!isAllowedEndpoint(cfg.baseUrl)) {
      return Promise.resolve({ ok: false, fallback: true, error: 'ENDPOINT_NOT_LOCAL' });
    }
    var endpoint = cfg.provider === 'openai-compat' ? resolveModelsUrl(cfg.baseUrl) : (cfg.baseUrl + '/api/tags');
    return safeFetch(endpoint, { method: 'GET', headers: buildAuthHeaders(cfg) }, Math.min(cfg.timeoutMs, 5000), d.fetch).then(function (res) {
      if (!res || !res.ok) throw new Error('HTTP_' + (res ? res.status : 0));
      return res.json();
    }).then(function (data) {
      var models = [];
      if (Array.isArray(data && data.models)) models = data.models.map(function (m) { return m.name || m.id; }).filter(Boolean);
      else if (Array.isArray(data && data.data)) models = data.data.map(function (m) { return m.id; }).filter(Boolean);
      return { ok: true, provider: cfg.provider, models: models };
    }).catch(function (err) {
      return { ok: false, fallback: true, error: String(err && err.message || err) };
    });
  }

  function trimPromptSource(markdown, maxChars) {
    return String(markdown || '').trim().slice(0, maxChars || 4000);
  }

  function suggestTitle(markdown, config, deps) {
    var prompt = '请为以下 AI 对话生成一个简洁准确的中文标题（不超过 18 个字，不要引号，不要句号）：\n\n' + trimPromptSource(markdown, 2500);
    return chatCompletion(prompt, config, deps).then(function (res) {
      if (!res.ok) return res;
      var title = res.text.split('\n')[0].replace(/^["'「『\s]+|["'」』。.\s]+$/g, '').trim().slice(0, 40);
      return { ok: true, title: title, ai_generated: true };
    });
  }

  function summarizeAndTag(markdown, config, deps) {
    var prompt = '请基于以下内容输出 JSON：{"summary":"不超过3句话的摘要","tags":["标签1","标签2"]}（最多5个标签，只输出JSON）：\n\n' + trimPromptSource(markdown, 3500);
    return chatCompletion(prompt, config, deps).then(function (res) {
      if (!res.ok) return res;
      try {
        var jsonText = res.text.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
        var parsed = JSON.parse(jsonText);
        return {
          ok: true,
          summary: String(parsed.summary || '').trim(),
          tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).filter(Boolean).slice(0, 5) : [],
          ai_generated: true
        };
      } catch (ignored) {
        return { ok: true, summary: res.text.slice(0, 300), tags: [], ai_generated: true };
      }
    });
  }

  function extractActionItems(markdown, config, deps) {
    var prompt = '请提炼以下内容的 TL;DR（1句话）与可执行待办清单（Markdown `- [ ]` 列表）：\n\n' + trimPromptSource(markdown, 3500);
    return chatCompletion(prompt, config, deps).then(function (res) {
      if (!res.ok) return res;
      return { ok: true, markdown: res.text, ai_generated: true };
    });
  }

  function judgeCompare(items, config, deps) {
    var summary = (items || []).map(function (it, idx) {
      return '### 模型 ' + (idx + 1) + ' (' + ((it && it.platform) || 'AI') + ')\n' + trimPromptSource(it && (it.markdown || it.content) || '', 1200);
    }).join('\n\n');
    var prompt = '请对比以下多个 AI 模型的回答，输出简洁的共识点、分歧点与推荐选择：\n\n' + summary;
    return chatCompletion(prompt, config, deps).then(function (res) {
      if (!res.ok) return res;
      return { ok: true, markdown: res.text, ai_generated: true };
    });
  }

  root.ChatSavorLocalAI = {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    isAllowedEndpoint: isAllowedEndpoint,
    isAllowedByokEndpoint: isAllowedByokEndpoint,
    normalizeConfig: normalizeConfig,
    resolveChatCompletionsUrl: resolveChatCompletionsUrl,
    testConnection: testConnection,
    chatCompletion: chatCompletion,
    suggestTitle: suggestTitle,
    summarizeAndTag: summarizeAndTag,
    extractActionItems: extractActionItems,
    judgeCompare: judgeCompare
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ===========================================================================
   FableForge — AI Architect (BYOK)
   Calls an OpenAI-compatible /chat/completions endpoint directly from the
   browser. System prompt = the skill file (fetched at runtime). Streaming
   when available; graceful errors (401/429/refusal).
   =========================================================================== */
'use strict';

const Chat = (() => {
  let dom = {};
  const conv = []; // {role, content}
  let busy = false;
  let freeModels = [];
  let allModels = [];

  function init() {
    dom = {
      provider: $('#providerSel'),
      baseField: $('#baseUrlField'),
      baseInput: $('#baseUrlInput'),
      modelSel: $('#modelSel'),
      modelInput: $('#modelInput'),
      modelHint: $('#modelHint'),
      key: $('#apiKeyInput'),
      keyStatus: $('#keyStatus'),
      saveKey: $('#saveKeyBtn'),
      clearKey: $('#clearKeyBtn'),
      scroll: $('#chatScroll'),
      empty: $('#chatEmpty'),
      input: $('#chatInput'),
      send: $('#chatSend'),
      clear: $('#chatClear'),
      modelTag: $('#chatModelTag'),
      useGuided: $('#useGuidedBtn'),
    };
    if (!dom.provider) return;

    // restore settings
    dom.provider.value = Settings.provider;
    dom.baseInput.value = Settings.baseUrl;
    syncProviderUI();
    refreshKeyStatus();

    dom.provider.addEventListener('change', () => {
      Settings.provider = dom.provider.value;
      syncProviderUI();
      populateModels();
    });
    dom.baseInput.addEventListener('input', () => { Settings.baseUrl = dom.baseInput.value.trim(); });
    dom.modelSel.addEventListener('change', () => { Settings.model = dom.modelSel.value; updateModelTag(); });
    dom.modelInput.addEventListener('input', () => { Settings.model = dom.modelInput.value.trim(); updateModelTag(); });

    dom.saveKey.addEventListener('click', () => {
      Settings.key = dom.key.value.trim();
      dom.key.value = '';
      refreshKeyStatus();
      showToast(Settings.key ? 'Key saved to this browser' : 'Key cleared');
    });
    dom.clearKey.addEventListener('click', () => {
      Settings.key = '';
      dom.key.value = '';
      refreshKeyStatus();
      showToast('Key cleared from this browser');
    });

    dom.send.addEventListener('click', send);
    dom.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
    dom.input.addEventListener('input', autoGrow);
    dom.clear.addEventListener('click', newChat);
    dom.useGuided.addEventListener('click', () => {
      const brief = Builder.answersAsBrief();
      dom.input.value = brief;
      autoGrow();
      dom.input.focus();
      showToast('Guided answers loaded into the message');
    });

    populateModels();
  }

  function autoGrow() {
    dom.input.style.height = 'auto';
    dom.input.style.height = Math.min(dom.input.scrollHeight, 160) + 'px';
  }

  function refreshKeyStatus() {
    const set = !!Settings.key;
    dom.keyStatus.textContent = set ? 'Key saved in this browser' : 'No key saved';
    dom.keyStatus.className = 'key-status ' + (set ? 'set' : 'unset');
  }

  function provider() { return FF.PROVIDERS[dom.provider.value]; }

  function syncProviderUI() {
    const p = dom.provider.value;
    dom.baseField.style.display = p === 'custom' ? 'block' : 'none';
    const usePicker = p === 'openrouter';
    dom.modelSel.style.display = usePicker ? 'block' : 'none';
    dom.modelInput.style.display = usePicker ? 'none' : 'block';
    dom.modelHint.textContent = FF.PROVIDERS[p].keyHint;
    updateModelTag();
  }

  function currentModel() {
    if (dom.provider.value === 'openrouter') return dom.modelSel.value || Settings.model;
    return dom.modelInput.value.trim() || Settings.model;
  }

  function updateModelTag() {
    const m = currentModel() || '—';
    dom.modelTag.textContent = `${provider().label} · ${m}`;
  }

  function baseUrl() {
    const p = dom.provider.value;
    if (p === 'custom') {
      let b = dom.baseInput.value.trim().replace(/\/+$/, '');
      return b;
    }
    return FF.PROVIDERS[p].base;
  }

  // ---- populate model picker ----
  async function populateModels() {
    const p = dom.provider.value;
    if (p === 'openrouter') {
      dom.modelSel.innerHTML = '<option>Loading free models…</option>';
      dom.modelSel.disabled = true;
      try {
        const res = await fetch(FF.PROVIDERS.openrouter.modelsUrl);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const list = Array.isArray(data.data) ? data.data : [];
        allModels = list;
        freeModels = list.filter((m) => typeof m.id === 'string' && m.id.endsWith(':free'));
        renderModelOptions();
      } catch (e) {
        // fallback known free models
        const fallback = [
          'deepseek/deepseek-r1:free',
          'deepseek/deepseek-chat-v3-0324:free',
          'meta-llama/llama-3.3-70b-instruct:free',
          'qwen/qwen-2.5-72b-instruct:free',
          'google/gemini-2.0-flash-exp:free',
        ];
        dom.modelSel.disabled = false;
        dom.modelSel.innerHTML = '';
        fallback.forEach((id) => dom.modelSel.appendChild(el('option', { value: id }, id)));
        dom.modelHint.textContent = 'Live model list unavailable — showing known free models.';
        pickDefaultModel(fallback);
      }
    } else {
      // ollama / custom: free-text model id
      dom.modelInput.value = Settings.model || (p === 'ollama' ? 'gpt-oss:20b' : '');
      updateModelTag();
    }
  }

  function renderModelOptions() {
    dom.modelSel.disabled = false;
    dom.modelSel.innerHTML = '';

    // free group first
    const sorted = freeModels.slice().sort((a, b) => a.id.localeCompare(b.id));
    const freeGroup = el('optgroup', { label: `Free models (${sorted.length})` });
    sorted.forEach((m) => freeGroup.appendChild(el('option', { value: m.id }, m.id.replace(':free', ' · free'))));
    dom.modelSel.appendChild(freeGroup);

    // full list selectable too
    const otherGroup = el('optgroup', { label: 'All models' });
    allModels.slice().sort((a, b) => a.id.localeCompare(b.id)).forEach((m) => {
      otherGroup.appendChild(el('option', { value: m.id }, m.id));
    });
    dom.modelSel.appendChild(otherGroup);

    dom.modelHint.textContent = `${freeModels.length} free models available · ${FF.PROVIDERS.openrouter.keyHint}`;
    pickDefaultModel(sorted.map((m) => m.id));
  }

  function pickDefaultModel(ids) {
    // prefer a strong free model: deepseek / qwen / llama family
    let pick = Settings.model && ids.includes(Settings.model) ? Settings.model : null;
    if (!pick) {
      const prefs = [/deepseek.*r1/i, /deepseek/i, /qwen.*72b/i, /qwen/i, /llama.*70b/i, /llama/i];
      for (const re of prefs) { const f = ids.find((id) => re.test(id)); if (f) { pick = f; break; } }
    }
    if (!pick && ids.length) pick = ids[0];
    if (pick) { dom.modelSel.value = pick; Settings.model = pick; }
    updateModelTag();
  }

  // ---- conversation rendering ----
  function showConversation() {
    dom.empty.style.display = conv.length ? 'none' : 'block';
  }

  function addMessage(role, content, opts = {}) {
    showConversation();
    const msg = el('div', { class: 'msg ' + role });
    const avatar = el('div', { class: 'msg-avatar' }, role === 'user' ? 'YOU' : 'F5');
    const bubble = el('div', { class: 'msg-bubble' + (opts.error ? ' msg-err' : '') });
    if (opts.typing) {
      bubble.innerHTML = '<div class="typing"><span></span><span></span><span></span></div>';
    } else if (role === 'assistant' && !opts.error) {
      bubble.innerHTML = '<div class="md">' + renderMarkdown(content) + '</div>';
    } else {
      bubble.appendChild(el('div', { class: 'md' }, content));
    }
    msg.appendChild(avatar);
    msg.appendChild(bubble);
    dom.scroll.appendChild(msg);
    dom.scroll.scrollTop = dom.scroll.scrollHeight;
    return { msg, bubble };
  }

  function newChat() {
    conv.length = 0;
    $$('.msg', dom.scroll).forEach((n) => n.remove());
    showConversation();
  }

  // ---- send ----
  async function send() {
    if (busy) return;
    const text = dom.input.value.trim();
    if (!text) return;
    if (!Settings.key && dom.provider.value !== 'custom') {
      showToast('Add and save an API key first', false);
      dom.key.focus();
      return;
    }
    const model = currentModel();
    if (!model) { showToast('Choose or enter a model id', false); return; }

    dom.input.value = '';
    autoGrow();
    addMessage('user', text);
    conv.push({ role: 'user', content: text });

    busy = true;
    dom.send.disabled = true;
    const { msg, bubble } = addMessage('assistant', '', { typing: true });

    try {
      const skill = await loadSkill();
      const messages = [{ role: 'system', content: skill }, ...conv];
      await streamCompletion(model, messages, bubble);
    } catch (err) {
      bubble.classList.add('msg-err');
      bubble.innerHTML = '<div class="md"></div>';
      $('.md', bubble).textContent = friendlyError(err);
    } finally {
      busy = false;
      dom.send.disabled = false;
      dom.scroll.scrollTop = dom.scroll.scrollHeight;
    }
  }

  function friendlyError(err) {
    const m = String(err && err.message || err);
    if (/401|unauthor/i.test(m)) return 'Authentication failed (401). Check that your API key is correct and saved for this provider.';
    if (/429|rate/i.test(m)) return 'Rate limited (429). Free models can be busy — wait a moment, or pick a different free model.';
    if (/refus/i.test(m)) return 'The model returned a refusal. Rephrase the task away from offensive-security or bio/chem lab methods; with a real harness this would fall back to Claude Opus 4.8.';
    if (/Failed to fetch|NetworkError|CORS/i.test(m)) return 'Could not reach the endpoint. Check the base URL and that the provider allows browser (CORS) requests.';
    return 'Error: ' + m;
  }

  async function streamCompletion(model, messages, bubble) {
    const url = baseUrl() + '/chat/completions';
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + (Settings.key || 'none'),
    };
    if (dom.provider.value === 'openrouter') {
      headers['HTTP-Referer'] = location.origin;
      headers['X-Title'] = 'FableForge';
    }
    const body = JSON.stringify({ model, messages, stream: true, temperature: 0.5 });

    let res;
    try {
      res = await fetch(url, { method: 'POST', headers, body });
    } catch (e) { throw new Error('Failed to fetch'); }

    if (!res.ok) {
      let detail = '';
      try { const j = await res.json(); detail = j.error?.message || JSON.stringify(j.error || j); } catch {}
      throw new Error(`${res.status} ${detail}`);
    }

    // stream parse (SSE). If body not streamable, fall back to full json.
    const ct = res.headers.get('content-type') || '';
    bubble.classList.remove('msg-err');
    bubble.innerHTML = '<div class="md"></div>';
    const md = $('.md', bubble);
    let acc = '';

    if (res.body && /text\/event-stream/.test(ct)) {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let refusal = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data:')) continue;
          const payload = t.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const json = JSON.parse(payload);
            const choice = json.choices && json.choices[0];
            if (choice?.finish_reason === 'refusal' || json?.stop_reason === 'refusal') refusal = true;
            const delta = choice?.delta?.content || '';
            if (delta) {
              acc += delta;
              md.innerHTML = renderMarkdown(acc);
              dom.scroll.scrollTop = dom.scroll.scrollHeight;
            }
          } catch {}
        }
      }
      if (refusal && !acc) throw new Error('refusal');
    } else {
      // non-streaming JSON
      const json = await res.json();
      const choice = json.choices && json.choices[0];
      if (choice?.finish_reason === 'refusal' || json?.stop_reason === 'refusal') throw new Error('refusal');
      acc = choice?.message?.content || '';
      md.innerHTML = renderMarkdown(acc);
    }

    if (!acc) { md.textContent = '(empty response)'; }
    conv.push({ role: 'assistant', content: acc });
  }

  // expose: load a gallery prompt as first user message
  function seedAndFocus(text) {
    dom.input.value = text;
    autoGrow();
    dom.input.focus();
  }

  return { init, seedAndFocus };
})();

/* ===========================================================================
   FableForge — shared state, constants, utilities
   =========================================================================== */
'use strict';

const FF = {
  LS: {
    KEY: 'fableforge.apiKey',
    PROVIDER: 'fableforge.provider',
    MODEL: 'fableforge.model',
    BASEURL: 'fableforge.baseUrl',
    GUIDED: 'fableforge.guidedAnswers',
  },
  SKILL_PATH: 'skill/fable5-prompt-architect.md',
  PROMPTS_PATH: 'prompts.json',
  CATEGORIES: [
    'Software & Codebases',
    'Build From Scratch',
    'Research & Business',
    'Creative & Personal',
  ],
  PROVIDERS: {
    openrouter: {
      label: 'OpenRouter',
      base: 'https://openrouter.ai/api/v1',
      modelsUrl: 'https://openrouter.ai/api/v1/models',
      keyHint: 'Get a key at openrouter.ai/keys',
    },
    ollama: {
      label: 'Ollama Cloud',
      base: 'https://ollama.com/v1',
      modelsUrl: 'https://ollama.com/v1/models',
      keyHint: 'Get a key at ollama.com (Cloud)',
    },
    custom: {
      label: 'Custom base URL',
      base: '',
      modelsUrl: null,
      keyHint: 'Any OpenAI-compatible endpoint',
    },
  },
  // in-memory caches
  prompts: null,
  skillText: null,
};

/* ---- tiny DOM helpers ---- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null) continue;
    n.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  }
  return n;
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---- clipboard + toast ---- */
function showToast(msg, ok = true) {
  const t = $('#toast');
  $('#toastMsg').textContent = msg;
  t.classList.toggle('ok', ok);
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 2200);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    // fallback
    const ta = el('textarea', { style: 'position:fixed;opacity:0' });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    ta.remove();
    return true;
  }
}

function bindCopyButton(btn, getText, label = 'Copy') {
  btn.addEventListener('click', async () => {
    const ok = await copyText(getText());
    if (ok) {
      const orig = btn.innerHTML;
      btn.classList.add('copied');
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg> Copied';
      showToast('Copied to clipboard');
      setTimeout(() => { btn.classList.remove('copied'); btn.innerHTML = orig; }, 1600);
    }
  });
}

function downloadFile(filename, text, mime = 'text/markdown') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wordCount(s) {
  const w = (s.trim().match(/\S+/g) || []).length;
  return w;
}

/* ---- markdown rendering via marked (loaded from CDN) ---- */
function renderMarkdown(md) {
  if (window.marked) {
    if (window.marked.setOptions) window.marked.setOptions({ breaks: false, gfm: true });
    return window.marked.parse(md);
  }
  // minimal fallback if CDN failed
  return '<pre>' + escapeHtml(md) + '</pre>';
}

/* ---- localStorage-backed connection settings ---- */
const Settings = {
  get key() { try { return localStorage.getItem(FF.LS.KEY) || ''; } catch { return ''; } },
  set key(v) { try { v ? localStorage.setItem(FF.LS.KEY, v) : localStorage.removeItem(FF.LS.KEY); } catch {} },
  get provider() { try { return localStorage.getItem(FF.LS.PROVIDER) || 'openrouter'; } catch { return 'openrouter'; } },
  set provider(v) { try { localStorage.setItem(FF.LS.PROVIDER, v); } catch {} },
  get model() { try { return localStorage.getItem(FF.LS.MODEL) || ''; } catch { return ''; } },
  set model(v) { try { localStorage.setItem(FF.LS.MODEL, v); } catch {} },
  get baseUrl() { try { return localStorage.getItem(FF.LS.BASEURL) || ''; } catch { return ''; } },
  set baseUrl(v) { try { localStorage.setItem(FF.LS.BASEURL, v); } catch {} },
};

/* ---- fetch prompts.json (gallery + featured + builder seeds) ---- */
async function loadPrompts() {
  if (FF.prompts) return FF.prompts;
  const res = await fetch(FF.PROMPTS_PATH, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('prompts.json is not an array');
  FF.prompts = data.filter((p) => p && p.prompt && p.title);
  return FF.prompts;
}

/* ---- fetch the skill markdown (system prompt + skill page) ---- */
async function loadSkill() {
  if (FF.skillText) return FF.skillText;
  const res = await fetch(FF.SKILL_PATH, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  FF.skillText = await res.text();
  return FF.skillText;
}

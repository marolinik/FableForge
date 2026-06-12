/* ===========================================================================
   FableForge — Skill page: render + download the skill markdown
   =========================================================================== */
'use strict';

const Skill = (() => {
  let dom = {};
  let rendered = false;

  function init() {
    dom = { doc: $('#skillDoc') };
    // wire all download-skill buttons (landing CTA, skill page, footer)
    $$('[data-download-skill]').forEach((btn) => btn.addEventListener('click', download));
  }

  async function ensureRendered() {
    if (rendered || !dom.doc) return;
    dom.doc.innerHTML = '<div class="spinner"></div><p class="muted" style="text-align:center">Loading skill…</p>';
    try {
      const text = await loadSkill();
      dom.doc.innerHTML = renderMarkdown(text);
      rendered = true;
    } catch (err) {
      dom.doc.innerHTML = `<div class="state-block error">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>
        <h3>Couldn't load the skill</h3><p>${escapeHtml(String(err.message || err))}</p></div>`;
    }
  }

  async function download() {
    try {
      const text = await loadSkill();
      downloadFile('fable5-prompt-architect.md', text, 'text/markdown');
      showToast('Downloaded the skill file');
    } catch {
      showToast('Could not load the skill file', false);
    }
  }

  return { init, ensureRendered, download };
})();

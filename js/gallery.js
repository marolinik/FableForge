/* ===========================================================================
   FableForge — Gallery
   Loads ./prompts.json at runtime. Handles any array length, plus
   loading / empty / error states gracefully.
   =========================================================================== */
'use strict';

const Gallery = (() => {
  let dom = {};
  let prompts = [];
  let filtered = [];
  let activeCat = 'all';
  let query = '';
  let loaded = false;
  let currentPrompt = null;

  const ICONS = {
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h8l-1 8 10-12h-8z"/></svg>',
  };

  function init() {
    dom = {
      container: $('#galleryContainer'),
      count: $('#galleryCount'),
      pills: $('#filterPills'),
      search: $('#gallerySearch'),
      featured: $('#featuredGrid'),
      // modal
      modal: $('#promptModal'),
      modalTitle: $('#modalTitle'),
      modalMeta: $('#modalMeta'),
      modalPrompt: $('#modalPrompt'),
      modalClose: $('#modalClose'),
      modalCopy: $('#modalCopy'),
      modalRefine: $('#modalRefine'),
    };
    if (!dom.container) return;

    dom.search.addEventListener('input', () => { query = dom.search.value.toLowerCase().trim(); applyFilters(); });
    dom.modalClose.addEventListener('click', closeModal);
    dom.modal.addEventListener('click', (e) => { if (e.target === dom.modal) closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dom.modal.classList.contains('open')) closeModal(); });
    bindCopyButton(dom.modalCopy, () => currentPrompt ? currentPrompt.prompt : '', 'Copy prompt');
    dom.modalRefine.addEventListener('click', refineInStudio);
  }

  function showSkeleton() {
    const skel = el('div', { class: 'skel-grid' });
    for (let i = 0; i < 6; i++) {
      const c = el('div', { class: 'skel' });
      c.innerHTML = '<div class="bar" style="width:40%"></div><div class="bar" style="width:80%"></div><div class="bar" style="width:95%"></div><div class="bar" style="width:60%;margin-top:20px"></div>';
      skel.appendChild(c);
    }
    dom.container.innerHTML = '';
    dom.container.appendChild(skel);
    dom.count.textContent = 'Loading prompts…';
  }

  async function ensureLoaded() {
    if (loaded) return;
    showSkeleton();
    try {
      prompts = await loadPrompts();
      loaded = true;
      buildPills();
      applyFilters();
    } catch (err) {
      renderError(err);
    }
  }

  function buildPills() {
    dom.pills.innerHTML = '';
    const counts = { all: prompts.length };
    FF.CATEGORIES.forEach((c) => { counts[c] = prompts.filter((p) => p.category === c).length; });

    const mkPill = (val, label) => {
      const b = el('button', { class: 'fpill' + (val === activeCat ? ' active' : '') });
      b.innerHTML = label + (counts[val] != null ? ` <span class="n">${counts[val]}</span>` : '');
      b.addEventListener('click', () => { activeCat = val; buildPills(); applyFilters(); });
      return b;
    };
    dom.pills.appendChild(mkPill('all', 'All'));
    FF.CATEGORIES.forEach((c) => { if (counts[c]) dom.pills.appendChild(mkPill(c, c)); });
  }

  function applyFilters() {
    filtered = prompts.filter((p) => {
      if (activeCat !== 'all' && p.category !== activeCat) return false;
      if (query) {
        const hay = (p.title + ' ' + p.pitch + ' ' + p.category + ' ' + (p.prompt || '')).toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
    render();
  }

  function promptCard(p) {
    const card = el('button', { class: 'pcard' });
    card.appendChild(el('span', { class: 'pcard-cat', 'data-cat': p.category }, p.category || 'Prompt'));
    card.appendChild(el('h3', {}, p.title));
    card.appendChild(el('p', { class: 'pcard-pitch' }, p.pitch || ''));
    const meta = el('div', { class: 'pcard-meta' });
    if (p.duration) meta.appendChild(badge(ICONS.clock, p.duration));
    if (p.effort) meta.appendChild(badge(ICONS.bolt, 'effort ' + p.effort, 'badge-effort', p.effort));
    card.appendChild(meta);
    card.addEventListener('click', () => openModal(p));
    return card;
  }

  function badge(icon, text, cls = '', effort = '') {
    const b = el('span', { class: 'badge ' + cls });
    if (effort) b.setAttribute('data-effort', effort);
    b.innerHTML = icon + '<span>' + escapeHtml(text) + '</span>';
    return b;
  }

  function render() {
    if (!filtered.length) { renderEmpty(); return; }
    const grid = el('div', { class: 'gallery-grid' });
    filtered.forEach((p) => grid.appendChild(promptCard(p)));
    dom.container.innerHTML = '';
    dom.container.appendChild(grid);

    const total = prompts.length;
    if (query || activeCat !== 'all') {
      dom.count.innerHTML = `Showing <b>${filtered.length}</b> of ${total} prompts`;
    } else {
      dom.count.innerHTML = `<b>${total}</b> prompt${total === 1 ? '' : 's'}`;
    }
  }

  function renderEmpty() {
    dom.count.innerHTML = `<b>0</b> matching prompts`;
    dom.container.innerHTML = '';
    const block = el('div', { class: 'state-block' });
    block.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
      <h3>No prompts match</h3>
      <p>Try a different search term or clear the category filter.</p>`;
    const btn = el('button', { class: 'btn btn-ghost', style: 'margin-top:var(--space-5)' }, 'Clear filters');
    btn.addEventListener('click', () => { query = ''; activeCat = 'all'; dom.search.value = ''; buildPills(); applyFilters(); });
    block.appendChild(btn);
    dom.container.appendChild(block);
  }

  function renderError(err) {
    dom.count.textContent = '';
    dom.container.innerHTML = '';
    const block = el('div', { class: 'state-block error' });
    block.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>
      <h3>Couldn't load the prompt library</h3>
      <p>The prompts file didn't load (${escapeHtml(String(err.message || err))}). It may still be generating — try again in a moment.</p>`;
    const btn = el('button', { class: 'btn btn-primary', style: 'margin-top:var(--space-5)' }, 'Retry');
    btn.addEventListener('click', () => { FF.prompts = null; loaded = false; ensureLoaded(); });
    block.appendChild(btn);
    dom.container.appendChild(block);
  }

  // ---- featured (landing) ----
  async function renderFeatured() {
    if (!dom.featured) return;
    try {
      const list = await loadPrompts();
      const feat = list.slice(0, 6);
      dom.featured.innerHTML = '';
      if (!feat.length) { dom.featured.appendChild(featPlaceholder()); return; }
      feat.forEach((p) => dom.featured.appendChild(promptCard(p)));
    } catch {
      dom.featured.innerHTML = '';
      dom.featured.appendChild(featPlaceholder());
    }
  }

  function featPlaceholder() {
    const block = el('div', { class: 'state-block', style: 'grid-column:1/-1' });
    block.innerHTML = `<div class="spinner"></div><p class="muted">Loading featured prompts…</p>`;
    return block;
  }

  // ---- modal ----
  function openModal(p) {
    currentPrompt = p;
    dom.modalTitle.textContent = p.title;
    dom.modalMeta.innerHTML = '';
    dom.modalMeta.appendChild(el('span', { class: 'pcard-cat', 'data-cat': p.category }, p.category || 'Prompt'));
    if (p.duration) dom.modalMeta.appendChild(badge(ICONS.clock, p.duration));
    if (p.effort) dom.modalMeta.appendChild(badge(ICONS.bolt, 'effort ' + p.effort, 'badge-effort', p.effort));
    dom.modalPrompt.textContent = p.prompt;
    dom.modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    dom.modalCopy.focus();
  }

  function closeModal() {
    dom.modal.classList.remove('open');
    document.body.style.overflow = '';
  }

  function refineInStudio() {
    if (!currentPrompt) return;
    const p = currentPrompt;
    closeModal();
    location.hash = '#/studio';
    // Decide target based on current studio mode handled by app.js after route.
    // Prefer AI Architect as first message; if no key, put into guided output.
    setTimeout(() => {
      if (Settings.key) {
        App.setStudioMode('ai');
        Chat.seedAndFocus(`Refine this prompt for a Fable 5 run. Improve it where you can and explain key changes briefly:\n\n${p.prompt}`);
        showToast('Loaded into AI Architect');
      } else {
        App.setStudioMode('guided');
        Builder.loadPromptIntoOutput(p.prompt, p.title);
        showToast('Loaded into the output pane');
      }
    }, 60);
  }

  return { init, ensureLoaded, renderFeatured };
})();

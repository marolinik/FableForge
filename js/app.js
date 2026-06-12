/* ===========================================================================
   FableForge — app shell: hash routing + orchestration
   =========================================================================== */
'use strict';

const App = (() => {
  const ROUTES = ['home', 'studio', 'gallery', 'skill'];
  let studioMode = 'guided';

  function init() {
    // init feature modules
    Builder.init();
    Chat.init();
    Gallery.init();
    Skill.init();

    // nav toggle (mobile)
    const toggle = $('#navToggle'), links = $('#navLinks');
    toggle?.addEventListener('click', () => {
      const open = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    });
    links?.addEventListener('click', (e) => {
      if (e.target.closest('a')) { links.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
    });

    // studio mode tabs
    $$('.mode-tab').forEach((tab) => {
      tab.addEventListener('click', () => setStudioMode(tab.dataset.mode));
    });

    window.addEventListener('hashchange', route);
    route();

    // render featured on landing immediately
    Gallery.renderFeatured();
  }

  function currentRoute() {
    const h = location.hash.replace(/^#\/?/, '').split('/')[0] || 'home';
    return ROUTES.includes(h) ? h : 'home';
  }

  function route() {
    const r = currentRoute();
    // toggle views
    $$('.view').forEach((v) => v.classList.remove('active'));
    $('#view-' + r)?.classList.add('active');
    // nav active state
    $$('.nav-link[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === r));
    // scroll up
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });

    // lazy-load per route
    if (r === 'gallery') Gallery.ensureLoaded();
    if (r === 'skill') Skill.ensureRendered();
    if (r === 'studio') {
      // if a key exists, default to AI on first visit? Keep guided default per spec.
    }
    document.title = {
      home: 'FableForge — Architect prompts for Claude Fable 5',
      studio: 'Studio · FableForge',
      gallery: 'Gallery · 100 prompts · FableForge',
      skill: 'Skill · FableForge',
    }[r];
  }

  function setStudioMode(mode) {
    studioMode = mode;
    $$('.mode-tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
    $('#panel-guided').classList.toggle('active', mode === 'guided');
    $('#panel-ai').classList.toggle('active', mode === 'ai');
  }

  return { init, setStudioMode };
})();

document.addEventListener('DOMContentLoaded', () => App.init());

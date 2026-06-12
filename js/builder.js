/* ===========================================================================
   FableForge — Guided Builder
   Deterministically assembles a Fable 5 prompt using the EXACT section
   architecture and quoted instruction blocks from the skill file
   (sections 1–11 + operator notes).
   =========================================================================== */
'use strict';

const Builder = (() => {
  // ---- wizard state ----
  const state = {
    step: 0,
    answers: {
      mission: '', who: '', output: '',
      environment: '', greenfield: 'existing',
      horizon: 'overnight', attended: 'unattended',
      neverTouch: '', spendCap: '',
      done: '',
      // toggles / options
      verifyInterval: '2 hours',
      memory: true, subagents: true, sendToUser: false, verification: true,
      effort: 'high',
    },
  };

  const STEPS = [
    {
      key: 'mission', title: 'Mission', label: 'STEP 1 / 5',
      hint: 'What is the end deliverable, and who is it for? Fable 5 performs measurably better when it knows intent.',
      fields: [
        { id: 'mission', type: 'textarea', label: 'The task — what should the agent produce?', ph: 'e.g. Migrate our order-processing service from JavaScript to typed, tested modules.' },
        { id: 'who', type: 'input', label: 'Who is it for? (the larger goal)', ph: 'e.g. the platform team modernizing the codebase' },
        { id: 'output', type: 'input', label: 'What does the output enable?', sub: 'optional', ph: 'e.g. stops new features from introducing regressions' },
      ],
    },
    {
      key: 'environment', title: 'Environment', label: 'STEP 2 / 5',
      hint: 'What tools, repo, APIs, or files will the agent have? State facts once.',
      fields: [
        { id: 'environment', type: 'textarea', label: 'Tools, repo, data, APIs, file paths', ph: 'e.g. Node 20 repo at the cwd. Jest suite in tests/. TypeScript configured.' },
        { id: 'greenfield', type: 'pills', label: 'Starting point', options: [['existing', 'Existing system'], ['greenfield', 'Greenfield']] },
      ],
    },
    {
      key: 'horizon', title: 'Horizon', label: 'STEP 3 / 5',
      hint: 'How long will this run, and is a human watching?',
      fields: [
        { id: 'horizon', type: 'pills', label: 'Expected run length', options: [['a few hours', 'Hours'], ['overnight', 'Overnight'], ['multiple days', 'Multi-day']] },
        { id: 'attended', type: 'pills', label: 'Supervision', options: [['unattended', 'Unattended (autonomous)'], ['attended', 'Human watching']] },
        { id: 'verifyInterval', type: 'select', label: 'Self-verification interval', options: ['30 minutes', '1 hour', '2 hours', 'each phase', 'each module'] },
      ],
    },
    {
      key: 'boundaries', title: 'Boundaries', label: 'STEP 4 / 5',
      hint: 'What must the agent never touch, change, or spend? These become hard limits.',
      fields: [
        { id: 'neverTouch', type: 'textarea', label: 'Protected paths / no-go zones', sub: 'optional', ph: 'e.g. never modify src/billing/ or infra/; never run deploy scripts' },
        { id: 'spendCap', type: 'input', label: 'Spend cap / irreversible-action rule', sub: 'optional', ph: 'e.g. pause before any paid API call over $5' },
      ],
    },
    {
      key: 'done', title: 'Done condition', label: 'STEP 5 / 5',
      hint: 'How do we objectively know it is finished and correct?',
      fields: [
        { id: 'done', type: 'textarea', label: 'Objective completion criteria + exact deliverables', ph: 'e.g. all of orders.js migrated to src/orders/*.ts, original deleted, full Jest suite passes, tsc reports no errors.' },
      ],
    },
    {
      key: 'options', title: 'Capabilities', label: 'OPTIONS',
      hint: 'Tune the prompt architecture. Defaults follow Fable 5 best practice.',
      fields: [
        { id: 'effort', type: 'pills', label: 'Effort level', sub: 'high is the default; xhigh for capability-critical work only', options: [['low', 'low'], ['medium', 'medium'], ['high', 'high'], ['xhigh', 'xhigh']] },
        { id: 'verification', type: 'toggle', label: 'Self-verification section', desc: 'Fresh-context verifier subagents against the spec' },
        { id: 'memory', type: 'toggle', label: 'Memory system', desc: 'Persistent notes directory — improves long-run outcomes' },
        { id: 'subagents', type: 'toggle', label: 'Subagent strategy', desc: 'Delegate independent subtasks in parallel' },
        { id: 'sendToUser', type: 'toggle', label: 'send_to_user tool available', desc: 'Add verbatim-delivery instruction to the communication section' },
      ],
    },
  ];

  let dom = {};

  function init() {
    dom = {
      form: $('#wizardForm'),
      progress: $('#wizProgress'),
      prev: $('#wizPrev'),
      next: $('#wizNext'),
      output: $('#guidedOutput'),
      wc: $('#guidedWordcount'),
      copy: $('#guidedCopy'),
      download: $('#guidedDownload'),
    };
    if (!dom.form) return;

    // restore saved answers
    try {
      const saved = JSON.parse(localStorage.getItem(FF.LS.GUIDED) || 'null');
      if (saved) Object.assign(state.answers, saved);
    } catch {}

    dom.prev.addEventListener('click', () => go(state.step - 1));
    dom.next.addEventListener('click', () => {
      if (state.step < STEPS.length - 1) go(state.step + 1);
      else { regenerate(); showToast('Prompt generated'); }
    });
    bindCopyButton(dom.copy, () => state.lastMd || '');
    dom.download.addEventListener('click', () => {
      downloadFile('fable5-prompt.md', state.lastMd || '', 'text/markdown');
      showToast('Downloaded fable5-prompt.md');
    });

    renderStep();
    regenerate();
  }

  function go(i) {
    state.step = Math.max(0, Math.min(STEPS.length - 1, i));
    renderStep();
    regenerate();
  }

  function persist() {
    try { localStorage.setItem(FF.LS.GUIDED, JSON.stringify(state.answers)); } catch {}
  }

  function renderProgress() {
    dom.progress.innerHTML = '';
    STEPS.forEach((_, i) => {
      const seg = el('div', { class: 'seg' });
      if (i < state.step) seg.classList.add('done');
      else if (i === state.step) seg.classList.add('current');
      dom.progress.appendChild(seg);
    });
  }

  function renderStep() {
    renderProgress();
    const s = STEPS[state.step];
    dom.form.innerHTML = '';
    const wrap = el('div', { class: 'wizard-step active' });
    wrap.appendChild(el('span', { class: 'step-label' }, s.label));
    wrap.appendChild(el('h3', {}, s.title));
    wrap.appendChild(el('p', { class: 'hint' }, s.hint));

    for (const f of s.fields) wrap.appendChild(renderField(f));
    dom.form.appendChild(wrap);

    dom.prev.disabled = state.step === 0;
    dom.next.textContent = state.step < STEPS.length - 1 ? 'Next' : 'Generate prompt';
  }

  function renderField(f) {
    const a = state.answers;
    const field = el('div', { class: 'field' });
    const labelText = [];
    const lbl = el('label', { for: f.id }, f.label);
    if (f.sub) lbl.appendChild(el('span', { class: 'sub' }, f.sub));
    field.appendChild(lbl);

    if (f.type === 'input' || f.type === 'textarea') {
      const node = el(f.type === 'textarea' ? 'textarea' : 'input', {
        class: f.type === 'textarea' ? 'textarea' : 'input',
        id: f.id, placeholder: f.ph || '',
      });
      node.value = a[f.id] || '';
      node.addEventListener('input', () => { a[f.id] = node.value; persist(); regenerate(); });
      field.appendChild(node);
    } else if (f.type === 'select') {
      const sel = el('select', { class: 'select', id: f.id });
      f.options.forEach((o) => sel.appendChild(el('option', { value: o }, o)));
      sel.value = a[f.id];
      sel.addEventListener('change', () => { a[f.id] = sel.value; persist(); regenerate(); });
      field.appendChild(sel);
    } else if (f.type === 'pills') {
      const set = el('div', { class: 'pillset' });
      f.options.forEach(([val, txt]) => {
        const pill = el('label', { class: 'pill' });
        const input = el('input', { type: 'radio', name: f.id, value: val });
        if (a[f.id] === val) input.checked = true;
        input.addEventListener('change', () => { a[f.id] = val; persist(); regenerate(); });
        pill.appendChild(input);
        pill.appendChild(document.createTextNode(txt));
        set.appendChild(pill);
      });
      field.appendChild(set);
    } else if (f.type === 'toggle') {
      const row = el('div', { class: 'toggle-row' });
      const info = el('div', { class: 'tinfo' });
      info.appendChild(el('strong', {}, f.label));
      if (f.desc) info.appendChild(el('span', {}, f.desc));
      const sw = el('label', { class: 'switch' });
      const input = el('input', { type: 'checkbox' });
      input.checked = !!a[f.id];
      input.addEventListener('change', () => { a[f.id] = input.checked; persist(); regenerate(); });
      sw.appendChild(input);
      sw.appendChild(el('span', { class: 'track' }));
      row.appendChild(info);
      row.appendChild(sw);
      // toggle fields don't use the standard label
      field.innerHTML = '';
      field.style.padding = '0';
      field.appendChild(row);
    }
    return field;
  }

  // =========================================================================
  //  DETERMINISTIC PROMPT ASSEMBLY — exact skill architecture
  // =========================================================================
  function assemblePrompt() {
    const a = state.answers;
    const has = (v) => v && String(v).trim().length;
    const out = [];
    const block = [];

    // ---- 1. Mission & why ----
    const who = has(a.who) ? a.who.trim() : 'the requesting team';
    const enables = has(a.output) ? ` They need ${a.output.trim()}.` : '';
    const mission = has(a.mission) ? a.mission.trim() : '[describe the end deliverable]';
    block.push('## 1. Mission & why');
    block.push(`I'm working on this for ${who}.${enables} With that in mind: ${mission}`);

    // ---- 2. Context & environment ----
    block.push('\n## 2. Context & environment');
    const envParts = [];
    if (has(a.environment)) envParts.push(a.environment.trim());
    envParts.push(a.greenfield === 'greenfield'
      ? 'This is a greenfield build — there is no existing system to preserve.'
      : 'This works against an existing system; preserve current behavior unless the task says otherwise.');
    block.push(envParts.join(' '));

    // ---- 3. Scope boundaries (quoted block, verbatim) ----
    block.push('\n## 3. Scope boundaries');
    block.push("Don't add features, refactor, or introduce abstractions beyond what the task requires. Do the simplest thing that works well. Only validate at system boundaries (user input, external APIs). Don't use feature flags or backwards-compatibility shims when you can just change the code.");
    const limits = [];
    if (has(a.neverTouch)) limits.push(a.neverTouch.trim());
    if (has(a.spendCap)) limits.push(a.spendCap.trim());
    limits.push('Pause before any irreversible action.');
    block.push('\nHard limits: ' + limits.join('; ') + '.');

    // ---- 4. Execution loop (quoted anti-overplanning line) ----
    block.push('\n## 4. Execution loop');
    block.push('Phase the work: scope → build → verify → integrate → ship. For each phase, define its entry condition, outputs, and exit condition before moving on.');
    block.push('\nWhen you have enough information to act, act. Do not re-derive facts already established, re-litigate decisions already made, or narrate options you will not pursue.');

    // ---- 5. Self-verification (quoted block) ----
    if (a.verification) {
      const iv = a.verifyInterval || 'each phase';
      block.push('\n## 5. Self-verification');
      block.push(`Establish a method for checking your own work at an interval of ${iv} as you build. Run this every ${iv}, verifying your work with fresh-context subagents against the specification. Verifier subagents must get the spec and the artifact, not your working context.`);
    }

    // ---- 6. Memory system (quoted block) — long runs ----
    const longRun = a.horizon !== 'a few hours';
    if (a.memory && (longRun || a.horizon === 'a few hours')) {
      block.push('\n## 6. Memory system');
      block.push('Maintain a notes directory. Store one lesson per file with a one-line summary at the top. Record corrections and confirmed approaches alike, including why they mattered. Update existing notes rather than duplicating; delete notes that prove wrong.');
    }

    // ---- 7. Grounded progress reporting (quoted block) ----
    block.push('\n## 7. Grounded progress reporting');
    block.push('Before reporting progress, audit each claim against a tool result from this session. Only report work you can point to evidence for; if something is not yet verified, say so explicitly. If tests fail, say so with the output; if a step was skipped, say that.');

    // ---- 8. Autonomy contract (quoted blocks) — unattended ----
    if (a.attended === 'unattended') {
      block.push('\n## 8. Autonomy contract');
      block.push('You are operating autonomously. The user is not watching and cannot answer questions mid-task. For reversible actions that follow from the original request, proceed without asking. Before ending your turn, check your last paragraph: if it is a plan, a question, or a promise about work you have not done, do that work now with tool calls. End your turn only when the task is complete or you are blocked on input only the user can provide.');
      block.push('\nPause for the user only when the work genuinely requires them: a destructive or irreversible action, a real scope change, or input only they can provide.');
    }

    // ---- 9. Subagent strategy (quoted block) ----
    if (a.subagents) {
      block.push('\n## 9. Subagent strategy');
      block.push('Delegate independent subtasks to subagents and keep working while they run. Prefer long-lived subagents that keep context across subtasks. Intervene if a subagent goes off track.');
    }

    // ---- 10. Communication & final summary (quoted block) ----
    block.push('\n## 10. Communication & final summary');
    block.push('Terse shorthand between tool calls is fine. Your final message is for a reader who saw none of it: open with the outcome in one sentence, then supporting detail in complete sentences. No arrow chains, no invented labels, no working shorthand. Lead with what happened or what you found.');
    if (a.sendToUser) {
      block.push('\nBetween tool calls, when you have content the user must read verbatim (a partial deliverable, a direct answer), call send_to_user with it. Never use it for narration.');
    }

    // ---- 11. Done definition & deliverables ----
    block.push('\n## 11. Done definition & deliverables');
    block.push(has(a.done) ? a.done.trim() : '[state objective completion criteria, the exact artifact list with paths/formats, and what "verified" means for each]');

    // assemble fenced prompt
    const promptBody = block.join('\n');

    // ---- Operator notes (outside the code block) ----
    const horizonLabel = { 'a few hours': 'a few hours', 'overnight': 'overnight', 'multiple days': 'multiple days' }[a.horizon] || a.horizon;
    const effortReason = {
      low: 'routine, well-specified work where lower Fable 5 effort still beats prior models at max effort',
      medium: 'a routine loop that does not need maximum capability',
      high: 'the default — strong capability without xhigh cost',
      xhigh: 'this is capability-critical work; reserve xhigh for genuinely hard reasoning',
    }[a.effort];

    out.push('# Fable 5 prompt');
    out.push('');
    out.push('```markdown');
    out.push(promptBody);
    out.push('```');
    out.push('');
    out.push('## Operator notes');
    out.push(`- **Effort:** \`${a.effort}\` — ${effortReason}.`);
    out.push(`- **Harness:** extend client timeouts; this is a ${horizonLabel} run and long turns take many minutes${a.attended === 'unattended' ? ', so check on it asynchronously rather than blocking' : ''}. Handle \`stop_reason: "refusal"\` with fallback to Claude Opus 4.8. Do not surface remaining-context countdowns to the model; if unavoidable, add: "You have ample context remaining. Do not stop, summarize, or suggest a new session on account of context limits."`);
    out.push(`- **Cost ballpark:** $10 / 1M input tokens, $50 / 1M output tokens. ${longRun ? 'Long runs are the main driver here — keep the loop verification-driven, not chatty.' : 'A shorter run; output tokens are the main driver.'}`);
    out.push(`- **Risk notes:** nothing in this task reads as offensive-security or bio/chem lab methods. Never instruct the model to echo, transcribe, or explain its internal reasoning — that triggers the \`reasoning_extraction\` refusal.`);

    return out.join('\n');
  }

  function regenerate() {
    const md = assemblePrompt();
    state.lastMd = md;
    dom.output.innerHTML = renderMarkdown(md);
    const wc = wordCount(md);
    dom.wc.textContent = `${wc} words · ~${Math.round(wc * 1.35)} tokens`;
  }

  // expose answers for the AI Architect "use answers" feature
  function answersAsBrief() {
    const a = state.answers;
    const lines = [];
    lines.push('Here are my answers to the interview — please write the prompt directly without re-asking:');
    lines.push(`- Mission: ${a.mission || '(not specified)'}`);
    lines.push(`- Who it's for / why: ${a.who || '(not specified)'}${a.output ? ' — enables ' + a.output : ''}`);
    lines.push(`- Environment: ${a.environment || '(not specified)'} (${a.greenfield === 'greenfield' ? 'greenfield' : 'existing system'})`);
    lines.push(`- Horizon: ${a.horizon}, ${a.attended === 'unattended' ? 'unattended/autonomous' : 'human watching'}; verify every ${a.verifyInterval}`);
    lines.push(`- Boundaries: ${[a.neverTouch, a.spendCap].filter(Boolean).join('; ') || '(none specified)'}`);
    lines.push(`- Done condition: ${a.done || '(not specified)'}`);
    lines.push(`- Options: effort ${a.effort}; verification ${a.verification ? 'on' : 'off'}; memory ${a.memory ? 'on' : 'off'}; subagents ${a.subagents ? 'on' : 'off'}; send_to_user ${a.sendToUser ? 'available' : 'unavailable'}.`);
    return lines.join('\n');
  }

  function loadPromptIntoOutput(promptText, title) {
    // place a gallery prompt into the output pane (Guided mode "refine")
    const md = '# ' + (title || 'Imported prompt') + '\n\n```markdown\n' + promptText + '\n```';
    state.lastMd = md;
    dom.output.innerHTML = renderMarkdown(md);
    const wc = wordCount(md);
    dom.wc.textContent = `${wc} words · ~${Math.round(wc * 1.35)} tokens`;
  }

  return { init, answersAsBrief, loadPromptIntoOutput };
})();

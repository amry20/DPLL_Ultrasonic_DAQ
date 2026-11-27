(function () {
  'use strict';
  const STORAGE_KEY = 'dpll.activeView.v1';
  const HASH_TO_VIEW = {
    '#capacitorMatchingPanel': 'matching',
    '#sonicationPanel': 'sonication',
    '#scopePanel': 'scope',
    '#bodePanel': 'bode',
    '#trueResonanceFinderPanel': 'finder',
    '#calibrationPanel': 'calibration'
  };

  const sidebar = document.getElementById('appSidebar');
  const shell = document.getElementById('appShell');
  const buttons = Array.from(document.querySelectorAll('.sidebar-link[data-view-target]'));
  const panels = Array.from(document.querySelectorAll('.layout > [data-view]'));
  const toggleBtn = document.getElementById('sidebarToggleBtn');
  if (!sidebar || !buttons.length || !panels.length) return;

  const validViews = new Set(buttons.map((b) => b.dataset.viewTarget));

  function setView(view, options) {
    const opts = options || {};
    const next = validViews.has(view) ? view : 'monitor';

    for (const panel of panels) {
      const show = next === 'all' || panel.dataset.view === next;
      panel.classList.toggle('view-hidden', !show);
    }

    for (const btn of buttons) {
      const active = btn.dataset.viewTarget === next;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }

    if (opts.persist !== false) {
      try { localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
    }

    if (opts.scrollTop) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    // ECharts inside previously hidden panels initialize at 0x0; resize after layout.
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    } else {
      window.dispatchEvent(new Event('resize'));
    }
  }

  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      setView(btn.dataset.viewTarget, { persist: true, scrollTop: true });
    });
  }

  if (toggleBtn && shell) {
    toggleBtn.addEventListener('click', () => {
      const collapsed = shell.classList.toggle('sidebar-collapsed');
      toggleBtn.setAttribute('aria-expanded', String(!collapsed));
      toggleBtn.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      }
    });
  }

  function applyHash() {
    const targetView = HASH_TO_VIEW[window.location.hash];
    if (!targetView) return false;
    setView(targetView, { persist: true, scrollTop: false });
    const el = document.querySelector(window.location.hash);
    if (el && typeof el.scrollIntoView === 'function') {
      requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
    return true;
  }

  window.addEventListener('hashchange', applyHash);

  if (!applyHash()) {
    let saved = 'monitor';
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored && validViews.has(stored)) saved = stored;
    } catch (_) {}
    setView(saved, { persist: false, scrollTop: false });
  }

  // Keep Compensation Advisor's inline sweep trigger/progress synced with Phase Sweep controls.
  const startBodeBtn = document.getElementById('startBodeBtn');
  const stopBodeBtn = document.getElementById('stopBodeBtn');
  const bodeProgressWrapper = document.getElementById('bodeProgressWrapper');
  const bodeProgressText = document.getElementById('bodeProgressText');
  const bodeLiveStats = document.getElementById('bodeLiveStats');
  const bodeProgressFill = document.getElementById('bodeProgressFill');
  const bodeCalcDisplay = document.getElementById('bodeCalcDisplay');

  const matchStartSweepBtn = document.getElementById('matchStartSweepBtn');
  const matchStopSweepBtn = document.getElementById('matchStopSweepBtn');
  const matchProgressWrapper = document.getElementById('matchProgressWrapper');
  const matchProgressText = document.getElementById('matchProgressText');
  const matchLiveStats = document.getElementById('matchLiveStats');
  const matchProgressFill = document.getElementById('matchProgressFill');
  const matchSweepSummary = document.getElementById('matchSweepSummary');

  const finderStartSweepBtn = document.getElementById('finderStartSweepBtn');
  const finderStopSweepBtn = document.getElementById('finderStopSweepBtn');
  const finderProgressWrapper = document.getElementById('finderProgressWrapper');
  const finderProgressText = document.getElementById('finderProgressText');
  const finderLiveStats = document.getElementById('finderLiveStats');
  const finderProgressFill = document.getElementById('finderProgressFill');
  const finderSweepSummary = document.getElementById('finderSweepSummary');

  const bodeInputs = ['bodeStartFreqInput', 'bodeStopFreqInput', 'bodeStepFreqInput', 'bodePulseOnInput', 'bodeRestGapInput']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  function syncSweepSummary() {
    const [startEl, stopEl, stepEl, onEl, gapEl] = bodeInputs;
    const start = startEl ? startEl.value : '—';
    const stop = stopEl ? stopEl.value : '—';
    const step = stepEl ? stepEl.value : '—';
    const onMs = onEl ? onEl.value : '—';
    const gapMs = gapEl ? gapEl.value : '—';
    const est = bodeCalcDisplay ? bodeCalcDisplay.textContent : '';
    const summaryText = `${start}–${stop} Hz (step ${step} Hz) · Pulse ${onMs} ms / Gap ${gapMs} ms${est ? ' · ' + est : ''}`;
    if (matchSweepSummary) matchSweepSummary.textContent = summaryText;
    if (finderSweepSummary) finderSweepSummary.textContent = summaryText;
  }

  function syncSweepControls() {
    for (const btn of [matchStartSweepBtn, finderStartSweepBtn]) {
      if (btn && startBodeBtn) {
        btn.disabled = startBodeBtn.disabled;
        btn.hidden = startBodeBtn.hidden;
      }
    }
    for (const btn of [matchStopSweepBtn, finderStopSweepBtn]) {
      if (btn && stopBodeBtn) {
        btn.disabled = stopBodeBtn.disabled;
        btn.hidden = stopBodeBtn.hidden;
      }
    }
    for (const wrapper of [matchProgressWrapper, finderProgressWrapper]) {
      if (wrapper && bodeProgressWrapper) wrapper.hidden = bodeProgressWrapper.hidden;
    }
    for (const textEl of [matchProgressText, finderProgressText]) {
      if (textEl && bodeProgressText) textEl.textContent = bodeProgressText.textContent;
    }
    for (const statsEl of [matchLiveStats, finderLiveStats]) {
      if (statsEl && bodeLiveStats) statsEl.textContent = bodeLiveStats.textContent;
    }
    for (const fillEl of [matchProgressFill, finderProgressFill]) {
      if (fillEl && bodeProgressFill) fillEl.style.width = bodeProgressFill.style.width;
    }
    syncSweepSummary();
  }

  for (const btn of [matchStartSweepBtn, finderStartSweepBtn]) {
    if (btn && startBodeBtn) btn.addEventListener('click', () => startBodeBtn.click());
  }
  for (const btn of [matchStopSweepBtn, finderStopSweepBtn]) {
    if (btn && stopBodeBtn) btn.addEventListener('click', () => stopBodeBtn.click());
  }

  for (const input of bodeInputs) {
    input.addEventListener('input', syncSweepSummary);
    input.addEventListener('change', syncSweepSummary);
  }

  if (typeof MutationObserver === 'function') {
    const observer = new MutationObserver(syncSweepControls);
    const config = { attributes: true, childList: true, characterData: true, subtree: true };
    for (const el of [startBodeBtn, stopBodeBtn, bodeProgressWrapper, bodeProgressText, bodeLiveStats, bodeProgressFill, bodeCalcDisplay]) {
      if (el) observer.observe(el, config);
    }
  }

  syncSweepControls();
})();

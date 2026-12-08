(function () {
  'use strict';
  const HASH_TO_VIEW = {
    '#capacitorMatchingPanel': 'matching',
    '#sonicationPanel': 'monitor',
    '#scopePanel': 'monitor',
    '#bodePanel': 'bode',
    '#trueResonanceFinderPanel': 'finder',
    '#calibrationPanel': 'calibration'
  };
  const VIEW_META = {
    monitor: ['01', 'Monitor & Control', 'Observe live telemetry, inspect loop state, and control the instrument from one place.', 'MONITORING'],
    bode: ['04', 'Phase Sweep', 'Sweep frequency and inspect phase response across the selected range.', 'ANALYSIS'],
    finder: ['05', 'Response Finder', 'Locate response peaks with coarse and fine search.', 'ANALYSIS'],
    matching: ['06', 'Compensation Advisor', 'Compare component choices and inspect matching results.', 'ENGINEERING'],
    calibration: ['07', 'Frequency Sweep QA', 'Record manual targets and REF-input telemetry with explicit data quality.', 'QA RECORD'],
    all: ['ALL', 'All Instruments', 'Scroll through every tool, live view, and analysis panel.', 'WORKBENCH']
  };
  const currentPage = document.documentElement.dataset.page || 'monitor';

  const sidebar = document.getElementById('appSidebar');
  const shell = document.getElementById('appShell');
  const buttons = Array.from(document.querySelectorAll('.sidebar-link[data-view-target]'));
  const panels = Array.from(document.querySelectorAll('.layout > [data-view]'));
  const toggleBtn = document.getElementById('sidebarToggleBtn');
  if (!sidebar || !buttons.length || !panels.length) return;

  const validViews = new Set(buttons.map((b) => b.dataset.viewTarget));

  const layout = document.getElementById('appLayout');
  const monitorTabs = [
    ['telemetry', 'Telemetry', ['.charts-panel', '.scope-panel']],
    ['sonication', 'Sonication', ['.charts-panel', '.scope-panel', '.sonic-panel']],
    ['controller', 'Controller', ['.charts-panel', '.scope-panel', '.control-panel']],
    ['events', 'Event Log', ['.charts-panel', '.scope-panel', '.log-panel']]
  ];
  const tabBar = document.createElement('nav');
  tabBar.className = 'monitor-tabs';
  tabBar.setAttribute('aria-label', 'Monitor workspace');
  function selectMonitorTab(key) {
    const visibleSelectors = new Set((monitorTabs.find(([tabKey]) => tabKey === key) || monitorTabs[0])[2]);
    for (const selector of new Set(monitorTabs.flatMap(([, , selectors]) => selectors))) {
      const panel = layout.querySelector(selector);
      if (panel) panel.classList.toggle('monitor-tab-hidden', !visibleSelectors.has(selector) && currentPage !== 'all');
    }
    for (const button of tabBar.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.tab === key));
    }
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
  for (const [key, label] of monitorTabs) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-ghost';
    button.dataset.tab = key;
    button.textContent = label;
    button.addEventListener('click', () => selectMonitorTab(key));
    tabBar.appendChild(button);
  }
  if (currentPage !== 'all') {
    layout.querySelector('.monitor-stage').prepend(tabBar);
    layout.classList.toggle('monitor-workspace', currentPage === 'monitor');
    selectMonitorTab(window.location.hash === '#sonicationPanel' ? 'sonication' : 'telemetry');
  }

  function setView(view) {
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

    const meta = VIEW_META[next];
    const heroFields = {
      workspaceIndex: meta[0],
      workspaceTitle: meta[1],
      workspaceDescription: meta[2],
      workspaceCategory: meta[3]
    };
    for (const [id, value] of Object.entries(heroFields)) {
      const element = document.getElementById(id);
      if (element) element.textContent = value;
    }
    document.title = `${meta[1]} | DPLL Ultrasonic DAQ`;

    // ECharts inside previously hidden panels initialize at 0x0; resize after layout.
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    } else {
      window.dispatchEvent(new Event('resize'));
    }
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
    if (window.location.hash === '#scopePanel') selectMonitorTab('telemetry');
    if (window.location.hash === '#sonicationPanel') selectMonitorTab('sonication');
    if (targetView !== currentPage && currentPage !== 'all') {
      window.location.replace(`${targetView}.html${window.location.hash}`);
      return true;
    }
    if (window.location.hash === '#sonicationPanel' && currentPage === 'monitor') {
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
      return true;
    }
    const el = document.querySelector(window.location.hash);
    if (el && typeof el.scrollIntoView === 'function') {
      requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
    return true;
  }

  window.addEventListener('hashchange', applyHash);

  setView(currentPage);
  applyHash();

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

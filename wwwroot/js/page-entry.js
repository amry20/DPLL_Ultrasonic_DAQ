(async function bootstrapDaqPage() {
  'use strict';
  // Preserve old waveform bookmarks after merging the instrument into Monitor.
  if (document.documentElement.dataset.page === 'scope') {
    window.location.replace('monitor.html#scopePanel');
    return;
  }
  if (document.documentElement.dataset.page === 'sonication') {
    window.location.replace('monitor.html#sonicationPanel');
    return;
  }
  const page = document.documentElement.dataset.page || 'monitor';
  const validPages = new Set(['monitor', 'scope', 'bode', 'finder', 'matching', 'calibration', 'all']);
  if (!validPages.has(page)) throw new Error('Unknown DAQ page: ' + page);

  try {
    // Standalone entry documents share the canonical shell in index.html.
    if (!document.getElementById('appLayout')) {
      const shellResponse = await fetch('index.html', { cache: 'no-store' });
      if (!shellResponse.ok) throw new Error('Failed to load page shell (HTTP ' + shellResponse.status + ')');
      const shell = new DOMParser().parseFromString(await shellResponse.text(), 'text/html');
      if (!shell.getElementById('appLayout')) throw new Error('Page shell is missing appLayout');
      // Select the destination before mounting the shared shell to avoid a Monitor flash.
      for (const link of shell.querySelectorAll('[data-view-target]')) {
        const active = link.dataset.viewTarget === page;
        link.classList.toggle('active', active);
        if (active) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
      shell.getElementById('appLayout').style.visibility = 'hidden';
      document.body.innerHTML = shell.body.innerHTML;
    }

    const layout = document.getElementById('appLayout');
    const viewFiles = [
      'views/monitor.html?v=20261119-1',
      'views/scope.html?v=20261119-1',
      'views/sonication.html?v=20261207-1',
      'views/bode.html?v=20261119-4',
      'views/finder.html?v=20261119-2',
      'views/matching.html?v=20261125-1',
      'views/calibration.html?v=20261204-1'
    ];
    const scripts = [
      'assets/libs/echart/echarts.min.js',
      'js/signalr.js',
      'js/configuration.js?v=20261119-16',
      'js/ui-preferences.js?v=20261207-1',
      'js/app.js?v=20261207-1',
      'js/capacitor-matching.js?v=20261125-1',
      'js/capacitor-matching-ui.js?v=20261125-1',
      'js/sidebar-nav.js?v=20261207-4'
    ];
    // Current app.js initializes cross-tool controls on boot; retain supporting DOM.
    const fragments = await Promise.all(viewFiles.map(async (url) => {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error('Failed to load ' + url + ' (HTTP ' + response.status + ')');
      return response.text();
    }));
    layout.innerHTML = fragments.join('\n');
    const monitorStage = document.createElement('div');
    const monitorSignals = document.createElement('div');
    const monitorTools = document.createElement('div');
    monitorStage.className = 'monitor-stage';
    monitorStage.dataset.view = 'monitor';
    monitorSignals.className = 'monitor-signals';
    monitorSignals.setAttribute('aria-label', 'Live signal plots');
    monitorTools.className = 'monitor-tools';
    monitorSignals.append(layout.querySelector('.charts-panel'), layout.querySelector('.scope-panel'));
    monitorTools.append(layout.querySelector('.control-panel'), layout.querySelector('.log-panel'), layout.querySelector('.sonic-panel'));
    monitorStage.append(monitorSignals, monitorTools);
    layout.querySelector('.status-panel').after(monitorStage);
    layout.prepend(document.getElementById('workspaceHeroTemplate').content.cloneNode(true));
    for (const src of scripts) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = false;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Failed to load script ' + src));
        document.body.appendChild(script);
      });
    }
    layout.style.visibility = '';
  } catch (error) {
    const layout = document.getElementById('appLayout') || document.body;
    const panel = document.createElement('section');
    panel.className = 'panel status-panel';
    const heading = document.createElement('h2');
    heading.textContent = 'UI Load Error';
    const detail = document.createElement('p');
    detail.textContent = String(error && error.message || error);
    panel.append(heading, detail);
    layout.replaceChildren(panel);
    layout.style.visibility = '';
    console.error(error);
  }
})();

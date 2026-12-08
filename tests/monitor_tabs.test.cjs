const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('telemetry charts and ADC waveform remain visible in every Monitor and Control tab', () => {
  const source = fs.readFileSync(path.join(__dirname, '../wwwroot/js/sidebar-nav.js'), 'utf8');
  const setup = source.slice(0, source.indexOf('  // Keep Compensation Advisor')) + '})();';
  const classList = () => {
    const classes = new Set();
    return {
      contains: name => classes.has(name),
      toggle(name, force) {
        const enabled = force === undefined ? !classes.has(name) : force;
        if (enabled) classes.add(name);
        else classes.delete(name);
        return enabled;
      }
    };
  };
  const makeNode = () => ({ dataset: {}, classList: classList(), children: [],
    addEventListener(name, handler) { this[name] = handler; },
    setAttribute(name, value) { this[name] = value; }, removeAttribute() {},
    appendChild(child) { this.children.push(child); },
    append(child) { this.children.push(child); },
    prepend(child) { this.children.unshift(child); },
    after() {},
    querySelectorAll(selector) { return selector === 'button' ? this.children : []; }
  });
  const selectors = ['.status-panel', '.charts-panel', '.scope-panel', '.sonic-panel', '.control-panel', '.log-panel'];
  const panels = Object.fromEntries(selectors.map(selector => [selector, makeNode()]));
  panels['.monitor-stage'] = makeNode();
  panels['.status-panel'].dataset.view = 'monitor';
  for (const selector of selectors.slice(1)) panels[selector].dataset.view = 'monitor';
  const layout = makeNode();
  layout.querySelector = selector => panels[selector];
  panels['.status-panel'].after = child => layout.children.push(child);
  const sidebar = makeNode();
  const shell = makeNode();
  const link = makeNode();
  link.dataset.viewTarget = 'monitor';
  const document = {
    documentElement: { dataset: { page: 'monitor' } },
    getElementById(id) { return { appSidebar: sidebar, appShell: shell, appLayout: layout }[id] || null; },
    querySelectorAll(selector) { return selector === '.sidebar-link[data-view-target]' ? [link] : Object.values(panels); },
    querySelector() { return null; },
    createElement: makeNode
  };
  const window = { location: { hash: '' }, addEventListener(name, handler) { this[name] = handler; }, dispatchEvent() {} };
  vm.runInNewContext(setup, { document, window, Event: class {}, requestAnimationFrame: callback => callback() });

  const tabs = Object.fromEntries(panels['.monitor-stage'].children[0].children.map(button => [button.dataset.tab, button]));
  for (const name of ['telemetry', 'sonication', 'controller', 'events']) {
    tabs[name].click();
    assert.equal(panels['.charts-panel'].classList.contains('monitor-tab-hidden'), false, name);
    assert.equal(panels['.scope-panel'].classList.contains('monitor-tab-hidden'), false, name);
  }
  tabs.sonication.click();
  assert.equal(panels['.scope-panel'].classList.contains('monitor-tab-hidden'), false);
  assert.equal(panels['.sonic-panel'].classList.contains('monitor-tab-hidden'), false);
  tabs.controller.click();
  assert.equal(panels['.sonic-panel'].classList.contains('monitor-tab-hidden'), true);
  assert.equal(panels['.control-panel'].classList.contains('monitor-tab-hidden'), false);
  window.location.hash = '#scopePanel';
  window.hashchange();
  assert.equal(tabs.telemetry['aria-pressed'], 'true');
  assert.equal(panels['.scope-panel'].classList.contains('monitor-tab-hidden'), false);
});

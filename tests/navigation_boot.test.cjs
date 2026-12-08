const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

for (const page of ['bode', 'finder', 'matching', 'calibration', 'all']) {
  test(`${page} selects its sidebar link before mounting the shell`, async () => {
    const links = ['monitor', page].map(view => ({
      dataset: { viewTarget: view },
      active: view === 'monitor',
      current: view === 'monitor',
      classList: { toggle(name, value) { links.find(link => link.classList === this).active = value; } },
      setAttribute() { this.current = true; },
      removeAttribute() { this.current = false; }
    }));
    let monitorStage;
    const panelNames = ['charts', 'scope', 'control', 'log', 'sonic'];
    const viewPanels = Object.fromEntries(panelNames.map(name => [`.${name}-panel`, { name }]));
    viewPanels['.status-panel'] = { after(stage) { monitorStage = stage; } };
    const layout = {
      style: {}, prepend() {},
      querySelector(selector) { return viewPanels[selector]; }
    };
    let mounted = false;
    const shell = {
      body: { innerHTML: '<shell>' },
      querySelectorAll: () => links,
      getElementById: () => layout
    };
    const document = {
      documentElement: { dataset: { page } },
      getElementById(id) {
        if (id === 'workspaceHeroTemplate') return { content: { cloneNode: () => ({}) } };
        return mounted ? layout : null;
      },
      createElement: () => ({ dataset: {}, setAttribute() {}, append(...children) { this.children = children; } }),
      body: {
        set innerHTML(value) {
          assert.equal(links[0].active, false);
          assert.equal(links[0].current, false);
          assert.equal(links[1].active, true);
          assert.equal(links[1].current, true);
          assert.equal(layout.style.visibility, 'hidden');
          mounted = true;
        },
        appendChild(script) { script.onload(); }
      }
    };
    const source = fs.readFileSync(path.join(__dirname, '../wwwroot/js/page-entry.js'), 'utf8');
    await vm.runInNewContext(source, {
      document, console,
      DOMParser: class { parseFromString() { return shell; } },
      fetch: async () => ({ ok: true, text: async () => '' })
    });
    assert.equal(mounted, true);
    assert.equal(monitorStage.dataset.view, 'monitor');
    assert.deepEqual(monitorStage.children[0].children.map(panel => panel.name), ['charts', 'scope']);
    assert.deepEqual(monitorStage.children[1].children.map(panel => panel.name), ['control', 'log', 'sonic']);
    assert.equal(layout.style.visibility, '');
  });
}

test('legacy sonication page redirects to the combined monitor tab', async () => {
  let destination;
  const source = fs.readFileSync(path.join(__dirname, '../wwwroot/js/page-entry.js'), 'utf8');
  await vm.runInNewContext(source, {
    document: { documentElement: { dataset: { page: 'sonication' } } },
    window: { location: { replace(url) { destination = url; } } },
    fetch() { throw new Error('redirect must happen before shell fetch'); }
  });
  assert.equal(destination, 'monitor.html#sonicationPanel');
});

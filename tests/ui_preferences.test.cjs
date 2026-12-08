const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../wwwroot/js/ui-preferences.js'), 'utf8');
const bootstrap = fs.readFileSync(path.join(__dirname, '../wwwroot/js/page-entry.js'), 'utf8');

function load(storage, initial = {}) {
  const inputs = {};
  for (const [id, value] of Object.entries(initial)) {
    const listeners = {};
    inputs[id] = {
      value,
      dataset: {},
      tagName: id === 'finderObjectiveInput' ? 'SELECT' : 'INPUT',
      options: id === 'finderObjectiveInput' ? [{ value: 'current_peak' }, { value: 'phase_zero' }] : [],
      addEventListener(name, callback) { listeners[name] = callback; },
      fire(name) { listeners[name](); }
    };
  }
  vm.runInNewContext(source, {
    document: { getElementById: id => inputs[id] || null },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    },
    console
  });
  return inputs;
}

test('user values survive reload and keep firmware defaults from overwriting saved ranges', () => {
  const storage = new Map();
  const fields = {
    bodeStartFreqInput: '27000', calStopFreqInput: '40000',
    sonicOnTimeInput: '100', finderObjectiveInput: 'current_peak'
  };
  const first = load(storage, fields);
  first.bodeStartFreqInput.value = '28100';
  first.bodeStartFreqInput.fire('input');
  first.bodeStartFreqInput.value = '28200';
  first.bodeStartFreqInput.fire('input');
  first.sonicOnTimeInput.value = '250';
  first.sonicOnTimeInput.fire('change');
  first.finderObjectiveInput.value = 'phase_zero';
  first.finderObjectiveInput.fire('change');

  const reloaded = load(storage, fields);
  assert.equal(reloaded.bodeStartFreqInput.value, '28200');
  assert.equal(reloaded.bodeStartFreqInput.dataset.userEdited, 'true');
  assert.equal(reloaded.sonicOnTimeInput.value, '250');
  assert.equal(reloaded.finderObjectiveInput.value, 'phase_zero');
  assert.equal(reloaded.calStopFreqInput.value, '40000');
  assert.equal(reloaded.calStopFreqInput.dataset.userEdited, undefined);
});

test('invalid saved select value is ignored and preferences load before app', () => {
  const storage = new Map([['dpll.uiPreferences.v1', JSON.stringify({ finderObjectiveInput: 'invalid' })]]);
  const fields = load(storage, { finderObjectiveInput: 'current_peak' });
  assert.equal(fields.finderObjectiveInput.value, 'current_peak');
  assert.ok(bootstrap.indexOf('js/ui-preferences.js') < bootstrap.indexOf('js/app.js'));
});

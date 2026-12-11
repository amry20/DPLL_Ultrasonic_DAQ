'use strict';
// Runs the shipped browser logic and controls with a small DOM/hub test double.
// No hardware measurements or simulated analogue traces are claimed here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const DpllConfig = require('../wwwroot/js/configuration.js');
const appSource = fs.readFileSync(path.join(__dirname, '../wwwroot/js/app.js'), 'utf8');
const appWithoutBoot = appSource.slice(0, appSource.indexOf('// ---------------- Boot ----------------'));

function configuration(overrides = {}) {
  return {
    FirmwareVersion: 'DPLL v2.0.1 build=test123', ReadbackComplete: true,
    GeneratorSource: 0, Kp: 0.00000200000022, Ki: 0.0002, Kd: 0,
    CenterVoltage: 1.654321, TargetPhase: 0, MaxSlew: 30,
    LoopPeriodMs: 20, LockThresholdNs: 500, LockHoldCycles: 10,
    LockMemoryTimeoutMs: 5000, StreamPeriodMs: 10, SignalLossBehavior: 0,
    DdsMcoClock: 0, DdsCenterFreq: 28000.1234, DdsMinFreq: 20000, DdsMaxFreq: 40000,
    ReferenceCaptureEdge: 0, ZcdCaptureEdge: 0, TrackingDirection: 0,
    ManualMode: false, ...overrides,
  };
}

function fixture(cfg = configuration(), storage = new Map()) {
  const elements = new Map();
  const calls = [];
  const logs = [];
  function element(id) {
    if (!elements.has(id)) {
      let value = '';
      elements.set(id, {
        get value() { return value; }, set value(v) { value = String(v); },
        textContent: '', hidden: false, disabled: false, className: '', dataset: {},
        style: {},
        listeners: {}, classList: {
          toggle() {},
          add(c) {},
          remove(c) {}
        },
        addEventListener(type, handler) { this.listeners[type] = handler; },
        appendChild() {}, removeChild() {}, replaceChildren() {},
        insertRow() { return { insertCell() { return { textContent: '' }; } }; },
        querySelector() { return null; },
      });
    }
    return elements.get(id);
  }
  const context = vm.createContext({
    DpllConfig, performance: { now: () => 0 }, setInterval: () => 1, clearInterval() {}, setTimeout() {},
    sessionStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    signalR: { HubConnectionState: { Connected: 'Connected' } },
    document: { getElementById: element, createElement: () => element('log-entry') },
    recordLog: (level, message) => logs.push({ level, message }),
    hubInvoke: async (method, patch, ...rest) => {
      const callObj = { method, patch: patch === undefined ? undefined : JSON.parse(JSON.stringify(patch)) };
      if (rest.length > 0) {
        callObj.extra = rest.map(r => JSON.parse(JSON.stringify(r)));
      }
      calls.push(callObj);
      if (method === 'PrepareSweep') return 'test-sweep-token';
      return true;
    },
  });
  vm.runInContext(appWithoutBoot, context);
  vm.runInContext("log = recordLog; state.connected = true; connection = { state: 'Connected', invoke: (...args) => hubInvoke(...args) };", context);
  const run = (code) => vm.runInContext(code, context);
  const load = (next) => { context.nextConfig = next; run('onConfiguration(nextConfig)'); };
  load(cfg);
  return { element, calls, logs, run, load, context };
}

function sample(overrides = {}) {
  return { ReferenceFrequencyHz: 28000, PhaseErrorNs: 0, DACVoltage_V: 1.65,
    LockStatus: 3, PhaseStale: 0, EepromStatus: 1, DdsStatus: 0xC2, ...overrides };
}

// Before: every populated field was sent, including restart-sensitive centers/clock.
test('unchanged Apply sends no patch, even when displayed floats are rounded', async () => {
  const f = fixture();
  assert.equal(f.element('centerInput').value, '1.654');
  await f.run('onApplyConfig()');
  assert.equal(f.calls.length, 0);
  assert.match(f.logs.at(-1).message, /No configuration changes/);
});

test('one gain edit sends only that gain and its expected source', async () => {
  const f = fixture();
  f.element('kpInput').value = '0.000003';
  await f.run('onApplyConfig()');
  assert.deepEqual(f.calls, [{ method: 'ApplyConfiguration', patch: { Kp: 0.000003, ExpectedGeneratorSource: 0 } }]);
});

test('reverting an edit, or changing numeric formatting, produces no writes', async () => {
  const f = fixture();
  f.element('kpInput').value = '0.0002';
  f.element('kpInput').value = '0.00000200';
  f.element('ddsMcoClockInput').value = '00';
  await f.run('onApplyConfig()');
  assert.equal(f.calls.length, 0);
});

// Before: old DAC gains were sent before selecting DDS, then displayed in DDS units.
test('source switch sends source only and reads the new bank before editing gains', async () => {
  const f = fixture();
  f.element('kpInput').value = '0.000009'; // unsaved DAC gain must not become a DDS gain
  f.element('centerInput').value = '1.7';
  f.element('generatorSourceInput').value = '1';
  f.element('generatorSourceInput').listeners.change();
  assert.equal(f.element('kpInput').disabled, true);
  assert.equal(f.element('kpUnit').textContent, '(V/ns)');
  assert.match(f.element('sourceChangeHint').textContent, /switches source only/);
  f.context.hubInvoke = async (method, patch) => {
    f.calls.push({ method, patch: JSON.parse(JSON.stringify(patch)) });
    f.load(configuration({ GeneratorSource: 1, Kp: 0.075, Ki: 0.25, Kd: 0.001, MaxSlew: 20000 }));
    return true;
  };
  await f.run('onApplyConfig()');
  assert.deepEqual(f.calls[0], { method: 'ApplyConfiguration', patch: { GeneratorSource: 1, ExpectedGeneratorSource: 0 } });
  assert.equal(f.element('kpInput').value, '0.0750000');
  assert.equal(f.element('kpInput').disabled, false);
  assert.equal(f.element('kpUnit').textContent, '(Hz/ns)');
  assert.equal(f.element('kiUnit').textContent, '(Hz/(ns·s))');
  assert.equal(f.element('kdUnit').textContent, '(Hz·s/ns)');
  f.element('kpInput').value = '0.08';
  await f.run('onApplyConfig()');
  assert.deepEqual(f.calls[1].patch, { Kp: 0.08, ExpectedGeneratorSource: 1 });
});

test('source modal cancel returns to the confirmed bank without writing', () => {
  const f = fixture();
  f.element('generatorSourceInput').value = '1';
  f.element('generatorSourceInput').listeners.change();
  f.element('modalCancelBtn').listeners.click();
  assert.equal(f.element('generatorSourceInput').value, '0');
  assert.equal(f.element('kpInput').disabled, false);
  assert.equal(f.calls.length, 0);
});

test('switching to PWM Dither triggers critical hardware verification warning modal', () => {
  const f = fixture(); // confirmed is 0 (DAC)
  f.element('generatorSourceInput').value = '2';
  f.element('generatorSourceInput').listeners.change();
  assert.equal(f.element('jumperModal').hidden, false);
  assert.match(f.element('modalSourceText').textContent, /PWM Dither/);
  assert.match(f.element('modalReqText').innerHTML, /PA8/);
  assert.match(f.element('modalReqText').innerHTML, /PA0/);
  assert.match(f.element('modalReqText').innerHTML, /Gate Driver/);
  f.element('modalConfirmBtn').listeners.click();
  assert.equal(f.element('jumperModal').hidden, true);
  assert.match(f.logs.at(-1).message, /PWM Dither/);
});

test('negative gains are rejected visibly; direction is an explicit field', async () => {
  const f = fixture();
  f.element('kpInput').value = '-0.000002';
  await f.run('onApplyConfig()');
  assert.equal(f.calls.length, 0);
  assert.equal(f.logs.at(-1).level, 'error');
  assert.match(f.logs.at(-1).message, /Kp/);
  f.load(configuration());
  f.element('trackingDirectionInput').value = '1';
  await f.run('onApplyConfig()');
  assert.deepEqual(f.calls[0].patch, { TrackingDirection: 1 });
});

test('edge edits preserve the unedited edge through a partial patch', async () => {
  const f = fixture();
  f.element('zcdCaptureEdgeInput').value = '1';
  await f.run('onApplyConfig()');
  assert.deepEqual(f.calls[0].patch, { ZcdCaptureEdge: 1 });
});

test('old firmware leaves unsupported controls unknown without writing default polarity', async () => {
  const f = fixture(configuration({ FirmwareVersion: 'DPLL v2.0.0', ReferenceCaptureEdge: null, ZcdCaptureEdge: null, TrackingDirection: null }));
  for (const id of ['referenceCaptureEdgeInput', 'zcdCaptureEdgeInput', 'trackingDirectionInput']) {
    assert.equal(f.element(id).value, '');
    assert.equal(f.element(id).disabled, true);
  }
  assert.equal(f.element('applyCfgBtn').disabled, false);
  f.element('targetInput').value = '10';
  await f.run('onApplyConfig()');
  assert.deepEqual(f.calls[0].patch, { TargetPhase: 10 });
});

test('incomplete readback never exposes a mixed source and gain bank for Apply', async () => {
  const f = fixture();
  f.load(configuration({ GeneratorSource: 1, Kp: 12, ReadbackComplete: false }));
  assert.equal(f.element('applyCfgBtn').disabled, true);
  assert.equal(f.element('kpInput').value, '0.0000020');
  assert.equal(f.element('kpUnit').textContent, '(V/ns)');
  await f.run('onApplyConfig()');
  assert.equal(f.calls.length, 0);
});

test('firmware version and build identity are visible without interpreting version as capability', () => {
  const f = fixture();
  assert.equal(f.element('firmwareVersion').textContent, 'DPLL v2.0.1 build=test123');
});

// Before: 0xC2 was DDS ERR because inversion bit was part of hardware status.
test('DDS hardware, direction and active source flags decode independently in the actual status UI', () => {
  const f = fixture();
  for (const hardware of [0, 1, 2]) for (const inverted of [false, true]) for (const active of [false, true]) {
    const DdsStatus = hardware | (inverted ? 0x40 : 0) | (active ? 0x80 : 0);
    const decoded = DpllConfig.decodeDdsStatus(DdsStatus);
    assert.deepEqual(decoded, { hardware, ready: hardware > 0, verified: hardware === 2, inverted, active });
    f.context.nextSample = sample({ DdsStatus });
    f.run('updateStatus(nextSample)');
    assert.equal(f.element('ddsBadge').className, hardware ? 'badge badge-ok' : 'badge badge-danger');
    assert.match(f.element('trackingDirectionStatus').textContent, inverted ? /Inverted/ : /Normal/);
  }
  assert.equal(DpllConfig.decodeDdsStatus(0x7F).ready, false);
});

test('controller MANUAL=4 is displayed and lock state is not recomputed from instantaneous phase', () => {
  const f = fixture();
  f.context.nextSample = sample({ LockStatus: 4 });
  f.run('updateStatus(nextSample)');
  assert.equal(f.element('lockStateText').textContent, 'MANUAL');
  assert.equal(f.element('manualFlag').hidden, false);
  f.context.nextSample = sample({ LockStatus: 2, PhaseErrorNs: 0 });
  f.run('updateStatus(nextSample)');
  assert.equal(f.element('lockStateText').textContent, 'TRACK');
  assert.equal(f.element('manualFlag').hidden, true);
});

test('failed hub Apply never logs a confirmed settings write', async () => {
  const f = fixture();
  f.context.hubInvoke = async () => { throw new Error('readback timed out'); };
  f.element('targetInput').value = '42';
  await f.run('onApplyConfig()');
  assert.equal(f.logs.some(x => x.level === 'ok' && /confirmed/.test(x.message)), false);
  assert.match(f.logs.at(-1).message, /not confirmed/);
});

test('invalid integers and reversed DDS bounds are rejected before any hub write', async () => {
  const f = fixture();
  f.element('loopInput').value = '1.5';
  await f.run('onApplyConfig()');
  assert.equal(f.calls.length, 0);
  f.load(configuration());
  f.element('ddsMinInput').value = '45000';
  await f.run('onApplyConfig()');
  assert.equal(f.calls.length, 0);
  assert.match(f.logs.at(-1).message, /minimum/);
});

test('zero lock threshold is rejected before sending a setter the firmware would ignore', async () => {
  const f = fixture();
  f.element('thrInput').value = '0';
  await f.run('onApplyConfig()');
  assert.equal(f.calls.length, 0);
  assert.equal(f.logs.at(-1).level, 'error');
  assert.match(f.logs.at(-1).message, /LockThresholdNs/);
});

test('frequency calibration sweep records missing fresh telemetry instead of a false measurement', async () => {
  let virtualTime = 0;
  let exportedBlob;
  const elements = new Map();
  const calls = [];
  const logs = [];
  function element(id) {
    if (!elements.has(id)) {
      let value = '';
      elements.set(id, {
        get value() { return value; }, set value(v) { value = String(v); },
        textContent: '', hidden: false, disabled: false, className: '', dataset: {}, style: {},
        listeners: {}, classList: { toggle() {}, add() {}, remove() {} },
        setAttribute() {},
        addEventListener(type, handler) { this.listeners[type] = handler; },
        click() {},
        appendChild() {}, removeChild() {}, replaceChildren() {},
        insertRow() { return { insertCell() { return { textContent: '' }; } }; },
        querySelector() { return null; },
      });
    }
    return elements.get(id);
  }
  const context = vm.createContext({
    DpllConfig,
    performance: { now: () => (virtualTime += 50) },
    setInterval() {},
    setTimeout: (fn) => fn(),
    Blob,
    URL: {
      createObjectURL(blob) { exportedBlob = blob; return 'blob:test'; },
      revokeObjectURL() {}
    },
    signalR: { HubConnectionState: { Connected: 'Connected' } },
    document: {
      getElementById: element,
      createElement: () => element('row'),
      body: { appendChild() {}, removeChild() {} }
    },
    recordLog: (level, message) => logs.push({ level, message }),
    hubInvoke: async (method, patch) => {
      calls.push({ method, patch });
      return true;
    },
  });

  vm.runInContext(appWithoutBoot, context);
  vm.runInContext("log = recordLog; state.connected = true; connection = { state: 'Connected', invoke: (...args) => hubInvoke(...args) };", context);
  const run = (code) => vm.runInContext(code, context);

  // Set calibration inputs: 20000 to 22000 in 1000 Hz steps (3 steps: 20000, 21000, 22000)
  element('calStartFreqInput').value = '20000';
  element('calStopFreqInput').value = '22000';
  element('calStepFreqInput').value = '1000';
  element('calSettleTimeInput').value = '50';

  // A pre-sweep status frame must not be reused as a fresh measurement.
  run(`
    state.telemetry = { ReferenceFrequencyHz: 20000.5, PhaseErrorNs: 0, DACVoltage_V: 1.65, LockStatus: 3 };
  `);

  await run('startCalibrationSweep()');

  // Verify SetManualFrequency calls
  const freqCalls = calls.filter(c => c.method === 'SetManualFrequency');
  assert.equal(freqCalls.length, 3);
  assert.equal(freqCalls[0].patch, 20000);
  assert.equal(freqCalls[1].patch, 21000);
  assert.equal(freqCalls[2].patch, 22000);

  // Check state results
  const results = run('calState.results');
  assert.equal(results.length, 3);
  assert.equal(results[0].target, 20000);
  assert.equal(results[1].target, 21000);
  assert.equal(results[2].target, 22000);
  assert.equal(results[0].status, 'NO_DATA');
  assert.equal(results[0].measured, null);
  assert.equal(results[0].sampleCount, 0);
  assert.equal(element('downloadCalCsvBtn').disabled, false);
  assert.match(logs.at(-1).message, /Review missing telemetry/);

  element('calStartFreqInput').value = '1000';
  run('onDownloadCalibrationCsv()');
  const csv = await exportedBlob.text();
  assert.match(csv, /# Target Range: 20000 Hz - 22000 Hz/);
  assert.match(csv, /REF input frequency is not a direct DDS output measurement/);
  assert.match(csv, /Reference_Input_Frequency_Hz,Reference_Minus_Target_Hz/);
  assert.match(csv, /1,20000\.00,,,,50,0,NO_DATA/);

  // A rejected frequency command must not produce a measurement for that step.
  context.hubInvoke = async (method) => {
    if (method === 'SetManualFrequency') throw new Error('device rejected frequency');
    return true;
  };
  await run('startCalibrationSweep()');
  assert.equal(run('calState.results.length'), 0);
  assert.equal(run('calState.runStatus'), 'stopped');
  assert.match(element('calValidationMessage').textContent, /device rejected frequency/);
  assert.equal(element('calValidationMessage').hidden, false);
  assert.match(logs.at(-1).message, /device rejected frequency/);
});

test('frequency calibration rejects excessive or invalid plans before hardware writes', async () => {
  const f = fixture();
  f.element('calStartFreqInput').value = '1000';
  f.element('calStopFreqInput').value = '500000';
  f.element('calStepFreqInput').value = '1';
  f.element('calSettleTimeInput').value = '50';
  await f.run('startCalibrationSweep()');
  assert.equal(f.calls.filter(c => c.method === 'SetManualFrequency').length, 0);
  assert.match(f.element('calValidationMessage').textContent, /limit is 2,000/);
  assert.equal(f.element('calValidationMessage').hidden, false);

  f.element('calStepFreqInput').value = '0';
  await f.run('startCalibrationSweep()');
  assert.match(f.element('calValidationMessage').textContent, /Step size/);
  assert.equal(f.calls.filter(c => c.method === 'SetManualFrequency').length, 0);
});

test('pulse sonication controller starts, stops, and handles live status frames', async () => {
  const f = fixture();
  f.element('sonicOnTimeInput').value = '150';
  f.element('sonicRestTimeInput').value = '250';
  f.element('sonicCyclesInput').value = '5';
  f.element('sonicOnTimeInput').listeners.input();

  assert.equal(f.element('sonicCalcDisplay').textContent, '37.5% duty (400 ms period)');

  // Test Start Sonication click
  await f.element('startSonicBtn').listeners.click();
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].method, 'StartSonication');
  assert.equal(f.calls[0].patch, 150);
  assert.deepEqual(f.calls[0].extra, [250, 5]);
  assert.equal(f.calls[1].method, 'TriggerAdcSnapshot');
  assert.equal(f.element('scopeContinuousCheck').checked, true);

  // Simulate active ON status frame
  f.run('onSonicationStatus({ state: 1, currentCycle: 1, targetCycles: 5, remainingMs: 120, elapsedMs: 30 })');
  assert.equal(f.element('sonicStatusChip').textContent, 'SONICATION ON');
  assert.equal(f.element('startSonicBtn').disabled, true);
  assert.equal(f.element('stopSonicBtn').disabled, false);
  assert.equal(f.element('sonicProgressCycleText').textContent, 'Cycle 1 / 5 \u2014 ON');
  assert.match(f.element('sonicProgressTimeText').textContent, /Phase Remaining: 120 ms/);

  // Simulate REST status frame
  f.run('onSonicationStatus({ state: 2, currentCycle: 1, targetCycles: 5, remainingMs: 200, elapsedMs: 200 })');
  assert.equal(f.element('sonicStatusChip').textContent, 'RESTING');

  // Test Stop Sonication click
  await f.element('stopSonicBtn').listeners.click();
  assert.equal(f.calls.length, 3);
  assert.equal(f.calls[2].method, 'StopSonication');

  // Simulate IDLE status frame
  f.run('onSonicationStatus({ state: 0, currentCycle: 0, targetCycles: 5, remainingMs: 0, elapsedMs: 2000 })');
  assert.equal(f.element('sonicStatusChip').textContent, 'IDLE');
  assert.equal(f.element('startSonicBtn').disabled, false);
  assert.equal(f.element('stopSonicBtn').disabled, true);
  assert.equal(f.element('scopeContinuousCheck').checked, false);
});

test('sonication requires explicit cycle count and stays disabled offline', async () => {
  const f = fixture();
  f.element('sonicOnTimeInput').value = '150';
  f.element('sonicRestTimeInput').value = '250';
  f.element('sonicCyclesInput').value = '';
  await f.element('startSonicBtn').listeners.click();
  assert.equal(f.calls.length, 0);
  assert.equal(f.element('sonicInputError').hidden, false);
  assert.match(f.element('sonicInputError').textContent, /Cycles/);

  f.element('sonicCyclesInput').value = '0';
  await f.element('startSonicBtn').listeners.click();
  const startCall = f.calls.find(c => c.method === 'StartSonication');
  assert.deepEqual(startCall.extra, [250, 0]);

  f.run('onConnectionState(0, null)');
  f.run('onSonicationStatus({ state: 0, currentCycle: 0, targetCycles: 0, remainingMs: 0, elapsedMs: 0 })');
  assert.equal(f.element('startSonicBtn').disabled, true);
  const count = f.calls.length;
  await f.element('startSonicBtn').listeners.click();
  assert.equal(f.calls.length, count);
});

test('Bode rejects server-incompatible limits and retries a failed stop', async () => {
  const f = fixture(configuration({ DdsMaxFreq: 150000 }));
  assert.equal(f.element('bodeStopFreqInput').value, '100000');
  f.element('bodeStartFreqInput').value = '27000';
  f.element('bodeStopFreqInput').value = '120000';
  f.element('bodeStepFreqInput').value = '100';
  f.element('bodePulseOnInput').value = '60';
  f.element('bodeRestGapInput').value = '150';
  await f.run('startBodeSweep()');
  assert.equal(f.calls.length, 0);
  assert.equal(f.element('bodeInputError').hidden, false);
  assert.match(f.element('bodeInputError').textContent, /100000 Hz/);

  f.run('bodeState.running = true');
  f.context.hubInvoke = async () => { throw new Error('stop rejected'); };
  await f.run('stopBodeSweep()');
  assert.equal(f.element('stopBodeBtn').disabled, false);
  assert.match(f.element('bodeProgressText').textContent, /Retry Stop Sweep/);
  assert.match(f.logs.at(-1).message, /stop rejected/);
});

test('bode phase response sweep invokes StartBodeSweep, plots points in deg/ns, and detects crossings', async () => {
  const f = fixture();
  f.element('bodeStartFreqInput').value = '28000';
  f.element('bodeStopFreqInput').value = '28200';
  f.element('bodeStepFreqInput').value = '100';
  f.element('bodePulseOnInput').value = '60';
  f.element('bodeRestGapInput').value = '150';
  f.element('bodeStartFreqInput').listeners.input();

  assert.match(f.element('bodeCalcDisplay').textContent, /3 steps/);

  await f.element('startBodeBtn').listeners.click();
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].method, 'PrepareSweep');
  assert.equal(f.calls[0].patch, false);
  assert.equal(f.calls[1].method, 'StartBodeSweep');
  assert.equal(f.calls[1].patch, 28000);
  assert.deepEqual(f.calls[1].extra, [28200, 100, 60, 150, 'test-sweep-token']);

  // Simulate 3 BodeSweepPoint frames crossing 0 deg and 600 ns target phase
  f.run('state.config = { TargetPhase: 600 }');
  f.run('onBodeSweepPoint({ State: 1, Valid: 1, StepIndex: 1, TotalSteps: 3, SampleCount: 30, TargetFreqHz: 28000, MeasuredFreqHz: 28000, PhaseDiffNs: -1000, PhaseDegrees: -10 })');
  f.run('onBodeSweepPoint({ State: 1, Valid: 1, StepIndex: 2, TotalSteps: 3, SampleCount: 32, TargetFreqHz: 28100, MeasuredFreqHz: 28100, PhaseDiffNs: 200, PhaseDegrees: 2 })');
  f.run('onBodeSweepPoint({ State: 0, Valid: 1, StepIndex: 3, TotalSteps: 3, SampleCount: 31, TargetFreqHz: 28200, MeasuredFreqHz: 28200, PhaseDiffNs: 1000, PhaseDegrees: 10 })');

  assert.equal(f.run('bodeState.running'), false);
  assert.equal(f.run('bodeState.results.length'), 3);
  assert.equal(f.element('bodeStatusChip').textContent, 'Complete');
  assert.equal(f.element('downloadBodeCsvBtn').disabled, false);
  assert.match(f.element('bodeZeroCrossText').textContent, /28083\.3 Hz/);
  assert.match(f.element('bodeTargetCrossText').textContent, /28150\.0 Hz/);

  // Toggle unit to nanoseconds
  f.element('bodeUnitNsBtn').listeners.click();
  assert.equal(f.run('bodeState.unit'), 'ns');
  assert.equal(f.element('bodeChartUnitLabel').textContent, '(ns vs Hz)');

  // Test snapshot copy & PNG export buttons enabled and functional
  assert.equal(f.element('copyBodeImgBtn').disabled, false);
  assert.equal(f.element('downloadBodeImgBtn').disabled, false);
  f.run("state.charts = { bode: { setOption() {}, getDataURL: () => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' } }");
  await f.element('downloadBodeImgBtn').listeners.click();
  assert.match(f.logs.at(-1).message, /Plot PNG exported: bode_phase_plot_ns_/);

  // Test clicking/selecting a point on the Bode plot and using it as Target Phase / Center Frequency
  f.run('selectBodePoint(bodeState.results[2])');
  assert.equal(f.element('bodeSelectedPointBar').hidden, false);
  assert.match(f.element('bodeSelectedPointText').textContent, /28200\.0 Hz/);
  assert.match(f.element('bodeSelectedPointText').textContent, /\+10\.00°/);
  assert.match(f.element('bodeSelectedPointText').textContent, /\+1000\.0 ns/);

  f.element('bodeUseTargetPhaseBtn').listeners.click();
  assert.equal(f.element('targetInput').value, '1000.0');

  f.element('bodeUseCenterFreqBtn').listeners.click();
  assert.equal(f.element('ddsCenterInput').value, '28200');
});

test('completed phase sweep restores plot, candidate, and export controls without starting hardware', async () => {
  const storage = new Map();
  const cfg = configuration({ TargetPhase: 600 });
  const phase = fixture(cfg, storage);
  const start = f => {
    f.element('bodeStartFreqInput').value = '28000';
    f.element('bodeStopFreqInput').value = '28200';
    f.element('bodeStepFreqInput').value = '10';
    return f.element('startBodeBtn').listeners.click();
  };
  const point = (f, step, status, phaseDeg, phaseNs) => f.run(`onBodeSweepPoint({
    State: ${status}, Valid: 1, StepIndex: ${step}, TotalSteps: 21, SampleCount: 30,
    TargetFreqHz: ${27990 + step * 10}, MeasuredFreqHz: ${27990 + step * 10},
    PhaseDiffNs: ${phaseNs}, PhaseDegrees: ${phaseDeg}, CurrentMagnitude_mA: ${1000 + step}
  })`);
  phase.run("bodeState.finderObjective = 'phase_zero'");
  await start(phase);
  point(phase, 1, 1, -10.4, -832);
  assert.equal(storage.size, 0, 'partial data must not be saved as complete');
  for (let i = 1; i <= 20; i++) point(phase, i + 1, i === 20 ? 0 : 1, i - 10.4, (i - 10.4) * 80);
  const expectedCandidate = phase.run('bodeState.coarseCandidate.frequencyHz');

  const back = fixture(configuration(), storage);
  back.run('state.charts = { bode: { setOption(opts) { globalThis.drawnSweep = opts; } } }; restoreCompletedPhaseSweep()');
  assert.equal(back.calls.length, 0);
  assert.equal(back.run('bodeState.running'), false);
  assert.equal(back.run('bodeState.coarseCandidate.frequencyHz'), expectedCandidate);
  assert.equal(back.run('drawnSweep.series[0].data.length'), 21);
  assert.match(back.element('bodeTargetCrossText').textContent, /28179\.0 Hz/);
  assert.equal(back.element('bodeStatusChip').textContent, 'Complete');
  assert.equal(back.element('downloadBodeCsvBtn').disabled, false);

  point(back, 3, 0, 20, 2000); // An unsolicited terminal frame must not alter restored data.
  assert.equal(back.run('bodeState.coarseResults.length'), 21);
  await start(back);
  point(back, 1, 1, -10, -1000);
  back.run('onBodeSweepPoint({ State: 2 })');
  const afterAbort = fixture(cfg, storage);
  afterAbort.run('restoreCompletedPhaseSweep()');
  assert.equal(afterAbort.run('bodeState.coarseResults.length'), 21);
  afterAbort.element('clearBodeBtn').listeners.click();
  const afterClear = fixture(cfg, storage);
  afterClear.run('restoreCompletedPhaseSweep()');
  assert.equal(afterClear.run('bodeState.coarseResults.length'), 0);
});

test('Phase Sweep shows and restores a ZCD candidate without an invented current reading', async () => {
  const storage = new Map();
  const cfg = configuration({ PhaseSource: 0 });
  const f = fixture(cfg, storage);
  f.element('bodeStartFreqInput').value = '33000';
  f.element('bodeStopFreqInput').value = '33010';
  f.element('bodeStepFreqInput').value = '10';
  await f.element('startBodeBtn').listeners.click();
  f.run('onBodeSweepPoint({ State: 1, Valid: 1, StepIndex: 1, TotalSteps: 2, TargetFreqHz: 33000, PhaseDegrees: -2 })');
  f.run('onBodeSweepPoint({ State: 0, Valid: 1, StepIndex: 2, TotalSteps: 2, TargetFreqHz: 33010, PhaseDegrees: 3 })');
  assert.match(f.element('bodeResonanceCandidateText').textContent, /33004\.0 Hz.*REF–ZCD phase.*current unavailable/);
  const back = fixture(configuration({ PhaseSource: 1 }), storage);
  back.run('restoreCompletedPhaseSweep()');
  assert.match(back.element('bodeResonanceCandidateText').textContent, /33004\.0 Hz.*REF–ZCD/);
});

test('a tentative ZCD phase minimum is displayed and never starts refinement', async () => {
  const storage = new Map();
  const f = fixture(configuration({ PhaseSource: 0 }), storage);
  f.element('bodeStartFreqInput').value = '33520';
  f.element('bodeStopFreqInput').value = '33560';
  f.element('bodeStepFreqInput').value = '10';
  await f.element('startBodeBtn').listeners.click();
  [20.8124, 14.4811, 11.4537, 13.8188, 14.5149].forEach((phaseDeg, i) => {
    f.run(`onBodeSweepPoint({ State: ${i === 4 ? 0 : 1}, Valid: 1, StepIndex: ${i + 1},
      TotalSteps: 5, TargetFreqHz: ${33520 + i * 10}, PhaseDegrees: ${phaseDeg}, CurrentMagnitude_mA: 0 })`);
  });
  assert.match(f.element('bodeResonanceCandidateText').textContent, /Tentative phase minimum.*33540\.0 Hz/);
  assert.equal(f.run('bodeState.zeroCrossFreqHz'), null);
  assert.equal(f.element('trueResonanceFinderBtn').disabled, true);
  const count = f.calls.length;
  await f.run('runTrueResonanceFinder()');
  assert.equal(f.calls.length, count);
  const back = fixture(configuration({ PhaseSource: 1 }), storage);
  back.run('restoreCompletedPhaseSweep()');
  assert.match(back.element('bodeResonanceCandidateText').textContent, /Tentative phase minimum.*33540\.0 Hz/);
  assert.equal(back.element('trueResonanceFinderBtn').disabled, true);
});

test('sweep choice survives navigation and readback, and only Apply writes it', async () => {
  const storage = new Map();
  const cfg = configuration({ GeneratorSource: 2 });
  const sweep = fixture(cfg, storage);
  sweep.run('bodeState.selectedPoint = { target: 33510.45, phaseNs: 125.3, phaseDeg: 1.5 }');
  sweep.element('bodeUseCenterFreqBtn').listeners.click();
  sweep.element('bodeUseTargetPhaseBtn').listeners.click();
  assert.equal(sweep.calls.length, 0);

  const monitor = fixture(cfg, storage);
  monitor.load(cfg);
  assert.equal(monitor.element('ddsCenterInput').value, '33510.45');
  assert.equal(monitor.element('targetInput').value, '125.3');
  assert.match(monitor.element('configReadbackStatus').textContent, /Pending from Phase Sweep/);
  assert.equal(monitor.calls.length, 0);
  await monitor.run('onApplyConfig()');
  assert.deepEqual(monitor.calls, [{
    method: 'ApplyConfiguration', patch: { DdsCenterFreq: 33510.45, TargetPhase: 125.3 }
  }]);

  monitor.load({ ...cfg, DdsCenterFreq: Math.fround(33510.45), TargetPhase: Math.fround(125.3) });
  assert.equal(storage.size, 0);
  assert.equal(fixture({ ...cfg, DdsCenterFreq: 33900 }, storage).element('ddsCenterInput').value, '33900');
});

test('target crossing transfers only the center frequency and not to another generator source', async () => {
  const storage = new Map();
  const cfg = configuration({ GeneratorSource: 2 });
  const sweep = fixture(cfg, storage);
  sweep.run('bodeState.targetCrossFreqHz = 33610.255');
  sweep.element('bodeApplyCenterBtn').listeners.click();
  assert.equal(sweep.calls.length, 0);
  assert.equal(fixture(configuration({ GeneratorSource: 1 }), storage).element('ddsCenterInput').value, String(cfg.DdsCenterFreq));
  const monitor = fixture(cfg, storage);
  assert.equal(Number(monitor.element('ddsCenterInput').value), Number((33610.255).toFixed(2)));
  assert.equal(monitor.element('targetInput').value, '0.0');
});

test('ADC waveform snapshot updates UI metrics and triggers hub request', async () => {
  const f = fixture();
  f.element('scopeCaptureBtn').listeners.click();
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].method, 'TriggerAdcSnapshot');

  // Simulate incoming Channel 0 (PC4 Current) snapshot frame
  f.run('onAdcSnapshot({ channel: 0, sampleCount: 4, sampleRateHz: 750000, driveFreqHz: 33500, vRefVolts: 1.65, frontEndAtten: 0.3333, vPeak: 1.25, vMid: 1.65, vMin: 0.40, vMax: 2.90, vBurdenPk: 3.75, timeUs: [0, 1.33, 2.67, 4.0], voltageVolts: [1.65, 2.90, 1.65, 0.40] })');

  assert.match(f.element('scopeVpkText').textContent, /1\.25 V \(2\.50 Vpp\)/);
  assert.match(f.element('scopeVmidText').textContent, /1\.65 V/);
  assert.match(f.element('scopeVburdenText').textContent, /3\.75 V pk/);
  assert.match(f.element('scopeFreqText').textContent, /33500 Hz/);
  assert.equal(f.element('scopeClipBadge').style.display, 'none');

  // Simulate clipping frame
  f.run('onAdcSnapshot({ channel: 0, sampleCount: 4, sampleRateHz: 750000, driveFreqHz: 33500, vRefVolts: 1.65, frontEndAtten: 0.3333, vPeak: 1.65, vMid: 1.65, vMin: 0.01, vMax: 3.29, vBurdenPk: 4.95, timeUs: [0, 1.33, 2.67, 4.0], voltageVolts: [1.65, 3.29, 1.65, 0.01] })');
  assert.equal(f.element('scopeClipBadge').style.display, 'inline-block');
});

'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../wwwroot/js/app.js'), 'utf8');
const algorithm = source.slice(source.indexOf('function detectBodeResonanceCandidate('), source.indexOf('function planFinderSweep('));
const planner = source.slice(source.indexOf('function planFinderSweep('), source.indexOf('function updateFinderPreview('));
test('fine chart retains every stage and uses a scrollable legend', () => {
  let plotted;
  const c = { updateFineExportButtons() {}, state: { charts: { bode: { setOption() {} }, fineBode: { setOption(option) { plotted = option; } } } },
    bodeState: { unit: 'deg', coarseResults: [], fineResults: Array.from({ length: 49 }, (_, i) => ({
      valid: true, target: 33000 + i, currentMa: 1000, phaseDeg: 20, phaseNs: 1700,
    })), fineStageSize: 7, finderObjective: 'current_peak', selectedPoint: null, resonanceCandidate: null } };
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function refreshBodeChartData('), source.indexOf('function findAllLinearCrossings(')), c);
  c.refreshBodeChartData();
  assert.equal(plotted.series.length, 14);
  assert.ok(plotted.series.some(s => s.name === 'Phase · stage 1'));
  assert.ok(plotted.series.some(s => s.name === 'Current · stage 7'));
  assert.equal(plotted.legend.type, 'scroll');
  assert.equal(new Set(plotted.series.map(s => s.lineStyle.color)).size, 14);
});
test('fine marker click preserves marker and selects its exact measured point', () => {
  let plotted;
  const points = Array.from({ length: 49 }, (_, i) => ({ step: i + 1, valid: true, target: 33000 + i,
    measured: 33000 + i, currentMa: 1000, phaseDeg: 20, phaseNs: 1700 }));
  const c = { els: {}, updateFineExportButtons() {}, state: { charts: { bode: { setOption() {} }, fineBode: { setOption(option) { plotted = option; } } } },
    bodeState: { unit: 'deg', coarseResults: [], fineResults: points, fineStageSize: 7,
      finderObjective: 'current_peak', selectedPoint: null,
      resonanceCandidate: { frequencyHz: 33045, phaseDeg: 20, phaseNs: 1700 } } };
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function refreshBodeChartData('), source.indexOf('function findAllLinearCrossings(')), c);
  vm.runInContext(source.slice(source.indexOf('function selectBodePoint('), source.indexOf('function makeBodeChartOption(')), c);
  c.refreshBodeChartData();
  const marker = plotted.series.find(s => s.markPoint.data.length).markPoint.data[0];
  assert.equal(marker.meta, points[45]);
  c.selectBodePoint(marker.meta);
  assert.equal(c.bodeState.selectedPoint, points[45]);
  assert.equal(plotted.series.find(s => s.markPoint.data.length).markPoint.data[0].meta, points[45]);
  assert.ok(plotted.series.some(s => s.data.some(d => d.meta === points[45] && d.symbolSize === 12)));
});
test('completed adaptive candidate survives target-phase reanalysis after run metadata is released', () => {
  const run = { adaptive: true, objective: 'current_peak', stagePoints: 7, resolutionHz: 0.5 };
  const c = { bodeState: { activeSweep: 'fine', finderRun: run, fineSweep: { ...run } } };
  const points = Array.from({ length: 7 }, (_, i) => ({ target: 33000 + i, currentMa: 1000 - (i - 3) ** 2,
    phaseDeg: 25, phaseNs: 2100, valid: true }));
  vm.createContext(c); vm.runInContext(algorithm, c);
  const before = c.detectBodeResonanceCandidate(points, []);
  assert.ok(before);
  c.bodeState.finderRun = null;
  c.bodeState.overrideTargetPhaseNs = 2100;
  const after = c.detectBodeResonanceCandidate(points, []);
  assert.deepEqual(JSON.parse(JSON.stringify(after)), JSON.parse(JSON.stringify(before)));
});
test('fine CSV includes all stages, invalid samples and zero current with captured metadata', () => {
  const c = { bodeState: { fineStageSize: 7, fineSweep: { objective: 'current_peak', status: 'Aborted', stagePoints: 7,
    firmware: 'DPLL v2.0.5', refCompEnabled: 1, refResistanceOhms: 1000, refCapacitanceNf: 1 },
    fineResults: Array.from({ length: 49 }, (_, i) => ({ target: 33000 + i, measured: 33000 + i,
      phaseDeg: -5, phaseNs: -400, currentMa: i, samples: 1024, valid: i !== 3,
      pulseOnMs: 100, restGapMs: 150, timestamp: '2026-11-19T00:00:00Z' })) } };
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function buildFineSweepCsv('), source.indexOf('function onDownloadFineCsv(')), c);
  const csv = c.buildFineSweepCsv();
  assert.ok(csv.includes('status: Aborted'));
  assert.ok(csv.includes('enabled=1; R=1000 ohm; C=1 nF'));
  const rows = csv.split('\r\n').filter(r => !r.startsWith('#'));
  assert.equal(rows.length, 50);
  const cells = row => row.split(',').map(s => s.replace(/^"|"$/g, ''));
  assert.equal(cells(rows[1])[7], '0.000');
  assert.equal(cells(rows[4])[9], '0');
  assert.equal(cells(rows[49])[1], '7');
  assert.equal(cells(rows[49])[2], '7');
  assert.ok(rows.every(row => cells(row).length === 20));
});
test('fine PNG uses separate renderer and includes the complete legend', () => {
  let savedOption, disposed = false, removed = false;
  const c = { state: { charts: { fineBode: { getOption: () => ({
    series: Array.from({ length: 14 }, (_, i) => ({ name: `trace ${i}` })),
    legend: [{ type: 'scroll', selected: { 'trace 0': false } }], grid: [{}]
  }) } } }, bodeState: { unit: 'deg', fineResults: Array(49), fineSweep: { objective: 'current_peak' } },
    document: { createElement: () => ({ style: {}, remove() { removed = true; } }), body: { appendChild() {} } },
    echarts: { init: () => ({ setOption(option) { savedOption = option; },
      getDataURL: () => 'data:image/png;base64,test', dispose() { disposed = true; } }) } };
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function buildFinePlotSnapshotDataUrl('), source.indexOf('function onDownloadFinePng(')), c);
  assert.equal(c.buildFinePlotSnapshotDataUrl(), 'data:image/png;base64,test');
  assert.equal(savedOption.legend.type, 'plain');
  assert.equal(savedOption.legend.data.length, 14);
  assert.equal(savedOption.legend.selected['trace 0'], true);
  assert.ok(disposed && removed);
});

test('reference points do not shift chart stage grouping or create extra scan vertices', () => {
  let plotted;
  const points = [];
  for (let stage = 1; stage <= 2; stage++) {
    points.push({ refinementStage: stage, pointRole: 2, target: 33004, valid: true, currentMa: 1000, phaseDeg: 20 });
    for (let i = 0; i < 9; i++) points.push({ refinementStage: stage, pointRole: 1, target: 33000 + i, valid: true, currentMa: 1000, phaseDeg: 20 });
    points.push({ refinementStage: stage, pointRole: 3, target: 33004, valid: true, currentMa: 1001, phaseDeg: 20.1 });
  }
  const c = { updateFineExportButtons() {}, state: { charts: { bode: { setOption() {} }, fineBode: { setOption(o) { plotted = o; } } } },
    bodeState: { unit: 'deg', coarseResults: [], fineResults: points, fineStageSize: 9, finderObjective: 'current_peak' } };
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function refreshBodeChartData('), source.indexOf('function findAllLinearCrossings(')), c);
  c.refreshBodeChartData();
  assert.equal(plotted.series.length, 6);
  assert.ok(plotted.series.filter(s => s.type === 'line').every(s => s.data.length === 9 && s.data.every(d => d.meta.pointRole === 1)));
  assert.ok(plotted.series.filter(s => s.type === 'scatter').every(s => s.data.length === 4));
});

test('reference-aware candidate uses firmware selection and preserves weak-result status', () => {
  const points = [{ refinementStage: 1, pointRole: 2, target: 33004, valid: true, currentMa: 1000 }];
  for (let i = 0; i < 9; i++) points.push({ refinementStage: 1, pointRole: 1, target: 33000 + i,
    valid: true, currentMa: i === 2 ? 1050 : 1000, phaseDeg: 20 + i, phaseNs: 1800 + i });
  const c = { bodeState: { activeSweep: 'fine', fineSweep: { adaptive: true, objective: 'current_peak', resolutionHz: 0.5 } } };
  vm.createContext(c); vm.runInContext(algorithm, c);
  assert.equal(c.detectBodeResonanceCandidate(points, []), null);
  points.push({ refinementStage: 1, pointRole: 3, target: 33004, valid: true, currentMa: 1001,
    candidateFrequency: 33005, adaptiveStatus: 5 });
  const candidate = c.detectBodeResonanceCandidate(points, []);
  assert.equal(candidate.frequencyHz, 33005);
  assert.equal(candidate.phaseDeg, 25);
  assert.equal(candidate.currentMa, 1000);
  assert.equal(candidate.refinementStage, 1);
  assert.equal(candidate.ambiguous, true);
  points[points.length - 1].candidateFrequency = null;
  assert.equal(c.detectBodeResonanceCandidate(points, []), null);
});

test('reference role column belongs only to the fine measurement table', () => {
  let rendered;
  const body = { appendChild(row) { rendered = row.innerHTML; } };
  const c = { bodeState: { activeSweep: 'fine' }, els: { fineBodeTableBody: body, bodeTableBody: body },
    document: { createElement: () => ({}) }, fmt: (v, n) => v.toFixed(n) };
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function renderBodeTableRow('), source.indexOf('async function startBodeSweep(')), c);
  const point = { step: 1, refinementStage: 2, pointRole: 3, valid: true, target: 33000, measured: 33000,
    phaseDeg: 20, phaseNs: 1800, currentMa: 1000, samples: 1024 };
  c.renderBodeTableRow(point);
  assert.equal((rendered.match(/<td[ >]/g) || []).length, 9);
  assert.ok(rendered.includes('2 / REF after'));
  c.bodeState.activeSweep = 'phase';
  c.renderBodeTableRow(point);
  assert.equal((rendered.match(/<td[ >]/g) || []).length, 8);
});

test('fine CSV separates references and raw current from the gain-change estimate', () => {
  const points = [{ refinementStage: 1, pointRole: 2, target: 33004, currentMa: 1000, valid: true }];
  for (let i = 1; i <= 9; i++) points.push({ refinementStage: 1, pointRole: 1, target: 33000 + i,
    currentMa: 1000 + i, valid: true });
  points.push({ refinementStage: 1, pointRole: 3, target: 33004, currentMa: 1010, valid: true,
    referenceCurrentChangePct: 1, referencePhaseChangeDeg: 0.25, variationCurrentMa: 0.1,
    adaptiveStatus: 5, candidateFrequency: 33005 });
  const c = { bodeState: { fineStageSize: 9, fineSweep: { objective: 'current_peak', stagePoints: 9 }, fineResults: points } };
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function buildFineSweepCsv('), source.indexOf('function onDownloadFineCsv(')), c);
  const rows = c.buildFineSweepCsv().split('\r\n').filter(r => !r.startsWith('#')).map(r => r.split(',').map(s => s.replace(/^"|"$/g, '')));
  assert.equal(rows.length, 12);
  assert.equal(rows[1][13], 'reference_before');
  assert.equal(rows[1][2], '');
  assert.equal(rows[2][2], '1');
  assert.equal(rows[2][7], '1001.000');
  assert.equal(rows[2][17], '1000.0000');
  assert.equal(rows[10][2], '9');
  assert.equal(rows[11][13], 'reference_after');
  assert.equal(rows[11][14], '1.0000');
  assert.equal(rows[11][15], '0.2500');
  assert.equal(rows[11][16], '0.1000');
  assert.equal(rows[11][18], '5');
});
test('local refinement bounds exposure across frequency ranges and step sizes', () => {
  const c = { els: { bodeStartFreqInput: { min: '1000' }, bodeStopFreqInput: { max: '100000' } } };
  vm.createContext(c); vm.runInContext(planner, c);
  for (const frequencyHz of [1000, 33580, 99999]) {
    for (const stepHz of [0.5, 2, 20, 100]) {
      const plan = c.planFinderSweep([], { frequencyHz, stepHz, widthHz: stepHz * 20 });
      assert.ok(plan.maxPoints > 33 && plan.maxPoints <= 65535);
      assert.equal(plan.maxPoints % (plan.stagePoints + 2), 0);
      assert.ok([7, 9, 11].includes(plan.stagePoints));
      assert.ok(plan.step >= 0.5);
      assert.ok(plan.start >= 1000 && plan.stop <= 100000);
      assert.ok(plan.stageStepsHz[0] <= stepHz / 2 + 1e-9);
      assert.ok(plan.stageStepsHz[1] < plan.stageStepsHz[0]);
      assert.ok(plan.stageStepsHz[2] < plan.stageStepsHz[1]);
      if (stepHz > 1) assert.ok(plan.step < stepHz);
    }
  }
});
test('invalid signal points do not inflate the first refinement spacing', () => {
  const c = { els: { bodeStartFreqInput: { min: '1000' }, bodeStopFreqInput: { max: '100000' } } };
  vm.createContext(c); vm.runInContext(planner, c);
  const points = Array.from({ length: 21 }, (_, i) => ({ target: 33000 + i * 20,
    currentMa: 1000 + 100 * Math.exp(-((i - 10) ** 2) / 10), valid: i % 2 === 0 }));
  const plan = c.planFinderSweep(points, { frequencyHz: 33200, currentMa: 1100, stepHz: 40, widthHz: 300 });
  assert.equal(plan.sourceStepHz, 20);
  assert.ok(plan.stageStepsHz[0] <= 10);
});
function detect(signal, state = {}) {
  const context = { bodeState: { activeSweep: 'phase', finderTrackHz: null, ...state } };
  vm.createContext(context);
  vm.runInContext(algorithm, context);
  const points = Array.from({ length: 201 }, (_, i) => ({ target: 33000 + i, currentMa: signal(i), valid: true, phaseDeg: 10, phaseNs: 800 }));
  return context.detectBodeResonanceCandidate(points, []);
}
const peak = (x, center, width, amplitude) => amplitude * Math.exp(-(((x - center) / width) ** 2));
test('adaptive samples preserve measured current and nonzero phase at the best point', () => {
  const c = { bodeState: { activeSweep: 'fine', finderRun: { adaptive: true, objective: 'current_peak', resolutionHz: 0.5 } } };
  vm.createContext(c); vm.runInContext(algorithm, c);
  const result = c.detectBodeResonanceCandidate(Array.from({ length: 7 }, (_, i) => ({
    target: 33002 + i, currentMa: 1100 - (i - 3) ** 2, phaseDeg: 22, phaseNs: 1800, valid: true
  })), []);
  assert.equal(result.frequencyHz, 33005);
  assert.equal(result.phaseDeg, 22);
  assert.equal(result.phaseNs, 1800);
});
test('rejects monotonic response and weak ripple', () => {
  assert.equal(detect(i => 1000 + i), null);
  assert.equal(detect(i => 1000 + 2 * Math.sin(i)), null);
});
test('edge maximum during range expansion is not reported as an interior peak', () => {
  const c = { bodeState: { activeSweep: 'fine', finderRun: { adaptive: true, stagePoints: 7, objective: 'current_peak', resolutionHz: 0.5 } } };
  vm.createContext(c); vm.runInContext(algorithm, c);
  const points = Array.from({ length: 7 }, (_, i) => ({ target: 33000 + i, currentMa: 1000 + i * 10,
    phaseDeg: 20, phaseNs: 1700, valid: true }));
  assert.equal(c.detectBodeResonanceCandidate(points, []), null);
});
test('selects a resolved response peak despite an isolated spike', () => {
  const result = detect(i => 1000 + peak(i, 90, 14, 400) + (i === 150 ? 600 : 0));
  assert.ok(result);
  assert.ok(Math.abs(result.frequencyHz - 33090) <= 1);
  assert.ok(result.prominenceMa > 300);
});
test('tracks supported peak rather than tiny nearby ripple', () => {
  const result = detect(i => 1000 + peak(i, 90, 8, 400) + peak(i, 150, 8, 800), {
    activeSweep: 'fine', finderTrackHz: 33091, finderRun: { peakWidthHz: 25 },
  });
  assert.ok(result);
  assert.ok(Math.abs(result.frequencyHz - 33090) <= 1);
});
test('marks similarly ranked response peaks ambiguous', () => {
  const result = detect(i => 1000 + peak(i, 60, 8, 400) + peak(i, 140, 8, 400));
  assert.ok(result?.ambiguous);
});
test('phase-zero objective can identify a crossing without a current peak', () => {
  const c = { bodeState: { finderObjective: 'phase_zero', activeSweep: 'phase', finderTrackHz: null } };
  vm.createContext(c); vm.runInContext(algorithm, c);
  const points = Array.from({ length: 21 }, (_, i) => ({ target: 33000 + i, currentMa: 1000 + i,
    phaseDeg: i - 10.4, phaseNs: (i - 10.4) * 80, valid: true }));
  const result = c.detectBodeResonanceCandidate(points, []);
  assert.ok(Math.abs(result.frequencyHz - 33010.4) < 1e-6);
  assert.equal(result.phaseDeg, 0);
  assert.equal(result.objective, 'phase_zero');
  assert.equal(result.currentPeakHz, null);
});
test('ZCD uses a rising phase crossing without current data, even with current peak selected', () => {
  const c = { bodeState: { finderObjective: 'current_peak', activeSweep: 'phase',
    coarseSweep: { configuration: { PhaseSource: 0 } } } };
  vm.createContext(c); vm.runInContext(algorithm, c);
  const points = [
    { target: 33000, currentMa: 0, phaseDeg: -2, valid: true },
    { target: 33010, phaseDeg: 3, valid: true },
  ];
  const candidate = c.detectBodeResonanceCandidate(points, []);
  assert.equal(candidate.objective, 'phase_zero');
  assert.equal(candidate.frequencyHz, 33004);
  assert.equal(candidate.currentMa, null);
  assert.equal(c.detectBodeResonanceCandidate([
    points[0], { target: 33005, phaseDeg: 0, valid: false }, points[1]
  ], []), null);
  assert.equal(c.detectBodeResonanceCandidate([
    { ...points[0], phaseDeg: -179 }, { ...points[1], phaseDeg: 179 }
  ], []), null);
});
test('phase-zero objective rejects phase wrap and a missing-data gap', () => {
  const c = { bodeState: { finderObjective: 'phase_zero', activeSweep: 'phase', finderTrackHz: null } };
  vm.createContext(c); vm.runInContext(algorithm, c);
  const points = Array.from({ length: 21 }, (_, i) => ({ target: 33000 + i, currentMa: 1000,
    phaseDeg: i < 10 ? -179 : 179, valid: true }));
  assert.equal(c.detectBodeResonanceCandidate(points, []), null);
  points.forEach((p, i) => { p.phaseDeg = i - 10.4; p.valid = i < 9 || i > 12; });
  assert.equal(c.detectBodeResonanceCandidate(points, []), null);
});

test('a phase-only sweep can report a tentative minimum without claiming a zero crossing', () => {
  const c = { bodeState: { finderObjective: 'current_peak', activeSweep: 'phase',
    coarseSweep: { stepFreq: 10, configuration: { PhaseSource: 0 } } } };
  vm.createContext(c); vm.runInContext(algorithm, c);
  // Measured points around the minimum in the Test_Find_Candidate capture.
  const points = [19.3917, 18.9271, 20.8124, 14.4811, 11.4537, 13.8188, 14.5149, 17.2063]
    .map((phaseDeg, i) => ({ target: 33500 + i * 10, phaseDeg, currentMa: 0, valid: true }));
  const candidate = c.detectBodeResonanceCandidate(points, []);
  assert.equal(candidate.objective, 'phase_minimum');
  assert.equal(candidate.frequencyHz, 33540);
  assert.equal(candidate.phaseDeg, 11.4537);
  assert.equal(candidate.phaseCrossingHz, null);
  assert.equal(candidate.currentMa, null);
  c.bodeState.coarseSweep.configuration = {};
  assert.equal(c.detectBodeResonanceCandidate(points, []).frequencyHz, 33540);
  c.bodeState.coarseSweep.configuration.PhaseSource = 1;
  assert.equal(c.detectBodeResonanceCandidate(points, []), null);
});

test('phase minimum requires adjacent valid shoulders and does not fall back during fine sweeps', () => {
  const c = { bodeState: { finderObjective: 'current_peak', activeSweep: 'phase',
    coarseSweep: { stepFreq: 10, configuration: { PhaseSource: 0 } } } };
  vm.createContext(c); vm.runInContext(algorithm, c);
  const sweep = phases => phases.map((phaseDeg, i) => ({ target: 33520 + i * 10, phaseDeg, valid: true }));
  assert.equal(c.detectBodeResonanceCandidate(sweep([20, 17, 12, 9, 5]), []), null);
  assert.equal(c.detectBodeResonanceCandidate(sweep([20, 20, 5, 20, 20]), []), null);
  assert.equal(c.detectBodeResonanceCandidate(sweep([20, 19.8, 19.6, 19.8, 20]), []), null);
  const points = sweep([20, 14, 11, 13, 18]);
  assert.equal(c.detectBodeResonanceCandidate(points.filter((_, i) => i !== 1), []), null);
  assert.equal(c.detectBodeResonanceCandidate(points.map((p, i) => i === 1 ? { ...p, valid: false } : p), []), null);
  c.bodeState.activeSweep = 'fine';
  assert.equal(c.detectBodeResonanceCandidate(points, []), null);
});

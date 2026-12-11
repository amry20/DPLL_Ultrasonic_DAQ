/* ============================================================
   DPLL Ultrasonic DAQ — front-end
   SignalR hub: /hubs/dpll
   ============================================================ */
'use strict';

// ---------------- State ----------------
const state = {
  connected: false,
  port: null,
  telemetry: null,
  config: null,
  configFormBaseline: null,
  configBusy: false,
  paused: false,
  streamFresh: false,
  lastStreamAt: 0,
  sampleCount: 0,
  sampleWindowStart: performance.now(),
  sampleWindowCount: 0,
  charts: null,
  logging: false,
  logStartSample: 0,
};

// ---------------- Chart config ----------------
const CHART_POINTS = 600; // ~6 s at 100 Hz
const SERIES = {
  freq:  { label: 'Frequency (Hz)',    color: '#38bdf8', decimals: 2 },
  phase: { label: 'Phase Error (ns)',  color: '#fbbf24', decimals: 1 },
  dac:   { label: 'DAC Voltage (V)',   color: '#34d399', decimals: 3 },
};

// Ring-buffer for each series — avoids repeated Array.shift() at 100 Hz
const _buf = {
  ts:    new Array(CHART_POINTS).fill(''),
  freq:  new Array(CHART_POINTS).fill(null),
  phase: new Array(CHART_POINTS).fill(null),
  dac:   new Array(CHART_POINTS).fill(null),
};
let _bufHead = 0;   // next write index
let _bufCount = 0;  // how many valid samples
let _rafPending = false;  // RAF scheduled?

// ---------------- DOM refs ----------------
const $ = (id) => document.getElementById(id);
const els = {
  connBadge: $('connBadge'),
  connBadgeText: $('connBadgeText'),
  eepromBadge: $('eepromBadge'),
  eepromBadgeText: $('eepromBadgeText'),
  ddsBadge: $('ddsBadge'),
  ddsBadgeText: $('ddsBadgeText'),
  streamBadge: $('streamBadge'),
  streamBadgeText: $('streamBadgeText'),
  lockIndicator: $('lockIndicator'),
  lockStateText: $('lockStateText'),
  freqValue: $('freqValue'),
  phaseValue: $('phaseValue'),
  currentValue: $('currentValue'),
  dacValue: $('dacValue'),
  loopValue: $('loopValue'),
  staleFlag: $('staleFlag'),
  manualFlag: $('manualFlag'),
  sampleRateChip: $('sampleRateChip'),
  pauseBtn: $('pauseBtn'),
  clearBtn: $('clearBtn'),
  logChip: $('logChip'),
  startLogBtn: $('startLogBtn'),
  stopLogBtn: $('stopLogBtn'),
  refreshCfgBtn: $('refreshCfgBtn'),
  applyCfgBtn: $('applyCfgBtn'),
  saveCfgBtn: $('saveCfgBtn'),
  loadCfgBtn: $('loadCfgBtn'),
  resetEepromBtn: $('resetEepromBtn'),
  generatorSourceInput: $('generatorSourceInput'),
  ddsCenterInput: $('ddsCenterInput'),
  ddsMinInput: $('ddsMinInput'),
  ddsMaxInput: $('ddsMaxInput'),
  ddsMcoClockInput: $('ddsMcoClockInput'),
  ddsMcoClockField: $('ddsMcoClockField'),
  ddsMcoClockHint: $('ddsMcoClockHint'),
  ddsCenterField: $('ddsCenterField'),
  ddsMinField: $('ddsMinField'),
  ddsMaxField: $('ddsMaxField'),
  kpUnit: $('kpUnit'),
  kiUnit: $('kiUnit'),
  kdUnit: $('kdUnit'),
  firmwareVersion: $('firmwareVersion'),
  configReadbackStatus: $('configReadbackStatus'),
  sourceChangeHint: $('sourceChangeHint'),
  sourceHardwareWarningBtn: $('sourceHardwareWarningBtn'),
  trackingDirectionInput: $('trackingDirectionInput'),
  trackingDirectionStatus: $('trackingDirectionStatus'),
  referenceCaptureEdgeInput: $('referenceCaptureEdgeInput'),
  zcdCaptureEdgeInput: $('zcdCaptureEdgeInput'),
  phaseSourceInput: $('phaseSourceInput'),
  burdenResistanceInput: $('burdenResistanceInput'),
  burdenCapacitanceInput: $('burdenCapacitanceInput'),
  ctInductanceInput: $('ctInductanceInput'),
  ctTurnsInput: $('ctTurnsInput'),
  frontEndAttenInput: $('frontEndAttenInput'),
  goertzelPhaseOffsetInput: $('goertzelPhaseOffsetInput'),
  burdenCompEnabledInput: $('burdenCompEnabledInput'),
  refResistanceInput: $('refResistanceInput'),
  refCapacitanceInput: $('refCapacitanceInput'),
  refCompEnabledInput: $('refCompEnabledInput'),
  jumperModal: $('jumperModal'),
  modalTitleText: $('modalTitleText'),
  modalSourceText: $('modalSourceText'),
  modalReqText: $('modalReqText'),
  modalSubText: $('modalSubText'),
  modalCancelBtn: $('modalCancelBtn'),
  modalConfirmBtn: $('modalConfirmBtn'),
  kpInput: $('kpInput'),
  kiInput: $('kiInput'),
  kdInput: $('kdInput'),
  centerInput: $('centerInput'),
  targetInput: $('targetInput'),
  slewInput: $('slewInput'),
  slewUnit: $('slewUnit'),
  loopInput: $('loopInput'),
  thrInput: $('thrInput'),
  holdInput: $('holdInput'),
  timeoutInput: $('timeoutInput'),
  streamInput: $('streamInput'),
  lossInput: $('lossInput'),
  resetLoopBtn: $('resetLoopBtn'),
  runLoopBtn: $('runLoopBtn'),
  shutdownBtn: $('shutdownBtn'),
  tabManualDac: $('tabManualDac'),
  tabManualDds: $('tabManualDds'),
  manualDacBox: $('manualDacBox'),
  manualDdsBox: $('manualDdsBox'),
  manualDacSlider: $('manualDacSlider'),
  manualDacInput: $('manualDacInput'),
  manualDacValue: $('manualDacValue'),
  manualSetBtn: $('manualSetBtn'),
  manualDdsSlider: $('manualDdsSlider'),
  manualDdsInput: $('manualDdsInput'),
  manualDdsValue: $('manualDdsValue'),
  manualDdsSetBtn: $('manualDdsSetBtn'),
  calStartFreqInput: $('calStartFreqInput'),
  calStopFreqInput: $('calStopFreqInput'),
  calStepFreqInput: $('calStepFreqInput'),
  calSettleTimeInput: $('calSettleTimeInput'),
  startCalBtn: $('startCalBtn'),
  stopCalBtn: $('stopCalBtn'),
  downloadCalCsvBtn: $('downloadCalCsvBtn'),
  clearCalBtn: $('clearCalBtn'),
  calStatusChip: $('calStatusChip'),
  calProgressWrapper: $('calProgressWrapper'),
  calProgressText: $('calProgressText'),
  calLiveStats: $('calLiveStats'),
  calProgressFill: $('calProgressFill'),
  calProgressBar: $('calProgressBar'),
  calValidationMessage: $('calValidationMessage'),
  calSummary: $('calSummary'),
  calTable: $('calTable'),
  calTableBody: $('calTableBody'),
  sonicOnTimeInput: $('sonicOnTimeInput'),
  sonicRestTimeInput: $('sonicRestTimeInput'),
  sonicCyclesInput: $('sonicCyclesInput'),
  sonicCalcDisplay: $('sonicCalcDisplay'),
  sonicInputError: $('sonicInputError'),
  startSonicBtn: $('startSonicBtn'),
  stopSonicBtn: $('stopSonicBtn'),
  sonicStatusChip: $('sonicStatusChip'),
  sonicProgressWrapper: $('sonicProgressWrapper'),
  sonicProgressCycleText: $('sonicProgressCycleText'),
  sonicProgressTimeText: $('sonicProgressTimeText'),
  sonicProgressFill: $('sonicProgressFill'),
  bodeStartFreqInput: $('bodeStartFreqInput'),
  bodeStopFreqInput: $('bodeStopFreqInput'),
  bodeStepFreqInput: $('bodeStepFreqInput'),
  bodePulseOnInput: $('bodePulseOnInput'),
  bodeRestGapInput: $('bodeRestGapInput'),
  bodeCalcDisplay: $('bodeCalcDisplay'),
  bodeInputError: $('bodeInputError'),
  startBodeBtn: $('startBodeBtn'),
  trueResonanceFinderBtn: $('trueResonanceFinderBtn'),
  trueResonanceFinderStatus: $('trueResonanceFinderStatus'),
  finderHistoryBody: $('finderHistoryBody'),
  finderHistoryExportBtn: $('finderHistoryExportBtn'),
  finderExplanation: $('finderExplanation'),
  finderObjectiveInput: $('finderObjectiveInput'),
  finderMeasurement: $('finderMeasurement'),
  finderPlanText: $('finderPlanText'),
  stopBodeBtn: $('stopBodeBtn'),
  bodeUnitDegBtn: $('bodeUnitDegBtn'),
  bodeUnitNsBtn: $('bodeUnitNsBtn'),
  copyBodeImgBtn: $('copyBodeImgBtn'),
  downloadBodeImgBtn: $('downloadBodeImgBtn'),
  downloadBodeCsvBtn: $('downloadBodeCsvBtn'),
  downloadFineCsvBtn: $('downloadFineCsvBtn'),
  downloadFinePngBtn: $('downloadFinePngBtn'),
  clearBodeBtn: $('clearBodeBtn'),
  bodeStatusChip: $('bodeStatusChip'),
  bodeProgressWrapper: $('bodeProgressWrapper'),
  bodeProgressText: $('bodeProgressText'),
  bodeLiveStats: $('bodeLiveStats'),
  bodeProgressFill: $('bodeProgressFill'),
  bodeSummaryBar: $('bodeSummaryBar'),
  bodeZeroCrossText: $('bodeZeroCrossText'),
  bodeTargetCrossText: $('bodeTargetCrossText'),
  bodeResonanceCandidateText: $('bodeResonanceCandidateText'),
  bodeApplyCenterBtn: $('bodeApplyCenterBtn'),
  bodeSelectedPointBar: $('bodeSelectedPointBar'),
  bodeSelectedPointText: $('bodeSelectedPointText'),
  bodeUseTargetPhaseBtn: $('bodeUseTargetPhaseBtn'),
  bodeUseCenterFreqBtn: $('bodeUseCenterFreqBtn'),
  bodeApplyPointRamBtn: $('bodeApplyPointRamBtn'),
  bodeChartUnitLabel: $('bodeChartUnitLabel'),
  bodeChart: $('bodeChart'),
  bodeTable: $('bodeTable'),
  bodeTableBody: $('bodeTableBody'),
  fineBodeTableBody: $('fineBodeTableBody'),
  scopeCaptureBtn: $('scopeCaptureBtn'),
  scopeContinuousCheck: $('scopeContinuousCheck'),
  scopeDownloadImgBtn: $('scopeDownloadImgBtn'),
  scopeDownloadCsvBtn: $('scopeDownloadCsvBtn'),
  scopeVpkText: $('scopeVpkText'),
  scopeVmidText: $('scopeVmidText'),
  scopeVburdenText: $('scopeVburdenText'),
  scopeFreqText: $('scopeFreqText'),
  scopeClipBadge: $('scopeClipBadge'),
  scopeChart: $('scopeChart'),
  log: $('log'),
  clearLogBtn: $('clearLogBtn'),
};

// ---------------- SignalR ----------------
let connection = null;

function initSignalR() {
  connection = new signalR.HubConnectionBuilder()
    .withUrl('/hubs/dpll')
    .withAutomaticReconnect([0, 1000, 3000, 5000, 10000])
    .configureLogging(signalR.LogLevel.Warning)
    .build();

  connection.on('Telemetry', onTelemetry);
  connection.on('Configuration', onConfiguration);
  connection.on('ConnectionState', onConnectionState);
  connection.on('EepromActionResult', onEepromActionResult);
  connection.on('SonicationStatus', onSonicationStatus);
  connection.on('BodeSweepPoint', onBodeSweepPoint);
  connection.on('AdcSnapshot', onAdcSnapshot);

  connection.onreconnecting(() => {
    log('warn', 'SignalR reconnecting…');
  });
  connection.onreconnected(() => {
    log('ok', 'SignalR reconnected');
    refreshConfiguration();
  });
  connection.onclose(() => {
    log('error', 'SignalR connection closed');
    setUiConnected(false);
  });

  connection.start()
    .then(() => {
      log('ok', 'Connected to server');
      refreshConfiguration();
    })
    .catch((err) => {
      log('error', `SignalR start failed: ${err}`);
      setTimeout(initSignalR, 3000);
    });
}

// ---------------- Hub calls ----------------
async function call(method, ...args) {
  if (!connection || connection.state !== signalR.HubConnectionState.Connected) {
    log('warn', 'Not connected to server');
    return;
  }
  try {
    return await connection.invoke(method, ...args);
  } catch (err) {
    log('error', `hub ${method}: ${err}`);
  }
}

async function sendDeviceCommand(method, ...args) {
  if (!connection || connection.state !== signalR.HubConnectionState.Connected) {
    log('warn', 'Not connected to server');
    return false;
  }
  try {
    await connection.invoke(method, ...args);
    return true;
  } catch (err) {
    log('error', `${method} failed: ${err.message || err}`);
    return false;
  }
}

function refreshConfiguration() {
  call('RefreshConfiguration');
}

// ---------------- Hub events ----------------
function onTelemetry(t) {
  state.telemetry = t;
  state.lastStreamAt = performance.now();
  state.sampleCount++;
  state.sampleWindowCount++;

  // Live row counter while CSV logging is active (local sample delta).
  if (state.logging && state.sampleCount % 10 === 0) {
    els.logChip.textContent = `● ${els.logChip.dataset.fname || ''} · ${state.sampleCount - state.logStartSample} rows`;
  }
  if (state.sampleCount % 10 === 0) {
    const now = performance.now();
    const elapsed = (now - state.sampleWindowStart) / 1000;
    if (elapsed >= 1) {
      const rate = Math.round(state.sampleWindowCount / elapsed);
      els.sampleRateChip.textContent = `${rate} Hz`;
      state.sampleWindowStart = now;
      state.sampleWindowCount = 0;
    }
  }

  updateStatus(t);
  updateCharts(t);

  if (calState.running && Number.isFinite(t.ReferenceFrequencyHz) && t.ReferenceFrequencyHz > 0) {
    calState.samples.push(t.ReferenceFrequencyHz);
    if (calState.samples.length > 20) calState.samples.shift();
  }

  if (!state.paused && state.sampleCount % 25 === 0) {
    log('data', `freq=${fmt(t.ReferenceFrequencyHz, 2)} Hz · phase=${fmt(t.PhaseErrorNs, 1)} ns · dac=${fmt(t.DACVoltage_V, 3)} V · ${t.State}`);
  }
}

const DDS_MCO_PRESETS = {
  0: { name: 'HSE 8 MHz (/1)', res: 0.029802, desc: 'Crystal 8.0 MHz, low phase jitter (125ns), res 0.0298 Hz' },
  1: { name: 'HSE 4 MHz (/2)', res: 0.014901, desc: 'Crystal 4.0 MHz, 2x finer resolution (0.0149 Hz)' },
  2: { name: 'HSE 2 MHz (/4)', res: 0.007451, desc: 'Crystal 2.0 MHz, high resolution (0.00745 Hz)' },
  3: { name: 'HSE 1.6 MHz (/5)', res: 0.005960, desc: 'Crystal 1.6 MHz, ultra-fine resolution (0.00596 Hz)' },
  4: { name: 'HSI 16 MHz (/1)', res: 0.059605, desc: 'Internal RC 16.0 MHz, fastest edge (62.5ns)' },
  5: { name: 'HSI 8 MHz (/2)', res: 0.029802, desc: 'Internal RC 8.0 MHz, standard resolution' },
  6: { name: 'HSI 4 MHz (/4)', res: 0.014901, desc: 'Internal RC 4.0 MHz, high resolution' },
};

function updateMcoClockHint(val) {
  if (!els.ddsMcoClockHint) return;
  const p = DDS_MCO_PRESETS[val];
  if (p) {
    els.ddsMcoClockHint.textContent = `Resolution: ±${p.res.toFixed(6)} Hz · ${p.desc}`;
  }
}

const SWEEP_DRAFT_KEY = 'dpll.sweepOperatingPointDraft';
const sweepDraftFields = { DdsCenterFreq: 'ddsCenterInput', TargetPhase: 'targetInput' };
let sweepDraft = (() => {
  try {
    const draft = JSON.parse(sessionStorage.getItem(SWEEP_DRAFT_KEY));
    return draft && [0, 1, 2].includes(draft.source) ? draft : null;
  } catch { return null; }
})();

function saveSweepDraft() {
  if (sweepDraft && !Object.keys(sweepDraftFields).some(key => Object.hasOwn(sweepDraft, key))) {
    sweepDraft = null;
  }
  try {
    if (sweepDraft) sessionStorage.setItem(SWEEP_DRAFT_KEY, JSON.stringify(sweepDraft));
    else sessionStorage.removeItem(SWEEP_DRAFT_KEY);
  } catch { /* Keep the draft in memory when browser storage is unavailable. */ }
}

function stageSweepSetting(key, value) {
  const input = els[sweepDraftFields[key]];
  if (!input || !Number.isFinite(value)) return;
  input.value = key === 'TargetPhase' ? value.toFixed(1) : String(value);
  flashInputField(input);
  const source = state.configFormBaseline?.GeneratorSource;
  if (!['0', '1', '2'].includes(source)) return;
  if (sweepDraft?.source !== Number(source)) sweepDraft = { source: Number(source) };
  sweepDraft[key] = value;
  saveSweepDraft();
}

function restoreSweepDraft(cfg) {
  if (!sweepDraft || sweepDraft.source !== cfg.GeneratorSource) return;
  const pending = [];
  for (const [key, id] of Object.entries(sweepDraftFields)) {
    const value = sweepDraft[key];
    if (!Number.isFinite(value)) continue;
    if (Math.fround(value) === Math.fround(cfg[key])) {
      delete sweepDraft[key]; // The firmware already holds the requested value.
    } else if (els[id]) {
      els[id].value = key === 'TargetPhase' ? value.toFixed(1) : String(value);
      pending.push(key === 'DdsCenterFreq' ? `Center Frequency ${value} Hz` : `Target Phase ${value} ns`);
    }
  }
  saveSweepDraft();
  if (pending.length) {
    els.configReadbackStatus.textContent = `Pending from Phase Sweep: ${pending.join(', ')}. Click Apply (RAM) to send to firmware.`;
  }
}

for (const [key, id] of Object.entries(sweepDraftFields)) {
  els[id]?.addEventListener('input', () => {
    if (!sweepDraft || sweepDraft.source !== state.config?.GeneratorSource) return;
    if (!Object.hasOwn(sweepDraft, key)) return;
    delete sweepDraft[key]; // A manual edit supersedes the transferred sweep value.
    saveSweepDraft();
    els.configReadbackStatus.textContent = 'Configuration edited. Apply sends edited fields only.';
  });
}

function onConfiguration(cfg) {
  state.config = cfg;
  els.firmwareVersion.textContent = cfg.FirmwareVersion || 'Unknown — GET_VERSION unanswered';
  els.configReadbackStatus.textContent = cfg.ReadbackComplete
    ? 'Configuration read back. Apply sends edited fields only.'
    : 'Readback incomplete or in progress. Apply is disabled until all required settings arrive.';
  if (!cfg.ReadbackComplete) {
    updateConfigControls();
    return;
  }
  if (els.generatorSourceInput) {
    const src = cfg.GeneratorSource !== undefined ? cfg.GeneratorSource : 0;
    els.generatorSourceInput.value = src;
    currentConfirmedSource = Number(src);
  }
  if (els.ddsMcoClockInput && cfg.DdsMcoClock !== undefined) {
    els.ddsMcoClockInput.value = String(cfg.DdsMcoClock);
    updateMcoClockHint(cfg.DdsMcoClock);
  }
  if (els.ddsCenterInput) els.ddsCenterInput.value = cfg.DdsCenterFreq !== undefined ? cfg.DdsCenterFreq : 28000;
  if (els.ddsMinInput) els.ddsMinInput.value = cfg.DdsMinFreq !== undefined ? cfg.DdsMinFreq : 20000;
  if (els.ddsMaxInput) els.ddsMaxInput.value = cfg.DdsMaxFreq !== undefined ? cfg.DdsMaxFreq : 40000;
  if (els.calStartFreqInput && cfg.DdsMinFreq !== undefined && !els.calStartFreqInput.dataset.userEdited) {
    els.calStartFreqInput.value = cfg.DdsMinFreq;
  }
  if (els.calStopFreqInput && cfg.DdsMaxFreq !== undefined && !els.calStopFreqInput.dataset.userEdited) {
    els.calStopFreqInput.value = cfg.DdsMaxFreq;
  }
  if (els.bodeStartFreqInput && cfg.DdsMinFreq !== undefined && !els.bodeStartFreqInput.dataset.userEdited) {
    els.bodeStartFreqInput.value = cfg.DdsMinFreq;
  }
  if (els.bodeStopFreqInput && cfg.DdsMaxFreq !== undefined && !els.bodeStopFreqInput.dataset.userEdited) {
    els.bodeStopFreqInput.value = Math.min(cfg.DdsMaxFreq, 100000);
  }
  updateBodeCalcDisplay();
  if (els.manualDdsSlider && cfg.DdsMinFreq !== undefined && cfg.DdsMaxFreq !== undefined) {
    els.manualDdsSlider.min = cfg.DdsMinFreq;
    els.manualDdsSlider.max = cfg.DdsMaxFreq;
  }
  if (els.manualDdsInput && cfg.DdsCenterFreq !== undefined) {
    if (!els.manualDdsInput.value || els.manualDdsInput.value === '28000') {
      els.manualDdsInput.value = cfg.DdsCenterFreq;
      if (els.manualDdsSlider) els.manualDdsSlider.value = cfg.DdsCenterFreq;
      if (els.manualDdsValue) els.manualDdsValue.textContent = `${parseFloat(cfg.DdsCenterFreq).toFixed(2)} Hz`;
    }
  }
  updateGeneratorSourceUI(cfg.GeneratorSource ?? 2);

  els.kpInput.value = fmt(cfg.Kp, 7);
  els.kiInput.value = fmt(cfg.Ki, 7);
  els.kdInput.value = fmt(cfg.Kd, 7);
  els.centerInput.value = fmt(cfg.CenterVoltage, 3);
  els.targetInput.value = fmt(cfg.TargetPhase, 1);
  els.slewInput.value = fmt(cfg.MaxSlew, (cfg.GeneratorSource === 1 || cfg.GeneratorSource === 2) ? 0 : 2);
  els.loopInput.value = cfg.LoopPeriodMs;
  els.thrInput.value = fmt(cfg.LockThresholdNs, 0);
  els.holdInput.value = cfg.LockHoldCycles;
  els.timeoutInput.value = cfg.LockMemoryTimeoutMs;
  els.streamInput.value = cfg.StreamPeriodMs;
  els.lossInput.value = cfg.SignalLossBehavior;
  els.referenceCaptureEdgeInput.value = cfg.ReferenceCaptureEdge == null ? '' : String(cfg.ReferenceCaptureEdge);
  els.zcdCaptureEdgeInput.value = cfg.ZcdCaptureEdge == null ? '' : String(cfg.ZcdCaptureEdge);
  els.trackingDirectionInput.value = cfg.TrackingDirection == null ? '' : String(cfg.TrackingDirection);
  if (els.phaseSourceInput) els.phaseSourceInput.value = cfg.PhaseSource == null ? '' : String(cfg.PhaseSource);
  if (els.burdenResistanceInput) els.burdenResistanceInput.value = cfg.BurdenResistanceOhms == null ? '' : fmt(cfg.BurdenResistanceOhms, 2);
  if (els.burdenCapacitanceInput) els.burdenCapacitanceInput.value = cfg.BurdenCapacitanceNf == null ? '' : fmt(cfg.BurdenCapacitanceNf, 3);
  if (els.ctInductanceInput) els.ctInductanceInput.value = cfg.CtSecondaryInductanceMh == null ? '' : fmt(cfg.CtSecondaryInductanceMh, 3);
  if (els.ctTurnsInput) els.ctTurnsInput.value = cfg.CtTurnsRatio == null ? '' : fmt(cfg.CtTurnsRatio, 1);
  if (els.frontEndAttenInput) els.frontEndAttenInput.value = cfg.FrontEndAttenuation == null ? '' : fmt(cfg.FrontEndAttenuation, 6);
  if (els.goertzelPhaseOffsetInput) els.goertzelPhaseOffsetInput.value = cfg.GoertzelPhaseOffsetDeg == null ? '' : fmt(cfg.GoertzelPhaseOffsetDeg, 2);
  if (els.burdenCompEnabledInput) els.burdenCompEnabledInput.value = cfg.BurdenCompEnabled == null ? '' : String(cfg.BurdenCompEnabled);
  if (els.refResistanceInput) els.refResistanceInput.value = cfg.RefResistanceOhms == null ? '' : fmt(cfg.RefResistanceOhms, 2);
  if (els.refCapacitanceInput) els.refCapacitanceInput.value = cfg.RefCapacitanceNf == null ? '' : fmt(cfg.RefCapacitanceNf, 4);
  if (els.refCompEnabledInput) els.refCompEnabledInput.value = cfg.RefCompEnabled == null ? '' : String(cfg.RefCompEnabled);
  els.trackingDirectionStatus.textContent = cfg.TrackingDirection == null
    ? 'Active direction: unknown / unsupported GET'
    : `Active direction: ${cfg.TrackingDirection === 1 ? 'Inverted' : 'Normal'}`;
  state.configFormBaseline = DpllConfig.snapshot(els);
  restoreSweepDraft(cfg);
  updateConfigControls();
  els.loopValue.textContent = cfg.LoopPeriodMs;

  els.manualFlag.hidden = state.telemetry ? state.telemetry.LockStatus !== 4 : !cfg.ManualMode;
  const srcNames = { 0: 'DAC (CD4046 VCO)', 1: 'DDS (AD9833)', 2: 'PWM Dither (TIM1 PA8)' };
  const srcName = srcNames[cfg.GeneratorSource] || 'DAC (CD4046 VCO)';
  const clkName = cfg.DdsMcoClockName || 'HSE 8 MHz (/1)';
  const resHz = (cfg.DdsResolutionHz || 0.029802).toFixed(6);
  log('ok', `Config loaded: Source=${srcName} · MCO Clock=${clkName} (Res: ${resHz} Hz) · Kp=${cfg.Kp} Ki=${cfg.Ki} Kd=${cfg.Kd} · center=${cfg.CenterVoltage} V · loop=${cfg.LoopPeriodMs} ms · loss=${cfg.SignalLossName}`);
}

const LOCK_STATES = {
  0: { text: 'NO REF', cls: 'error' },
  1: { text: 'WAIT ZCD', cls: 'error' },
  2: { text: 'TRACK', cls: 'track' },
  3: { text: 'LOCK', cls: 'lock' },
  4: { text: 'MANUAL', cls: 'manual' },
};

function onConnectionState(code, port) {
  state.connected = code === 2; // Connected
  state.port = code === 2 ? port : null;

  setUiConnected(state.connected);

  switch (code) {
    case 0:
      setConnBadge('muted', 'OFFLINE');
      log('info', 'Disconnected');
      break;
    case 1:
      setConnBadge('warn', 'CONNECTING');
      log('info', `Connecting to ${port || 'configured port'}…`);
      break;
    case 2:
      setConnBadge('ok', `ONLINE · ${port || '—'}`);
      log('ok', `Connected: ${port || '—'}`);
      refreshConfiguration();
      break;
    case 3:
      setConnBadge('danger', 'ERROR');
      log('error', `Connection error: ${port || 'unknown'}`);
      break;
  }
}

function setUiConnected(connected) {
  state.connected = connected;
  if (!connected && els.scopeContinuousCheck?.checked) {
    els.scopeContinuousCheck.checked = false;
    toggleContinuousScope();
    sonicRun.startedScope = false;
  }
  updateConfigControls();
  els.saveCfgBtn.disabled = !connected;
  els.loadCfgBtn.disabled = !connected;
  if (els.resetEepromBtn) els.resetEepromBtn.disabled = !connected;
  if (els.manualDacSlider) els.manualDacSlider.disabled = !connected;
  if (els.manualDacInput) els.manualDacInput.disabled = !connected;
  if (els.manualSetBtn) els.manualSetBtn.disabled = !connected;
  if (els.manualDdsSlider) els.manualDdsSlider.disabled = !connected;
  if (els.manualDdsInput) els.manualDdsInput.disabled = !connected;
  if (els.manualDdsSetBtn) els.manualDdsSetBtn.disabled = !connected;
  els.startLogBtn.disabled = !connected || state.logging;
  if (els.startCalBtn) els.startCalBtn.disabled = !connected || calState.running;
  if (els.startBodeBtn) els.startBodeBtn.disabled = !connected || bodeState.running;
  if (els.trueResonanceFinderBtn) els.trueResonanceFinderBtn.disabled = !connected || bodeState.running ||
    !bodeState.coarseCandidate || bodeState.coarseCandidate.objective === 'phase_minimum';
  if (els.startSonicBtn) els.startSonicBtn.disabled = !connected || lastSonicState === 1 || lastSonicState === 2;
  if (els.stopSonicBtn) els.stopSonicBtn.disabled = !connected || (lastSonicState !== 1 && lastSonicState !== 2);
  if (!connected && calState.running) {
    stopCalibrationSweep();
  }
  if (!connected && bodeState.running) {
    onBodeSweepPoint({ State: 2, StepIndex: 0, TotalSteps: 0 });
  }
  if (!connected) {
    state.telemetry = null;
    state.config = null;
    state.configFormBaseline = null;
    updateConfigControls();
    els.firmwareVersion.textContent = 'Unknown — device disconnected';
    els.configReadbackStatus.textContent = 'Connect and read configuration before applying settings.';
    els.freqValue.textContent = '—';
    els.phaseValue.textContent = '—';
    if (els.currentValue) els.currentValue.textContent = '—';
    els.dacValue.textContent = '—';
    els.loopValue.textContent = '—';
    setLockBadge('error', 'OFFLINE');
    setStreamBadge('muted', 'NO DATA');
    setEepromBadge('muted', 'EEPROM —');
    setDdsBadge('muted', 'AD9833 —');
    els.staleFlag.hidden = true;
    els.manualFlag.hidden = true;
  }
}

// ---------------- Status UI ----------------
function updateStatus(t) {
  els.freqValue.textContent = fmt(t.ReferenceFrequencyHz, 2);
  els.phaseValue.textContent = fmt(t.PhaseErrorNs, 1);
  if (els.currentValue) {
    els.currentValue.textContent = t.CurrentMagnitude_mA !== undefined && t.CurrentMagnitude_mA !== null
      ? fmt(t.CurrentMagnitude_mA, 1)
      : '—';
  }
  els.dacValue.textContent = fmt(t.DACVoltage_V, 3);
  els.loopValue.textContent = state.config ? state.config.LoopPeriodMs : '—';

  const s = LOCK_STATES[t.LockStatus] || { text: 'UNKNOWN', cls: 'error' };
  setLockBadge(s.cls, s.text);
  els.staleFlag.hidden = t.PhaseStale !== 1;
  els.manualFlag.hidden = t.LockStatus !== 4;

  if (t.EepromStatus === 1) {
    setEepromBadge('ok', 'EEPROM OK');
  } else {
    setEepromBadge('danger', 'EEPROM ERR');
  }

  const dds = DpllConfig.decodeDdsStatus(t.DdsStatus);
  const isDdsActive = dds.active;
  const ddsHwStatus = dds.hardware;
  // A zero flag on old firmware cannot establish support for direction readback.
  const directionKnown = dds.inverted || state.config?.TrackingDirection != null;
  els.trackingDirectionStatus.textContent = directionKnown
    ? `Active direction: ${dds.inverted ? 'Inverted' : 'Normal'} (telemetry)`
    : 'Active direction: unknown / unsupported GET';

  if (state.config?.GeneratorSource === 2) {
    setDdsBadge('ok', 'PWM DITHER (PA8)');
  } else if (isDdsActive) {
    if (ddsHwStatus === 2) {
      setDdsBadge('ok', 'DDS ACTIVE · SIG OK');
    } else if (ddsHwStatus === 1) {
      setDdsBadge('ok', 'DDS ACTIVE');
    } else {
      setDdsBadge('danger', 'DDS ERR');
    }
  } else {
    if (ddsHwStatus === 2) {
      setDdsBadge('ok', 'AD9833 READY (SIG)');
    } else if (ddsHwStatus === 1) {
      setDdsBadge('ok', 'AD9833 READY');
    } else {
      setDdsBadge('danger', 'AD9833 ERR');
    }
  }
}

function setLockBadge(cls, text) {
  els.lockIndicator.className = `lock-indicator ${cls}`;
  els.lockStateText.textContent = text;
}

function setConnBadge(cls, text) {
  els.connBadge.className = `badge badge-${cls}`;
  els.connBadgeText.textContent = text;
}

function setStreamBadge(cls, text) {
  els.streamBadge.className = `badge badge-${cls}`;
  els.streamBadgeText.textContent = text;
}

function setEepromBadge(cls, text) {
  if (!els.eepromBadge) return;
  els.eepromBadge.className = `badge badge-${cls}`;
  els.eepromBadgeText.textContent = text;
}

function setDdsBadge(cls, text) {
  if (!els.ddsBadge) return;
  els.ddsBadge.className = `badge badge-${cls}`;
  els.ddsBadgeText.textContent = text;
}

// ---------------- Charts (ECharts + RAF batching) ----------------
function makeChartOption(def) {
  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: { top: 10, right: 12, bottom: 28, left: 54 },
    xAxis: {
      type: 'category',
      data: [],
      axisLine:  { lineStyle: { color: '#223042' } },
      axisTick:  { lineStyle: { color: '#223042' } },
      axisLabel: { color: '#5d6b7e', fontSize: 11,
                   showMaxLabel: true, showMinLabel: false,
                   interval: (i, v) => v !== '' && i % Math.ceil(CHART_POINTS / 6) === 0 },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      scale: true,
      axisLine:  { show: false },
      axisTick:  { show: false },
      axisLabel: { color: '#8b9bb0', fontSize: 11,
                   formatter: v => v.toFixed(def.decimals) },
      splitLine: { lineStyle: { color: '#223042', type: 'dashed' } },
    },
    series: [{
      type: 'line',
      data: [],
      symbol: 'none',
      lineStyle: { color: def.color, width: 1.6 },
      areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                            colorStops: [{ offset: 0, color: def.color + '44' },
                                         { offset: 1, color: def.color + '00' }] } },
      sampling: 'lttb',
    }],
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#121822',
      borderColor: '#223042',
      textStyle: { color: '#e6edf5', fontSize: 12 },
      formatter: p => `${p[0].axisValue}<br/>${def.label}: <b>${p[0].value !== null ? Number(p[0].value).toFixed(def.decimals) : '—'}</b>`,
    },
  };
}

function initCharts() {
  state.charts = {};
  const defs = { freq: SERIES.freq, phase: SERIES.phase, dac: SERIES.dac };
  for (const [key, def] of Object.entries(defs)) {
    const dom = document.getElementById(`${key}Chart`);
    const ec = echarts.init(dom, null, { renderer: 'canvas', useDirtyRect: true });
    ec.setOption(makeChartOption(def));
    state.charts[key] = ec;
  }
  const bodeDom = document.getElementById('bodeChart');
  if (bodeDom) {
    const bodeEc = echarts.init(bodeDom, null, { renderer: 'canvas', useDirtyRect: true });
    bodeEc.setOption(makeBodeChartOption('deg'));
    if (typeof bodeEc.on === 'function') {
      bodeEc.on('click', (params) => {
        const pt = params?.data?.meta;
        if (pt && pt.valid) {
          selectBodePoint(pt);
        }
      });
    }
    if (typeof bodeEc.getZr === 'function') {
      const zr = bodeEc.getZr();
      if (zr && typeof zr.on === 'function') {
        zr.on('click', (ev) => {
          if (ev.target) return; // Symbols/markers are handled by the chart event.
          const validPts = bodeState.coarseResults.filter(r => r.valid);
          if (validPts.length === 0) return;
          const px = [ev.offsetX, ev.offsetY];
          if (typeof bodeEc.containPixel === 'function' && !bodeEc.containPixel('grid', px)) return;
          if (typeof bodeEc.convertFromPixel === 'function') {
            const coord = bodeEc.convertFromPixel({ seriesIndex: 0 }, px);
            if (Array.isArray(coord) && typeof coord[0] === 'number' && !Number.isNaN(coord[0])) {
              const clickedFreq = coord[0];
              let nearest = validPts[0];
              let minDiff = Math.abs(nearest.target - clickedFreq);
              for (const p of validPts) {
                const d = Math.abs(p.target - clickedFreq);
                if (d < minDiff) {
                  minDiff = d;
                  nearest = p;
                }
              }
              selectBodePoint(nearest);
            }
          }
        });
      }
    }
    state.charts.bode = bodeEc;
  }
  const matchingSweepDom = document.getElementById('matchingSweepChart');
  if (matchingSweepDom) {
    const matchingSweepEc = echarts.init(matchingSweepDom, null, { renderer: 'canvas', useDirtyRect: true });
    matchingSweepEc.setOption(makeBodeChartOption('deg'));
    state.charts.matchingSweep = matchingSweepEc;
  }
  const finderCoarseDom = document.getElementById('finderCoarseChart');
  if (finderCoarseDom) {
    const finderCoarseEc = echarts.init(finderCoarseDom, null, { renderer: 'canvas', useDirtyRect: true });
    finderCoarseEc.setOption(makeBodeChartOption('deg'));
    state.charts.finderCoarse = finderCoarseEc;
  }
  const fineDom = document.getElementById('fineBodeChart');
  if (fineDom) {
    const fineEc = echarts.init(fineDom, null, { renderer: 'canvas', useDirtyRect: true });
    fineEc.setOption(makeBodeChartOption('deg'));
    fineEc.on('click', params => {
      const pt = params?.data?.meta;
      if (pt?.valid) selectBodePoint(pt);
    });
    fineEc.getZr()?.on('click', ev => {
      if (ev.target) return;
      const validPts = bodeState.fineResults.filter(r => r.valid);
      if (!validPts.length) return;
      const px = [ev.offsetX, ev.offsetY];
      if (!fineEc.containPixel('grid', px)) return;
      const coord = fineEc.convertFromPixel({ seriesIndex: 0 }, px);
      if (!Array.isArray(coord) || !Number.isFinite(coord[0])) return;
      let nearest = validPts[0];
      for (const pt of validPts) {
        if (Math.abs(pt.target - coord[0]) < Math.abs(nearest.target - coord[0])) nearest = pt;
      }
      selectBodePoint(nearest);
    });
    state.charts.fineBode = fineEc;
  }
  const scopeDom = document.getElementById('scopeChart');
  if (scopeDom) {
    const scopeEc = echarts.init(scopeDom, null, { renderer: 'canvas', useDirtyRect: true });
    scopeEc.setOption(makeScopeChartOption());
    state.scopeEc = scopeEc;
    state.charts.scope = scopeEc;
  }
  // resize all charts when window resizes
  window.addEventListener('resize', () => {
    for (const ec of Object.values(state.charts)) ec.resize();
  });
}

function _flushCharts() {
  _rafPending = false;
  if (state.paused) return;

  // Build ordered arrays from the ring buffer
  const len = Math.min(_bufCount, CHART_POINTS);
  const start = _bufCount < CHART_POINTS ? 0 : _bufHead;
  const ts    = new Array(len);
  const freq  = new Array(len);
  const phase = new Array(len);
  const dac   = new Array(len);
  for (let i = 0; i < len; i++) {
    const idx = (start + i) % CHART_POINTS;
    ts[i]    = _buf.ts[idx];
    freq[i]  = _buf.freq[idx];
    phase[i] = _buf.phase[idx];
    dac[i]   = _buf.dac[idx];
  }

  state.charts.freq.setOption( { xAxis: { data: ts }, series: [{ data: freq  }] }, false, true);
  state.charts.phase.setOption({ xAxis: { data: ts }, series: [{ data: phase }] }, false, true);
  state.charts.dac.setOption(  { xAxis: { data: ts }, series: [{ data: dac   }] }, false, true);
}

function updateCharts(t) {
  if (state.paused) return;

  // Write into ring buffer
  const now = new Date();
  const label = now.toLocaleTimeString('en-GB', { hour12: false }) +
                '.' + String(now.getMilliseconds()).padStart(3, '0');
  _buf.ts[_bufHead]    = label;
  _buf.freq[_bufHead]  = t.ReferenceFrequencyHz;
  _buf.phase[_bufHead] = t.PhaseErrorNs;
  _buf.dac[_bufHead]   = t.DACVoltage_V;
  _bufHead = (_bufHead + 1) % CHART_POINTS;
  if (_bufCount < CHART_POINTS) _bufCount++;

  // Schedule a single RAF render (deduplicated)
  if (!_rafPending) {
    _rafPending = true;
    requestAnimationFrame(_flushCharts);
  }
}

function clearCharts() {
  _buf.ts.fill(''); _buf.freq.fill(null);
  _buf.phase.fill(null); _buf.dac.fill(null);
  _bufHead = 0; _bufCount = 0;
  state.charts.freq.setOption( { xAxis: { data: [] }, series: [{ data: [] }] });
  state.charts.phase.setOption({ xAxis: { data: [] }, series: [{ data: [] }] });
  state.charts.dac.setOption(  { xAxis: { data: [] }, series: [{ data: [] }] });
  log('info', 'Charts cleared');
}

// ---------------- Stream freshness watchdog ----------------
setInterval(() => {
  const fresh = state.telemetry && (performance.now() - state.lastStreamAt) < 1200;
  if (fresh !== state.streamFresh) {
    state.streamFresh = fresh;
    setStreamBadge(fresh ? 'ok' : 'warn', fresh ? 'STREAMING' : 'STREAM LOST');
    if (!fresh && state.connected) {
      log('warn', 'Telemetry stream lost — checking connection…');
    }
  }
}, 500);

// ---------------- Controls ----------------
async function onApplyConfig() {
  if (!state.connected || state.configBusy) { log('warn', 'Not connected or configuration busy'); return; }
  let patch;
  try {
    patch = DpllConfig.buildPatch(DpllConfig.snapshot(els), state.configFormBaseline, state.config);
  } catch (err) {
    log('error', err.message);
    return;
  }
  if (Object.keys(patch).length === 0) {
    log('info', 'No configuration changes to apply');
    return;
  }
  state.configBusy = true;
  updateConfigControls();
  try {
    const confirmed = await call('ApplyConfiguration', patch);
    if (confirmed === true) {
      log('ok', Object.hasOwn(patch, 'GeneratorSource')
        ? 'Source changed and active gain bank read back. Edit gains in the displayed units, then Apply.'
        : 'Edited settings confirmed by firmware readback (RAM; not saved to EEPROM)');
    } else {
      log('warn', 'Apply was not confirmed. Read configuration before retrying.');
    }
  } finally {
    state.configBusy = false;
    updateConfigControls();
  }
}

function updateConfigControls() {
  const ready = state.connected && state.config?.ReadbackComplete === true && !state.configBusy;
  const sourcePending = ready && Number(els.generatorSourceInput.value) !== state.config.GeneratorSource;
  for (const [key, id, , , , optional] of DpllConfig.fields) {
    const field = els[id];
    if (field) field.disabled = !ready || (sourcePending && key !== 'GeneratorSource') ||
      (Boolean(optional) && state.config?.[key] == null);
  }
  els.applyCfgBtn.disabled = !ready;
  els.sourceChangeHint.textContent = sourcePending
    ? 'Source change pending: Apply switches source only, then reads its gain bank. Other unsaved edits will be replaced by that readback.'
    : 'Kp, Ki, Kd and slew belong to the active source. Change source and Apply before editing its gains.';
}

function onSaveConfig() {
  if (!state.connected) { log('warn', 'Not connected'); return; }
  call('SaveConfigurationToEeprom');
  log('info', 'Saving active configuration to EEPROM…');
}

function onLoadConfig() {
  if (!state.connected) { log('warn', 'Not connected'); return; }
  call('LoadConfigurationFromEeprom');
  log('info', 'Loading configuration from EEPROM…');
}

function onResetEeprom() {
  if (!state.connected) { log('warn', 'Not connected'); return; }
  const confirmed = confirm(
    'Reset EEPROM Configuration?\n\n' +
    'This will erase saved parameters from the 24LC16B EEPROM and revert the controller and DDS to factory baseline defaults.\n\n' +
    'Are you sure you want to proceed?'
  );
  if (!confirmed) return;
  call('ResetEepromConfiguration');
  log('warn', 'Resetting EEPROM to factory defaults…');
}

function onEepromActionResult(action, success) {
  if (action === 'save' || action === true) {
    if (success) {
      log('ok', 'EEPROM: Configuration successfully saved to 24LC16B!');
    } else {
      log('error', 'EEPROM: Failed to save configuration!');
    }
  } else if (action === 'reset') {
    if (success) {
      log('ok', 'EEPROM: Configuration successfully reset to factory defaults!');
    } else {
      log('error', 'EEPROM: Failed to reset configuration in EEPROM!');
    }
  } else {
    if (success) {
      log('ok', 'EEPROM: Configuration successfully loaded and applied!');
    } else {
      log('error', 'EEPROM: Failed to load configuration from EEPROM!');
    }
  }
}

async function onResetLoop() {
  if (!await sendDeviceCommand('ResetLoop')) return;
  log('warn', 'Loop reset requested — restart from the configured center');
}

async function onRunLoop() {
  if (!await sendDeviceCommand('RunLoop')) return;
  log('info', 'Automatic control requested — watch the firmware state indicator');
}

async function onShutdown() {
  if (!await sendDeviceCommand('ShutdownLoop')) return;
  log('warn', 'Shutdown requested — monitor MANUAL state; Run or Reset resumes control');
}

async function onManualSet() {
  const v = parseFloat(els.manualDacInput?.value || els.manualDacSlider.value);
  if (!isNaN(v) && v >= 0.0 && v <= 3.3) {
    if (!await sendDeviceCommand('SetManualVoltage', v)) return;
    els.manualDacValue.textContent = `${v.toFixed(2)} V`;
    els.manualDacSlider.value = v;
    if (els.manualDacInput) els.manualDacInput.value = v.toFixed(2);
    log('warn', `Requested manual DAC voltage of ${v.toFixed(2)} V`);
  }
}

function onManualSlider() {
  const v = parseFloat(els.manualDacSlider.value);
  els.manualDacValue.textContent = `${v.toFixed(2)} V`;
  if (els.manualDacInput) els.manualDacInput.value = v.toFixed(2);
}

function onManualDacInput() {
  const v = parseFloat(els.manualDacInput.value);
  if (!isNaN(v) && v >= 0.0 && v <= 3.3) {
    els.manualDacSlider.value = v;
    els.manualDacValue.textContent = `${v.toFixed(2)} V`;
  }
}

async function onManualDdsSet() {
  const f = parseFloat(els.manualDdsInput?.value || els.manualDdsSlider.value);
  if (!isNaN(f) && f >= 1000 && f <= 500000) {
    if (!await sendDeviceCommand('SetManualFrequency', f)) return;
    els.manualDdsValue.textContent = `${f.toFixed(2)} Hz`;
    els.manualDdsSlider.value = f;
    if (els.manualDdsInput) els.manualDdsInput.value = f.toFixed(2);
    log('warn', `Requested manual DDS frequency of ${f.toFixed(2)} Hz`);
  }
}

function onManualDdsSlider() {
  const f = parseFloat(els.manualDdsSlider.value);
  els.manualDdsValue.textContent = `${f.toFixed(2)} Hz`;
  if (els.manualDdsInput) els.manualDdsInput.value = f.toFixed(2);
}

function onManualDdsInput() {
  const f = parseFloat(els.manualDdsInput.value);
  if (!isNaN(f) && f >= 1000 && f <= 500000) {
    els.manualDdsSlider.value = f;
    els.manualDdsValue.textContent = `${f.toFixed(2)} Hz`;
  }
}

function selectManualTab(tab) {
  const isDds = tab === 'dds';
  if (els.tabManualDac) els.tabManualDac.classList.toggle('active', !isDds);
  if (els.tabManualDds) els.tabManualDds.classList.toggle('active', isDds);
  if (els.manualDacBox) els.manualDacBox.hidden = isDds;
  if (els.manualDdsBox) els.manualDdsBox.hidden = !isDds;
}

// ---------------- Logging ----------------
function log(level, msg) {
  const now = new Date();
  const time = now.toLocaleTimeString('en-GB', { hour12: false }) + '.' + String(now.getMilliseconds()).padStart(3, '0');
  const line = document.createElement('div');
  line.className = 'log-line';
  line.innerHTML = `<span class="log-time">${time}</span><span class="log-level ${level}">${level.toUpperCase()}</span><span class="log-msg ${level === 'data' ? 'data' : ''}"></span>`;
  line.querySelector('.log-msg').textContent = msg;
  els.log.appendChild(line);
  while (els.log.childElementCount > 500) els.log.removeChild(els.log.firstChild);
  els.log.scrollTop = els.log.scrollHeight;
}

// ---------------- Generator Source & Jumper Modal UI ----------------

function updateGeneratorSourceUI(source) {
  const isFreq = source === 1 || source === '1' || source === 2 || source === '2';
  const isDds = source === 1 || source === '1';
  const isPwm = source === 2 || source === '2';
  if (els.ddsMcoClockField) els.ddsMcoClockField.classList.toggle('field-highlight', isDds);
  if (els.ddsCenterField) els.ddsCenterField.classList.toggle('field-highlight', isFreq);
  if (els.ddsMinField) els.ddsMinField.classList.toggle('field-highlight', isFreq);
  if (els.ddsMaxField) els.ddsMaxField.classList.toggle('field-highlight', isFreq);
  if (els.kpUnit) els.kpUnit.textContent = isFreq ? '(Hz/ns)' : '(V/ns)';
  if (els.kiUnit) els.kiUnit.textContent = isFreq ? '(Hz/(ns·s))' : '(V/(ns·s))';
  if (els.kdUnit) els.kdUnit.textContent = isFreq ? '(Hz·s/ns)' : '(V·s/ns)';
  if (els.slewUnit) els.slewUnit.textContent = isFreq ? '(Hz/s)' : '(V/s)';
  if (els.slewInput) {
    els.slewInput.step = isFreq ? '100' : '0.1';
    els.slewInput.placeholder = isFreq ? '20000' : '30';
  }
  selectManualTab(isFreq ? 'dds' : 'dac');
}

if (els.ddsMcoClockInput) {
  els.ddsMcoClockInput.addEventListener('change', () => {
    updateMcoClockHint(parseInt(els.ddsMcoClockInput.value, 10));
  });
}

let currentConfirmedSource = Number(els.generatorSourceInput?.value ?? 2);

function showSourceHardwareModal(targetSource) {
  if (!els.jumperModal) return;
  if (targetSource === 2) {
    if (els.modalSourceText) els.modalSourceText.textContent = 'PWM Dither (STM32 TIM1 PA8)';
    if (els.modalReqText) els.modalReqText.innerHTML =
      'Ensure hardware wiring and routing jumpers are correctly configured:<br>' +
      '• Pin <strong>PA8 (TIM1_CH1)</strong> must be connected to the Gate Driver input.<br>' +
      '• A loopback wire/jumper from <strong>PA8 must be connected to PA0 (TIM2_CH1 REF input)</strong> for phase feedback.<br>' +
      '• Physical resistor/jumper on the PCB must route <strong>PA8 (PWM Dither)</strong>, NOT AD9833 DDS or CD4046 VCO!';
    if (els.modalSubText) els.modalSubText.textContent =
      'Operating without routing PA8 to the gate driver and loopback wire to PA0 will leave the transducer without driving signals and break feedback tracking.';
    els.jumperModal.hidden = false;
  } else if (targetSource === 1) {
    if (els.modalSourceText) els.modalSourceText.textContent = 'DDS (AD9833 - Retired)';
    if (els.modalReqText) els.modalReqText.innerHTML =
      '<strong>Notice:</strong> AD9833 DDS is retired because pin PA5 is dedicated to the <strong>Pulse Sonication Controller</strong>.<br>' +
      'Firmware will automatically fallback to <strong>PWM Dither (STM32 TIM1 PA8)</strong> when this source is applied.';
    if (els.modalSubText) els.modalSubText.textContent =
      'Ensure PA8 is connected as the square wave driver output and looped back to PA0.';
    els.jumperModal.hidden = false;
  } else if (targetSource === 0) {
    if (els.modalSourceText) els.modalSourceText.textContent = 'DAC (CD4046 External VCO)';
    if (els.modalReqText) els.modalReqText.innerHTML =
      'Ensure DAC output is connected to the CD4046 VCO frequency control input and PCB selector jumper is routed to the CD4046 output!';
    if (els.modalSubText) els.modalSubText.textContent =
      'Operating without routing the hardware connections properly will leave the transducer without driving signals and break feedback tracking.';
    els.jumperModal.hidden = false;
  }
}

if (els.generatorSourceInput) {
  els.generatorSourceInput.addEventListener('change', () => {
    const selected = Number(els.generatorSourceInput.value);
    if (selected !== currentConfirmedSource) {
      showSourceHardwareModal(selected);
    }
    // Keep the displayed gain units tied to the last confirmed active source.
    updateConfigControls();
  });
}

if (els.sourceHardwareWarningBtn) {
  els.sourceHardwareWarningBtn.addEventListener('click', () => {
    const selected = Number(els.generatorSourceInput?.value ?? currentConfirmedSource);
    showSourceHardwareModal(selected);
  });
}

if (els.modalCancelBtn) {
  els.modalCancelBtn.addEventListener('click', () => {
    if (els.jumperModal) els.jumperModal.hidden = true;
    els.generatorSourceInput.value = String(currentConfirmedSource);
    updateConfigControls();
    log('info', 'Generator source change cancelled');
  });
}

if (els.modalConfirmBtn) {
  els.modalConfirmBtn.addEventListener('click', () => {
    if (els.jumperModal) els.jumperModal.hidden = true;
    currentConfirmedSource = Number(els.generatorSourceInput.value);
    updateConfigControls();
    const sel = currentConfirmedSource;
    const names = { 0: 'DAC (CD4046)', 1: 'DDS (AD9833)', 2: 'PWM Dither (TIM1 PA8)' };
    const name = names[sel] || 'Unknown';
    log('warn', `${name} selected. Check hardware wiring/jumpers, then Apply to switch source and read its gains.`);
  });
}

// ---------------- Helpers ----------------
function fmt(value, decimals) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return Number(value).toFixed(decimals);
}

// ---------------- Wire up events ----------------
els.applyCfgBtn.addEventListener('click', onApplyConfig);
els.saveCfgBtn.addEventListener('click', onSaveConfig);
els.loadCfgBtn.addEventListener('click', onLoadConfig);
if (els.resetEepromBtn) els.resetEepromBtn.addEventListener('click', onResetEeprom);
els.resetLoopBtn.addEventListener('click', onResetLoop);
els.runLoopBtn.addEventListener('click', onRunLoop);
els.shutdownBtn.addEventListener('click', onShutdown);
els.manualSetBtn.addEventListener('click', onManualSet);
els.manualDacSlider.addEventListener('input', onManualSlider);
if (els.manualDacInput) {
  els.manualDacInput.addEventListener('input', onManualDacInput);
  els.manualDacInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') onManualSet(); });
}

if (els.tabManualDac) els.tabManualDac.addEventListener('click', () => selectManualTab('dac'));
if (els.tabManualDds) els.tabManualDds.addEventListener('click', () => selectManualTab('dds'));

if (els.manualDdsSetBtn) els.manualDdsSetBtn.addEventListener('click', onManualDdsSet);
if (els.manualDdsSlider) els.manualDdsSlider.addEventListener('input', onManualDdsSlider);
if (els.manualDdsInput) {
  els.manualDdsInput.addEventListener('input', onManualDdsInput);
  els.manualDdsInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') onManualDdsSet(); });
}
els.refreshCfgBtn.addEventListener('click', () => { refreshConfiguration(); log('info', 'Requesting configuration from firmware…'); });
els.pauseBtn.addEventListener('click', () => {
  state.paused = !state.paused;
  els.pauseBtn.textContent = state.paused ? 'Resume' : 'Pause';
  els.pauseBtn.classList.toggle('btn-warn', state.paused);
  log('info', state.paused ? 'Chart streaming paused' : 'Chart streaming resumed');
});
els.clearBtn.addEventListener('click', clearCharts);
els.clearLogBtn.addEventListener('click', () => { els.log.innerHTML = ''; });

// ---------------- Logging control ----------------
function setLoggingUi(active, file, rows) {
  els.startLogBtn.hidden = active;
  els.startLogBtn.disabled = active || !state.connected;
  els.stopLogBtn.hidden = !active;
  els.logChip.hidden = !active;
  if (active) {
    const fname = file ? file.split(/[\\/]/).pop() : '';
    els.logChip.textContent = `● ${fname} · ${rows ?? 0} rows`;
  }
}

async function onStartLogging() {
  if (state.logging) return;
  if (!state.connected) { log('warn', 'Not connected — cannot start logging'); return; }
  const file = await call('StartLogging');
  if (file) {
    state.logging = true;
    state.logStartSample = state.sampleCount;
    els.logChip.dataset.fname = file.split(/[\\/]/).pop() || '';
    setLoggingUi(true, file, 0);
    log('ok', `CSV logging started → ${file}`);
  } else {
    log('warn', 'Could not start logging (no connection or already active)');
  }
}

async function onStopLogging() {
  if (!state.logging) return;
  const file = await call('StopLogging');
  if (file) {
    state.logging = false;
    setLoggingUi(false, null, 0);
    log('ok', `CSV logging stopped → ${file}`);
  } else {
    state.logging = false;
    setLoggingUi(false, null, 0);
    log('warn', 'No active logging session');
  }
}

els.startLogBtn.addEventListener('click', onStartLogging);
els.stopLogBtn.addEventListener('click', onStopLogging);

// ---------------- Frequency Calibration & Sweep ----------------
const calState = {
  running: false,
  aborting: false,
  results: [],
  samples: [],
  runConfig: null,
  runStatus: 'idle',
};

const MAX_CAL_POINTS = 2000;

function getCalibrationPlan(startFreq, stopFreq, stepSize, settleTime) {
  if (![startFreq, stopFreq, stepSize, settleTime].every(Number.isFinite)) {
    return { error: 'Enter all sweep values as numbers.' };
  }
  if (![startFreq, stopFreq, stepSize, settleTime].every(Number.isInteger)) {
    return { error: 'Sweep values must be whole numbers.' };
  }
  if (startFreq < 1000 || stopFreq > 500000 || stopFreq < startFreq) {
    return { error: 'Frequency range must be ascending and within 1,000–500,000 Hz.' };
  }
  if (stepSize < 1 || stepSize > 50000) {
    return { error: 'Step size must be 1–50,000 Hz.' };
  }
  if (settleTime < 50 || settleTime > 10000) {
    return { error: 'Settle time must be 50–10,000 ms.' };
  }
  const total = Math.floor((stopFreq - startFreq) / stepSize) + 1;
  if (total > MAX_CAL_POINTS) {
    return { error: `Sweep would create ${total.toLocaleString()} points. Increase step size; limit is ${MAX_CAL_POINTS.toLocaleString()}.` };
  }
  return { startFreq, stopFreq, stepSize, settleTime, total };
}

function setCalibrationError(message) {
  if (!els.calValidationMessage) return;
  els.calValidationMessage.textContent = message;
  els.calValidationMessage.hidden = !message;
}

function setCalibrationProgress(completed, total) {
  const pct = total ? Math.round((completed / total) * 100) : 0;
  if (els.calProgressText) els.calProgressText.textContent = `Step ${completed} of ${total} (${pct}%)`;
  if (els.calProgressFill) els.calProgressFill.style.width = `${pct}%`;
  if (els.calProgressBar) els.calProgressBar.setAttribute('aria-valuenow', String(pct));
}

function updateCalibrationSummary() {
  if (!els.calSummary) return;
  const missing = calState.results.filter(item => item.status === 'NO_DATA').length;
  const measured = calState.results.length - missing;
  els.calSummary.textContent = calState.results.length
    ? `${calState.runStatus === 'complete' ? 'Sweep complete' : 'Sweep stopped'} · ${measured} measured · ${missing} without telemetry · ${calState.results.length} total. No PASS/FAIL limit configured.`
    : 'No sweep recorded.';
}

function setCalBadge(status) {
  if (!els.calStatusChip) return;
  els.calStatusChip.className = 'chip';
  switch (status) {
    case 'running':
      els.calStatusChip.classList.add('chip-primary');
      els.calStatusChip.textContent = 'Sweeping…';
      break;
    case 'complete':
      els.calStatusChip.classList.add('chip-success');
      els.calStatusChip.textContent = 'Complete';
      break;
    case 'aborted':
      els.calStatusChip.classList.add('chip-warn');
      els.calStatusChip.textContent = 'Stopped';
      break;
    default:
      els.calStatusChip.textContent = 'Idle';
      break;
  }
}

function clearCalibrationResults() {
  if (calState.running) return;
  calState.results = [];
  calState.samples = [];
  calState.runConfig = null;
  calState.runStatus = 'idle';
  if (els.calTableBody) els.calTableBody.innerHTML = '';
  if (els.calProgressWrapper) els.calProgressWrapper.hidden = true;
  setCalibrationProgress(0, 0);
  setCalibrationError('');
  updateCalibrationSummary();
  if (els.calLiveStats) els.calLiveStats.textContent = 'Target: — | REF input: — | Difference: —';
  if (els.downloadCalCsvBtn) els.downloadCalCsvBtn.disabled = true;
  if (els.clearCalBtn) els.clearCalBtn.disabled = true;
  setCalBadge('idle');
  log('info', 'Calibration results cleared');
}

function renderCalTableRow(item) {
  if (!els.calTableBody) return;
  const tr = document.createElement('tr');

  const hasData = item.status === 'MEASURED';
  const sign = hasData && item.deviation > 0 ? '+' : '';
  const errSign = hasData && item.errorPct > 0 ? '+' : '';

  tr.innerHTML = `
    <td>${item.step}</td>
    <td class="mono">${fmt(item.target, 2)}</td>
    <td class="mono ${hasData ? '' : 'cal-no-data'}">${hasData ? fmt(item.measured, 2) : '—'}</td>
    <td class="mono">${hasData ? sign + fmt(item.deviation, 2) : '—'}</td>
    <td class="mono">${hasData ? errSign + fmt(item.errorPct, 4) + '%' : '—'}</td>
    <td class="mono">${item.settleTimeMs}</td>
    <td class="${hasData ? '' : 'cal-no-data'}">${hasData ? 'Measured' : 'No data'}</td>
  `;

  els.calTableBody.appendChild(tr);
  if (els.calTableBody.parentElement) {
    els.calTableBody.parentElement.scrollTop = els.calTableBody.parentElement.scrollHeight;
  }
}

async function startCalibrationSweep() {
  if (calState.running) return;
  if (!state.connected) {
    log('warn', 'Cannot start calibration: device not connected');
    return;
  }

  const plan = getCalibrationPlan(
    Number(els.calStartFreqInput?.value), Number(els.calStopFreqInput?.value),
    Number(els.calStepFreqInput?.value), Number(els.calSettleTimeInput?.value)
  );
  if (plan.error) {
    setCalibrationError(plan.error);
    log('error', `Calibration Error: ${plan.error}`);
    return;
  }
  setCalibrationError('');
  const { startFreq, stopFreq, stepSize, settleTime, total } = plan;

  calState.running = true;
  calState.aborting = false;
  calState.results = [];
  calState.samples = [];
  calState.runConfig = {
    startFreq, stopFreq, stepSize, settleTime, total,
    startedAt: new Date().toISOString(),
    generatorSource: state.config?.GeneratorSource,
    refCompEnabled: state.config?.RefCompEnabled,
    refResistanceOhms: state.config?.RefResistanceOhms,
    refCapacitanceNf: state.config?.RefCapacitanceNf
  };
  calState.runStatus = 'running';

  if (els.calTableBody) els.calTableBody.innerHTML = '';
  if (els.calProgressWrapper) els.calProgressWrapper.hidden = false;
  setCalibrationProgress(0, total);
  if (els.calSummary) els.calSummary.textContent = 'Sweep running. Waiting for fresh telemetry after each settle period.';
  if (els.startCalBtn) els.startCalBtn.hidden = true;
  if (els.stopCalBtn) {
    els.stopCalBtn.hidden = false;
    els.stopCalBtn.disabled = false;
  }
  if (els.downloadCalCsvBtn) els.downloadCalCsvBtn.disabled = true;
  if (els.clearCalBtn) els.clearCalBtn.disabled = true;
  if (els.calStartFreqInput) els.calStartFreqInput.disabled = true;
  if (els.calStopFreqInput) els.calStopFreqInput.disabled = true;
  if (els.calStepFreqInput) els.calStepFreqInput.disabled = true;
  if (els.calSettleTimeInput) els.calSettleTimeInput.disabled = true;

  setCalBadge('running');
  log('info', `Starting frequency sweep: ${total} steps (${startFreq} Hz → ${stopFreq} Hz, step: ${stepSize} Hz, settle: ${settleTime} ms)`);

  try {
    for (let i = 0; i < total; i++) {
      if (calState.aborting || !state.connected) {
        log('warn', 'Calibration aborted by user or connection lost');
        break;
      }

      const targetFreq = startFreq + i * stepSize;
      const stepNum = i + 1;

      calState.samples = [];

      try {
        await connection.invoke('SetManualFrequency', targetFreq);
      } catch (err) {
        setCalibrationError(`Could not set ${targetFreq} Hz: ${err.message || err}`);
        log('error', `Failed to set manual frequency ${targetFreq} Hz: ${err.message}`);
        break;
      }

      const startTime = performance.now();
      while (performance.now() - startTime < settleTime) {
        if (calState.aborting) break;
        await new Promise(r => setTimeout(r, 20));
      }

      if (calState.aborting) {
        log('warn', 'Calibration aborted during stabilization');
        break;
      }

      // Discard settle-period telemetry. Only samples arriving after settling count.
      calState.samples = [];
      const sampleStart = performance.now();
      while (calState.samples.length < 3 && performance.now() - sampleStart < 1000) {
        if (calState.aborting || !state.connected) break;
        await new Promise(r => setTimeout(r, 20));
      }
      if (calState.aborting || !state.connected) break;

      const samples = calState.samples.slice(-5);
      const measuredFreq = samples.length
        ? samples.reduce((sum, value) => sum + value, 0) / samples.length : null;
      const deviation = measuredFreq === null ? null : measuredFreq - targetFreq;
      const errorPct = deviation === null ? null : (deviation / targetFreq) * 100;

      const item = {
        step: stepNum,
        target: targetFreq,
        measured: measuredFreq,
        deviation: deviation,
        errorPct: errorPct,
        status: measuredFreq === null ? 'NO_DATA' : 'MEASURED',
        sampleCount: samples.length,
        settleTimeMs: settleTime,
        timestamp: new Date().toISOString()
      };

      calState.results.push(item);
      renderCalTableRow(item);
      setCalibrationProgress(stepNum, total);

      if (els.calLiveStats) {
        const sign = deviation !== null && deviation > 0 ? '+' : '';
        const errSign = errorPct !== null && errorPct > 0 ? '+' : '';
        els.calLiveStats.textContent = measuredFreq === null
          ? `Target: ${fmt(targetFreq, 2)} Hz | No fresh REF telemetry`
          : `Target: ${fmt(targetFreq, 2)} Hz | REF input: ${fmt(measuredFreq, 2)} Hz | Difference: ${sign}${fmt(deviation, 2)} Hz (${errSign}${fmt(errorPct, 4)}%)`;
      }
    }
  } catch (err) {
    log('error', `Calibration sweep encountered error: ${err.message}`);
  } finally {
    const wasAborted = calState.aborting || calState.results.length < total;
    calState.runStatus = wasAborted ? 'stopped' : 'complete';
    if (calState.runConfig) calState.runConfig.endedAt = new Date().toISOString();
    calState.running = false;
    calState.aborting = false;
    updateCalibrationSummary();

    if (els.startCalBtn) {
      els.startCalBtn.hidden = false;
      els.startCalBtn.disabled = !state.connected;
    }
    if (els.stopCalBtn) {
      els.stopCalBtn.hidden = true;
    }
    if (els.downloadCalCsvBtn) {
      els.downloadCalCsvBtn.disabled = calState.results.length === 0;
    }
    if (els.clearCalBtn) {
      els.clearCalBtn.disabled = calState.results.length === 0;
    }
    if (els.calStartFreqInput) els.calStartFreqInput.disabled = false;
    if (els.calStopFreqInput) els.calStopFreqInput.disabled = false;
    if (els.calStepFreqInput) els.calStepFreqInput.disabled = false;
    if (els.calSettleTimeInput) els.calSettleTimeInput.disabled = false;

    setCalBadge(wasAborted ? 'aborted' : 'complete');
    if (!wasAborted) {
      log('ok', `Sweep completed (${calState.results.length} points). Review missing telemetry before using the CSV report.`);
    }
  }
}

function stopCalibrationSweep() {
  if (!calState.running) return;
  calState.aborting = true;
  if (els.stopCalBtn) els.stopCalBtn.disabled = true;
  log('info', 'Stopping calibration sweep…');
}

function getGeneratorSourceName(source) {
  if (!Number.isInteger(source)) return 'Unknown';
  switch (source) {
    case 0: return 'CD4046 / DAC VCO (Source 0)';
    case 1: return 'AD9833 DDS (Source 1)';
    case 2: return 'STM32 TIM1 PWM Dither (Source 2)';
    default: return `Source ${source}`;
  }
}

function onDownloadCalibrationCsv() {
  if (calState.results.length === 0) {
    log('warn', 'No calibration results to export');
    return;
  }
  const now = new Date();
  const timestampStr = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `frequency_calibration_${timestampStr}.csv`;
  const run = calState.runConfig;
  const noDataCount = calState.results.filter(item => item.status === 'NO_DATA').length;

  const lines = [
    `# DPLL Ultrasonic Frequency Sweep QA Record (not a calibration certificate)`,
    `# REF input frequency is not a direct DDS output measurement`,
    `# Export Date: ${now.toISOString()}`,
    `# Run Start: ${run?.startedAt ?? 'N/A'}`,
    `# Run End: ${run?.endedAt ?? 'N/A'}`,
    `# Run Status: ${calState.runStatus}`,
    `# Generator Source: ${getGeneratorSourceName(run?.generatorSource)}`,
    `# Reference RC: enabled=${run?.refCompEnabled ?? 'unsupported'}; R=${run?.refResistanceOhms ?? 'N/A'} ohm; C=${run?.refCapacitanceNf ?? 'N/A'} nF; phase correction=+atan(2*pi*f*R*C)`,
    `# Target Range: ${run?.startFreq ?? 'N/A'} Hz - ${run?.stopFreq ?? 'N/A'} Hz (Step: ${run?.stepSize ?? 'N/A'} Hz)`,
    `# Settle Time: ${run?.settleTime ?? 'N/A'} ms`,
    `# Planned Steps: ${run?.total ?? 'N/A'}`,
    `# Recorded Steps: ${calState.results.length}; Missing Telemetry: ${noDataCount}`,
    `# No PASS/FAIL tolerance configured`,
    `Step,Target_Frequency_Hz,Reference_Input_Frequency_Hz,Reference_Minus_Target_Hz,Reference_Minus_Target_Percent,Settle_Time_ms,Sample_Count,Status,Timestamp`
  ];

  for (const r of calState.results) {
    lines.push([
      r.step,
      r.target.toFixed(2),
      r.measured === null ? '' : r.measured.toFixed(2),
      r.deviation === null ? '' : r.deviation.toFixed(2),
      r.errorPct === null ? '' : r.errorPct.toFixed(4),
      r.settleTimeMs,
      r.sampleCount,
      r.status,
      `"${r.timestamp}"`
    ].join(','));
  }

  const csvContent = lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  log('ok', `Calibration CSV exported: ${filename}`);
}

if (els.startCalBtn) els.startCalBtn.addEventListener('click', startCalibrationSweep);
if (els.stopCalBtn) els.stopCalBtn.addEventListener('click', stopCalibrationSweep);
if (els.downloadCalCsvBtn) els.downloadCalCsvBtn.addEventListener('click', onDownloadCalibrationCsv);
if (els.clearCalBtn) els.clearCalBtn.addEventListener('click', clearCalibrationResults);

['calStartFreqInput', 'calStopFreqInput', 'calStepFreqInput', 'calSettleTimeInput'].forEach(id => {
  if (els[id]) {
    els[id].addEventListener('input', () => { els[id].dataset.userEdited = 'true'; });
  }
});

// ---------------- Pulse Sonication Controller (PA5 Hardware Timer) ----------------
let lastSonicState = 0;

function readSonicationInput(input, label, min, max) {
  const raw = input?.value?.trim() ?? '';
  const value = Number(raw);
  if (!/^(0|[1-9]\d*)$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${label} must be an integer from ${min} to ${max}.`);
  }
  return value;
}

function updateSonicCalcDisplay() {
  if (!els.sonicOnTimeInput || !els.sonicRestTimeInput || !els.sonicCalcDisplay) return;
  let onMs, restMs;
  try {
    onMs = readSonicationInput(els.sonicOnTimeInput, 'ON duration', 1, 3600000);
    restMs = readSonicationInput(els.sonicRestTimeInput, 'Rest duration', 0, 3600000);
  } catch {
    els.sonicCalcDisplay.textContent = 'Enter valid durations';
    return;
  }
  const periodMs = onMs + restMs;
  const dutyPct = periodMs > 0 ? ((onMs / periodMs) * 100).toFixed(1) : '100.0';
  els.sonicCalcDisplay.textContent = `${dutyPct}% duty (${periodMs} ms period)`;
}

for (const input of [els.sonicOnTimeInput, els.sonicRestTimeInput, els.sonicCyclesInput]) {
  if (input) input.addEventListener('input', () => {
    if (els.sonicInputError) els.sonicInputError.hidden = true;
    updateSonicCalcDisplay();
  });
}

const sonicRun = { hasRun: false, abortedByUser: false, target: 0, finished: 0, startedScope: false };

function onSonicationStatus(status) {
  if (!status) return;

  const sonicState = status.state ?? status.State ?? 0;
  const currentCycle = status.currentCycle ?? status.CurrentCycle ?? 0;
  const targetCycles = status.targetCycles ?? status.TargetCycles ?? 0;
  const remainingMs = status.remainingMs ?? status.RemainingMs ?? 0;
  const elapsedMs = status.elapsedMs ?? status.ElapsedMs ?? 0;

  // Update Status Chip
  if (els.sonicStatusChip) {
    els.sonicStatusChip.className = 'chip';
    if (sonicState === 1) {
      els.sonicStatusChip.classList.add('chip-ok');
      els.sonicStatusChip.textContent = 'SONICATION ON';
    } else if (sonicState === 2) {
      els.sonicStatusChip.classList.add('chip-warn');
      els.sonicStatusChip.textContent = 'RESTING';
    } else {
      els.sonicStatusChip.textContent = 'IDLE';
    }
  }

  // Update Buttons
  const isActive = (sonicState === 1 || sonicState === 2);
  if (els.startSonicBtn) els.startSonicBtn.disabled = !state.connected || isActive;
  if (els.stopSonicBtn) els.stopSonicBtn.disabled = !state.connected || !isActive;

  // Bar = number of FINISHED cycles / total cycles (a cycle = ON + REST).
  // Cycle 3 of 10 running -> 2 finished -> 20%. The bar only moves forward.
  // When the sequence ends (firmware reports IDLE with cycle=0) the last
  // value is held: 100% "Completed", or the reached value "Aborted".
  if (isActive) {
    sonicRun.target = targetCycles;
    sonicRun.finished = Math.max(0, currentCycle - 1);
    sonicRun.abortedByUser = false;
    sonicRun.hasRun = true;
  } else if (sonicRun.hasRun && !sonicRun.abortedByUser && sonicRun.target > 0) {
    sonicRun.finished = sonicRun.target; // natural completion
  }

  let cyclePct = 0;
  if (sonicRun.hasRun && sonicRun.target > 0) {
    cyclePct = Math.min(100, (sonicRun.finished / sonicRun.target) * 100);
  }
  const targetLabel = sonicRun.target === 0 ? '\u221E' : sonicRun.target;

  if (els.sonicProgressCycleText) {
    if (isActive) {
      els.sonicProgressCycleText.textContent =
        `Cycle ${currentCycle} / ${targetLabel} \u2014 ${sonicState === 1 ? 'ON' : 'REST'}`;
    } else if (sonicRun.hasRun) {
      els.sonicProgressCycleText.textContent = sonicRun.abortedByUser
        ? `Aborted \u2014 ${sonicRun.finished} / ${targetLabel} cycles done`
        : `Completed \u2014 ${sonicRun.finished} / ${targetLabel} cycles done`;
    } else {
      els.sonicProgressCycleText.textContent = 'Idle';
    }
  }

  if (els.sonicProgressTimeText) {
    const elapsedSec = (elapsedMs / 1000.0).toFixed(1);
    if (isActive) {
      const pctStr = targetCycles > 0 ? `${cyclePct.toFixed(0)}% done | ` : '';
      els.sonicProgressTimeText.textContent = `${pctStr}Phase Remaining: ${remainingMs} ms | Elapsed: ${elapsedSec} s`;
    } else if (sonicRun.hasRun && sonicRun.target > 0) {
      els.sonicProgressTimeText.textContent = `${cyclePct.toFixed(0)}%`;
    } else {
      els.sonicProgressTimeText.textContent = '';
    }
  }

  if (els.sonicProgressFill) {
    els.sonicProgressFill.className = 'sonic-progress-fill';
    if (isActive && targetCycles === 0) {
      els.sonicProgressFill.classList.add('continuous');
      els.sonicProgressFill.style.width = '100%';
    } else {
      if (sonicState === 2) els.sonicProgressFill.classList.add('phase-rest');
      els.sonicProgressFill.style.width = `${cyclePct}%`;
    }
  }

  // Log state transitions
  if (sonicState !== lastSonicState) {
    if (sonicState === 1) {
      log('ok', `[Sonication] Phase ON: Cycle ${currentCycle}/${targetCycles || '\u221E'}`);
    } else if (sonicState === 2) {
      log('info', `[Sonication] Phase REST: Pausing between cycles`);
    } else if (sonicState === 0 && lastSonicState !== 0) {
      log('ok', `[Sonication] Sequence completed (${(elapsedMs / 1000.0).toFixed(2)} s total)`);
      if (sonicRun.startedScope && els.scopeContinuousCheck) {
        els.scopeContinuousCheck.checked = false;
        toggleContinuousScope();
        sonicRun.startedScope = false;
      }
    }
    lastSonicState = sonicState;
  }
}
if (els.startSonicBtn) {
  els.startSonicBtn.addEventListener('click', async () => {
    if (!state.connected || connection?.state !== signalR.HubConnectionState.Connected) {
      if (els.sonicInputError) {
        els.sonicInputError.textContent = 'Connect the device before starting sonication.';
        els.sonicInputError.hidden = false;
      }
      return;
    }
    let onMs, restMs, cycles;
    try {
      onMs = readSonicationInput(els.sonicOnTimeInput, 'ON duration', 1, 3600000);
      restMs = readSonicationInput(els.sonicRestTimeInput, 'Rest duration', 0, 3600000);
      cycles = readSonicationInput(els.sonicCyclesInput, 'Cycles', 0, 1000000);
    } catch (err) {
      if (els.sonicInputError) {
        els.sonicInputError.textContent = err.message;
        els.sonicInputError.hidden = false;
      }
      log('error', `Invalid sonication input: ${err.message}`);
      return;
    }
    if (els.sonicInputError) els.sonicInputError.hidden = true;

    log('info', `Starting pulse sonication: ON=${onMs} ms, Rest=${restMs} ms, Cycles=${cycles === 0 ? 'Continuous' : cycles}`);
    try {
      await connection.invoke('StartSonication', onMs, restMs, cycles);
      if (els.startSonicBtn) els.startSonicBtn.disabled = true;
      if (els.stopSonicBtn) els.stopSonicBtn.disabled = false;
      if (els.scopeContinuousCheck && !els.scopeContinuousCheck.checked) {
        els.scopeContinuousCheck.checked = true;
        sonicRun.startedScope = true;
        toggleContinuousScope();
      }
    } catch (err) {
      log('danger', `Failed to start sonication: ${err.message || err}`);
    }
  });
}

if (els.stopSonicBtn) {
  els.stopSonicBtn.addEventListener('click', async () => {
    log('warn', 'Aborting pulse sonication sequence...');
    try {
      sonicRun.abortedByUser = true;
      await connection.invoke('StopSonication');
      if (els.startSonicBtn) els.startSonicBtn.disabled = !state.connected;
      if (els.stopSonicBtn) els.stopSonicBtn.disabled = true;
    } catch (err) {
      log('danger', `Failed to stop sonication: ${err.message || err}`);
    }
  });
}

updateSonicCalcDisplay();

// ---------------- Phase Response & Bode Plot Sweep ----------------
const bodeState = {
  running: false,
  unit: 'deg', // 'deg' | 'ns'
  results: [],
  coarseResults: [],
  fineResults: [],
  fineSweep: null,
  fineStageSize: 7,
  activeSweep: 'phase',
  selectedPoint: null,
  targetCrossFreqHz: null,
  zeroCrossFreqHz: null,
  resonanceCandidate: null,
  coarseCandidate: null,
  coarseSweep: null,
  finderBaselineHz: null,
  finderBaselineStepHz: null,
  finderRun: null,
  finderObjective: els.finderObjectiveInput?.value === 'phase_zero' ? 'phase_zero' : 'current_peak',
  finderSeriesId: null,
  finderStage: 0,
  finderStablePasses: 0,
  finderTrackHz: null,
  finderLastStepHz: null,
  pulseOnMs: 60,
  restGapMs: 150,
};

const finderHistoryKey = 'dpll.trueResonanceFinder.history.v1';
const completedPhaseSweepKey = 'dpll.completedPhaseSweep.v1';

function saveCompletedPhaseSweep() {
  if (!bodeState.coarseSweep?.completed || !bodeState.coarseResults.length) return;
  try {
    sessionStorage.setItem(completedPhaseSweepKey, JSON.stringify({
      sweep: bodeState.coarseSweep,
      points: bodeState.coarseResults,
      objective: bodeState.finderObjective,
      unit: bodeState.unit,
      seriesId: bodeState.finderSeriesId,
      targetPhaseNs: bodeState.overrideTargetPhaseNs ?? state.config?.TargetPhase ?? 0,
    }));
  } catch {
    log('warn', '[Bode] Could not keep the completed phase sweep for navigation. Export CSV before leaving this page.');
  }
}

function restoreCompletedPhaseSweep() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(completedPhaseSweepKey));
  } catch {
    return;
  }
  if (!saved?.sweep?.completed || !Array.isArray(saved.points) ||
      !saved.points.length || saved.points.length > 5000 ||
      !saved.points.every(p => p && [p.step, p.samples, p.target, p.measured, p.phaseDeg, p.phaseNs, p.currentMa].every(Number.isFinite))) return;

  bodeState.coarseSweep = saved.sweep;
  bodeState.coarseResults = saved.points;
  bodeState.results = [...saved.points];
  bodeState.finderSeriesId = saved.seriesId ?? null;
  bodeState.finderObjective = saved.objective === 'phase_zero' ? 'phase_zero' : 'current_peak';
  if (els.finderObjectiveInput) els.finderObjectiveInput.value = bodeState.finderObjective;
  setBodeUnit(saved.unit === 'ns' ? 'ns' : 'deg');
  if (els.bodeTableBody) els.bodeTableBody.innerHTML = '';
  for (const point of saved.points) renderBodeTableRow(point);
  updateBodeCrossingsSummary(Number.isFinite(saved.targetPhaseNs) ? saved.targetPhaseNs : 0);
  setBodeBadge('complete');
  for (const btn of [els.copyBodeImgBtn, els.downloadBodeImgBtn, els.downloadBodeCsvBtn, els.clearBodeBtn]) {
    if (btn) btn.disabled = false;
  }
  if (els.bodeProgressWrapper) els.bodeProgressWrapper.hidden = false;
  if (els.bodeProgressFill) els.bodeProgressFill.style.width = '100%';
  if (els.bodeProgressText) els.bodeProgressText.textContent = `Restored completed sweep (${saved.points.length} points)`;
}

function getCapacitorMatchingSweep() {
  const sweep = bodeState.coarseSweep;
  if (bodeState.running || !sweep?.completed || !sweep.matching) throw new Error('Complete a new phase sweep after entering the installed capacitor and condition. For older untagged data, export/import the phase CSV with its known capacitor and conditions. Aborted sweeps cannot be saved.');
  const fields = ['FirmwareVersion', 'PhaseSource', 'GeneratorSource', 'ReferenceCaptureEdge', 'ZcdCaptureEdge',
    'GoertzelPhaseOffsetDeg', 'BurdenResistanceOhms', 'BurdenCapacitanceNf', 'CtSecondaryInductanceMh',
    'CtTurnsRatio', 'FrontEndAttenuation', 'BurdenCompEnabled', 'RefCompEnabled', 'RefResistanceOhms', 'RefCapacitanceNf', 'DdsMcoClock'];
  const calibration = Object.fromEntries(fields.map(k => [k, sweep.configuration[k] ?? null]));
  if (sweep.endConfiguration && fields.some(k => (sweep.configuration[k] ?? null) !== (sweep.endConfiguration[k] ?? null)))
    throw new Error('Generator or phase calibration changed during the sweep. Use one stable acquisition configuration.');
  return { ...sweep.matching, id: sweep.id, savedAt: new Date().toISOString(), phaseSource: sweep.configuration.PhaseSource,
    signature: JSON.stringify({calibration,pulseOnMs:sweep.pulseOnMs,restGapMs:sweep.restGapMs}),
    acquisition: { ...calibration, pulseOnMs:sweep.pulseOnMs, restGapMs:sweep.restGapMs },
    points: bodeState.coarseResults.map(p => ({target:p.target,currentMa:p.currentMa,phaseDeg:p.phaseDeg,valid:p.valid,timestamp:p.timestamp})) };
}
let finderHistory = [];
try {
  const saved = JSON.parse(localStorage.getItem(finderHistoryKey) || '[]');
  if (Array.isArray(saved)) finderHistory = saved.slice(-100);
} catch (_) { /* Browser storage may be unavailable. The current session still works. */ }

function describeFinderEntry(entry, history) {
  if (entry.adaptive) {
    const detail = entry.status === 'Noise limited' ? 'Peak prominence was not greater than three times the residual variation; no further refinement or expansion.'
      : entry.status === 'Reference changed' ? 'Fixed-frequency reference changed beyond the stage tolerance; the stationary-response assumption is not supported.'
      : entry.status === 'Budget reached' ? 'Measurement budget reached before the target was established.'
      : entry.status === 'Aborted' || entry.status === 'Frequency boundary' ? 'Search stopped; response is not validated.'
      : 'Bracket width is an algorithmic interval, not a measured confidence interval.';
    const refs = [entry.referenceCurrentChangePct, entry.referencePhaseChangeDeg, entry.variationCurrentMa].every(Number.isFinite)
      ? ` Reference change: ${entry.referenceCurrentChangePct.toFixed(3)}% current, ${entry.referencePhaseChangeDeg.toFixed(3)} deg phase. Residual variation: ${entry.variationCurrentMa.toFixed(3)} mA.` : '';
    return `${entry.validPoints} valid measurements; remaining bracket ${entry.finalBracketHz == null ? 'unknown' : entry.finalBracketHz.toFixed(2) + ' Hz'}, target ${entry.resolutionHz.toFixed(2)} Hz. ${detail}${refs}`;
  }
  if (entry.objective === 'phase_zero') return entry.fineHz == null
    ? 'No continuous rising PWM-current zero crossing was established in this measurement.'
    : `Rising PWM-current zero crossing at ${entry.fineHz.toFixed(2)} Hz. This is an electrical phase measurement; mechanical resonance is unverified.`;
  if (entry.candidateQuality?.ambiguous) return 'Two response peaks have similar ranking. The selected peak remains provisional; convergence is withheld.';
  if (entry.fineHz == null) return entry.status === 'Aborted'
    ? 'Measurement stopped before a fine peak was established.'
    : 'No interior current peak was identified in this measurement.';
  const peers = history.filter(r => r.seriesId === entry.seriesId && r.fineHz != null && r.time < entry.time);
  if (!peers.length) return `Fine peak ${entry.fineHz.toFixed(1)} Hz is the reference for this sweep series.`;
  const first = peers[0];
  const previous = peers[peers.length - 1];
  const fromFirst = entry.fineHz - first.fineHz;
  const fromPrevious = entry.fineHz - previous.fineHz;
  const direction = fromFirst > 0 ? 'higher' : fromFirst < 0 ? 'lower' : 'unchanged';
  const resolution = Math.max(entry.stepHz || 0, first.stepHz || 0);
  const currentChange = Number.isFinite(first.currentMa) && first.currentMa > 0 && Number.isFinite(entry.currentMa)
    ? ` Current peak changed ${((entry.currentMa / first.currentMa - 1) * 100).toFixed(1)}% from first verify.` : '';
  if (Math.abs(fromFirst) <= resolution) return `Peak is within one ${resolution.toFixed(1)} Hz sweep step of first verify; no resolvable frequency shift.${currentChange}`;
  return `Peak is ${Math.abs(fromFirst).toFixed(1)} Hz ${direction} than first verify and ${Math.abs(fromPrevious).toFixed(1)} Hz ${fromPrevious >= 0 ? 'higher' : 'lower'} than previous verify.${currentChange} Liquid/vial temperature, vial geometry, loading and drive conditions may contribute; this data does not isolate a cause.`;
}

function renderFinderHistory() {
  if (!els.finderHistoryBody) return;
  els.finderHistoryBody.replaceChildren();
  if (els.finderHistoryExportBtn) els.finderHistoryExportBtn.disabled = finderHistory.length === 0;
  if (!finderHistory.length) {
    const row = els.finderHistoryBody.insertRow();
    const cell = row.insertCell(); cell.colSpan = 12; cell.textContent = 'No verifications yet.';
    return;
  }
  finderHistory.slice().reverse().forEach((entry, index) => {
    const row = els.finderHistoryBody.insertRow();
    [finderHistory.length - index, entry.stage ?? '—', new Date(entry.time).toLocaleString(),
      entry.initialHz.toFixed(1), entry.fineHz == null ? '—' : entry.fineHz.toFixed(1),
      Number.isFinite(entry.stepHz) ? entry.stepHz.toFixed(2) : '—',
      Number.isFinite(entry.peakWidthHz) ? entry.peakWidthHz.toFixed(1) : '—',
      entry.localPeakCount ?? '—',
      entry.shiftFromFirstHz == null ? '—' : `${entry.shiftFromFirstHz >= 0 ? '+' : ''}${entry.shiftFromFirstHz.toFixed(1)}`,
      entry.currentMa == null ? '—' : entry.currentMa.toFixed(1), entry.status,
      describeFinderEntry(entry, finderHistory)]
      .forEach(value => { row.insertCell().textContent = String(value); });
  });
}

function clearFinderHistory() {
  finderHistory = [];
  try { localStorage.removeItem(finderHistoryKey); } catch (_) { /* Session history is cleared. */ }
  renderFinderHistory();
  if (els.finderExplanation) els.finderExplanation.textContent = 'The first fine sweep establishes a reference. Later results show observed changes from that reference and the previous verification.';
}

function recordFinderRun(status, candidate = null) {
  const run = bodeState.finderRun;
  if (!run) return;
  const fineHz = candidate?.frequencyHz ?? null;
  const first = finderHistory.find(r => r.seriesId === run.seriesId && r.fineHz != null);
  const firstFineHz = first?.firstFineHz ?? first?.fineHz ?? fineHz;
  const shiftFromFirstHz = fineHz === null || firstFineHz === null ? null : fineHz - firstFineHz;
  const actualStatus = fineHz === null ? status : ['Noise limited', 'Reference changed', 'Frequency boundary', 'Bracket resolved', 'Budget reached', 'Measured once', 'Ambiguous', 'Refining', 'Peak repeatable', 'Phase crossing repeatable', 'Stage limit'].includes(status) ? status
    : !first ? 'Reference' : Math.abs(shiftFromFirstHz) <= Math.max(run.stepHz, first.stepHz) ? 'Consistent' : 'Shifted';
  const scanPoints = bodeState.results.filter(p => !p.pointRole || p.pointRole === 1);
  const localPeakCount = scanPoints.filter((p, i, a) => p.valid && p.currentMa > 0 && i > 0 && i < a.length - 1 &&
    a[i - 1].valid && a[i + 1].valid && a[i - 1].refinementStage === p.refinementStage && a[i + 1].refinementStage === p.refinementStage &&
    p.currentMa > a[i - 1].currentMa && p.currentMa >= a[i + 1].currentMa).length;
  const entry = { ...run, time: new Date().toISOString(), fineHz,
    shiftHz: fineHz === null ? null : fineHz - run.initialHz,
    firstFineHz, shiftFromFirstHz,
    currentMa: candidate?.currentMa ?? null,
    phaseDeg: candidate?.phaseDeg ?? null,
    phaseNs: candidate?.phaseNs ?? null,
    phaseCrossingHz: candidate?.phaseCrossingHz ?? null,
    validPoints: bodeState.results.filter(r => r.valid).length,
    localPeakCount,
    candidateQuality: candidate ? { prominenceMa: candidate.prominenceMa, noiseMa: candidate.noiseMa,
      widthHz: candidate.widthHz, ambiguous: candidate.ambiguous } : null,
    status: actualStatus };
  const engineerNote = describeFinderEntry(entry, finderHistory);
  if (bodeState.fineSweep) Object.assign(bodeState.fineSweep, entry);
  entry.engineerNote = engineerNote;
  finderHistory.push(entry);
  finderHistory = finderHistory.slice(-100);
  bodeState.finderRun = null;
  try { localStorage.setItem(finderHistoryKey, JSON.stringify(finderHistory)); } catch (_) { /* Keep session history. */ }
  renderFinderHistory();
  if (els.finderExplanation) els.finderExplanation.textContent = engineerNote;
  log(actualStatus === 'Consistent' ? 'ok' : 'info', `[Response Finder] ${actualStatus}: initial ${entry.initialHz.toFixed(1)} Hz, fine ${fineHz === null ? 'N/A' : fineHz.toFixed(1) + ' Hz'}, vs first verify ${shiftFromFirstHz === null ? 'N/A' : shiftFromFirstHz.toFixed(1) + ' Hz'}. ${engineerNote}`);
  return entry;
}

function downloadFinderHistory() {
  if (!finderHistory.length) return;
  const header = 'Run,Time_UTC,Series_ID,Stage,Local_Peak_Count,Initial_Hz,Sweep_Start_Hz,Sweep_Stop_Hz,Step_Hz,Peak_Width_Hz,Step_Selection,Fine_Hz,Shift_From_Initial_Hz,First_Verify_Hz,Shift_From_First_Verify_Hz,Current_Peak_mA,Phase_Crossing_Hz,Valid_Points,Status,Engineer_Note,Objective,Phase_At_Response_Deg,Phase_At_Response_Ns,Planned_Points,Planned_ON_ms';
  const csvCell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const lines = finderHistory.map((r, i) => [i + 1, r.time, r.seriesId ?? '', r.stage ?? '', r.localPeakCount ?? '', r.initialHz, r.startHz, r.stopHz, r.stepHz, r.peakWidthHz ?? '', r.stepSelection ?? '',
    r.fineHz ?? '', r.shiftHz ?? '', r.firstFineHz ?? '', r.shiftFromFirstHz ?? '', r.currentMa ?? '', r.phaseCrossingHz ?? '', r.validPoints, r.status, describeFinderEntry(r, finderHistory), r.objective ?? 'current_peak', r.phaseDeg ?? '', r.phaseNs ?? '', r.plannedPoints ?? '', r.plannedOnMs ?? ''].map(csvCell).join(','));
  const url = URL.createObjectURL(new Blob([[header, ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url;
  link.download = `resonance_verification_history_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
renderFinderHistory();

function flashInputField(el) {
  if (!el || !el.classList) return;
  el.classList.remove('input-flash-highlight');
  void el.offsetWidth;
  el.classList.add('input-flash-highlight');
}

function selectBodePoint(pt) {
  if (!pt || !pt.valid) return;
  bodeState.selectedPoint = pt;
  const fromFine = bodeState.fineResults.includes(pt);
  if (els.bodeSelectedPointBar) els.bodeSelectedPointBar.hidden = false;
  if (els.bodeSelectedPointText) {
    const degSign = pt.phaseDeg >= 0 ? '+' : '';
    const nsSign = pt.phaseNs >= 0 ? '+' : '';
    els.bodeSelectedPointText.textContent =
      `${fromFine ? 'Fine' : 'Phase'} #${pt.step} · ${pt.target.toFixed(1)} Hz (Meas: ${pt.measured.toFixed(2)} Hz) · Phase: ${degSign}${pt.phaseDeg.toFixed(2)}° (${nsSign}${pt.phaseNs.toFixed(1)} ns)`;
  }
  for (const [tableBody, active] of [[els.bodeTableBody, !fromFine], [els.fineBodeTableBody, fromFine]]) {
    if (tableBody?.children) {
      for (const row of Array.from(tableBody.children)) {
        row.classList.toggle('bode-row-selected', active && Number(row.dataset?.step) === pt.step);
      }
    }
  }
  refreshBodeChartData();
}

function makeBodeChartOption(unit) {
  const isDeg = unit === 'deg';
  const yLabel = isDeg ? 'Phase (°)' : 'Phase (ns)';
  const decimals = isDeg ? 2 : 1;
  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: { top: 28, right: 64, bottom: 38, left: 64 },
    legend: {
      data: [yLabel, 'Current (mA)'],
      textStyle: { color: '#8b9bb0', fontSize: 11 },
      top: 2,
    },
    xAxis: {
      type: 'value',
      scale: true,
      name: 'Frequency (Hz)',
      nameLocation: 'middle',
      nameGap: 24,
      nameTextStyle: { color: '#8b9bb0', fontSize: 11 },
      axisLine: { lineStyle: { color: '#223042' } },
      axisTick: { lineStyle: { color: '#223042' } },
      axisLabel: { color: '#8b9bb0', fontSize: 11, formatter: v => Number(v).toFixed(0) },
      splitLine: { lineStyle: { color: '#223042', type: 'dashed' } },
    },
    yAxis: [
      {
        type: 'value',
        scale: true,
        name: yLabel,
        nameLocation: 'middle',
        nameGap: 46,
        nameTextStyle: { color: '#c084fc', fontSize: 11 },
        axisLine: { lineStyle: { color: '#a855f7' } },
        axisTick: { show: false },
        axisLabel: { color: '#c084fc', fontSize: 11, formatter: v => Number(v).toFixed(decimals) },
        splitLine: { lineStyle: { color: '#223042', type: 'dashed' } },
      },
      {
        type: 'value',
        scale: true,
        name: 'Current (mA pk)',
        nameLocation: 'middle',
        nameGap: 46,
        nameTextStyle: { color: '#38bdf8', fontSize: 11 },
        axisLine: { lineStyle: { color: '#38bdf8' } },
        axisTick: { show: false },
        axisLabel: { color: '#38bdf8', fontSize: 11, formatter: v => Number(v).toFixed(0) },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: yLabel,
        type: 'line',
        yAxisIndex: 0,
        data: [],
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { color: '#a855f7', width: 2 },
        itemStyle: { color: '#c084fc' },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: '#a855f738' },
              { offset: 1, color: '#a855f700' },
            ],
          },
        },
      },
      {
        name: 'Current (mA)',
        type: 'line',
        yAxisIndex: 1,
        data: [],
        symbol: 'diamond',
        symbolSize: 4,
        lineStyle: { color: '#38bdf8', width: 1.8, type: 'solid' },
        itemStyle: { color: '#38bdf8' },
      },
    ],
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#121822',
      borderColor: '#223042',
      textStyle: { color: '#e6edf5', fontSize: 12 },
      formatter: (params) => {
        if (!params || !params.length || !params[0].data) return '';
        const d = params[0].data;
        const pt = d.meta;
        if (!pt) return `${Number(d.value[0]).toFixed(1)} Hz: <b>${Number(d.value[1]).toFixed(decimals)}</b>`;
        const currentStr = pt.currentMa > 0 ? `Current: <b>${pt.currentMa.toFixed(1)} mA pk</b><br/>` : '';
        return [
          `Step #${pt.step} · <b>${pt.target.toFixed(1)} Hz</b> (Meas: ${pt.measured.toFixed(2)} Hz)`,
          `Phase (°): <b>${pt.phaseDeg >= 0 ? '+' : ''}${pt.phaseDeg.toFixed(2)}°</b>`,
          `Phase (ns): <b>${pt.phaseNs >= 0 ? '+' : ''}${pt.phaseNs.toFixed(1)} ns</b>`,
          currentStr +
          `Samples: <b>${pt.samples}</b> (${pt.valid ? 'Valid Signal' : 'No Signal'})`,
          `<span style="color:#fbbf24;font-size:11px;">Click point to select as Target Phase / Center Freq</span>`,
        ].join('<br/>');
      },
    },
  };
}

function updateBodeCalcDisplay() {
  if (!els.bodeCalcDisplay) return;
  const startF = parseFloat(els.bodeStartFreqInput?.value || 27000);
  const stopF = parseFloat(els.bodeStopFreqInput?.value || 30000);
  const stepF = parseFloat(els.bodeStepFreqInput?.value || 50);
  const pulseMs = Math.max(15, parseInt(els.bodePulseOnInput?.value, 10) || 60);
  const gapMs = Math.max(10, parseInt(els.bodeRestGapInput?.value, 10) || 150);

  if (isNaN(startF) || isNaN(stopF) || isNaN(stepF) || stopF < startF || stepF <= 0) {
    els.bodeCalcDisplay.textContent = 'Invalid range';
    return;
  }
  const steps = Math.max(1, Math.min(5000, Math.floor((stopF - startF) / stepF + 1.0001)));
  const totalSec = ((steps * (pulseMs + gapMs + 5)) / 1000.0).toFixed(1);
  els.bodeCalcDisplay.textContent = `${steps} steps · ~${totalSec} s`;
  updateFinderPreview();
}

['bodeStartFreqInput', 'bodeStopFreqInput', 'bodeStepFreqInput', 'bodePulseOnInput', 'bodeRestGapInput'].forEach(id => {
  if (els[id]) {
    els[id].addEventListener('input', () => {
      if (id === 'bodeStartFreqInput' || id === 'bodeStopFreqInput') {
        els[id].dataset.userEdited = 'true';
      }
      if (els.bodeInputError) els.bodeInputError.hidden = true;
      updateBodeCalcDisplay();
    });
  }
});

function setBodeBadge(status) {
  if (!els.bodeStatusChip) return;
  els.bodeStatusChip.className = 'chip';
  switch (status) {
    case 'running':
      els.bodeStatusChip.classList.add('chip-primary');
      els.bodeStatusChip.textContent = 'Sweeping…';
      break;
    case 'complete':
      els.bodeStatusChip.classList.add('chip-ok');
      els.bodeStatusChip.textContent = 'Complete';
      break;
    case 'aborted':
      els.bodeStatusChip.classList.add('chip-warn');
      els.bodeStatusChip.textContent = 'Aborted';
      break;
    default:
      els.bodeStatusChip.textContent = 'Idle';
      break;
  }
}

function setBodeInputsDisabled(disabled) {
  if (els.finderObjectiveInput) els.finderObjectiveInput.disabled = disabled;
  ['bodeStartFreqInput', 'bodeStopFreqInput', 'bodeStepFreqInput', 'bodePulseOnInput', 'bodeRestGapInput'].forEach(id => {
    if (els[id]) els[id].disabled = disabled;
  });
}

function setBodeUnit(unit) {
  bodeState.unit = unit === 'ns' ? 'ns' : 'deg';
  const isDeg = bodeState.unit === 'deg';
  if (els.bodeUnitDegBtn) els.bodeUnitDegBtn.classList.toggle('active', isDeg);
  if (els.bodeUnitNsBtn) els.bodeUnitNsBtn.classList.toggle('active', !isDeg);
  if (els.bodeChartUnitLabel) {
    els.bodeChartUnitLabel.textContent = isDeg ? '(° vs Hz)' : '(ns vs Hz)';
  }
  if (state.charts?.bode) {
    state.charts.bode.setOption(makeBodeChartOption(bodeState.unit), true);
    state.charts.matchingSweep?.setOption(makeBodeChartOption(bodeState.unit), true);
    state.charts.finderCoarse?.setOption(makeBodeChartOption(bodeState.unit), true);
    state.charts.fineBode?.setOption(makeBodeChartOption(bodeState.unit), true);
    refreshBodeChartData();
  }
}

function refreshBodeChartData() {
  updateFineExportButtons();
  if (!state.charts?.bode) return;
  const isDeg = bodeState.unit === 'deg';
  const draw = (chart, points, candidate) => {
  if (!chart) return;
  const validPts = points.filter(r => r.valid).sort((a, b) => a.target - b.target);
  const selStep = points.includes(bodeState.selectedPoint) ? bodeState.selectedPoint.step : null;

  const phaseSeriesData = validPts.map(r => {
    const isSel = selStep !== null && r.step === selStep;
    return {
      value: [r.target, isDeg ? r.phaseDeg : r.phaseNs],
      meta: r,
      symbolSize: isSel ? 12 : 5,
      itemStyle: isSel
        ? { color: '#fbbf24', borderColor: '#ffffff', borderWidth: 2 }
        : { color: '#c084fc' },
    };
  });

  const currentSeriesData = validPts.map(r => ({
    value: [r.target, r.currentMa || 0],
    meta: r,
  }));

  chart.setOption({
    series: [
      {
        data: phaseSeriesData,
        markPoint: candidate ? {
          symbol: 'pin', symbolSize: 48,
          label: { formatter: 'Candidate', color: '#111827', fontSize: 9, fontWeight: 'bold' },
          itemStyle: { color: '#fbbf24' },
          data: [{ coord: [candidate.frequencyHz, isDeg ? candidate.phaseDeg : candidate.phaseNs],
            meta: validPts.reduce((best, p) => !best || Math.abs(p.target - candidate.frequencyHz) <= Math.abs(best.target - candidate.frequencyHz) ? p : best, null) }],
        } : { data: [] },
      },
      { data: currentSeriesData },
    ],
  });
  };
  draw(state.charts.bode, bodeState.coarseResults, bodeState.coarseCandidate);
  draw(state.charts.matchingSweep, bodeState.coarseResults, bodeState.coarseCandidate);
  draw(state.charts.finderCoarse, bodeState.coarseResults, bodeState.coarseCandidate);
  if (bodeState.finderObjective === 'current_peak' && state.charts.fineBode) {
    const series = [];
    // Each stage has a hue pair. Phase is solid/circle; current is
    // dashed/diamond, so traces remain distinguishable without colour alone.
    const totalStages = Math.max(1, ...bodeState.fineResults.map((p, i) => p.refinementStage || Math.floor(i / bodeState.fineStageSize) + 1));
    for (let stage = 0; stage < totalStages; stage++) {
      const size = bodeState.fineStageSize;
      const points = bodeState.fineResults.filter((p, i) => (p.refinementStage || Math.floor(i / size) + 1) === stage + 1 && (!p.pointRole || p.pointRole === 1));
      const hue = (260 + stage * 137.508) % 360;
      const phaseColor = `hsl(${hue}, 75%, 65%)`;
      const currentColor = `hsl(${hue}, 85%, 82%)`;
      for (const current of [false, true]) series.push({
        name: `${current ? 'Current' : 'Phase'} · stage ${stage + 1}`,
        type: 'line', yAxisIndex: current ? 1 : 0, symbol: current ? 'diamond' : 'circle', symbolSize: 6,
        lineStyle: { color: current ? currentColor : phaseColor, width: stage === totalStages - 1 ? 2.8 : 1.8, type: current ? 'dashed' : 'solid', opacity: stage === totalStages - 1 ? 1 : 0.8 },
        itemStyle: { color: current ? currentColor : phaseColor },
        markPoint: !current && bodeState.resonanceCandidate && stage === (bodeState.resonanceCandidate.refinementStage || Math.floor(bodeState.fineResults.length / size)) - 1
          ? { symbol: 'pin', symbolSize: 42, label: { formatter: bodeState.resonanceCandidate.ambiguous ? 'Tentative' : 'Peak', fontSize: 9 },
            data: [{ coord: [bodeState.resonanceCandidate.frequencyHz, isDeg ? bodeState.resonanceCandidate.phaseDeg : bodeState.resonanceCandidate.phaseNs],
              meta: points.filter(p => p.valid).reduce((best, p) => !best || Math.abs(p.target - bodeState.resonanceCandidate.frequencyHz) <= Math.abs(best.target - bodeState.resonanceCandidate.frequencyHz) ? p : best, null) }] }
          : { data: [] },
        data: points.filter(p => p.valid).map(p => ({ meta: p,
          value: [p.target, current ? p.currentMa : isDeg ? p.phaseDeg : p.phaseNs],
          symbolSize: bodeState.selectedPoint === p ? 12 : 6,
          itemStyle: bodeState.selectedPoint === p ? { color: '#fbbf24' } : undefined })),
      });
    }
    const references = bodeState.fineResults.filter(p => p.valid && (p.pointRole === 2 || p.pointRole === 3));
    if (references.length) for (const current of [false, true]) series.push({
      name: current ? 'Reference current' : 'Reference phase', type: 'scatter', yAxisIndex: current ? 1 : 0,
      symbol: current ? 'rect' : 'triangle', symbolSize: 7, itemStyle: { color: current ? '#f8fafc' : '#94a3b8' },
      data: references.map(p => ({ meta: p, value: [p.target, current ? p.currentMa : isDeg ? p.phaseDeg : p.phaseNs] })),
    });
    state.charts.fineBode.setOption({ grid: { top: 52 }, legend: { type: 'scroll', orient: 'horizontal', left: 8, right: 8, top: 2,
      pageIconColor: '#cbd5e1', pageTextStyle: { color: '#cbd5e1' },
      data: series.map(s => s.name), textStyle: { fontSize: 10 } },
      yAxis: [{ nameTextStyle: { color: '#cbd5e1' }, axisLabel: { color: '#cbd5e1' }, axisLine: { lineStyle: { color: '#64748b' } } },
        { nameTextStyle: { color: '#cbd5e1' }, axisLabel: { color: '#cbd5e1' }, axisLine: { lineStyle: { color: '#64748b' } } }], series }, { replaceMerge: ['series'] });
  } else draw(state.charts.fineBode, bodeState.fineResults, bodeState.resonanceCandidate);
}

function findAllLinearCrossings(points, prop, targetVal) {
  const crossings = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const ya = a[prop] - targetVal;
    const yb = b[prop] - targetVal;
    let crossFreq = null;
    let isRising = false;
    if (ya === 0) {
      crossFreq = a.target;
      isRising = yb >= ya;
    } else if ((ya < 0 && yb > 0) || (ya > 0 && yb < 0)) {
      const frac = Math.abs(ya) / (Math.abs(ya) + Math.abs(yb));
      crossFreq = a.target + frac * (b.target - a.target);
      isRising = yb > ya;
    }
    if (crossFreq !== null) {
      // Score each crossing by the peak phase excursion in the local lobe following it
      let lobePeak = Math.abs(b[prop] - targetVal);
      for (let j = i; j < points.length && j <= i + 40; j++) {
        const yj = points[j][prop] - targetVal;
        if ((isRising && yj < 0) || (!isRising && yj > 0)) break;
        const mag = Math.abs(yj);
        if (mag > lobePeak) lobePeak = mag;
      }
      crossings.push({
        freq: crossFreq,
        isRising,
        lobePeak,
        slope: Math.abs(b[prop] - a[prop]) / Math.max(1e-3, Math.abs(b.target - a.target)),
      });
    }
  }
  return crossings;
}

function findLinearCrossing(points, prop, targetVal) {
  const crossings = findAllLinearCrossings(points, prop, targetVal);
  if (crossings.length === 0) return null;
  if (crossings.length === 1) return crossings[0].freq;
  // Prefer rising crossings (inductive/capacitive -> resonant phase climb) with largest lobe peak
  const rising = crossings.filter(c => c.isRising);
  const pool = rising.length > 0 ? rising : crossings;
  pool.sort((a, b) => b.lobePeak - a.lobePeak);
  return pool[0].freq;
}

// The current-response peak is the fine-sweep target. Keep phase crossing as a
// separate diagnostic because compensation can shift it away from the peak.
function detectBodeResonanceCandidate(points, crossings) {
  const adaptiveRun = bodeState.finderRun || bodeState.fineSweep;
  const adaptive = bodeState.activeSweep === 'fine' && adaptiveRun?.adaptive;
  const phaseOnly = isPhaseOnlySweep(points);
  const objective = adaptive ? adaptiveRun.objective : phaseOnly ? 'phase_zero' : bodeState.finderObjective;
  const median = values => {
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };

  if (objective === 'phase_zero') {
    const ordered = points.filter(p => Number.isFinite(p.target) && p.target > 0)
      .slice().sort((a, b) => a.target - b.target);
    const pitch = median(ordered.slice(1).map((p, i) => p.target - ordered[i].target).filter(d => d > 0));
    const commandedStep = bodeState.activeSweep === 'fine' ? null : bodeState.coarseSweep?.stepFreq;
    const stepHz = adaptive ? adaptiveRun.resolutionHz : commandedStep > 0 ? commandedStep : pitch;
    if (!(stepHz > 0)) return null;
    const zeros = [];
    for (let i = 1; i < ordered.length; i++) {
      const a = ordered[i - 1], b = ordered[i];
      const gap = b.target - a.target;
      if (!a.valid || !b.valid || !(gap > 0) || (!adaptive && gap > 1.6 * stepHz) ||
          !Number.isFinite(a.phaseDeg) || !Number.isFinite(b.phaseDeg) ||
          !(a.phaseDeg <= 0 && b.phaseDeg >= 0 && b.phaseDeg > a.phaseDeg) ||
          b.phaseDeg - a.phaseDeg > 180) continue;

      const fraction = -a.phaseDeg / (b.phaseDeg - a.phaseDeg);
      const frequencyHz = a.target + fraction * gap;
      if (zeros.some(point => point.frequencyHz === frequencyHz)) continue;
      const currentMa = !phaseOnly && [a.currentMa, b.currentMa].every(value => Number.isFinite(value) && value > 0)
        ? a.currentMa + fraction * (b.currentMa - a.currentMa) : null;
      zeros.push({ frequencyHz, currentMa, phaseDeg: 0, phaseNs: 0,
        currentPeakHz: null, phaseCrossingHz: frequencyHz, distanceHz: null, stepHz,
        ambiguous: false, objective: 'phase_zero' });
    }
    if (bodeState.activeSweep === 'fine' && Number.isFinite(bodeState.finderTrackHz)) {
      zeros.sort((a, b) => Math.abs(a.frequencyHz - bodeState.finderTrackHz) - Math.abs(b.frequencyHz - bodeState.finderTrackHz));
    } else {
      zeros.sort((a, b) => (b.currentMa ?? 0) - (a.currentMa ?? 0));
    }
    const selected = zeros[0];
    if (selected && selected.currentMa === null) selected.ambiguous = zeros.length > 1;
    if (selected) return selected;
    if (!phaseOnly || bodeState.activeSweep === 'fine') return null;

    // Without a zero crossing, a supported interior dip is only a candidate
    // for a local phase minimum, not a zero, current peak, or proven resonance.
    const measured = ordered.filter(p => p.valid && Number.isFinite(p.phaseDeg));
    const sign = Math.sign(measured[0]?.phaseDeg);
    if (!sign || measured.some(p => Math.sign(p.phaseDeg) !== sign)) return null;
    const dips = [];
    for (let i = 2; i + 2 < ordered.length; i++) {
      const window = ordered.slice(i - 2, i + 3);
      if (window.some((p, j) => !p.valid || !Number.isFinite(p.phaseDeg) ||
          (j > 0 && (p.target <= window[j - 1].target || p.target - window[j - 1].target > 1.6 * stepHz)))) continue;
      const [left, nearLeft, center, nearRight, right] = window.map(p => Math.abs(p.phaseDeg));
      // Both shoulders must persist beyond one sample. Avoid treating an
      // isolated spike, a nearly flat floor, or a sweep edge as a candidate.
      const prominence = Math.min(nearLeft, nearRight) - center;
      if (prominence < 0.5 || left <= nearLeft || right <= nearRight) continue;
      dips.push({ point: window[2], prominence });
    }
    dips.sort((a, b) => Math.abs(a.point.phaseDeg) - Math.abs(b.point.phaseDeg) || b.prominence - a.prominence);
    const best = dips[0]?.point;
    if (!best) return null;
    return { frequencyHz: best.target, currentMa: null, phaseDeg: best.phaseDeg,
      phaseNs: Number.isFinite(best.phaseNs) ? best.phaseNs : best.phaseDeg * 1e9 / (360 * best.target),
      currentPeakHz: null, phaseCrossingHz: null, distanceHz: null, stepHz,
      ambiguous: dips.length > 1, objective: 'phase_minimum' };
  }

  const valid = points.filter(p => p.valid && Number.isFinite(p.target) && Number.isFinite(p.currentMa) && p.currentMa > 0)
    .slice().sort((a, b) => a.target - b.target);
  if (adaptive && valid.length) {
    const run = adaptiveRun;
    const completedReference = points.filter(p => p.pointRole === 3).slice(-1)[0];
    if (points.some(p => p.pointRole === 2 || p.pointRole === 3)) {
      if (!completedReference || !Number.isFinite(completedReference.candidateFrequency)) return null;
      const peak = points.find(p => p.valid && p.pointRole === 1 && p.refinementStage === completedReference.refinementStage && Math.abs(p.target - completedReference.candidateFrequency) < 0.01);
      if (!peak) return null;
      return { frequencyHz: peak.target, currentPeakHz: peak.target, currentMa: peak.currentMa,
        phaseDeg: peak.phaseDeg, phaseNs: peak.phaseNs, objective: 'current_peak', phaseCrossingHz: null,
        distanceHz: null, stepHz: run.resolutionHz, refinementStage: peak.refinementStage,
        ambiguous: completedReference.adaptiveStatus === 5 || completedReference.adaptiveStatus === 6 };
    }
    const size = run.stagePoints || 7;
    const completed = Math.floor(points.length / size) * size;
    const latest = points.slice(Math.max(0, completed - size), completed).filter(p => p.valid).sort((a, b) => a.target - b.target);
    if (latest.length < size) return null;
    let bestIndex = 0, bestValue = latest[0].currentMa;
    for (let i = 1; i < latest.length - 1; i++) {
      const value = (latest[i - 1].currentMa + 2 * latest[i].currentMa + latest[i + 1].currentMa) / 4;
      if (value > bestValue) { bestValue = value; bestIndex = i; }
    }
    if (latest[latest.length - 1].currentMa > bestValue) bestIndex = latest.length - 1;
    if (bestIndex === 0 || bestIndex === latest.length - 1) return null;
    const peak = latest[bestIndex];
    return { frequencyHz: peak.target, currentPeakHz: peak.target, currentMa: peak.currentMa,
      phaseDeg: peak.phaseDeg, phaseNs: peak.phaseNs, objective: 'current_peak', phaseCrossingHz: null,
      distanceHz: null, stepHz: run.resolutionHz, ambiguous: false };
  }
  if (valid.length < 7) return null;
  const stepHz = median(valid.slice(1).map((p, i) => p.target - valid[i].target));
  if (!(stepHz > 0)) return null;
  // Short symmetric filter suppresses isolated fluctuations without moving a
  // symmetric peak. Residual MAD estimates noise, not calibrated uncertainty.
  const y = valid.map((p, i) => i === 0 || i === valid.length - 1 ? p.currentMa
    : (valid[i - 1].currentMa + 2 * p.currentMa + valid[i + 1].currentMa) / 4);
  const residuals = valid.map((p, i) => p.currentMa - y[i]);
  const center = median(residuals);
  const noiseMa = 1.4826 * median(residuals.map(r => Math.abs(r - center)));
  const peaks = [];
  for (let i = 2; i < valid.length - 2; i++) {
    if (!(y[i] > y[i - 1] && y[i] >= y[i + 1])) continue;
    let left = i, right = i;
    while (left > 0 && y[left - 1] <= y[i] && valid[left].target - valid[left - 1].target <= 1.6 * stepHz) left--;
    while (right < valid.length - 1 && y[right + 1] <= y[i] && valid[right + 1].target - valid[right].target <= 1.6 * stepHz) right++;
    if (i - left < 2 || right - i < 2) continue;
    const base = Math.max(Math.min(...y.slice(left, i)), Math.min(...y.slice(i + 1, right + 1)));
    const prominenceMa = y[i] - base;
    if (prominenceMa < Math.max(4 * noiseMa, y[i] * 0.015)) continue;
    const half = y[i] - prominenceMa / 2;
    let l = i, r = i;
    while (l > left && y[l] > half) l--;
    while (r < right && y[r] > half) r++;
    if (y[l] > half || y[r] > half || r - l < 2) continue;
    const interpolate = (a, b) => valid[a].target + (half - y[a]) * (valid[b].target - valid[a].target) / (y[b] - y[a]);
    const widthHz = interpolate(r - 1, r) - interpolate(l, l + 1);
    // Prominence measures a genuine rise above both shoulders. Height keeps a
    // very weak but prominent peak from displacing the main system response.
    let score = prominenceMa * Math.sqrt(y[i]);
    if (bodeState.activeSweep === 'fine' && bodeState.finderTrackHz !== null) {
      const gateHz = Math.max(bodeState.finderRun?.peakWidthHz || widthHz, stepHz * 4);
      const distanceHz = Math.abs(valid[i].target - bodeState.finderTrackHz);
      if (distanceHz > gateHz) continue;
      score /= 1 + Math.pow(distanceHz / Math.max(widthHz / 2, stepHz * 2), 2);
    }
    peaks.push({ point: valid[i], score, prominenceMa, widthHz });
  }
  if (!peaks.length) return null;
  peaks.sort((a, b) => b.score - a.score);
  const best = peaks[0];
  const peak = best.point;
  const ambiguous = peaks.length > 1 && peaks[1].score >= best.score * 0.8;
  const rising = crossings.filter(c => c.isRising).sort((a, b) => Math.abs(a.freq - peak.target) - Math.abs(b.freq - peak.target));
  const phaseCrossingHz = rising.length ? rising[0].freq : null;
  return { frequencyHz: peak.target, currentPeakHz: peak.target,
    objective: 'current_peak',
    currentMa: peak.currentMa, phaseDeg: peak.phaseDeg, phaseNs: peak.phaseNs,
    phaseCrossingHz, distanceHz: phaseCrossingHz === null ? null : Math.abs(peak.target - phaseCrossingHz), stepHz,
    prominenceMa: best.prominenceMa, widthHz: best.widthHz, noiseMa, ambiguous, qualityPeakCount: peaks.length };
}

function isPhaseOnlySweep(points) {
  const source = bodeState.coarseSweep?.configuration?.PhaseSource;
  if (source === 0 || source === '0') return true;
  if (source === 1 || source === '1') return false;
  // Older captures may lack a phase-source field. Missing current then
  // permits phase-only analysis, but does not identify the hardware source.
  return !points.some(p => p.valid && Number.isFinite(p.currentMa) && p.currentMa > 0);
}

function planFinderSweep(points, candidate) {
  const valid = points.filter(p => p.valid && Number.isFinite(p.currentMa) && p.currentMa > 0)
    .sort((a, b) => a.target - b.target);
  const index = valid.findIndex(p => p.target === candidate.frequencyHz);
  // Include targets with invalid measurements: missing signal must not make
  // the original grid appear coarser than the commanded phase sweep.
  const targets = [...new Set(points.filter(p => Number.isFinite(p.target)).map(p => p.target))].sort((a, b) => a - b);
  const pitches = targets.slice(1).map((f, i) => f - targets[i]).filter(d => d > 0).sort((a, b) => a - b);
  const observedPitch = pitches.length ? pitches[Math.floor(pitches.length / 2)] : candidate.stepHz;
  const coarseStep = Math.max(0.5, Math.min(candidate.stepHz, observedPitch));
  let widthHz = null;
  if (index > 0 && index < valid.length - 1) {
    const leftFloor = Math.min(...valid.slice(0, index).map(p => p.currentMa));
    const rightFloor = Math.min(...valid.slice(index + 1).map(p => p.currentMa));
    const halfHeight = (candidate.currentMa + Math.max(leftFloor, rightFloor)) / 2;
    const edge = (a, b) => a.target + (halfHeight - a.currentMa) * (b.target - a.target) / (b.currentMa - a.currentMa);
    let left = null, right = null;
    for (let i = index; i > 0; i--) {
      if (valid[i - 1].currentMa <= halfHeight && valid[i].currentMa > halfHeight) { left = edge(valid[i - 1], valid[i]); break; }
    }
    for (let i = index; i < valid.length - 1; i++) {
      if (valid[i + 1].currentMa <= halfHeight && valid[i].currentMa > halfHeight) { right = edge(valid[i], valid[i + 1]); break; }
    }
    if (left !== null && right !== null) widthHz = right - left;
  }
  // One local search. Use the measured width to tighten
  // the bracket; do not rescan the entire peak width on each refinement.
  if (Number.isFinite(candidate.widthHz)) widthHz = candidate.widthHz;
  // With at least 7 points, this bracket guarantees first fine spacing is
  // <= half the coarse pitch. No absolute span floor that widens small grids.
  const span = Math.max(coarseStep, Math.min(coarseStep * 1.5, widthHz === null ? coarseStep * 1.5 : widthHz * 0.35));
  const minFreq = Math.max(1000, Number(els.bodeStartFreqInput?.min) || 1000);
  const maxFreq = Math.min(100000, Number(els.bodeStopFreqInput?.max) || 100000);
  const start = Math.max(minFreq, candidate.frequencyHz - span);
  const stop = Math.min(maxFreq, candidate.frequencyHz + span);
  const resolutionHz = Math.max(0.5, Math.min(coarseStep / 10, widthHz === null ? coarseStep / 10 : widthHz / 200));
  // Three stages shrink the bracket by (2/(N-1))^3. Choose enough samples
  // per stage to meet the target under a single, stationary local peak model.
  const stagePoints = Math.max(7, Math.min(11, 2 * Math.ceil(Math.cbrt((stop - start) / resolutionHz)) + 1));
  const operatingWidth = maxFreq - minFreq;
  const expansionStages = Math.ceil(Math.log2(Math.max(1, operatingWidth / (stop - start))));
  const contractionStages = Math.ceil(Math.log(Math.max(1, operatingWidth / resolutionHz)) / Math.log((stagePoints - 1) / 2));
  const predictedPoints = candidate.objective === 'phase_zero'
    ? 2 * (expansionStages + 1) + Math.ceil(Math.log2(Math.max(1, operatingWidth / resolutionHz))) + 2
    : (stagePoints + 2) * (expansionStages + contractionStages + 2);
  const maxPoints = Math.min(65535, Math.max(3, predictedPoints));
  const firstStepHz = (stop - start) / (stagePoints - 1);
  const shrink = 2 / (stagePoints - 1);
  const stageStepsHz = [firstStepHz, firstStepHz * shrink, firstStepHz * shrink * shrink];
  return { start, stop, step: resolutionHz, widthHz, resolutionHz, maxPoints, stagePoints, sourceStepHz: coarseStep, stageStepsHz,
    reason: `${candidate.objective === 'phase_zero' ? 'Expanding bracket and bisection' : `Dynamic stages of ${stagePoints} points; initial pitch ${firstStepHz.toFixed(3)} Hz; expand at an edge, narrow around an interior peak`}; ${maxPoints} measurements budgeted for expansion/contraction across the operating band; target bracket ${resolutionHz.toFixed(2)} Hz` };
}

function updateFinderPreview() {
  if (!els.finderPlanText) return;
  const candidate = bodeState.resonanceCandidate;
  if (!candidate || bodeState.running) {
    els.finderPlanText.textContent = bodeState.running ? 'Measurement in progress. No automatic repeat.' : 'A short measurement plan appears after the phase sweep.';
    return;
  }
  if (candidate.objective === 'phase_minimum') {
    els.finderPlanText.textContent = 'Tentative phase minimum only. No 0° crossing; adaptive refinement is unavailable.';
    return;
  }
  const p = planFinderSweep(bodeState.results, candidate);
  const count = p.maxPoints;
  const pulseMs = Number(els.bodePulseOnInput?.value || 60);
  const gapMs = Number(els.bodeRestGapInput?.value || 150);
  const spacing = candidate.objective === 'phase_zero' ? 'bisection halves the bracket' : `coarse ${p.sourceStepHz.toFixed(3)} Hz → initial fine step ${p.stageStepsHz[0].toFixed(3)} Hz; later range expands or contracts from measured response`;
  els.finderPlanText.textContent = `Up to ${count} points · ${p.start.toFixed(1)}–${p.stop.toFixed(1)} Hz · ${spacing} · target bracket ${p.resolutionHz.toFixed(2)} Hz · maximum ON ${(count * pulseMs / 1000).toFixed(2)} s · elapsed up to ~${(count * (pulseMs + gapMs + 5) / 1000).toFixed(1)} s. No automatic repeat. Requires firmware v2.0.6; not a vial-safety limit.`;
}

function updateBodeCrossingsSummary(restoredTargetPhaseNs) {
  const validPts = bodeState.results.filter(r => r.valid);
  if (validPts.length < 2) {
    if (bodeState.activeSweep !== 'fine') {
      if (els.bodeSummaryBar) els.bodeSummaryBar.hidden = true;
      bodeState.zeroCrossFreqHz = null;
      bodeState.targetCrossFreqHz = null;
    }
    bodeState.resonanceCandidate = null;
    if (bodeState.activeSweep !== 'fine' && els.bodeResonanceCandidateText) els.bodeResonanceCandidateText.textContent = 'Insufficient valid sweep points';
    refreshBodeChartData();
    return;
  }

  const targetPhaseNs = bodeState.overrideTargetPhaseNs !== undefined && bodeState.overrideTargetPhaseNs !== null
    ? bodeState.overrideTargetPhaseNs
    : (restoredTargetPhaseNs ?? state.config?.TargetPhase ?? 0);
  const zeroCrossings = findAllLinearCrossings(validPts, 'phaseDeg', 0);
  const zeroCross = findLinearCrossing(validPts, 'phaseDeg', 0);
  let targetCross = findLinearCrossing(validPts, 'phaseNs', targetPhaseNs);
  if (targetCross === null) {
    // Fallback to closest point to targetPhaseNs
    let best = validPts[0];
    let bestErr = Math.abs(best.phaseNs - targetPhaseNs);
    for (const p of validPts) {
      const err = Math.abs(p.phaseNs - targetPhaseNs);
      if (err < bestErr) {
        bestErr = err;
        best = p;
      }
    }
    targetCross = best.target;
  }

  bodeState.resonanceCandidate = detectBodeResonanceCandidate(bodeState.results, zeroCrossings);
  const phaseOnly = isPhaseOnlySweep(bodeState.results);
  const source = bodeState.coarseSweep?.configuration?.PhaseSource;
  const phaseLabel = source === 0 || source === '0' ? 'REF–ZCD phase' : phaseOnly ? 'measured phase' : 'PWM-current phase';
  const tentative = bodeState.resonanceCandidate?.objective === 'phase_minimum';
  if (els.finderMeasurement) {
    const c = bodeState.resonanceCandidate;
    els.finderMeasurement.textContent = c
      ? `${tentative ? 'Tentative phase minimum (no 0° crossing)' : c.objective === 'phase_zero' ? 'Rising 0° phase candidate' : c.ambiguous ? 'Tentative current-response candidate' : 'Current response peak'}: ${c.frequencyHz.toFixed(2)} Hz · ${c.currentMa == null ? 'current unavailable' : c.currentMa.toFixed(1) + ' mA pk'} · ${phaseLabel} ${c.phaseDeg.toFixed(2)}° (${c.phaseNs.toFixed(1)} ns). Mechanical resonance: unverified.`
      : bodeState.finderRun?.adaptive && bodeState.running ? 'Search is locating a bracket; no interior result established yet.'
      : 'No supported response found for the selected objective in this range.';
  }
  if (bodeState.activeSweep === 'fine') { refreshBodeChartData(); updateFinderPreview(); return; }
  bodeState.zeroCrossFreqHz = phaseOnly || bodeState.finderObjective === 'phase_zero' ? bodeState.resonanceCandidate?.phaseCrossingHz ?? null : zeroCross;
  bodeState.coarseCandidate = bodeState.resonanceCandidate;
  if (els.trueResonanceFinderBtn) els.trueResonanceFinderBtn.disabled = !state.connected || bodeState.running || !bodeState.resonanceCandidate || tentative;
  if (els.trueResonanceFinderStatus && bodeState.finderBaselineHz === null) {
    els.trueResonanceFinderStatus.textContent = bodeState.resonanceCandidate
      ? tentative ? `Tentative phase minimum at ${bodeState.resonanceCandidate.frequencyHz.toFixed(1)} Hz; no 0° crossing`
        : `${bodeState.resonanceCandidate.objective === 'phase_zero' ? 'Phase zero' : 'Current peak'} ${bodeState.resonanceCandidate.frequencyHz.toFixed(1)} Hz; ready for refinement`
      : 'No supported response found for the selected objective';
  }
  bodeState.targetCrossFreqHz = targetCross;

  if (els.bodeSummaryBar) els.bodeSummaryBar.hidden = false;
  if (els.bodeZeroCrossText) {
    if (zeroCross !== null) {
      const risingCrossings = zeroCrossings.filter(c => c.isRising);
      const extraText = risingCrossings.length > 1
        ? ` (minor: ${risingCrossings.filter(c => Math.abs(c.freq - zeroCross) > 1).map(c => `${c.freq.toFixed(0)} Hz`).join(', ')})`
        : '';
      els.bodeZeroCrossText.textContent = `${zeroCross.toFixed(1)} Hz${extraText}`;
    } else {
      els.bodeZeroCrossText.textContent = 'Not crossed in range';
    }
  }
  if (els.bodeResonanceCandidateText) {
    const c = bodeState.resonanceCandidate;
    els.bodeResonanceCandidateText.textContent = c
      ? `${tentative ? 'Tentative phase minimum · ' : ''}${c.frequencyHz.toFixed(1)} Hz · ${c.currentMa == null ? phaseLabel + ' · current unavailable' : c.currentMa.toFixed(1) + ' mA pk'} · ${c.phaseDeg.toFixed(2)}°${c.distanceHz == null ? '' : `; phase zero ${c.phaseCrossingHz.toFixed(1)} Hz (Δ${c.distanceHz.toFixed(1)} Hz)`}${c.currentMa == null && c.ambiguous ? tentative ? ' · multiple phase minima' : ' · multiple rising crossings' : ''}`
      : phaseOnly ? 'No supported phase crossing or minimum in this range' : 'No supported response in this range';
  }
  refreshBodeChartData();
  if (els.bodeTargetCrossText) {
    els.bodeTargetCrossText.textContent = targetCross !== null
      ? `${targetCross.toFixed(1)} Hz (Target: ${fmt(targetPhaseNs, 0)} ns)`
      : '—';
  }
  if (els.bodeApplyCenterBtn) {
    els.bodeApplyCenterBtn.hidden = targetCross === null;
  }
  updateFinderPreview();
}

async function runTrueResonanceFinder() {
  const candidate = bodeState.resonanceCandidate;
  if (!candidate || candidate.objective === 'phase_minimum' || bodeState.running || !state.connected) return;
  bodeState.finderBaselineHz = candidate.frequencyHz;
  bodeState.finderBaselineStepHz = candidate.stepHz;
  if (els.trueResonanceFinderStatus) els.trueResonanceFinderStatus.textContent = 'Fine sweep in progress…';
  const plan = planFinderSweep(bodeState.results, candidate);
  const { start, stop, step } = plan;
  const plannedPoints = plan.maxPoints;
  bodeState.finderRun = { objective: candidate.objective ?? bodeState.finderObjective, seriesId: bodeState.finderSeriesId, stage: bodeState.finderStage, initialHz: candidate.frequencyHz, startHz: start, stopHz: stop, stepHz: plan.resolutionHz, peakWidthHz: plan.widthHz, stepSelection: plan.reason,
    adaptive: true, stagePoints: plan.stagePoints, resolutionHz: plan.resolutionHz, plannedPoints, plannedOnMs: plannedPoints * Number(els.bodePulseOnInput?.value || 60) };
  bodeState.fineStageSize = plan.stagePoints;
  if (els.trueResonanceFinderStatus) els.trueResonanceFinderStatus.textContent = `Pass ${bodeState.finderStage} · adaptive frequencies · target bracket ${plan.resolutionHz.toFixed(2)} Hz`;
  els.bodeStartFreqInput.value = start.toFixed(2);
  els.bodeStopFreqInput.value = stop.toFixed(2);
  els.bodeStepFreqInput.value = step.toFixed(2);
  log('info', `[Response Finder] Adaptive fine sweep ${start.toFixed(2)} → ${stop.toFixed(2)} Hz, step ${step.toFixed(2)} Hz. ${plan.reason}.`);
  await startBodeSweep();
}

function beginTrueResonanceFinder() {
  if (!bodeState.resonanceCandidate || bodeState.resonanceCandidate.objective === 'phase_minimum' || bodeState.running) return;
  bodeState.finderStage = finderHistory.filter(r => r.seriesId === bodeState.finderSeriesId).length + 1;
  bodeState.finderStablePasses = 0;
  bodeState.finderTrackHz = bodeState.resonanceCandidate.frequencyHz;
  bodeState.finderLastStepHz = bodeState.resonanceCandidate.stepHz;
  void runTrueResonanceFinder();
}

function renderBodeTableRow(item) {
  const tableBody = bodeState.activeSweep === 'fine' ? els.fineBodeTableBody : els.bodeTableBody;
  if (!tableBody) return;
  const emptyRow = tableBody.querySelector?.('.cal-empty-row');
  if (emptyRow && typeof emptyRow.remove === 'function') emptyRow.remove();

  const tr = document.createElement('tr');
  if (tr.dataset) tr.dataset.step = String(item.step);
  if (typeof tr.addEventListener === 'function' && item.valid) {
    tr.addEventListener('click', () => selectBodePoint(item));
  }
  const degSign = item.phaseDeg > 0 ? '+' : '';
  const nsSign = item.phaseNs > 0 ? '+' : '';
  const statusClass = item.valid ? 'cal-dev-good' : 'cal-dev-bad';
  const statusText = item.valid ? 'OK' : 'NO SIGNAL';

  tr.innerHTML = `
    <td>${item.step}</td>
    ${bodeState.activeSweep === 'fine' ? `<td>${item.refinementStage ?? '—'} / ${item.pointRole === 2 ? 'REF before' : item.pointRole === 3 ? 'REF after' : 'scan'}</td>` : ''}
    <td class="mono">${fmt(item.target, 2)}</td>
    <td class="mono">${fmt(item.measured, 2)}</td>
    <td class="mono">${item.valid ? `${degSign}${fmt(item.phaseDeg, 2)}°` : '—'}</td>
    <td class="mono">${item.valid ? `${nsSign}${fmt(item.phaseNs, 1)} ns` : '—'}</td>
    <td class="mono">${item.currentMa > 0 ? fmt(item.currentMa, 1) : '—'}</td>
    <td class="mono">${item.samples}</td>
    <td class="mono ${statusClass}">${statusText}</td>
  `;
  tableBody.appendChild(tr);
  if (tableBody.parentElement) {
    tableBody.parentElement.scrollTop = tableBody.parentElement.scrollHeight;
  }
}

async function startBodeSweep() {
  if (bodeState.running) return;
  if (!state.connected) {
    log('warn', 'Cannot start Bode sweep: device not connected');
    return;
  }

  const startFreq = parseFloat(els.bodeStartFreqInput?.value || 0);
  const stopFreq = parseFloat(els.bodeStopFreqInput?.value || 0);
  const stepFreq = parseFloat(els.bodeStepFreqInput?.value || 0);
  const pulseOnMs = parseInt(els.bodePulseOnInput?.value || 60, 10);
  const restGapMs = parseInt(els.bodeRestGapInput?.value || 150, 10);

  if (els.bodeInputError) els.bodeInputError.hidden = true;
  function rejectSweepInput(message) {
    if (els.bodeInputError) {
      els.bodeInputError.textContent = message;
      els.bodeInputError.hidden = false;
    }
    log('error', `Bode Sweep Error: ${message}`);
  }
  if (isNaN(startFreq) || startFreq < 1000 || startFreq > 100000) {
    rejectSweepInput('Start frequency must be between 1000 and 100000 Hz');
    return;
  }
  if (isNaN(stopFreq) || stopFreq < startFreq || stopFreq > 100000) {
    rejectSweepInput('Stop frequency must be >= Start frequency (max 100000 Hz)');
    return;
  }
  if (isNaN(stepFreq) || stepFreq < 0.5) {
    rejectSweepInput('Step size must be at least 0.5 Hz');
    return;
  }
  if (isNaN(pulseOnMs) || pulseOnMs < 15 || pulseOnMs > 10000) {
    rejectSweepInput('Pulse ON duration must be between 15 and 10000 ms');
    return;
  }
  if (isNaN(restGapMs) || restGapMs < 10 || restGapMs > 30000) {
    rejectSweepInput('Step Rest / Gap must be between 10 and 30000 ms');
    return;
  }

  bodeState.running = true;
  bodeState.activeSweep = bodeState.finderRun ? 'fine' : 'phase';
  if (!bodeState.finderRun) {
    clearFinderHistory();
    bodeState.finderSeriesId = new Date().toISOString();
    bodeState.finderStage = 0; bodeState.finderStablePasses = 0; bodeState.finderTrackHz = null; bodeState.finderLastStepHz = null;
    if (els.trueResonanceFinderStatus) els.trueResonanceFinderStatus.textContent = 'Wide sweep in progress…';
    bodeState.coarseResults = [];
    bodeState.coarseCandidate = null;
    bodeState.coarseSweep = { startFreq, stopFreq, stepFreq, pulseOnMs, restGapMs, completed:false,
      id: new Date().toISOString(), configuration: { ...state.config },
      matching: typeof CapacitorMatchingUI !== 'undefined' ? CapacitorMatchingUI.acquisitionMetadata() : null };
    bodeState.fineResults = [];
    bodeState.fineSweep = null;
    if (els.bodeTableBody) els.bodeTableBody.innerHTML = '';
    if (els.fineBodeTableBody) els.fineBodeTableBody.innerHTML = '<tr class="cal-empty-row"><td colspan="9">No fine sweep yet.</td></tr>';
    if (els.bodeSummaryBar) els.bodeSummaryBar.hidden = true;
  } else {
    bodeState.fineResults = [];
    bodeState.fineSweep = { ...bodeState.finderRun, pulseOnMs, restGapMs, startedAt: new Date().toISOString(), status: 'Running',
      firmware: state.config?.FirmwareVersion ?? 'unknown', refCompEnabled: state.config?.RefCompEnabled ?? null,
      refResistanceOhms: state.config?.RefResistanceOhms ?? null, refCapacitanceNf: state.config?.RefCapacitanceNf ?? null };
    if (els.fineBodeTableBody) els.fineBodeTableBody.innerHTML = '';
  }
  if (els.trueResonanceFinderBtn) els.trueResonanceFinderBtn.disabled = true;
  bodeState.results = [];
  bodeState.resonanceCandidate = null;
  bodeState.selectedPoint = null;
  bodeState.pulseOnMs = pulseOnMs;
  bodeState.restGapMs = restGapMs;

  if (els.bodeSelectedPointBar) els.bodeSelectedPointBar.hidden = true;
  if (els.bodeProgressWrapper) els.bodeProgressWrapper.hidden = false;
  if (els.bodeProgressFill && els.bodeProgressFill.style) els.bodeProgressFill.style.width = '0%';
  if (els.bodeProgressText) els.bodeProgressText.textContent = 'Starting sweep…';
  if (els.bodeLiveStats) els.bodeLiveStats.textContent = 'Freq: — | Phase: — | Samples: —';
  if (els.startBodeBtn) els.startBodeBtn.hidden = true;
  if (els.stopBodeBtn) {
    els.stopBodeBtn.hidden = false;
    els.stopBodeBtn.disabled = false;
  }
  if (els.copyBodeImgBtn) els.copyBodeImgBtn.disabled = true;
  if (els.downloadBodeImgBtn) els.downloadBodeImgBtn.disabled = true;
  if (els.downloadBodeCsvBtn) els.downloadBodeCsvBtn.disabled = true;
  if (els.clearBodeBtn) els.clearBodeBtn.disabled = true;
  setBodeInputsDisabled(true);
  refreshBodeChartData();
  setBodeBadge('running');

  log('info', `[Bode] Starting firmware phase response sweep: ${startFreq} → ${stopFreq} Hz (step: ${stepFreq} Hz, pulse: ${pulseOnMs} ms, gap: ${restGapMs} ms)`);
  try {
    const token = await connection.invoke('PrepareSweep', bodeState.activeSweep === 'fine');
    if (typeof token !== 'string' || !token) throw new Error('Server did not authorize a single sweep. Reload DAQ.');
    if (bodeState.finderRun?.adaptive) {
      await connection.invoke('StartAdaptiveSweep', startFreq, stopFreq, bodeState.finderRun.resolutionHz,
        pulseOnMs, restGapMs, bodeState.finderRun.objective ?? bodeState.finderObjective, bodeState.finderRun.plannedPoints, bodeState.finderRun.stagePoints, token);
    } else await connection.invoke('StartBodeSweep', startFreq, stopFreq, stepFreq, pulseOnMs, restGapMs, token);
  } catch (err) {
    bodeState.running = false;
    recordFinderRun('Could not start');
    if (bodeState.finderBaselineHz !== null && els.trueResonanceFinderStatus) els.trueResonanceFinderStatus.textContent = 'Fine sweep could not start';
    bodeState.finderBaselineHz = null;
    bodeState.finderBaselineStepHz = null;
    bodeState.finderStage = 0; bodeState.finderStablePasses = 0; bodeState.finderTrackHz = null; bodeState.finderLastStepHz = null;
    setBodeInputsDisabled(false);
    if (els.startBodeBtn) els.startBodeBtn.hidden = false;
    if (els.stopBodeBtn) els.stopBodeBtn.hidden = true;
    setBodeBadge('idle');
    log('error', `[Bode] Failed to start sweep: ${err.message || err}`);
  }
}

async function stopBodeSweep() {
  if (!bodeState.running) return;
  if (els.stopBodeBtn) els.stopBodeBtn.disabled = true;
  log('warn', '[Bode] Aborting phase response sweep…');
  try {
    await connection.invoke('StopBodeSweep');
  } catch (err) {
    if (bodeState.running && els.stopBodeBtn) els.stopBodeBtn.disabled = false;
    if (els.bodeProgressText) els.bodeProgressText.textContent = 'Stop failed. Retry Stop Sweep.';
    log('error', `[Bode] Failed to stop sweep: ${err.message || err}`);
  }
}

function onBodeSweepPoint(pt) {
  if (!pt || !bodeState.running) return;
  const st = pt.State ?? pt.state ?? 0;
  const valid = (pt.Valid ?? pt.valid ?? 0) !== 0;
  const stepIndex = pt.StepIndex ?? pt.stepIndex ?? 0;
  const totalSteps = pt.TotalSteps ?? pt.totalSteps ?? 0;
  const samples = pt.SampleCount ?? pt.sampleCount ?? 0;
  const targetFreq = pt.TargetFreqHz ?? pt.targetFreqHz ?? 0;
  const measuredFreq = pt.MeasuredFreqHz ?? pt.measuredFreqHz ?? 0;
  const phaseNs = pt.PhaseDiffNs ?? pt.phaseDiffNs ?? 0;
  const phaseDeg = pt.PhaseDegrees ?? pt.phaseDegrees ?? 0;
  const currentMa = pt.CurrentMagnitude_mA ?? pt.currentMagnitude_mA ?? 0;
  if (bodeState.finderRun?.adaptive) {
    bodeState.finderRun.finalBracketHz = pt.AdaptiveBracketHz ?? pt.adaptiveBracketHz ?? null;
    bodeState.finderRun.adaptiveStatus = pt.AdaptiveStatus ?? pt.adaptiveStatus ?? 0;
    if (st !== 2 && (pt.PointRole ?? pt.pointRole) === 3) {
      bodeState.finderRun.referenceCurrentChangePct = pt.ReferenceCurrentChangePct ?? pt.referenceCurrentChangePct ?? null;
      bodeState.finderRun.referencePhaseChangeDeg = pt.ReferencePhaseChangeDeg ?? pt.referencePhaseChangeDeg ?? null;
      bodeState.finderRun.variationCurrentMa = pt.VariationCurrent_mA ?? pt.variationCurrent_mA ?? null;
    }
    const role = pt.PointRole ?? pt.pointRole ?? 0;
    const stage = pt.RefinementStage ?? pt.refinementStage ?? '?';
    if (stepIndex > 0) log('info', `[Adaptive refinement] stage ${stage}, ${role === 2 ? 'reference before' : role === 3 ? 'reference after' : 'scan'}, point ${stepIndex}/${totalSteps}: ${targetFreq.toFixed(2)} Hz; ${currentMa.toFixed(1)} mA; phase ${phaseDeg.toFixed(2)} deg; remaining bracket ${bodeState.finderRun.finalBracketHz ?? 'unknown'} Hz.`);
    if (role === 3 && st !== 2) log('info', `[Stage reference] current change ${bodeState.finderRun.referenceCurrentChangePct?.toFixed(3) ?? '?'}%; phase change ${bodeState.finderRun.referencePhaseChangeDeg?.toFixed(3) ?? '?'} deg; residual variation ${bodeState.finderRun.variationCurrentMa?.toFixed(3) ?? '?'} mA; status ${bodeState.finderRun.adaptiveStatus}.`);
  }

  // State 2 = ABORTED frame without a new measurement sample
  if (st === 2) {
    recordFinderRun(bodeState.finderRun?.adaptiveStatus === 7 ? 'Frequency boundary' : 'Aborted');
    if (bodeState.finderBaselineHz !== null && els.trueResonanceFinderStatus) els.trueResonanceFinderStatus.textContent = 'Fine sweep aborted';
    bodeState.finderBaselineHz = null;
    bodeState.finderBaselineStepHz = null;
    bodeState.finderStage = 0; bodeState.finderStablePasses = 0; bodeState.finderTrackHz = null; bodeState.finderLastStepHz = null;
    bodeState.running = false;
    setBodeInputsDisabled(false);
    updateFineExportButtons();
    if (els.startBodeBtn) {
      els.startBodeBtn.hidden = false;
      els.startBodeBtn.disabled = !state.connected;
    }
    if (els.stopBodeBtn) els.stopBodeBtn.hidden = true;
    const hasPts = bodeState.coarseResults.length > 0;
    if (els.copyBodeImgBtn) els.copyBodeImgBtn.disabled = !hasPts;
    if (els.downloadBodeImgBtn) els.downloadBodeImgBtn.disabled = !hasPts;
    if (els.downloadBodeCsvBtn) els.downloadBodeCsvBtn.disabled = !hasPts;
    if (els.clearBodeBtn) els.clearBodeBtn.disabled = !hasPts;
    setBodeBadge('aborted');
    updateBodeCrossingsSummary();
    log('warn', `[Bode] Sweep aborted at step ${stepIndex}/${totalSteps}`);
    return;
  }

  if (stepIndex > 0 && totalSteps > 0) {
    const item = {
      step: stepIndex,
      target: targetFreq,
      measured: measuredFreq,
      phaseDeg: phaseDeg,
      phaseNs: phaseNs,
      currentMa: currentMa,
      refinementStage: pt.RefinementStage ?? pt.refinementStage ?? null,
      pointRole: pt.PointRole ?? pt.pointRole ?? 0,
      referenceCurrentChangePct: pt.ReferenceCurrentChangePct ?? pt.referenceCurrentChangePct ?? null,
      referencePhaseChangeDeg: pt.ReferencePhaseChangeDeg ?? pt.referencePhaseChangeDeg ?? null,
      variationCurrentMa: pt.VariationCurrent_mA ?? pt.variationCurrent_mA ?? null,
      candidateFrequency: pt.AdaptiveCandidateHz ?? pt.adaptiveCandidateHz ?? null,
      adaptiveStatus: pt.AdaptiveStatus ?? pt.adaptiveStatus ?? 0,
      samples: samples,
      valid: valid,
      pulseOnMs: bodeState.pulseOnMs,
      restGapMs: bodeState.restGapMs,
      timestamp: new Date().toISOString(),
    };
    bodeState.results.push(item);
    if (bodeState.activeSweep === 'fine') bodeState.fineResults.push(item);
    else bodeState.coarseResults.push(item);
    renderBodeTableRow(item);
    refreshBodeChartData();
    updateBodeCrossingsSummary();

    const pct = st === 0 ? 100 : Math.min(100, Math.round((stepIndex / totalSteps) * 100));
    if (els.bodeProgressWrapper) els.bodeProgressWrapper.hidden = false;
    if (els.bodeProgressFill && els.bodeProgressFill.style) {
      els.bodeProgressFill.style.width = `${pct}%`;
    }
    if (els.bodeProgressText) {
      els.bodeProgressText.textContent = `Step ${stepIndex} of ${totalSteps} (${pct}%)`;
    }
    if (els.bodeLiveStats) {
      const phaseStr = valid
        ? `${phaseDeg >= 0 ? '+' : ''}${phaseDeg.toFixed(2)}° (${phaseNs >= 0 ? '+' : ''}${phaseNs.toFixed(1)} ns)`
        : 'NO SIGNAL';
      const curStr = currentMa > 0 ? ` | Current: ${currentMa.toFixed(1)} mA` : '';
      els.bodeLiveStats.textContent = `Freq: ${targetFreq.toFixed(1)} Hz | Phase: ${phaseStr}${curStr} | Samples: ${samples}`;
    }
  }

  if (st === 0) {
    // Sweep completed
    if (bodeState.activeSweep === 'phase' && bodeState.coarseSweep) {
      bodeState.coarseSweep.completed = true;
      bodeState.coarseSweep.endConfiguration = { ...state.config };
      saveCompletedPhaseSweep();
    }
    bodeState.running = false;
    updateFineExportButtons();
    setBodeInputsDisabled(false);
    if (els.startBodeBtn) {
      els.startBodeBtn.hidden = false;
      els.startBodeBtn.disabled = !state.connected;
    }
    if (els.stopBodeBtn) els.stopBodeBtn.hidden = true;
    const hasPts = bodeState.coarseResults.length > 0;
    if (els.copyBodeImgBtn) els.copyBodeImgBtn.disabled = !hasPts;
    if (els.downloadBodeImgBtn) els.downloadBodeImgBtn.disabled = !hasPts;
    if (els.downloadBodeCsvBtn) els.downloadBodeCsvBtn.disabled = !hasPts;
    if (els.clearBodeBtn) els.clearBodeBtn.disabled = !hasPts;
    setBodeBadge('complete');
    if (els.trueResonanceFinderBtn) els.trueResonanceFinderBtn.disabled = !state.connected || !bodeState.resonanceCandidate || bodeState.resonanceCandidate.objective === 'phase_minimum';
    if (bodeState.finderBaselineHz !== null) {
      const candidate = bodeState.resonanceCandidate;
      const stageStatus = bodeState.finderRun?.adaptive
        ? ({2:'Bracket resolved',3:'Budget reached',5:'Noise limited',6:'Reference changed',7:'Frequency boundary'}[bodeState.finderRun.adaptiveStatus] || 'Inconclusive')
        : !candidate ? 'Inconclusive' : candidate.ambiguous ? 'Ambiguous' : 'Measured once';
      const entry = recordFinderRun(stageStatus, candidate);
      if (els.trueResonanceFinderStatus) els.trueResonanceFinderStatus.textContent = candidate
        ? `Pass ${entry.stage} · ${candidate.frequencyHz.toFixed(1)} Hz · ${entry.status} · stopped`
        : `${entry.status}: no supported interior response established`;
      bodeState.finderBaselineHz = null;
      bodeState.finderBaselineStepHz = null;
      bodeState.finderStage = 0; bodeState.finderStablePasses = 0; bodeState.finderTrackHz = null; bodeState.finderLastStepHz = null;
    }
    updateFinderPreview();
    log('ok', `[Bode] Phase response sweep completed (${bodeState.results.length} points).`);
  }
}

function clearBodeResults() {
  if (bodeState.running) return;
  try { sessionStorage.removeItem(completedPhaseSweepKey); }
  catch { /* Storage may be disabled. */ }
  bodeState.results = [];
  bodeState.activeSweep = 'phase';
  bodeState.coarseResults = [];
  bodeState.fineResults = [];
  bodeState.fineSweep = null;
  bodeState.coarseCandidate = null;
  bodeState.coarseSweep = null;
  if (els.finderMeasurement) els.finderMeasurement.textContent = 'No response measured yet.';
  if (els.finderPlanText) els.finderPlanText.textContent = 'A short measurement plan appears after the phase sweep.';
  bodeState.selectedPoint = null;
  bodeState.zeroCrossFreqHz = null;
  bodeState.targetCrossFreqHz = null;
  bodeState.resonanceCandidate = null;
  bodeState.finderBaselineHz = null;
  bodeState.finderBaselineStepHz = null;
  bodeState.finderStage = 0; bodeState.finderStablePasses = 0; bodeState.finderTrackHz = null; bodeState.finderLastStepHz = null;
  if (els.trueResonanceFinderBtn) els.trueResonanceFinderBtn.disabled = true;
  if (els.trueResonanceFinderStatus) els.trueResonanceFinderStatus.textContent = 'Waiting for initial sweep candidate';
  if (els.bodeTableBody) {
    els.bodeTableBody.innerHTML = '<tr class="cal-empty-row"><td colspan="7">No phase response data yet. Configure parameters and click "Start Phase Sweep".</td></tr>';
  }
  if (els.fineBodeTableBody) els.fineBodeTableBody.innerHTML = '<tr class="cal-empty-row"><td colspan="9">No fine sweep yet.</td></tr>';
  if (els.bodeProgressWrapper) els.bodeProgressWrapper.hidden = true;
  if (els.bodeProgressFill && els.bodeProgressFill.style) els.bodeProgressFill.style.width = '0%';
  if (els.bodeSummaryBar) els.bodeSummaryBar.hidden = true;
  if (els.bodeSelectedPointBar) els.bodeSelectedPointBar.hidden = true;
  if (els.copyBodeImgBtn) els.copyBodeImgBtn.disabled = true;
  if (els.downloadBodeImgBtn) els.downloadBodeImgBtn.disabled = true;
  if (els.downloadBodeCsvBtn) els.downloadBodeCsvBtn.disabled = true;
  if (els.clearBodeBtn) els.clearBodeBtn.disabled = true;
  refreshBodeChartData();
  setBodeBadge('idle');
  log('info', '[Bode] Phase response results cleared');
}

function updateFineExportButtons() {
  const disabled = bodeState.running || bodeState.fineResults.length === 0;
  if (els.downloadFineCsvBtn) els.downloadFineCsvBtn.disabled = disabled;
  if (els.downloadFinePngBtn) els.downloadFinePngBtn.disabled = disabled;
}

function buildFineSweepCsv() {
  const sweep = bodeState.fineSweep || {};
  const quote = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const number = (value, digits) => Number.isFinite(value) ? value.toFixed(digits) : '';
  const phaseZero = sweep.objective === 'phase_zero';
  const size = sweep.stagePoints || bodeState.fineStageSize;
  const rows = [
    '# DPLL Fine Sweep Report — all points in measurement order',
    `# Export UTC: ${new Date().toISOString()}`,
    `# Started UTC: ${sweep.startedAt ?? ''}; finished UTC: ${sweep.time ?? ''}; status: ${sweep.status ?? 'unknown'}`,
    `# Firmware: ${sweep.firmware ?? 'unknown'}; objective: ${sweep.objective ?? 'unknown'}`,
    `# Initial range: ${sweep.startHz ?? ''}–${sweep.stopHz ?? ''} Hz; target bracket: ${sweep.resolutionHz ?? ''} Hz; final bracket: ${sweep.finalBracketHz ?? ''} Hz`,
    `# Pulse ON: ${sweep.pulseOnMs ?? ''} ms; rest gap: ${sweep.restGapMs ?? ''} ms; planned points: ${sweep.plannedPoints ?? ''}; recorded points: ${bodeState.fineResults.length}`,
    `# Reference RC: enabled=${sweep.refCompEnabled ?? 'unknown'}; R=${sweep.refResistanceOhms ?? ''} ohm; C=${sweep.refCapacitanceNf ?? ''} nF`,
    '# Current is raw fundamental peak amplitude. Normalized current uses the two stage references and a linear gain-change estimate by sample position.',
    '# Quality rules: prominence > 3 x residual MAD variation; reference current change <= max(1%, 3 x variation/reference); phase change <= max(0.5 deg, local phase slope x target bracket). These are software thresholds, not calibrated uncertainty.',
    '# Adaptive status: 0=uniform; 1=searching; 2=bracket resolved; 3=budget reached; 4=invalid; 5=noise limited; 6=reference changed; 7=frequency boundary.',
    '# Phase is corrected PWM-reference minus current; mechanical resonance unverified.',
    ['Point', 'Stage', 'Point_In_Stage', 'Target_Frequency_Hz', 'Measured_Frequency_Hz', 'Phase_Degrees', 'Phase_Ns', 'Current_Peak_mA', 'Accepted_Samples', 'Valid', 'Pulse_On_ms', 'Rest_Gap_ms', 'Timestamp_UTC', 'Point_Role', 'Reference_Current_Change_pct', 'Reference_Phase_Change_deg', 'Residual_Variation_mA', 'Normalized_Current_mA', 'Adaptive_Status', 'Candidate_Frequency_Hz'].join(','),
  ];
  const counters = new Map();
  bodeState.fineResults.forEach((r, i) => {
    const stage = r.refinementStage || Math.floor(i / size) + 1;
    const scan = !r.pointRole || r.pointRole === 1;
    const inStage = scan ? (counters.get(stage) || 0) + 1 : '';
    if (scan) counters.set(stage, inStage);
    const refs = bodeState.fineResults.filter(p => p.refinementStage === stage);
    const before = refs.find(p => p.pointRole === 2), after = refs.find(p => p.pointRole === 3);
    const fraction = scan ? inStage / (size + 1) : 0;
    const normalized = scan && before?.currentMa > 0 && after?.currentMa > 0
      ? r.currentMa * before.currentMa / (before.currentMa + fraction * (after.currentMa - before.currentMa)) : null;
    rows.push([
    i + 1, phaseZero ? '' : stage, phaseZero ? i + 1 : inStage,
    number(r.target, 4), number(r.measured, 4), number(r.phaseDeg, 4), number(r.phaseNs, 2),
    number(r.currentMa, 3), r.samples, r.valid ? 1 : 0, r.pulseOnMs, r.restGapMs, r.timestamp,
    r.pointRole === 2 ? 'reference_before' : r.pointRole === 3 ? 'reference_after' : 'scan',
    r.pointRole === 3 ? number(r.referenceCurrentChangePct, 4) : '',
    r.pointRole === 3 ? number(r.referencePhaseChangeDeg, 4) : '',
    r.pointRole === 3 ? number(r.variationCurrentMa, 4) : '', number(normalized, 4),
    r.adaptiveStatus ?? '', number(r.candidateFrequency, 4),
  ].map(quote).join(',')); });
  return rows.join('\r\n');
}

function onDownloadFineCsv() {
  if (bodeState.running || !bodeState.fineResults.length) return;
  const url = URL.createObjectURL(new Blob([buildFineSweepCsv()], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a'); a.href = url;
  a.download = `fine_sweep_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  log('ok', `[Fine] CSV exported: ${bodeState.fineResults.length} points, all stages.`);
}

function buildFinePlotSnapshotDataUrl() {
  if (!state.charts?.fineBode) throw new Error('Fine chart unavailable');
  const option = state.charts.fineBode.getOption();
  const sweep = bodeState.fineSweep || {};
  const legendData = (option.series || []).map(s => s.name);
  const legendHeight = Math.max(24, Math.ceil(legendData.length / 7) * 22);
  const container = document.createElement('div');
  Object.assign(container.style, { position: 'fixed', left: '-20000px', width: '1400px', height: `${610 + legendHeight}px` });
  document.body.appendChild(container);
  let ec;
  try {
    ec = echarts.init(container, null, { renderer: 'canvas' });
    ec.setOption({ ...option, animation: false,
      title: { text: `Fine sweep · ${sweep.objective ?? 'response'} · ${sweep.status ?? 'unknown'}`,
        subtext: `${bodeState.fineResults.length} points · pulse ${sweep.pulseOnMs ?? ''} ms · rest ${sweep.restGapMs ?? ''} ms · ${bodeState.unit} · ${sweep.startedAt ?? ''}`,
        left: 24, top: 12, textStyle: { color: '#e6edf5', fontSize: 20 }, subtextStyle: { color: '#94a3b8' } },
      legend: { ...(option.legend?.[0] || {}), type: 'plain', left: 24, right: 24, top: 78,
        data: legendData, selected: Object.fromEntries(legendData.map(name => [name, true])),
        textStyle: { color: '#cbd5e1', fontSize: 11 } },
      grid: { ...(option.grid?.[0] || {}), top: 90 + legendHeight },
    }, true);
    return ec.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#121822' });
  } finally { ec?.dispose(); container.remove(); }
}

function onDownloadFinePng() {
  if (bodeState.running || !bodeState.fineResults.length) return;
  try {
    const a = document.createElement('a'); a.href = buildFinePlotSnapshotDataUrl();
    a.download = `fine_sweep_${bodeState.unit}_${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    log('ok', '[Fine] PNG exported with all stages and full legend.');
  } catch (err) { log('error', `[Fine] PNG export failed: ${err.message || err}`); }
}

async function buildBodePlotSnapshotDataUrl() {
  const ec = state.charts?.bode;
  if (!ec || typeof ec.getDataURL !== 'function') {
    throw new Error('Bode chart is not available');
  }
  const rawDataUrl = ec.getDataURL({
    type: 'png',
    pixelRatio: 2,
    backgroundColor: '#121822',
  });

  if (typeof Image === 'undefined') {
    return rawDataUrl;
  }

  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const headerHeight = 96;
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height + headerHeight;
      const ctx = canvas.getContext?.('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }

      // Fill background
      ctx.fillStyle = '#121822';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Header title
      const unitStr = bodeState.unit === 'deg' ? 'Degrees (°)' : 'Nanoseconds (ns)';
      ctx.fillStyle = '#e6edf5';
      ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText(`Bode Phase Response — REF vs ZCD (${unitStr})`, 28, 40);

      // Subtitle metadata
      const startF = bodeState.coarseSweep?.startFreq ?? '';
      const stopF = bodeState.coarseSweep?.stopFreq ?? '';
      const stepF = bodeState.coarseSweep?.stepFreq ?? '';
      const zeroStr = bodeState.zeroCrossFreqHz !== null ? `${bodeState.zeroCrossFreqHz.toFixed(1)} Hz` : 'N/A';
      const tgtStr = bodeState.targetCrossFreqHz !== null ? `${bodeState.targetCrossFreqHz.toFixed(1)} Hz` : 'N/A';
      ctx.fillStyle = '#8b9bb0';
      ctx.font = '20px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillText(
        `Range: ${startF}–${stopF} Hz (step ${stepF} Hz) · Pulse: ${bodeState.pulseOnMs} ms · Gap: ${bodeState.restGapMs} ms · 0° Cross: ${zeroStr} · Target Cross: ${tgtStr}`,
        28,
        74
      );

      // Divider line
      ctx.strokeStyle = '#223042';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(24, headerHeight - 8);
      ctx.lineTo(canvas.width - 24, headerHeight - 8);
      ctx.stroke();

      // Draw ECharts image below header
      ctx.drawImage(img, 0, headerHeight);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const bstr = typeof atob === 'function'
    ? atob(parts[1] || '')
    : Buffer.from(parts[1] || '', 'base64').toString('binary');
  const u8 = new Uint8Array(bstr.length);
  for (let i = 0; i < bstr.length; i++) {
    u8[i] = bstr.charCodeAt(i);
  }
  return new Blob([u8], { type: mime });
}

async function onCopyBodePlotImage() {
  if (bodeState.coarseResults.length === 0) {
    log('warn', 'No Bode plot data to copy');
    return;
  }
  try {
    const dataUrl = await buildBodePlotSnapshotDataUrl();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      const blob = dataUrlToBlob(dataUrl);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      if (els.copyBodeImgBtn) {
        const origText = els.copyBodeImgBtn.textContent;
        els.copyBodeImgBtn.textContent = '✓ Copied!';
        setTimeout(() => { if (els.copyBodeImgBtn) els.copyBodeImgBtn.textContent = origText; }, 2000);
      }
      log('ok', '[Bode] Plot snapshot copied to clipboard! Press Ctrl+V in your document.');
    } else {
      await onDownloadBodePlotImage();
    }
  } catch (err) {
    log('error', `[Bode] Could not copy plot to clipboard (${err.message || err}); downloading PNG instead.`);
    await onDownloadBodePlotImage();
  }
}

async function onDownloadBodePlotImage() {
  if (bodeState.coarseResults.length === 0) {
    log('warn', 'No Bode plot data to export');
    return;
  }
  try {
    const dataUrl = await buildBodePlotSnapshotDataUrl();
    const now = new Date();
    const timestampStr = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `bode_phase_plot_${bodeState.unit}_${timestampStr}.png`;

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    if (document.body) {
      document.body.appendChild(a);
      if (typeof a.click === 'function') a.click();
      document.body.removeChild(a);
    }
    log('ok', `[Bode] Plot PNG exported: ${filename}`);
  } catch (err) {
    log('error', `[Bode] Failed to export plot PNG: ${err.message || err}`);
  }
}

function onDownloadBodeCsv() {
  if (bodeState.coarseResults.length === 0) {
    log('warn', 'No Bode sweep results to export');
    return;
  }
  const now = new Date();
  const timestampStr = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `bode_phase_response_${timestampStr}.csv`;
  const capturedConfig = bodeState.coarseSweep?.configuration || state.config;
  let matchingMetadata = null;
  let matchingMetadataIssue = '';
  if (!bodeState.running && bodeState.coarseSweep?.completed && bodeState.coarseSweep.matching) {
    try {
      const { points, ...metadata } = getCapacitorMatchingSweep();
      matchingMetadata = metadata;
    } catch (error) { matchingMetadataIssue = error.message; }
  }

  const lines = [
    `# DPLL Ultrasonic Phase Response (Bode Plot) Report`,
    `# Reference RC: enabled=${capturedConfig?.RefCompEnabled ?? 'unsupported'}; R=${capturedConfig?.RefResistanceOhms ?? 'N/A'} ohm; C=${capturedConfig?.RefCapacitanceNf ?? 'N/A'} nF; phase correction=+atan(2*pi*f*R*C)`,
    `# Capacitor identification metadata: ${JSON.stringify(matchingMetadata)}`,
    `# Capacitor identification issue: ${JSON.stringify(matchingMetadataIssue)}`,
    `# Export Date: ${now.toISOString()}`,
    `# Generator Source: ${getGeneratorSourceName()}`,
    `# Sweep Range: ${bodeState.coarseSweep?.startFreq ?? ''} Hz - ${bodeState.coarseSweep?.stopFreq ?? ''} Hz (Step: ${bodeState.coarseSweep?.stepFreq ?? ''} Hz)`,
    `# Pulse ON Duration: ${bodeState.coarseSweep?.pulseOnMs ?? ''} ms | Step Rest Gap: ${bodeState.coarseSweep?.restGapMs ?? ''} ms`,
    `# Phase 0-Deg Crossing: ${bodeState.zeroCrossFreqHz !== null ? bodeState.zeroCrossFreqHz.toFixed(2) + ' Hz' : 'N/A'}`,
    `# Target Phase Crossing: ${bodeState.targetCrossFreqHz !== null ? bodeState.targetCrossFreqHz.toFixed(2) + ' Hz' : 'N/A'}`,
    `# Phase measurement source: ${capturedConfig?.PhaseSource ?? 'unknown'} (0=ZCD; 1=Goertzel)`,
    `# Tracking objective: ${bodeState.finderObjective}; mechanical resonance unverified`,
    `# Candidate type: ${bodeState.coarseCandidate?.objective ?? (bodeState.coarseCandidate ? 'current_peak' : 'N/A')}`,
    `# Selected electrical response: ${bodeState.coarseCandidate ? `${bodeState.coarseCandidate.frequencyHz.toFixed(2)} Hz; current=${bodeState.coarseCandidate.currentMa == null ? 'N/A' : bodeState.coarseCandidate.currentMa.toFixed(3) + ' mA'}; phase=${bodeState.coarseCandidate.phaseDeg.toFixed(4)} deg; phase_zero=${bodeState.coarseCandidate.phaseCrossingHz === null ? 'N/A' : bodeState.coarseCandidate.phaseCrossingHz.toFixed(2) + ' Hz'}; separation=${bodeState.coarseCandidate.distanceHz == null ? 'N/A' : bodeState.coarseCandidate.distanceHz.toFixed(2) + ' Hz'}` : 'N/A'}`,
    `# Current measurement: fundamental peak amplitude (mA)`,
    `Step,Target_Frequency_Hz,Measured_Frequency_Hz,Phase_Degrees,Phase_Ns,Current_Peak_mA,Resonance_Candidate_Frequency_Hz,Resonance_Candidate,Accepted_Samples,Valid,Pulse_On_ms,Rest_Gap_ms,Timestamp`,
  ];

  for (const r of bodeState.coarseResults) {
    lines.push([
      r.step,
      r.target.toFixed(2),
      r.measured.toFixed(2),
      r.phaseDeg.toFixed(4),
      r.phaseNs.toFixed(2),
      Number.isFinite(r.currentMa) ? r.currentMa.toFixed(3) : '',
      bodeState.coarseCandidate ? bodeState.coarseCandidate.frequencyHz.toFixed(2) : '',
      bodeState.coarseCandidate && Math.abs(r.target - bodeState.coarseCandidate.frequencyHz) <= Math.max(bodeState.coarseCandidate.stepHz / 2, 0.25) ? 1 : 0,
      r.samples,
      r.valid ? 1 : 0,
      r.pulseOnMs,
      r.restGapMs,
      `"${r.timestamp}"`,
    ].join(','));
  }

  const csvContent = lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  log('ok', `[Bode] Phase response CSV exported: ${filename}`);
}

if (els.startBodeBtn) els.startBodeBtn.addEventListener('click', startBodeSweep);
if (els.trueResonanceFinderBtn) els.trueResonanceFinderBtn.addEventListener('click', beginTrueResonanceFinder);
if (els.finderObjectiveInput) els.finderObjectiveInput.addEventListener('change', () => {
  if (bodeState.running) return;
  bodeState.finderObjective = els.finderObjectiveInput.value === 'phase_zero' ? 'phase_zero' : 'current_peak';
  state.charts?.fineBode?.setOption(makeBodeChartOption(bodeState.unit), true);
  clearBodeResults();
  clearFinderHistory();
  if (els.trueResonanceFinderStatus) els.trueResonanceFinderStatus.textContent = 'Objective changed; start a new phase sweep';
});
if (els.finderHistoryExportBtn) els.finderHistoryExportBtn.addEventListener('click', downloadFinderHistory);
if (els.stopBodeBtn) els.stopBodeBtn.addEventListener('click', stopBodeSweep);
if (els.bodeUnitDegBtn) els.bodeUnitDegBtn.addEventListener('click', () => setBodeUnit('deg'));
if (els.bodeUnitNsBtn) els.bodeUnitNsBtn.addEventListener('click', () => setBodeUnit('ns'));
if (els.copyBodeImgBtn) els.copyBodeImgBtn.addEventListener('click', onCopyBodePlotImage);
if (els.downloadBodeImgBtn) els.downloadBodeImgBtn.addEventListener('click', onDownloadBodePlotImage);
if (els.downloadBodeCsvBtn) els.downloadBodeCsvBtn.addEventListener('click', onDownloadBodeCsv);
if (els.downloadFineCsvBtn) els.downloadFineCsvBtn.addEventListener('click', onDownloadFineCsv);
if (els.downloadFinePngBtn) els.downloadFinePngBtn.addEventListener('click', onDownloadFinePng);
if (els.clearBodeBtn) els.clearBodeBtn.addEventListener('click', clearBodeResults);
if (els.bodeApplyCenterBtn) {
  els.bodeApplyCenterBtn.addEventListener('click', () => {
    if (bodeState.targetCrossFreqHz !== null && els.ddsCenterInput) {
      const rounded = Number(bodeState.targetCrossFreqHz.toFixed(2));
      stageSweepSetting('DdsCenterFreq', rounded);
      log('info', `[Bode] Populated DDS Center Frequency input with ${rounded} Hz — click Apply in Controller Configuration to commit.`);
    }
  });
}

if (els.bodeUseTargetPhaseBtn) {
  els.bodeUseTargetPhaseBtn.addEventListener('click', () => {
    const pt = bodeState.selectedPoint;
    if (!pt || !els.targetInput) return;
    const nsStr = pt.phaseNs.toFixed(1);
    stageSweepSetting('TargetPhase', Number(nsStr));
    bodeState.overrideTargetPhaseNs = parseFloat(nsStr);
    updateBodeCrossingsSummary();
    log('info', `[Bode] Populated Target Phase input with ${nsStr} ns (${pt.phaseDeg >= 0 ? '+' : ''}${pt.phaseDeg.toFixed(2)}° at ${pt.target.toFixed(1)} Hz) — click Apply (RAM) to commit.`);
  });
}

if (els.bodeUseCenterFreqBtn) {
  els.bodeUseCenterFreqBtn.addEventListener('click', () => {
    const pt = bodeState.selectedPoint;
    if (!pt || !els.ddsCenterInput) return;
    const roundedFreq = Number(pt.target.toFixed(2));
    stageSweepSetting('DdsCenterFreq', roundedFreq);
    log('info', `[Bode] Populated Center Frequency input with ${roundedFreq} Hz — click Apply (RAM) to commit.`);
  });
}

if (els.bodeApplyPointRamBtn) {
  els.bodeApplyPointRamBtn.addEventListener('click', async () => {
    const pt = bodeState.selectedPoint;
    if (!pt) return;
    const nsStr = pt.phaseNs.toFixed(1);
    const roundedFreq = Number(pt.target.toFixed(2));
    bodeState.overrideTargetPhaseNs = parseFloat(nsStr);
    stageSweepSetting('TargetPhase', Number(nsStr));
    stageSweepSetting('DdsCenterFreq', roundedFreq);
    updateBodeCrossingsSummary();
    if (state.connected && state.config?.ReadbackComplete === true && !state.configBusy) {
      log('info', `[Bode] Applying selected operating point to RAM: Target Phase = ${nsStr} ns (${pt.phaseDeg.toFixed(2)}°), Center Freq = ${roundedFreq} Hz…`);
      await onApplyConfig();
    } else {
      log('info', `[Bode] Set Target Phase = ${nsStr} ns & Center Freq = ${roundedFreq} Hz in form (connect & read configuration to Apply to RAM).`);
    }
  });
}

updateBodeCalcDisplay();

// ---------------- ADC Waveform Oscilloscope ----------------
function makeScopeChartOption() {
  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: { top: 32, right: 24, bottom: 42, left: 56 },
    legend: {
      data: ['PC4 Current (CT Out)', 'PA7 Drive Reference'],
      textStyle: { color: '#8b9bb0', fontSize: 11 },
      top: 4,
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#121822',
      borderColor: '#223042',
      textStyle: { color: '#e6edf5', fontSize: 12 },
      formatter: (params) => {
        if (!params || !params.length) return '';
        let s = `Time: <b>${params[0].axisValue} µs</b><br/>`;
        for (const p of params) {
          if (p.value !== null && p.value !== undefined) {
            s += `<span style="display:inline-block;margin-right:4px;border-radius:10px;width:10px;height:10px;background-color:${p.color};"></span>${p.seriesName}: <b>${Number(p.value).toFixed(3)} V</b><br/>`;
          }
        }
        return s;
      },
    },
    xAxis: {
      type: 'category',
      name: 'Time (µs)',
      nameLocation: 'middle',
      nameGap: 24,
      nameTextStyle: { color: '#8b9bb0', fontSize: 11 },
      data: [],
      axisLine:  { lineStyle: { color: '#223042' } },
      axisTick:  { lineStyle: { color: '#223042' } },
      axisLabel: { color: '#8b9bb0', fontSize: 11 },
      splitLine: { show: true, lineStyle: { color: '#1a2332', type: 'dashed' } },
    },
    yAxis: {
      type: 'value',
      min: 0.0,
      max: 3.3,
      name: 'Voltage (V)',
      nameTextStyle: { color: '#8b9bb0', fontSize: 11 },
      axisLine:  { show: true, lineStyle: { color: '#223042' } },
      axisTick:  { show: false },
      axisLabel: { color: '#8b9bb0', fontSize: 11, formatter: v => v.toFixed(1) + ' V' },
      splitLine: { lineStyle: { color: '#1a2332', type: 'dashed' } },
    },
    series: [
      {
        name: 'PC4 Current (CT Out)',
        type: 'line',
        data: [],
        symbol: 'none',
        lineStyle: { color: '#06b6d4', width: 2.2 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(6, 182, 212, 0.25)' },
              { offset: 1, color: 'rgba(6, 182, 212, 0.00)' },
            ],
          },
        },
        markLine: {
          symbol: 'none',
          silent: true,
          data: [
            {
              yAxis: 1.65,
              lineStyle: { color: '#ef4444', type: 'dashed', width: 1.2 },
              label: { position: 'insideEndTop', formatter: 'VREF 1.65V', color: '#ef4444', fontSize: 10 },
            },
          ],
        },
      },
      {
        name: 'PA7 Drive Reference',
        type: 'line',
        data: [],
        symbol: 'none',
        lineStyle: { color: '#f59e0b', width: 1.6, type: 'solid' },
      },
    ],
  };
}

function onAdcSnapshot(raw) {
  if (!raw) return;
  // SignalR payload is PascalCase (naming policy = null); normalise to camelCase.
  const snapshot = {
    channel: raw.Channel ?? raw.channel,
    sampleRateHz: raw.SampleRateHz ?? raw.sampleRateHz ?? 750000,
    vRefVolts: raw.VRefVolts ?? raw.vRefVolts ?? 1.65,
    frontEndAtten: raw.FrontEndAtten ?? raw.frontEndAtten ?? 0.333333,
    vPeak: raw.VPeak ?? raw.vPeak,
    vMid: raw.VMid ?? raw.vMid,
    vMin: raw.VMin ?? raw.vMin,
    vMax: raw.VMax ?? raw.vMax,
    vBurdenPk: raw.VBurdenPk ?? raw.vBurdenPk,
    driveFreqHz: raw.DriveFreqHz ?? raw.driveFreqHz,
    rawSamples: raw.RawSamples ?? raw.rawSamples,
    timeUs: raw.TimeUs ?? raw.timeUs,
    voltageVolts: raw.VoltageVolts ?? raw.voltageVolts,
  };
  if (!state.scopeData) {
    state.scopeData = { ch0: null, ch1: null };
  }

  if (snapshot.channel === 0) {
    state.scopeData.ch0 = snapshot;

    // Update UI chips
    if (els.scopeVpkText) {
      els.scopeVpkText.textContent = `${Number(snapshot.vPeak || 0).toFixed(2)} V (${(Number(snapshot.vPeak || 0) * 2).toFixed(2)} Vpp)`;
    }
    if (els.scopeVmidText) {
      els.scopeVmidText.textContent = `${Number(snapshot.vMid || 0).toFixed(2)} V`;
    }
    if (els.scopeVburdenText) {
      els.scopeVburdenText.textContent = `${Number(snapshot.vBurdenPk || 0).toFixed(2)} V pk`;
    }
    if (els.scopeFreqText) {
      els.scopeFreqText.textContent = `${Number(snapshot.driveFreqHz || 0).toFixed(0)} Hz`;
    }
    if (els.scopeClipBadge) {
      const isClipping = (snapshot.vMax >= 3.25 || snapshot.vMin <= 0.05);
      els.scopeClipBadge.style.display = isClipping ? 'inline-block' : 'none';
    }
  } else if (snapshot.channel === 1) {
    state.scopeData.ch1 = snapshot;
  }

  if (els.scopeDownloadImgBtn) els.scopeDownloadImgBtn.disabled = false;
  if (els.scopeDownloadCsvBtn) els.scopeDownloadCsvBtn.disabled = false;

  renderScopeChart();
}

function renderScopeChart() {
  if (!state.scopeEc || !state.scopeData) return;
  const ch0 = state.scopeData.ch0;
  const ch1 = state.scopeData.ch1;
  if (!ch0 && !ch1) return;

  const base = ch0 || ch1;
  const timeLabels = base.timeUs ? Array.from(base.timeUs).map(t => Number(t).toFixed(1)) : [];
  const curData = ch0 && ch0.voltageVolts ? Array.from(ch0.voltageVolts) : [];
  const refData = ch1 && ch1.voltageVolts ? Array.from(ch1.voltageVolts) : [];

  state.scopeEc.setOption({
    xAxis: { data: timeLabels },
    series: [
      { name: 'PC4 Current (CT Out)', data: curData },
      { name: 'PA7 Drive Reference', data: refData },
    ],
  });
}

function triggerAdcSnapshot() {
  if (!connection || connection.state !== signalR.HubConnectionState.Connected) {
    log('warn', 'Cannot capture snapshot: not connected to controller.');
    return;
  }
  connection.invoke('TriggerAdcSnapshot').catch(err => {
    log('error', `TriggerAdcSnapshot failed: ${err}`);
  });
}

function toggleContinuousScope() {
  if (els.scopeContinuousCheck && els.scopeContinuousCheck.checked) {
    if (state.scopeTimer) clearInterval(state.scopeTimer);
    triggerAdcSnapshot();
    state.scopeTimer = setInterval(() => {
      triggerAdcSnapshot();
    }, 500); // 2 Hz continuous refresh
    log('info', '[Scope] Continuous 2 Hz waveform snapshot stream started.');
  } else {
    if (state.scopeTimer) {
      clearInterval(state.scopeTimer);
      state.scopeTimer = null;
      log('info', '[Scope] Continuous waveform snapshot stopped.');
    }
  }
}

async function buildScopeSnapshotDataUrl() {
  const ec = state.scopeEc || state.charts?.scope;
  if (!ec || typeof ec.getDataURL !== 'function') {
    throw new Error('Waveform chart is not available');
  }
  const rawDataUrl = ec.getDataURL({
    type: 'png',
    pixelRatio: 2,
    backgroundColor: '#121822',
  });

  if (typeof Image === 'undefined') {
    return rawDataUrl;
  }

  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const headerHeight = 96;
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height + headerHeight;
      const ctx = canvas.getContext?.('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }

      ctx.fillStyle = '#121822';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#e6edf5';
      ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('ADC Waveform Snapshot — PC4 (CT Current) & PA7 (Drive Ref)', 28, 40);

      const ch0 = state.scopeData?.ch0;
      const vpkStr = ch0 ? `${Number(ch0.vPeak || 0).toFixed(2)} Vpk` : 'N/A';
      const vmidStr = ch0 ? `${Number(ch0.vMid || 0).toFixed(2)} V` : 'N/A';
      const vburStr = ch0 ? `${Number(ch0.vBurdenPk || 0).toFixed(2)} Vpk` : 'N/A';
      const freqStr = ch0 ? `${Number(ch0.driveFreqHz || 0).toFixed(1)} Hz` : 'N/A';
      ctx.fillStyle = '#8b9bb0';
      ctx.font = '20px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillText(
        `Drive: ${freqStr} · 750 kSPS · PC4 Peak: ${vpkStr} · Vmid: ${vmidStr} · Burden: ${vburStr}`,
        28,
        74
      );

      ctx.strokeStyle = '#223042';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(24, headerHeight - 8);
      ctx.lineTo(canvas.width - 24, headerHeight - 8);
      ctx.stroke();

      ctx.drawImage(img, 0, headerHeight);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

async function onDownloadScopePng() {
  if (!state.scopeData || (!state.scopeData.ch0 && !state.scopeData.ch1)) {
    log('warn', 'No waveform snapshot data to export');
    return;
  }
  try {
    const dataUrl = await buildScopeSnapshotDataUrl();
    const timestampStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `adc_waveform_snapshot_${timestampStr}.png`;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    if (document.body) {
      document.body.appendChild(a);
      if (typeof a.click === 'function') a.click();
      document.body.removeChild(a);
    }
    log('ok', `[Scope] Waveform PNG exported: ${filename}`);
  } catch (err) {
    log('error', `[Scope] Failed to export PNG: ${err.message || err}`);
  }
}

function onDownloadScopeCsv() {
  const ch0 = state.scopeData?.ch0;
  const ch1 = state.scopeData?.ch1;
  if (!ch0 && !ch1) {
    log('warn', 'No waveform snapshot data to export');
    return;
  }
  const base = ch0 || ch1;
  const n = Math.max(
    ch0?.voltageVolts?.length || 0,
    ch1?.voltageVolts?.length || 0
  );
  const now = new Date();
  const timestampStr = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `adc_waveform_snapshot_${timestampStr}.csv`;

  const lines = [
    '# DPLL Ultrasonic ADC Waveform Snapshot',
    `# Export Date: ${now.toISOString()}`,
    `# Sample Rate: ${base.sampleRateHz || 750000} Hz`,
    `# Drive Frequency: ${Number(base.driveFreqHz || 0).toFixed(2)} Hz`,
    `# Front-End Atten: ${Number(base.frontEndAtten || 0.333333).toFixed(6)}`,
    `# PC4 Peak: ${ch0 ? Number(ch0.vPeak || 0).toFixed(4) : ''} V | PC4 Vmid: ${ch0 ? Number(ch0.vMid || 0).toFixed(4) : ''} V | CT Burden Vpk: ${ch0 ? Number(ch0.vBurdenPk || 0).toFixed(4) : ''} V`,
    'SampleIndex,Time_us,PC4_Current_Raw,PC4_Current_V,PA7_DriveRef_Raw,PA7_DriveRef_V',
  ];

  for (let i = 0; i < n; i++) {
    const tUs = base.timeUs?.[i] != null ? Number(base.timeUs[i]).toFixed(4) : '';
    const cRaw = ch0?.rawSamples?.[i] != null ? ch0.rawSamples[i] : '';
    const cV = ch0?.voltageVolts?.[i] != null ? Number(ch0.voltageVolts[i]).toFixed(5) : '';
    const rRaw = ch1?.rawSamples?.[i] != null ? ch1.rawSamples[i] : '';
    const rV = ch1?.voltageVolts?.[i] != null ? Number(ch1.voltageVolts[i]).toFixed(5) : '';
    lines.push(`${i},${tUs},${cRaw},${cV},${rRaw},${rV}`);
  }

  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  if (document.body) {
    document.body.appendChild(a);
    if (typeof a.click === 'function') a.click();
    document.body.removeChild(a);
  }
  URL.revokeObjectURL(url);
  log('ok', `[Scope] Waveform CSV exported: ${filename} (${n} samples)`);
}

if (els.scopeCaptureBtn) els.scopeCaptureBtn.addEventListener('click', triggerAdcSnapshot);
if (els.scopeContinuousCheck) els.scopeContinuousCheck.addEventListener('change', toggleContinuousScope);
if (els.scopeDownloadImgBtn) els.scopeDownloadImgBtn.addEventListener('click', onDownloadScopePng);
if (els.scopeDownloadCsvBtn) els.scopeDownloadCsvBtn.addEventListener('click', onDownloadScopeCsv);

// ---------------- Boot ----------------
updateConfigControls();
initCharts();
restoreCompletedPhaseSweep();
initSignalR();
log('info', 'DPLL Ultrasonic DAQ UI ready');

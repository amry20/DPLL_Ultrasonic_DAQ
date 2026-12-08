(function () {
  'use strict';

  const key = 'dpll.uiPreferences.v1';
  const ids = [
    'bodeStartFreqInput', 'bodeStopFreqInput', 'bodeStepFreqInput',
    'bodePulseOnInput', 'bodeRestGapInput',
    'calStartFreqInput', 'calStopFreqInput', 'calStepFreqInput', 'calSettleTimeInput',
    'sonicOnTimeInput', 'sonicRestTimeInput', 'sonicCyclesInput',
    'finderObjectiveInput'
  ];
  const firmwareDefaultIds = new Set([
    'bodeStartFreqInput', 'bodeStopFreqInput', 'calStartFreqInput', 'calStopFreqInput'
  ]);
  let saved = {};

  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
  } catch (error) {
    console.warn('UI preferences could not be loaded:', error);
  }

  for (const id of ids) {
    const input = document.getElementById(id);
    if (!input) continue;
    const value = saved[id];
    if (typeof value === 'string' && value.length <= 100 &&
        (input.tagName !== 'SELECT' || Array.from(input.options).some(option => option.value === value))) {
      input.value = value;
      if (firmwareDefaultIds.has(id)) input.dataset.userEdited = 'true';
    }

    const save = () => {
      saved[id] = input.value;
      try {
        localStorage.setItem(key, JSON.stringify(saved));
      } catch (error) {
        console.warn('UI preferences could not be saved:', error);
      }
    };
    input.addEventListener('input', save);
    input.addEventListener('change', save);
  }
})();

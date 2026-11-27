/* Keep numerical fitting off the DAQ rendering/SignalR thread. */
importScripts('capacitor-matching.js?v=20261125-1');
self.onmessage = event => {
  try { self.postMessage({ result: CapacitorMatching.analyze(event.data.runs, event.data.options) }); }
  catch (error) { self.postMessage({ error: error.message || String(error) }); }
};

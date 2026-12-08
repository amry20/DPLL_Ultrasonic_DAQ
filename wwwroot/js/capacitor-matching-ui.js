(function () {
  'use strict';
  const M=globalThis.CapacitorMatching, $=id=>document.getElementById(id);
  if(!M || !$('capacitorMatchingPanel')) return;
  const key='dpll.capacitorMatching.v2', settingIds=['matchCapNf','matchCondition','matchC2','matchL','matchR','matchTolerance','matchNoise','matchTargetR','matchCapMin','matchCapMax','matchCalibrated','matchGridStart','matchGridStop','matchGridCount'];
  let runs=[], analysis=null, verifications=[], chart=null, analysisOptions=null, revision=0;
  const value=id=>{const s=$(id).value.trim(); return s==='' ? NaN : Number(s);};
  const fmt=(v,n=3)=>Number.isFinite(v)?v.toFixed(n):'—';
  const status=(s,level='info')=>{ $('matchStatus').textContent=s; $('matchStatus').dataset.level=level; };
  function settings() {return Object.fromEntries(settingIds.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));}
  function loadSettings(s) {for(const id of settingIds) if(s && Object.hasOwn(s,id)) {if($(id).type==='checkbox') $(id).checked=s[id]===true;else if(typeof s[id]==='string'||typeof s[id]==='number') $(id).value=String(s[id]);}}
  function persist() {try {localStorage.setItem(key,JSON.stringify({version:2,runs,settings:settings(),verifications}));}catch(_){status('Session is kept in memory, but browser storage is unavailable/full. Export the session JSON before closing.','error');}}
  function options() {
    return {seriesInductanceMh:value('matchL'),seriesResistanceOhm:value('matchR'),ctCompensationNf:value('matchC2'),seriesTolerancePct:value('matchTolerance'),
      currentNoisePct:value('matchNoise'),targetResistanceOhm:$('matchTargetR').value.trim()===''?undefined:value('matchTargetR'),
      minCapacitanceNf:value('matchCapMin'),maxCapacitanceNf:value('matchCapMax'),calibrationConfirmed:$('matchCalibrated').checked};
  }
  function acquisitionMetadata() {
    const capacitanceNf=value('matchCapNf'),ctCompensationNf=value('matchC2'),condition=$('matchCondition').value.trim();
    return Number.isFinite(capacitanceNf)&&capacitanceNf>=0&&capacitanceNf<=1e6&&Number.isFinite(ctCompensationNf)&&ctCompensationNf>=0&&ctCompensationNf<=1e6&&condition ? {capacitanceNf,ctCompensationNf,condition,modelVersion:2} : null;
  }
  globalThis.CapacitorMatchingUI={acquisitionMetadata};
  function renderRuns() {
    const body=$('matchRuns'); body.replaceChildren();
    if(!runs.length) {const td=document.createElement('td'),tr=document.createElement('tr');td.colSpan=6;td.textContent='No capacitor trials saved. A new phase sweep captures the installed capacitor and condition when it starts.';tr.appendChild(td);body.appendChild(tr);}
    runs.forEach((r,i)=>{const tr=document.createElement('tr');
      for(const text of [i+1,fmt(r.capacitanceNf),r.points.filter(p=>p.valid).length,r.savedAt?new Date(r.savedAt).toLocaleString():'Imported',r.condition]) {const td=document.createElement('td');td.textContent=String(text);tr.appendChild(td);}
      const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='btn btn-ghost';button.textContent='Remove';
      button.addEventListener('click',()=>{runs.splice(i,1);invalidate();persist();renderRuns();status('Trial removed. Analyze the remaining trials to update the estimate.');});td.appendChild(button);tr.appendChild(td);body.appendChild(tr);
    });
    $('matchVerify').disabled=!analysis?.recommendation || !runs.some(r=>!analysis.trainingIds.includes(r.id));
    renderVerifications();
  }
  function renderVerifications() {
    const body=$('matchVerificationHistory');body.replaceChildren();
    if(!verifications.length) {const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=6;td.textContent='No independent verification saved.';tr.appendChild(td);body.appendChild(tr);}
    for(const v of verifications.slice().reverse()) {const tr=document.createElement('tr');
      for(const text of [new Date(v.time).toLocaleString(),fmt(v.capacitanceNf),fmt(v.model?.fs,2),fmt(v.errorPct,2),fmt(v.estimatedInputPhaseDeg,2),v.matchingSupported?'Model-supported matching':v.responseMatches?'Response agrees; phase outside target':'Prediction differs']) {
        const td=document.createElement('td');td.textContent=text;tr.appendChild(td);
      }body.appendChild(tr);
    }
  }
  function invalidate() {revision++;analysis=null;analysisOptions=null;$('matchResults').hidden=true;$('matchVerify').disabled=true;$('matchVerifyGrid').disabled=true;$('matchReport').disabled=true;}
  function addRun(run) {
    checkSession({version:2,runs:[run]});
    if(runs.length>=20) throw Error('Session already has 20 trials. Export it and start a new session.');
    if(runs.some(r=>r.id===run.id)) throw Error('This acquisition is already saved. A drift check needs a separate measurement.');
    if(!Array.isArray(run.points)||run.points.filter(p=>p.valid).length<9) throw Error('At least nine valid phase-sweep points are needed.');
    if(run.phaseSource!==1) throw Error('Select Goertzel phase source before acquiring identification data.');
    runs.push(run);revision++;renderRuns();status(`Saved trial ${runs.length}: C1 ${fmt(run.capacitanceNf)} nF, ${run.points.length} points. Saved trials stay available when a new sweep clears plot history.`,'success');persist();
  }
  function metric(label,text) {const box=document.createElement('div'),small=document.createElement('small'),strong=document.createElement('strong');box.className='matching-metric';small.textContent=label;strong.textContent=text;box.append(small,strong);$('matchMetrics').appendChild(box);}
  function renderAnalysis() {
    $('matchResults').hidden=false;$('matchMetrics').replaceChildren();$('matchReasons').replaceChildren();$('matchVerification').textContent='';
    metric('Analysis status',analysis.status);
    metric('Accepted common frequencies',`${analysis.acceptedPoints||0} / ${analysis.commonPoints||0}`);
    if(analysis.model && !analysis.model.error) {
      const m=analysis.model;
      metric('Estimated motional resonance',`${fmt(m.fs,2)} Hz`);metric('Estimated C₀',`${fmt(m.c0*1e9)} nF`);
      metric('Motional resistance / Q',`${fmt(m.rm,1)} ohm / ${fmt(m.q,1)}`);metric('Complex BVD fit residual',`${fmt(m.residual*100,2)}%`);
      metric('Motional L / C',`${fmt(m.lm,4)} H / ${fmt(m.cm*1e12,2)} pF`);
      const ratio=2*Math.PI*m.fs*m.c0*m.rm;
      metric('Estimated C₀ current / motional current at fs',`${fmt(ratio*100,1)}%`);
      metric('Estimated terminal phase Vt − It at fs',`${fmt(-Math.atan(ratio)*180/Math.PI,2)}°`);
    }
    if(analysis.drift) metric('Repeated-capacitor change (maximum)',`${fmt(analysis.drift.maxCurrentPct,2)}% / ${fmt(analysis.drift.maxPhaseDeg,2)}°`);
    if(analysis.recommendation) {
      const r=analysis.recommendation;metric('Proposed C1 capacitor',`${fmt(r.capacitanceNf)} nF`);
      metric('Estimated real input resistance',`${fmt(r.inputResistanceOhm,1)} ohm`);
      metric('Series-L sensitivity span',`${fmt(analysis.sensitivityNf[0])}–${fmt(analysis.sensitivityNf[1])} nF`);
      metric('Predicted terminal voltage / source',`${fmt(r.terminalGain,2)} ×`);
      $('matchVerification').textContent='Install an available value near the estimate, enter its actual measured capacitance, then acquire and save a new sweep on the same grid. Verify newest independent trial compares its measured current against the previous prediction. No DPLL target is applied automatically.';
    }
    for(const reason of analysis.reasons) {const li=document.createElement('li');li.textContent=reason;$('matchReasons').appendChild(li);}
    if(!analysis.recommendation && analysis.solutions?.length) {
      const li=document.createElement('li');li.textContent=`Model solutions pending the checks above: ${analysis.solutions.map(s=>`${fmt(s.capacitanceNf)} nF at ${fmt(s.inputResistanceOhm,1)} ohm`).join('; ')}.`;$('matchReasons').appendChild(li);
    }
    $('matchReport').disabled=false;$('matchVerifyGrid').disabled=!analysis.recommendation;renderRuns();plot();
  }
  function plot() {
    if(typeof echarts==='undefined') return;
    chart=chart||echarts.init($('matchingChart'));
    const points=(analysis.points||[]).filter(p=>p.z.every(Number.isFinite)),model=analysis.model;
    const series=[{name:'Estimated Re(Z transducer)',type:'scatter',data:points.map(p=>[p.frequency,p.z[0]])},
      {name:'Estimated Im(Z transducer)',type:'scatter',data:points.map(p=>[p.frequency,p.z[1]])}];
    if(model && !model.error) for(const [index,name] of [[0,'BVD Re(Z)'],[1,'BVD Im(Z)']]) series.push({name,type:'line',showSymbol:false,lineStyle:{type:'dashed'},data:points.map(p=>[p.frequency,M.complex.inv(M.admittance(p.frequency,model))[index]])});
    chart.setOption({backgroundColor:'transparent',animation:false,textStyle:{color:'#cbd5e1'},legend:{type:'scroll',textStyle:{color:'#cbd5e1'}},
      tooltip:{trigger:'axis'},grid:{left:75,right:25,top:45,bottom:55},xAxis:{type:'value',scale:true,name:'Frequency (Hz)',nameLocation:'middle',nameGap:30},
      yAxis:{type:'value',scale:true,name:'Estimated impedance (ohm)',splitLine:{lineStyle:{color:'#223042'}}},series},true);
    chart.resize();
  }
  function download(name,text,type) {const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
  const handle=fn=>async event=>{try {await fn(event);}catch(e){status(e.message||String(e),'error');}};
  const cleanHistory=history=>Array.isArray(history)?history.filter(v=>v&&typeof v.runId==='string'&&typeof v.time==='string'&&Array.isArray(v.trainingIds)&&Number.isFinite(v.errorPct)).slice(-100):[];
  $('matchSave').addEventListener('click',handle(()=>{
    if(typeof getCapacitorMatchingSweep!=='function') throw Error('Reload the current DAQ application to enable sweep capture.');
    addRun(getCapacitorMatchingSweep());
  }));
  function calculate(trials,settings) {
    if(typeof Worker==='undefined') return Promise.resolve(M.analyze(trials,settings));
    return new Promise((resolve,reject)=>{
      const worker=new Worker('js/capacitor-matching-worker.js?v=20261125-1');
      const finish=(error,result)=>{clearTimeout(timeout);worker.terminate();error?reject(Error(error)):resolve(result);};
      const timeout=setTimeout(()=>finish('Model fitting timed out. Reduce the number of trial frequencies.'),30000);
      worker.onmessage=e=>finish(e.data.error,e.data.result);worker.onerror=()=>finish('Could not load the capacitor matching worker. Reload the DAQ application.');
      worker.postMessage({runs:trials,options:settings});
    });
  }
  $('matchAnalyze').addEventListener('click',handle(async()=>{
    $('matchAnalyze').disabled=true;status('Identifying impedance and fitting the motional model…');
    try {
      const startRevision=revision,settings=options(),result=await calculate(runs,settings);
      if(startRevision!==revision) throw Error('Session changed during fitting. Analyze the updated trials again.');
      analysis=result;analysisOptions=JSON.stringify(settings);renderAnalysis();
      status(analysis.recommendation?'Model-supported capacitor estimate ready. Validate with a new independent trial.':`Recommendation withheld: ${analysis.reasons.join(' ')}`,analysis.recommendation?'success':'error');
    } finally { $('matchAnalyze').disabled=false; }
  }));
  $('matchVerify').addEventListener('click',handle(()=>{
    if(JSON.stringify(options())!==analysisOptions) throw Error('Model settings changed. Analyze again before verification.');
    const candidate=runs.slice().reverse().find(r=>!analysis.trainingIds.includes(r.id));
    if(!candidate) throw Error('Save a new independent capacitor trial first.');
    if(verifications.some(v=>v.runId===candidate.id&&JSON.stringify(v.trainingIds)===JSON.stringify(analysis.trainingIds))) throw Error('This trial was already verified against this model. Save another acquisition to make a new verification.');
    const v=M.verify(candidate,analysis),{points,...record}=v;verifications.push(record);verifications=verifications.slice(-100);renderVerifications();
    const text=`Trial ${runs.indexOf(candidate)+1}, ${fmt(v.capacitanceNf)} nF: current prediction error ${fmt(v.errorPct,2)}%; maximum amplitude/phase error ${fmt(v.maxAmplitudeErrorPct,2)}% / ${fmt(v.maxPhaseErrorDeg,2)}°. Model-estimated input phase ${fmt(v.estimatedInputPhaseDeg,2)}°. ${v.matchingSupported?'Response agrees with the model and estimated matching is within 5°.':v.responseMatches?'Response agrees, but estimated input phase is outside 5°.':'Response differs from prediction; matching is not validated.'}`;
    $('matchVerification').textContent=text;status(text,v.matchingSupported?'success':'error');persist();
  }));
  function copyGrid() {
    if(typeof bodeState!=='undefined' && bodeState.running) throw Error('Wait for the active measurement to finish.');
    const a=value('matchGridStart'),b=value('matchGridStop'),n=value('matchGridCount'),step=(b-a)/(n-1);
    if(!Number.isFinite(step)||a<1000||b>100000||b<=a||!Number.isInteger(n)||n<9||n>201||step<0.5) throw Error('Use 9–201 points within 1–100 kHz, with at least 0.5 Hz spacing.');
    $('bodeStartFreqInput').value=String(a);$('bodeStopFreqInput').value=String(b);$('bodeStepFreqInput').value=step.toFixed(8);
    for(const id of ['bodeStartFreqInput','bodeStopFreqInput','bodeStepFreqInput']) $(id).dispatchEvent(new Event('input',{bubbles:true}));
    const onMs=Number($('bodePulseOnInput').value)||60;
    status(`Grid copied: ${n} points, ${fmt(a,2)}–${fmt(b,2)} Hz, ${fmt(step,4)} Hz step; configured nominal ON ${fmt(n*onMs/1000,2)} s per trial. No measurement started. Keep the original grid for identification trials.`);
  }
  $('matchGrid').addEventListener('click',handle(copyGrid));
  $('matchVerifyGrid').addEventListener('click',handle(()=>{
    if(!analysis?.recommendation)throw Error('Analyze the identification trials first.');
    const points=analysis.points.filter(p=>p.quality),fs=analysis.model.fs;
    let center=0;points.forEach((p,i)=>{if(Math.abs(p.frequency-fs)<Math.abs(points[center].frequency-fs))center=i;});
    const first=Math.max(0,Math.min(points.length-9,center-4)),chosen=points.slice(first,first+9);
    const step=(chosen[8].frequency-chosen[0].frequency)/8;
    if(chosen.some((p,i)=>Math.abs(p.frequency-(chosen[0].frequency+i*step))>0.005))throw Error('The original data grid is not uniform near resonance. Use the original shared grid for verification.');
    $('matchGridStart').value=String(chosen[0].frequency);$('matchGridStop').value=String(chosen[8].frequency);$('matchGridCount').value='9';copyGrid();
  }));
  $('matchExport').addEventListener('click',handle(()=>download(`capacitor_matching_${stamp()}.json`,JSON.stringify({version:2,exportedAt:new Date().toISOString(),runs,settings:settings(),analysis,verifications},null,2),'application/json')));
  function checkSession(s) {
    if(s?.version!==2||!Array.isArray(s.runs)||s.runs.length>20) throw Error('Legacy session cannot be used automatically: confirm each trial\'s actual C1 and re-import its CSV under the differential-CT model.');
    const ids=new Set();for(const r of s.runs) {
      if(!r||r.modelVersion!==2||typeof r.id!=='string'||!r.id||ids.has(r.id)||!Number.isFinite(r.capacitanceNf)||r.capacitanceNf<0||r.capacitanceNf>1e6||!Number.isFinite(r.ctCompensationNf)||r.ctCompensationNf<0||r.ctCompensationNf>1e6||typeof r.condition!=='string'||typeof r.signature!=='string'||!Array.isArray(r.points)||r.points.length>5000) throw Error('Invalid or duplicate C1/C2 trial in session.');
      ids.add(r.id);for(const p of r.points) if(!p||typeof p.valid!=='boolean'||!['target','currentMa','phaseDeg'].every(k=>Number.isFinite(p[k]))) throw Error('Invalid trial point in session.');
    }
    return s;
  }
  $('matchImport').addEventListener('change',handle(async event=>{
    const file=event.target.files?.[0];event.target.value='';if(!file)return;if(file.size>50e6)throw Error('Session file exceeds 50 MB.');
    const s=checkSession(JSON.parse(await file.text()));
    // Merge rather than silently overwriting measurements from this browser.
    const merged=[...runs,...s.runs.filter(r=>!runs.some(old=>old.id===r.id))];if(merged.length>20)throw Error('Merged session exceeds 20 trials. Export and clear this session first.');
    const wasEmpty=runs.length===0;runs=merged;if(wasEmpty)loadSettings(s.settings);
    const history=cleanHistory(s.verifications);
    for(const v of history) if(v&&typeof v.runId==='string'&&typeof v.time==='string'&&Array.isArray(v.trainingIds)&&Number.isFinite(v.errorPct)&&!verifications.some(old=>old.runId===v.runId&&old.time===v.time)) verifications.push(v);
    verifications=verifications.slice(-100);invalidate();renderRuns();persist();status('Session imported. Review setup values and analyze again; imported recommendations are not trusted automatically.');
  }));
  $('matchCsv').addEventListener('change',handle(async event=>{
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    if(file.size>5e6)throw Error('CSV exceeds 5 MB.');
    const text=await file.text(),embeddedLine=text.split(/\r?\n/).find(s=>s.startsWith('# Capacitor identification metadata: '));
    const issueLine=text.split(/\r?\n/).find(s=>s.startsWith('# Capacitor identification issue: '));
    if(issueLine && JSON.parse(issueLine.slice('# Capacitor identification issue: '.length))) throw Error('This CSV records an acquisition calibration change and cannot be used for identification.');
    const embedded=embeddedLine?JSON.parse(embeddedLine.slice('# Capacitor identification metadata: '.length)):null;
    if(embedded?.modelVersion===2) {addRun({...embedded,points:M.parseCsv(text)});return;}
    if(!$('matchCsvConfirmed').checked)throw Error('Confirm imported CSV phase convention and shared acquisition settings first.');
    const meta=acquisitionMetadata();if(!meta)throw Error('Enter the actual external capacitor and the measurement condition before importing.');
    const bytes=new TextEncoder().encode(text);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    const comments=text.split(/\r?\n/).filter(s=>/^# (Reference RC|Generator Source|Pulse ON Duration|Firmware|Phase Source)/.test(s));
    addRun({...meta,id:`csv:${digest}`,savedAt:new Date().toISOString(),phaseSource:1,signature:`csv-operator-confirmed:${comments.join('|')}`,
      acquisition:{importedFile:file.name,operatorConfirmed:true,comments},points:M.parseCsv(text)});
  }));
  $('matchReport').addEventListener('click',handle(()=>{
    if(!analysis)throw Error('Analyze the session first.');
    const comments=[`# Capacitor matching analysis ${new Date().toISOString()}`,`# Status: ${analysis.status}`,`# Options: ${JSON.stringify(analysis.options)}`,
      `# Training IDs: ${JSON.stringify(analysis.trainingIds)}`,`# Model: ${JSON.stringify(analysis.model||null)}`,`# Recommendation: ${JSON.stringify(analysis.recommendation)}`,
      `# Series L sensitivity nF (not confidence interval): ${JSON.stringify(analysis.sensitivityNf)}`,`# Reasons: ${JSON.stringify(analysis.reasons)}`,`# Verification: ${JSON.stringify(verifications)}`];
    const rows=['Frequency_Hz,Estimated_Z_Real_Ohm,Estimated_Z_Imag_Ohm,BVD_Z_Real_Ohm,BVD_Z_Imag_Ohm,Accepted,Affine_Error_pct,Capacitor_Contrast_pct,Condition_Ratio'];
    for(const p of analysis.points){const z=analysis.model&&!analysis.model.error?M.complex.inv(M.admittance(p.frequency,analysis.model)):[];rows.push([p.frequency,...p.z,z[0]??'',z[1]??'',p.quality?1:0,p.affineErrorPct,p.contrastPct,p.condition].join(','));}
    download(`capacitor_matching_analysis_${stamp()}.csv`,[...comments,...rows].join('\r\n'),'text/csv;charset=utf-8');
  }));
  $('matchClear').addEventListener('click',handle(()=>{runs=[];verifications=[];invalidate();renderRuns();persist();status('Capacitor session cleared. Phase/fine sweep plots are unchanged.');}));
  for(const id of settingIds) {
    $(id).addEventListener('input',persist);
    $(id).addEventListener('change',()=>{
      // Installed C and condition can change for the next independent verification.
      if(!['matchCapNf','matchCondition','matchGridStart','matchGridStop','matchGridCount'].includes(id)) invalidate();persist();
    });
  }
  try {const saved=localStorage.getItem(key);if(saved){const s=checkSession(JSON.parse(saved));runs=s.runs;loadSettings(s.settings);verifications=cleanHistory(s.verifications);}
    else if(localStorage.getItem('dpll.capacitorMatching.v1')) status('Earlier advisor data is preserved but uses the old CT model. Confirm each actual C1 and re-import its phase CSV; C2 stays fixed.','error');
  }catch(_){status('Saved capacitor session could not be loaded. Import a previously exported JSON session.','error');}
  renderRuns();
  globalThis.addEventListener?.('resize',()=>chart?.resize());
})();

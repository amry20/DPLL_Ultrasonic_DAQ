/* Current-only, multi-capacitor identification. No device commands.
 * Actual topology: E -> Zs -> (C1 || C2 || piezo). CT has opposing
 * equal-turn primaries in the piezo and fixed C2 returns. Thus
 * I_CT = E*(Ypiezo-j*w*C2)/(1+Zs*(Ypiezo+j*w*(C1+C2))).
 * For varying C1, 1/I_CT=a+b*C1. With D=Ypiezo-j*w*C2,
 * a/b=1/(j*w*Zs)+D/(j*w)+2*C2, so
 * Ypiezo=j*w*(a/b-C2-1/(j*w*Zs)).
 * The source and CT transfer must be common across capacitor trials at each
 * frequency. Drift and affine residual checks do not prove this assumption;
 * an independent prediction check is needed on the actual power stage.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CapacitorMatching = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const mul = (a, b) => [a[0]*b[0] - a[1]*b[1], a[0]*b[1] + a[1]*b[0]];
  const scale = (a, s) => [a[0]*s, a[1]*s];
  const norm = a => Math.hypot(a[0], a[1]);
  const div = (a, b) => { const d = b[0]**2 + b[1]**2; return [(a[0]*b[0] + a[1]*b[1])/d, (a[1]*b[0] - a[0]*b[1])/d]; };
  const inv = a => div([1, 0], a);
  const median = a => { const b = a.slice().sort((x,y) => x-y); return b.length % 2 ? b[b.length >> 1] : (b[b.length/2-1]+b[b.length/2])/2; };
  const wrap = x => ((x + 180) % 360 + 360) % 360 - 180;
  const finite = a => a.every(Number.isFinite);
  const phasor = p => scale([Math.cos(-p.phaseDeg*Math.PI/180), Math.sin(-p.phaseDeg*Math.PI/180)], p.currentMa/1000);
  function solve(a, b) {
    const n = b.length, m = a.map((r,i) => [...r, b[i]]);
    for (let k=0; k<n; k++) {
      let pivot=k; for(let i=k+1;i<n;i++) if(Math.abs(m[i][k])>Math.abs(m[pivot][k])) pivot=i;
      [m[k], m[pivot]] = [m[pivot], m[k]];
      if(Math.abs(m[k][k])<1e-24) return null;
      const d=m[k][k]; for(let j=k;j<=n;j++) m[k][j]/=d;
      for(let i=0;i<n;i++) if(i!==k) { const f=m[i][k]; for(let j=k;j<=n;j++) m[i][j]-=f*m[k][j]; }
    }
    return m.map(r=>r[n]);
  }
  function admittance(f, model) {
    const x = model.rm * model.q * (f/model.fs - model.fs/f);
    return add(inv([model.rm, x]), [0, 2*Math.PI*f*model.c0]);
  }
  function decoded(p) { return { fs: Math.exp(p[0]), rm: Math.exp(p[1]), q: Math.exp(p[2]), c0: Math.exp(p[3]) }; }
  // Four positive BVD parameters. Multi-start damped least squares in log space.
  function fitBvd(points) {
    const ys=points.map(p=>inv(p.z)), g=ys.map(y=>y[0]);
    let peak=0; for(let i=1;i<g.length;i++) if(g[i]>g[peak]) peak=i;
    if(peak<2 || peak>g.length-3 || g[peak]<=0) return { error:'Conductance peak is not bracketed. Extend the measured band on both sides.' };
    const fs0=points[peak].frequency, rm0=1/g[peak];
    let left=peak, right=peak;
    while(left>0 && g[left]>g[peak]/2) left--;
    while(right<g.length-1 && g[right]>g[peak]/2) right++;
    if(g[left]>g[peak]*0.6 || g[right]>g[peak]*0.6) return { error:'Measured band does not cover the conductance shoulders. Extend it before fitting.' };
    if(right-left<3) return { error:'Conductance peak is undersampled. Add shared frequencies near the peak.' };
    const q0=Math.max(2, fs0/(points[right].frequency-points[left].frequency));
    const c00=Math.max(1e-12, median(ys.map((y,i)=>y[1]/(2*Math.PI*points[i].frequency)).filter(x=>x>0)) || 1e-9);
    const yScale=Math.sqrt(ys.reduce((s,y)=>s+norm(y)**2,0)/ys.length);
    const residual=p=>points.flatMap((pt,i)=>scale(sub(admittance(pt.frequency,decoded(p)),ys[i]),1/yScale));
    const cost=r=>r.reduce((s,x)=>s+x*x,0);
    const minF=points[0].frequency, maxF=points[points.length-1].frequency;
    const bound=p=>[Math.log(Math.max(minF,Math.min(maxF,Math.exp(p[0])))),
      Math.max(Math.log(0.01),Math.min(Math.log(1e9),p[1])), Math.max(Math.log(0.5),Math.min(Math.log(1e6),p[2])),
      Math.max(Math.log(1e-14),Math.min(Math.log(1e-3),p[3]))];
    let best=null;
    for(const qFactor of [0.5,1,2]) for(const cFactor of [0.2,1,5]) {
      let p=[fs0,rm0,q0*qFactor,c00*cFactor].map(Math.log), r=residual(p), score=cost(r), lambda=0.01;
      for(let iter=0;iter<90;iter++) {
        const h=1e-6, jac=p.map((_,j)=>{const t=p.slice(); t[j]+=h; const rr=residual(t); return rr.map((v,i)=>(v-r[i])/h);});
        const a=Array.from({length:4},()=>Array(4).fill(0)), b=Array(4).fill(0);
        for(let j=0;j<4;j++) { b[j]=-jac[j].reduce((s,v,i)=>s+v*r[i],0); for(let k=0;k<4;k++) a[j][k]=jac[j].reduce((s,v,i)=>s+v*jac[k][i],0); }
        for(let j=0;j<4;j++) a[j][j]+=lambda*Math.max(a[j][j],1e-10);
        const delta=solve(a,b); if(!delta) break;
        const next=bound(p.map((v,j)=>v+Math.max(-0.7,Math.min(0.7,delta[j]))));
        const rr=residual(next), ss=cost(rr);
        if(ss<score) { const improvement=score-ss; p=next; r=rr; score=ss; lambda=Math.max(1e-8,lambda/3); if(improvement<1e-13) break; }
        else { lambda*=10; if(lambda>1e12) break; }
      }
      if(!best || score<best.score) best={...decoded(p),score,residual:Math.sqrt(score/(2*points.length))};
    }
    best.lm=best.rm*best.q/(2*Math.PI*best.fs);
    best.cm=1/(2*Math.PI*best.fs*best.rm*best.q);
    best.predicted=points.map(p=>({frequency:p.frequency, y:admittance(p.frequency,best)}));
    return best;
  }
  function normalizedRun(run) {
    if(run?.modelVersion!==2) throw Error('Trial uses the earlier CT model. Confirm the actual C1 and import its CSV as a new differential-CT trial.');
    if(!Number.isFinite(run.ctCompensationNf) || run.ctCompensationNf<0 || run.ctCompensationNf>1e6) throw Error('Every trial needs the fixed C2 value recorded at sweep start.');
    if(!run || !Number.isFinite(run.capacitanceNf) || run.capacitanceNf<0 || run.capacitanceNf>1e6) throw Error('Every run needs its measured, nonnegative capacitor value in nF.');
    if(!Array.isArray(run.points) || run.points.length>5000) throw Error('Invalid run point list (maximum 5000).');
    const map=new Map();
    for(const p of run.points) {
      if(!p.valid || (p.pointRole && p.pointRole!==1)) continue;
      if(!finite([p.target,p.currentMa,p.phaseDeg]) || p.target<1000 || p.target>100000 || p.currentMa<=0 || Math.abs(p.phaseDeg)>180) continue;
      // No interpolation across steep resonances. Match actual command grids to 0.01 Hz.
      const key=p.target.toFixed(2);
      if(map.has(key)) throw Error('Use uniform phase sweeps: repeated frequencies inside one run are not independent capacitor trials.');
      map.set(key,{...p,frequency:p.target,current:phasor(p)});
    }
    return {...run,map};
  }
  function recoverAt(rows, frequency, options, lFactor=1) {
    const w=2*Math.PI*frequency, jw=[0,w], c2=options.ctCompensationNf*1e-9,
      zs=[options.seriesResistanceOhm,w*options.seriesInductanceMh*1e-3*lFactor];
    const xs=rows.map(r=>r.capacitanceNf), mean=xs.reduce((a,b)=>a+b,0)/xs.length, span=Math.max(...xs)-Math.min(...xs);
    if(span<=0) return null;
    const x=xs.map(c=>(c-mean)/span), q=rows.map(r=>inv(r.point.current));
    const a0=scale(q.reduce(add,[0,0]),1/q.length), sxx=x.reduce((s,v)=>s+v*v,0);
    const slope=scale(q.reduce((s,v,i)=>add(s,scale(v,x[i])),[0,0]),1/sxx);
    const b=scale(slope,1/(span*1e-9)), a=sub(a0,scale(b,mean*1e-9));
    const ratio=div(a,b), term=sub(sub(ratio,[c2,0]),inv(mul(jw,zs)));
    const y=mul(jw,term), z=inv(y);
    const denScale=norm(ratio)+c2+norm(inv(mul(jw,zs)));
    const error=Math.sqrt(q.reduce((s,v,i)=>s+norm(sub(v,add(a0,scale(slope,x[i]))))**2,0)/q.length)/norm(a0);
    const contrast=norm(slope)*Math.sqrt(sxx/q.length)/norm(a0);
    const condition=norm(term)/denScale;
    const source=div(mul(jw,zs),mul(b,sub(y,mul(jw,[c2,0]))));
    const quality=finite(z) && finite(source) && z[0]>0 && condition>0.02 && contrast>Math.max(0.01,5*options.currentNoisePct/100) && error<options.maxAffineErrorPct/100;
    return {frequency,z,source,affineErrorPct:error*100,contrastPct:contrast*100,condition,quality};
  }
  function capacitorSolutions(model, options) {
    const w=2*Math.PI*model.fs, xl=w*options.seriesInductanceMh*1e-3;
    const yt=admittance(model.fs,model), g=yt[0], disc=1-4*(xl*g)**2;
    if(disc<0) return [];
    // Stable expression for the small root, plus the second L-match solution.
    const large=(1+Math.sqrt(disc))/(2*xl), small=g*g/large;
    const values=[small,large].map((b,branch)=>({capacitanceNf:(b-yt[1])/w*1e9-options.ctCompensationNf,branch}))
      .filter(s=>s.capacitanceNf>=options.minCapacitanceNf && s.capacitanceNf<=options.maxCapacitanceNf);
    return values.filter((s,i)=>i===0 || Math.abs(s.capacitanceNf-values[0].capacitanceNf)>1e-6).map(({capacitanceNf:c,branch})=>{
      const yp=add(yt,[0,w*(c+options.ctCompensationNf)*1e-9]), zp=inv(yp), zs=[options.seriesResistanceOhm,xl], zin=add(zs,zp);
      return {capacitanceNf:c,branch,inputResistanceOhm:zin[0],inputPhaseDeg:Math.atan2(zin[1],zin[0])*180/Math.PI,
        terminalGain:norm(div(zp,zin)),inputCurrentPerVolt:1/norm(zin)};
    }).sort((a,b)=>Number.isFinite(options.targetResistanceOhm)
      ? Math.abs(a.inputResistanceOhm-options.targetResistanceOhm)-Math.abs(b.inputResistanceOhm-options.targetResistanceOhm) : a.capacitanceNf-b.capacitanceNf);
  }
  function analyze(inputRuns, inputOptions) {
    const options={seriesInductanceMh:2,seriesResistanceOhm:0,ctCompensationNf:NaN,seriesTolerancePct:5,currentNoisePct:0.5,
      maxAffineErrorPct:2,maxBvdErrorPct:8,maxDriftCurrentPct:2,maxDriftPhaseDeg:1,
      minCapacitanceNf:0,maxCapacitanceNf:100,maxInputPhaseDeg:5,calibrationConfirmed:false,...inputOptions};
    const reasons=[], result={status:'Insufficient data',reasons,recommendation:null,points:[],options};
    if(!finite([options.seriesInductanceMh,options.seriesResistanceOhm,options.ctCompensationNf,options.seriesTolerancePct,options.currentNoisePct,
      options.minCapacitanceNf,options.maxCapacitanceNf,options.maxAffineErrorPct,options.maxBvdErrorPct,options.maxDriftCurrentPct,options.maxDriftPhaseDeg,options.maxInputPhaseDeg]) ||
      options.seriesInductanceMh<=0 || options.seriesResistanceOhm<0 || options.ctCompensationNf<0 || options.ctCompensationNf>1e6 || options.seriesTolerancePct<=0 || options.seriesTolerancePct>25 || options.currentNoisePct<=0 ||
      options.maxAffineErrorPct<=0 || options.maxBvdErrorPct<=0 || options.maxDriftCurrentPct<=0 || options.maxDriftPhaseDeg<=0 || options.maxInputPhaseDeg<=0 || options.maxInputPhaseDeg>=90 ||
      options.minCapacitanceNf<0 || options.maxCapacitanceNf<=options.minCapacitanceNf || options.maxCapacitanceNf>1e6 ||
      (options.targetResistanceOhm!=null && (!Number.isFinite(options.targetResistanceOhm) || options.targetResistanceOhm<=0))) throw Error('Enter fixed C2 and check the series model, nonzero tolerance/noise, and C1 search range.');
    if(!Array.isArray(inputRuns) || inputRuns.length>20) throw Error('Use at most 20 capacitor trials per session.');
    const runs=inputRuns.map(normalizedRun);
    if(runs.some(r=>Math.abs(r.ctCompensationNf-options.ctCompensationNf)>1e-6)) {
      reasons.push('Fixed C2 differs between trials or from the analysis setting. Use a single measured C2 for the complete session.');
      return result;
    }
    if(runs.some(r=>typeof r.id!=='string'||!r.id) || new Set(runs.map(r=>r.id)).size!==runs.length) throw Error('Each trial must have a distinct acquisition ID. Saving the same sweep twice is not a drift check.');
    if(runs.length<3 || new Set(runs.map(r=>r.capacitanceNf)).size<3) { reasons.push('Record at least three different known capacitor values.'); return result; }
    if(runs.some(r=>!r.condition?.trim()) || new Set(runs.map(r=>r.condition)).size!==1) { reasons.push('All runs need the same documented drive, vial, liquid and temperature condition.'); return result; }
    if(runs.some(r=>!r.signature) || new Set(runs.map(r=>r.signature)).size!==1) { reasons.push('Acquisition settings differ or are missing. Use the same generator, phase calibration, pulse and gap settings.'); return result; }
    if(runs.some(r=>r.phaseSource!==1)) { reasons.push('Identification requires Goertzel fundamental phase, with PWM-minus-current sign.'); return result; }
    result.condition=runs[0].condition; result.signature=runs[0].signature; result.trainingIds=runs.map(r=>r.id);
    if(!options.calibrationConfirmed) reasons.push('Series L/R model is not marked calibrated; nominal-model preview only.');
    const common=[...runs[0].map.keys()].filter(key=>runs.every(r=>r.map.has(key))).sort((a,b)=>Number(a)-Number(b));
    if(common.length<9) { reasons.push('Need at least nine common valid frequencies. Use an identical uniform grid for every capacitor.'); return result; }
    const groups=new Map();
    for(const run of runs) { const g=groups.get(run.capacitanceNf)||[]; g.push(run); groups.set(run.capacitanceNf,g); }
    let repeatPairs=0, maxAmp=0,maxPhase=0;
    for(const group of groups.values()) for(let i=1;i<group.length;i++) {
      repeatPairs++;
      for(const key of common) {
        const a=group[0].map.get(key), b=group[i].map.get(key);
        maxAmp=Math.max(maxAmp,Math.abs(b.currentMa/a.currentMa-1)*100);
        maxPhase=Math.max(maxPhase,Math.abs(wrap(b.phaseDeg-a.phaseDeg)));
      }
    }
    const firstCap=runs[0].capacitanceNf;
    const closingIndex=runs.reduce((last,r,i)=>r.capacitanceNf===firstCap?i:last,0);
    const repeatCoversAll=closingIndex>0 && new Set(runs.slice(0,closingIndex+1).map(r=>r.capacitanceNf)).size===groups.size;
    result.drift={repeatPairs,repeatCoversAll,maxCurrentPct:maxAmp,maxPhaseDeg:maxPhase};
    if(!repeatPairs || !repeatCoversAll) reasons.push('Repeat the first capacitor after the other trials to check between-run drift.');
    else if(maxAmp>options.maxDriftCurrentPct || maxPhase>options.maxDriftPhaseDeg) reasons.push('Repeated-capacitor measurements changed beyond the drift tolerance. Do not combine these runs.');
    const rowsFor=key=>[...groups].map(([capacitanceNf,group])=>({capacitanceNf,point:{current:scale(group.reduce((s,r)=>add(s,r.map.get(key).current),[0,0]),1/group.length)}}));
    const raw=common.map(key=>recoverAt(rowsFor(key),Number(key),options));
    const good=raw.filter(p=>p?.quality);
    result.points=raw.filter(Boolean); result.acceptedPoints=good.length; result.commonPoints=common.length;
    if(good.length<9 || good.length<common.length*0.8) { reasons.push('Capacitor contrast, linearity, conditioning or positive resistance failed at too many frequencies. Increase informative capacitor spacing or check the source/series model.'); return result; }
    // Keep gaps explicit: fitting across a rejected point near the peak is unsafe.
    if(good.length!==common.length) reasons.push('Some common frequencies failed identification quality checks. Repeat or improve the data before recommending a capacitor.');
    const model=fitBvd(good); result.model=model;
    if(model.error) { reasons.push(model.error); return result; }
    if(model.residual*100>options.maxBvdErrorPct) reasons.push('Single-mode BVD fit does not explain the measured complex impedance within tolerance.');
    const solutions=capacitorSolutions(model,options); result.solutions=solutions;
    if(!solutions.length) reasons.push('No phase-zero matching solution at the fitted motional frequency within the capacitor range for this fixed inductance.');
    if(solutions.length>1 && !Number.isFinite(options.targetResistanceOhm)) reasons.push('Two matching solutions exist. Set the desired real input resistance to select a branch.');
    const sensitivity=[];
    if(solutions.length && (solutions.length===1 || Number.isFinite(options.targetResistanceOhm))) {
      for(const factor of [1-options.seriesTolerancePct/100,1+options.seriesTolerancePct/100]) {
        const perturbed=common.map(key=>recoverAt(rowsFor(key),Number(key),options,factor)).filter(p=>p?.quality);
        if(perturbed.length!==common.length) break;
        const m=fitBvd(perturbed); if(m.error || m.residual*100>options.maxBvdErrorPct) break;
        const candidates=capacitorSolutions(m,{...options,seriesInductanceMh:options.seriesInductanceMh*factor});
        const sameBranch=candidates.find(c=>c.branch===solutions[0].branch);
        if(!sameBranch || (candidates.length>1 && !Number.isFinite(options.targetResistanceOhm))) break;
        sensitivity.push(sameBranch.capacitanceNf);
      }
      if(sensitivity.length!==2) reasons.push('Matching solution is not stable across the declared series-inductance tolerance.');
    }
    result.sensitivityNf=sensitivity.length===2 ? [Math.min(solutions[0].capacitanceNf,...sensitivity),Math.max(solutions[0].capacitanceNf,...sensitivity)] : null;
    result.status=reasons.length?'Review required':'Model-supported estimate';
    if(!reasons.length) result.recommendation=solutions[0];
    return result;
  }
  // Used to verify a newly installed capacitor against a previous identification.
  // A shared complex gain accounts for unknown source level and PWM-to-source phase.
  function verify(run, analysis) {
    if(!analysis?.recommendation || !analysis.model || analysis.model.error) throw Error('A supported analysis is required before verification.');
    const r=normalizedRun(run), o=analysis.options, pairs=[];
    if(Math.abs(r.ctCompensationNf-o.ctCompensationNf)>1e-6) throw Error('Verification C2 differs from identification. Keep C2 fixed.');
    if(!r.id || analysis.trainingIds.includes(r.id)) throw Error('Record a new independent trial after installing the chosen capacitor.');
    if(r.condition!==analysis.condition || r.signature!==analysis.signature || r.phaseSource!==1) throw Error('Verification conditions or acquisition calibration differ from identification.');
    for(const pt of analysis.points.filter(p=>p.quality)) {
      const p=r.map.get(pt.frequency.toFixed(2)); if(!p) continue;
      const w=2*Math.PI*pt.frequency, yt=admittance(pt.frequency,analysis.model), zs=[o.seriesResistanceOhm,w*o.seriesInductanceMh*1e-3];
      const h=div(sub(yt,[0,w*o.ctCompensationNf*1e-9]),add([1,0],mul(zs,add(yt,[0,w*(r.capacitanceNf+o.ctCompensationNf)*1e-9]))));
      const predicted=mul(pt.source,h);
      pairs.push({frequency:pt.frequency,predicted,current:p.current,
        amplitudeErrorPct:Math.abs(norm(p.current)/norm(predicted)-1)*100,
        phaseErrorDeg:Math.abs(wrap((Math.atan2(p.current[1],p.current[0])-Math.atan2(predicted[1],predicted[0]))*180/Math.PI))});
    }
    if(pairs.length<9) throw Error('Verification needs at least nine frequencies shared with the identification.');
    const fs=analysis.model.fs, halfWidth=fs/(2*analysis.model.q);
    if(!pairs.some(p=>p.frequency<fs) || !pairs.some(p=>p.frequency>fs) || pairs.filter(p=>Math.abs(p.frequency-fs)<=halfWidth).length<3)
      throw Error('Verification must bracket the fitted resonance and include at least three points inside its conductance half-power bandwidth.');
    const errorPct=100*Math.sqrt(pairs.reduce((s,p)=>s+norm(sub(p.current,p.predicted))**2,0)/pairs.reduce((s,p)=>s+norm(p.predicted)**2,0));
    const maxAmplitudeErrorPct=Math.max(...pairs.map(p=>p.amplitudeErrorPct)), maxPhaseErrorDeg=Math.max(...pairs.map(p=>p.phaseErrorDeg));
    const w=2*Math.PI*analysis.model.fs, yp=add(admittance(analysis.model.fs,analysis.model),[0,w*(r.capacitanceNf+o.ctCompensationNf)*1e-9]);
    const zin=add([o.seriesResistanceOhm,w*o.seriesInductanceMh*1e-3],inv(yp));
    const estimatedInputPhaseDeg=Math.atan2(zin[1],zin[0])*180/Math.PI;
    const responseMatches=errorPct<=o.maxAffineErrorPct && maxAmplitudeErrorPct<=o.maxDriftCurrentPct && maxPhaseErrorDeg<=o.maxDriftPhaseDeg;
    return {runId:r.id,time:new Date().toISOString(),capacitanceNf:r.capacitanceNf,trainingIds:analysis.trainingIds.slice(),
      model:{fs:analysis.model.fs,rm:analysis.model.rm,q:analysis.model.q,c0:analysis.model.c0},options:{...o},
      points:pairs,errorPct,maxAmplitudeErrorPct,maxPhaseErrorDeg,
      estimatedInputPhaseDeg,responseMatches,matchingSupported:responseMatches && Math.abs(estimatedInputPhaseDeg)<=o.maxInputPhaseDeg};
  }
  function parseCsv(text) {
    const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(s=>s.trim()&&!s.startsWith('#'));
    const cells=s=>{const a=[];let v='',q=false;for(let i=0;i<s.length;i++){if(s[i]==='"'){if(q&&s[i+1]==='"'){v+='"';i++;}else q=!q;}else if(s[i]===','&&!q){a.push(v);v='';}else v+=s[i];}if(q)throw Error('Invalid CSV quoting.');a.push(v);return a;};
    if(lines.length<2 || lines.length>5001) throw Error('CSV must contain 1–5000 data rows.');
    const head=cells(lines[0]), index=name=>{const i=head.indexOf(name);if(i<0)throw Error(`CSV column missing: ${name}`);return i;};
    const fi=index('Target_Frequency_Hz'), ci=index('Current_Peak_mA'), pi=index('Phase_Degrees'), vi=index('Valid');
    const numeric=(a,i)=>a[i]?.trim()!=='' ? Number(a[i]) : NaN;
    return lines.slice(1).map(line=>{const a=cells(line);return {target:numeric(a,fi),currentMa:numeric(a,ci),phaseDeg:numeric(a,pi),valid:a[vi]==='1'};});
  }
  return {analyze,fitBvd,admittance,capacitorSolutions,parseCsv,verify,complex:{add,sub,mul,div,inv,norm,scale},phasor};
});

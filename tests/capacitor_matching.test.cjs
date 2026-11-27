'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../wwwroot/js/capacitor-matching.js');
const {add,mul,div,norm,scale}=M.complex;
const model={fs:33500,rm:1200,q:100,c0:3e-9};
const options={seriesInductanceMh:2,seriesResistanceOhm:12,ctCompensationNf:1.33,seriesTolerancePct:2,
  currentNoisePct:0.1,calibrationConfirmed:true,targetResistanceOhm:300};
function run(cap,id,changes={},plant=model) {
  const points=Array.from({length:41},(_,i)=>{
    const f=32500+i*50,w=2*Math.PI*f,yt=M.admittance(f,plant),zs=[12,w*.002];
    const drive=[70+0.01*(f-33500),-20]; // Frequency-dependent source, unknown to estimator.
    const current=div(mul(drive,add(yt,[0,-w*options.ctCompensationNf*1e-9])),add([1,0],mul(zs,add(yt,[0,w*(cap+options.ctCompensationNf)*1e-9]))));
    return {target:f,currentMa:1000*norm(current),phaseDeg:-Math.atan2(current[1],current[0])*180/Math.PI,valid:true};
  });
  return {id,modelVersion:2,capacitanceNf:cap,ctCompensationNf:options.ctCompensationNf,condition:'24V, fixed vial/load, cool',signature:'same acquisition',phaseSource:1,points,...changes};
}
const trials=()=>[run(0,'a'),run(2,'b'),run(5,'c'),run(0,'repeat-a')];
test('recovers complex piezo impedance and BVD despite unknown source amplitude/phase',()=>{
  const r=M.analyze(trials(),options);
  assert.deepEqual(r.reasons,[]);
  assert.equal(r.acceptedPoints,41);
  assert.ok(Math.abs(r.model.fs-model.fs)<0.05);
  assert.ok(Math.abs(r.model.rm/model.rm-1)<0.001);
  assert.ok(Math.abs(r.model.q/model.q-1)<0.001);
  assert.ok(Math.abs(r.model.c0/model.c0-1)<0.001);
  assert.ok(r.recommendation && r.sensitivityNf.length===2);
  assert.ok(Math.abs(r.recommendation.inputPhaseDeg)<1e-6);
});
test('requires fixed C2 and explicit differential CT trial metadata',()=>{
  assert.throws(()=>M.analyze(trials(),{...options,ctCompensationNf:undefined}),/fixed C2/);
  const legacy=trials();delete legacy[0].modelVersion;
  assert.throws(()=>M.analyze(legacy,options),/earlier CT model/);
  const changedC2=trials();changedC2[1].ctCompensationNf=1.5;
  assert.match(M.analyze(changedC2,options).reasons.join(),/Fixed C2 differs/);
});
test('recommendation predicts a new independent capacitor trial',()=>{
  const a=M.analyze(trials(),options), v=M.verify(run(a.recommendation.capacitanceNf,'verify'),a);
  assert.ok(v.matchingSupported && v.errorPct<0.01);
  assert.throws(()=>M.verify(trials()[0],a),/independent/);
  const bad=run(a.recommendation.capacitanceNf,'drift'); bad.points.forEach(p=>p.phaseDeg+=3);
  assert.equal(M.verify(bad,a).matchingSupported,false);
});
test('requires three capacitor values, an independent repeat and calibrated series path',()=>{
  assert.equal(M.analyze(trials().slice(0,2),options).recommendation,null);
  const noRepeat=M.analyze(trials().slice(0,3),options);
  assert.equal(noRepeat.recommendation,null); assert.match(noRepeat.reasons.join(),/Repeat the first/);
  assert.equal(M.analyze(trials(),{...options,calibrationConfirmed:false}).recommendation,null);
  assert.equal(M.analyze([run(0,'a'),run(0,'repeat'),run(2,'b'),run(5,'c')],options).recommendation,null);
  assert.throws(()=>M.analyze([...trials(),run(0,'a')],options),/distinct acquisition/);
});

test('accepts small measurement noise but rejects out-of-band verification and changed source',()=>{
  const data=trials();
  data.forEach((r,k)=>r.points.forEach((p,i)=>{p.currentMa*=1+0.0002*Math.sin(i*2.7+k);p.phaseDeg+=0.01*Math.cos(i*1.7+k);}));
  const a=M.analyze(data,options);
  assert.ok(a.recommendation);
  assert.ok(Math.abs(a.model.fs-model.fs)<1);
  const v=run(a.recommendation.capacitanceNf,'verify');
  v.points=v.points.slice(0,9);assert.throws(()=>M.verify(v,a),/bracket/);
  const changed=run(a.recommendation.capacitanceNf,'changed');changed.points.forEach(p=>p.currentMa*=1.1);
  assert.equal(M.verify(changed,a).responseMatches,false);
});
test('rejects drift, acquisition changes, reversed phase source and mismatched conditions',()=>{
  const a=trials(); a[3].points.forEach(p=>p.currentMa*=1.05);
  assert.match(M.analyze(a,options).reasons.join(),/drift tolerance/);
  const b=trials(); b[1].signature='changed'; assert.equal(M.analyze(b,options).model,undefined);
  const c=trials(); c[1].phaseSource=0; assert.equal(M.analyze(c,options).model,undefined);
  const d=trials(); d[1].condition='warm vial'; assert.equal(M.analyze(d,options).model,undefined);
});
test('rejects weak capacitor contrast, nonlinearity, invalid signals and coarse-only peak coverage',()=>{
  const a=[run(0,'a'),run(.00001,'b'),run(.00002,'c'),run(0,'repeat')];
  assert.equal(M.analyze(a,options).recommendation,null);
  const b=trials(); b[1].points.forEach((p,i)=>p.phaseDeg+=i%2?9:-9);
  assert.equal(M.analyze(b,options).recommendation,null);
  const c=trials(); c.forEach(r=>r.points=r.points.slice(18,23));
  assert.equal(M.analyze(c,options).recommendation,null);
  const d=trials(); d[1].points.forEach(p=>p.currentMa=0);
  assert.equal(M.analyze(d,options).recommendation,null);
});
test('two feasible matching branches need a target resistance; impossible fixed L is reported',()=>{
  const plant={...model,c0:1e-10};
  const data=[[0,'a'],[2,'b'],[5,'c'],[0,'repeat']].map(([c,id])=>run(c,id,{},plant));
  const r=M.analyze(data,{...options,targetResistanceOhm:undefined});
  assert.equal(r.solutions.length,2); assert.equal(r.recommendation,null);
  assert.match(r.reasons.join(),/Two matching/);
  assert.equal(M.capacitorSolutions({...model,rm:100},{...options,minCapacitanceNf:0,maxCapacitanceNf:100}).length,0);
});
test('CSV import handles quoted fields, invalid flags and missing current',()=>{
  const p=M.parseCsv('# report\nTarget_Frequency_Hz,Current_Peak_mA,Phase_Degrees,Valid\n"33500","250","-20","1"\n33520,0,0,0');
  assert.equal(p[0].phaseDeg,-20); assert.equal(p[1].valid,false);
  assert.throws(()=>M.parseCsv('Target_Frequency_Hz,Valid\n33500,1'),/Current_Peak_mA/);
});

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const M=require('../wwwroot/js/capacitor-matching.js');
const html=[fs.readFileSync('wwwroot/index.html','utf8'),...fs.readdirSync('wwwroot/views').filter(f=>f.endsWith('.html')).map(f=>fs.readFileSync(`wwwroot/views/${f}`,'utf8'))].join('\n');
const source=fs.readFileSync('wwwroot/js/capacitor-matching-ui.js','utf8');
const storageKey='dpll.capacitorMatching.v2';
function fixture(storage=new Map()) {
  const elements=new Map();
  function node(id='') {return {id,value:'',checked:false,type:'',hidden:false,disabled:false,dataset:{},children:[],listeners:{},textContent:'',
    appendChild(c){this.children.push(c);},append(...c){this.children.push(...c);},replaceChildren(...c){this.children=c;},remove(){},click(){},
    addEventListener(type,fn){this.listeners[type]=fn;},dispatchEvent(e){return this.listeners[e.type]?.({...e,target:this});}};}
  for(const tag of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const n=node(tag[1]);n.type=/\btype="([^"]+)"/.exec(tag[0])?.[1]||'';n.value=/\bvalue="([^"]*)"/.exec(tag[0])?.[1]||'';
    n.hidden=/\shidden(?:\s|>)/.test(tag[0]);n.disabled=/\sdisabled(?:\s|>)/.test(tag[0]);elements.set(n.id,n);
  }
  const document={getElementById:id=>elements.get(id),createElement:()=>node(),body:node('body')};
  const context=vm.createContext({CapacitorMatching:M,document,console,Blob,TextEncoder,
    crypto:require('node:crypto').webcrypto,URL:{createObjectURL:()=>'',revokeObjectURL(){}},setTimeout,clearTimeout,
    Event:class {constructor(type){this.type=type;}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    getCapacitorMatchingSweep:()=>context.nextRun});
  vm.runInContext(source,context);
  const e=id=>elements.get(id);
  const click=id=>e(id).listeners.click({target:e(id)});
  e('matchR').value='12';e('matchTolerance').value='2';e('matchNoise').value='0.1';e('matchTargetR').value='300';e('matchCalibrated').checked=true;
  return {e,click,context,storage};
}
function trial(cap,id) {
  const model={fs:33500,rm:1200,q:100,c0:3e-9},{add,mul,div,norm}=M.complex;
  const points=Array.from({length:41},(_,i)=>{const f=32500+i*50,w=2*Math.PI*f,y=M.admittance(f,model);
    const c=div(mul([70+.01*(f-33500),-20],add(y,[0,-w*1.33e-9])),add([1,0],mul([12,w*.002],add(y,[0,w*(cap+1.33)*1e-9]))));
    return {target:f,currentMa:1000*norm(c),phaseDeg:-Math.atan2(c[1],c[0])*180/Math.PI,valid:true};});
  return {id,modelVersion:2,capacitanceNf:cap,ctCompensationNf:1.33,condition:'fixed setup',signature:'fixed acquisition',phaseSource:1,savedAt:'2026-11-19T12:00:00Z',points};
}
test('matching setting saves the latest typed value before blur',()=>{
  const f=fixture();
  f.e('matchGridCount').value='21';
  f.e('matchGridCount').dispatchEvent({type:'input'});
  assert.equal(fixture(f.storage).e('matchGridCount').value,'21');
});
test('shipped advisor attaches controls, persists A-B-C-A and verifies a fresh trial without a device connection',async()=>{
  const f=fixture();
  for(const [c,id] of [[0,'a'],[2,'b'],[5,'c'],[0,'repeat']]) {f.context.nextRun=trial(c,id);await f.click('matchSave');}
  assert.equal(JSON.parse(f.storage.get(storageKey)).runs.length,4);
  await f.click('matchAnalyze');
  assert.equal(f.e('matchResults').hidden,false);
  assert.match(f.e('matchStatus').textContent,/estimate ready/);
  const rows=f.e('matchMetrics').children;
  const metric=rows.find(row=>row.children[0].textContent==='Proposed C1 capacitor');
  const cap=Number(metric.children[1].textContent.split(' ')[0]);
  await f.click('matchVerifyGrid');
  assert.equal(f.e('matchGridCount').value,'9');
  f.context.nextRun=trial(cap,'verification');
  f.context.nextRun.points=f.context.nextRun.points.filter(p=>p.target>=Number(f.e('matchGridStart').value)&&p.target<=Number(f.e('matchGridStop').value));
  assert.equal(f.context.nextRun.points.length,9);
  await f.click('matchSave');
  assert.equal(f.e('matchVerify').disabled,false);
  await f.click('matchVerify');
  assert.match(f.e('matchVerification').textContent,/Response agrees/);
  assert.equal(JSON.parse(f.storage.get(storageKey)).verifications.length,1);
  const restart=fixture(f.storage);
  assert.equal(restart.e('matchRuns').children.length,5);
  assert.equal(restart.e('matchResults').hidden,true);
  assert.equal(restart.e('matchVerify').disabled,true); // old recommendation is never auto-trusted
});
test('same acquisition cannot masquerade as an independent drift repeat',async()=>{
  const f=fixture();f.context.nextRun=trial(0,'same');await f.click('matchSave');await f.click('matchSave');
  assert.match(f.e('matchStatus').textContent,/already saved/);
  assert.equal(JSON.parse(f.storage.get(storageKey)).runs.length,1);
});
test('grid action fills only frequency controls and does not start a sweep',async()=>{
  const f=fixture();f.e('bodePulseOnInput').value='100';f.e('bodeRestGapInput').value='500';
  f.e('matchGridStart').value='32500';f.e('matchGridStop').value='34500';f.e('matchGridCount').value='41';
  await f.click('matchGrid');
  assert.equal(f.e('bodeStartFreqInput').value,'32500');assert.equal(f.e('bodeStepFreqInput').value,'50.00000000');
  assert.equal(f.e('bodePulseOnInput').value,'100');assert.equal(f.e('bodeRestGapInput').value,'500');
  assert.match(f.e('matchStatus').textContent,/No measurement started/);
});
test('live capture uses the installed capacitor frozen at sweep start and rejects incomplete runs',()=>{
  const app=fs.readFileSync('wwwroot/js/app.js','utf8');
  const snippet=app.slice(app.indexOf('function getCapacitorMatchingSweep('),app.indexOf('let finderHistory ='));
  const c=vm.createContext({bodeState:{running:false,coarseSweep:{completed:true,id:'id',matching:{modelVersion:2,capacitanceNf:2,ctCompensationNf:1.33,condition:'start condition'},
    pulseOnMs:100,restGapMs:500,configuration:{PhaseSource:1,BurdenResistanceOhms:50}},
    coarseResults:[{target:33500,currentMa:1000,phaseDeg:20,valid:true}]}});
  vm.runInContext(snippet,c);
  const run=c.getCapacitorMatchingSweep();assert.equal(run.capacitanceNf,2);assert.match(run.signature,/BurdenResistanceOhms/);
  c.bodeState.coarseSweep.endConfiguration={PhaseSource:1,BurdenResistanceOhms:100};
  assert.throws(()=>c.getCapacitorMatchingSweep(),/calibration changed/);
  delete c.bodeState.coarseSweep.endConfiguration;
  c.bodeState.coarseSweep.completed=false;assert.throws(()=>c.getCapacitorMatchingSweep(),/Complete a new/);
});

test('worker executes the same estimator and returns a serializable failure for bad data',()=>{
  const messages=[];
  const context=vm.createContext({CapacitorMatching:M,importScripts(){},self:{postMessage:r=>messages.push(r)}});
  vm.runInContext(fs.readFileSync('wwwroot/js/capacitor-matching-worker.js','utf8'),context);
  context.self.onmessage({data:{runs:[trial(0,'a'),trial(2,'b'),trial(5,'c'),trial(0,'repeat')],options:{seriesInductanceMh:2,seriesResistanceOhm:12,ctCompensationNf:1.33,currentNoisePct:.1,seriesTolerancePct:2,calibrationConfirmed:true,targetResistanceOhm:300}}});
  assert.ok(messages[0].result.recommendation);
  context.self.onmessage({data:{runs:[],options:{seriesInductanceMh:NaN}}});
  assert.equal(typeof messages[1].error,'string');
});

test('embedded CSV metadata round-trips the acquisition identity and blocks duplicate saving',async()=>{
  const f=fixture(),r=trial(2,'live-original'),{points,...metadata}=r;
  const csv=`# Capacitor identification metadata: ${JSON.stringify(metadata)}\nTarget_Frequency_Hz,Current_Peak_mA,Phase_Degrees,Valid\n`+
    points.map(p=>[p.target,p.currentMa,p.phaseDeg,1].join(',')).join('\n');
  const input=f.e('matchCsv');input.files=[{size:csv.length,name:'trial.csv',text:async()=>csv}];
  await input.listeners.change({target:input});
  assert.equal(JSON.parse(f.storage.get(storageKey)).runs[0].id,'live-original');
  f.context.nextRun=r;await f.click('matchSave');assert.match(f.e('matchStatus').textContent,/already saved/);
});

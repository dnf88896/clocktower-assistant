const A=require('node:assert/strict'),M=require('../extension/math-engine.js');
let seed=113;const rand=n=>(seed=(seed*1664525+1013904223)>>>0)%n;
for(let trial=0;trial<160;trial++){
 const phases=[{id:'n1',type:'night'},{id:'d1',type:'day'},{id:'n2',type:'night'}];
 const records=[['a','n1',90,'上个黎明至本次被唤醒'],['b','n2',20090,'上个黎明至本次被唤醒'],['c','n2',20090,'本夜']].map(([id,phase,at,details])=>({id,phase,player:2,kind:'abnormalCount',resultNumber:rand(4),details}));
 const observations=Object.fromEntries(records.map(r=>[r.id,Array.from({length:12},()=>({alignment:'善良',poisoned:false,drunk:false}))]));
 const evil=rand(4)===0,poisoned=rand(4)===0;for(const r of records){observations[r.id][1].alignment=evil?'邪恶':'善良';observations[r.id][1].poisoned=poisoned;}
 const event=optional=>({player:rand(5),at:[10,20,10010,20010,20020,20100][rand(6)],certain:!optional});
 const fixed=Array.from({length:3},()=>event(false)),optional=Array.from({length:5},()=>event(true));
 const world={state:{phases,records},observations,observationTimes:{a:90,b:20090,c:20090},mathUses:[],abnormalEvents:[...fixed,...optional]};
 const expected=new Set();
 for(let mask=0;mask<32;mask++){
  const selected=[...fixed,...optional.filter((_,i)=>mask&(1<<i))];
  const truths=records.map((r,i)=>{
   const start=i===0?0:i===1?10000:20000,end=i===0?90:20090;
   return new Set(selected.filter(e=>e.at>=start&&e.at<=end&&e.player!==1).map(e=>e.player)).size===r.resultNumber;
  });
  if(!evil&&!poisoned&&truths.some(t=>!t))continue;
  expected.add(truths.map(Number).join(''));
 }
 const actual=new Set();M.variants(world,{honestGoodInfo:true},w=>actual.add(records.map(r=>Number(w.mathTruth[r.id])).join('')),()=>true);
 A.deepEqual([...actual].sort(),[...expected].sort(),'independent exhaustive count oracle '+trial);
}
console.log('PASS: 160 independent exhaustive ledger cases (5,120 latent assignments), shared overlapping windows and truthful/poisoned/evil mathematics reports');

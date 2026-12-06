importScripts('timeline.js','public-log.js','endgame.js','information.js','math-engine.js','ability-rules.js','causal-engine.js','information-timing.js','skill-engine.js','solver.js','search-driver.js','constraint-ir.js','constraint-sat.js','reverse-baseline.js','reverse-engine.js','reverse-parallel.js','live-results.js');
self.onmessage=async event=>{const {id,state,config}=event.data;try{
 const live=ClockLiveResults.create(message=>self.postMessage({id,...message}),{limit:config.limit});
 const {Cadical}=await import('./vendor/cadical/index.js');
 const base=ClockSolver.createSession(state,config).snapshot();
 const r=await ClockReverse.solve(state,config,Cadical,(row,progress)=>{live.candidate(row);live.progress(progress);});
 const result={...base,...r,reverseStats:r.stats,nodes:0,skillNodes:r.stats.skillNodes+r.stats.prefixNodes,skillRejected:r.stats.rejected,skillUnverified:r.pending.filter(p=>!p.matched).length,identityExhausted:false,exhausted:false,enumeration:undefined,
  deferredResults:r.pending.filter(p=>!p.matched).slice(0,config.limit||30).map(p=>({initialRoles:p.initialRoles,processStatus:'limited',processReasons:[],whiteboardNotes:[]})),
  warnings:[...base.warnings,'反向约束目前是试验搜索：身份变化、来源和信息约束先产生解释，再精确核验。获能实例迁移及部分触发时序尚未完整覆盖，因此没有结果不代表无解，也不证明已穷尽。','反向试验每次重新开始；正向搜索仍支持原有断点续搜。']};
 self.postMessage({id,result});
}catch(error){self.postMessage({id,error:error.message||String(error)});}};

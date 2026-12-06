importScripts('timeline.js','public-log.js','endgame.js','information.js','math-engine.js','ability-rules.js','causal-engine.js','information-timing.js','skill-engine.js','solver.js','search-driver.js','search-portfolio.js','enumeration-portfolio.js','constraint-ir.js','constraint-sat.js','reverse-baseline.js','reverse-engine.js','reverse-parallel.js','hybrid-engine.js','live-results.js');
self.onmessage=async e=>{const {id,state,config}=e.data;let portfolio;try{
 const live=ClockLiveResults.create(message=>self.postMessage({id,...message}),{limit:config.limit});
 const {Cadical}=await import('./vendor/cadical/index.js');
 const forward=(s,c,notify)=>new Promise((resolve,reject)=>{portfolio=ClockPortfolio.create(s,c,{worker:()=>new Worker('solver-task-worker.js'),enumWorker:()=>new Worker('solver-enum-worker.js'),progress:(_id,p)=>notify(p),candidates:(_id,rows)=>live.candidates(rows),result:(_id,r)=>{portfolio.stop();resolve(r);},error:(_id,error)=>{portfolio.stop();reject(Error(error));}});portfolio.run(id,c);});
 const result=await ClockHybrid.solve(state,config,Cadical,p=>live.progress(p),forward,row=>live.candidate(row));self.postMessage({id,result});
}catch(error){self.postMessage({id,error:error.message||String(error)});}finally{portfolio?.stop();}};

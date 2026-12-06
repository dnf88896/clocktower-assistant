importScripts('timeline.js','public-log.js','endgame.js','information.js','math-engine.js','ability-rules.js','causal-engine.js','information-timing.js','skill-engine.js','solver.js','search-driver.js','search-portfolio.js','enumeration-portfolio.js','live-results.js');
let portfolio=null,binding=null,live=null;
self.onmessage=event=>{const {id,state,config}=event.data;try{
 live=ClockLiveResults.create(message=>self.postMessage({id,...message}),{limit:config.limit});
 if(typeof Worker==='undefined'||config.resumableEnumeration===false){const notify=p=>live.progress(p);notify.candidate=row=>live.candidate(row);const result=ClockSolver.solve(state,config,notify);self.postMessage({id,result});return;}
 const key=ClockPortfolio.inputKey(state,config);
 if(!portfolio||binding!==key){portfolio?.stop();binding=key;portfolio=ClockPortfolio.create(state,config,{worker:()=>new Worker('solver-task-worker.js'),enumWorker:()=>new Worker('solver-enum-worker.js'),result:(id,result)=>self.postMessage({id,result}),progress:(_id,progress)=>live.progress(progress),candidates:(_id,rows)=>live.candidates(rows),error:(id,error)=>self.postMessage({id,error})});}
 portfolio.run(id,config);
}catch(error){self.postMessage({id,error:error.message||String(error)});}};

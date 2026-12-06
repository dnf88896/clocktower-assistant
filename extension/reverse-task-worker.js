importScripts('timeline.js','public-log.js','endgame.js','information.js','math-engine.js','ability-rules.js','causal-engine.js','information-timing.js','skill-engine.js','solver.js','search-driver.js','constraint-ir.js','constraint-sat.js','reverse-engine.js');
let state,config;const tasks=new Map();
self.onmessage=e=>{try{const m=e.data;if(m.type==='init'){state=m.state;config=m.config;self.postMessage({type:'ready'});return;}
 const rows=[],started=performance.now(),until=Date.now()+m.ms;let task=tasks.get(m.key),out;
 const accept=row=>rows.push(row),budget=()=>Date.now()<until&&(m.findMore||rows.length===0);
 // The callback belongs to the retained verifier closure; swap its destination
 // rather than capturing a stale slice's output array.
 if(!task){task={rows,resume:null};tasks.set(m.key,task);const v=ClockReverse.verifier(state,m.proposal,config,row=>task.rows.push(row),budget);out=v.out;task.resume=v.resume;}
 else{task.rows=rows;out=task.resume({...config,maxSkillNodes:config.maxSkillNodes??1000000},budget);task.resume=out.resume;}
 if(!task.resume||m.release)tasks.delete(m.key);
 self.postMessage({type:'task-result',key:m.key,rows,nodes:out.nodes||0,status:out.status,retained:!!task.resume,verificationMs:performance.now()-started});
}catch(error){self.postMessage({type:'error',error:error.message||String(error)});}};

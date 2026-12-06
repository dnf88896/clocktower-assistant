(function(root){
 'use strict';
 if(typeof module!=='undefined'&&!globalThis.ClockInfo)require('./information.js');
 async function solve(state,config,factory,emit=()=>{}){
  const workerCount=Math.max(2,Math.min(10,Math.floor(Number(config.reverseWorkerCount)||2)));
  const start=Date.now(),total=config.unlimitedTime&&config.searchEngine!=='hybrid'?Infinity:config.maxMs??60000,deadline=start+total,limit=config.limit??30;
  const rows=new Map(),pending=[],notes=new Set(),stats={proposals:0,verified:0,rejected:0,limited:0,skillNodes:0,prefixNodes:0,prefixHits:0,prefixRejected:0,prefixProofMs:0,prefixBudgetMs:0,verificationMs:0,satMs:0,compileMs:0,variables:0,workers:workerCount,deduplicated:0};let first=null,allExhausted=true;const trace=(event,extra={})=>{if(config.reverseDiagnostics)(stats.trace??=[]).push({event,elapsed:Date.now()-start,...extra});};
  const key=row=>JSON.stringify([row.initialRoles,row.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses))]);
  const accept=row=>{const k=key(row),old=rows.get(k);if(!old||row.errors<old.errors||row.errors===old.errors&&row.unchecked<old.unchecked){rows.set(k,row);if(first===null)first=Date.now()-start;emit(row,{elapsed:Date.now()-start,firstResultMs:first});}};
  async function phase(engine,until){
   const phaseName=engine===root.ClockReverse?'primary':'baseline';trace('phase',{phase:phaseName});const began=Date.now(),model=engine.compile(state,{...config,reverseCompileMs:Math.min(config.reverseCompileMs??10000,until-Date.now())});stats.compileMs+=Date.now()-began;stats.variables+=model.p.next;for(const n of model.notes||[])notes.add(n);
   if(config.forwardHandoff)root.ClockSearchDriver.applyHandoff(model,state,config);
   model.p.deadline=until;const sat=new root.ClockConstraintSAT.ProofSolver(await factory.create({quiet:true}));sat.sync(model.p);
   const tasks=[],slots=[],seen=new Set(),prefixCache=new Map(),novelty=[],families=new Set();let prefixSpent=0;const prefixBudget=config.reversePrefixProof===false?0:Math.min(3000,(until-Date.now())*.05);stats.prefixBudgetMs+=prefixBudget;let wake,failed,closed=false,counter=0;
   const signal=()=>{wake?.();wake=null;};
   const done=slot=>msg=>{if(msg.type==='error'){failed=Error(msg.error);signal();return;}if(msg.type==='ready'){slot.ready=true;signal();return;}
    if(msg.type!=='task-result')return;const t=slot.busy;if(!t||t.key!==msg.key){failed=Error('反向核验任务归属不一致');signal();return;}trace('result',{phase:phaseName,key:t.key,owner:t.owner,nodes:msg.nodes,status:msg.status,matched:msg.rows.length,ms:msg.verificationMs});slot.busy=null;t.busy=false;t.retained=msg.retained;t.hasBest=t.hasBest||msg.rows.length>0;t.complete=!msg.retained&&msg.status!=='limited';t.unresumable=!msg.retained&&msg.status==='limited';t.attempts++;stats.skillNodes+=msg.nodes;stats.verificationMs+=msg.verificationMs;if(msg.rows.length){stats.verified+=msg.rows.length;msg.rows.forEach(accept);for(const row of msg.rows){const last=row.phaseIdentities.at(-1),group=JSON.stringify([last.roles.flatMap((id,i)=>ClockInfo.actualAlive(last.statuses[i])&&last.statuses[i].team==='恶魔'?[[i,id]]:[]),last.alignments]);if(!families.has(group)){families.add(group);const f=model.frames.at(-1),different=last.alignments.map((a,i)=>a==='邪恶'?model.p.not(f.evil[i]):f.evil[i]);for(let i=0;i<12;i++)if(ClockInfo.actualAlive(last.statuses[i]))different.push(last.statuses[i].team==='恶魔'?model.p.not(f.roles[i][model.roles.findIndex(r=>r.id===last.roles[i])]):model.finalDemons[i]);novelty.push(model.p.or(different));}}}if(msg.status==='impossible')stats.rejected++;if(msg.status==='limited')stats.limited++;signal();};
   try{
    for(let i=0;i<workerCount;i++){const worker=new Worker('reverse-task-worker.js'),slot={worker,ready:false,busy:null,index:i};slots.push(slot);worker.onmessage=e=>done(slot)(e.data);worker.onerror=e=>{failed=Error(e.message||'反向核验进程失败');signal();};const cfg={...config};delete cfg._reverseMetrics;worker.postMessage({type:'init',state,config:cfg});}
    while(Date.now()<until&&rows.size<limit){
     if(failed)throw failed;
     for(const slot of slots){if(!slot.ready||slot.busy||Date.now()>=until)continue;
      const waiting=tasks.filter(t=>!t.complete&&!t.unresumable&&!t.busy&&t.owner===slot.index),unmatched=waiting.filter(t=>!t.hasBest);let task;
      if(closed||unmatched.length>=2||waiting.length>=4)task=waiting.sort((a,b)=>Number(a.hasBest)-Number(b.hasBest)||a.attempts-b.attempts)[0];
      if(!task&&!closed){const at=performance.now();let result;try{result=sat.optimize(model.p,{deadline:Math.min(until,Date.now()+1000),assumptions:[1,...(config.reverseDiversify!==false?novelty:[])]});if(novelty.length&&result.Result==='UNSATISFIABLE')result=sat.optimize(model.p,{deadline:Math.min(until,Date.now()+1000),assumptions:[1]});}catch(e){if(e.code!=='CONSTRAINT_COMPILATION_LIMIT')throw e;}finally{stats.satMs+=performance.now()-at;}
       const w=result?.Call?.flatMap(c=>c.Witnesses||[]).at(-1);if(w){const proposal=model.decode(w.Value);trace('proposal',{phase:phaseName,proposal});// Keep the same SAT assumption frame and clause insertion order as the serial generator. Even tautological assumptions affect native SAT search history.
        const yes=new Set(w.Value);const blockProjection=()=>sat.clause([...new Set(model.projection.filter(x=>Math.abs(x)>2))].map(x=>(yes.has('v('+Math.abs(x)+')')?-1:1)*sat.term(Math.abs(x))));
        let impossible=false;
        if(prefixSpent<prefixBudget){const phases=proposal.phases.slice(0,1),end=10000,checkpoints=(proposal.checkpoints||[]).filter(h=>h.at<end),partial={...proposal,phases,checkpoints},pk=JSON.stringify([proposal.initialRoles,phases,checkpoints]);let entry=prefixCache.get(pk);
         if(entry?.found)stats.prefixHits++;else{const sub={...state,phases:state.phases.slice(0,1),records:state.records.filter(r=>phases.some(h=>h.phase===r.phase)),facts:(state.facts||[]).filter(r=>r.timeScope!=='phase'||phases.some(h=>h.phase===r.phase)),publicLog:{...state.publicLog,phases:(state.publicLog?.phases||[]).filter(r=>phases.some(h=>h.phase===r.phase))}},proofUntil=Math.min(until,Date.now()+Math.min(250,prefixBudget-prefixSpent)),at=performance.now();let found=false;
          const v=root.ClockReverse.verifier(sub,partial,{...config,events:(config.events||[]).filter(e=>e.at<end),reversePinChoices:false},()=>{found=true;},()=>Date.now()<proofUntil&&!found);const ms=performance.now()-at;prefixSpent+=ms;stats.prefixProofMs+=ms;stats.prefixNodes+=v.out.nodes||0;if(found)prefixCache.set(pk,{found:true});else if(v.out.status==='impossible'){impossible=true;const terms=[...model.R.flat(),...model.frames.slice(0,1).flatMap(h=>[...h.roles.flat(),...h.evil]),...model.checkpoints.filter(h=>h.at<end).flatMap(h=>[...h.roles.flat(),...h.evil])];sat.clause([...new Set(terms.filter(x=>Math.abs(x)>2).map(Math.abs))].map(x=>(yes.has('v('+x+')')?-1:1)*sat.term(x)));stats.prefixRejected++;}}
        }
        blockProjection();const pk=JSON.stringify(proposal);if(impossible){}else if(seen.has(pk))stats.deduplicated++;else{seen.add(pk);task={key:String(++counter),proposal,owner:slot.index,attempts:0,hasBest:false,busy:false,complete:false};tasks.push(task);trace('queued',{phase:phaseName,key:task.key,owner:task.owner,proposal});stats.proposals++;}
       }else if(result?.Result==='UNSATISFIABLE')closed=true;
      }
      if(!task)task=waiting.sort((a,b)=>Number(a.hasBest)-Number(b.hasBest)||a.attempts-b.attempts)[0];
      if(task){task.busy=true;slot.busy=task;const ms=Math.min(until-Date.now(),task.attempts?Math.min(6000,1000*task.attempts):250);trace('dispatch',{phase:phaseName,key:task.key,owner:slot.index,ms,attempts:task.attempts});slot.worker.postMessage({type:'task',key:task.key,proposal:task.retained?undefined:task.proposal,ms:Math.max(1,ms),findMore:task.hasBest});}
     }
     if(closed&&!slots.some(s=>s.busy)&&tasks.every(t=>t.complete||t.unresumable))break;
     // Yield while child workers compute. A short wake also bounds deadline
     // overshoot; no per-node communication or duplicated worker-local heaps.
     await new Promise(resolve=>{const timer=setTimeout(()=>{wake=null;resolve();},20);wake=()=>{clearTimeout(timer);resolve();};});
    }
    allExhausted=allExhausted&&closed;for(const t of tasks)if(!t.complete)pending.push({...t.proposal,matched:t.hasBest,frontierRetained:false});
   }finally{slots.forEach(s=>s.worker.terminate());sat.dispose();}
  }
  try{const primaryEnd=config.reversePortfolio===false?deadline:Math.min(deadline,start+(Number.isFinite(total)?total*.25:30000));await phase(root.ClockReverse,primaryEnd);if(config.reversePortfolio!==false&&Date.now()<deadline&&rows.size<limit)await phase(root.ClockReverseBaseline,deadline);}
  catch(e){if(e.code!=='CONSTRAINT_COMPILATION_LIMIT')throw e;stats.interrupted=true;allExhausted=false;}
  stats.finalFamilies=new Set([...rows.values()].map(r=>{const h=r.phaseIdentities.at(-1);return JSON.stringify([h.roles.flatMap((id,i)=>ClockInfo.actualAlive(h.statuses[i])&&h.statuses[i].team==='恶魔'?[[i,id]]:[]),h.alignments]);})).size;
  return {searchMethod:'reverse-relations',status:'limited',exhausted:false,proposalExhausted:allExhausted,elapsed:Date.now()-start,firstResultMs:first,results:[...rows.values()].sort((a,b)=>a.errors-b.errors||a.unchecked-b.unchecked).slice(0,limit),stats,pending,coverage:{complete:false,notes:[...notes,'shared-proposals-'+workerCount+'-exact-verifiers']},filterPolicy:{prefixProof:config.reversePrefixProof===false?'off':'budgeted',reason:'parallel-exact-verification; cheap-model-constraints-retained'}};
 }
 root.ClockReverseParallel={solve};if(typeof module!=='undefined')module.exports=root.ClockReverseParallel;
})(globalThis);

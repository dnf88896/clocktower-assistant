(function(root){
 'use strict';
 function create(state,config,io){
  const api=root.ClockSearchDriver,base=root.ClockSolver.createSession(state,{...config,processOnly:true}),registry=new api.Registry(),results=new api.Results(config.limit),slots=[];
  let meta={done:false,nodes:0,generated:0,rounds:0,partitions:0},cache=null,constraintStats=null,source,sourceReady=false,sourceBusy=false,pauseRequested=false,coverageReady=false;
  let running=false,disposed=false,start=0,activeMs=0,roundMs=0,timer=null,id,callback,messages=0,peakFrontier=0;
  const elapsed=()=>activeMs+(running?Date.now()-start:0),remaining=()=>roundMs-(Date.now()-start);
  const session={roles:base.roles,snapshot:()=>({...base.snapshot(),learnedInitialCache:cache,constraintStats}),get enumeration(){return meta;}};
  const traceTargets=new Set((config.forwardDiagnosticsTargets||[]).map(ids=>ids.map(id=>base.roles.findIndex(r=>r.id===id)).join(','))),trace=[];
  function record(event,key,extra={}){if(config.forwardDiagnostics&&traceTargets.has(key))trace.push({event,key,elapsed:elapsed(),...extra});}
  function snapshot(){return results.snapshot(session,registry,elapsed(),{...(config.exportHandoff?{forwardHandoff:api.makeHandoff(state,config,registry,session)}:{}),workerCount:slots.length,enumerationWorker:true,messages,peakRetainedFrontier:peakFrontier,...(config.forwardDiagnostics?{forwardDiagnostics:{roles:base.roles.map(r=>r.id),trace,targets:[...traceTargets].map(key=>{const t=registry.tasks.get(key);return {key,generated:!!t,attempts:t?.attempts,owner:t?.owner,hasBest:t?.hasBest};})}}:{})});}
  function finish(){if(!running||sourceBusy||slots.some(s=>s.busy))return;activeMs+=Date.now()-start;running=false;clearTimeout(timer);const r=snapshot();io.result?.(id,r);callback?.(r);callback=null;}
  function fail(error){stop();io.error?.(id,error.message||String(error));}
  function pump(){if(!running||disposed)return;clearTimeout(timer);
   if(remaining()<=0){if(sourceReady&&!pauseRequested){pauseRequested=true;sourceBusy=true;source.postMessage({type:'pause'});}if(!sourceBusy&&!slots.some(s=>s.busy))finish();return;}
   if(sourceReady&&!sourceBusy&&!meta.done&&registry.queued<6144&&(registry.balancedQueued<2048||registry.legacyQueued<512)){sourceBusy=true;source.postMessage({type:'produce',until:Number.isFinite(roundMs)?start+roundMs:Infinity,credits:{balanced:Math.max(0,Math.min(256,4096-registry.balancedQueued)),legacy:Math.max(0,Math.min(64,1024-registry.legacyQueued))}});}
   registry.deferPending=meta.done&&registry.tasks.size<=4096;
   if(coverageReady)for(const slot of slots)if(slot.ready&&!slot.busy){const task=registry.acquire(slot.index);if(!task)continue;slot.busy=task;const budget=api.taskBudget(task,config,remaining());record('dispatch',task.key,{owner:slot.index,attempt:task.attempts,budget});messages++;slot.worker.postMessage({type:'task',key:task.key,values:task.values,budget,directions:[...results.directions]});}
   if(meta.done&&!registry.queued&&!registry.running&&!slots.some(s=>s.busy)&&!sourceBusy){finish();return;}
   timer=setTimeout(pump,20);
  }
  function stop(){disposed=true;running=false;clearTimeout(timer);source?.terminate();for(const slot of slots)slot.worker.terminate();}
  function run(nextId,nextConfig={},done){if(disposed||running)throw Error(disposed?'已释放搜索进度':'搜索正在运行');id=nextId;config={...config,...nextConfig};callback=done;roundMs=config.unlimitedTime&&config.searchEngine!=='hybrid'?Infinity:Math.max(1,Math.min(config.maxMs||5000,300000));start=Date.now();pauseRequested=false;running=true;io.candidates?.(id,[...results.rows.values()]);pump();}
  try{
   source=io.enumWorker();source.onmessage=e=>{if(disposed)return;const m=e.data;messages++;
    if(m.type==='error'){fail(Error(m.error));return;}
    if(m.type==='enum-ready'){if(JSON.stringify(m.roles)!==JSON.stringify(base.roles.map(r=>r.id))){fail(Error('身份生成与核验的角色索引不一致'));return;}sourceReady=true;meta=m.enumeration;}
    if(m.type==='enum-batch'){if(m.coverage){registry.setCoverage(m.coverage);coverageReady=true;}for(const item of m.items){const key=item.values.join(',');if(!registry.tasks.has(key))record('generated',key,{source:item.source});registry.add(item);}meta=m.enumeration;if(m.idle&&!m.enumeration.done)sourceBusy=false;}
    if(m.type==='enum-paused'){meta=m.enumeration;cache=m.cache;constraintStats=m.constraintStats;sourceBusy=false;if(meta.done&&!coverageReady){registry.setCoverage([]);coverageReady=true;}}
    pump();
   };source.onerror=e=>fail(Error(e.message||'身份生成进程失败'));source.postMessage({type:'init',state,config});
   for(let i=0;i<Math.max(1,Math.min(10,Math.floor(Number(config.workerCount)||2)));i++){
    const slot={index:i,worker:io.worker(),ready:false,busy:null};slots.push(slot);
    slot.worker.onmessage=e=>{if(disposed)return;const m=e.data;messages++;if(m.type==='error'){fail(Error(m.error));return;}
     if(m.type==='ready')slot.ready=true;
     if(m.type==='task-result'){const task=slot.busy;if(!task||task.key!==m.key){fail(Error('推理任务归属不一致'));return;}record('result',task.key,{owner:slot.index,nodes:m.result.nodes,status:m.result.status,resumed:m.result.resumed,hasResume:m.result.hasResume,rows:m.result.rows?.length});slot.busy=null;registry.complete(task,m.result);results.accept(m.result,elapsed());peakFrontier=Math.max(peakFrontier,m.result.frontier||0);if(m.result.rows?.length)io.candidates?.(id,m.result.rows.filter(row=>results.rows.has(root.ClockLiveResults.keyOf(row))));if(results.first!==null)io.progress?.(id,{elapsed:elapsed(),firstResultMs:results.first,nodes:meta.nodes,leaves:registry.started});}
     pump();
    };slot.worker.onerror=e=>fail(Error(e.message||'核验进程失败'));slot.worker.postMessage({type:'init',state,config:{...config,processOnly:true}});
   }
  }catch(error){stop();throw error;}
  return {run,stop,snapshot,inputKey:api.inputKey(state,config),registry,session,get running(){return running;}};
 }
 root.ClockEnumerationPortfolio={create};if(typeof module!=='undefined')module.exports=root.ClockEnumerationPortfolio;
})(globalThis);

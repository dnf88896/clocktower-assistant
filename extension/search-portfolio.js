(function(root){
 'use strict';
 function inputKey(state,config){return root.ClockSearchDriver.inputKey(state,config);}
 function create(state,config,io){
  if(config.enumerationWorker!==false&&io.enumWorker&&root.ClockEnumerationPortfolio)return root.ClockEnumerationPortfolio.create(state,config,io);
  const api=root.ClockSearchDriver,session=root.ClockSolver.createSession(state,config),registry=new api.Registry(),results=new api.Results(config.limit),slots=[];
  let running=false,disposed=false,runStart=0,activeMs=0,roundMs=0,timer=null,id=null,pulling=false,primed=false,lastLegacy=0,pausedCallback=null,totalMessages=0,peakFrontier=0;
  const elapsed=()=>activeMs+(running?Date.now()-runStart:0),remaining=()=>roundMs-(Date.now()-runStart);
  function snapshot(){return results.snapshot(session,registry,elapsed(),{...(config.exportHandoff?{forwardHandoff:api.makeHandoff(state,config,registry,session)}:{}),workerCount:slots.length,roundElapsed:Date.now()-runStart,messages:totalMessages,peakRetainedFrontier:peakFrontier});}
  function finish(){if(!running||slots.some(s=>s.busy))return;activeMs+=Date.now()-runStart;running=false;clearTimeout(timer);const result=snapshot();io.result?.(id,result);pausedCallback?.(result);pausedCallback=null;}
  function send(slot,task){slot.busy=task;totalMessages++;slot.worker.postMessage({type:'task',key:task.key,values:task.values,budget:api.taskBudget(task,config,remaining()),directions:[...results.directions]});}
  function pump(){if(disposed||!running)return;clearTimeout(timer);if(remaining()<=0){if(!slots.some(s=>s.busy))finish();return;}
   if(!primed&&!session.enumeration.done){const batch=session.pull({strategy:'legacy',batchSize:50000,nodeBudget:Math.min(config.maxNodes||200000,200000),ms:Math.min(3000,remaining())});registry.setCoverage(batch.items);for(const item of batch.items)registry.add(item);primed=true;lastLegacy=Date.now();}
   if(registry.balancedQueued<4096&&!session.enumeration.done&&!pulling){pulling=true;const batch=session.pull({strategy:'balanced',batchSize:8192-registry.balancedQueued,nodeBudget:config.maxNodes||200000,ms:Math.min(15,remaining())});for(const item of batch.items)registry.add(item);pulling=false;}
   if(!session.enumeration.done&&registry.legacyQueued<65536&&(registry.legacyQueued<1024||Date.now()-lastLegacy>=5000)){const batch=session.pull({strategy:'legacy',batchSize:256,nodeBudget:config.maxNodes||200000,ms:Math.min(10,remaining())});for(const item of batch.items)registry.add(item);lastLegacy=Date.now();}
   registry.deferPending=session.enumeration.done&&registry.tasks.size<=4096;
   if(remaining()<=0){if(!slots.some(s=>s.busy))finish();return;}
   for(const slot of slots)if(slot.ready&&!slot.busy){const task=registry.acquire(slot.index);if(task)send(slot,task);}
   if(session.enumeration.done&&!registry.queued&&!registry.running&&!slots.some(s=>s.busy)){finish();return;}
   // No per-node communication; coordinator replenishes bounded batches and
   // only exchanges complete task slices. Child heaps stay on their owner.
   timer=setTimeout(pump,registry.queued<128&&!session.enumeration.done?0:20);
  }
  function makeSlot(index){const slot={index,worker:io.worker(),ready:false,busy:null};slots.push(slot);
   slot.worker.onmessage=e=>{if(disposed)return;const msg=e.data;totalMessages++;
    if(msg.type==='ready'){slot.ready=true;pump();return;}
    if(msg.type==='task-result'){const task=slot.busy;if(!task||msg.key!==task.key){stop();io.error?.(id,'推理任务归属不一致');return;}slot.busy=null;registry.complete(task,msg.result);results.accept(msg.result,elapsed());if(io.candidates&&msg.result.rows?.length)io.candidates(id,msg.result.rows.filter(row=>results.rows.has(root.ClockLiveResults.keyOf(row))));peakFrontier=Math.max(peakFrontier,msg.result.frontier||0);if(results.first!==null)io.progress?.(id,{elapsed:elapsed(),firstResultMs:results.first,nodes:session.enumeration.nodes,leaves:registry.started});if(remaining()<=0){if(!slots.some(s=>s.busy))finish();}else pump();return;}
    if(msg.type==='error'){stop();io.error?.(id,msg.error);}
   };
   slot.worker.onerror=e=>{if(disposed)return;stop();io.error?.(id,e.message||'推理子进程失败');};
   slot.worker.postMessage({type:'init',state,config:{...config,processOnly:true}});
  }
  function stop(){disposed=true;running=false;clearTimeout(timer);for(const slot of slots)slot.worker.terminate();}
  function run(nextId,nextConfig={},callback){if(disposed)throw Error('已释放搜索进度');if(running)throw Error('搜索正在运行');id=nextId;config={...config,...nextConfig};roundMs=config.unlimitedTime&&config.searchEngine!=='hybrid'?Infinity:Math.max(1,Math.min(config.maxMs||5000,300000));runStart=Date.now();running=true;pausedCallback=callback;io.candidates?.(id,[...results.rows.values()]);timer=setTimeout(pump,0);}
  try{for(let i=0;i<Math.max(1,Math.min(10,Math.floor(Number(config.workerCount)||2)));i++)makeSlot(i);}catch(error){stop();throw error;}
  return {run,stop,snapshot,inputKey:inputKey(state,config),get running(){return running;},registry,session};
 }
 root.ClockPortfolio={create,inputKey};if(typeof module!=='undefined')module.exports=root.ClockPortfolio;
})(globalThis);

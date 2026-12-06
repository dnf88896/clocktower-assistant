importScripts('timeline.js','public-log.js','endgame.js','information.js','math-engine.js','ability-rules.js','causal-engine.js','information-timing.js','skill-engine.js','solver.js','search-driver.js');
let session,credits={balanced:0,legacy:0},until=0,timer=null,active=false,primeLeft=16,coverage=[],coverageSent=false,sliceMs=20,sliceEscalations=0,noProgressSlices=0,turn=0;
const metadata=()=>({...session.enumeration,sliceEscalations,noProgressSlices});
function paused(){active=false;clearTimeout(timer);timer=null;credits={balanced:0,legacy:0};const snapshot=session.snapshot();self.postMessage({type:'enum-paused',enumeration:metadata(),cache:snapshot.learnedInitialCache,constraintStats:snapshot.constraintStats});}
function pump(){try{
 if(!active)return;if(Date.now()>=until){paused();return;}
 const before=session.enumeration.workUnits,beforeNodes=session.enumeration.nodes,deadline=Math.min(until,Date.now()+sliceMs),items=[];let sendCoverage=false;
 while(Date.now()<deadline&&items.length<128&&!session.enumeration.done&&(credits.balanced>0||credits.legacy>0)){
  const priming=primeLeft>0,strategy=priming?'legacy':credits.balanced>0&&(turn%4!==3||credits.legacy<=0)?'balanced':'legacy',at=session.enumeration.workUnits;
  const batch=session.pull({strategy,batchSize:Math.min(64,Math.max(1,credits[strategy]),128-items.length),nodeBudget:2048,workBudget:priming?primeLeft:1,ms:Math.max(1,deadline-Date.now())});
  const used=session.enumeration.workUnits-at;items.push(...batch.items);
  if(priming){primeLeft-=used;coverage.push(...batch.items);}else if(used)turn++;
  credits[strategy]=Math.max(0,credits[strategy]-batch.items.length);
  if(!coverageSent&&(primeLeft<=0||session.enumeration.done)){coverageSent=true;sendCoverage=true;}
 }
 if(!items.length&&session.enumeration.nodes===beforeNodes&&session.enumeration.workUnits===before){noProgressSlices++;if(sliceMs<1000){sliceMs=Math.min(1000,sliceMs*2);sliceEscalations++;}}else sliceMs=20;
 const idle=credits.balanced<=0&&credits.legacy<=0||session.enumeration.done;
 self.postMessage({type:'enum-batch',items,enumeration:metadata(),...(sendCoverage?{coverage}:{}),idle});if(sendCoverage)coverage=[];
 if(session.enumeration.done){paused();return;}if(!idle)timer=setTimeout(pump,0);else active=false;
 }catch(error){active=false;self.postMessage({type:'error',error:error.message||String(error)});}}
self.onmessage=e=>{try{const m=e.data;if(m.type==='init'){session=ClockSolver.createSession(m.state,{...m.config,processOnly:false});self.postMessage({type:'enum-ready',roles:session.roles.map(r=>r.id),enumeration:metadata()});}
 else if(m.type==='produce'){until=m.until;for(const key of ['balanced','legacy'])credits[key]+=Math.max(0,m.credits?.[key]||0);if(!active){active=true;pump();}}
 else if(m.type==='pause')paused();
 }catch(error){self.postMessage({type:'error',error:error.message||String(error)});}};

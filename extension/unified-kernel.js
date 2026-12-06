(function(root){
 'use strict';
 const U=root.ClockUnified;
 function compile(state,config={}){
  config={...state.solverConfig,...config};const ir=U.lower(state,config);if(!ir.supported)return {status:'unsupported',issues:ir.issues,coverage:{complete:false}};state=ir.state;
  const p=new root.ClockConstraintIR.Program();p.deadline=Date.now()+(config.maxMs??10000);p.maxVariables=config.maxVariables??500000;
  const o={T:1,F:2,and:xs=>p.and(xs),or:xs=>p.or(xs),not:x=>p.not(x),eq:(a,b)=>p.iff(a,b),count:(xs,op,n)=>p.count(xs,op,n)};
  const R=ir.initial.map((id,i)=>ir.roles.map((r,j)=>r.retired||r.team==='旅行者'||id&&r.id!==id?2:p.variable(['initial-role',i,j])));
  for(const row of R)p.one(row);for(let r=0;r<ir.roles.length;r++)p.require(p.count(R.map(xs=>xs[r]),'至多',1));
  for(const [team,[min,max]]of Object.entries(ir.ranges)){const xs=R.map(row=>p.or(row.filter((_,r)=>ir.roles[r].team===team)));p.require(p.count(xs,'至少',min));p.require(p.count(xs,'至多',max));}
  let sums=new Map([[0,1]]);const any=[];
  for(const setup of ir.setups){const exists=p.or(R.map(xs=>xs[ir.ref(setup.roleId)]));if(setup.any){any.push(exists);continue;}
   const choices=[...new Set(setup.deltas)].map(delta=>({delta,lit:p.variable(['setup',setup.roleId,delta])}));p.require(p.iff(p.or(choices.map(x=>x.lit)),exists));p.require(p.count(choices.map(x=>x.lit),'至多',1));
   const next=new Map();for(const [prior,lit]of sums)for(const option of [{delta:0,lit:p.not(exists)},...choices]){const total=prior+option.delta;next.set(total,p.or([next.get(total)??2,p.and([lit,option.lit])]));}sums=next;
  }
  const outsiderCount=R.map(xs=>p.or(xs.filter((_,r)=>ir.roles[r].team==='外来者')));p.require(p.or([...any,...Array.from({length:13},(_,n)=>p.and([sums.get(n-ir.base)??2,p.count(outsiderCount,'恰有',n)]))]));
  let w={roles:R,evil:R.map((xs,i)=>config.initialAlignments?config.initialAlignments[i]==='邪恶'?1:2:p.or(xs.filter((_,r)=>['爪牙','恶魔'].includes(ir.roles[r].team)))),fresh:Array(12).fill(2),instances:Array.from({length:12},(_,i)=>({['initial:'+i]:1})),epochs:Array.from({length:12},()=>({initial:1})),history:[],queued:[],optionalChecks:{},delayed:[],selectionObservations:{},alive:Array(12).fill(1),deaths:Array(12).fill(2),events:[],createdDemon:2,pi:0,leases:[],at:0};
  const drain=()=>{while(w.queued.length){const e=w.queued[0];w={...w,queued:w.queued.slice(1)};const q=U.bindTrigger(e.q,e.event,e.snapshot,e.healthy),on=p.and([e.on,w.roles[e.source][q.role],U.allowed(ir,o,w,q,e.source)]),selected=Array.from({length:12},(_,t)=>U.choiceRange(ir,o,w,q,e.source,t));w=U.transition(ir,o,w,{...q,slots:q.ordered?[0,1].map(k=>selected.map((lit,t)=>p.and([lit,p.count(selected.slice(0,t),'恰有',k)]))):null},e.source,selected,on);actions.push({at:w.at,rule:q.id,source:e.source+1,on,selected,triggered:true});}};
  let optionalSerial=0;const optional=()=>{let e;while((e=U.optionalCandidate(ir,w))){const eligible=U.optionalEligible(ir,o,w,e),on=eligible===2?2:p.variable(['optional-death',optionalSerial++]);p.require(p.implies(on,eligible));w=U.optionalTrigger(ir,o,w,e,on);drain();ongoing();}};
  const initial=w,phases=[],actions=[],projection=R.flat();p.require(ir.initialValid?1:2);
  const ongoing=()=>{const health=U.statuses(ir,o,w).players,demons=p.or(w.roles.map((xs,i)=>p.and([w.alive[i],p.or(xs.filter((_,r)=>ir.roles[r].team==='恶魔'))])));for(const e of w.events.filter(e=>e.kind==='forcedWin'&&e.at===w.at))p.require(p.implies(e.active,p.or(health.map(s=>p.or([p.and([e.evilWinner,s.blockEvil]),p.and([p.not(e.evilWinner),s.blockGood])])))));p.require(p.or([demons,...health.map(s=>s.blockGood)]));p.require(p.or([p.not(demons),p.count(w.alive,'至少',3),...health.map(s=>s.blockEvil)]));};
  const fact=r=>p.require(U.predicate(ir,o,r.timeScope==='phase'?w:initial,r));
  for(const r of state.facts||[])if(r.timeScope!=='phase')fact(r);
  ongoing();
  for(const event of ir.events){
   w={...w,createdDemon:w.at===event.at?w.createdDemon:2,at:event.at,fresh:w.at===event.at?w.fresh:Array(12).fill(2),deaths:w.pi===event.pi?w.deaths:Array(12).fill(2),pi:event.pi};
   optional();w=U.advance(ir,o,w);drain();ongoing();
   if(Date.now()>=p.deadline){const e=new Error('统一约束编译未完成');e.code='CONSTRAINT_COMPILATION_LIMIT';throw e;}
   if(event.type==='action'){
    for(let source=0;source<12;source++){
     const q=event.rule,eligible=p.and([p.or([w.alive[source],U.statuses(ir,o,w).players[source].abilityRetained]),w.roles[source][q.role],p.not(w.fresh[source]),U.allowed(ir,o,w,q,source)]);if(eligible===2)continue;
     const variants=U.variants(ir,q);if(!variants.length)continue;const legalByRole=variants.map(v=>Array.from({length:12},(_,target)=>U.choiceRange(ir,o,w,v,source,target))),roleAvailable=variants.map((v,i)=>p.and([U.roleAvailable(ir,o,w,v),q.choosing?p.count(legalByRole[i],'至少',q.quantityOp==='至多'?0:q.quantity):1])),available=p.or(roleAvailable),on=q.optional?p.variable(['activate',event.at,q.id,source]):p.and([eligible,available]);
     if(q.optional)p.require(p.implies(on,p.and([eligible,available])));
     const selected=Array.from({length:12},(_,target)=>p.or(legalByRole.map(xs=>xs[target]))===2?2:p.variable(['target',event.at,q.id,source,target]));for(const lit of selected)p.require(p.implies(lit,on));
     if(q.choosing)p.require(p.implies(on,p.count(selected,{'恰好':'恰有','至多':'至多','至少':'至少'}[q.quantityOp],q.quantity)));
     const slots=q.ordered?Array.from({length:2},(_,k)=>q.choosing?Array.from({length:12},(_,t)=>p.variable(['ordered-target',event.at,q.id,source,k,t])):selected.map((lit,t)=>p.and([lit,p.count(selected.slice(0,t),'恰有',k)]))):null;
     if(slots&&q.choosing){for(let k=0;k<2;k++){p.require(p.count(slots[k],'至多',1));p.require(p.iff(p.or(slots[k]),p.count(selected,'至少',k+1)));for(let t=0;t<12;t++)p.require(p.implies(slots[k][t],selected[t]));}for(let t=0;t<12;t++)p.require(p.not(p.and([slots[0][t],slots[1][t]])));}
     const roleSelectors=variants.map((v,i)=>p.variable(['role-choice',event.at,q.id,source,i]));p.one(roleSelectors);
     for(let i=0;i<variants.length;i++){const active=p.and([on,roleSelectors[i]]);p.require(p.implies(active,roleAvailable[i]));for(let t=0;t<12;t++){p.require(p.implies(p.and([active,selected[t]]),legalByRole[i][t]));if(!q.choosing)p.require(p.implies(active,p.iff(selected[t],legalByRole[i][t])));}w=U.transition(ir,o,w,{...variants[i],slots},source,selected,active);}
     actions.push({at:event.at,rule:q.id,source:source+1,on,selected,slots,roleSelectors,variants});optional();w=U.advance(ir,o,w);drain();ongoing();
    }
   }else if(event.type==='execution'){
    const r=event.record,choices=r.execution==='executed'?null:Array.from({length:13},(_,i)=>p.variable(['execution',event.pi,i]));if(choices)p.one(choices);
    const on=choices?p.not(choices[0]):1,selected=choices?choices.slice(1):Array.from({length:12},(_,i)=>i===r.executed-1?1:2),executed=U.execute(ir,o,w,selected,on);
    for(let i=0;i<12;i++){const before=executed.prior[i],died=executed.fatal[i],allowed=r.outcome==='died'?p.and([before,died]):r.outcome==='deadBefore'?p.not(before):r.outcome==='survivedAlive'?p.and([before,p.not(died)]):r.outcome==='survived'?p.not(died):1;p.require(p.implies(p.and([on,selected[i]]),allowed));}
    w=executed.world;drain();optional();actions.push({at:event.at,rule:'public-execution',source:null,on,selected});ongoing();
   }else if(event.type==='boundary'){ongoing();
   }else if(event.type==='fact'){p.require(U.predicate(ir,o,w,event.record));
   }else if(event.type==='information'){
    const r=event.record;if(r.kind==='selection')w={...w,selectionObservations:{...w.selectionObservations,[r.id]:w.evil[r.player-1]}};if(r.kind!=='selection'&&config.honestGoodInfo!==false)p.require(U.informationAllowed(ir,o,w,r));
   }else{
    const phase=state.phases[event.pi];for(const r of state.records)if(config.honestGoodInfo!==false&&r.phase===phase.id&&r.kind==='selection')p.require(p.or([w.selectionObservations[r.id],U.predicate(ir,o,w,r)]));for(const r of state.facts||[])if(r.timeScope==='phase'&&r.phase===phase.id&&r.position===undefined)fact(r);
    if(config.honestGoodIdentity!==false)for(const player of state.players){const claim=config.carryForwardClaims===false?player.phaseClaims?.[phase.id]:root.ClockInfo.claimAt(state,player,phase.id);if(claim)p.require(p.implies(p.not(w.evil[player.id-1]),w.roles[player.id-1][ir.ref(claim)]??2));}
    const log=state.publicLog?.phases?.find(h=>h.phase===phase.id);if(log?.deathMode==='names')w.deaths.forEach((lit,i)=>p.require(log.deaths.includes(i+1)?lit:p.not(lit)));else if(log?.deathMode==='count')p.require(p.count(w.deaths,'恰有',log.deathCount));
    if(phase.type==='night')p.require(p.count(w.roles.map((xs,i)=>p.and([w.alive[i],p.or(xs.filter((_,r)=>ir.roles[r].team==='恶魔'))])),'至多',1));
    const statuses=U.statuses(ir,o,w).players;phases.push({phase:phase.id,roles:w.roles,evil:w.evil,statuses});projection.push(...w.roles.flat(),...w.evil,...statuses.flatMap(s=>Object.values(s)));
   }
  }
  return {status:'compiled',ir,p,projection,coverage:{complete:true,allWordsSupported:false,scope:'accepted-input-only',domain:'未知初始身份域、初始全员存活、已接受词条的继续对局状态转换',contract:'unified-v4-state-memory-events',assumptions:['初始身份不重复','初始人数配置明确','初始全员存活，生死及健康由已支持效果推导','继续对局'],policies:ir.notes},decode(values){const yes=new Set(values),truth=x=>x===1||x!==2&&(x<0?!yes.has('v('+(-x)+')'):yes.has('v('+x+')'));return {initialRoles:R.map(xs=>ir.roles[xs.findIndex(truth)].id),phases:phases.map(h=>({phase:h.phase,roles:h.roles.map(xs=>ir.roles[xs.findIndex(truth)].id),alignments:h.evil.map(x=>truth(x)?'邪恶':'善良'),statuses:h.statuses.map(s=>Object.fromEntries(Object.entries(s).map(([k,v])=>[k,truth(v)])))})),actions:actions.filter(a=>truth(a.on)).map(a=>({at:a.at,rule:a.rule,source:a.source,triggered:!!a.triggered,target:a.selected.findIndex(truth)+1,targets:a.slots?[...a.slots.map(xs=>xs.findIndex(truth)).filter(i=>i>=0),...a.selected.flatMap((lit,i)=>truth(lit)&&!a.slots.some(xs=>truth(xs[i]))?[i]:[])].map(i=>i+1):a.selected.flatMap((lit,i)=>truth(lit)?[i+1]:[]),selectedRole:a.variants?ir.roles[a.variants[a.roleSelectors.findIndex(truth)].selectedRole]?.id:undefined})),events:w.events.filter(e=>truth(e.active)).map(e=>({kind:e.kind,at:e.at,target:e.target+1,source:e.source===null?null:e.source+1,mechanism:e.mechanism,winner:e.kind==='forcedWin'?(truth(e.evilWinner)?'evil':'good'):undefined,roleBefore:ir.roles[e.roleBefore.findIndex(truth)].id}))};}};
 }
 async function solve(state,config,factory){
  config={...state.solverConfig,...config};const start=Date.now(),deadline=start+(config.maxMs??10000),results=[];let model,sat,exhausted=false;
  try{model=compile(state,config);if(model.status==='unsupported')return {...model,results:[],exhausted:false,elapsed:Date.now()-start};
   sat=new root.ClockConstraintSAT.ProofSolver(await factory.create({quiet:true}));sat.sync(model.p);
   while(Date.now()<deadline&&results.length<(config.limit??1000)){
    const answer=sat.optimize(model.p,{deadline}),w=answer.Call?.[0]?.Witnesses?.at(-1);if(!w){if(answer.Result==='UNSATISFIABLE'){exhausted=true;break;}continue;}
    results.push(model.decode(w.Value));const yes=new Set(w.Value);sat.clause([...new Set(model.projection.filter(x=>Math.abs(x)>2).map(Math.abs))].map(x=>(yes.has('v('+x+')')?-1:1)*sat.term(x)));
   }
   return {status:exhausted?(results.length?'satisfiable':'impossible'):'limited',exhausted,coverage:model.coverage,results,elapsed:Date.now()-start};
  }catch(e){if(e.code!=='CONSTRAINT_COMPILATION_LIMIT')throw e;return {status:'limited',exhausted:false,coverage:{complete:!!model},results,elapsed:Date.now()-start};}finally{sat?.dispose();}
 }
 function enumerate(state,config={}){
  config={...state.solverConfig,...config};const ir=U.lower(state,config);if(!ir.supported)return {status:'unsupported',issues:ir.issues};state=ir.state;
  const o={...U.concrete,count:(xs,op,n)=>op==='恰有'?xs.filter(Boolean).length===n:op==='至少'?xs.filter(Boolean).length>=n:xs.filter(Boolean).length<=n};
  const started=Date.now(),deadline=started+(config.maxMs??10000),initials=[],used=new Set(),counts={};let interrupted=false;
  function assignInitial(at,ids){
   if(Date.now()>=deadline||initials.length>=(config.maxEnumerationWorlds??100000)){interrupted=true;return;}
   if(at===12){if(ir.acceptInitial(ids))initials.push(ids.slice());return;}
   for(const r of ir.roles){if(r.retired||r.team==='旅行者'||used.has(r.id)||ir.initial[at]&&ir.initial[at]!==r.id||(counts[r.team]||0)>=ir.ranges[r.team][1])continue;
    used.add(r.id);counts[r.team]=(counts[r.team]||0)+1;ids.push(r.id);assignInitial(at+1,ids);ids.pop();counts[r.team]--;used.delete(r.id);if(interrupted)return;
   }
  }
  if(ir.initialValid)assignInitial(0,[]);if(interrupted)return {status:'limited',results:[]};
  let worlds=initials.map(ids=>({initialRoles:ids,roles:ids.map(id=>ir.roles.map(r=>r.id===id)),evil:ids.map((id,i)=>config.initialAlignments?config.initialAlignments[i]==='邪恶':['爪牙','恶魔'].includes(ir.roles[ir.ref(id)].team)),fresh:Array(12).fill(false),instances:Array.from({length:12},(_,i)=>({['initial:'+i]:true})),epochs:Array.from({length:12},()=>({initial:true})),history:[],queued:[],optionalChecks:{},delayed:[],selectionObservations:{},alive:Array(12).fill(true),deaths:Array(12).fill(false),events:[],createdDemon:false,pi:0,leases:[],at:0,phases:[]}));
  const ongoing=w=>{const health=U.statuses(ir,o,w).players,demons=w.roles.some((xs,i)=>w.alive[i]&&xs.some((x,r)=>x&&ir.roles[r].team==='恶魔'));return w.events.filter(e=>e.kind==='forcedWin'&&e.at===w.at).every(e=>!e.active||health.some(s=>e.evilWinner?s.blockEvil:s.blockGood))&&(demons||health.some(s=>s.blockGood))&&(!demons||w.alive.filter(Boolean).length>2||health.some(s=>s.blockEvil));};
  const drainWorld=before=>{let w=before;while(w.queued.length){const e=w.queued[0];w={...w,queued:w.queued.slice(1)};const q=U.bindTrigger(e.q,e.event,e.snapshot,e.healthy);if(e.on&&w.roles[e.source][q.role]&&U.allowed(ir,o,w,q,e.source)){const selected=Array.from({length:12},(_,t)=>U.choiceRange(ir,o,w,q,e.source,t));w=U.transition(ir,o,w,{...q,slots:q.ordered?[0,1].map(k=>selected.map((lit,t)=>lit&&selected.slice(0,t).filter(Boolean).length===k)):null},e.source,selected,true);}}return w;};
  const optionalWorlds=frames=>{const pending=frames.slice(),out=[];while(pending.length){if(Date.now()>=deadline){interrupted=true;return out;}const w=pending.pop(),e=U.optionalCandidate(ir,w);if(!e){out.push(w);continue;}const eligible=U.optionalEligible(ir,o,w,e);pending.push(U.optionalTrigger(ir,o,w,e,false));if(eligible){const yes=drainWorld(U.optionalTrigger(ir,o,w,e,true));if(ongoing(yes))pending.push(yes);}}return out;};
  worlds=worlds.filter(w=>ongoing(w)&&(state.facts||[]).filter(r=>r.timeScope!=='phase').every(r=>U.predicate(ir,o,w,r)));
  for(const event of ir.events){
   worlds=worlds.map(w=>({...w,createdDemon:w.at===event.at?w.createdDemon:false,at:event.at,fresh:w.at===event.at?w.fresh:Array(12).fill(false),deaths:w.pi===event.pi?w.deaths:Array(12).fill(false),pi:event.pi}));
   worlds=optionalWorlds(worlds).map(w=>drainWorld(U.advance(ir,o,w))).filter(ongoing);if(interrupted)return {status:'limited',results:[]};
   if(Date.now()-started>(config.maxMs??10000)||worlds.length>(config.maxEnumerationWorlds??100000))return {status:'limited',results:[]};
   if(event.type==='action'){
    for(let source=0;source<12;source++)worlds=worlds.flatMap(w=>{
     const q=event.rule;if(!(w.alive[source]||U.statuses(ir,o,w).players[source].abilityRetained)||!w.roles[source][q.role]||w.fresh[source]||!U.allowed(ir,o,w,q,source))return [w];const choices=U.variants(ir,q).filter(v=>U.roleAvailable(ir,o,w,v)).flatMap(v=>{const pool=Array.from({length:12},(_,i)=>i).filter(i=>U.choiceRange(ir,o,w,v,source,i));if(!q.choosing)return [{v,targets:pool}];const selections=[];for(let mask=0;mask<2**pool.length;mask++){const targets=pool.filter((_,i)=>mask&(1<<i));if(q.quantityOp==='恰好'?targets.length===q.quantity:q.quantityOp==='至多'?targets.length<=q.quantity:targets.length>=q.quantity){if(q.ordered&&targets.length>=2){for(const first of targets)for(const second of targets)if(first!==second)selections.push({v,targets:[first,second,...targets.filter(t=>t!==first&&t!==second)]});}else selections.push({v,targets});}}return selections;});if(!choices.length)return [w];
     const next=q.optional?[w]:[];for(const {v,targets} of choices){const changed=drainWorld(U.advance(ir,o,U.transition(ir,o,w,{...v,slots:v.ordered?[0,1].map(k=>Array.from({length:12},(_,i)=>targets[k]===i)):null},source,Array.from({length:12},(_,i)=>targets.includes(i)),true)));const row={...changed,initialRoles:w.initialRoles,phases:w.phases};if(ongoing(row))next.push(row);}return optionalWorlds(next);
    });
   }else if(event.type==='execution'){
    const r=event.record,targets=r.execution==='executed'?[r.executed-1]:[null,...Array.from({length:12},(_,i)=>i)];worlds=worlds.flatMap(w=>targets.flatMap(target=>{const e=U.execute(ir,o,w,Array.from({length:12},(_,i)=>i===target),target!==null);if(target!==null){const before=e.prior[target],died=e.fatal[target];if(r.outcome==='died'&&(!before||!died)||r.outcome==='deadBefore'&&before||r.outcome==='survivedAlive'&&(!before||died)||r.outcome==='survived'&&died)return [];}const finished=drainWorld(e.world);return ongoing(finished)?[finished]:[];}));
   }else if(event.type==='boundary'){worlds=worlds.filter(ongoing);
   }else if(event.type==='fact')worlds=worlds.filter(w=>U.predicate(ir,o,w,event.record));
   else if(event.type==='information')worlds=event.record.kind==='selection'?worlds.map(w=>({...w,selectionObservations:{...w.selectionObservations,[event.record.id]:w.evil[event.record.player-1]}})):worlds.filter(w=>config.honestGoodInfo===false||U.informationAllowed(ir,o,w,event.record));
   else{
    const phase=state.phases[event.pi];worlds=worlds.filter(w=>state.records.filter(r=>r.phase===phase.id&&r.kind==='selection').every(r=>config.honestGoodInfo===false||w.selectionObservations[r.id]||U.predicate(ir,o,w,r)));const log=state.publicLog?.phases?.find(h=>h.phase===phase.id);worlds=worlds.filter(w=>!log||log.deathMode==='names'?(!log||w.deaths.every((dead,i)=>dead===log.deaths.includes(i+1))):log.deathMode==='count'?w.deaths.filter(Boolean).length===log.deathCount:true);worlds=worlds.filter(w=>(phase.type!=='night'||w.roles.filter((xs,i)=>w.alive[i]&&xs.some((x,r)=>x&&ir.roles[r].team==='恶魔')).length<=1)&&(state.facts||[]).filter(r=>r.timeScope==='phase'&&r.phase===phase.id&&r.position===undefined).every(r=>U.predicate(ir,o,w,r))&&state.players.every(player=>{const claim=config.carryForwardClaims===false?player.phaseClaims?.[phase.id]:root.ClockInfo.claimAt(state,player,phase.id);return config.honestGoodIdentity===false||!claim||w.evil[player.id-1]||w.roles[player.id-1][ir.ref(claim)];})).map(w=>({...w,phases:[...w.phases,{phase:phase.id,roles:w.roles.map(xs=>ir.roles[xs.findIndex(Boolean)].id),alignments:w.evil.map(x=>x?'邪恶':'善良'),statuses:U.statuses(ir,o,w).players}]}));
   }
  }
  return {status:'complete',results:[...new Map(worlds.map(w=>[JSON.stringify([w.initialRoles,w.phases]),{initialRoles:w.initialRoles.slice(),phases:w.phases}])).values()]};
 }
 root.ClockUnifiedKernel={compile,solve,enumerate};if(typeof module!=='undefined')module.exports=root.ClockUnifiedKernel;
})(globalThis);

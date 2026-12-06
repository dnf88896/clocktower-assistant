(function(root){
 'use strict';
 if(typeof module!=='undefined'&&!globalThis.ClockInfo)require('./information.js');
 // A relational identity abstraction, not an alternative game ruleset. Each
 // changed cell has a fresh variable linked to its predecessor by an equality.
 // Later claims/facts therefore constrain earlier choices in the SAME formula.
 // Hidden health, trigger order and ability instances are checked by ClockSkills.
 const mutations=new Set(['改变角色','改变阵营','交换角色','交换阵营','交换角色和阵营']);
 function compile(state,config={}){
  if(state.records.some(r=>!root.ClockInfo.validReference(r,state.phases)))throw Error('命题引用阶段无效');
  const c=root.ClockConstraintIR.initial(state,config),p=c.p,roles=c.roles,profiles=roles.map(r=>root.ClockRules.compile(r,state.roles)),N=12,notes=new Set(),slots=[],frames=[],checkpoints=[];
  const revives=(config.events||[]).some(e=>e.effect==='复活')||profiles.some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(s=>['复活','首次死亡改为假死'].includes(s.effect))));
  p.deadline=Date.now()+(config.reverseCompileMs??5000);p.maxVariables=config.reverseMaxVariables??500000;
  const and=xs=>p.and(xs),or=xs=>p.or(xs),not=x=>p.not(x),ite=(g,a,b)=>or([and([g,a]),and([not(g),b])]);
  const ref=x=>roles.findIndex(r=>r.id===x||r.name===x),choose=(label,n)=>{const xs=Array.from({length:n},(_,i)=>p.variable([label,i]));p.one(xs);return xs;};
  const point=(x,label)=>x===1||x===2?x:(()=>{const v=p.variable(label);p.require(p.iff(v,x));return v;})();
  let f={roles:c.R,evil:c.evil};const borrowed=profiles.some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(s=>s.effect==='获得指定角色的能力')));
  if(borrowed)notes.add('borrow-instance-provenance-deferred');
  if(config.events?.length)notes.add('manual-events-exact-replay');
  const relevant=[0,...(state.selectionReports||[]).map(r=>state.phases.findIndex(h=>h.id===r.phase)),...state.records.map(r=>state.phases.findIndex(h=>h.id===r.phase)),...(state.facts||[]).filter(r=>r.timeScope==='phase').map(r=>state.phases.findIndex(h=>h.id===r.phase)),...(state.publicLog?.phases||[]).map(r=>state.phases.findIndex(h=>h.id===r.phase)),...state.players.flatMap(x=>Object.keys(x.phaseClaims||{}).map(id=>state.phases.findIndex(h=>h.id===id)))],horizon=Math.max(...relevant);
  let serial=0;const phaseStarts=[],observations=[];
  const borrowers=[];
  for(let r=0;r<roles.length;r++)for(const q of profiles[r].allRules)if(root.ClockRules.steps(q).some(s=>s.effect==='获得指定角色的能力')){
   const selected=revives?roles.map(role=>(q.roleChoice==='镇民角色'&&role.team!=='镇民'||q.roleChoice==='镇民或外来者角色'&&!['镇民','外来者'].includes(role.team)||q.parameter&&q.parameter!=='本次选择的角色'&&ref(q.parameter)>=0&&roles[ref(q.parameter)].id!==role.id)?2:1):choose('reverse-acquisition-'+r,roles.length);
   if(q.parameter&&q.parameter!=='本次选择的角色'&&ref(q.parameter)>=0)p.require(selected[ref(q.parameter)]);
   for(let ri=0;ri<roles.length;ri++)if(q.roleChoice==='镇民角色'&&roles[ri].team!=='镇民'||q.roleChoice==='镇民或外来者角色'&&!['镇民','外来者'].includes(roles[ri].team))p.require(not(selected[ri]));
   // A truthful, once-per-instance role-only selection restricts that SAME
   // abstract acquisition. Health can suppress it, never change its choice.
   if(!revives&&q.maxUses===1)for(const rec of state.records)if(rec.kind==='selection'&&rec.actor===rec.player&&rec.selectedRole&&(!rec.ruleId||rec.ruleId===q.id)&&(!rec.abilityRoleId||rec.abilityRoleId===roles[r].id)){
    const who=rec.player-1;p.require(p.implies(and([not(c.evil[who]),not(c.informationUnrestricted(c.R[who])),c.R[who][r]]),selected[ref(rec.selectedRole)]??2));
   }
   borrowers.push({r,q,selected});
  }
  function transform(q,r,owner,at,trigger=false,eventTarget=null,borrowedFrom=null){
   const steps=root.ClockRules.steps(q).filter(s=>mutations.has(s.effect));if(!steps.length)return;
   if(!trigger&&!borrowedFrom&&(!borrowed||config.reverseNativeOnly!==false)&&(owner<0?f.roles.every(xs=>xs[r]===2):f.roles[owner][r]===2))return;
   const before=f,on=p.variable(['reverse-effect',at,r,owner,q.id,serial++]);
   const actor=owner<0?choose('reverse-actor-'+serial,N):Array.from({length:N},(_,i)=>i===owner?1:2);
   if(!trigger&&!revives&&q.actionLife!=='仅死亡'&&q.actionLife!=='存活或死亡')for(let i=0;i<N;i++)if(unretainedDead.has(i+1))p.require(p.implies(on,not(actor[i])));
   if(!trigger&&!borrowedFrom&&(!borrowed||config.reverseNativeOnly!==false))p.require(p.implies(on,or(actor.map((v,i)=>and([v,before.roles[i][r]])))));
   if(trigger&&!(q.frequency==='每夜首次被玩家能力选择时'&&borrowed)){notes.add('trigger-placement-deferred');p.require(p.implies(on,or(actor.map((v,i)=>and([v,or([before.roles[i][r],...phaseStarts.filter(h=>h.at<=at).map(h=>h.roles[i][r])])])))));}
   const self=['自己'].includes(q.scope),a=self?actor:q.scope==='事件中的玩家'&&eventTarget!==null?Array.from({length:N},(_,i)=>i===eventTarget?1:2):choose('reverse-target-'+serial,N);
   if(trigger){
    if(q.condition==='本能力将导致目标死亡'&&config.reverseNativeOnly!==false)p.require(p.implies(on,or(actor.map((v,i)=>and([v,before.roles[i][r]])))));
    if(q.frequency==='任意玩家死亡前'&&!revives)for(let body=0;body<N;body++)if(deadSoFar.has(body+1))p.require(p.implies(on,not(a[body])));
    for(const condition of q.conditions||[])if(['目标类型','事件玩家类型'].includes(condition.test))p.require(p.implies(on,or(a.map((v,i)=>and([v,or(before.roles[i].filter((_,ri)=>roles[ri].team===condition.value))])))));
    const sourceDeath=root.ClockRules.steps(q).some(e=>['死亡','无视保护死亡'].includes(e.effect)&&e.targetRef==='能力使用者（行动前）'&&(!e.condition||e.condition==='无额外条件')),
     shields=profiles.some(pr=>pr.allRules.some(k=>root.ClockRules.steps(k).some(e=>['按死亡来源保护','不会死亡','保护免受恶魔伤害'].includes(e.effect)))),
     otherCancels=profiles.some((pr,ri)=>pr.triggers.some(k=>(ri!==r||k.id!==q.id)&&root.ClockRules.steps(k).some(e=>e.effect==='取消本次死亡'))),
     targetType=q.conditions?.find(e=>e.test==='目标类型')?.value,
     record=state.publicLog?.phases?.find(h=>h.phase===state.phases[Math.floor(at/10000)].id);
    if(sourceDeath&&!shields&&!otherCancels&&targetType&&targetType!==roles[r].team&&record?.deathMode==='names')p.require(p.implies(on,or(actor.map((v,i)=>record.deaths.includes(i+1)||deadSoFar.has(i+1)?v:2))));
   }
   if(!trigger){
    if(['其他玩家','非旅行者的其他玩家','存活的其他玩家'].includes(q.scope))p.require(p.implies(on,not(or(a.map((v,i)=>and([v,actor[i]]))))));
    if(['目标为恶魔','目标为镇民','目标为外来者','目标为爪牙'].includes(q.condition)){const type=q.condition.slice(3);p.require(p.implies(on,or(a.map((v,i)=>and([v,or(before.roles[i].filter((_,ri)=>roles[ri].team===type))])))));}
    if(['目标为善良阵营','目标为邪恶阵营'].includes(q.condition))p.require(p.implies(on,or(a.map((v,i)=>and([v,q.condition==='目标为邪恶阵营'?before.evil[i]:not(before.evil[i])])))));
   }
   let b=null;if(steps.some(s=>s.effect.startsWith('交换'))){b=q.targetRef==='使用者与所选玩家'?actor:choose('reverse-other-'+serial,N);if(q.quantity===2)p.require(p.implies(on,not(or(a.map((v,i)=>and([v,b[i]]))))));}
   let selectedRole=null;
   if(steps.some(s=>s.effect==='改变角色'&&s.parameter==='本次选择的角色')){
    selectedRole=choose('reverse-role-'+serial,roles.length);
    for(let ri=0;ri<roles.length;ri++)if(q.roleChoice==='镇民角色'&&roles[ri].team!=='镇民'||q.roleChoice==='镇民或外来者角色'&&!['镇民','外来者'].includes(roles[ri].team))p.require(not(selectedRole[ri]));
    if(q.roleChoice?.includes('不在场'))for(let ri=0;ri<roles.length;ri++)p.require(p.implies(and([on,selectedRole[ri]]),not(or(before.roles.map(xs=>xs[ri])))));
   }
   // These are inactive symbolic selectors, not actual game choices. Every
   // reader of actor/targets/selectedRole below is guarded by `on`; the exact
   // verifier still searches real intoxicated/no-effect choices independently.
   // Keep a switch for full-model projection equivalence regression.
   if(config.equivalenceMerging!==false&&config.reverseInactiveCanonicalization!==false){for(const xs of [actor,a,b,selectedRole])if(xs&&xs.some(x=>Math.abs(x)>2)){const first=xs===selectedRole&&q.roleChoice==='镇民或外来者角色'?roles.findIndex(r=>['镇民','外来者'].includes(r.team)):0;if(first>=0)p.require(p.implies(not(on),xs[first]));}}
   for(const step of steps){const old=f,target=step.targetRef==='能力使用者（行动前）'?actor:a;
    if(!['所选玩家','使用者与所选玩家','能力使用者（行动前）',undefined].includes(step.targetRef)){notes.add('object-reference:'+step.targetRef);continue;}
    if(step.effect==='改变角色'){
     const vector=step.parameter==='本次选择的角色'?selectedRole:step.parameter==='能力使用者行动前角色'?roles.map((_,ri)=>or(actor.map((v,i)=>and([v,before.roles[i][ri]])))):roles.map((_,i)=>i===ref(step.parameter)?1:2);
     if(!vector||vector.every(x=>x===2)){notes.add('role-parameter:'+step.parameter);continue;}
     f={...old,roles:old.roles.map((xs,i)=>xs.map((v,ri)=>point(ite(and([on,target[i]]),vector[ri],v),['reverse-cell',serial,i,ri])))};
    }else if(step.effect==='改变阵营'){
     if(!['善良','邪恶','事件来源的阵营'].includes(step.parameter)){notes.add('alignment-parameter:'+step.parameter);continue;}
     const alignment=step.parameter==='事件来源的阵营'?p.variable(['reverse-event-source-alignment',serial]):step.parameter==='邪恶'?1:2;
     f={...old,evil:old.evil.map((v,i)=>point(ite(and([on,target[i]]),alignment,v),['reverse-alignment',serial,i]))};
    }else{
     if(!b){notes.add('missing-swap-target');continue;}
     const fromA=roles.map((_,ri)=>or(old.roles.map((xs,i)=>and([a[i],xs[ri]])))),fromB=roles.map((_,ri)=>or(old.roles.map((xs,i)=>and([b[i],xs[ri]])))),evilA=or(a.map((v,i)=>and([v,old.evil[i]]))),evilB=or(b.map((v,i)=>and([v,old.evil[i]])));
     f={...old};if(step.effect!=='交换阵营')f.roles=old.roles.map((xs,i)=>xs.map((v,ri)=>point(ite(and([on,a[i]]),fromB[ri],ite(and([on,b[i]]),fromA[ri],v)),['reverse-swap',serial,i,ri])));
     if(step.effect!=='交换角色')f.evil=old.evil.map((v,i)=>point(ite(and([on,a[i]]),evilB,ite(and([on,b[i]]),evilA,v)),['reverse-team-swap',serial,i]));
    }
   }
   slots.push({at,owner:owner+1,actor,roleId:roles[r].id,ruleId:q.id,on,a,b,selectedRole,q,before,trigger,borrowedFrom});
  }
  let knownLife=true;const deadSoFar=new Set(),unretainedDead=new Set(),retention=profiles.some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(s=>s.effect==='保留能力')));
  for(let pi=0;pi<=horizon;pi++){
   const phase=state.phases[pi],nodes=[];
   phaseStarts.push({phase:phase.id,at:pi*10000,...f});
   for(let r=0;r<roles.length;r++)for(const q of profiles[r].rules){
    const active=phase.type==='night'?['每晚','每晚（首夜除外）','首夜','你的首个夜晚','每个黎明'].includes(q.frequency)&&!(pi===0&&q.frequency==='每晚（首夜除外）')&&!(pi!==0&&q.frequency==='首夜'):['每个白天','你的首个白天','白天结束时'].includes(q.frequency);
    if(!active)continue;const order=pi===0?roles[r].ability.firstOrder:roles[r].ability.otherOrder,pos=q.position??(q.frequency==='每个黎明'||q.frequency==='白天结束时'?9998:phase.type==='day'?5000:Number.isInteger(order)?order*10:null);if(pos===null)continue;
    if(root.ClockRules.steps(q).some(s=>s.effect==='改变角色类型'))notes.add('dynamic-role-type');
    if(root.ClockRules.steps(q).some(s=>mutations.has(s.effect))){
     nodes.push({q,r,owner:-1,at:pi*10000+pos});
     if(q.scope==='自己')for(const g of borrowers)if(g.r!==r&&(!g.q.roleChoice?.includes('镇民')||['镇民','外来者'].includes(roles[r].team)))for(let body=0;body<N;body++){
      const identityMutable=profiles.some(pr=>pr.allRules.some(k=>root.ClockRules.steps(k).some(e=>['改变角色','交换角色','交换角色和阵营'].includes(e.effect))));
      if(identityMutable||c.R[body][g.r]!==2)nodes.push({q,r,owner:body,at:pi*10000+pos,borrowedFrom:g});
     }
    }
   }
   if(phase.type==='night'&&pi>0&&state.phases[pi-1].type==='day'){
    const priorLog=state.publicLog?.phases?.find(x=>x.phase===state.phases[pi-1].id),dead=priorLog?.deathMode==='names'?priorLog.deaths:priorLog?.deathMode==='count'&&priorLog.deathCount===0?[]:Array.from({length:N},(_,i)=>i+1);
    for(let r=0;r<roles.length;r++)for(const q of profiles[r].triggers)if(q.frequency==='死亡后的当晚立即'&&root.ClockRules.steps(q).some(s=>mutations.has(s.effect))){const pos=0;for(const id of dead)nodes.push({q,r,owner:id-1,at:pi*10000+pos,trigger:true,eventTarget:id-1});}
   }
   if(phase.type==='night'){
    const positions=new Set([0,9998,...nodes.map(n=>n.at%10000),...roles.flatMap(role=>{const order=pi===0?role.ability.firstOrder:role.ability.otherOrder;return Number.isInteger(order)?[order*10]:[];}),...state.records.filter(r=>r.phase===phase.id&&r.position!==undefined).map(r=>r.position)]);
    for(let r=0;r<roles.length;r++)for(const q of profiles[r].triggers)if(q.frequency==='每夜首次被玩家能力选择时'&&root.ClockRules.steps(q).some(s=>mutations.has(s.effect)))for(const pos of positions)nodes.push({q,r,owner:-1,at:pi*10000+pos,trigger:true});
   }
   nodes.sort((a,b)=>a.at-b.at);for(let j=0;j<nodes.length;j++){const n=nodes[j];transform(n.q,n.r,n.owner,n.at,!!n.trigger,n.eventTarget??null,n.borrowedFrom);if(nodes[j+1]?.at!==n.at)checkpoints.push({at:n.at,...f});}
   const log=state.publicLog?.phases?.find(x=>x.phase===phase.id),deaths=log?.deathMode==='names'?log.deaths:log?.deathMode==='count'&&log.deathCount===0?[]:null;
   for(let r=0;r<roles.length;r++)for(const q of profiles[r].triggers)if(root.ClockRules.steps(q).some(s=>mutations.has(s.effect))){
    if(q.frequency==='每夜首次被玩家能力选择时')continue;
    if(q.frequency==='死亡后的当晚立即'&&phase.type!=='night')continue;
    if(q.frequency==='任意玩家死亡前'){
     // The attempted victim may survive a cancellation/replacement and is
     // therefore NOT necessarily in the public list of actual deaths.
     if(q.condition!=='本能力将导致目标死亡'||profiles[r].rules.some(k=>ruleTime(k,r,pi)!==null&&root.ClockRules.steps(k).some(e=>['死亡','无视保护死亡','可能会死亡'].includes(e.effect))))transform(q,r,-1,pi*10000+9998,true,null);
     continue;
    }
    if(deaths?.length===0)continue;
    // This prototype's trigger placement is only a proposal heuristic. Never
    // infer impossibility from its UNSAT; the chronological verifier decides.
    const owners=deaths||Array.from({length:N},(_,i)=>i+1);for(const id of owners)transform(q,r,['任意玩家死亡前','任意玩家死亡后','恶魔死亡后'].includes(q.frequency)?-1:id-1,pi*10000+9998,true,id-1);
   }
   const types=Object.fromEntries(['镇民','外来者','爪牙','恶魔'].map(t=>[t,f.roles.map(xs=>or(xs.filter((_,r)=>roles[r].team===t)))])),v={...f,types};
   if(deaths===null)knownLife=false;else for(const id of deaths)deadSoFar.add(id);
   if(!retention)for(const id of deadSoFar)unretainedDead.add(id);
   if(log?.execution==='executed'&&log.outcome==='died')unretainedDead.add(log.executed);
   if(knownLife&&!revives){
    const livingDemon=f.roles.map((xs,i)=>deadSoFar.has(i+1)?2:or(xs.filter((_,ri)=>roles[ri].team==='恶魔')));
    if(phase.type==='night')p.require(p.count(livingDemon,'至多',1));

   }
   for(const player of state.players){const claim=config.carryForwardClaims===false?player.phaseClaims?.[phase.id]:root.ClockInfo.claimAt(state,player,phase.id);if(claim&&config.honestGoodIdentity!==false)p.require(p.implies(not(f.evil[player.id-1]),c.claimAllowed(f.roles[player.id-1],claim)));}
   for(const fact of state.facts||[])if(fact.timeScope==='phase'&&fact.phase===phase.id){const lit=c.predicate(fact,v);if(lit!==null)p.require(lit);else notes.add('fact-deferred:'+fact.kind);}
   frames.push({phase:phase.id,...f});
  }
  const allFrames=[...phaseStarts,...checkpoints,...frames.map((h,pi)=>({...h,at:pi*10000+9999}))].sort((a,b)=>a.at-b.at);
  const sharedOnce=new Map();for(const s of slots)if(s.q.limit==='每局仅成功一次（整局共享）'){const key=s.q.sharedKey||s.roleId+':'+s.ruleId;if(!sharedOnce.has(key))sharedOnce.set(key,[]);sharedOnce.get(key).push(s.on);}for(const xs of sharedOnce.values())p.require(p.count(xs,'至多',1));
  for(const g of borrowers){g.attempts=[];
   for(let pi=0;pi<=horizon;pi++){
    const h=state.phases[pi],q=g.q,active=h.type==='night'?['每晚','每晚（首夜除外）','首夜','你的首个夜晚','每个黎明'].includes(q.frequency)&&!(pi===0&&q.frequency==='每晚（首夜除外）')&&!(pi!==0&&q.frequency==='首夜'):['每个白天','你的首个白天','白天结束时'].includes(q.frequency);if(!active)continue;
    const order=pi===0?roles[g.r].ability.firstOrder:roles[g.r].ability.otherOrder,pos=q.position??(h.type==='day'?5000:Number.isInteger(order)?order*10:null);if(pos===null)continue;const at=pi*10000+pos,prev=allFrames.filter(h=>h.at<at).at(-1)||phaseStarts[pi];
    for(let body=0;body<N;body++)if(prev.roles[body][g.r]!==2){const lit=p.variable(['reverse-acquisition-attempt',g.r,body,at]);p.require(p.implies(lit,prev.roles[body][g.r]));g.attempts.push({body,at,lit});}
   }
   if(!revives&&g.q.maxUses===1)for(let body=0;body<N;body++)p.require(p.count(g.attempts.filter(a=>a.body===body).map(a=>a.lit),'至多',1));
   for(const rec of state.records)if(rec.kind==='selection'&&rec.actor===rec.player&&rec.selectedRole&&(!rec.ruleId||rec.ruleId===g.q.id)&&(!rec.abilityRoleId||rec.abilityRoleId===roles[g.r].id)){
    const pi=state.phases.findIndex(h=>h.id===rec.phase),body=rec.player-1;if(pi<0||pi>horizon)continue;
    p.require(p.implies(and([not(frames[pi].evil[body]),not(c.informationUnrestricted(frames[pi].roles[body])),frames[pi].roles[body][g.r]]),or(g.attempts.filter(a=>a.body===body&&Math.floor(a.at/10000)===pi).map(a=>a.lit))));
   }
  }
  for(const action of slots.filter(s=>s.borrowedFrom)){
   const g=action.borrowedFrom,body=action.owner-1;
   const attempts=g.attempts.filter(a=>a.body===body&&a.at<action.at&&(root.ClockRules.effectEnd(state,Math.floor(a.at/10000),g.q.duration,a.at,g.q.durationPhases)===null||action.at<root.ClockRules.effectEnd(state,Math.floor(a.at/10000),g.q.duration,a.at,g.q.durationPhases)));
   action.borrowedAvailable=and([g.selected[ref(action.roleId)],or(attempts.map(a=>a.lit)),action.before.roles[body][g.r]]);
   p.require(p.implies(action.on,action.borrowedAvailable));
  }
  function acquired(g,at){return or(g.attempts.filter(a=>a.at<=at).map(a=>a.lit));}
  function presence(v,r,body){return or([v.roles[body][r],...borrowers.map(g=>and([g.selected[r],acquired(g,v.at),v.roles[body][g.r]]))]);}
  function scopeMay(v,q,source,target){
   if(['善良玩家','邪恶玩家','对立阵营玩家'].includes(q.scope))return q.scope==='善良玩家'?not(v.evil[target]):q.scope==='邪恶玩家'?v.evil[target]:p.xor(v.evil[source],v.evil[target]);
   if(q.scope==='非恶魔玩家')return not(or(v.roles[target].filter((_,r)=>roles[r].team==='恶魔')));
   if(q.scope==='邻近玩家')return (source+1)%N===target||(source+N-1)%N===target?1:2;
   if(q.scope==='对座玩家')return (source+N/2)%N===target?1:2;
   if(['存活玩家','存活的其他玩家','存活爪牙','死亡玩家'].includes(q.scope)){
    if(q.scope==='存活的其他玩家'&&source===target)return 2;
    const pi=Math.floor(v.at/10000),past=state.phases.slice(0,pi).map(h=>state.publicLog?.phases?.find(x=>x.phase===h.id)),now=state.publicLog?.phases?.find(x=>x.phase===state.phases[pi]?.id),dead=past.some(h=>h?.deathMode==='names'&&h.deaths.includes(target+1)),complete=past.every(h=>h?.deathMode==='names'||h?.deathMode==='count'&&h.deathCount===0);
    if(!revives&&q.scope!=='死亡玩家'&&dead)return 2;
    if(!revives&&q.scope==='死亡玩家'&&!dead&&complete&&now?.deathMode==='names'&&!now.deaths.includes(target+1))return 2;
    if(q.scope==='存活爪牙')return or(v.roles[target].filter((_,r)=>roles[r].team==='爪牙'));
    return 1;
   }
   if(q.scope==='自己')return source===target?1:2;
   if(['其他玩家','存活的其他玩家','非旅行者的其他玩家'].includes(q.scope))return source===target?2:1;
   if(q.scope==='指定角色'){const r=ref(q.scopeParameter??q.parameter);return r<0?1:v.roles[target][r]??2;}
   if(q.scope==='全部镇民')return or(v.roles[target].filter((_,r)=>roles[r].team==='镇民'));
   if(['左右各最近一名镇民','邻近镇民'].includes(q.scope)){
    if(source===target)return 2;const town=i=>or(v.roles[i].filter((_,r)=>roles[r].team==='镇民'));
    return or([-1,1].map(dir=>{const between=[];for(let k=1;k<N;k++){const at=(source+dir*k+N)%N;if(at===target)return and([town(target),...between.map(i=>not(town(i)))]);between.push(at);}return 2;}));
   }return 1;
  }
  const distortionMemo=new WeakMap();
  function distortion(v,target,abilityOnly=false,registrationOnly=false){
   let align=distortionMemo.get(v.roles);if(!align)distortionMemo.set(v.roles,align=new WeakMap());let cache=align.get(v.evil);if(!cache)align.set(v.evil,cache=new Map());const key=v.at+':'+target+':'+abilityOnly+':'+registrationOnly;
   if(cache.has(key))return cache.get(key);const result=computeDistortion(v,target,abilityOnly,registrationOnly);cache.set(key,result);return result;
  }
  function computeDistortion(v,target,abilityOnly=false,registrationOnly=false){const possible=[];
   if(!registrationOnly&&(config.events||[]).some(e=>e.player===target+1&&['中毒','醉酒'].includes(e.effect)&&e.at<=v.at&&(e.until===null||e.until===undefined||v.at<e.until)))return 1;
   for(let r=0;r<roles.length;r++)for(const q of profiles[r].allRules)for(const step of root.ClockRules.steps(q))if((registrationOnly?['被识别为指定角色／阵营']:abilityOnly?['中毒','醉酒','跳过主动行动']:['中毒','醉酒','必定获得错误信息','被识别为指定角色','被识别为指定阵营']).includes(step.effect)){
    if(q.frequency==='每夜首次被玩家能力选择时'){possible.push(or(Array.from({length:N},(_,body)=>presence(v,r,body))));continue;}
    if(root.ClockRules.steps(q).some(s=>mutations.has(s.effect))&&!(['左右各最近一名镇民','邻近镇民'].includes(q.scope)&&q.quantity===1&&step.effect==='中毒')){
     for(const s of slots.filter(s=>s.roleId===roles[r].id&&s.ruleId===q.id&&s.at<=v.at))possible.push(and([s.on,step.targetRef==='能力使用者（行动前）'?s.actor[target]:s.a[target]]));
     continue;
    }
    const prior=allFrames.filter(h=>h.at<=v.at),trigger=profiles[r].triggers.includes(q);
    for(let body=0;body<N;body++){
     if(step.targetRef==='持有所选角色的玩家'){
      for(const g of borrowers.filter(g=>g.r===r&&g.q.id===q.id))possible.push(and([v.roles[body][r],sourceMayLive(v,body),acquired(g,v.at),or(g.selected.map((x,ri)=>and([x,v.roles[target][ri]])))]));continue;
     }
     const bound=step.sourceBound||q.sourceBound;
     const rawLive=profiles[r].passives.includes(q)||bound==='随来源生效'?presence(v,r,body):or(prior.map(h=>presence(h,r,body)));
     const live=bound==='独立持续'||bound==='来源死亡后仍有效'?rawLive:and([rawLive,sourceMayLive(v,body)]);
      if(live===2)continue;
     if(step.recipientCount!==undefined&&step.targetRef==='使用者与所选玩家'&&target===body){possible.push(live);continue;}
     if(trigger){const matching=[];for(let pi=0;pi<=Math.floor(v.at/10000);pi++){const log=state.publicLog?.phases?.find(x=>x.phase===state.phases[pi].id);if(log?.deathMode==='names'){
       if(['死亡时','夜晚死亡时','被恶魔杀死时','得知自己死亡时'].includes(q.frequency)&&!log.deaths.includes(body+1))continue;
       if(!log.deaths.length)continue;
       for(const dead of log.deaths){const tests=q.conditions||[],type=tests.find(x=>['目标类型','事件玩家类型'].includes(x.test));
        if(tests.some(x=>x.test==='来源是自己')){
         if(log.execution==='executed'&&log.outcome==='died'&&log.executed===dead)continue;
         const killers=profiles[r].allRules.filter(a=>root.ClockRules.steps(a).some(s=>['死亡','无视保护死亡','死亡延迟至黎明','可能会死亡'].includes(s.effect)));
         if(state.phases[pi].type==='day'&&killers.length&&killers.every(a=>['每晚','每晚（首夜除外）','首夜','你的首个夜晚','每个黎明'].includes(a.frequency)))continue;
        }
        // Role, event type and anchored target range must use ONE event view.
        // In particular a persistent poison is chosen around the death event,
        // not around an unrelated current source or a different phase's roles.
        matching.push(or(allFrames.filter(h=>Math.floor(h.at/10000)===pi).map(h=>and([presence(h,r,body),type?or(h.roles[dead-1].filter((_,ri)=>roles[ri].team===type.value)):1,or([scopeMay(h,q,q.anchor==='事件中的玩家'?dead-1:body,target),...(['左右各最近一名镇民','邻近镇民'].includes(q.scope)&&q.quantity===1&&step.effect==='中毒'?[scopeMay(v,q,q.anchor==='事件中的玩家'?dead-1:body,target)]:[])])]))));}
      }else matching.push(1);}
      possible.push(and([live,or(matching)]));
     }else possible.push(and([live,scopeMay(v,q,body,target)]));
    }
   }return or(possible);
  }
  // Successful mutations obey the SAME target range used by source/effect
  // constraints. Same-phase uncertain life remains a relaxation.
  for(const action of slots.filter(s=>!s.trigger))for(let body=0;body<N;body++)for(let target=0;target<N;target++){
   const allowed=action.q.scope==='指定角色'&&(action.q.scopeParameter??action.q.parameter)==='本次选择的角色'&&action.selectedRole?or(action.selectedRole.map((lit,r)=>and([lit,action.before.roles[target][r]]))):scopeMay({...action.before,at:action.at},action.q,body,target);
   p.require(p.implies(and([action.on,action.actor[body],action.a[target]]),allowed));
   if(action.b&&action.q.quantity===2&&action.q.targetRef!=='使用者与所选玩家')p.require(p.implies(and([action.on,action.actor[body],action.b[target]]),allowed));
  }
  // Proven impairment edges are distinct from distortion(), which is only a
  // MAY explanation and must never be negated to disable a real action.
  // Start with unconditional, independent suffixes of successful mutations.
  // Source-bound leases, healing and protection require richer provenance.
  const uncertainStatus=profiles.some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(e=>['清醒且健康','解除中毒','解除醉酒','保护免受恶魔伤害','按死亡来源保护','跳过主动行动'].includes(e.effect))));
  const certainLeases=[];
  for(const slot of slots){
   const ir=root.ClockRules.ruleIR(slot.q);
   if(uncertainStatus||slot.trigger||slot.q.quantity!==1||slot.q.quantityWhenLastCount||ir.steps.length!==2||!mutations.has(ir.steps[0].effect))continue;
   const e=ir.steps[1];
   if(['左右各最近一名镇民','邻近镇民'].includes(slot.q.scope)&&e.effect==='中毒')continue;
   if(!e.impairsAbility||!e.independent||e.conditional||!['所选玩家','能力使用者（行动前）'].includes(e.targetRef))continue;
   // Dynamic release conditions cannot be replaced by an infinite lease.
   if(!['立即','当晚','接下来的游戏时间','即使自身已死亡','直到下个黄昏'].includes(e.duration))continue;
   certainLeases.push({slot,e,end:root.ClockRules.effectEnd(state,Math.floor(slot.at/10000),e.duration,slot.at,e.durationPhases),targets:e.targetRef==='所选玩家'?slot.a:slot.actor});
  }
  for(const action of slots)for(const lease of certainLeases){
   if(lease.slot.at>=action.at||lease.end!==null&&action.at>=lease.end)continue;
   for(let body=0;body<N;body++)p.require(not(and([action.on,action.actor[body],lease.slot.on,lease.targets[body]])));
  }
  notes.add('independent-mutation-impairment-edges:'+certainLeases.length);
  // Public extra deaths need an ability source. An execution does not explain
  // a second victim; optional death is optional only until its outcome is known.
  function ruleTime(q,r,pi){const h=state.phases[pi],allowed=h.type==='night'?['每晚','每晚（首夜除外）','首夜','你的首个夜晚','每个黎明'].includes(q.frequency)&&!(pi===0&&q.frequency==='每晚（首夜除外）')&&!(pi!==0&&q.frequency==='首夜'):['每个白天','你的首个白天','白天结束时'].includes(q.frequency);if(!allowed)return null;const order=pi===0?roles[r].ability.firstOrder:roles[r].ability.otherOrder,pos=q.position??(q.frequency==='每个黎明'||q.frequency==='白天结束时'?9998:h.type==='day'?5000:Number.isInteger(order)?order*10:null);return pos===null?null:pi*10000+pos;}
  const knownDeathBefore=(v,body)=>state.phases.findIndex((h,i)=>i<Math.floor(v.at/10000)&&state.publicLog?.phases?.find(x=>x.phase===h.id)?.deathMode==='names'&&state.publicLog.phases.find(x=>x.phase===h.id).deaths.includes(body+1));
  const lateMemo=new WeakMap();function lateDeath(v,body){let byAlignment=lateMemo.get(v.roles);if(!byAlignment)lateMemo.set(v.roles,byAlignment=new WeakMap());let cache=byAlignment.get(v.evil);if(!cache)byAlignment.set(v.evil,cache=new Map());const key=v.at+':'+body;if(cache.has(key))return cache.get(key);const pi=Math.floor(v.at/10000),causes=[],log=state.publicLog?.phases?.find(x=>x.phase===state.phases[pi].id);
   if(state.phases[pi].type==='day'&&log?.execution==='executed'&&log.executed===body+1&&9997>=v.at%10000)causes.push(1);
   for(let r=0;r<roles.length;r++)for(const q of profiles[r].allRules)for(const e of root.ClockRules.steps(q))if(['死亡','无视保护死亡','死亡延迟至黎明','可能会死亡'].includes(e.effect)){
    if(profiles[r].triggers.includes(q)){if(q.condition!=='本能力将导致目标死亡')for(let actor=0;actor<N;actor++)causes.push(presence(v,r,actor));continue;}
    const at=ruleTime(q,r,pi);if(at===null)continue;
    let late=at>=v.at;if(e.effect==='死亡延迟至黎明')late=pi*10000+9998>=v.at;
    if(e.effect==='可能会死亡'&&!['下个白天','下个白天和夜晚'].includes(e.duration))late=true;
    if(late){const before={...(allFrames.filter(h=>h.at<at).at(-1)||phaseStarts[pi]),at};for(let actor=0;actor<N;actor++)causes.push(and([presence(before,r,actor),scopeMay(before,q,actor,body)]));}
   }
   if(state.phases[pi].type==='night')for(const s of slots.filter(s=>Math.floor(s.at/10000)===pi&&root.ClockRules.steps(s.q).some(e=>e.effect==='替代本夜死亡结算'))){
    const control=root.ClockRules.steps(s.q).find(e=>e.effect==='替代本夜死亡结算');if(control.condition!=='创造了恶魔'){causes.push(s.on);continue;}
    const chosenDemon=s.selectedRole?or(s.selectedRole.filter((_,r)=>roles[r].team==='恶魔')):2,wasDemon=or(s.a.map((x,i)=>and([x,or(s.before.roles[i].filter((_,r)=>roles[r].team==='恶魔'))])));causes.push(and([s.on,chosenDemon,not(wasDemon)]));
   }
   const result=or(causes);cache.set(key,result);return result;
  }
  function sourceMayLive(v,body){if(revives)return 1;const pi=Math.floor(v.at/10000),priorDeath=knownDeathBefore(v,body),logNow=state.publicLog?.phases?.find(x=>x.phase===state.phases[pi].id),currentDeath=logNow?.deathMode==='names'&&logNow.deaths.includes(body+1),death=priorDeath>=0?priorDeath:currentDeath?pi:-1;if(death<0)return 1;
   if(priorDeath<0&&v.at%10000===0)return 1;
   const life=priorDeath<0?lateDeath(v,body):2;
   const log=state.publicLog.phases.find(x=>x.phase===state.phases[death].id),possibilities=[];
   for(let r=0;r<roles.length;r++)for(const q of profiles[r].allRules)if(root.ClockRules.steps(q).some(e=>e.effect==='保留能力')){
    if(q.conditions?.some(x=>x.test==='来源是自己')&&log.execution==='executed'&&log.outcome==='died'&&log.executed===body+1)continue;
    const targetType=q.conditions?.find(x=>['目标类型','事件玩家类型'].includes(x.test))?.value,targetMatches=targetType?or(v.roles[body].filter((_,ri)=>roles[ri].team===targetType)):1;
    for(let source=0;source<N;source++){
     // Retention cannot bootstrap a closed circle of dead sources. Keep the
     // conservative extra chain option only for a type another retainer accepts.
     let sourceAlive=knownDeathBefore(v,source)<0?1:2;
     if(sourceAlive===2&&profiles.some(pr=>pr.allRules.some(k=>root.ClockRules.steps(k).some(e=>e.effect==='保留能力')&&!k.conditions?.some(x=>['目标类型','事件玩家类型'].includes(x.test)&&x.value!==roles[r].team))))sourceAlive=1;
     possibilities.push(and([targetMatches,sourceAlive,presence(v,r,source),or(allFrames.filter(h=>Math.floor(h.at/10000)===death).map(h=>presence(h,r,source)))]));
    }
   }return or([life,...possibilities]);
  }
  for(let pi=0;pi<=horizon;pi++)if(state.phases[pi].type==='day'){
   const log=state.publicLog?.phases?.find(h=>h.phase===state.phases[pi].id);if(log?.deathMode!=='names')continue;
   const uncertainExecution=[];
   for(const victim of log.deaths){if(log.execution==='executed'&&log.executed===victim&&!["survived","survivedAlive","deadBefore"].includes(log.outcome))continue;const causes=[];
    if(!log.execution||log.execution==='unknown'){const e=p.variable(['possible-public-execution',pi,victim]);uncertainExecution.push(e);causes.push(e);}
    for(let r=0;r<roles.length;r++)for(const q of profiles[r].allRules)for(const effect of root.ClockRules.steps(q))if(['死亡','无视保护死亡','死亡延迟至黎明','可能会死亡'].includes(effect.effect)){
     if(profiles[r].triggers.includes(q)){
      if(q.condition==='本能力将导致目标死亡'&&!profiles[r].rules.some(k=>ruleTime(k,r,pi)!==null&&root.ClockRules.steps(k).some(e=>['死亡','无视保护死亡','可能会死亡'].includes(e.effect))))continue;
      for(let body=0;body<N;body++)causes.push(presence({...phaseStarts[pi],at:pi*10000},r,body));continue;
     }
     for(let earlier=0;earlier<=pi;earlier++){const at=ruleTime(q,r,earlier);if(at===null)continue;
      if(effect.effect!=='可能会死亡'&&earlier!==pi)continue;
      if(effect.effect==='可能会死亡'){
       if(['立即','本阶段','当晚'].includes(effect.duration)&&earlier!==pi)continue;
       if(['下个白天','下个白天和夜晚'].includes(effect.duration)&&state.phases.findIndex((h,i)=>i>earlier&&h.type==='day')!==pi)continue;
       if(effect.duration==='直到下个黄昏'&&state.phases.findIndex((h,i)=>i>earlier&&h.type==='night')>=0&&state.phases.findIndex((h,i)=>i>earlier&&h.type==='night')<=pi)continue;
      }
      const v={...(allFrames.filter(h=>h.at<at).at(-1)||phaseStarts[earlier]),at};for(let body=0;body<N;body++){
       let continuation=1;if(effect.effect==='可能会死亡'&&effect.sourceBound!=='独立持续'&&q.sourceBound!=='独立持续'){
        const eventFrames=allFrames.filter(h=>Math.floor(h.at/10000)===pi);continuation=or(eventFrames.map(h=>and([presence(h,r,body),effect.sourceBound==='来源死亡后仍有效'||q.sourceBound==='来源死亡后仍有效'?1:sourceMayLive(h,body)])));
       }
       causes.push(and([presence(v,r,body),scopeMay(v,q,body,victim-1),continuation]));
      }
     }
    }p.require(or(causes));
   }
   if(uncertainExecution.length)p.require(p.count(uncertainExecution,'至多',1));
  }
  const passiveImpairMemo=new WeakMap();
  function certainPassiveImpair(v,target){
   if(revives||uncertainStatus||(config.events||[]).some(e=>['死亡','复活','保护免受恶魔伤害','解除中毒','解除醉酒','清醒且健康'].includes(e.effect)))return 2;
   let align=passiveImpairMemo.get(v.roles);if(!align)passiveImpairMemo.set(v.roles,align=new WeakMap());let cache=align.get(v.evil);if(!cache)align.set(v.evil,cache=new Map());const key=v.at+':'+target;if(cache.has(key))return cache.get(key);
   const pi=Math.floor(v.at/10000),logs=state.phases.slice(0,pi+1).map(h=>state.publicLog?.phases?.find(x=>x.phase===h.id)),causes=[];
   if(logs.every(h=>h?.deathMode==='names'))for(let r=0;r<roles.length;r++)for(const q of profiles[r].passives){
    if(q.condition!=='无额外条件'||q.conditions?.length||q.choice!=='无需选择'||!['指定角色','自己','全部镇民','左右各最近一名镇民'].includes(q.scope))continue;
    if(!root.ClockRules.steps(q).some(e=>['中毒','醉酒'].includes(e.effect)&&e.targetRef==='所选玩家'))continue;
    for(let source=0;source<N;source++)if(!logs.some(h=>h.deaths.includes(source+1)))causes.push(and([v.roles[source][r],not(distortion(v,source,true)),scopeMay(v,q,source,target)]));
   }
   const result=or(causes);cache.set(key,result);return result;
  }
  for(const action of slots.filter(s=>!s.trigger)){
   const v={...action.before,at:action.at};for(let body=0;body<N;body++)p.require(p.implies(and([action.on,action.actor[body]]),not(certainPassiveImpair(v,body))));
   if(action.borrowedFrom){const g=action.borrowedFrom,body=action.owner-1,possible=g.attempts.filter(a=>a.body===body&&a.at<action.at).map(a=>{const at={...(allFrames.filter(h=>h.at<a.at).at(-1)||phaseStarts[Math.floor(a.at/10000)]),at:a.at};return and([a.lit,not(certainPassiveImpair(at,body))]);});p.require(p.implies(action.on,or(possible)));}
  }
  for(let i=0;i<slots.length;i++){const action=slots[i];if(action.trigger||action.borrowedFrom)continue;
   for(const prior of slots.slice(0,i).filter(s=>s.at===action.at&&['改变角色','交换角色','交换角色和阵营'].includes(s.q.effect)&&['所选玩家','能力使用者（行动前）','使用者与所选玩家'].includes(s.q.targetRef)))for(let body=0;body<N;body++){
    const affected=prior.q.targetRef==='能力使用者（行动前）'?prior.actor[body]:prior.b?or([prior.a[body],prior.b[body]]):prior.a[body];
    p.require(not(and([action.on,action.actor[body],prior.on,affected,not(prior.before.roles[body][ref(action.roleId)])])));
   }
  }
  // Native alignment-only scripts preserve identity uniqueness, so one batch
  // per role is sufficient here. Do not extend this mandatory rule to borrowed
  // or duplicated role instances without enumerating their separate actions.
  const stableIdentity=!profiles.some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(e=>['改变角色','交换角色','交换角色和阵营','改变角色类型'].includes(e.effect))));
  if(stableIdentity&&!revives)for(const g of borrowers){
   const q=g.q;if(q.scope!=='自己'||q.choice!=='你选择'||q.optionalActivation||q.condition!=='无额外条件'||q.conditions?.length||q.maxUses!==1)continue;
   for(const a of g.attempts){const v={...(allFrames.filter(h=>h.at<a.at).at(-1)||phaseStarts[Math.floor(a.at/10000)]),at:a.at},spent=or(g.attempts.filter(b=>b.body===a.body&&b.at<a.at).map(b=>b.lit));
    p.require(p.implies(and([v.roles[a.body][g.r],sourceMayLive(v,a.body),not(distortion(v,a.body,true)),not(spent)]),a.lit));
   }
  }
  for(const action of slots){
   const q=action.q;if(action.trigger||q.effect!=='改变阵营'||q.optionalActivation||q.choice!=='你选择'||q.quantity!==1||q.quantityWhenLastCount||q.quantityOp!=='恰好'||q.condition!=='无额外条件'||q.conditions?.length||q.maxUses||q.limit!=='无额外限制')continue;
   for(let body=0;body<N;body++){
    const view={...action.before,at:action.at},unique=action.borrowedFrom?(stableIdentity&&!profiles.some(pr=>pr.allRules.some(k=>root.ClockRules.steps(k).some(e=>e.effect==='失去额外能力')))?1:2):p.count(view.roles.map(xs=>xs[ref(action.roleId)]),'恰有',1),sameTimeChange=slots.some(other=>other!==action&&other.at===action.at&&root.ClockRules.steps(other.q).some(e=>['改变角色','交换角色','交换角色和阵营'].includes(e.effect))),available=or(Array.from({length:N},(_,target)=>scopeMay(view,q,body,target)));
    p.require(p.implies(and([action.borrowedFrom?(body===action.owner-1?action.borrowedAvailable:2):view.roles[body][ref(action.roleId)],sourceMayLive(view,body),not(distortion(view,body,true)),unique,sameTimeChange?2:1,available]),action.on));
   }
  }
  for(const s of slots){const q=s.q,ri=ref(s.roleId),pi=Math.floor(s.at/10000),log=state.publicLog?.phases?.find(x=>x.phase===state.phases[pi].id);
   if(!s.trigger||q.frequency==='任意玩家死亡前')p.require(p.implies(s.on,or(s.actor.map((v,body)=>and([v,sourceMayLive({...s.before,at:pi*10000},body)])))));
   if(s.trigger||q.optionalActivation||q.choice!=='你选择'||q.condition!=='无额外条件'||q.conditions?.length||q.maxUses||q.limit!=='无额外限制'||q.effect!=='改变角色'||!q.roleChoice?.includes('不在场')||q.quantity!==1||q.quantityWhenLastCount||q.quantityOp!=='恰好'||!['玩家','全部玩家','自己','其他玩家','非旅行者的其他玩家','存活玩家'].includes(q.scope))continue;
   const stableAlive=body=>!revives&&log?.deathMode==='names'&&!log.deaths.includes(body+1)&&state.phases.slice(0,pi).every(h=>{const past=state.publicLog?.phases?.find(x=>x.phase===h.id);return past?.deathMode==='names'&&!past.deaths.includes(body+1);});
   const available=roles.length>N?1:or(roles.map((_,r)=>not(or(s.before.roles.map(xs=>xs[r])))));
   for(let body=0;body<N;body++){
    let alive=stableAlive(body)?1:2;
    if(alive===2&&!revives&&log?.deathMode==='names'&&state.phases.slice(0,pi).every(h=>{const past=state.publicLog?.phases?.find(x=>x.phase===h.id);return past?.deathMode==='names'&&!past.deaths.includes(body+1);})){const early=[];
     for(let r=0;r<roles.length;r++)for(const rule of profiles[r].rules)for(const effect of root.ClockRules.steps(rule))if(['死亡','无视保护死亡','死亡延迟至黎明','可能会死亡'].includes(effect.effect)){
      const at=ruleTime(rule,r,pi);if(at===null)continue;let possible=at<=s.at;
      if(effect.effect==='死亡延迟至黎明')possible=pi*10000+9998<=s.at;
      if(effect.effect==='可能会死亡'&&['下个白天','下个白天和夜晚'].includes(effect.duration))possible=state.phases[pi].type==='day';
      if(possible)for(let actor=0;actor<N;actor++)early.push(and([presence({...s.before,at:s.at},r,actor),scopeMay(s.before,rule,actor,body)]));
     }
     if(state.phases[pi].type==='day'&&log.execution==='executed'&&log.executed===body+1&&pi*10000+9997<=s.at)early.push(1);
     if(state.phases[pi].type==='day'&&profiles.some(pr=>pr.allRules.some(k=>root.ClockRules.steps(k).some(e=>e.effect==='可能会死亡'))))early.push(1);
     for(const control of slots.filter(x=>Math.floor(x.at/10000)===pi&&x.at<s.at&&root.ClockRules.steps(x.q).some(e=>e.effect==='替代本夜死亡结算')))early.push(control.on);
     if(early.length&&profiles.some(pr=>pr.triggers.some(k=>root.ClockRules.steps(k).some(e=>['死亡','无视保护死亡'].includes(e.effect)))))early.push(1);
     if((config.events||[]).some(e=>e.effect==='死亡'&&e.player===body+1&&e.at<=s.at&&Math.floor(e.at/10000)===pi))early.push(1);
     alive=not(or(early));
    }
    if(alive!==2)p.require(p.implies(and([alive,available,s.before.roles[body][ri],not(distortion({...s.before,at:s.at},body,true))]),s.on));
   }
  }
  const referenceViews=new Map(),hasRegistrationWords=profiles.some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(e=>e.effect.startsWith('被识别为'))));
  function infoPredicate(rec,acquisitionView){
   if(rec.kind==='outsiderBaseline'&&hasRegistrationWords){notes.add('initial-registration-exact-replay');return null;}
   if(state.roles.some(r=>r.ability.informationMarks?.length)&&root.ClockInfo.usesAbilityMarks(rec))return null;
   if(rec.kind==='infoPair'){const xs=root.ClockInfo.members(rec).map(m=>infoPredicate(m,acquisitionView));return xs.some(x=>x===null)?null:p.xor(...xs);}
   if(!rec.referencePhase)return c.predicate(rec,acquisitionView);
   // Historical registration witnesses are decided by chronological replay.
   if(hasRegistrationWords){notes.add('historical-registration-exact-replay');return null;}
   let view=referenceViews.get(rec.referencePhase);if(!view){const pi=state.phases.findIndex(h=>h.id===rec.referencePhase),h=frames[pi];if(!h)return null;view={...h,at:pi*10000+9999,types:Object.fromEntries(['镇民','外来者','爪牙','恶魔','旅行者'].map(t=>[t,h.roles.map(xs=>or(xs.filter((_,ri)=>roles[ri].team===t)))]))};referenceViews.set(rec.referencePhase,view);}
   return c.predicate(rec,view);
  }
  for(const rec of config.reverseInformation===false?[]:state.records){if(rec.kind==='custom'||['selection','abnormalCount','action','roleEvent','state'].includes(rec.kind)||rec.choiceLink)continue;
   const pi=state.phases.findIndex(h=>h.id===rec.phase);if(pi<0||pi>horizon)continue;
   const acquired=state.records.filter(x=>x.kind==='selection'&&x.actor===rec.player&&x.selectedRole&&state.phases.findIndex(h=>h.id===x.phase)>=0&&state.phases.findIndex(h=>h.id===x.phase)<=pi&&borrowers.some(g=>(!x.abilityRoleId||x.abilityRoleId===roles[g.r].id)&&(!x.ruleId||x.ruleId===g.q.id)&&(!['立即','本阶段','当晚'].includes(g.q.duration)||x.phase===rec.phase))).sort((a,b)=>state.phases.findIndex(h=>h.id===a.phase)-state.phases.findIndex(h=>h.id===b.phase)).at(-1),claim=root.ClockInfo.claimAt(state,state.players[rec.player-1],rec.phase),ri=ref(rec.timingRoleId||acquired?.selectedRole||claim),role=roles[ri];
   const order=pi===0?role?.ability.firstOrder:role?.ability.otherOrder,at=pi*10000+(rec.position??(state.phases[pi].type==='day'?9998:Number.isInteger(order)?order*10:9998)),v={...allFrames.filter(h=>h.at<=at).at(-1),at};
   const registrationMay=or(root.ClockInfo.relevant(rec).map(body=>distortion(v,body,false,true))),lit=infoPredicate(rec,v);if(lit===null){notes.add('information-predicate-deferred:'+rec.kind);continue;}
   if(config.honestGoodInfo!==false){
    p.require(or([v.evil[rec.player-1],c.informationUnrestricted(v.roles[rec.player-1]),distortion(v,rec.player-1),registrationMay,lit]));
    for(let r=0;r<roles.length;r++)for(const q of profiles[r].passives)if(q.condition==='无额外条件'&&!q.conditions?.length)for(const step of root.ClockRules.steps(q))if(['必定获得错误信息','必定获得正确信息'].includes(step.effect)&&step.targetRef==='所选玩家'){
     for(let body=0;body<N;body++){
      const alive=!revives&&state.phases.slice(0,pi+1).every(h=>{const log=state.publicLog?.phases?.find(x=>x.phase===h.id);return log?.deathMode==='names'&&!log.deaths.includes(body+1);});if(!alive)continue;
      const gate=and([not(v.evil[rec.player-1]),v.roles[body][r],scopeMay(v,q,body,rec.player-1),not(distortion(v,body,true))]);
      const required=step.effect==='必定获得正确信息'?lit:rec.kind==='infoPair'?and(root.ClockInfo.members(rec).map(member=>not(infoPredicate(member,v)??1))):not(lit);p.require(p.implies(and([gate,not(registrationMay),not(c.informationUnrestricted(v.roles[rec.player-1]))]),required));
     }
    }
   }observations.push({id:rec.id,at,truth:lit,view:v,record:rec});
  }
  function possibleWinBlock(frame,pi,effect){
   const blockers=profiles.flatMap((pr,r)=>pr.allRules.filter(q=>root.ClockRules.steps(q).some(e=>e.effect===effect)).map(q=>({r,q})));
   // Non-passive grants and acquired abilities need lease-instance semantics.
   if(blockers.length&&borrowed)return 1;
   return or(blockers.flatMap(({r,q})=>{
    if(q.frequency!=='持续生效')return [1];
    let condition=1;
    if(q.condition==='指定角色存活')condition=or(frame.roles.map((xs,i)=>phaseDead[pi].has(i+1)?2:xs[ref(q.conditionParameter??q.parameter)]??2));
    return frame.roles.map((xs,body)=>{
     if(phaseDead[pi].has(body+1)&&!retention)return 2;
     const knownImpaired=or(certainLeases.filter(l=>l.slot.at<pi*10000+9999&&(l.end===null||pi*10000+9999<l.end)).map(l=>and([l.slot.on,l.targets[body]])));
     const manualImpaired=!uncertainStatus&&(config.events||[]).some(e=>e.player===body+1&&['中毒','醉酒'].includes(e.effect)&&e.at<=pi*10000+9999&&(e.until==null||e.until>pi*10000+9999));
     return and([xs[r],condition,manualImpaired?2:not(knownImpaired)]);
    });
   }));
  }
  const phaseDead=[];{
   const dead=new Set();let known=true;
   for(let pi=0;pi<frames.length;pi++){
    const log=state.publicLog?.phases?.find(x=>x.phase===state.phases[pi].id);if(log?.deathMode==='names')for(const id of log.deaths)dead.add(id);else if(!(log?.deathMode==='count'&&log.deathCount===0))known=false;
    phaseDead.push(new Set(dead));
    if(!known||revives||!root.ClockEndgame.evidence(state,config).continuesAfter(pi))continue;
    // Explicit manual life events require a separate dynamic-life encoding.
    if((config.events||[]).some(e=>['死亡','复活'].includes(e.effect)))continue;
    const h=frames[pi],demons=h.roles.map((xs,i)=>dead.has(i+1)?2:or(xs.filter((_,r)=>roles[r].team==='恶魔')));
    p.require(or([...demons,possibleWinBlock(h,pi,'阻止善良阵营获胜')]));
    if(N-dead.size<=2)p.require(or([not(or(demons)),possibleWinBlock(h,pi,'阻止邪恶阵营获胜')]));
   }
  }
  // Necessary bounds from one shared information ledger. This is a lower
  // bound, not a fabricated complete count: unobserved activities may add to it.
  // Registration can change perceived truth without an actual abnormality.
  const registrations=profiles.some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(e=>e.effect.startsWith('被识别为'))));
  let mathBounds=0;
  if(!registrations&&config.honestGoodInfo!==false)for(const rec of state.records.filter(r=>r.kind==='abnormalCount')){
   const pi=state.phases.findIndex(h=>h.id===rec.phase);if(pi<0||pi>horizon)continue;
   const claim=root.ClockInfo.claimAt(state,state.players[rec.player-1],rec.phase),ri=ref(rec.timingRoleId||claim),role=roles[ri],order=pi===0?role?.ability.firstOrder:role?.ability.otherOrder;
   // Ambiguous acquired timing is left to the exact verifier.
   const at=pi*10000+(rec.position??(state.phases[pi].type==='day'?9998:Number.isInteger(order)?order*10:9998)),v={...allFrames.filter(h=>h.at<=at).at(-1),at},range=root.ClockMath.windowRange(state.phases,pi,at,rec.details);
   const noAcquisition=not(or(borrowers.map(g=>acquired(g,at)))),counts=[];
   for(let body=0;body<N;body++){
    if(body===rec.player-1)continue;
    const events=observations.filter(o=>o.record.player===body+1&&o.at>=range.start&&o.at<=range.end).map(o=>{
     const selfPossible=or(profiles.flatMap((pr,r)=>pr.allRules.some(q=>root.ClockRules.steps(q).some(e=>['中毒','醉酒','必定获得错误信息'].includes(e.effect)))?[o.view.roles[body][r]]:[]));
     return and([not(o.view.evil[body]),not(c.informationUnrestricted(o.view.roles[body])),not(o.truth),not(selfPossible)]);
    });counts.push(or(events));
   }
   const healthy=and([not(v.evil[rec.player-1]),not(c.informationUnrestricted(v.roles[rec.player-1])),not(distortion(v,rec.player-1)),noAcquisition]);
   p.require(p.implies(healthy,p.count(counts,'至多',rec.resultNumber)));mathBounds++;
  }
  notes.add('mathematics-shared-information-lower-bounds:'+mathBounds);
  const resourceBounds=root.ClockCausal?.necessaryNightResources(state,config,{p,roles,profiles,frames,predicate:infoPredicate,informationUnrestricted:c.informationUnrestricted});if(resourceBounds?.enabled)notes.add('necessary-night-resources:'+resourceBounds.clauses+':'+resourceBounds.states);
  notes.add('health-death-usage-and-information-exact-replay');
  const projection=[...c.R.flat(),...[...frames,...checkpoints].flatMap(h=>[...h.roles.flat(),...h.evil])];
  const last=frames.at(-1),finalDemons=last.roles.map((xs,i)=>knownLife&&!revives&&deadSoFar.has(i+1)?2:or(xs.filter((_,r)=>roles[r].team==='恶魔'))),goals=[...finalDemons.filter(x=>x!==2),not(or(finalDemons))];
  return {p,R:c.R,roles,frames,checkpoints,slots,observations,goals,finalDemons,notes:[...notes],canProveImpossible:false,projection,
   decode(values){const yes=new Set(values),truth=x=>x===1||x!==2&&(x<0?!yes.has('v('+(-x)+')'):yes.has('v('+x+')')),decode=h=>({phase:h.phase,at:h.at,roles:h.roles.map(xs=>roles[xs.findIndex(truth)]?.id),alignments:h.evil.map(x=>truth(x)?'邪恶':'善良')});return {initialRoles:c.decode(values),phases:frames.map(decode),checkpoints:checkpoints.map(decode),choices:slots.filter(s=>truth(s.on)).map(s=>({at:s.at,owner:s.actor.findIndex(truth)+1,roleId:s.roleId,ruleId:s.ruleId,targets:[...new Set([...s.a.flatMap((v,i)=>truth(v)?[i+1]:[]),...(s.b&&s.ruleId!==undefined&&s.actor!==s.b?s.b.flatMap((v,i)=>truth(v)?[i+1]:[]):[])])],selectedRole:s.selectedRole?roles[s.selectedRole.findIndex(truth)]?.id:null}))};}
  };
 }
 function verifier(state,proposal,config={},accept=()=>{},budget=()=>true){
  const c=root.ClockSolver.context(state,config),roles=proposal.initialRoles.map(id=>c.roles.find(r=>r.id===id)),a=roles.map(r=>c.roles.indexOf(r)),frames=new Map(proposal.phases.map(h=>[h.phase,h]));let found=0;
  const check=snapshot=>{const h=frames.get(snapshot.phase);return !h||h.roles.every((id,i)=>id===snapshot.roles[i])&&h.alignments.every((v,i)=>v===snapshot.alignments[i]);};
  const callback=runtime=>{const w=runtime.world;if(!w.phaseIdentities.every(check))return;found++;const sc=root.ClockSolver.score(a,{...c,runtime},true);accept({initialRoles:proposal.initialRoles,roles:w.roles.map(r=>r.id),phaseIdentities:w.phaseIdentities,currentIdentityKnown:true,projectionKind:'verified',unmodeledBranch:false,whiteboardNotes:w.whiteboardNotes,errors:sc.cost,modeledErrors:sc.cost,unchecked:sc.unknown.size,processStatus:'verified',processReasons:[],errorPlayers:sc.errorPlayers,claimErrorPlayers:sc.claimErrorPlayers,informationErrorPlayers:sc.informationErrorPlayers,wrongRecords:sc.wrongRecords,uncheckedRecords:sc.uncheckedRecords,witness:{actions:w.actions,events:w.events,observations:w.observations,observationTimes:w.observationTimes,informationSources:w.informationSources,changes:w.changes,marks:w.markWitness||[],registrations:w.registrationWitness,mathDetails:w.mathDetails||[],abnormalEvents:w.abnormalEvents||[]}});};
  const checkpoints=new Map((proposal.checkpoints||[]).map(h=>[h.at,h]));
  const identityConstraint=(world,at)=>{const h=checkpoints.get(at);return !h||h.roles.every((id,i)=>id===world.roles[i].id)&&h.alignments.every((v,i)=>v===world.alignments[i]);};
  const obligations=state.records.filter(r=>r.kind==='selection'&&r.actor===r.player&&r.selectedRole&&r.ruleId&&r.abilityRoleId);
  const abilitiesCanRevive=state.roles.some(r=>root.ClockRules.compile(r,state.roles).allRules.some(q=>root.ClockRules.steps(q).some(s=>s.effect==='复活')))||(config.events||[]).some(e=>e.effect==='复活');
  const choiceConstraint=(meta,choice)=>{
   if(config.reversePinChoices===false)return true;
   const expected=(proposal.choices||[]).find(x=>x.owner===meta.source+1&&x.roleId===meta.abilityRoleId&&x.ruleId===meta.q.id&&Math.floor(x.at/10000)===Math.floor(meta.at/10000));
   if(expected&&(!choice.activated||expected.selectedRole&&choice.selectedRole?.id!==expected.selectedRole||expected.targets.length!==choice.targets.length||!expected.targets.every(x=>choice.targets.includes(x-1))))return false;
   if(!abilitiesCanRevive&&meta.q.maxUses===1&&!root.ClockInfo.informationUnrestricted(meta.world.roles[meta.source]))for(const rec of obligations)if(rec.actor===meta.source+1&&rec.ruleId===meta.q.id&&rec.abilityRoleId===meta.abilityRoleId){if(rec.phase!==meta.phase.id&&choice.activated)return false;}
   return true;
  };
  // Phase/role goals are new readers of concrete role labels. Disable label
  // orbit merging here until its static reference scanner understands them.
  const cfg={...config,roleChoiceMerging:false,phaseConstraint:check,identityConstraint,choiceConstraint,factValue:(r,runtime)=>root.ClockSolver.evaluate(r,a,{...c,runtime})};
  const measure=fn=>{const start=performance.now();try{return fn();}finally{const metrics=config._reverseMetrics;if(metrics){const key=config._reverseMetricsStage==='prefix'?'prefixProofMs':'verificationMs';metrics[key]=(metrics[key]||0)+performance.now()-start;}}};
  const advance=out=>out.resume?(next,moreBudget=budget)=>{const resumed=measure(()=>out.resume({...cfg,...next},callback,moreBudget));return {...resumed,resume:advance(resumed)};}:undefined;
  const out=measure(()=>root.ClockSkills.search(state,roles,cfg,callback,budget));
  return {out,found,resume:advance(out)};
 }
 async function solvePrimary(state,config={},factory,emit=()=>{}){
  const start=Date.now(),deadline=config.unlimitedTime&&config.searchEngine!=='hybrid'?Infinity:start+(config.maxMs??60000),rows=new Map(),pending=[],prefixCache=new Map(),families=new Set(),novelty=[],stats={proposals:0,verified:0,rejected:0,limited:0,skillNodes:0,variables:0,prefixHits:0,prefixRejected:0,prefixNodes:0,prefixProofMs:0,verificationMs:0,satMs:0};config={...config,_reverseMetrics:stats};const prefixBudgetMs=config.reversePrefixProof===true?Infinity:config.reversePrefixProof===false?0:Math.max(0,config.reversePrefixBudgetMs??Math.min(3000,(config.maxMs??60000)*0.05));stats.prefixBudgetMs=Number.isFinite(prefixBudgetMs)?prefixBudgetMs:0;let model,sat,firstResultMs=null,proposalExhausted=false;const trace=(event,proposal,extra={})=>{if(config.reverseDiagnostics)(stats.trace??=[]).push({event,elapsed:Date.now()-start,proposal,...extra});};
  const key=row=>JSON.stringify([row.initialRoles,row.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses))]);
  const accept=row=>{stats.verified++;const k=key(row),old=rows.get(k);if(!old||row.errors<old.errors||row.errors===old.errors&&row.unchecked<old.unchecked){rows.set(k,row);if(firstResultMs===null)firstResultMs=Date.now()-start;emit(row,{elapsed:Date.now()-start,firstResultMs});}
   const last=row.phaseIdentities.at(-1),group=JSON.stringify([last.roles.flatMap((id,i)=>ClockInfo.actualAlive(last.statuses[i])&&last.statuses[i].team==='恶魔'?[[i,id]]:[]),last.alignments]);
   if(!families.has(group)){families.add(group);const f=model.frames.at(-1),different=last.alignments.map((a,i)=>a==='邪恶'?model.p.not(f.evil[i]):f.evil[i]);for(let i=0;i<12;i++)if(ClockInfo.actualAlive(last.statuses[i]))different.push(last.statuses[i].team==='恶魔'?model.p.not(f.roles[i][model.roles.findIndex(r=>r.id===last.roles[i])]):model.finalDemons[i]);novelty.push(model.p.or(different));}
  };
  const stopAtFirst=resume=>(next,budget)=>{const before=stats.verified,r=resume(next,()=>budget()&&(next.reverseStopAtFirst===false||stats.verified===before));return {...r,hasBest:stats.verified>before,resume:r.resume?stopAtFirst(r.resume):undefined};};
  function prefixTask(proposal,values){let cursor=0,full=null;
   const step=(next={},budget=()=>Date.now()<deadline)=>{
    const proofDepth=Math.min(proposal.phases.length,config.reversePrefixDepth??1);
    while(cursor<proofDepth&&budget()){
     const phases=proposal.phases.slice(0,cursor+1),end=(cursor+1)*10000,checkpoints=(proposal.checkpoints||[]).filter(h=>h.at<end),partial={...proposal,phases,checkpoints},cacheKey=JSON.stringify([proposal.initialRoles,phases,checkpoints]);let entry=prefixCache.get(cacheKey);
     if(entry?.found){stats.prefixHits++;cursor++;continue;}
     if(!entry){entry={found:false,resume:null};prefixCache.set(cacheKey,entry);}
     if(stats.prefixProofMs>=prefixBudgetMs){cursor=proofDepth;stats.prefixBudgetBypassed=(stats.prefixBudgetBypassed||0)+1;break;}
     const prefixUntil=performance.now()+prefixBudgetMs-stats.prefixProofMs,proofBudget=()=>budget()&&performance.now()<prefixUntil;
     const sub={...state,phases:state.phases.slice(0,cursor+1),records:state.records.filter(r=>phases.some(h=>h.phase===r.phase)),selectionReports:(state.selectionReports||[]).filter(r=>phases.some(h=>h.phase===r.phase)),facts:(state.facts||[]).filter(r=>r.timeScope!=='phase'||phases.some(h=>h.phase===r.phase)),publicLog:{...state.publicLog,phases:(state.publicLog?.phases||[]).filter(r=>phases.some(h=>h.phase===r.phase))}};
     const prefixConfig={...config,...next,events:(config.events||[]).filter(e=>e.at<end),reversePinChoices:false,_reverseMetricsStage:'prefix'};
     let r;if(entry.resume){r=entry.resume(prefixConfig,()=>proofBudget()&&!entry.found);entry.resume=r.resume;}else{const first=verifier(sub,partial,prefixConfig,()=>{entry.found=true;},()=>proofBudget()&&!entry.found);r=first.out;entry.resume=first.resume;}
     stats.prefixNodes+=r.nodes||0;
     if(entry.found){entry.resume=null;cursor++;continue;}
     if(r.status==='impossible'){
      // Exact chronological UNSAT of this prefix excludes every suffix, not
      // merely the one final model. No timeout/unknown is learned.
      const terms=[...model.R.flat(),...model.frames.slice(0,cursor+1).flatMap(h=>[...h.roles.flat(),...h.evil]),...model.checkpoints.filter(h=>h.at<end).flatMap(h=>[...h.roles.flat(),...h.evil])];
      const yes=new Set(values);sat.clause([...new Set(terms.filter(x=>Math.abs(x)>2).map(Math.abs))].map(x=>(yes.has('v('+x+')')?-1:1)*sat.term(x)));stats.prefixRejected++;entry.complete=true;return {status:'impossible',nodes:0};
     }
     return {status:'limited',nodes:0,resume:step};
    }
    if(cursor<proofDepth)return {status:'limited',nodes:0,resume:step};
    if(!full){const before=stats.verified;full=verifier(state,proposal,{...config,...next},accept,()=>budget()&&stats.verified===before);return {...full.out,hasBest:stats.verified>before,resume:full.resume?stopAtFirst(full.resume):undefined};}
    return {status:'limited',nodes:0,resume:step};
   };return step;
  }
  try{
   const compileStart=Date.now();model=compile(state,{...config,reverseCompileMs:Math.min(config.reverseCompileMs??10000,deadline-Date.now())});if(config.forwardHandoff){const handoff=root.ClockSearchDriver?.applyHandoff(model,state,config);stats.handoffExcluded=handoff?.excluded||0;stats.handoffMs=handoff?.ms||0;stats.handoffIgnored=handoff?.ignored?1:0;}stats.variables=model.p.next;stats.compileMs=Date.now()-compileStart;
   model.p.deadline=deadline;
   sat=new root.ClockConstraintSAT.ProofSolver(await factory.create({quiet:true}));sat.sync(model.p);
   let turn=0,goalTurn=0;const closedGoals=new Set(),satStreak=new Map(),queryGoals=config.reverseGoalRotation===true?model.goals:[1];
   while(Date.now()<deadline&&rows.size<(config.limit??30)){
    while(pending.filter(x=>x.resume&&!x.complete).length>12){const victim=pending.find(x=>x.resume&&x.hasBest&&!x.complete);if(!victim)break;victim.resume=undefined;victim.evicted=true;stats.frontiersReleased=(stats.frontiersReleased||0)+1;}
    const unfinished=pending.filter(x=>!x.complete&&x.resume);
    if(unfinished.length&&(proposalExhausted||unfinished.some(x=>!x.hasBest))&&(unfinished.filter(x=>!x.hasBest).length>=4||proposalExhausted||++turn%3===0)){
     const item=unfinished.sort((a,b)=>Number(!!a.hasBest)-Number(!!b.hasBest)||(a.attempts||0)-(b.attempts||0))[0];item.attempts=(item.attempts||0)+1;const until=Math.min(deadline,Date.now()+Math.min(6000,1000*item.attempts)),r=item.resume({...config,reverseStopAtFirst:!item.hasBest,maxSkillNodes:config.maxSkillNodes??1000000},()=>Date.now()<until);stats.skillNodes+=r.nodes||0;trace('resume',item.proposal,{nodes:r.nodes,status:r.status,matched:r.hasBest});item.resume=r.resume;item.hasBest=item.hasBest||r.hasBest;if(r.status!=='limited')item.complete=true;continue;
    }
    if(proposalExhausted)break;
    const goal=goalTurn++%queryGoals.length;if(closedGoals.has(goal)){if(closedGoals.size===queryGoals.length){proposalExhausted=true;continue;}continue;}
    const slice=Math.min(4000,(config.reverseSatSliceMs??500)*Math.pow(2,Math.min(3,satStreak.get(goal)||0)));
    const satStarted=performance.now();let result;try{const prefer=config.reverseDiversify!==false&&novelty.length;result=sat.optimize(model.p,{deadline:Math.min(deadline,Date.now()+slice),assumptions:[queryGoals[goal],...(prefer?novelty:[])]});if(prefer&&result.Result==='UNSATISFIABLE')result=sat.optimize(model.p,{deadline:Math.min(deadline,Date.now()+slice),assumptions:[queryGoals[goal]]});satStreak.set(goal,0);}catch(error){if(error.code==='CONSTRAINT_COMPILATION_LIMIT'){satStreak.set(goal,(satStreak.get(goal)||0)+1);stats.satTimeouts=(stats.satTimeouts||0)+1;continue;}throw error;}finally{stats.satMs+=performance.now()-satStarted;}
    const w=result.Call?.flatMap(x=>x.Witnesses||[]).at(-1);if(!w){if(result.Result==='UNSATISFIABLE')closedGoals.add(goal);continue;}
    const proposal=model.decode(w.Value);stats.proposals++;trace('proposal',proposal);
    const until=Math.min(deadline,Date.now()+(config.reverseReplayMs??250)),task=prefixTask(proposal,w.Value),r=config.reversePrefixProof===false?(()=>{const v=verifier(state,proposal,config,accept,()=>Date.now()<until);return {...v.out,resume:v.resume};})():task(config,()=>Date.now()<until);stats.skillNodes+=r.nodes||0;
    trace('initial',proposal,{nodes:r.nodes,status:r.status,matched:r.hasBest});if(r.status==='limited'){stats.limited++;pending.push({proposal,resume:r.resume,hasBest:r.hasBest});}else if(r.status==='impossible')stats.rejected++;
    // Block a display projection only in the proposal generator. Timed-out
    // verifications remain pending; no learned game contradiction is created.
    const yes=new Set(w.Value);sat.clause([...new Set(model.projection.filter(x=>Math.abs(x)>2))].map(x=>(yes.has('v('+Math.abs(x)+')')?-1:1)*sat.term(Math.abs(x))));
   }
   for(const item of pending){if(Date.now()>=deadline||rows.size>=(config.limit??30))break;const until=Math.min(deadline,Date.now()+(config.reverseDeepMs??2000));if(item.resume){const r=item.resume({...config,reverseStopAtFirst:!item.hasBest,maxSkillNodes:config.maxSkillNodes??1000000},()=>Date.now()<until);stats.skillNodes+=r.nodes||0;trace('tail',item.proposal,{nodes:r.nodes,status:r.status,matched:r.hasBest});item.resume=r.resume;if(r.status!=='limited')item.complete=true;}}
  }catch(error){if(error.code!=='CONSTRAINT_COMPILATION_LIMIT')throw error;stats.interrupted=true;}finally{sat?.dispose();}
  stats.finalFamilies=families.size;
  return {searchMethod:'reverse-relations',status:'limited',exhausted:false,proposalExhausted,elapsed:Date.now()-start,firstResultMs,results:[...rows.values()].sort((a,b)=>a.errors-b.errors||a.unchecked-b.unchecked).slice(0,config.limit??30),stats,pending:pending.filter(x=>!x.complete).map(x=>({...x.proposal,matched:!!x.hasBest,frontierRetained:!!x.resume})),filterPolicy:{prefixProof:config.reversePrefixProof===true?'always':config.reversePrefixProof===false?'off':'budgeted',prefixBudgetMs:Number.isFinite(prefixBudgetMs)?prefixBudgetMs:null,reason:'extra-prefix-search-capped; cheap-necessary-constraints-retained',noGlobalCompletenessClaim:true},coverage:{complete:false,notes:model?.notes||['compile-interrupted']}};
 }
 async function solve(state,config={},factory,emit=()=>{}){
  if((config.reverseWorkerCount??1)>1&&root.ClockReverseParallel&&typeof Worker!=='undefined')return root.ClockReverseParallel.solve(state,config,factory,emit);
  if(config.reversePortfolio===false)return solvePrimary(state,config,factory,emit);
  if(!root.ClockReverseBaseline&&typeof module!=='undefined')require('./reverse-baseline.js');
  if(!root.ClockReverseBaseline)return solvePrimary(state,config,factory,emit);
  const start=Date.now(),maxMs=config.unlimitedTime&&config.searchEngine!=='hybrid'?Infinity:config.maxMs??60000,limit=config.limit??30,rows=new Map();let first=null;
  const key=row=>JSON.stringify([row.initialRoles,row.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses))]);
  const receive=(row)=>{const k=key(row),old=rows.get(k);if(!old||row.errors<old.errors||row.errors===old.errors&&row.unchecked<old.unchecked){rows.set(k,row);if(first===null)first=Date.now()-start;emit(row,{elapsed:Date.now()-start,firstResultMs:first});}};
  const filterBudget=config.reversePrefixProof===true?undefined:config.reversePrefixProof===false?0:Math.max(0,config.reversePrefixBudgetMs??Math.min(3000,maxMs*0.05));
  const primary=await solvePrimary(state,{...config,unlimitedTime:false,reversePrefixBudgetMs:filterBudget===undefined?undefined:filterBudget*0.25,maxMs:Number.isFinite(maxMs)?Math.max(1,Math.floor(maxMs*0.25)):30000},factory,receive);
  let baseline=null;const remaining=maxMs-(Date.now()-start);
  if(rows.size<limit&&remaining>0)baseline=await root.ClockReverseBaseline.solve(state,{...config,reversePrefixBudgetMs:filterBudget===undefined?undefined:Math.max(0,filterBudget-primary.stats.prefixProofMs),maxMs:remaining},factory,receive);
  const all=baseline?[primary,baseline]:[primary],stats={};for(const r of all)for(const [k,v]of Object.entries(r.stats))if(typeof v==='number')stats[k]=(stats[k]||0)+v;
  const families=new Set([...rows.values()].map(r=>{const h=r.phaseIdentities.at(-1);return JSON.stringify([h.roles.flatMap((id,i)=>ClockInfo.actualAlive(h.statuses[i])&&h.statuses[i].team==='恶魔'?[[i,id]]:[]),h.alignments]);}));stats.finalFamilies=families.size;stats.prefixBudgetMs=filterBudget??0;if(config.reverseDiagnostics)stats.trace=all.map(r=>r.stats.trace||[]);
  return {...primary,filterPolicy:{...primary.filterPolicy,prefixBudgetMs:filterBudget??null},elapsed:Date.now()-start,firstResultMs:first,results:[...rows.values()].sort((a,b)=>a.errors-b.errors||a.unchecked-b.unchecked).slice(0,limit),stats,pending:all.flatMap(r=>r.pending),proposalExhausted:all.every(r=>r.proposalExhausted),portfolio:{primaryMs:primary.elapsed,baselineMs:baseline?.elapsed??0,primaryResults:primary.results.length,baselineResults:baseline?.results.length??0},coverage:{complete:false,notes:[...new Set(all.flatMap(r=>r.coverage.notes).concat('two-proposal-models-exact-verification'))]}};
 }
 root.ClockReverse={compile,verifier,solve};if(typeof module!=='undefined')module.exports=root.ClockReverse;
})(globalThis);

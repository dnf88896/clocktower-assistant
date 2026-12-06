(function(root){
  'use strict';
  if(typeof module!=='undefined'){if(!root.ClockInfo)require('./information.js');if(!root.ClockMath)require('./math-engine.js');if(!root.ClockRules)require('./ability-rules.js');if(!root.ClockCausal)require('./causal-engine.js');if(!root.ClockInformationTiming)require('./information-timing.js');}
  class UnsupportedDependency extends Error {}
  class RangeChoice extends Error {constructor(key,targets){super("持续范围需要确定原始方向");this.key=key;this.targets=targets;}}
  const IMPAIR=new Set(['poison','drunk']);
  const INFO=new Set(['seatRelation','seatPairCount','outsiderBaseline','typeOrMark','alignment','identity','candidate','roleType','presence','alignmentRelation','distance','guessCount','roleEvent','state','selection','abnormalCount','infoPair']);
  const clone=x=>JSON.parse(JSON.stringify(x));
  function branch(world){const next={...world,...(world.publicAlive?{publicAlive:world.publicAlive.slice()}:{}),rangeDecisions:{...world.rangeDecisions},possibleChecks:{...world.possibleChecks},nightControls:{...world.nightControls},roles:world.roles.slice(),instances:world.instances.slice(),alignments:world.alignments.slice(),alive:world.alive.slice(),effects:world.effects.map(e=>({...e})),actions:world.actions.slice(),events:world.events.slice(),observations:{...world.observations},informationSources:{...world.informationSources},observationDeferrals:{...world.observationDeferrals},informationViews:{...world.informationViews},perceivedEvents:{...world.perceivedEvents},eventInformationViews:{...(world.eventInformationViews||{})},registrationWitness:world.registrationWitness.slice(),activityBindings:{...(world.activityBindings||{})},observationTimes:{...world.observationTimes},abnormalEvents:world.abnormalEvents.slice(),mathUses:[],failedEffects:world.failedEffects.map(e=>({...e})),history:world.history.slice(),identityHistory:world.identityHistory.slice(),phaseIdentities:world.phaseIdentities.slice(),changes:world.changes.slice(),gainedAt:{...world.gainedAt},used:{...world.used},lastChosen:{...world.lastChosen},choiceCounts:{...world.choiceCounts},spent:{...world.spent},successes:{...world.successes},queued:world.queued.slice(),delayed:world.delayed.slice(),triggered:{...world.triggered}};const memo=world[statusCacheToken],last=memo?.always?memo.last.get(world):null;if(last)memo.last.set(next,last);return next;}
  function profile(role){return root.ClockRules.compile(role);}
  const supportedProfile=profile;
  function nearestSide(roles,source,direction,team='镇民'){for(let n=1;n<12;n++){const p=(source+direction*n+24)%12;if(roles[p].team===team)return p;}return null;}
  function nearestByTeam(world,source,team){return [-1,1].map(direction=>nearestSide(world.roles,source,direction,team)).filter(x=>x!==null);}
  const nearestTownsfolk=(world,source)=>nearestByTeam(world,source,'镇民');
  function observationKey(world,statuses,at,pi){
    const timing=[];
    for(const r of world.state.records.filter(r=>r.kind==='abnormalCount'&&r.phase===world.state.phases[pi].id)){
      const ref=r.choiceLink||r,linked=ref.ruleId?world.actions.filter(a=>a.phase===r.phase&&a.ruleId===ref.ruleId&&a.player===(ref.actor||r.player)&&(!ref.abilityRoleId||a.roleId===ref.abilityRoleId)).map(a=>a.at):[];
      const known=world.observationTimes[r.id];
      const cuts=linked.length?linked:known!==undefined?[known]:r.position!==undefined?[pi*10000+r.position]:[pi*10000,pi*10000+9998,...world.state.roles.flatMap(role=>{const order=pi===0?role.ability.firstOrder:role.ability.otherOrder;return [Number.isInteger(order)?pi*10000+order*10:pi*10000+9998,...(role.ability.rules||[]).filter(q=>q.position!==undefined).map(q=>pi*10000+q.position)];})];
      timing.push(cuts.map(c=>at<=c));
    }
    return JSON.stringify([statuses.map(({activeEffects,...rest})=>rest),timing]);
  }
  function resolve(world,at){
    const store=world[statusCacheToken];if(store&&world[localStatusToken]?.at===at){store.hits++;return world[localStatusToken].value;}const memo=store?.always?store:null,memoKey=memo?cacheKey(world,at,memo):null;if(memoKey===null&&memo?.last.has(world)){memo.hits++;const value=memo.last.get(world).value;world[localStatusToken]={at,value};return value;}if(memo?.entries.has(memoKey)){memo.hits++;const value=memo.entries.get(memoKey);memo.last.get(world).value=value;world[localStatusToken]={at,value};return value;}if(memo)memo.misses++;else if(store)store.misses++;
    const raw=world.effects.filter(e=>!e.rangeDormant&&e.start<=at&&(e.end===null||at<e.end)),candidates=raw.some(e=>e.dynamicRole)?raw.flatMap(e=>e.dynamicRole?world.roles.flatMap((r,p)=>r.id===e.dynamicRole?[{...e,target:p}]:[]):[e]):raw;
    const enabled=(effect,stack=[],allowDeadSource=false,selfImpairmentId=null)=>{
      if(['retain','borrow'].includes(effect.kind)&&effect.targetInstance!==world.instances[effect.target])return false;
      if(effect.kind==='registerDead'&&effect.sourceInstance!==world.instances[effect.source])return false;
      if(effect.protectionUses!==undefined&&(world.spent[effect.protectionKey]||0)>=effect.protectionUses)return false;
      if(effect.requiresTargetAlive&&!world.alive[effect.target])return false;
      if(stack.includes(effect.id))throw new UnsupportedDependency('持续效果循环依赖尚未支持');
      const next=[...stack,effect.id];
      if(effect.requiresTargetAlive&&world.publicAlive&&candidates.some(e=>e.kind==='registerDead'&&e.target===effect.target&&enabled(e,next)))return false;
      // A copied effect may explicitly survive its owner's death even though
      // the acquisition itself is inactive while dead. Relax only that same
      // source's life check along this dependency path, never health, expiry,
      // revocation, identity-instance checks, or unrelated holder effects.
      if(effect.borrowParent&&!effect.independent){const parent=candidates.find(e=>e.id===effect.borrowParent&&e.kind==='borrow'),selfOrigin=selfImpairmentId??(IMPAIR.has(effect.kind)&&effect.source===effect.target?effect.id:null);if(!parent||!enabled(parent,next,parent.source===effect.source&&(effect.allowDead||allowDeadSource),parent.source===effect.source?selfOrigin:null))return false;}
      if(IMPAIR.has(effect.kind))for(const clean of candidates)if(clean.kind===(effect.kind==='poison'?'cleanPoison':'cleanDrunk')&&clean.target===effect.target&&enabled(clean,next))return false;
      if(!effect.independent){
      if(!world.alive[effect.source]&&!effect.allowDead&&!allowDeadSource){let kept=false;for(const keep of candidates)if(keep.kind==='retain'&&keep.target===effect.source&&enabled(keep,next)){kept=true;break;}if(!kept)return false;}
      for(const other of candidates){
        if(!IMPAIR.has(other.kind)||other.target!==effect.source)continue;
        if(effect.selfShield&&other.demonHarm)continue;
        // A self-generated impairment remains effective; it does not negate itself.
        if((other.id===effect.id||other.id===selfImpairmentId)&&other.source===other.target)continue;
        if(enabled(other,next))return false;
      }
      }
      if(effect.demonHarm)for(const shield of candidates)if(shield.kind==='demonShield'&&shield.target===effect.target&&enabled(shield,next))return false;
      return true;
    };
    const statuses=world.roles.map((r,p)=>({roleId:r.id,...(root.ClockInfo.informationUnrestricted(r)?{informationUnrestricted:true}:{}),team:r.team,alignment:world.alignments?.[p]||(['爪牙','恶魔'].includes(r.team)?'邪恶':'善良'),alive:world.alive[p],...(world.publicAlive?{actualAlive:world.alive[p],publicAlive:world.publicAlive[p]}:{}),poisoned:false,drunk:false,protected:false,demonProtected:false,forceFalse:false,forceTrue:false,blockGood:false,blockEvil:false,abilityRetained:false,borrowedAbilities:[],registrations:[],impairmentSources:[],protectionSources:[],protectionOrigins:[],falseInfoOrigins:[],cleanOrigins:[],activeEffects:[]}));
    for(const e of candidates)if(enabled(e)){
      const s=statuses[e.target];s.activeEffects.push(e.id);if(IMPAIR.has(e.kind))s.impairmentSources.push({player:e.source,roleId:e.sourceRoleId});if(['sourceShield','fakeDeathShield'].includes(e.kind))s.conditionalProtection=true;if(['sourceShield','fakeDeathShield','shield','demonShield','deathFilter'].includes(e.kind)){s.protectionSources.push(e.source);s.protectionOrigins.push({player:e.source,roleId:e.sourceRoleId});}if(e.kind==='falseInfo')s.falseInfoOrigins.push({player:e.source,roleId:e.sourceRoleId});if(['cleanPoison','cleanDrunk'].includes(e.kind))s.cleanOrigins.push({player:e.source,roleId:e.sourceRoleId});if(e.kind==='poison')s.poisoned=true;if(e.kind==='drunk')s.drunk=true;if(e.kind==='shield')s.protected=true;if(e.kind==='demonShield')s.demonProtected=true;if(e.kind==='falseInfo')s.forceFalse=true;if(e.kind==='trueInfo')s.forceTrue=true;if(e.kind==='blockGood')s.blockGood=true;if(e.kind==='blockEvil')s.blockEvil=true;if(e.kind==='retain')s.abilityRetained=true;if(e.kind==='registerDead')s.alive=false;if(e.kind==='registration')s.registrations.push({parameter:e.parameter,source:e.source,roleId:e.sourceRoleId});
    }

    for(const e of candidates)if(e.kind==='borrow'&&e.targetInstance===world.instances[e.target])statuses[e.target].borrowedAbilities.push({id:e.id,roleId:e.abilityRoleId,at:e.start,active:statuses[e.target].activeEffects.includes(e.id)});
    if(statuses.some(s=>s.forceFalse&&s.forceTrue))throw new UnsupportedDependency('强制真假信息的优先级尚未支持');
    if(memo&&memoKey.length<262144){const value=statuses,bytes=2*(memoKey.length+JSON.stringify(value).length);while(memo.entries.size&&(memo.bytes+bytes>memo.maxBytes||memo.entries.size>=2048)){const key=memo.entries.keys().next().value;memo.bytes-=memo.sizes.get(key);memo.sizes.delete(key);memo.entries.delete(key);}if(bytes<=memo.maxBytes){freezeStatus(value);memo.last.get(world).value=value;memo.entries.set(memoKey,value);memo.sizes.set(memoKey,bytes);memo.bytes+=bytes;}}
    if(store)world[localStatusToken]={at,value:statuses};
    return statuses;
  }
  function combinations(items,n,start=0,prefix=[],out=[]){if(prefix.length===n){out.push(prefix);return out;}for(let i=start;i<items.length;i++)combinations(items,n,i+1,[...prefix,items[i]],out);return out;}
  function selections(items,n,ordered){
    if(!ordered||n<2)return combinations(items,n);
    const out=[];for(const first of items)for(const second of items)if(second!==first)for(const rest of combinations(items.filter(p=>p!==first&&p!==second),n-2))out.push([first,second,...rest]);return out;
  }
  function endTime(state,pi,duration,at=pi*10000,n){return root.ClockRules.effectEnd(state,pi,duration,at,n);}
  const isPublicDeath=e=>['假死','死亡'].includes(e.effect)&&e.publicDeath!==false;
  const publicAlive=(world,p)=>world.publicAlive?.[p]??world.alive[p];
  const registeredAlive=(world,at)=>world.publicAlive?resolve(world,at).map(s=>s.alive):world.alive;
  function previousDayNobodyDied(world,pi){let j=pi-1;while(j>=0&&world.state.phases[j].type!=='day')j--;return j>=0&&!world.events.some(e=>isPublicDeath(e)&&Math.floor(e.at/10000)===j);}
  function actionAlive(world,p,q,at){return q.actionLife==='仅死亡'?!world.alive[p]:q.actionLife==='存活或死亡'||aliveAbility(world,p,at);}
  function identityAt(world,at){return (world.identityHistory||[]).filter(h=>h.at<=at).at(-1)||{roles:world.roles.map(r=>r.id),teams:world.roles.map(r=>r.team),alignments:world.alignments};}
  function retains(world,p,at){return resolve(world,at)[p].abilityRetained;}
  function aliveAbility(world,p,at){return world.alive[p]||retains(world,p,at);}
  function baseContext(world,source,at,pi,event=null){return {source,at,pi,event,sourceRole:world.roles[source],beforeRoles:world.roles.slice(),beforeAlignments:world.alignments.slice(),beforeStatuses:resolve(world,at),beforeAlive:registeredAlive(world,at).slice(),beforeActualAlive:world.alive.slice(),beforeSpent:{...world.spent},beforeChoices:{...world.choiceCounts},selected:[]};}
  function abilityInstance(world,source,q){const id=q.borrowId?'borrow:'+q.borrowId:world.instances[source],life=world.abilityLives[world.instances[source]];return life===undefined?id:id+':life:'+life.id;}
  function firstNightKey(world,source,q){return 'revival-first:'+abilityInstance(world,source,q)+':'+q.id;}
  function restartAbility(world,target,at){
    // Keep real identity and foreign effects. Only this identity's ability life restarts.
    world.abilityLives={...world.abilityLives,[world.instances[target]]:{at,id:world.nextId++,...(world.hasAbilityMarks?{alignments:world.alignments.slice(),previous:world.abilityLives[world.instances[target]]}:{})}};world.gainedAt[target]=at;
    for(const e of world.effects)if(e.source===target&&!e.independent&&(e.end===null||e.end>at))e.end=at;
    for(const e of world.failedEffects)if(e.source===target&&(e.end===null||e.end>at))e.end=at;
    refreshPassives(world,at);
    let pi=Math.floor(at/10000);while(pi<world.state.phases.length&&world.state.phases[pi].type!=='night')pi++;
    if(pi===world.state.phases.length)return;
    for(const q of world.profiles[target].rules.filter(q=>q.frequency==='你的首个夜晚')){
      const task={kind:'revivalFirst',source:target,q,roleId:world.roles[target].id,life:abilityInstance(world,target,q),at:pi===Math.floor(at/10000)?at:pi*10000,pi};
      if(task.at===at)world.queued.push(task);else world.delayed.push(task);
    }
  }
  const originalPlayerTargets=(q,targets)=>q.roleChoice&&q.scope==='自己'?[]:targets;
  function playerChoiceRule(q){return ['你选择','你可以选择'].includes(q.choice)&&!(q.roleChoice&&q.scope==='自己')&&!q.automaticResolution;}
  function canSupplyChoice(world,source,pi,at){return aliveAbility(world,source,at)||root.ClockInfo.selectionReportsAt(world.state,world.state.phases[pi].id,source+1).length>0||world.state.records.some(r=>r.phase===world.state.phases[pi].id&&r.player===source+1&&r.kind!=='custom');}
  function selectionTriggerKey(world,owner,q,pi){return 'first-player-choice:'+pi+':'+abilityInstance(world,owner,q)+':'+q.id;}
  function choiceReaction(world,chooser,capability,target,at,pi){
    if(world.state.phases[pi].type!=='night')return false;
    let fired=false;
    for(const q of world.profiles[target].triggers.filter(q=>q.frequency==='每夜首次被玩家能力选择时')){
      const key=selectionTriggerKey(world,target,q,pi),status=resolve(world,at)[target];
      if(world.triggered[key]||!actionAlive(world,target,q,at)||!allowed(world,target,q)||!borrowedAvailable(world,target,q,at))continue;
      const event={effect:'被能力选择',player:target+1,source:chooser+1,sourceAlignment:world.alignments[chooser],abilityRoleId:capability,at};
      const ctx=baseContext(world,target,at,pi,event);ctx.selected=[target];ctx.borrowAvailableAtTrigger=true;
      if(!condition(world,q,target,ctx))continue;
      if(status.poisoned||status.drunk){const actor=resolve(world,at)[chooser];if(root.ClockMath.externalImpairment(status,target)&&(!actor.drunk||world.alignments[chooser]!==world.alignments[target]))root.ClockMath.add(world,target,at,'醉毒阻止被选择触发');continue;}
      world.triggered[key]=true;world.events.push(event);const usage=useKey(world,target,q);world.spent[usage]=(world.spent[usage]||0)+1;
      world.actions.push({phase:world.state.phases[pi].id,player:null,owner:target+1,selectionReaction:true,reactionChooser:chooser+1,targets:[target+1],beforeStatuses:clone(ctx.beforeStatuses),targetRoles:[ctx.beforeRoles[target].id],effect:q.effect,activated:true,at,roleId:q.abilityRoleId||world.roles[target].id,identityRoleId:world.roles[target].id,ruleId:q.id,triggered:true,completeChoices:true});
      apply(world,target,q,[target],pi,at,ctx);fired=true;
    }
    return fired;
  }
  function independentSelectionsValid(world,pi){
    const phase=world.state.phases[pi].id,reporters=root.ClockInfo.selectionReportsAt(world.state,phase);
    for(const report of reporters){
      const actions=world.actions.filter(a=>a.phase===phase&&a.player===report.player&&(a.selectionAction!==false||a.selectedRole&&report.targets.length===0)&&!a.selectionReaction&&(!report.abilityRoleId||a.roleId===report.abilityRoleId)&&(!report.ruleId||a.ruleId===report.ruleId));
      if(actions.some(a=>root.ClockInfo.selectionMatches(report,a)))continue;
      const truthful=a=>{const st=a.beforeStatuses?.[report.player-1];return st?.alignment==='善良';};
      if(actions.length){if(actions.some(a=>!truthful(a)))continue;return false;}
      const st=resolve(world,pi*10000+9999)[report.player-1];if(st.alignment==='善良')return false;
    }
    return true;
  }
  function pendingBindings(world,q,source,pi,at){
    const instance=abilityInstance(world,source,q),role=q.abilityRoleId||world.roles[source].id;
    return world.effects.filter(e=>e.bindingRuleId===q.historyRuleId&&e.bindingInstance===instance&&e.bindingRoleId===role&&!e.bindingResolved&&e.bindingPhase<pi&&e.start<=at&&(e.end===null||at<e.end));
  }
  function deathInformationStatuses(world,source,at,statuses){
    if(statuses[source].alive||statuses[source].abilityRetained)return statuses;
    const death=world.events.findLast(e=>e.effect==='死亡'&&e.player===source+1&&e.at<=at);
    if(!death?.informationBindings?.length||Math.floor(death.at/10000)!==Math.floor(at/10000)||death.deathAbilityInstance!==world.instances[source]||death.deathLife!==world.abilityLives[world.instances[source]]?.id)return statuses;
    // The user guarantees that entered dead-player information is a valid
    // activity. Preserve only the explicitly retained death-trigger impairment,
    // without changing real current state or introducing role eligibility rules.
    const out=statuses.slice(),owner={...statuses[source],impairmentSources:statuses[source].impairmentSources.slice()};
    for(const e of death.informationBindings){if(e.kind==='poison')owner.poisoned=true;if(e.kind==='drunk')owner.drunk=true;owner.impairmentSources.push({player:e.source,roleId:e.sourceRoleId});}
    out[source]=owner;return out;
  }
  function historicalTargets(world,q,source,pi){
    const instance=abilityInstance(world,source,q),roleId=q.abilityRoleId||world.roles[source].id;
    let previous=pi-1;while(previous>=0&&world.state.phases[previous].type!=='night')previous--;
    const actions=world.actions.filter(a=>a.activated&&a.abilityInstance===instance&&a.roleId===roleId&&a.ruleId===q.historyRuleId&&(q.historyPhase!=='前一个夜晚'||a.phase===world.state.phases[previous]?.id));
    return ((q.historyMode==='上次选择'?actions.at(-1):actions[0])?.targets.map(p=>p-1)||[]).filter(p=>!q.historyDeadOnly||!registeredAlive(world,pi*10000+9998)[p]);
  }
  function historicalKillThreshold(world,q,ctx){
    let previous=ctx.pi-1;while(previous>=0&&world.state.phases[previous].type!=='night')previous--;
    if(previous<0)return false;
    const night=world.state.phases[previous].day??world.state.phases.slice(0,previous+1).filter(p=>p.type==='night').length,instance=abilityInstance(world,ctx.source,q),role=q.abilityRoleId||ctx.sourceRole.id;
    return world.events.filter(e=>e.effect==='死亡'&&e.sourceAbilityInstance===instance&&e.sourceRuleId===(q.countRuleId||q.historyRuleId)&&e.abilityRoleId===role&&e.at<(previous+1)*10000&&world.state.phases[Math.floor(e.at/10000)]?.type==='night').length>night;
  }
  function previousDayDeath(world,pi,type){let i=pi-1;while(i>=0&&world.state.phases[i].type!=='day')i--;return i>=0&&world.events.some(e=>isPublicDeath(e)&&Math.floor(e.at/10000)===i&&e.team===type);}
  function stepObjects(ctx,step,index){return ctx.effectTargets?.[index]??objects(ctx,step.targetRef);}
  function targetsFor(world,q,source,event=null,selectedRole=null,pi=0,at=pi*10000){
    const visibleAlive=registeredAlive(world,at);
    if(q.scope==='此前生效绑定玩家')return [...new Set(pendingBindings(world,q,source,pi,at).map(e=>e.target))];
    if(q.scope==='此前所选玩家')return historicalTargets(world,q,source,pi);
    if(q.scope==='左右最近存活玩家'){const xs=[];for(const dir of [-1,1])for(let n=1;n<12;n++){const at=(source+dir*n+24)%12;if(visibleAlive[at]){xs.push(at);break;}}return [...new Set(xs)];}
    const anchor=q.anchor==='事件中的玩家'&&event?event.player-1:source;
    if(q.scope==='自己')return [source];if(q.scope==='事件中的玩家')return event?[event.player-1]:[];
    if(q.scope==='对座玩家')return [(anchor+6)%12];
    if(q.scope==='邻近玩家')return [(anchor+11)%12,(anchor+1)%12];
    if(['左右各最近一名镇民','邻近镇民'].includes(q.scope))return [...new Set(nearestByTeam(world,anchor,'镇民'))];
    return Array.from({length:12},(_,p)=>p).filter(p=>(!q.scope.includes('其他')||p!==source)&&(!q.scope.includes('存活')||visibleAlive[p])&&(q.scope!=='死亡玩家'||!visibleAlive[p])&&(!['善良玩家','其他善良玩家'].includes(q.scope)||world.alignments[p]==='善良')&&(q.scope!=='邪恶玩家'||world.alignments[p]==='邪恶')&&(q.scope!=='对立阵营玩家'||world.alignments[p]!==world.alignments[source])&&(q.scope!=='非恶魔玩家'||world.roles[p].team!=='恶魔')&&(q.scope!=='非旅行者的其他玩家'||world.roles[p].team!=='旅行者')&&(q.scope!=='存活爪牙'||world.roles[p].team==='爪牙')&&(q.scope!=='全部镇民'||world.roles[p].team==='镇民')&&(q.scope!=='指定角色'||[world.roles[p].id,world.roles[p].name].includes((q.scopeParameter??q.parameter)==='本次选择的角色'?selectedRole?.id:q.scopeParameter??q.parameter)));
  }
  function objects(ctx,ref){
    if(ref==='能力使用者（行动前）')return [ctx.source];
    if(ref==='使用者与所选玩家')return [...new Set([ctx.source,...ctx.selected])];
    if(ref==='本次第一个所选玩家')return ctx.selected.slice(0,1);
    if(ref==='本次第二个所选玩家')return ctx.selected.slice(1,2);
    if(ref==='事件中的玩家')return ctx.event?[ctx.event.player-1]:[];
    if(ref==='持有所选角色的玩家')return ctx.beforeRoles.flatMap((r,p)=>r.id===ctx.selectedRole?.id?[p]:[]);
    if(ref==='事件来源')return Number.isInteger(ctx.event?.source)?[ctx.event.source-1]:[];
    return ctx.selected;
  }
  function condition(world,q,target,ctx){
    const before=q.conditionSnapshot!=='每步执行前',alive=before?ctx.beforeAlive:registeredAlive(world,ctx.at),realAlive=before?(ctx.beforeActualAlive||ctx.beforeAlive):world.alive,roles=before?ctx.beforeRoles:world.roles,align=before?ctx.beforeAlignments:world.alignments;
    const conditionParameter=q.conditionParameter??q.parameter,selectedParameter=conditionParameter==='本次选择的角色'?ctx.selectedRole?.id:conditionParameter;
    const role=roles[target],n=root.ClockRules.number(q.conditionValue===undefined||q.conditionValue===''?q.parameter:q.conditionValue),event=ctx.event,c=q.condition;
    let yes=c==='前一个白天无人死亡'&&previousDayNobodyDied(world,ctx.pi)||c==='此前夜晚累计击杀大于上一夜编号'&&historicalKillThreshold(world,q,ctx)||c==='所选玩家均为善良'&&ctx.selected.length===2&&ctx.selected.every(p=>align[p]==='善良')||c==='死亡原因为处决'&&event?.effect==='死亡'&&event.mechanism==='execution'||c==='目标不是所选角色'&&!!ctx.selectedRole&&role.id!==ctx.selectedRole.id||c==='命题成立'&&ctx.predicateTruth===true||c==='命题不成立'&&ctx.predicateTruth===false||c==='前一个白天有指定类型死亡'&&previousDayDeath(world,ctx.pi,q.conditionValue)||c==='无额外条件'||c==='目标为善良阵营'&&align[target]==='善良'||c==='目标为邪恶阵营'&&align[target]==='邪恶'||c==='目标为'+role.team||c==='目标角色在场'&&roles.some(r=>[r.id,r.name].includes(selectedParameter))||c==='指定角色不在场'&&!roles.some(r=>[r.id,r.name].includes(selectedParameter))||c==='指定角色存活'&&roles.some((r,p)=>alive[p]&&[r.id,r.name].includes(selectedParameter))||c==='存活人数达到要求'&&n!==null&&alive.filter(Boolean).length>=n||c==='存活人数只剩指定数量'&&n!==null&&alive.filter(Boolean).length===n||c==='目标因恶魔能力死亡'&&event?.mechanism==='demon'||c==='死亡玩家满足条件'&&event?.player===target+1||c==='双方均存活'&&alive[ctx.source]&&alive[target]||c==='本能力将导致目标死亡'&&event?.source===ctx.source+1&&event?.effect==='死亡'&&(!event.abilityRoleId||event.abilityRoleId===(q.abilityRoleId||ctx.sourceRole.id))||c==='当前没有存活恶魔'&&!roles.some((r,p)=>r.team==='恶魔'&&realAlive[p])||c==='创造了恶魔'&&world.changes.some(x=>x.at===ctx.at&&x.demonCreated)||c==='已选择指定次数'&&n!==null&&((before?ctx.beforeChoices:world.choiceCounts)[ctx.usageKey||useKey(world,ctx.source,q)]||0)===n||c==='白天无人被处决'&&!world.events.some(e=>e.effect==='被处决'&&Math.floor(e.at/10000)===ctx.pi);
    if(!yes)return false;
    for(const extra of q.conditions||[]){
      const statuses=extra.snapshot==='事件前'?(event?.beforeStatuses||ctx.beforeStatuses):resolve(world,ctx.at);
      if(extra.test==='存活人数至少'&&statuses.filter(s=>s.alive).length<Number(extra.value))return false;
      if(extra.test==='存活恶魔数量'&&statuses.filter(s=>(s.actualAlive??s.alive)&&s.team==='恶魔').length!==Number(extra.value))return false;
      if(extra.test==='目标类型'&&statuses[target].team!==extra.value)return false;
      if(extra.test==='事件玩家类型'&&(!event||statuses[event.player-1].team!==extra.value))return false;
      if(extra.test==='事件玩家为目标'&&event?.player!==target+1)return false;
      if(extra.test==='来源是自己'&&event?.source!==ctx.source+1)return false;
    }
    return true;
  }
  function useKey(world,source,q){
    const key=rawUseKey(world,source,q),life=world.abilityLives[world.instances[source]];
    // Explicit game-wide resources remain shared. Body/identity usage resets even
    // when its normal transfer policy says not to refresh on changing roles.
    return life===undefined||key.startsWith('shared:')||key.startsWith('borrow-shared:')?key:key+':life:'+life.id;
  }
  function rawUseKey(world,source,q){
    if(q.quantityWhenLastCount&&!q.borrowId)return 'instance:'+world.instances[source]+':'+q.id;
    if(q.borrowId){const memory=q.usageMemory||'随能力转移';if(memory==='同一玩家不刷新')return 'borrow-player:'+source+':'+q.abilityRoleId+':'+q.id;if(memory==='整局共享')return 'borrow-shared:'+(q.sharedKey||q.abilityRoleId+':'+q.id);return 'borrow:'+q.borrowId+':'+q.id;}
    const memory=q.usageMemory||(q.limit==='继承使用记录'?'随能力转移':q.limit==='限次能力不刷新'?'同一玩家不刷新':'每次获得身份重新计数');
    if(q.limitScope==='整局共享'||memory==='整局共享'||['每局仅成功一次（整局共享）','每局仅成功转化一次'].includes(q.limit))return 'shared:'+(q.sharedKey||world.roles[source].id+':'+q.id);
    if(memory==='随能力转移')return 'instance:'+world.instances[source]+':'+q.id;
    return source+':'+world.roles[source].id+':'+(memory==='同一玩家不刷新'?'all':world.gainedAt[source]??-1)+':'+q.id;
  }
  function allowed(world,source,q){
    const key=useKey(world,source,q),max=q.maxUses??(['每局限一次','限次能力不刷新','继承使用记录'].includes(q.limit)?1:q.limit==='共两次'?2:Infinity);
    if((world.spent[key]||0)>=max)return false;
    return !(['每局仅成功一次（整局共享）','每局仅成功转化一次'].includes(q.limit)&&world.successes[key]);
  }
  function expiryTargets(world,key,at){invalidateStatus(world);for(const e of [...world.effects,...world.failedEffects.filter(e=>e.kind==='borrowTiming')])if(e.key===key&&e.untilNextChoice&&(e.end===null||e.end>at))(invalidateStatus(world),e.end=at);}
  function borrowedAvailable(world,source,q,at){
    if(!q.borrowId)return true;
    const lease=world.effects.find(e=>e.id===q.borrowId&&e.kind==='borrow'&&e.targetInstance===world.instances[source]&&e.start<=at&&(e.end===null||at<e.end));
    return !!lease&&(lease.source===source||resolve(world,at)[source].activeEffects.includes(lease.id));
  }
  function copyProfile(profile){return {...profile,...Object.fromEntries(['rules','passives','triggers','allRules','unsupported'].map(key=>[key,profile[key].slice()]))};}
  function refreshProfiles(world,at){
    world.profiles=world.roles.map(r=>copyProfile(world.profileLibrary[r.id]||root.ClockRules.compile(r,world.state.roles)));
    for(const lease of world.effects.filter(e=>e.kind==='borrow'&&e.start<=at&&(e.end===null||at<e.end)&&e.targetInstance===world.instances[e.target])){
      const role=world.state.roles.find(r=>r.id===lease.abilityRoleId);if(!role)continue;
      const extra=world.profileLibrary[role.id]||root.ClockRules.compile(role,world.state.roles),into=world.profiles[lease.target],wrap=q=>({...q,borrowId:lease.id,abilityRoleId:role.id,acquiredAt:Math.max(lease.start,world.abilityLives[world.instances[lease.target]]?.at??-1)});
      for(const key of ['rules','passives','triggers','allRules'])into[key].push(...extra[key].map(wrap));
      into.unsupported.push(...extra.unsupported.map(x=>'获得的'+role.name+'能力：'+x));
      into.completeChoices=into.completeChoices&&extra.completeChoices;
    }
  }
  function refreshPassives(world,at){invalidateStatus(world);
    refreshProfiles(world,at);
    for(const e of world.effects)if(e.passive&&(e.end===null||e.end>at))(invalidateStatus(world),e.end=at);
    world.profiles.forEach((p,source)=>{for(const q of p.passives){const ctx=baseContext(world,source,at,Math.floor(at/10000));ctx.selected=targetsFor(world,q,source,null,null,ctx.pi,at);apply(world,source,q,ctx.selected,ctx.pi,at,ctx,true);}});
  }
  function change(world,updates,at,reason){invalidateStatus(world);
    const grants=world.effects.filter(e=>e.kind==='borrow').map(e=>({id:e.id,target:e.target,source:e.source,instance:e.targetInstance}));
    const changes=[],beforeDemons=world.roles.filter(r=>r.team==='恶魔').length;
    for(const u of updates){const from=world.roles[u.player],before=world.alignments[u.player];
      if(u.role&&u.role.id!==from.id)for(const e of world.effects)if(e.source===u.player&&!e.independent&&e.kind!=='borrow'&&!e.borrowParent&&(e.end===null||e.end>at))(invalidateStatus(world),e.end=at);
      world.roles[u.player]=u.role||from;world.alignments[u.player]=u.alignment??before;
      if(u.role&&u.role.id!==from.id){world.instances[u.player]=u.instance??('created:'+world.nextInstance++);world.gainedAt[u.player]=at;}
      changes.push({player:u.player+1,from:from.id,to:world.roles[u.player].id,fromTeam:from.team,toTeam:world.roles[u.player].team,fromAlignment:before,toAlignment:world.alignments[u.player]});
    }
    if(world.hasAbilityMarks){const origins={...world.abilityInstanceOrigins};for(const instance of world.instances)if(!origins[instance])origins[instance]={at,alignments:world.alignments.slice()};world.abilityInstanceOrigins=origins;}
    for(const prior of grants){
      const lease=world.effects.find(e=>e.id===prior.id),target=world.instances.indexOf(prior.instance);
      if(target<0){if(lease.end===null||at<lease.end)(invalidateStatus(world),lease.end=at);for(const child of world.effects)if(child.borrowParent===prior.id&&!child.independent&&(child.end===null||at<child.end))child.end=at;continue;}
      lease.target=target;if(prior.source===prior.target)lease.source=target;
      for(const child of world.effects)if(child.borrowParent===prior.id&&!child.independent&&child.source===prior.source)child.source=lease.source;
    }
    for(const hint of world.failedEffects.filter(e=>e.kind==='borrowTiming')){const holder=world.instances.indexOf(hint.targetInstance);if(holder<0){if(hint.end===null||at<hint.end)hint.end=at;}else{if(hint.source===hint.target)hint.source=holder;hint.target=holder;}}
    rebindRanges(world,at);
    refreshPassives(world,at);
    world.identityHistory.push({at,roles:world.roles.map(r=>r.id),teams:world.roles.map(r=>r.team),alignments:world.alignments.slice()});world.changes.push({at,reason,changes,demonCreated:world.roles.filter(r=>r.team==='恶魔').length>beforeDemons});
  }
  function rangePoison(q,step,passive=false){return !passive&&['左右各最近一名镇民','邻近镇民'].includes(q.scope)&&q.quantity===1&&q.choice!=='无需选择'&&step.effect==='中毒'&&(step.targetRef||'所选玩家')==='所选玩家';}
  function makeRangeBinding(world,q,ctx,target){
    if(q.scope==='左右最近存活玩家'){const xs=[];for(const dir of [-1,1])for(let n=1;n<12;n++){const seat=(ctx.source+dir*n+24)%12;if(registeredAlive(world,ctx.at)[seat]){xs.push(seat);break;}}return [...new Set(xs)];}
    const anchor=q.anchor==='事件中的玩家'&&ctx.event?ctx.event.player-1:ctx.source,roles=ctx.rangeSelectionRoles||ctx.beforeRoles;
    const directions=[-1,1].filter(d=>nearestSide(roles,anchor,d)===target),key='range-direction:'+world.nextId;
    let direction=directions[0];if(directions.length===2){direction=world.rangeDecisions[key];if(!directions.includes(direction))throw new RangeChoice(key,directions);}
    if(direction===undefined)throw new UnsupportedDependency('无法确定持续邻近范围的原始方向');return {anchor,direction,ruleId:q.id};
  }
  function rebindRanges(world,at){
    // Keep the chosen direction and the event's seat as anchor. Dead Townsfolk
    // still qualify; a role/type change can change the nearest qualifying seat.
    for(const e of world.effects.slice()){
      if(!e.rangeBinding||e.start>at||e.end!==null&&at>=e.end)continue;
      const target=nearestSide(world.roles,e.rangeBinding.anchor,e.rangeBinding.direction);if(e.target===target)continue;
      const rootId=e.rangeRootId??e.id,end=e.end;e.end=at;invalidateStatus(world);
      pushEffect(world,{...e,id:world.nextId++,rangeRootId:rootId,target,rangeDormant:target===null,start:at,end});
      world.events.push({at,player:target===null?null:target+1,source:e.source+1,effect:'持续范围目标变更',from:e.target===null?null:e.target+1,anchor:e.rangeBinding.anchor+1,direction:e.rangeBinding.direction,rangeRootId:rootId});
    }
  }
  function matchingTrigger(q,event,source,phase){
    const own=event.player===source+1;
    return ['任意玩家死亡前','任意玩家死亡后'].includes(q.frequency)||['恶魔死亡时','恶魔死亡后'].includes(q.frequency)&&event.team==='恶魔'||['死亡时','死亡后的当晚立即','得知自己死亡时'].includes(q.frequency)&&own||q.frequency==='夜晚死亡时'&&own&&phase.type==='night'||q.frequency==='被恶魔杀死时'&&own&&event.mechanism==='demon'||q.frequency==='目标发起提名时'&&event.effect==='发起过提名';
  }
  function kill(world,target,at,source,mechanism,ignoreProtection=false,controlled=false,abilityRoleId=null,origin=null){
    if((world.resolutionDepth||0)>=64)throw new UnsupportedDependency('死亡替代形成循环，尚未完成求解');
    world.resolutionDepth=(world.resolutionDepth||0)+1;
    try{
    const statuses=resolve(world,at),s=statuses[target];if(!world.alive[target])return false;
    if(world.nightControls[Math.floor(at/10000)]&&!controlled&&world.state.phases[Math.floor(at/10000)].type==='night'&&mechanism!=='execution')return false;
    const filters=world.effects.filter(e=>e.target===target&&e.kind==='deathFilter'&&s.activeEffects.includes(e.id)&&e.start<=at&&(e.end===null||at<e.end));
    if(!ignoreProtection&&(s.protected||mechanism==='demon'&&s.demonProtected||filters.some(e=>e.parameter!==mechanism))){if(source!==null&&root.ClockMath.externalOrigins(s.protectionOrigins,source,world.roles[source].id))root.ClockMath.add(world,source,at,'攻击被其他能力阻止');return false;}
    const shields=world.effects.filter(e=>e.kind==='sourceShield'&&e.target===target&&e.start<=at&&(e.end===null||at<e.end)&&(e.parameter==='全部死亡'||({'处决':'execution','恶魔能力':'demon','其他能力':'ability'}[e.parameter]===mechanism)));
    if(shields.length)world.protectionAttempts=(world.protectionAttempts||0)+1;
    for(const e of shields){
      if(e.protectionUses!==undefined&&(world.spent[e.protectionKey]||0)>=e.protectionUses)continue;
      const active=s.activeEffects.includes(e.id);
      if(!active&&!ignoreProtection&&!e.optionalProtection&&statuses[e.source].alive&&root.ClockMath.externalImpairment(statuses[e.source],e.source))root.ClockMath.add(world,e.source,at,'其他能力导致死亡保护失效');
      let protect=active&&!ignoreProtection;
      if(protect&&e.optionalProtection){const key='protect:'+at+':'+target+':'+source+':'+mechanism+':'+e.key+':'+world.protectionAttempts;const decision=world.rangeDecisions[key];if(decision===undefined)throw new RangeChoice(key,[false,true]);protect=decision;}
      if(e.protectionUses!==undefined){world.spent[e.protectionKey]=(world.spent[e.protectionKey]||0)+1;invalidateStatus(world);}
      if(protect){if(source!==null&&e.source!==source)root.ClockMath.add(world,source,at,'攻击被其他能力阻止');world.events.push({at,player:target+1,source:e.source+1,effect:'死亡被保护阻止',mechanism,abilityRoleId:e.abilityRoleId});return false;}
    }
    const pi=Math.floor(at/10000),phase=world.state.phases[pi],event={player:target+1,at,effect:'死亡',source:source===null?'public':source+1,mechanism,roleId:world.roles[target].id,team:world.roles[target].team,alignment:world.alignments[target],abilityRoleId,...(origin||{}),beforeStatuses:clone(statuses),cancelled:false};
    for(let owner=0;owner<12;owner++)for(const q of world.profiles[owner].triggers.filter(q=>q.frequency==='任意玩家死亡前')){
      if(ignoreProtection&&root.ClockRules.steps(q).some(s=>s.effect==='取消本次死亡'))continue;
      if(!aliveAbility(world,owner,at)||statuses[owner].poisoned||statuses[owner].drunk||!allowed(world,owner,q))continue;
      const ctx=baseContext(world,owner,at,pi,event),selected=targetsFor(world,q,owner,event,null,pi,at);ctx.selected=selected;
      if(!selected.some(p=>condition(world,q,p,ctx)))continue;
      const key=useKey(world,owner,q);apply(world,owner,q,selected,pi,at,ctx);world.spent[key]=(world.spent[key]||0)+1;world.successes[key]=true;
      if(event.cancelled)return true;
    }
    for(const e of world.effects)if(e.target===target&&e.start<=at&&(e.end===null||at<e.end)&&['shield','demonShield'].includes(e.kind)&&(e.kind==='shield'||mechanism==='demon')&&!s.activeEffects.includes(e.id)&&aliveAbility(world,e.source,at)&&root.ClockMath.externalImpairment(statuses[e.source],e.source))root.ClockMath.add(world,e.source,at,'其他能力导致持续保护未生效');
    // A failed intrinsic shield counts only when an actual attack tests it.
    if(mechanism==='demon'&&root.ClockMath.externalImpairment(s,target)&&world.profiles[target].passives.some(q=>q.scope==='自己'&&root.ClockRules.steps(q).some(s=>s.effect==='保护免受恶魔伤害')))root.ClockMath.add(world,target,at,'醉毒导致自身保护失效');
    for(const e of world.failedEffects)if(['shield','demonShield'].includes(e.kind)&&e.target===target&&e.start<=at&&(e.end===null||at<e.end)&&aliveAbility(world,e.source,at)&&world.roles[e.source].id===e.roleId&&(e.kind==='shield'||mechanism==='demon'))root.ClockMath.add(world,e.source,at,'醉毒导致保护未生效');
    for(const e of world.effects.filter(e=>e.kind==='fakeDeathShield'&&e.target===target&&e.start<=at&&(e.end===null||at<e.end))){
      if((world.spent[e.protectionKey]||0)>=e.protectionUses)continue;
      const active=resolve(world,at)[target].activeEffects.includes(e.id);world.spent[e.protectionKey]=(world.spent[e.protectionKey]||0)+1;invalidateStatus(world);
      if(!active||ignoreProtection){if(!active&&!ignoreProtection&&root.ClockMath.externalImpairment(resolve(world,at)[e.source],e.source))root.ClockMath.add(world,e.source,at,'醉毒导致假死替代失效');continue;}
      const announced=publicAlive(world,target);world.publicAlive[target]=false;
      pushEffect(world,{id:world.nextId++,kind:'registerDead',source:e.source,sourceInstance:world.instances[e.source],sourceRoleId:e.sourceRoleId,target,borrowParent:e.borrowParent,key:e.key,start:at,end:e.end,untilSourceDeath:e.untilSourceDeath,untilNextChoice:e.untilNextChoice,independent:e.independent,allowDead:e.allowDead});
      const apparent={...event,effect:'假死',actualDeath:false,publicDeath:announced};world.events.push(apparent);
      queueDeathTriggers(world,apparent,statuses,pi,at);
      if(source!==null&&e.source!==source)root.ClockMath.add(world,source,at,'其他能力将真实死亡替换为假死');
      refreshPassives(world,at);return false;
    }
    if(world.publicAlive){if(!world.publicAlive[target])event.publicDeath=false;world.publicAlive[target]=false;}
    invalidateStatus(world);world.alive[target]=false;world.events.push(event);
    for(const effect of [...world.effects,...world.failedEffects.filter(e=>e.kind==='borrowTiming')])if(effect.source===target&&effect.untilSourceDeath&&(effect.end===null||effect.end>at))effect.end=at;
    refreshPassives(world,at);
    queueDeathTriggers(world,event,statuses,pi,at);
    return true;
    }finally{world.resolutionDepth--;}
  }
  function queueDeathTriggers(world,event,statuses,pi,at){
    const phase=world.state.phases[pi];
    const profiles=world.profiles.slice();
    for(let owner=0;owner<12;owner++)for(const q of profiles[owner].triggers){
      if(q.frequency==='任意玩家死亡前'||!matchingTrigger(q,event,owner,phase))continue;
      if(!(statuses[owner].actualAlive??statuses[owner].alive)&&!retains(world,owner,at)||!allowed(world,owner,q))continue;
      const ctx=baseContext(world,owner,at,pi,event);ctx.sourceRole={...(world.state.roles.find(r=>r.id===statuses[owner].roleId)||world.roles[owner]),team:statuses[owner].team};ctx.healthyAtTrigger=!statuses[owner].poisoned&&!statuses[owner].drunk;ctx.triggerStatus=statuses[owner];ctx.borrowAvailableAtTrigger=!q.borrowId||statuses[owner].activeEffects.includes(q.borrowId);
      if(q.roleChoice||targetsFor(world,q,owner,event,null,pi,at).some(p=>condition(world,q,p,ctx))){
        if(q.frequency==='死亡后的当晚立即'){
          // A daytime death waits for the following night, never the preceding
          // night with the same day number. Preserve health at the death trigger.
          let nightPi=pi;if(phase.type!=='night'){nightPi++;while(nightPi<world.state.phases.length&&world.state.phases[nightPi].type!=='night')nightPi++;}
          world.delayed.push({kind:'nightTrigger',at:Math.max(at,nightPi*10000),source:owner,q,event,roleId:ctx.sourceRole.id,healthyAtTrigger:ctx.healthyAtTrigger,triggerStatus:ctx.triggerStatus,borrowAvailableAtTrigger:ctx.borrowAvailableAtTrigger});
        }else if(q.frequency==='得知自己死亡时'&&phase.type==='night')world.delayed.push({kind:'notification',at:Math.max(at,pi*10000+9998),source:owner,q,event,roleId:ctx.sourceRole.id,borrowAvailableAtTrigger:ctx.borrowAvailableAtTrigger});
        else world.queued.push({source:owner,q,ctx,roleId:ctx.sourceRole.id});
      }
    }
  }
  function roleParameter(world,text,ctx){
    if(text==='本次选择的角色')return ctx.selectedRole;
    if(text==='能力使用者行动前角色')return ctx.sourceRole;
    if(text==='事件中的角色'){const role=world.state.roles.find(r=>r.id===ctx.event?.roleId);return role?{...role,team:ctx.event.team}:undefined;}
    if(text==='本次第一个所选玩家行动前角色')return ctx.beforeRoles[ctx.selected[0]];
    return world.state.roles.find(r=>r.id===text||r.name===text);
  }
  function apply(world,source,q,targets,pi,at,context=null,passive=false){
    const ctx=context||baseContext(world,source,at,pi);ctx.selected=targets;
    const status=resolve(world,at)[source],key=useKey(world,source,q),origin=world.hasKillHistoryReaders?{sourceRuleId:q.id,sourceAbilityInstance:abilityInstance(world,source,q)}:null;
    if(!ctx.borrowAvailableAtTrigger&&!borrowedAvailable(world,source,q,at))return false;
    if(!passive&&!ctx.event&&(!actionAlive(world,source,q,at)||!ctx.allowChoiceImpairment&&(status.poisoned||status.drunk)))return false;
    ctx.usageKey=ctx.usageKey||key;
    if(q.scope==='此前生效绑定玩家')ctx.pendingBindings=pendingBindings(world,q,source,pi,at).map(e=>e.id);
    if(!targets.some(p=>condition(world,q,p,ctx)))return false;
    const abilityTeam=q.abilityRoleId?world.state.roles.find(r=>r.id===q.abilityRoleId)?.team:ctx.sourceRole.team;
    let success=false;
    for(const [stepIndex,step] of root.ClockRules.steps(q).entries()){
      const dynamicRole=step.targetRef==='持有所选角色的玩家'&&step.recipientCount===undefined&&ctx.selectedRole&&['中毒','醉酒','解除中毒','解除醉酒','不会死亡','保护免受恶魔伤害','必定获得错误信息','必定获得正确信息','限制当晚死亡来源','阻止善良阵营获胜','阻止邪恶阵营获胜','被识别为指定角色／阵营'].includes(step.effect)?ctx.selectedRole.id:null;
      const objectsForStep=dynamicRole?[objects(ctx,step.targetRef)[0]??source]:stepObjects(ctx,step,stepIndex);
      const eligible=objectsForStep.filter(p=>p!==undefined&&(step.targetRef==='能力使用者（行动前）'||condition(world,q,p,ctx))&&(!step.condition||condition(world,{...q,condition:step.condition,conditionValue:step.conditionValue,conditionSnapshot:'每步执行前'},p,ctx)));
      if(!eligible.length)continue;
      if(['交换角色','交换阵营','交换角色和阵营'].includes(step.effect)){
        const pair=eligible.length===2?eligible:ctx.selected.length===2?ctx.selected:[source,...eligible.filter(p=>p!==source)].slice(0,2);if(pair.length!==2)continue;
        const [a,b]=pair,ra=world.roles[a],rb=world.roles[b],aa=world.alignments[a],ab=world.alignments[b],ia=world.instances[a],ib=world.instances[b];
        const swapRole=step.effect!=='交换阵营',swapAlign=step.effect!=='交换角色';
        change(world,[{player:a,role:swapRole?rb:ra,alignment:swapAlign?ab:aa,instance:swapRole?ib:ia},{player:b,role:swapRole?ra:rb,alignment:swapAlign?aa:ab,instance:swapRole?ia:ib}],at,step.effect);success=true;continue;
      }
      for(const target of eligible){
        if(step.effect==='记录选择'){success=true;continue;}
        if(step.effect==='替代本夜死亡结算'){
          if(world.state.phases[pi].type!=='night')throw new UnsupportedDependency('本夜死亡替代被配置为白天发动');
          const record=world.state.publicLog?.phases?.find(r=>r.phase===world.state.phases[pi].id);
          const count=step.parameter==='按公共记录'?(record?.deathMode==='names'?record.deaths.length:record?.deathMode==='count'?record.deathCount:null):Number(step.parameter),prior=world.nightControls[pi];
          if(prior&&prior.count!==count)throw new UnsupportedDependency('同夜不同死亡替代人数的优先级尚未定义');
          if(!prior){
            world.nightControls[pi]={count,source:source+1,at};world.events.push({at,player:source+1,effect:'本夜死亡替代',count});
            for(let player=0;player<12;player++)if(world.alive[player])pushEffect(world,{id:world.nextId++,source,sourceRoleId:ctx.sourceRole.id,abilityRoleId:q.abilityRoleId||ctx.sourceRole.id,target:player,key,start:at,end:(pi+1)*10000,kind:'mayDeath',mechanism:'ability',independent:true,controlled:true});
          }
          success=true;continue;
        }
        if(step.effect==='获得指定角色的能力'){
          const role=roleParameter(world,step.parameter,ctx);if(!role)throw new UnsupportedDependency('获得能力的角色参数无法解析');
          if(world.roles[target].id===role.id||world.effects.some(e=>e.kind==='borrow'&&e.target===target&&e.abilityRoleId===role.id&&e.start<=at&&(e.end===null||at<e.end)))continue;
          const grantId=world.nextId++;ctx.createdGrantId=grantId;pushEffect(world,{id:grantId,borrowParent:q.borrowId,source,sourceRoleId:ctx.sourceRole.id,target,targetInstance:world.instances[target],key,start:at,end:endTime(world.state,pi,step.duration,at,step.durationPhases),kind:'borrow',...(world.hasAbilityMarks?{markAlignments:world.alignments.slice()}:{}),abilityRoleId:role.id,independent:step.sourceBound==='独立持续',allowDead:step.sourceBound==='来源死亡后仍有效'||step.duration==='即使自身已死亡',untilSourceDeath:step.duration==='直到自身死亡',untilNextChoice:step.duration==='直到下次选择'});
          world.events.push({at,player:target+1,source:source+1,effect:'获得能力',abilityRoleId:role.id});refreshPassives(world,at);success=true;continue;
        }
        if(step.effect==='失去额外能力'){
          for(const e of world.effects)if(e.kind==='borrow'&&e.target===target&&(e.end===null||at<e.end)){(invalidateStatus(world),e.end=at);success=true;}
          for(const hint of world.failedEffects)if(hint.kind==='borrowTiming'&&hint.targetInstance===world.instances[target]&&(hint.end===null||at<hint.end))hint.end=at;
          world.events.push({at,player:target+1,source:source+1,effect:'失去额外能力'});refreshPassives(world,at);continue;
        }
        if(step.effect==='可能会死亡'){
          let start=at,end=endTime(world.state,pi,step.duration,at,step.durationPhases);
          if(['下个白天','下个白天和夜晚'].includes(step.duration)){
            let day=pi+1;while(day<world.state.phases.length&&world.state.phases[day].type!=='day')day++;
            start=day*10000;if(step.duration==='下个白天')end=(day+1)*10000;
          }
          if(world.alive[target])pushEffect(world,{id:world.nextId++,source,sourceRoleId:ctx.sourceRole.id,abilityRoleId:q.abilityRoleId||ctx.sourceRole.id,target,key,start,end,kind:'mayDeath',...(origin?{origin}:{}),mechanism:abilityTeam==='恶魔'?'demon':'ability',untilSourceDeath:step.duration==='直到自身死亡',untilNextChoice:step.duration==='直到下次选择',independent:step.sourceBound==='独立持续',allowDead:step.sourceBound==='来源死亡后仍有效'||step.duration==='即使自身已死亡'});
          success=true;continue;
        }
        if(step.effect==='解除引用绑定状态'){
          for(const e of world.effects)if(ctx.pendingBindings?.includes(e.id)&&e.target===target){
            e.bindingResolved=true;e.end=Math.min(e.end??Infinity,at+1);invalidateStatus(world);success=true;
          }
          continue;
        }
        if(step.effect==='取消本次死亡'){if(ctx.event){ctx.event.cancelled=true;success=true;}continue;}
        if(step.effect==='改变角色'){const r=roleParameter(world,step.parameter,ctx);if(!r)throw new UnsupportedDependency('改变角色的参数无法解析：'+step.parameter);change(world,[{player:target,role:r}],at,step.effect);success=true;continue;}
        if(step.effect==='改变阵营'){const alignment=step.parameter==='事件来源的阵营'?ctx.event?.sourceAlignment:step.parameter;if(!['善良','邪恶'].includes(alignment))throw new UnsupportedDependency('改变阵营参数无法解析');change(world,[{player:target,alignment}],at,step.effect);success=true;continue;}
        if(step.effect==='改变角色类型'){if(!['镇民','外来者','爪牙','恶魔','旅行者'].includes(step.parameter))throw new UnsupportedDependency('角色类型参数无效');change(world,[{player:target,role:{...world.roles[target],team:step.parameter}}],at,step.effect);success=true;continue;}

        if(step.effect==='复活'){if(!publicAlive(world,target)){invalidateStatus(world);world.alive[target]=true;if(world.publicAlive){world.publicAlive[target]=true;for(const e of world.effects)if(e.kind==='registerDead'&&e.target===target&&(e.end===null||at<e.end))e.end=at;}world.events.push({player:target+1,at,effect:'复活',source:source+1});restartAbility(world,target,at);success=true;}continue;}
        if(step.duration==='下一个夜晚'){
          let ni=pi+1;while(ni<world.state.phases.length&&world.state.phases[ni].type!=='night')ni++;
          const order=ctx.sourceRole.ability.otherOrder;
          world.delayed.push({...(origin?{origin}:{}),at:ni*10000+(Number.isInteger(order)?order*10:9998),source,target,mechanism:abilityTeam==='恶魔'?'demon':'ability',ignoreProtection:step.effect==='无视保护死亡',abilityRoleId:q.abilityRoleId||ctx.sourceRole.id,checkSource:true,sourceInstance:world.instances[source],sourceLife:world.abilityLives[world.instances[source]]?.id,borrowId:q.borrowId,allowDeadSource:q.actionLife!=='仅存活'&&!!q.actionLife});success=true;continue;
        }
        if(step.effect==='死亡延迟至黎明'||['死亡','无视保护死亡'].includes(step.effect)&&step.duration==='延迟至黎明'){if(world.alive[target])world.delayed.push({...(origin?{origin}:{}),abilityRoleId:q.abilityRoleId||ctx.sourceRole.id,at:(pi+(world.state.phases[pi].type==='day'?1:0))*10000+9998,source,target,mechanism:abilityTeam==='恶魔'?'demon':'ability',ignoreProtection:step.effect==='无视保护死亡'});success=true;continue;}
        if(['死亡','无视保护死亡'].includes(step.effect)){
          let provenance=origin;
          if(ctx.pendingBindings&&root.ClockRules.steps(q).some(s=>s.effect==='解除引用绑定状态'&&s.parameter==='保留死亡触发信息状态')){
            const active=resolve(world,at)[target].activeEffects,bindings=world.effects.filter(e=>ctx.pendingBindings.includes(e.id)&&e.target===target&&active.includes(e.id));
            if(bindings.length)provenance={...origin,informationBindings:bindings.map(e=>({kind:e.kind,source:e.source,sourceRoleId:e.sourceRoleId})),deathAbilityInstance:world.instances[target],deathLife:world.abilityLives[world.instances[target]]?.id};
          }
          success=kill(world,target,at,source,abilityTeam==='恶魔'?'demon':'ability',step.effect==='无视保护死亡',false,q.abilityRoleId||ctx.sourceRole.id,provenance)||success;continue;
        }
        if(['使邪恶阵营获胜','使目标阵营落败'].includes(step.effect)){world.events.push({at,player:target+1,source:source+1,effect:'胜负',winner:step.effect==='使邪恶阵营获胜'||world.alignments[target]==='善良'?'evil':'good'});success=true;continue;}
        const kind={'首次死亡改为假死':'fakeDeathShield','按死亡来源保护':'sourceShield','跳过主动行动':'suppressAction','中毒':'poison','醉酒':'drunk','解除中毒':'cleanPoison','解除醉酒':'cleanDrunk','不会死亡':'shield','保护免受恶魔伤害':'demonShield','必定获得错误信息':'falseInfo','必定获得正确信息':'trueInfo','限制当晚死亡来源':'deathFilter','阻止善良阵营获胜':'blockGood','阻止邪恶阵营获胜':'blockEvil','保留能力':'retain','被识别为指定角色／阵营':'registration'}[step.effect];
        const parameter=kind==='suppressAction'?(step.parameter==='全部主动能力'?'*':!step.parameter||step.parameter==='目标当前角色'?world.roles[target].id:roleParameter(world,step.parameter,ctx)?.id):kind==='registration'&&['本次选择的角色','能力使用者行动前角色','事件中的角色','本次第一个所选玩家行动前角色'].includes(step.parameter)?roleParameter(world,step.parameter,ctx)?.id:kind==='deathFilter'?({'恶魔能力':'demon','其他能力':'ability','处决':'execution'}[step.parameter]||step.parameter):step.parameter;
        const rangeBinding=rangePoison(q,step,passive)?makeRangeBinding(world,q,ctx,target):undefined;
        pushEffect(world,{...(step.bindUntilResolved?{bindingRuleId:q.id,bindingInstance:abilityInstance(world,source,q),bindingRoleId:q.abilityRoleId||ctx.sourceRole.id,bindingPhase:pi}:{}),...(['sourceShield','fakeDeathShield'].includes(kind)?{optionalProtection:!!step.optionalProtection,protectionUses:kind==='fakeDeathShield'?(step.protectionUses??1):step.protectionUses,protectionKey:key+':'+(kind==='fakeDeathShield'?'fake-death:'+target:'protection')}:{}),id:world.nextId++,borrowParent:ctx.createdGrantId||q.borrowId,dynamicRole,rangeBinding,source,sourceRoleId:ctx.sourceRole.id,target,key,start:['下个白天','下个白天和夜晚'].includes(step.duration)?(()=>{let j=pi+1;while(j<world.state.phases.length&&world.state.phases[j].type!=='day')j++;return j*10000;})():at,end:step.duration==='直到自身死亡'&&!world.alive[source]?at:endTime(world.state,pi,step.duration,at,step.durationPhases),untilSourceDeath:step.duration==='直到自身死亡',untilNextChoice:step.duration==='直到下次选择',kind,parameter,targetInstance:kind==='retain'?world.instances[target]:undefined,demonHarm:abilityTeam==='恶魔'&&['poison','drunk','falseInfo'].includes(kind),independent:step.sourceBound==='独立持续',allowDead:step.sourceBound==='来源死亡后仍有效'||step.duration==='即使自身已死亡',requiresTargetAlive:q.condition==='双方均存活',selfShield:passive&&source===target&&kind==='demonShield',passive});if(rangePoison(q,step,passive))rebindRanges(world,at);success=true;
      }
    }
    return success;
  }
  function choiceCovered(world,r,ref){
    if(!ref.ruleId)return false;
    const owner=world.state.players[(ref.actor||r.player)-1],role=world.state.roles.find(x=>x.id===(ref.abilityRoleId||(owner?root.ClockInfo.claimAt(world.state,owner,r.phase):'')));
    if(!role)return false;const p=profile(role),q=p.allRules.find(q=>q.id===ref.ruleId);if(!q)return false;
    const pi=world.state.phases.findIndex(p=>p.id===r.phase),phase=world.state.phases[pi];
    if(phase.type==='night'&&p.rules.includes(q)&&q.position===undefined&&!Number.isInteger(pi===0?role.ability.firstOrder:role.ability.otherOrder))return false;
    return true;
  }
  function choiceConflict(world,r){
    const link=r.choiceLink;if(!link)return undefined;
    const bound=world.activityBindings?.[r.id];
    const actions=(Number.isInteger(bound)?[world.actions[bound]]:world.actions).filter(a=>a.phase===r.phase&&a.player===(link.actor||r.player)&&(!link.ruleId||a.ruleId===link.ruleId)&&(!link.abilityRoleId||a.roleId===link.abilityRoleId)),wanted=link.targets||r.targets;
    const a=actions.find(a=>wanted.every(p=>a.targets.includes(p))&&(!link.selectedRole||a.selectedRole===link.selectedRole));
    if(!a)return choiceCovered(world,r,link)?'所报选择目标与本过程的实际选择不符。':undefined;
    if(link.requireAbility){const claim=link.abilityRoleId||root.ClockInfo.claimAt(world.state,world.state.players[r.player-1],r.phase);if(a.roleId!==claim)return '本阶段实际使用的能力与所报能力不符。';}

    return undefined;
  }
  // Predicate history is independent of the reporter's acquisition snapshot.
  function predicateStatuses(world,r,perceived=false){
    if(r.kind==='outsiderBaseline')return perceived&&world.informationViews[root.ClockInfo.viewKey(r)]||world.initialStatuses;
    if(r.referencePhase)return perceived&&world.informationViews[root.ClockInfo.viewKey(r)]||world.phaseIdentities.find(h=>h.phase===r.referencePhase)?.statuses;
    const ai=world.activityBindings?.[root.ClockInfo.observationId(r)],before=r.choiceLink&&(r.choiceLink.snapshot==='行动前'||r.choiceLink.result==='选择时目标不是所列角色')&&Number.isInteger(ai)?world.actions[ai].beforeStatuses:null;
    return perceived&&r.player!==null&&(world.informationViews[r.id]||world.informationViews[root.ClockInfo.observationId(r)])||before||world.observations[root.ClockInfo.observationId(r)]||world.phaseIdentities.find(h=>h.phase===r.phase)?.statuses;
  }
  function informationMayRegister(world,r){
    return (r.kind==='infoPair'?root.ClockInfo.members(r):[r]).some(m=>predicateStatuses(world,m)?.some(s=>s.registrations?.length)||m.kind==='roleEvent'&&world.events.some(e=>e.effect===m.event&&Math.floor(e.at/10000)===world.state.phases.findIndex(p=>p.id===m.eventPhase)&&e.beforeStatuses?.some(s=>s.registrations?.length)));
  }
  function createRuntime(world,perceived=false){return {world,rolesFor(r){
    if(r.player===null&&r.timeScope!=='phase')return world.initialRoles.map((x,i)=>({...x,alignment:world.initialAlignments[i]}));
    const pi=world.state.phases.findIndex(p=>p.id===r.phase);
    const statuses=predicateStatuses(world,r,perceived);
    if(statuses)return statuses.map(x=>({...world.state.roles.find(r=>r.id===x.roleId),...(x.registrationRole?{id:x.roleId||'registered:'+x.registrationRole.name,name:x.registrationRole.name,ability:{},registrationTypeOnly:!!x.registrationTypeOnly}:{}),team:x.team,alignment:x.alignment}));
    const h=identityAt(world,pi*10000+(r.position??9999));return h.roles.map((id,i)=>({...world.state.roles.find(r=>r.id===id),team:h.teams?.[i]||world.state.roles.find(r=>r.id===id).team,alignment:h.alignments[i]}));
  },recordReason(r){return choiceConflict(world,r);},evaluate(r){
    if(r.referencePhase&&!predicateStatuses(world,r,perceived))return null;
    if(perceived&&r.kind==='roleEvent'&&r.player!==null&&Object.hasOwn(world.perceivedEvents,r.id))return world.perceivedEvents[r.id];
    if(r.kind==='abnormalCount')return world.mathTruth?.[r.id];
    if(r.choiceLink&&choiceConflict(world,r))return false;

    const factAt=world.state.phases.findIndex(p=>p.id===r.phase)*10000+(r.position??9999);
    const s=(r.referencePhase?predicateStatuses(world,r,perceived):world.observations[root.ClockInfo.observationId(r)])||(r.player===null?(r.timeScope==='phase'?(r.position===undefined?world.phaseIdentities.find(h=>h.phase===r.phase)?.statuses:world.history.filter(h=>h.at<=factAt).at(-1)?.statuses):world.initialStatuses):null);
    if(r.kind==='state'&&s){const props={'存活':'alive','死亡':'alive','中毒':'poisoned','醉酒':'drunk','受到保护':'protected'};if(r.value==='清醒且健康')return r.targets.every(p=>!s[p-1].poisoned&&!s[p-1].drunk);if(props[r.value])return r.targets.every(p=>r.value==='死亡'?!(r.player===null?(s[p-1].actualAlive??s[p-1].alive):s[p-1].alive):r.value==='存活'&&r.player===null?(s[p-1].actualAlive??s[p-1].alive):r.value==='受到保护'?s[p-1].protected||s[p-1].demonProtected||s[p-1].conditionalProtection:s[p-1][props[r.value]]);}
    if(r.kind==='selection'){
      if(world.proxySelectionRecords?.[r.id]===true)return true;
      const chosen=world.actions.filter(a=>a.phase===r.phase&&(r.value==='得知该能力选择了所选每人'?a.owner===r.actor:a.player===r.actor)&&(!r.ruleId||a.ruleId===r.ruleId)&&(!r.abilityRoleId||a.roleId===r.abilityRoleId)&&(!r.selectedRole||a.selectedRole===r.selectedRole)).flatMap(a=>a.targets);
      const complete=choiceCovered(world,r,r);
      if(r.value==='选择零名玩家'){const yes=world.actions.some(a=>a.phase===r.phase&&a.player===r.actor&&a.activated&&(a.chosenTargets||a.targets).length===0&&(!r.selectedRole||a.selectedRole===r.selectedRole)&&(!r.ruleId||a.ruleId===r.ruleId)&&(!r.abilityRoleId||a.roleId===r.abilityRoleId));return yes?true:complete?false:undefined;}
      if(r.value==='选择过所选角色'){const yes=world.actions.some(a=>a.phase===r.phase&&a.player===r.actor&&(!r.ruleId||a.ruleId===r.ruleId)&&(!r.abilityRoleId||a.roleId===r.abilityRoleId)&&a.selectedRole===r.selectedRole);return yes?true:complete?false:undefined;}
      if(['选择过所选每人','得知该能力选择了所选每人'].includes(r.value)){const yes=r.targets.every(p=>chosen.includes(p));return yes?true:complete?false:undefined;}
      if(r.value==='未选择过所选任何人'){const no=r.targets.every(p=>!chosen.includes(p));return !no?false:complete?true:undefined;}
      const yes=r.targets.some(p=>chosen.includes(p));return yes?true:complete?false:undefined;
    }
    if(r.kind==='roleEvent'){
      const pi=world.state.phases.findIndex(p=>p.id===r.eventPhase);
      const found=world.events.some((e,i)=>Math.floor(e.at/10000)===pi&&(r.event==='死亡'?isPublicDeath(e):e.effect===r.event)&&((perceived&&world.eventInformationViews?.[root.ClockInfo.observationId(r)]?.[i]?.team)||e.team||identityAt(world,e.at).teams?.[e.player-1]||world.state.roles.find(r=>r.id===identityAt(world,e.at).roles[e.player-1])?.team)===r.options[0]);
      if(!found&&!['死亡','被处决'].includes(r.event)&&!world.eventComplete)return undefined;
      return r.value==='有'?found:!found;
    }
    return undefined;
  }};}

  // Per-search bounded cache. Key includes every input read by resolve; cached
  // values are immutable; registration views are constructed as separate copies.
  function freezeStatus(x){if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(freezeStatus);Object.freeze(x);}return x;}
  const statusCacheToken=Symbol('status-cache'),localStatusToken=Symbol('local-status');
  function invalidateStatus(world){delete world[localStatusToken];}
  function pushEffect(world,e){invalidateStatus(world);return world.effects.push(e);}
  function cacheKey(world,at,memo){
    const values=[];for(let i=0;i<12;i++)values.push(world.roles[i].id,world.roles[i].team,world.alignments[i],world.alive[i],world.instances[i],...(world.publicAlive?[world.publicAlive[i]]:[]));
    for(const e of world.effects)if(e.start<=at&&(e.end===null||at<e.end)){const keys=Object.keys(e);values.push(keys.length);if(e.protectionUses!==undefined)values.push(world.spent[e.protectionKey]||0);for(const key of keys)values.push(key,e[key]&&typeof e[key]==='object'?JSON.stringify(e[key]):e[key]);}
    const last=memo.last.get(world);if(last?.value&&values.length===last.values.length&&values.every((v,i)=>Object.is(v,last.values[i])))return null;
    memo.last.set(world,{values});return JSON.stringify(values);
  }
  const preparedToken=Symbol('prepared-search');
  function roleOrbits(state,library,config){
    if(config.equivalenceMerging===false||config.roleChoiceMerging===false||config.enumerateEquivalentChoices||config.constraintWitness)return [];
    const strings=[];function scan(x){if(typeof x==='string')strings.push(x);else if(x&&typeof x==='object')Object.values(x).forEach(scan);}
    scan([state.selectionReports,state.roles.map(r=>r.ability?.playerSelection),state.possibleSelectionRoles,state.informationMarks,state.informationRoles,state.players,state.records,state.abilityStatements,state.facts,config.events,config.fixedRoles,state.roles.flatMap(r=>[r.ability?.rules||[],r.ability?.informationMarks||[],r.ability?.honesty||{}])]);
    const groups=new Map();
    for(const r of state.roles){if(r.retired||!['镇民','外来者'].includes(r.team)||r.ability?.mode!=='none'||r.ability?.rules?.length||r.ability?.honesty?.claimTypes?.length||root.ClockInfo.informationUnrestricted(r)||library[r.id].informationMarks?.length||library[r.id].allRules.length||library[r.id].unsupported.length||r.setup||r.ability?.playerSelection||strings.some(x=>x.includes(r.id)||x.includes(r.name)))continue;
      const key=JSON.stringify([r.team,r.ability.firstOrder,r.ability.otherOrder,r.ability.informationTiming]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);
    }return [...groups.values()].filter(g=>g.length>1);
  }
  function prepare(state,config){const library=Object.fromEntries(state.roles.map(r=>[r.id,root.ClockRules.compile(r,state.roles)]));return {library,registrationCatalog:root.ClockInfo.roleCatalog(state),groups:roleOrbits(state,library,config),causal:config.constraintSearch!==false&&root.ClockCausal?root.ClockCausal.compile(state):null};}
  function prepareConfig(state,config){return {...config,[preparedToken]:prepare(state,config)};}
  function renameWorld(world,mapping,state){
    const names=new Map([...mapping].map(([id,to])=>[state.roles.find(r=>r.id===id).name,state.roles.find(r=>r.id===to).name]));
    const walk=x=>{if(typeof x==='string'){if(mapping.has(x))return mapping.get(x);if(names.has(x))return names.get(x);for(const [id,to] of mapping)if(x.startsWith(id+':'))return to+x.slice(id.length);return x;}if(Array.isArray(x))return x.map(walk);if(x&&typeof x==='object'){if(x===state||x===world.profileLibrary)return x;if(mapping.has(x.id)&&x.ability&&x.team)return {...x,...state.roles.find(r=>r.id===mapping.get(x.id))};const out={};for(const [k,v] of Object.entries(x))out[k]=walk(v);return out;}return x;};
    return walk(world);
  }
  function* orbitMappings(world,groups,index=0,mapping=new Map()){
    if(index===groups.length){yield new Map(mapping);return;}
    const group=groups[index],ids=new Set(group.map(r=>r.id)),used=[...new Set(world.actions.map(a=>a.selectedRole).filter(id=>ids.has(id)))];
    function* assign(i,taken){if(i===used.length){yield* orbitMappings(world,groups,index+1,mapping);return;}for(const r of group)if(!taken.has(r.id)){mapping.set(used[i],r.id);taken.add(r.id);yield* assign(i+1,taken);taken.delete(r.id);mapping.delete(used[i]);}}
    yield* assign(0,new Set());
  }

  function search(state,roles,config,callback,budget=()=>true){
    if(config.earlyPruning!==false&&root.ClockEndgame?.staticNightVerdict&&!root.ClockEndgame.staticNightVerdict(state,roles,config).compatible)return {status:'impossible',found:0,nodes:0,deepestPhase:0,optimizationStats:{earlyStaticNight:1},unmodeledBranch:false,whiteboardNotes:[],reasons:[],frontierSize:0};
    config={...config,trustNoInfluence:true,whiteboardUnsupported:true};
    const prepared=config[preparedToken]||prepare(state,config),profileLibrary=prepared.library,profiles=roles.map(r=>copyProfile(profileLibrary[r.id]));
    const causalPlan=prepared.causal;
    const unsupported=[...(root.ClockEndgame?.coverage(roles,config)||[])];
    unsupported.push(...profiles.flatMap((p,i)=>(p.unsupported||[]).map(s=>roles[i].name+'：'+s)));

    // House model: unsupported effects are blank abilities. Notes describe omitted
    // rules; they never introduce extra poison, transformations, deaths or win blockers.
    const alignments=roles.map(r=>['爪牙','恶魔'].includes(r.team)?'邪恶':'善良');
    const hasFalseDeath=Object.values(profileLibrary).some(p=>p.allRules.some(q=>root.ClockRules.steps(q).some(s=>s.effect==='首次死亡改为假死')));
    const startWorld={...(hasFalseDeath?{publicAlive:Array(12).fill(true)}:{}),rangeDecisions:{},roles:roles.slice(),instances:roles.map((r,p)=>r.id+':initial:'+p),nextInstance:1,initialRoles:roles,profileLibrary,initialAlignments:alignments.slice(),profiles,state,alignments,standard:config.standardSkills!==false,eventComplete:config.completeEvents===true,trustNone:config.trustNoInfluence===true,alive:Array(12).fill(true),effects:[],possibleChecks:{},nightControls:{},actions:[],events:[],observations:{},informationSources:{},observationDeferrals:{},informationViews:{},perceivedEvents:{},registrationWitness:[],observationTimes:{},abnormalEvents:[],mathUses:[],failedEffects:[],history:[],identityHistory:[{at:-1,roles:roles.map(r=>r.id),teams:roles.map(r=>r.team),alignments:alignments.slice()}],phaseIdentities:[],changes:[],gainedAt:{},used:{},lastChosen:{},choiceCounts:{},spent:{},successes:{},queued:[],delayed:[],triggered:{},abilityLives:{},nextId:1};
    if(Object.values(profileLibrary).some(p=>p.allRules.some(q=>q.condition==='此前夜晚累计击杀大于上一夜编号'||q.countRuleId||q.steps?.some(step=>step.condition==='此前夜晚累计击杀大于上一夜编号'))))startWorld.hasKillHistoryReaders=true;
    if(state.roles.some(r=>r.ability.informationMarks?.length))Object.assign(startWorld,{hasAbilityMarks:true,abilityMarks:{},informationMarkBindings:{},abilityInstanceOrigins:Object.fromEntries(startWorld.instances.map(instance=>[instance,{at:-1,alignments:alignments.slice()}]))});
    const statusMemo=config.stateMemoization===true?{always:config.stateMemoization===true,entries:new Map(),sizes:new Map(),last:new WeakMap(),bytes:0,maxBytes:Math.max(0,Math.min(config.stateCacheBytes??8388608,67108864)),hits:0,misses:0}:null;if(statusMemo)startWorld[statusCacheToken]=statusMemo;
    const initialIds=new Set(roles.map(r=>r.id)),orbits=prepared.groups.map(g=>g.filter(r=>!initialIds.has(r.id))).filter(g=>g.length>1),orbitByRole=new Map(orbits.flatMap(g=>g.map(r=>[r.id,g])));let roleChoicesMerged=0,roleVariantsExpanded=0;
    try{refreshPassives(startWorld,0);startWorld.initialStatuses=resolve(startWorld,0);}catch(e){if(!(e instanceof UnsupportedDependency))throw e;return {status:'unsupported',found:0,nodes:0,whiteboardNotes:[...new Set(unsupported)],reasons:[e.message]};}
    const trackSelections=!!state.selectionReports?.length||state.roles.some(r=>r.ability?.playerSelection);
    const hasSelectionTriggers=Object.values(profileLibrary).some(p=>p.triggers.some(q=>q.frequency==='每夜首次被玩家能力选择时'));
    const canRevive=hasFalseDeath||Object.values(profileLibrary).some(p=>p.allRules.some(q=>root.ClockRules.steps(q).some(step=>step.effect==='复活')));
    const hasOptionalProtection=Object.values(profileLibrary).some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(s=>s.optionalProtection)));
    const schedule=[],publicByPhase=new Map((state.publicLog?.phases||[]).map(r=>[r.phase,r])),manual=config.events||[];
    const relevant=[0,...(state.selectionReports||[]).map(r=>state.phases.findIndex(p=>p.id===r.phase)),...(state.abilityStatements||[]).map(r=>state.phases.findIndex(p=>p.id===r.phase)),...(state.facts||[]).filter(r=>r.timeScope==='phase').map(r=>state.phases.findIndex(p=>p.id===r.phase)),...state.players.flatMap(p=>Object.keys(p.phaseClaims||{}).map(id=>state.phases.findIndex(p=>p.id===id))),...state.records.map(r=>state.phases.findIndex(p=>p.id===r.phase)),...(state.publicLog?.phases||[]).map(r=>state.phases.findIndex(p=>p.id===r.phase)),...manual.map(e=>Math.floor(e.at/10000))];
    const horizon=Math.min(state.phases.length-1,Math.max(...relevant));
    for(const statement of state.abilityStatements||[]){const phaseId=statement.phase;
      const pi=state.phases.findIndex(x=>x.id===phaseId);if(pi>=0&&pi<=horizon)schedule.push({type:'predicateSnapshot',at:pi*10000+(statement.position??5000),pi});
    }
    for(let pi=0;pi<=horizon;pi++){
      const phase=state.phases[pi];schedule.push({type:'boundary',at:pi*10000,pi});
      for(const role of state.roles.filter(r=>!r.retired)){
        const order=pi===0?role.ability.firstOrder:role.ability.otherOrder;
        const rules=profileLibrary[role.id].rules.filter(q=>phase.type==='night'?['每晚','每晚（首夜除外）','首夜','你的首个夜晚','每个黎明'].includes(q.frequency)&&!(q.frequency==='首夜'&&pi!==0)&&!(q.frequency==='每晚（首夜除外）'&&pi===0):['每个白天','你的首个白天','白天结束时'].includes(q.frequency));
        for(const q of rules){
          const position=q.position??(q.frequency==='每个黎明'||q.frequency==='白天结束时'?9998:phase.type==='day'?5000:Number.isInteger(order)?order*10:null);
          if(position===null){unsupported.push(role.name+'：第'+(role.ability.rules.findIndex(x=>x.id===q.id)+1)+'条影响缺少行动顺序，按白板处理');continue;}
          for(let source=0;source<12;source++)schedule.push({type:'action',at:pi*10000+position,pi,source,q,roleId:role.id});
        }
      }
      for(const r of state.records.filter(r=>r.phase===phase.id)){
        const source=r.player-1;
        if(r.position!==undefined||phase.type==='day')schedule.push({type:'observe',at:pi*10000+Math.min(r.position??9998,9998),pi,source,record:r});
        else for(const role of state.roles.filter(x=>!x.retired&&(!r.timingRoleId||x.id===r.timingRoleId))){
          const order=pi===0?role.ability.firstOrder:role.ability.otherOrder;
          schedule.push({type:'observe',at:pi*10000+Math.min(Number.isInteger(order)?order*10:9998,9998),pi,source,record:r,roleId:role.id,explicitTiming:!!r.timingRoleId,unknownPosition:!Number.isInteger(order)});
        }
      }
      if(state.records.some(r=>r.kind==='abnormalCount'))for(const r of state.records.filter(r=>r.phase===phase.id&&root.ClockMath.INFO.has(r.kind))){
        const source=r.player-1;
        if(r.position!==undefined||phase.type==='day')schedule.push({type:'information',at:pi*10000+Math.min(r.position??9998,9998),pi,source});
        else for(const role of state.roles.filter(r=>!r.retired)){const order=pi===0?role.ability.firstOrder:role.ability.otherOrder;schedule.push({type:'information',at:pi*10000+Math.min(Number.isInteger(order)?order*10:9998,9998),pi,source,roleId:role.id});}
      }
      if(phase.type==='day')schedule.push({type:'execution',at:pi*10000+9997,pi});
      // A fabricated report needs no working information capability. A late
      // transformation may have moved its native order into the past. Use
      // the existing end boundary only for untrusted ordinary observations;
      // truthful good information and explicit action/state links stay timed.
      for(const r of state.records.filter(r=>r.phase===phase.id&&r.kind!=='custom'&&!root.ClockInformationTiming.manual(r)&&!root.ClockInformationTiming.linked(r)))schedule.push({type:'observe',at:pi*10000+9999,pi,source:r.player-1,record:r,untrustedOnly:true});
      schedule.push({type:'end',at:pi*10000+9999,pi});
    }
    for(const e of manual)schedule.push({type:'manual',at:e.at,event:e,pi:Math.floor(e.at/10000)});
    
    if(hasSelectionTriggers||state.selectionReports?.length)for(let pi=0;pi<=horizon;pi++)if(state.phases[pi].type==='night'||root.ClockInfo.selectionReportsAt(state,state.phases[pi].id).length){
      const phaseId=state.phases[pi].id,declared=root.ClockInfo.selectionReportsAt(state,phaseId),listed=root.ClockInfo.selectionRolesAt(state,phaseId),fallback=listed===null?state.roles.filter(r=>!r.retired&&root.ClockInformationTiming.policy(r)).map(r=>r.id):listed,eligible=state.roles.filter(r=>{const spec=root.ClockInfo.playerSelection(r);return spec?spec.mode==='players':fallback.includes(r.id)||declared.length;}).map(r=>r.id);
      for(const id of eligible){const role=state.roles.find(r=>r.id===id),pr=profileLibrary[id];if(!role||!pr||pr.allRules.some(playerChoiceRule)||(root.ClockInfo.informationUnrestricted(role)&&root.ClockInfo.playerSelection(role)?.mode!=='players'))continue;
        const order=pi===0?role.ability.firstOrder:role.ability.otherOrder;
        for(let source=0;source<12;source++){
          if(state.phases[pi].type!=='night'&&!declared.some(r=>r.player===source+1))continue;
          const positions=[...declared.filter(r=>r.player===source+1&&r.position!==undefined&&(!r.abilityRoleId||r.abilityRoleId===id)).map(r=>r.position),...state.records.filter(r=>r.phase===phaseId&&r.player===source+1&&r.position!==undefined&&(!r.timingRoleId||r.timingRoleId===id)).map(r=>r.position)];
          if(!positions.length&&Number.isInteger(order))positions.push(order*10);
          if(!positions.length&&state.phases[pi].type==='day')positions.push(9997);
          const unknown=!positions.length;
          if(unknown)positions.push(0,9998,...schedule.filter(n=>n.pi===pi&&['action','observe'].includes(n.type)).flatMap(n=>[Math.max(0,n.at%10000-1),Math.min(9998,n.at%10000)]));
          for(const position of new Set(positions))schedule.push({type:'choiceProxy',at:pi*10000+position,pi,source,roleId:id,unknownOrder:unknown,reportOnly:!root.ClockInfo.playerSelection(role)&&!fallback.includes(id)});
        }
      }
    }
    const priority={boundary:0,action:1,choiceProxy:1.5,execution:2,manual:2,observe:3,information:4,end:5};schedule.sort((a,b)=>a.at-b.at||priority[a.type]-priority[b.type]);
    startWorld.whiteboardNotes=[...new Set(unsupported)];
    let nodes=0,limited=false,uncertain=false,found=0,deepestPhase=0;
    const optimizationStats={earlyFacts:0,earlyChoices:0,earlyEndgame:0,equivalentMerged:0,skippedSlots:0,earlyClaims:0,directionTurns:0};
    const identityWords=new Set(['改变角色','交换角色','交换角色和阵营','改变阵营','交换阵营','获得指定角色的能力']);
    const mutationCache=new WeakMap();
    const canMutate=q=>{if(!mutationCache.has(q))mutationCache.set(q,root.ClockRules.steps(q).some(s=>identityWords.has(s.effect)));return mutationCache.get(q);};
    const inheritedClaims=state.phases.map(h=>state.players.map(p=>root.ClockInfo.claimAt(state,p,h.id)));
    const explicitClaims=state.phases.map(h=>state.players.map(p=>p.phaseClaims?.[h.id]));
    const repairActions=state.phases.map(()=>[]);
    schedule.forEach((n,index)=>{if(n.type==='action'&&canMutate(n.q))repairActions[n.pi].push({n,index});});
    function claimImpossible(world,index){
      if(world.choiceNodeOrder||config.earlyPruning===false||!config.honestGoodIdentity||canRevive||manual.length||index>=schedule.length)return false;
      const pi=schedule[index].pi,phase=state.phases[pi];
      const claims=config.carryForwardClaims===false?explicitClaims[pi]:inheritedClaims[pi];
      const wrong=claims.some((claim,p)=>claim&&world.alignments[p]==='善良'&&!root.ClockInfo.claimAllowed(world.roles[p],claim,state.roles));
      if(!wrong)return false;
      // Optimistic repair set: ignore health, conditions and target limits.
      // Any remaining identity/alignment change or acquisition can repair the
      // discrepancy. Never prune because a repair merely looks unlikely.
      if(world.queued.some(t=>canMutate(t.q))||world.delayed.some(t=>t.q&&canMutate(t.q)))return false;
      if(world.profiles.some(p=>p.passives.some(canMutate)))return false;
      if(repairActions[pi].some(t=>t.index>=index&&world.profiles[t.n.source].rules.some(q=>q.id===t.n.q.id&&(q.abilityRoleId||world.roles[t.n.source].id)===t.n.roleId)))return false;
      const log=publicByPhase.get(phase.id),ownDeath=new Set(['死亡时','死亡后的当晚立即','夜晚死亡时','得知自己死亡时','被恶魔杀死时']);
      for(let p=0;p<12;p++)for(const q of world.profiles[p].triggers){
        if(!canMutate(q))continue;
        if(ownDeath.has(q.frequency)&&(!world.alive[p]||log?.deathMode==='names'&&!log.deaths.includes(p+1)))continue;
        return false;
      }
      return true;
    }
    // Native, unique selectors can be inferred without changing saved reports
    // only when no rule can change identities, alignments or borrowed abilities.
    const stableChoiceReporters=!Object.values(profileLibrary).some(pr=>pr.allRules.some(q=>root.ClockRules.steps(q).some(st=>['改变角色','改变角色类型','交换角色','交换角色和阵营','改变阵营','交换阵营','获得指定角色的能力','失去额外能力'].includes(st.effect))));
    // Upper bound only: never infer an extra death from it. Disable whenever
    // intervening identity changes, revival, retention or death-trigger chains
    // would make the bound incomplete. Counts deliberately overestimate.
    function nextNightDeathImpossible(world,pi){
      if(config.earlyPruning===false||config.deathCapacityPruning===false||!stableChoiceReporters||world.profiles.some(pr=>new Set(pr.allRules.map(q=>q.id)).size!==pr.allRules.length))return false;
      const ni=state.phases.findIndex((h,j)=>j>pi&&h.type==='night');if(ni<0)return false;
      const log=publicByPhase.get(state.phases[ni].id),required=log?.deathMode==='names'?log.deaths.length:log?.deathMode==='count'?log.deathCount:0;if(!required)return false;
      let capacity=world.delayed.filter(e=>e.at>=ni*10000&&e.at<(ni+1)*10000&&!['notification','nightTrigger'].includes(e.kind)).length;
      if(world.delayed.some(e=>['notification','nightTrigger'].includes(e.kind)&&e.at<(ni+1)*10000))return false;
      if(world.effects.some(e=>['retain','borrow','mayDeath'].includes(e.kind)&&(e.end===null||e.end>ni*10000)))return false;
      for(let source=0;source<12;source++)for(const q of world.profiles[source].allRules){
        if(!allowed(world,source,q))continue;
        if(!world.alive[source]&&!['仅死亡','存活或死亡'].includes(q.actionLife))continue;
        const steps=root.ClockRules.steps(q);
        if(steps.some(e=>['复活','保留能力','替代本夜死亡结算','取消本次死亡'].includes(e.effect)))return false;
        if(q.requiresSelectionRecord&&!q.quantityWhenLastCount&&q.quantity===1&&q.quantityOp==='恰好'&&world.alignments[source]==='善良'&&!root.ClockInfo.informationUnrestricted(world.roles[source])&&['目标为善良阵营','目标为邪恶阵营'].includes(q.condition)){
          const dayPi=state.phases.findIndex((h,j)=>j>pi&&j<ni&&h.type==='day'),record=state.records.find(r=>r.phase===state.phases[dayPi]?.id&&r.player===source+1&&r.actor===source+1&&r.kind==='selection'&&r.value==='选择过所选每人'&&r.targets.length===1&&(r.ruleId||world.profiles[source].allRules.filter(k=>['你选择','你可以选择'].includes(k.choice)).length===1)&&(!r.ruleId||r.ruleId===q.id)&&(!r.abilityRoleId||r.abilityRoleId===(q.abilityRoleId||world.roles[source].id)));
          if(record&&world.alignments[record.targets[0]-1]!==q.condition.slice(3,5))continue;
        }
        const fatal=steps.filter(e=>['死亡','无视保护死亡','死亡延迟至黎明','可能会死亡'].includes(e.effect));if(!fatal.length)continue;
        if(world.profiles[source].triggers.includes(q)||q.frequency==='持续生效')return false;
        const night=['每晚','每晚（首夜除外）','每个黎明'].includes(q.frequency)||q.frequency==='首夜'&&ni===0;
        // Acquired-first-night scheduling is deliberately left to exact replay.
        if(['你的首个夜晚','你的首个白天'].includes(q.frequency))return false;
        const day=['每个白天','白天结束时'].includes(q.frequency)&&ni>pi+1;
        let n=q.quantityOp==='至少'?12:q.quantity;
        if(q.quantityWhenLastCount){const prior=world.lastChosen[useKey(world,source,q)];if(prior&&prior.length===q.quantityWhenLastCount.count)n=q.quantityWhenLastCount.quantity;}
        if(q.choice==='无需选择'&&!['自己','事件中的玩家'].includes(q.scope))n=12;
        for(const step of fatal){
          if(!night&&!(day&&(step.effect==='可能会死亡'||step.effect==='死亡延迟至黎明'||['下一个夜晚','延迟至黎明'].includes(step.duration))))continue;
          let count=step.targetRef==='能力使用者（行动前）'?1:step.targetRef==='使用者与所选玩家'?Math.min(12,n+1):step.targetRef==='持有所选角色的玩家'?12:n;
          capacity+=count;
        }
      }
      return capacity<required;
    }
    const remembersTargets=!!state.selectionReports?.length||hasSelectionTriggers||Object.values(profileLibrary).some(p=>p.allRules.some(q=>['不能重复选择','不能与上次相同'].includes(q.limit)||q.historyRuleId||q.countRuleId||q.quantityWhenLastCount));
    // RISK: choice readers currently filter actions by exact phase/actor and
    // optional rule/ability. A new cross-phase/history reader must extend this
    // index or keep its actor opaque. Full state equality is still required.
    const actionReaders=new Map();
    for(const record of state.records.flatMap(r=>r.kind==='infoPair'?[r,...root.ClockInfo.members(r)]:[r]).filter(r=>r.choiceLink||r.ruleId||['selection','action'].includes(r.kind))){const ref=record.choiceLink||record,actor=record.kind==='selection'&&record.value==='得知该能力选择了所选每人'?'owner:'+(ref.actor||record.player):ref.actor||record.player;if(!actionReaders.has(actor))actionReaders.set(actor,[]);actionReaders.get(actor).push({phase:record.phase,rule:ref.ruleId,role:ref.abilityRoleId,opaque:record.kind==='action'});}
    function choiceIsRead(actor,phase,role,rule){if(remembersTargets)return true;return (actionReaders.get(actor)||[]).some(r=>config.phaseChoiceMerging===false||r.opaque||(!r.phase||r.phase===phase)&&(!r.rule||r.rule===rule)&&(!r.role||r.role===role));}
    // RISK: equivalence depends on the engine's complete state/read set.
    // New mechanics must audit this projection. Disable equivalenceMerging to
    // investigate missing candidates. Never discard effects, history, counters,
    // queues, observation timing, registration or mathematical abnormality data.
    function equivalentChoiceKey(next,parent,key){
      const view={};
      for(const [name,value] of Object.entries(next)){
        if(value===parent[name])continue;
        if(name==='history'&&value.length===parent.history.length&&value.every((h,i)=>h===parent.history[i]))continue;
        view[name]=value;
      }
      const last=next.actions.at(-1);
      // Earlier actions are the identical parent prefix; beforeStatuses is the
      // same immutable action-entry context for every sibling in this call.
      view.actions={...last,targets:[],targetRoles:[],selectedRole:undefined,beforeStatuses:undefined};
      view.used={...next.used};view.lastChosen={...next.lastChosen};
      delete view.used[key];delete view.lastChosen[key];
      return JSON.stringify(view);
    }
    // Keep DFS state on the heap. A long phase schedule must not consume one
    // JavaScript call frame per action/observation or optional-effect branch.
    const pending=[];let children=[],overflow=false,everFound=false,worldEpoch=-1,directionRounds=0,schedulingSteps=0;
    function walk(index,world){
      if(config.identityConstraint&&index>0&&schedule[index]?.at!==schedule[index-1].at&&config.identityConstraint(world,schedule[index-1].at)===false)return;
      if((world.claimCheckedChanges||0)!==world.changes.length){
        // This branch was already generated/applied and its proof consumed
        // work. Charge the discarded task just like a visited task; otherwise
        // pruning silently grants early identities a larger effective slice.
        if(claimImpossible(world,index)){optimizationStats.earlyClaims++;nodes++;return;}
        world.claimCheckedChanges=world.changes.length;
      }
      if(!hasSelectionTriggers&&config.constraintSearch!==false)while(index>0&&index<schedule.length&&schedule[index].at===schedule[index-1].at){
        const n=schedule[index];let inert=false;
        if(n.type==='action')inert=!world.profiles[n.source].rules.some(q=>q.id===n.q.id&&(q.abilityRoleId||world.roles[n.source].id)===n.roleId);
        else if(n.type==='observe')inert=!!world.observations[n.record.id]||!!(n.roleId&&!root.ClockInformationTiming.manual(n.record)&&n.roleId!==world.roles[n.source].id&&!root.ClockInfo.informationUnrestricted(world.roles[n.source])&&!root.ClockInformationTiming.origins(world).some(e=>e.targetInstance===world.instances[n.source]&&e.abilityRoleId===n.roleId&&e.start<=n.at&&(e.end===null||n.at<e.end)));
        if(!inert)break;
        // These slots neither mutate state nor create a new time boundary.
        // Keep the boundary slot, all triggers and optional deaths; only skip
        // the already-proved no-op siblings at the identical timestamp.
        index++;optimizationStats.skippedSlots++;
      }
      if(pending.length+children.length>=Math.max(100,config.maxPendingWorlds||100000)){limited=true;overflow=true;return;}
      children.push({index,world});
    }
    function visit(index,world){
      deepestPhase=Math.max(deepestPhase,index<schedule.length?schedule[index].pi:state.phases.length);
      // A recorded execution death (or survival of a living executee) requires
      // the target alive immediately beforehand. Only prune early when no
      // configured revival can restore them before execution.
      if(!canRevive&&index<schedule.length){
        const pi=schedule[index].pi,r=publicByPhase.get(state.phases[pi]?.id);
        if(r?.execution==='executed'&&['died','survivedAlive'].includes(r.outcome)&&!world.alive[r.executed-1]&&!world.events.some(e=>e.effect==='被处决'&&Math.floor(e.at/10000)===pi))return;
      }
      nodes++;
      if(world.queued.length){
        const next=branch(world),trigger=next.queued.shift();
        if(next.roles[trigger.source].id!==trigger.roleId){walk(index,next);return;}
        if(trigger.kind==='revivalFirst'){
          const q=next.profiles[trigger.source].rules.find(q=>q.id===trigger.q.id&&q.borrowId===trigger.q.borrowId);
          if(!q||abilityInstance(next,trigger.source,q)!==trigger.life||!actionAlive(next,trigger.source,q,trigger.at)||next.triggered[firstNightKey(next,trigger.source,q)]){walk(index,next);return;}
          next.triggered[firstNightKey(next,trigger.source,q)]=true;
          perform(trigger.source,q,trigger.at,trigger.pi,next,index);return;
        }
        perform(trigger.source,trigger.q,trigger.ctx.at,trigger.ctx.pi,next,index,trigger.ctx);return;
      }
      const scheduledAt=index<schedule.length?schedule[index].at:Infinity;
      const nextAt=Math.min(scheduledAt,...world.delayed.filter(e=>e.at<=(horizon+1)*10000-1).map(e=>e.at));
      // Optional effects branch only at modeled timeline nodes, before the next
      // event. Checking again at the same node is forbidden, including after revival.
      if(nextAt!==Infinity){
        const currentAt=Math.max(index?schedule[index-1].at:0,world.extraAt??-1);
        const candidates=world.effects.flatMap(e=>{
          if(e.kind!=='mayDeath'||!world.alive[e.target])return [];
          const at=e.start<=currentAt&&(e.end===null||currentAt<e.end)&&!world.possibleChecks[e.id+':'+currentAt]?currentAt:nextAt;
          if(e.controlled){const pi=Math.floor(at/10000),control=world.nightControls[pi],dead=new Set(world.events.filter(x=>isPublicDeath(x)&&Math.floor(x.at/10000)===pi).map(x=>x.player));if(control&&control.count!==null&&dead.size>=control.count)return [];}
          const r=publicByPhase.get(state.phases[Math.floor(at/10000)]?.id);
          if(e.start>at||e.end!==null&&at>=e.end||world.possibleChecks[e.id+':'+at]||r?.deathMode==='names'&&!r.deaths.includes(e.target+1)||r?.deathMode==='count'&&r.deathCount===0)return [];
          return [{effect:e,at}];
        }).sort((a,b)=>a.at-b.at);
        const {effect,at}=candidates[0]||{};
        if(effect){
          const skip=branch(world);skip.possibleChecks[effect.id+':'+at]=true;
          // Not triggering is always allowed. It is not a failed ability.
          walk(index,skip);if(limited)return;
          try{
            const status=resolve(world,at)[effect.target];
            if(status.activeEffects.includes(effect.id)){
              const yes=branch(world);yes.possibleChecks[effect.id+':'+at]=true;yes.extraAt=at;
              // One possible-death grant can trigger at most once, even if protected.
              invalidateStatus(yes);yes.effects.find(e=>e.id===effect.id).end=at;
              yes.events.push({at,player:effect.target+1,source:effect.source+1,effect:'可能死亡触发'});
              kill(yes,effect.target,at,effect.source,effect.mechanism,false,effect.controlled,effect.abilityRoleId,effect.origin);
              yes.history.push({at,statuses:clone(resolve(yes,at)),instances:yes.instances.slice()});
              walk(index,yes);
            }
          }catch(e){if(!(e instanceof UnsupportedDependency))throw e;uncertain=true;}
          return;
        }
      }
      if(world.delayed.some(e=>e.at<=Math.min(nextAt,(horizon+1)*10000-1))){
        const next=branch(world),event=next.delayed.slice().sort((a,b)=>a.at-b.at)[0];next.delayed.splice(next.delayed.indexOf(event),1);next.extraAt=event.at;
        if(event.kind==='revivalFirst'){next.queued.push(event);
        }else if(event.kind==='nightTrigger'){
          if(next.roles[event.source].id===event.roleId){const pi=Math.floor(event.at/10000),ctx=baseContext(next,event.source,event.at,pi,event.event);Object.assign(ctx,{healthyAtTrigger:event.healthyAtTrigger,triggerStatus:event.triggerStatus,borrowAvailableAtTrigger:event.borrowAvailableAtTrigger});next.queued.push({source:event.source,q:event.q,ctx,roleId:event.roleId});}
        }else if(event.kind==='notification'){
          if(!next.alive[event.source]&&next.roles[event.source].id===event.roleId){const pi=Math.floor(event.at/10000),ctx=baseContext(next,event.source,event.at,pi,event.event),status=ctx.beforeStatuses[event.source];ctx.healthyAtTrigger=!status.poisoned&&!status.drunk;ctx.triggerStatus=status;const lease=next.effects.find(e=>e.id===event.q.borrowId);ctx.borrowAvailableAtTrigger=!event.q.borrowId||status.activeEffects.includes(event.q.borrowId)||event.borrowAvailableAtTrigger&&lease&&lease.source===event.source&&(lease.end===null||event.at<lease.end);next.queued.push({source:event.source,q:event.q,ctx,roleId:event.roleId});}
        }else {const status=resolve(next,event.at)[event.source],lease=event.borrowId&&next.effects.find(e=>e.id===event.borrowId&&e.kind==='borrow'&&(e.end===null||event.at<e.end)&&e.targetInstance===next.instances[event.source]);
          const eligible=!event.checkSource||next.instances[event.source]===event.sourceInstance&&next.abilityLives[next.instances[event.source]]?.id===event.sourceLife&&(!event.borrowId||!!lease)&&(event.allowDeadSource||status.alive||status.abilityRetained)&&!status.poisoned&&!status.drunk;
          if(eligible)kill(next,event.target,event.at,event.source,event.mechanism,event.ignoreProtection,false,event.abilityRoleId,event.origin);
          else if(event.checkSource&&root.ClockMath.externalImpairment(status,event.source))root.ClockMath.add(next,event.source,event.at,'其他能力阻止延迟死亡生效');
        }
        walk(index,next);return;
      }
      // Copies of the same capability share a night position. There is no
      // seat-number rule for which holder chooses first: search tied blocks.
      // Build permutations lazily through normal budgeted heap tasks.
      if(hasSelectionTriggers&&index<schedule.length&&state.phases[schedule[index].pi].type==='night'&&['action','choiceProxy'].includes(schedule[index].type)&&!Object.hasOwn(world.choiceNodeOrder||{},index)&&(index===0||schedule[index-1].at!==schedule[index].at||schedule[index-1].type==='boundary'||world.choiceTiePlan?.start===index)){
        let plan=world.choiceTiePlan;
        if(!plan||plan.start!==index){
          const at=schedule[index].at,blocks=new Map(),interesting=new Set();let end=index;while(end<schedule.length&&schedule[end].at===at)end++;
          if(world.profiles.some((p,i)=>p.triggers.some(q=>q.frequency==='每夜首次被玩家能力选择时'&&actionAlive(world,i,q,at)&&allowed(world,i,q)&&!world.triggered[selectionTriggerKey(world,i,q,Math.floor(at/10000))])))for(let j=index;j<end;j++){
            const n=schedule[j];if(!['action','choiceProxy'].includes(n.type)||(n.type==='choiceProxy'?!canSupplyChoice(world,n.source,n.pi,at):!aliveAbility(world,n.source,at)))continue;
            const q=n.type==='action'?world.profiles[n.source].rules.find(q=>q.id===n.q.id&&(q.abilityRoleId||world.roles[n.source].id)===n.roleId):null;
            const owns=n.type==='action'?!!q:world.roles[n.source].id===n.roleId||world.effects.some(e=>e.kind==='borrow'&&e.target===n.source&&e.abilityRoleId===n.roleId&&e.targetInstance===world.instances[n.source]&&e.start<=at&&(e.end===null||at<e.end));
            if(!owns)continue;const key=n.source+':'+n.roleId;if(!blocks.has(key))blocks.set(key,[]);blocks.get(key).push(j);
            if(n.type==='choiceProxy'||q&&playerChoiceRule(q))interesting.add(key);
          }
          for(let j=index;j<end;j++){const n=schedule[j];if(!['observe','information'].includes(n.type)||!n.roleId)continue;const key=n.source+':'+n.roleId;if(blocks.has(key))blocks.get(key).push(j);}
          if(interesting.size&&blocks.size>1){const all=[...blocks.values()].map(xs=>xs.sort((a,b)=>a-b)),active=new Set(all.flat());plan={start:index,end,blocks:all,remaining:all.map((_,i)=>i),ordered:[],rest:Array.from({length:end-index},(_,i)=>index+i).filter(i=>!active.has(i))};}
          else plan=null;
        }
        if(plan){
          if(plan.remaining.length){for(const chosen of plan.remaining){const next=branch(world);next.choiceTiePlan={...plan,remaining:plan.remaining.filter(i=>i!==chosen),ordered:[...plan.ordered,...plan.blocks[chosen]]};walk(index,next);}return;}
          const next=branch(world),order=[...plan.ordered,...plan.rest];next.choiceNodeOrder={...world.choiceNodeOrder,...Object.fromEntries(order.map((j,i)=>[index+i,j]))};next.choiceTiePlan=null;walk(index,next);return;
        }
      }
      if(index>0&&(index===schedule.length||schedule[index].at!==schedule[index-1].at)){
        const lastAt=Math.max(schedule[index-1].at,world.extraAt??-1);
        try{const statuses=resolve(world,lastAt);for(const e of manual){if(!['中毒','醉酒','保护','清醒且健康'].includes(e.effect)||e.at>lastAt||e.until!==null&&lastAt>=e.until)continue;const s=statuses[e.player-1];if(e.effect==='中毒'&&!s.poisoned||e.effect==='醉酒'&&!s.drunk||e.effect==='保护'&&!s.protected&&!s.demonProtected||e.effect==='清醒且健康'&&(s.poisoned||s.drunk))return;}root.ClockMath.passives(world,lastAt,statuses);world.history.push({at:lastAt,statuses:clone(statuses),instances:world.instances.slice()});}catch(e){if(!(e instanceof UnsupportedDependency))throw e;uncertain=true;return;}
      }
      if(index===schedule.length){
        const missing=state.records.filter(r=>r.kind!=='custom'&&!world.observations[r.id]);
        if(missing.length){if(missing.some(r=>!world.observationDeferrals[r.id]))uncertain=true;return;}
        bindActivities(world);return;
      }

      const node=schedule[world.choiceNodeOrder?.[index]??index],phase=state.phases[node.pi],at=node.at;
      if(index>0){const lastPi=schedule[index-1].pi,r=publicByPhase.get(state.phases[lastPi]?.id);
        if(r&&r.deathMode!=='unknown'){
          const deaths=new Set(world.events.filter(e=>isPublicDeath(e)&&Math.floor(e.at/10000)===lastPi).map(e=>e.player));
          if(r.deathMode==='names'&&[...deaths].some(p=>!r.deaths.includes(p))||r.deathMode==='count'&&deaths.size>r.deathCount)return;
        }
      }
      try{
        if(node.type==='boundary'){refreshPassives(world,at);walk(index+1,world);return;}
        if(node.type==='information'){
          if(!node.roleId||world.roles[node.source].id===node.roleId||Object.entries(world.informationSources).some(([id,s])=>s.roleId===node.roleId&&state.records.some(r=>r.id===id&&r.player===node.source+1&&r.phase===phase.id))){
            const times=new Set(state.records.filter(r=>r.phase===phase.id&&r.player===node.source+1&&root.ClockMath.INFO.has(r.kind)&&world.observationTimes[r.id]!==undefined&&world.observationTimes[r.id]<=at).map(r=>world.observationTimes[r.id]));
            for(const infoAt of times)root.ClockMath.information(world,{...node,at:infoAt},config,resolve,w=>createRuntime(w,true));
          }
          walk(index+1,world);return;
        }
        if(node.type==='predicateSnapshot'){world.history.push({at,statuses:clone(resolve(world,at)),instances:world.instances.slice()});walk(index+1,world);return;}
        if(node.type==='manual'){
          const e=node.event,p=e.player-1,s=resolve(world,at)[p];
          if(e.effect==='死亡'){if(!world.events.some(x=>isPublicDeath(x)&&x.player===e.player&&x.at===at))return;}
          else if(e.effect==='复活'){if(!world.events.some(x=>x.effect==='复活'&&x.player===e.player&&x.at===at))return;} // No implemented revival ability can generate this required event in the blank-ability model.
          else if(['中毒','醉酒','保护','清醒且健康'].includes(e.effect)){
            const ok=e.effect==='中毒'?s.poisoned:e.effect==='醉酒'?s.drunk:e.effect==='保护'?s.protected||s.demonProtected:!s.poisoned&&!s.drunk;
            if(!ok)return;
          }else world.events.push({...e,roleId:s.roleId,team:s.team,alignment:s.alignment,beforeStatuses:clone(resolve(world,at))});
          walk(index+1,world);return;
        }
        if(node.type==='observe'){
          if(node.untrustedOnly&&config.honestGoodInfo!==false&&world.alignments[node.source]!=='邪恶'&&!root.ClockInfo.informationUnrestricted(world.roles[node.source])){walk(index+1,world);return;}
          const timing=root.ClockInformationTiming,linked=timing.linked(node.record),manualTiming=timing.manual(node.record);
          if(world.observations[node.record.id]){walk(index+1,world);return;}
          if(node.roleId&&!manualTiming&&node.roleId!==world.roles[node.source].id&&!timing.origins(world).some(e=>e.targetInstance===world.instances[node.source]&&e.abilityRoleId===node.roleId&&e.start<=at&&(e.end===null||at<e.end))){walk(index+1,world);return;}
          const current=resolve(world,at);
          const ownedRoles=new Set([world.roles[node.source].id,...world.effects.filter(e=>e.kind==='borrow'&&e.target===node.source&&e.targetInstance===world.instances[node.source]&&e.start<=at&&(e.end===null||at<e.end)).map(e=>e.abilityRoleId)]);
          const providers=timing.sources(world,node.source,at,current,world.instances),untrusted=config.honestGoodInfo===false||current[node.source].alignment==='邪恶'||current[node.source].informationUnrestricted;
          const sourceRoles=new Set(providers.map(s=>s.roleId));if(untrusted)sourceRoles.add(world.roles[node.source].id);if(current[node.source].informationUnrestricted){const claim=node.record.timingRoleId||root.ClockInfo.claimAt(state,state.players[node.source],phase.id);if(claim)sourceRoles.add(claim);}
          if(world.observations[node.record.id]||node.roleId&&!manualTiming&&!(linked?ownedRoles:sourceRoles).has(node.roleId)){
            if(!world.observations[node.record.id]&&!linked&&!manualTiming&&ownedRoles.has(node.roleId)){const deferred=branch(world);deferred.observationDeferrals[node.record.id]=true;walk(index+1,deferred);}else walk(index+1,world);return;
          }
          const future=()=>schedule.slice(index+1).filter(n=>n.pi===node.pi);
          const laterSource=()=>future().some(n=>n.type==='observe'&&n.record.id===node.record.id&&sourceRoles.has(n.roleId));
          const laterGrant=()=>future().some(n=>n.type==='action'&&root.ClockRules.steps(n.q).some(s=>s.effect==='获得指定角色的能力'));
          if(!manualTiming&&!linked&&(laterSource()||laterGrant())){const deferred=branch(world);deferred.observationDeferrals[node.record.id]=true;walk(index+1,deferred);}
          let options=(phase.type==='day'||node.unknownPosition)&&node.record.position===undefined?[...world.history.filter(h=>Math.floor(h.at/10000)===node.pi),{at,statuses:current,instances:world.instances}]:[{at,statuses:current,instances:world.instances}];
          if(hasSelectionTriggers&&node.unknownPosition&&!manualTiming&&!linked){const selected=world.actions.findLast(a=>a.proxy&&a.phase===phase.id&&a.owner===node.source+1&&a.roleId===node.roleId&&a.afterStatuses);if(selected)options=[{at:selected.at,statuses:selected.afterStatuses,instances:selected.afterInstances}];}
          const seen=new Set();
          for(const option of options){const statuses=deathInformationStatuses(world,node.source,option.at,option.statuses);
            if(config.constraintObservations?.[node.record.id]!==undefined&&config.constraintObservations[node.record.id]!==option.at)continue;
            const instance=option.instances?.[node.source]||world.instances[node.source];
            let source;
            if(linked||manualTiming)source={kind:linked?'action':'manual-state',roleId:node.record.timingRoleId||node.roleId||statuses[node.source].roleId,instance,at:option.at};
            else {
              const available=timing.sources(world,node.source,option.at,statuses,option.instances||world.instances);
              if(statuses[node.source].informationUnrestricted)available.push({kind:'unrestricted',roleId:node.record.timingRoleId||root.ClockInfo.claimAt(state,state.players[node.source],phase.id)||statuses[node.source].roleId,instance,at:option.at});
              if(config.honestGoodInfo===false||statuses[node.source].alignment==='邪恶')available.push({kind:'untrusted',roleId:statuses[node.source].roleId,instance,at:option.at});
              source=available.find(s=>(!node.untrustedOnly||s.kind==='untrusted')&&(!node.roleId||s.roleId===node.roleId));if(!source)continue;
            }
            let sourceOptions=[source];
            if(world.hasAbilityMarks&&manualTiming&&!linked&&root.ClockInfo.usesAbilityMarks(node.record)){
              const available=timing.sources(world,node.source,option.at,statuses,option.instances||world.instances).filter(s=>!node.record.timingRoleId||s.roleId===node.record.timingRoleId);
              if(available.length)sourceOptions=available;
            }
            for(const source of sourceOptions){
            if(options.length>1||sourceOptions.length>1){const {at:ignored,...origin}=source,key=JSON.stringify([observationKey(world,statuses,option.at,node.pi),origin]);if(seen.has(key))continue;seen.add(key);}
            const next=branch(world);next.state=state;next.observations[node.record.id]=clone(statuses);next.observationTimes[node.record.id]=option.at;
            next.informationSources[node.record.id]=source;delete next.observationDeferrals[node.record.id];
            timing.bindMarks(next,node.record,source);

            if(node.record.kind!=='roleEvent'&&!informationMayRegister(next,node.record)&&config.honestGoodInfo&&INFO.has(node.record.kind)&&!node.record.choiceLink&&(node.record.kind!=='selection'||node.record.value==='得知该能力选择了所选每人')&&statuses[node.source].alignment==='善良'){
              const status=statuses[node.source];
              const truth=config.factValue?.(node.record,createRuntime(next));
              if(root.ClockInfo.allowed(node.record,status,r=>config.factValue?.(r,createRuntime(next)))===false)continue;
            }
            walk(index+1,next);if(limited)break;
            }
            if(limited)break;
          }
          return;
        }
        if(node.type==='choiceProxy'){
          const source=node.source,proxyKey=node.pi+':'+source+':'+node.roleId;
          if(node.reportOnly&&!root.ClockInfo.selectionReportsAt(state,phase.id,source+1).some(r=>!r.abilityRoleId||r.abilityRoleId===node.roleId)){walk(index+1,world);return;}
          if(world.proxyChoiceUsed?.[proxyKey]||!canSupplyChoice(world,source,node.pi,at)){walk(index+1,world);return;}
          const own=world.roles[source].id===node.roleId,lease=world.effects.find(e=>e.kind==='borrow'&&e.target===source&&e.abilityRoleId===node.roleId&&e.targetInstance===world.instances[source]&&e.start<=at&&(e.end===null||at<e.end)&&(e.source===source||resolve(world,at)[source].activeEffects.includes(e.id)));
          const attempted=!own&&!lease&&root.ClockInfo.selectionReportsAt(state,phase.id,source+1).some(r=>!r.abilityRoleId||r.abilityRoleId===node.roleId)&&world.failedEffects.some(e=>e.kind==='borrowTiming'&&e.target===source&&e.abilityRoleId===node.roleId&&e.targetInstance===world.instances[source]&&e.start<=at&&(e.end===null||at<e.end));
          if(!own&&!lease&&!attempted){walk(index+1,world);return;}
          const receivers=world.profiles.flatMap((p,i)=>p.triggers.some(q=>q.frequency==='每夜首次被玩家能力选择时'&&actionAlive(world,i,q,at)&&allowed(world,i,q)&&borrowedAvailable(world,i,q,at)&&!world.triggered[selectionTriggerKey(world,i,q,node.pi)])?[i]:[]);
          const status=resolve(world,at)[source],honest=status.alignment==='善良';
          const reports=honest?state.records.filter(r=>r.phase===phase.id&&r.kind==='selection'&&r.player===source+1&&r.actor===source+1&&r.value!=='得知该能力选择了所选每人'&&(!r.abilityRoleId||r.abilityRoleId===node.roleId)&&['选择过所选每人','未选择过所选任何人','至少选择过其中一人','选择零名玩家'].includes(r.value)):[];
          const declarations=root.ClockInfo.selectionReportsAt(state,phase.id,source+1).filter(r=>(!r.abilityRoleId||r.abilityRoleId===node.roleId)&&(!r.ruleId||r.ruleId==='@possible-player-selection'));
          if(!receivers.length&&!reports.length&&!declarations.length){walk(index+1,world);return;}
          if(node.unknownOrder&&declarations.length)walk(index+1,branch(world));
          const exact=status.alignment==='善良'?declarations:[],spec=root.ClockInfo.playerSelection(state.roles.find(r=>r.id===node.roleId)),domain=root.ClockInfo.selectionDomain(spec,source,resolve(world,at));
          const required=new Set(reports.filter(r=>r.value==='选择过所选每人').flatMap(r=>r.targets.map(p=>p-1))),forbidden=new Set(reports.filter(r=>r.value==='未选择过所选任何人').flatMap(r=>r.targets.map(p=>p-1))),zero=reports.some(r=>r.value==='选择零名玩家');
          if([...required].some(p=>forbidden.has(p))||zero&&required.size)return;
          const optional=receivers.filter(p=>domain.includes(p)&&!required.has(p)&&!forbidden.has(p)&&!zero),proposals=[];
          if(exact.length)proposals.push({targets:exact[0].targets.map(p=>p-1),activated:exact[0].activated!==false});
          else for(let n=0;n<=optional.length;n++)for(const xs of combinations(optional,n))proposals.push({targets:[...new Set([...required,...xs])],activated:true});
          for(const proposal of proposals){
            const targets=proposal.targets.slice(),activated=proposal.activated;if(zero&&targets.length)continue;
            if(targets.some(p=>!domain.includes(p)||forbidden.has(p))||[...required].some(p=>!targets.includes(p)))continue;
            if(spec&&activated){if(targets.length>spec.max)continue;if(exact.length&&targets.length<spec.min)continue;for(const p of domain)if(targets.length<spec.min&&!targets.includes(p)&&!receivers.includes(p)&&!forbidden.has(p))targets.push(p);if(targets.length<spec.min)continue;}
            if(exact.some(r=>!root.ClockInfo.selectionMatches(r,{targets:targets.map(p=>p+1),activated,roleId:node.roleId,ruleId:'@possible-player-selection',at})))continue;
            let valid=true;for(const r of reports.filter(r=>r.value==='至少选择过其中一人'))if(!r.targets.some(p=>targets.includes(p-1))){const extra=r.targets.map(p=>p-1).find(p=>!forbidden.has(p)&&!receivers.includes(p));if(extra===undefined){valid=false;break;}targets.push(extra);}
            if(!valid||spec&&activated&&(targets.length<spec.min||targets.length>spec.max))continue;
            const next=branch(world);next.proxyChoiceUsed={...world.proxyChoiceUsed,[proxyKey]:true};next.proxySelectionRecords={...world.proxySelectionRecords,...Object.fromEntries(reports.map(r=>[r.id,true]))};
            if(targets.length||declarations.length){const proxyAction={phase:phase.id,player:source+1,owner:source+1,targets:targets.map(p=>p+1),beforeStatuses:clone(resolve(next,at)),targetRoles:targets.map(p=>next.roles[p].id),effect:'记录选择',activated,...(trackSelections?{selectionAction:true,chosenTargets:targets.map(p=>p+1),effectiveTargets:targets.map(p=>p+1)}:{}),at,roleId:node.roleId,identityRoleId:world.roles[source].id,ruleId:'@possible-player-selection',proxy:true,...(attempted?{perceivedSelection:true}:{}),...(declarations.length?{selectionReportIds:declarations.map(r=>r.id)}:{}),completeChoices:false};next.actions.push(proxyAction);if(activated&&!attempted)for(const target of targets)choiceReaction(next,source,node.roleId,target,at,node.pi);proxyAction.afterStatuses=clone(resolve(next,at));proxyAction.afterInstances=next.instances.slice();}
            next.history.push({at,statuses:clone(resolve(next,at)),instances:next.instances.slice()});
            // With unknown order, a no-hit proposal is also deferred to later
            // nodes. Only an actual relevant selection consumes its occurrence.
            if(node.unknownOrder&&!declarations.length&&!targets.some(p=>receivers.includes(p)))next.proxyChoiceUsed={...next.proxyChoiceUsed,[proxyKey]:false};
            walk(index+1,next);if(limited)break;
          }
          return;
        }
        if(node.type==='action'){
          const q=world.profiles[node.source].rules.find(q=>q.id===node.q.id&&(q.abilityRoleId||world.roles[node.source].id)===node.roleId);
          if(!q||!actionAlive(world,node.source,q,at)||(q.acquiredAt??world.gainedAt[node.source])===at||!borrowedAvailable(world,node.source,q,at)){walk(index+1,world);return;}
          const gained=q.acquiredAt??world.gainedAt[node.source]??-1,gainPi=Math.max(0,Math.floor(gained/10000));
          if(q.frequency==='你的首个夜晚'){
            if(world.triggered[firstNightKey(world,node.source,q)]){walk(index+1,world);return;}
            let first=gained<0?0:gainPi+(state.phases[gainPi].type==='day'?1:gained%10000>=at%10000?2:0);if(node.pi!==first){walk(index+1,world);return;}
          }
          if(q.frequency==='你的首个白天'&&node.pi!==(gained<0?1:gainPi+(state.phases[gainPi].type==='night'?1:gained%10000>=at%10000?2:0))){walk(index+1,world);return;}
          perform(node.source,q,at,node.pi,world,index+1);return;
        }
        if(node.type==='execution'){
          const record=publicByPhase.get(phase.id),targets=record?.execution==='none'?[null]:record?.execution==='executed'?[record.executed-1]:[null,...Array.from({length:12},(_,i)=>i)];
          for(const target of targets){const next=branch(world);next.state=state;
            if(target!==null){
              const before=publicAlive(next,target),actualBefore=next.alive[target];
              if(record?.outcome==='deadBefore'&&before)continue;
              if(['died','survivedAlive'].includes(record?.outcome)&&!before)continue;
              const execution={player:target+1,at,effect:'被处决',wasAlive:before,causedDeath:false,...(next.publicAlive?{wasActuallyAlive:actualBefore,causedPublicDeath:false}:{}),roleId:next.roles[target].id,team:next.roles[target].team,beforeStatuses:clone(resolve(next,at))};next.events.push(execution);
              // A public corpse can still be secretly alive. Only genuine
              // corpses avoid kill(), including repeated death triggers.
              if(actualBefore)kill(next,target,at,null,'execution');
              const died=actualBefore&&!next.alive[target],announced=before&&!publicAlive(next,target);execution.causedDeath=died;if(next.publicAlive)execution.causedPublicDeath=announced;
              if(record?.outcome==='died'&&!announced)continue;
              if(['survived','survivedAlive'].includes(record?.outcome)&&announced)continue;
            }
            walk(index+1,next);if(limited)break;
          }return;
        }
        if(node.type==='end'){
          if(!independentSelectionsValid(world,node.pi)){optimizationStats.earlyChoices++;return;}
          if(root.ClockEndgame&&!root.ClockEndgame.nightVerdict(world,node.pi).compatible)return;
          const r=publicByPhase.get(phase.id),deaths=[...new Set(world.events.filter(e=>isPublicDeath(e)&&Math.floor(e.at/10000)===node.pi).map(e=>e.player))].sort((a,b)=>a-b);
          if(world.nightControls[node.pi]&&world.nightControls[node.pi].count!==null&&deaths.length!==world.nightControls[node.pi].count)return;
          if(r?.deathMode==='names'&&(deaths.length!==r.deaths.length||deaths.some(p=>!r.deaths.includes(p))))return;
          if(r?.deathMode==='count'&&deaths.length!==r.deathCount)return;
          if(r?.revivals!==undefined){const actual=new Set(world.events.filter(e=>e.effect==='复活'&&Math.floor(e.at/10000)===node.pi).map(e=>e.player)),required=new Set([...r.revivals,...manual.filter(e=>e.effect==='复活'&&Math.floor(e.at/10000)===node.pi).map(e=>e.player)]);if([...required].some(p=>!actual.has(p))||r.revivalsComplete&&[...actual].some(p=>!required.has(p)))return;}

          if(nextNightDeathImpossible(world,node.pi)){optimizationStats.earlyDeathCapacity=(optimizationStats.earlyDeathCapacity||0)+1;return;}
          world.phaseIdentities.push({phase:phase.id,at,roles:world.roles.map(r=>r.id),alignments:world.alignments.slice(),statuses:resolve(world,at)});
          const snapshot=world.phaseIdentities.at(-1);
          // Internal reverse proposals constrain this exact process, never the
          // user's facts. A failed proposal does not exclude the initial tuple.
          if(config.phaseConstraint&&config.phaseConstraint(snapshot)===false)return;
          if(config.honestGoodInfo&&state.records.some(r=>r.kind!=='custom'&&r.phase===phase.id&&world.observations[r.id]?.[r.player-1].alignment==='善良'&&!world.observations[r.id]?.[r.player-1].informationUnrestricted&&!root.ClockInformationTiming.valid(world,world.informationSources[r.id])))return;
          if(config.honestGoodIdentity&&state.players.some(p=>{const claim=config.carryForwardClaims===false?p.phaseClaims?.[phase.id]:root.ClockInfo.claimAt(state,p,phase.id);return claim&&snapshot.statuses[p.id-1].alignment==='善良'&&!root.ClockInfo.claimAllowed(state.roles.find(r=>r.id===snapshot.roles[p.id-1]),claim,state.roles);}))return;
          if(config.earlyPruning!==false){
            // A closed mathematical window cannot gain new past activities.
            // Deliberately over-approximate its upper bound: count every
            // impaired body and every effect owner, even if their ability
            // actually worked. Never assume intoxication implies failure.
            if(config.honestGoodInfo&&state.records.some(m=>{
              if(m.kind!=='abnormalCount'||m.phase!==phase.id||m.ruleId||m.choiceLink)return false;
              const status=world.observations[m.id]?.[m.player-1];
              if(!status||status.alignment!=='善良'||status.informationUnrestricted||status.forceFalse||!status.forceTrue&&(status.poisoned||status.drunk))return false;
              const range=root.ClockMath.windowFor(world,m);
              // Acquired instances can move between bodies. Leave those
              // windows to the existing provenance-aware complete check.
              if([...world.effects,...world.failedEffects].some(e=>['borrow','borrowTiming'].includes(e.kind)&&e.start<=range.end))return false;
              const possible=new Set(world.abnormalEvents.filter(e=>e.at>=range.start&&e.at<=range.end).map(e=>e.player));
              for(const h of [...world.history,{at,statuses:snapshot.statuses}])if(h.at>=range.start&&h.at<=range.end)for(let p=0;p<12;p++)if(h.statuses[p].poisoned||h.statuses[p].drunk||h.statuses[p].forceFalse)possible.add(p);
              for(const [id,view] of Object.entries(world.observations))if(world.observationTimes[id]>=range.start&&world.observationTimes[id]<=range.end)for(let p=0;p<12;p++)if(view[p].poisoned||view[p].drunk||view[p].forceFalse)possible.add(p);
              for(const e of [...world.effects,...world.failedEffects])if(e.start<=range.end&&(e.end===null||e.end>range.start)&&Number.isInteger(e.source))possible.add(e.source);
              possible.delete(m.player-1);
              return m.resultNumber>possible.size;
            })){optimizationStats.earlyFacts++;return;}
            // Only completed objective snapshots are immutable. Information
            // with unresolved registration, action bindings or math waits for
            // the existing final checks; unknown values are never pruned.
            const phaseFacts=(state.facts||[]).filter(f=>f.timeScope==='phase'&&f.phase===phase.id);
            if(phaseFacts.length&&phaseFacts.some(f=>config.factValue?.(f,createRuntime(world,true))===false)){optimizationStats.earlyFacts++;return;}
            const completedChoices=state.records.filter(r=>r.phase===phase.id&&r.kind==='selection'&&r.value!=='得知该能力选择了所选每人'&&r.actor===r.player&&world.observations[r.id]?.[r.player-1].alignment==='善良'&&snapshot.statuses[r.player-1].alignment==='善良'&&!world.history.some(h=>Math.floor(h.at/10000)===node.pi&&h.statuses[r.player-1].alignment!=='善良'));
            if(config.honestGoodInfo&&completedChoices.some(r=>config.factValue?.(r,createRuntime(world,true))===false)){optimizationStats.earlyChoices++;return;}
            if(root.ClockEndgame){
              // Avoid repeatedly sorting/replaying an unremarkable prefix.
              // This is only a trigger for the exact check, never a verdict.
              const suspect=ss=>!ss.some(s=>s.team==='恶魔'&&(s.actualAlive??s.alive))||ss.filter(s=>s.actualAlive??s.alive).length<=2;
              const needsCheck=suspect(snapshot.statuses)||world.history.slice(world.endgameHistoryCursor||0).some(h=>suspect(h.statuses))||world.events.slice(world.endgameEventCursor||0).some(e=>e.effect==='胜负');
              if(needsCheck){
                const prefix={...world,history:[...world.history,{at,statuses:snapshot.statuses}]};
                const verdict=root.ClockEndgame.worldVerdict(prefix,{...config,throughPhase:node.pi});
                if(!verdict.compatible&&!verdict.unknown){optimizationStats.earlyEndgame++;return;}
              }
              world.endgameHistoryCursor=world.history.length;world.endgameEventCursor=world.events.length;
            }
          }
          walk(index+1,world);
        }
      }catch(e){if(!(e instanceof UnsupportedDependency))throw e;uncertain=true;}
    }
    function perform(source,q,at,pi,world,resume,eventContext=null){
      if(!allowed(world,source,q)||!eventContext?.borrowAvailableAtTrigger&&!borrowedAvailable(world,source,q,at)){walk(resume,world);return;}
      const key=useKey(world,source,q),ctx=eventContext||baseContext(world,source,at,pi),abilityRoleId=q.abilityRoleId||ctx.sourceRole.id,phase=state.phases[pi];
      if(q.requiresSelectionRecord&&!state.records.some(r=>r.kind==='selection'&&r.actor===source+1&&r.player===source+1&&r.phase===phase.id&&r.value!=='得知该能力选择了所选每人'&&(!r.ruleId||r.ruleId===q.id)&&(!r.abilityRoleId||r.abilityRoleId===abilityRoleId))){walk(resume,world);return;}
      if(['命题成立','命题不成立'].includes(q.condition)){
        let observedPi=pi;if(q.predicateTime==='前一个白天'){observedPi--;while(observedPi>=0&&state.phases[observedPi].type!=='day')observedPi--;}
        const phaseId=state.phases[observedPi]?.id,statement=(state.abilityStatements||[]).find(x=>x.phase===phaseId&&x.player===source+1&&x.ruleId===q.id&&x.abilityRoleId===abilityRoleId);
        if(!statement){walk(resume,world);return;}
        const pos=q.predicateTime==='前一个白天'?(statement.position??5000):at%10000;
        const projected={...world,history:world.history.concat({at,statuses:clone(resolve(world,at)),instances:world.instances.slice()})};
        const predicate={...statement,id:'ability-predicate:'+q.id,player:null,phase:phaseId,timeScope:'phase',position:pos};
        ctx.predicateTruth=config.factValue?.(predicate,createRuntime(projected));
        if(ctx.predicateTruth!==true&&ctx.predicateTruth!==false)throw new UnsupportedDependency('能力命题尚不能确定真假');
        if(ctx.predicateTruth!==(q.condition==='命题成立')){walk(resume,world);return;}
      }
      if(q.condition==='此前夜晚累计击杀大于上一夜编号'&&q.choice==='说书人选择'&&!historicalKillThreshold(world,q,ctx)){walk(resume,world);return;}
      if(q.condition==='前一个白天无人死亡'&&!previousDayNobodyDied(world,pi)){walk(resume,world);return;}
      if(q.condition==='前一个白天有指定类型死亡'&&!previousDayDeath(world,pi,q.conditionValue)){walk(resume,world);return;}
      if(!eventContext&&!q.automaticResolution){const status=resolve(world,at)[source],blockers=world.effects.filter(e=>e.kind==='suppressAction'&&e.target===source&&status.activeEffects.includes(e.id)&&(e.parameter==='*'||e.parameter===abilityRoleId));
        if(blockers.length){world.events.push({at,player:source+1,effect:'主动行动被跳过',abilityRoleId,ruleId:q.id,sources:blockers.map(e=>e.source+1)});if(!status.poisoned&&!status.drunk&&blockers.some(e=>e.source!==source||e.sourceRoleId!==abilityRoleId))root.ClockMath.add(world,source,at,'其他能力阻止主动行动');walk(resume,world);return;}}
      let roleChoices=q.roleChoice?state.roles.filter(r=>!r.retired&&r.team!=='旅行者'&&(q.roleChoice!=='不在场的非旅行者角色'||!world.roles.some(x=>x.id===r.id))&&(q.roleChoice!=='镇民或外来者角色'||['镇民','外来者'].includes(r.team))&&(q.roleChoice!=='镇民角色'||r.team==='镇民')):[undefined];
      if(q.roleChoice&&orbits.length){const used=new Set(world.actions.map(a=>a.selectedRole)),first=new Map();for(const r of roleChoices){const g=orbitByRole.get(r.id);if(g&&!used.has(r.id)&&!first.has(g))first.set(g,r.id);}roleChoices=roleChoices.filter(r=>{const g=orbitByRole.get(r.id),keep=!g||used.has(r.id)||first.get(g)===r.id;if(!keep)roleChoicesMerged++;return keep;});}
      let choices=[];if(q.choice==='你可以选择'||q.optionalActivation)choices.push({targets:[],activated:false});
      for(const selectedRole of roleChoices){
        const pool=targetsFor(world,q,source,ctx.event,selectedRole,pi,at).filter(p=>(q.limit!=='不能重复选择'||!(world.used[key]||[]).includes(p))&&(q.limit!=='不能与上次相同'||!(world.lastChosen[key]||[]).includes(p)));
        if(q.choice==='无需选择')choices.push({targets:pool,activated:true,selectedRole});
        else {const history=q.quantityWhenLastCount,matched=history&&world.lastChosen[key]!==undefined&&world.lastChosen[key].length===history.count;const min=matched?history.quantity:q.quantityOp==='至多'?0:q.quantity,max=matched?history.quantity:q.quantityOp==='至少'?pool.length:q.quantity,ordered=q.orderedTargets||root.ClockRules.steps(q).some(step=>['本次第一个所选玩家','本次第二个所选玩家'].includes(step.targetRef)||step.parameter==='本次第一个所选玩家行动前角色');for(let n=min;n<=max;n++)for(const targets of selections(pool,n,ordered))choices.push({targets,activated:true,selectedRole});}
      }
      const recipientSteps=root.ClockRules.steps(q);
      if(recipientSteps.some(s=>s.recipientCount!==undefined)){
        for(let si=0;si<recipientSteps.length;si++){const step=recipientSteps[si];if(step.recipientCount===undefined)continue;
          choices=choices.flatMap(c=>{if(!c.activated)return [c];const pool=[...new Set(objects({...ctx,selected:c.targets,selectedRole:c.selectedRole},step.targetRef))],n=pool.length?step.recipientCount:0;return combinations(pool,n).map(xs=>({...c,effectTargets:{...c.effectTargets,[si]:xs}}));});
        }
      }
      if(config.prioritizeRoleEvidence!==false&&q.effect==='改变角色'&&q.parameter==='本次选择的角色'&&q.roleChoice&&config.factValue){
        // Ordering only: try identity changes fitting this phase's recorded role
        // propositions first. Every choice remains available and is checked by
        // the normal effect, information, death and terminal constraints.
        const hints=state.records.filter(r=>r.phase===phase.id&&!root.ClockInfo.hasReference(r)&&['identity','candidate','roleType','presence','guessCount'].includes(r.kind)&&(r.position===undefined||r.position>=at%10000));
        if(hints.length){
          const actual=world.roles.map((r,p)=>({...r,alignment:world.alignments[p]}));
          const score=roles=>hints.reduce((n,r)=>n+(config.factValue(r,{...createRuntime(world),evaluate(){return undefined;},rolesFor(){return roles;}})===true?1:0),0);
          choices=choices.map((c,index)=>{if(!c.selectedRole||c.targets.length!==1)return {c,index,score:-1};const projected=actual.slice(),p=c.targets[0];projected[p]={...c.selectedRole,alignment:world.alignments[p]};return {c,index,score:score(projected)};}).sort((a,b)=>b.score-a.score||a.index-b.index).map(x=>x.c);
        }
      }
      if(causalPlan&&choices.length>1&&config.factValue&&q.effect==='改变角色'&&q.roleChoice){
        // Search order only. Simulate the actual configured compound action,
        // including passives and health dependencies, to find which choices
        // can explain outstanding information. All choices remain available.
        const scored=choices.map((c,index)=>{
          let score=Infinity;
          if(!budget())return {c,index,score};
          try{
            const trial=branch(world),context={...ctx,selected:c.targets,selectedRole:c.selectedRole,usageKey:key},status=resolve(trial,at)[source];
            if(c.activated&&(eventContext?ctx.healthyAtTrigger!==false:!status.poisoned&&!status.drunk))apply(trial,source,q,c.targets,pi,at,context);
            score=root.ClockCausal.rank(causalPlan,trial,phase.id,resolve(trial,at),createRuntime,config.factValue,config);
            // Ordering only: prefer a change that can affect an active body
            // over spending the action solely on inactive corpses. Retained
            // dead abilities and every other choice remain searchable.
            if(c.targets.length&&c.targets.every(p=>!ctx.beforeStatuses[p].alive&&!ctx.beforeStatuses[p].abilityRetained))score+=1;
          }catch(e){if(!(e instanceof UnsupportedDependency)&&!(e instanceof RangeChoice))throw e;}
          return {c,index,score};
        });
        choices=scored.sort((a,b)=>a.score-b.score||a.index-b.index).map(x=>x.c);
      }
      if(!choices.length){walk(resume,world);return;} 
      if(causalPlan&&choices.length>1){
        // Ordering only: public outcomes and phase claims guide the next trial.
        // Replacements, protection and intoxication can invalidate the direct
        // explanation, so no target or inactive option is removed here.
        const effects=root.ClockRules.steps(q).map(s=>s.effect);
        let record=publicByPhase.get(phase.id);
        if(effects.includes('可能会死亡')){
          const nextDay=state.phases.findIndex((p,i)=>i>=pi&&p.type==='day');
          record=publicByPhase.get(state.phases[nextDay]?.id);
        }
        if(effects.some(e=>['死亡','无视保护死亡','死亡延迟至黎明','可能会死亡','交换角色','交换角色和阵营','交换阵营'].includes(e))){
          choices=choices.map((c,index)=>{
            let score=0;
            if(c.activated&&record?.deathMode==='names')for(const p of c.targets){
              if(effects.some(e=>['死亡','无视保护死亡','死亡延迟至黎明','可能会死亡'].includes(e))&&record.deaths.includes(p+1))score+=record.executed===p+1?1:4;
            }
            if(c.activated&&c.targets.length===2&&effects.some(e=>['交换角色','交换角色和阵营','交换阵营'].includes(e))){
              const [a,b]=c.targets;
              for(const [p,other] of [[a,b],[b,a]]){
                const alignment=effects.some(e=>['交换角色和阵营','交换阵营'].includes(e))?world.alignments[other]:world.alignments[p];
                const role=effects.some(e=>['交换角色和阵营','交换角色'].includes(e))?world.roles[other]:world.roles[p];
                const claim=root.ClockInfo.claimAt(state,state.players[p],phase.id);
                if(config.honestGoodIdentity&&claim&&alignment==='善良')score+=root.ClockInfo.claimAllowed(role,claim,state.roles)?8:-8;
              }
            }
            return {c,index,score};
          }).sort((a,b)=>b.score-a.score||a.index-b.index).map(x=>x.c);
        }
      }
      if(eventContext&&ctx.healthyAtTrigger===false&&!['你选择','你可以选择'].includes(q.choice)){
        const next=branch(world);next.spent[key]=(next.spent[key]||0)+1;
        if(root.ClockMath.externalImpairment(ctx.triggerStatus,source)&&choices.some(c=>c.targets.some(p=>condition(world,q,p,{...ctx,selected:c.targets,selectedRole:c.selectedRole}))))root.ClockMath.add(next,source,at,'醉毒导致事件触发能力未生效',!q.optionalActivation);
        walk(resume,next);return;
      }

      const choosers=q.choice==='说书人选择'?[null]:q.choice==='恶魔选择'?world.roles.flatMap((r,p)=>r.team==='恶魔'&&world.alive[p]?[p]:[]):q.choice==='事件中的玩家选择'?[ctx.event.player-1]:[source];
      if(!choosers.length){walk(resume,world);return;}
      const reports=state.records.filter(r=>r.phase===phase.id&&r.choiceLink&&!world.observations[r.id]?.[r.player-1].informationUnrestricted&&!root.ClockInfo.informationUnrestricted(world.roles[r.player-1])&&r.choiceLink.ruleId===q.id&&(!r.choiceLink.abilityRoleId||r.choiceLink.abilityRoleId===abilityRoleId)&&choosers.some(p=>(r.choiceLink.actor||r.player)===p+1));
      const selectedReports=state.records.filter(r=>r.kind==='selection'&&r.value!=='得知该能力选择了所选每人'&&r.phase===phase.id&&(r.ruleId?r.ruleId===q.id:config.earlyPruning!==false&&config.implicitChoicePruning!==false&&stableChoiceReporters&&!eventContext&&world.profiles[source].allRules.filter(k=>['你选择','你可以选择'].includes(k.choice)).length===1)&&(!r.abilityRoleId||r.abilityRoleId===abilityRoleId)&&r.actor===r.player&&choosers.some(p=>p+1===r.actor));
      // Merge only provably effect-free conditional choices; keep selection reports distinct.
      if(!remembersTargets&&!q.recipientCount&&!q.steps?.some(s=>s.recipientCount)&&!q.roleChoice&&!eventContext&&!config.enumerateEquivalentChoices&&!reports.length&&!state.records.some(r=>r.kind==='selection'&&r.actor===source+1||r.kind==='action'&&r.player===source+1)&&q.condition!=='无额外条件'){
        let keptNoop=false;choices=choices.filter(c=>{const active=c.targets.some(p=>condition(world,q,p,ctx));if(active)return true;if(keptNoop)return false;keptNoop=true;return true;});
      }
      for(const chooser of choosers){
      let ownChoices=choices.filter(c=>q.limit!=='不能选择其他恶魔'||c.targets.every(p=>p===chooser||world.roles[p].team!=='恶魔'));
      if(!ownChoices.length){walk(resume,world);continue;}
      const revivalLog=q.effect==='复活'?publicByPhase.get(phase.id):null,revivalStatus=revivalLog?.revivals!==undefined&&revivalLog.revivalsComplete?resolve(world,at)[source]:null;
      if(config.earlyPruning!==false&&q.effect==='复活'&&(q.targetRef||'所选玩家')==='所选玩家'&&q.recipientCount===undefined&&!q.borrowId&&!eventContext&&revivalLog?.revivals!==undefined&&revivalLog.revivalsComplete&&actionAlive(world,source,q,at)&&!revivalStatus.poisoned&&!revivalStatus.drunk){
        const known=new Set([...revivalLog.revivals,...manual.filter(e=>e.effect==='复活'&&Math.floor(e.at/10000)===pi).map(e=>e.player)]),before=ownChoices.length;
        ownChoices=ownChoices.filter(c=>!c.activated||!c.targets.some(p=>!publicAlive(world,p)&&condition(world,q,p,{...ctx,selected:c.targets,selectedRole:c.selectedRole})&&!known.has(p+1)));
        optimizationStats.earlyFacts+=before-ownChoices.length;
      }
      if(!ownChoices.length)continue;
      if(trackSelections&&playerChoiceRule(q)&&chooser!==null&&!world.effects.some(e=>e.kind==='borrow'&&e.target===chooser&&e.start<=at&&(e.end===null||at<e.end))&&world.alignments[chooser]==='善良'&&world.profiles[source].allRules.filter(playerChoiceRule).length===1){
        const declared=root.ClockInfo.selectionReportsAt(state,phase.id,chooser+1).filter(r=>(!r.abilityRoleId||r.abilityRoleId===abilityRoleId)&&(!r.ruleId||r.ruleId===q.id));
        if(declared.length)ownChoices=ownChoices.filter(c=>declared.every(r=>root.ClockInfo.selectionMatches(r,{targets:playerChoiceRule(q)?c.targets.map(p=>p+1):[],activated:c.activated,selectedRole:c.selectedRole?.id,roleId:abilityRoleId,ruleId:q.id,at})));
        if(!ownChoices.length)continue;
      }
      if(config.constraintWitness){
        ownChoices=ownChoices.filter(c=>config.constraintWitness.some(a=>a.at===at&&a.owner===source+1&&a.player===(chooser===null?null:chooser+1)&&a.roleId===abilityRoleId&&a.ruleId===q.id&&a.activated===c.activated&&a.selectedRole===c.selectedRole?.id&&a.targets.join(',')===c.targets.map(p=>p+1).join(',')&&(!a.effectTargets||JSON.stringify(a.effectTargets)===JSON.stringify(c.effectTargets))));
        if(!ownChoices.length)continue;
      }
      if(config.choiceConstraint){ownChoices=ownChoices.filter(c=>config.choiceConstraint({source,chooser,at,phase,q,abilityRoleId,world},c)!==false);if(!ownChoices.length)continue;}
      // These effects cannot change a chooser's alignment during this action.
      // Reject a truthful incompatible selection before allocating/applying it.
      if(config.earlyPruning!==false&&!eventContext&&config.honestGoodInfo&&chooser!==null&&world.alignments[chooser]==='善良'&&(stableChoiceReporters||root.ClockRules.steps(q).every(s=>['获得指定角色的能力','失去额外能力','醉酒','中毒','解除中毒','解除醉酒'].includes(s.effect)))){
        const before=ownChoices.length;
        ownChoices=ownChoices.filter(c=>!selectedReports.some(r=>r.actor===chooser+1&&(r.selectedRole&&r.selectedRole!==c.selectedRole?.id||(r.value==='选择零名玩家'?originalPlayerTargets(q,c.targets).length!==0:r.value==='选择过所选角色'?false:r.value==='选择过所选每人'?!r.targets.every(p=>c.targets.includes(p-1)):r.value==='未选择过所选任何人'?r.targets.some(p=>c.targets.includes(p-1)):!r.targets.some(p=>c.targets.includes(p-1)))))&&!reports.some(r=>(r.choiceLink.actor||r.player)===chooser+1&&(!(r.choiceLink.targets||r.targets).every(p=>c.targets.includes(p-1))||r.choiceLink.selectedRole&&c.selectedRole?.id!==r.choiceLink.selectedRole)));
        optimizationStats.earlyChoices+=before-ownChoices.length;
        if(!ownChoices.length)continue;
      }
      const equivalentSiblings=config.equivalenceMerging!==false&&!config.enumerateEquivalentChoices&&!remembersTargets&&!choiceIsRead(chooser===null?null:chooser+1,phase.id,abilityRoleId,q.id)&&!choiceIsRead('owner:'+(source+1),phase.id,abilityRoleId,q.id)?new Set():null;
      for(const {targets,activated,selectedRole,effectTargets} of ownChoices){
        const next=branch(world),context={...ctx,rangeSelectionRoles:world.roles.slice(),selected:targets,usageKey:key,selectedRole,effectTargets},status=resolve(next,at)[source];
        const effectiveBorrow=!q.borrowId||status.activeEffects.includes(q.borrowId)||!!eventContext?.borrowAvailableAtTrigger||!!(q.actionLife&&q.actionLife!=='仅存活'&&next.effects.some(e=>e.id===q.borrowId&&e.source===source&&e.targetInstance===next.instances[source]&&(e.end===null||at<e.end)));
        next.actions.push({...(trackSelections||q.roleChoice&&q.scope==='自己'?{selectionAction:chooser!==null&&q.choice!=='无需选择'&&!(q.roleChoice&&q.scope==='自己'),chosenTargets:chooser!==null&&q.choice!=='无需选择'&&!(q.roleChoice&&q.scope==='自己')?targets.map(p=>p+1):[],effectiveTargets:targets.map(p=>p+1)}:{}),...(q.historyRuleId||remembersTargets?{abilityInstance:abilityInstance(world,source,q)}:{}),...(effectTargets?{effectTargets}:{}),phase:phase.id,player:chooser===null?null:chooser+1,owner:source+1,selectedRole:selectedRole?.id,targets:targets.map(p=>p+1),beforeStatuses:clone(ctx.beforeStatuses),targetRoles:targets.map(p=>ctx.beforeRoles[p].id),effect:q.effect,activated,at,roleId:abilityRoleId,identityRoleId:ctx.sourceRole.id,ruleId:q.id,triggered:!!eventContext,completeChoices:world.profiles[source].completeChoices});
        if(activated){
          next.spent[key]=(next.spent[key]||0)+1;next.used[key]=[...(world.used[key]||[]),...targets];next.lastChosen[key]=targets;if(q.choice!=='无需选择')next.choiceCounts[key]=(next.choiceCounts[key]||0)+1;
          if(q.quantityWhenLastCount&&root.ClockRules.steps(q).every(s=>['死亡','无视保护死亡'].includes(s.effect))&&nextNightDeathImpossible(next,pi)){optimizationStats.earlyDeathCapacity=(optimizationStats.earlyDeathCapacity||0)+1;continue;}
          if(q.choice!=='无需选择')expiryTargets(next,key,at);
          const eventAtStart=eventContext,effectStatusAtStart=status,effectBorrowAtStart=effectiveBorrow;
          function executeEffects(partTargets,partContext){
            const targets=partTargets,context=partContext,status=context.choiceProcessed?resolve(next,at)[source]:effectStatusAtStart,eventContext=eventAtStart&&context.choiceProcessed?{...eventAtStart,healthyAtTrigger:eventAtStart.healthyAtTrigger!==false&&(context.allowChoiceImpairment||!status.poisoned&&!status.drunk),triggerStatus:status}:eventAtStart;
            const effectiveBorrow=!context.choiceProcessed?effectBorrowAtStart:context.allowChoiceImpairment?true:!q.borrowId||status.activeEffects.includes(q.borrowId)||!!eventContext?.borrowAvailableAtTrigger||!!(q.actionLife&&q.actionLife!=='仅存活'&&next.effects.some(e=>e.id===q.borrowId&&e.source===source&&e.targetInstance===next.instances[source]&&(e.end===null||at<e.end)));
          if(!effectiveBorrow||(eventContext?eventContext.healthyAtTrigger===false:status.poisoned||status.drunk)){
            const eligible=targets.filter(p=>condition(next,q,p,context));
            for(const step of root.ClockRules.steps(q).filter(s=>s.effect==='获得指定角色的能力'))for(const target of objects({...context,selected:eligible},step.targetRef)){
              if(!eligible.length||step.condition&&!condition(next,{...q,condition:step.condition,conditionValue:step.conditionValue,conditionSnapshot:'每步执行前'},target,context))continue;
              const role=roleParameter(next,step.parameter,context);if(!role||next.roles[target].id===role.id||next.effects.some(e=>e.kind==='borrow'&&e.target===target&&e.abilityRoleId===role.id&&e.start<=at&&(e.end===null||at<e.end)))continue;
              // Believed acquisition controls the information clock only.
              // It installs no executable ability or status effect.
              next.failedEffects.push({id:'borrow-timing:'+next.failedEffects.length+':'+at+':'+source+':'+target,kind:'borrowTiming',source,target,sourceRoleId:ctx.sourceRole.id,targetInstance:next.instances[target],abilityRoleId:role.id,borrowParent:q.borrowId,key,start:at,end:endTime(state,pi,step.duration,at,step.durationPhases),untilSourceDeath:step.duration==='直到自身死亡',untilNextChoice:step.duration==='直到下次选择'});
            }
          }
          if(effectiveBorrow&&(eventContext?eventContext.healthyAtTrigger!==false:actionAlive(next,source,q,at)&&(context.allowChoiceImpairment||!status.poisoned&&!status.drunk))){if(apply(next,source,q,targets,pi,at,context))next.successes[key]=true;}
          else if((eventContext||actionAlive(next,source,q,at))&&(!effectiveBorrow||root.ClockMath.externalImpairment(eventContext?eventContext.triggerStatus:status,source))){
            const eligible=targets.filter(p=>condition(next,q,p,context));
            if(eligible.length)for(const [stepIndex,step] of root.ClockRules.steps(q).entries())for(const target of stepObjects({...context,selected:eligible},step,stepIndex)){
              if(step.condition&&!condition(next,{...q,condition:step.condition,conditionValue:step.conditionValue,conditionSnapshot:'每步执行前'},target,context))continue;
              if(step.effect==='获得指定角色的能力'){const role=roleParameter(next,step.parameter,context);if(role&&(next.roles[target].id===role.id||next.effects.some(e=>e.kind==='borrow'&&e.target===target&&e.abilityRoleId===role.id&&e.start<=at&&(e.end===null||at<e.end))))continue;}
              if(step.effect==='失去额外能力'&&!next.effects.some(e=>e.kind==='borrow'&&e.target===target&&e.start<=at&&(e.end===null||at<e.end)))continue;
              if(['不会死亡','保护免受恶魔伤害','必定获得错误信息','必定获得正确信息'].includes(step.effect))next.failedEffects.push({source,target,start:at,end:endTime(state,pi,step.duration,at,step.durationPhases),roleId:ctx.sourceRole.id,sourceRoleId:ctx.sourceRole.id,externalCause:true,independent:step.sourceBound==='独立持续',allowDead:step.sourceBound==='来源死亡后仍有效',kind:{'不会死亡':'shield','保护免受恶魔伤害':'demonShield','必定获得错误信息':'falseInfo','必定获得正确信息':'trueInfo'}[step.effect]});
              else {
                if(['可能会死亡','记录选择','跳过主动行动'].includes(step.effect))continue;
                if(['死亡','无视保护死亡','死亡延迟至黎明'].includes(step.effect)&&!next.alive[target])continue;
                if(step.effect==='复活'&&publicAlive(next,target))continue;
                if(step.effect==='改变阵营'&&next.alignments[target]===step.parameter)continue;
                if(step.effect==='改变角色类型'&&next.roles[target].team===step.parameter)continue;
                if(step.effect==='改变角色'){const expected=roleParameter(next,step.parameter,context);if(!expected)throw new UnsupportedDependency('改变角色的参数无法解析');if(next.roles[target].id===expected.id&&next.roles[target].team===expected.team)continue;}
                if(['交换角色','交换阵营','交换角色和阵营'].includes(step.effect)){
                  const chosen=objects({...context,selected:eligible},step.targetRef),pair=chosen.length===2?chosen:[source,...chosen.filter(p=>p!==source)].slice(0,2);if(pair.length<2)continue;
                  const [a,b]=pair,roleChanged=next.roles[a].id!==next.roles[b].id||next.roles[a].team!==next.roles[b].team,alignmentChanged=next.alignments[a]!==next.alignments[b];
                  if(!(step.effect!=='交换阵营'&&roleChanged||step.effect!=='交换角色'&&alignmentChanged))continue;
                }
                root.ClockMath.add(next,source,at,!effectiveBorrow&&!status.poisoned&&!status.drunk?'获得能力的来源未正常生效':'醉毒导致已触发的能力未生效');
              }

            }
          }
          }
          const playerChoice=hasSelectionTriggers&&chooser===source&&playerChoiceRule(q)&&phase.type==='night'&&next.profiles.some((p,i)=>p.triggers.some(t=>t.frequency==='每夜首次被玩家能力选择时'&&actionAlive(next,i,t,at)&&allowed(next,i,t)));
          const sequential=playerChoice&&q.orderedTargets&&targets.length>1&&targets.some(p=>next.profiles[p].triggers.some(t=>t.frequency==='每夜首次被玩家能力选择时'))&&root.ClockRules.steps(q).every(s=>['死亡','无视保护死亡'].includes(s.effect)&&(s.targetRef||'所选玩家')==='所选玩家');
          const ignoreChoiceImpairment=q.ignoreChoiceImpairment??root.ClockRules.steps(q).every(s=>s.effect==='无视保护死亡');
          const choiceStartedHealthy=!status.poisoned&&!status.drunk;
          if(playerChoice){
            if(sequential){let interrupted=false;for(const target of targets){interrupted=choiceReaction(next,chooser,abilityRoleId,target,at,pi)||interrupted;executeEffects([target],{...context,choiceProcessed:interrupted,allowChoiceImpairment:interrupted&&ignoreChoiceImpairment&&choiceStartedHealthy});}}
            else{let interrupted=false;for(const target of targets)interrupted=choiceReaction(next,chooser,abilityRoleId,target,at,pi)||interrupted;executeEffects(targets,{...context,choiceProcessed:interrupted,allowChoiceImpairment:interrupted&&ignoreChoiceImpairment&&choiceStartedHealthy});}
          }else executeEffects(targets,context);

        }
        if(!eventContext&&config.honestGoodInfo&&chooser!==null&&next.alignments[chooser]==='善良'&&selectedReports.some(r=>r.actor===chooser+1&&r.selectedRole&&r.selectedRole!==selectedRole?.id))continue;
        if(!eventContext&&config.honestGoodInfo&&chooser!==null&&next.alignments[chooser]==='善良'&&selectedReports.some(r=>r.actor===chooser+1&&(r.value==='选择零名玩家'?originalPlayerTargets(q,targets).length!==0:r.value==='选择过所选角色'?false:r.value==='选择过所选每人'?!r.targets.every(p=>targets.includes(p-1)):r.value==='未选择过所选任何人'?r.targets.some(p=>targets.includes(p-1)):!r.targets.some(p=>targets.includes(p-1)))))continue;
        if(!eventContext&&config.honestGoodInfo&&chooser!==null&&next.alignments[chooser]==='善良'&&reports.some(r=>(r.choiceLink.actor||r.player)===chooser+1&&(!(r.choiceLink.targets||r.targets).every(p=>targets.includes(p-1))||r.choiceLink.selectedRole&&selectedRole?.id!==r.choiceLink.selectedRole)))continue;
        // Siblings share one parent. Merge only branches with no new events or
        // identity changes, and compare every changed state field except the
        // unread last choice and unused target memories. Bound memory per action.
        if(equivalentSiblings&&ownChoices.length>1&&(status.poisoned||status.drunk||eventContext?.healthyAtTrigger===false)&&next.actions.length===world.actions.length+1&&world.actions.every((a,i)=>next.actions[i]===a)&&next.events.length===world.events.length&&next.changes.length===world.changes.length&&next.effects.length===world.effects.length&&next.failedEffects.length===world.failedEffects.length){
          const signature=equivalentChoiceKey(next,world,key);
          if(equivalentSiblings.has(signature)){optimizationStats.equivalentMerged++;continue;}
          if(equivalentSiblings.size<128&&signature.length<262144)equivalentSiblings.add(signature);
        }
        walk(resume,next);if(limited)break;
      }
      if(limited)break;
      }
    }
    function bindActivities(world){
      const linked=state.records.filter(r=>(r.choiceLink||r).ruleId&&r.position===undefined);
      function assign(index,frame){
        if(!budget()||nodes++>Math.max(100,config.maxSkillNodes||1000000)){limited=true;return;}
        if(index===linked.length){registerInformation(frame);return;}
        const r=linked[index],ref=r.choiceLink||r;
        if(frame.observations[r.id]?.[r.player-1].informationUnrestricted){assign(index+1,frame);return;}
        const options=frame.actions.flatMap((a,i)=>a.phase===r.phase&&(r.kind==='selection'&&r.value==='得知该能力选择了所选每人'?a.owner===(ref.actor||r.player):a.player===(ref.actor||r.player))&&a.ruleId===ref.ruleId&&(!ref.abilityRoleId||a.roleId===ref.abilityRoleId)?[i]:[]);
        if(!options.length){assign(index+1,frame);return;}
        const seen=new Set();
        for(const ai of options){
          const a=frame.actions[ai],h=frame.history.filter(h=>h.at<=a.at).at(-1);if(!h)continue;
          if(options.length>1){const signature=JSON.stringify([a.at,a.targets,a.targetRoles,h.statuses]);if(seen.has(signature))continue;seen.add(signature);}
          const next=branch(frame);next.activityBindings[r.id]=ai;if((ref.actor||r.player)===r.player){next.observations[r.id]=clone(h.statuses);next.observationTimes[r.id]=a.at;next.informationSources[r.id]={kind:'action',roleId:a.roleId,instance:h.instances?.[r.player-1],at:a.at};}
          assign(index+1,next);if(limited)break;
        }
      }
      assign(0,branch(world));
    }
    function registeredOptions(status,names=[]){
      let choices=[status];
      for(const registration of status.registrations||[]){
        const parameter=registration.parameter,prior=choices.slice();
        if(['善良','邪恶'].includes(parameter)){for(const base of prior)choices.push({...base,alignment:parameter});}
        else if(['镇民','外来者','爪牙','恶魔','旅行者'].includes(parameter)){
          // A type is an open domain, not the list of roles on this script.
          // Only materialize names referenced by this shared observation.
          const roles=[{name:null,team:parameter},...[...new Set(names)].map(name=>prepared.registrationCatalog.get(name)).filter(r=>r?.team===parameter)];
          for(const base of prior)for(const role of roles)choices.push({...base,roleId:role.id||null,registrationRole:{name:role.name,team:parameter},registrationTypeOnly:role.name===null,team:parameter,alignment:['爪牙','恶魔'].includes(parameter)?'邪恶':'善良'});
        }else{const roles=state.roles.filter(r=>r.id===parameter||r.name===parameter);for(const base of prior)for(const role of roles)choices.push({...base,roleId:role.id,registrationRole:undefined,registrationTypeOnly:false,team:role.team,alignment:['爪牙','恶魔'].includes(role.team)?'邪恶':'善良'});}
        choices=[...new Map(choices.map(s=>[JSON.stringify([s.roleId,s.registrationRole?.name,!!s.registrationTypeOnly,s.team,s.alignment]),s])).values()];
      }
      return choices;
    }
    function registerInformation(world){
      if(!state.records.some(r=>informationMayRegister(world,r))){assignMarks(world);return;}
      const records=state.records.filter(r=>['seatRelation','seatPairCount','outsiderBaseline','typeOrMark','alignment','identity','candidate','roleType','presence','alignmentRelation','distance','guessCount','roleEvent','infoPair'].includes(r.kind)),todo=[{recordIndex:0,frame:world}];
      while(todo.length&&!limited){
        if(!budget()||nodes++>Math.max(100,config.maxSkillNodes||1000000)){limited=true;break;}
        const {recordIndex,frame}=todo.pop();
        if(recordIndex===records.length){assignMarks(frame);continue;}
        const r=records[recordIndex],atoms=r.kind==='infoPair'?root.ClockInfo.members(r):[r],groups=new Map(atoms.map(m=>[root.ClockInfo.viewKey(m),{record:m,statuses:predicateStatuses(frame,m)}])),statuses=predicateStatuses(frame,r);
        if(!statuses){todo.push({recordIndex:recordIndex+1,frame});continue;}
        if(r.kind==='roleEvent'){
          const events=frame.events.filter(e=>(r.event==='死亡'?isPublicDeath(e):e.effect===r.event)&&Math.floor(e.at/10000)===state.phases.findIndex(p=>p.id===r.eventPhase));
          if(!events.some(e=>e.beforeStatuses?.[e.player-1]?.registrations?.length)){todo.push({recordIndex:recordIndex+1,frame});continue;}
          const matches=events.map(e=>registeredOptions(e.beforeStatuses?.[e.player-1]||statuses[e.player-1]).map(s=>s.team===r.options[0]));
          const canHave=matches.some(xs=>xs.includes(true)),canNone=matches.every(xs=>xs.includes(false)),variants=[];
          if(canHave)variants.push(r.value==='有');if(canNone&&(frame.eventComplete||['死亡','被处决'].includes(r.event)))variants.push(r.value!=='有');
          if(!variants.length){todo.push({recordIndex:recordIndex+1,frame});continue;}
          for(const truth of new Set(variants)){const next=branch(frame);next.perceivedEvents[r.id]=truth;next.registrationWitness.push({recordId:r.id,event:r.event,perceivedTruth:truth});todo.push({recordIndex:recordIndex+1,frame:next});}continue;
        }
        const affected=[];
        for(const [key,g] of groups){if(!g.statuses)continue;const relevant=atoms.filter(m=>root.ClockInfo.viewKey(m)===key).flatMap(m=>root.ClockInfo.relevant(m,g.statuses.length));for(const player of new Set(relevant))if(g.statuses[player].registrations?.length)affected.push({key,player});}
        const eventStatements=r.kind==='infoPair'?root.ClockInfo.members(r).filter(x=>x.kind==='roleEvent'):[];
        const eventAffected=frame.events.flatMap((e,i)=>eventStatements.some(x=>e.effect===x.event&&Math.floor(e.at/10000)===state.phases.findIndex(p=>p.id===x.eventPhase))&&e.beforeStatuses?.[e.player-1]?.registrations?.length?[i]:[]);
        if(!affected.length&&!eventAffected.length){todo.push({recordIndex:recordIndex+1,frame});continue;}
        const views=Object.fromEntries([...groups].filter(([,g])=>g.statuses).map(([key,g])=>[key,g.statuses.slice()])),eventViews={},seen=new Set();
        function choose(index){
          if(!budget()||nodes++>Math.max(100,config.maxSkillNodes||1000000)){limited=true;return;}
          if(index===affected.length+eventAffected.length){
            const next=branch(frame);for(const [key,view] of Object.entries(views))next.informationViews[key]=view.slice();next.eventInformationViews[r.id]={...eventViews};
            const runtime=createRuntime(next,true),truth=config.factValue?.(r,runtime),key=r.kind==='infoPair'?root.ClockInfo.members(r).map(x=>String(config.factValue?.(x,runtime))).join('|'):String(truth);
            if(config.honestGoodInfo&&frame.observations[r.id]?.[r.player-1].alignment==='善良'&&!frame.observations[r.id]?.[r.player-1].informationUnrestricted&&(truth===null||truth===undefined)&&atoms.some(m=>root.ClockInfo.namedReferences(m).some(name=>!prepared.registrationCatalog.has(name)))&&Object.values(views).some(xs=>xs.some(x=>x.registrationTypeOnly))){uncertain=true;return;}
            const registrationKey=root.ClockInfo.effectiveMarkIds(next,r).length?key+'|'+JSON.stringify(views):key;
            if(seen.has(registrationKey))return;seen.add(registrationKey);
            next.registrationWitness.push({recordId:r.id,players:affected.map(({key,player:p})=>({player:p+1,referencePhase:groups.get(key).record.referencePhase,actualRole:groups.get(key).statuses[p].roleId,perceivedRole:views[key][p].roleId,perceivedName:views[key][p].registrationRole?.name,perceivedType:views[key][p].registrationRole?.team,typeOnly:!!views[key][p].registrationTypeOnly,actualAlignment:groups.get(key).statuses[p].alignment,perceivedAlignment:views[key][p].alignment}))});
            todo.push({recordIndex:recordIndex+1,frame:next});return;
          }
          if(index<affected.length){const {key,player}=affected[index];for(const option of registeredOptions(groups.get(key).statuses[player],atoms.filter(m=>root.ClockInfo.viewKey(m)===key).flatMap(root.ClockInfo.namedReferences))){views[key][player]=option;choose(index+1);if(limited)break;}}
          else {const ei=eventAffected[index-affected.length],event=frame.events[ei];for(const option of registeredOptions(event.beforeStatuses[event.player-1])){eventViews[ei]=option;choose(index+1);if(limited)break;}}
        }
        choose(0);
      }
    }
    // Marks are fixed setup variables, solved after the chronological process.
    // Group only positions with identical atom truth vectors (real + perceived).
    // Cross-mark pairs are checked after the joint assignment, never separately.
    function assignMarks(world){
      if((state.informationMarks||[]).some(m=>!root.ClockInfo.markDomain(m,world.initialAlignments).length))return;
      const ids=[...new Set([...state.records.flatMap(r=>root.ClockInfo.effectiveMarkIds(world,r)),...(state.informationMarks||[]).filter(m=>m.fixedPlayer).map(m=>m.id)])];
      if(!ids.length){finalize(world);return;}
      const groups=[];
      for(const id of ids){
        const mark=world.abilityMarks?.[id]||(state.informationMarks||[]).find(m=>m.id===id);if(!mark){uncertain=true;return;}
        const records=state.records.filter(r=>root.ClockInfo.effectiveMarkIds(world,r).includes(id)),classes=new Map();
        for(const player of root.ClockInfo.markDomain(mark,mark.eligibilityAlignments||world.initialAlignments)){
          if(!budget()||nodes++>Math.max(100,config.maxSkillNodes||1000000)){limited=true;return;}
          const trial={...world,markAssignments:{[id]:player}},runtime=createRuntime(trial,true);
          if(config.honestGoodInfo&&records.some(r=>{const status=world.observations[r.id]?.[r.player-1];return status?.alignment==='善良'&&root.ClockInfo.effectiveMarkIds(trial,r).every(x=>x===id)&&root.ClockInfo.allowed(r,status,x=>config.factValue?.(x,runtime))===false;}))continue;
          const atoms=records.flatMap(r=>r.kind==='infoPair'?root.ClockInfo.members(r):[r]).filter(r=>root.ClockInfo.effectiveMarkIds(world,r).includes(id));
          const signature=(config.equivalenceMerging===false?player+'|':'')+JSON.stringify(atoms.flatMap(r=>[config.factValue?.(r,runtime),config.factValue?.(r,createRuntime(trial,false)),...(root.ClockInfo.effectiveMarkIds(world,r).length>1?r.targets.map(p=>p===player):[])]));
          if(!classes.has(signature))classes.set(signature,[]);classes.get(signature).push(player);
        }
        if(!classes.size)return;groups.push({id,mark,options:[...classes.values()]});
      }
      const stack=[{index:0,assignments:{},witness:[]}];
      while(stack.length&&!limited){
        if(!budget()||nodes++>Math.max(100,config.maxSkillNodes||1000000)){limited=true;break;}
        const item=stack.pop();if(item.index===groups.length){const next=branch(world);next.markAssignments=item.assignments;next.markWitness=item.witness;finalize(next);continue;}
        const g=groups[item.index];for(const candidates of g.options)stack.push({index:item.index+1,assignments:{...item.assignments,[g.id]:candidates[0]},witness:[...item.witness,{id:g.id,name:g.mark.name,owner:g.mark.owner,owners:[...new Set(state.records.filter(r=>root.ClockInfo.effectiveMarkIds(world,r).includes(g.id)).map(r=>r.player))],abilityRoleId:g.mark.abilityRoleId,capability:g.mark.capability,createdAt:g.mark.createdAt,player:candidates[0],candidates}]});
      }
    }
    function finalize(world){
        if(config.honestGoodInfo&&state.records.some(r=>r.kind!=='custom'&&world.observations[r.id]?.[r.player-1].alignment==='善良'&&!world.observations[r.id]?.[r.player-1].informationUnrestricted&&!root.ClockInformationTiming.valid(world,world.informationSources[r.id])))return;
        world.abnormalEvents=world.abnormalEvents.filter(e=>e.category!=='information');
        const slots=new Set();
        for(const r of state.records.filter(r=>root.ClockMath.isInformation(r))){
          const at=world.observationTimes[r.id],key=r.player+':'+at;if(slots.has(key))continue;slots.add(key);
          const h=world.history.filter(h=>h.at<=at).at(-1);if(!h)continue;
          const frame={...world,roles:h.statuses.map(s=>({...state.roles.find(r=>r.id===s.roleId),team:s.team})),alignments:h.statuses.map(s=>s.alignment),alive:h.statuses.map(s=>s.alive),instances:h.instances||world.instances};
          root.ClockMath.information(frame,{source:r.player-1,at,pi:Math.floor(at/10000)},config,resolve,w=>createRuntime(w,true));
        }
        const runtime=createRuntime(world,true);
        for(const r of state.records){
          const status=world.observations[r.id]?.[r.player-1];
          if(root.ClockInfo.ownSelection(r)&&status?.alignment==='善良'){if(config.factValue?.(r,createRuntime(world,true))===false)return;continue;}
          if(!config.honestGoodInfo||!status||status.alignment!=='善良'||status.informationUnrestricted)continue;
          const truth=config.factValue?.(r,runtime);
          if(r.kind==='selection'&&r.value!=='得知该能力选择了所选每人'&&r.actor===r.player){if(truth===false)return;continue;}
          if(r.choiceLink){const link=r.choiceLink,known=(Number.isInteger(world.activityBindings?.[r.id])?[world.actions[world.activityBindings[r.id]]]:world.actions).filter(a=>a.phase===r.phase&&a.player===(link.actor||r.player)&&(!link.ruleId||a.ruleId===link.ruleId)&&(!link.abilityRoleId||a.roleId===link.abilityRoleId));if(choiceCovered(world,r,link)&&!(known.some(a=>(link.targets||r.targets).every(p=>a.targets.includes(p))&&(!link.selectedRole||a.selectedRole===link.selectedRole))))return;}
          if(INFO.has(r.kind)&&r.kind!=='abnormalCount'&&root.ClockInfo.allowed(r,status,x=>config.factValue?.(x,runtime))===false)return;
        }
        if((state.facts||[]).some(r=>(r.timeScope==='phase'||r.kind==='state')&&config.factValue?.(r,runtime)!==true))return;
        for(const h of world.phaseIdentities)for(const p of state.players){const claim=config.carryForwardClaims===false?p.phaseClaims?.[h.phase]:root.ClockInfo.claimAt(state,p,h.phase);if(config.honestGoodIdentity&&claim&&h.statuses[p.id-1].alignment==='善良'&&!root.ClockInfo.claimAllowed(state.roles.find(r=>r.id===h.roles[p.id-1]),claim,state.roles))return;}
        if(root.ClockEndgame){const verdict=root.ClockEndgame.worldVerdict(world,config);if(!verdict.compatible){if(verdict.unknown)uncertain=true;return;}}
        root.ClockMath.variants(world,config,next=>{if(orbits.length)children.push({orbit:orbitMappings(next,orbits),world:next});else{found++;callback(createRuntime(next));}},()=>{if(!budget()||nodes++>Math.max(100,config.maxSkillNodes||1000000)){limited=true;return false;}return true;});return;
    }
    pending.push({index:0,world:startWorld});
    function runSlice(nextConfig=config,nextCallback=callback,nextBudget=budget){
      config=nextConfig;callback=nextCallback;budget=nextBudget;
      const memoStartHits=statusMemo?.hits||0,memoStartMisses=statusMemo?.misses||0,startMerged=roleChoicesMerged,startExpanded=roleVariantsExpanded;
      nodes=0;found=0;limited=false;
      for(const key of Object.keys(optimizationStats))optimizationStats[key]=0;
      while(pending.length&&!limited){
        // Stop before taking ownership of a task: the unvisited heap is an
        // exact continuation, not an approximate state-equivalence cache.
        if(!budget()||nodes>=Math.max(100,config.maxSkillNodes||1000000)){limited=true;break;}
        // Revisit scheduling after each verified group and periodically. These
        // are provisional groups, never equivalence classes or prune keys.
        const epoch=config.directionEpoch?.()||0;
        schedulingSteps++;
        if(!pending.some(t=>t.orbit)&&config.directionPenalty&&pending.length>1&&(epoch!==worldEpoch||schedulingSteps%64===0)&&epoch){
          worldEpoch=epoch;directionRounds++;
          if(directionRounds%4!==0){let best=pending.length-1,cost=config.directionPenalty(pending[best].world);for(let i=pending.length-2;i>=0;i--){const c=config.directionPenalty(pending[i].world);if(c<cost||c===cost&&c===0&&pending[i].index>pending[best].index){best=i;cost=c;}}if(best!==pending.length-1){const [t]=pending.splice(best,1);pending.push(t);optimizationStats.directionTurns++;}}
        }
        const task=pending.pop();if(task.orbit){const option=task.orbit.next();nodes++;if(!option.done){const mapped=renameWorld(task.world,option.value,state);found++;roleVariantsExpanded++;callback(createRuntime(mapped));pending.push(task);}continue;}const retry=task.index===schedule.length?{index:task.index,world:branch(task.world)}:null;children=[];
        const mayRebind=hasOptionalProtection||task.world.queued.some(t=>root.ClockRules.steps(t.q).some(e=>rangePoison(t.q,e)))||(schedule[task.index]?.q&&root.ClockRules.steps(schedule[task.index].q).some(e=>rangePoison(schedule[task.index].q,e)));
        const replay=mayRebind?branch(task.world):task.world;
        try{visit(task.index,task.world);}catch(e){if(!(e instanceof RangeChoice))throw e;children=[];for(const target of e.targets){const next=branch(replay);next.rangeDecisions[e.key]=target;walk(task.index,next);}}
        for(let i=children.length-1;i>=0;i--)pending.push(children[i]);
        // Mathematical variants may stop inside finalization. Retrying only
        // that final task can repeat a verified emission; the caller dedups.
        if(limited&&retry&&!overflow)pending.push(retry);
      }
      everFound=everFound||found>0;
      return {status:limited?'limited':uncertain?'unsupported':everFound?'verified':'impossible',found,nodes,deepestPhase,optimizationStats:{...optimizationStats,statusCacheHits:(statusMemo?.hits||0)-memoStartHits,statusCacheMisses:(statusMemo?.misses||0)-memoStartMisses,statusCacheBytes:statusMemo?.bytes||0,roleChoicesMerged:roleChoicesMerged-startMerged,roleVariantsExpanded:roleVariantsExpanded-startExpanded},unmodeledBranch:false,whiteboardNotes:[...new Set(unsupported)],reasons:uncertain?['已实现规则的依赖或观测时点尚未完成求解，未列为已匹配候选']:[],frontierSize:pending.length,unseenFrontier:!!config.directionPenalty&&pending.some(t=>config.directionPenalty(t.world)===0),resume:limited&&!overflow?runSlice:undefined};
    }
    return runSlice();
  }
  root.ClockSkills={prepareConfig,profile,resolve,nearestTownsfolk,search,identityAt,supportedProfile,condition,targetsFor};if(typeof module!=='undefined')module.exports=root.ClockSkills;
})(globalThis);

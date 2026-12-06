(function(root){
 'use strict';
 const scopes=new Set(['玩家','全部玩家','自己','事件中的玩家','其他玩家','存活玩家','存活的其他玩家','死亡玩家','善良玩家','邪恶玩家','对立阵营玩家','非恶魔玩家','存活爪牙','全部镇民','指定角色','邻近玩家','对座玩家','左右各最近一名镇民']);
 const healthKinds={'中毒':'poisoned','醉酒':'drunk','解除中毒':'cleanPoison','解除醉酒':'cleanDrunk','必定获得错误信息':'forceFalse','必定获得正确信息':'forceTrue','阻止善良阵营获胜':'blockGood','阻止邪恶阵营获胜':'blockEvil','不会死亡':'protected','可能会死亡':'mayDeath','保留能力':'abilityRetained','保护免受恶魔伤害':'demonProtected'};
 const effects=new Set(['使邪恶阵营获胜','使目标阵营落败','改变阵营','改变角色','交换角色','交换阵营','交换角色和阵营','死亡','无视保护死亡','死亡延迟至黎明','复活',...Object.keys(healthKinds)]);
 const leaseDurations=new Set(['立即','当晚','接下来的游戏时间','直到下个黄昏','下个白天','下个白天和夜晚','即使自身已死亡','直到下次选择','直到自身死亡']);
 const atoms=new Set(['alignment','identity','notIdentity','candidate','roleType','alignmentRelation','presence','state','roleEvent','distance','guessCount','selection']);
 const basicConditions=new Set(['无额外条件','目标为恶魔','目标为爪牙','目标为镇民','目标为外来者','目标为善良阵营','目标为邪恶阵营','目标角色在场','指定角色不在场','指定角色存活','存活人数达到要求','存活人数只剩指定数量','当前没有存活恶魔','创造了恶魔','白天无人被处决','双方均存活','已选择指定次数','目标因恶魔能力死亡','死亡玩家满足条件']);
 function lower(state,config={}){
  state=JSON.parse(JSON.stringify(state));
  if(root.ClockEndgame){const latest=root.ClockEndgame.evidence(state,{assumeOngoing:true,...config}).latest;state.phases=state.phases.slice(0,Math.max(1,latest+1));if(state.publicLog?.phases)state.publicLog.phases=state.publicLog.phases.filter(h=>state.phases.some(p=>p.id===h.phase));}
  const issues=[],rules=[],passives=[],notes=[],roles=state.roles,ref=x=>x==='本次选择的角色'?-2:x==='本次第一个所选玩家行动前角色'?-3:x==='能力使用者行动前角色'?-4:roles.findIndex(r=>r.id===x||r.name===x),reject=(path,reason)=>issues.push({path,reason});
  if(!state.phases.length||new Set(state.phases.map(h=>h.id)).size!==state.phases.length||state.phases.some((h,i)=>h.type!==(i%2?'day':'night')))reject('phases','时间段须从首夜起昼夜交替且编号不重复');
  if(config.skillsEnabled===false||config.initialAlive||config.initialStatuses)reject('initialState','该运行模式/初始状态尚未支持');
  const supplied=config.initialRoles??state.players.map(p=>config.fixedRoles?.[p.id]??null),initial=Array.isArray(supplied)?supplied.map(id=>id===null?null:roles[ref(id)]?.id??id):supplied,counts={...(config.counts??{'镇民':7,'外来者':2,'爪牙':2,'恶魔':1})};
  if(Object.keys(counts).length!==4||['镇民','外来者','爪牙','恶魔'].some(t=>!Number.isInteger(counts[t])||counts[t]<0)||Object.values(counts).reduce((a,b)=>a+b,0)!==12)reject('counts','初始人数仅支持完整的确定人数配置');
  if(config.assumeOngoing===false)reject('assumeOngoing','首个内核只接受继续对局前提');
  if(config.initialAlignments&&(!Array.isArray(config.initialAlignments)||config.initialAlignments.length!==12||config.initialAlignments.some(a=>!['善良','邪恶'].includes(a))))reject('initialAlignments','初始阵营格式无效');
  if(!Array.isArray(initial)||initial.length!==12||initial.some(id=>id!==null&&ref(id)<0))reject('initialRoles','初始身份范围格式无效');
  if((config.events||state.solverConfig?.events||[]).length)reject('events','外部事件尚未完整建模');
  if(!root.ClockEndgame)reject('timeline','继续对局证据模块未加载');
  if(!root.ClockPublic)reject('setup','配置语义模块未加载');
  const domainRoles=roles.filter(r=>!r.retired&&r.team!=='旅行者'),setups=root.ClockPublic?.setupRules(domainRoles)||[];
  for(const q of setups)if(q.unsupported)reject('setup.'+q.roleId,'配置修正格式尚未支持');
  let policy;try{root.ClockPublic?.validate(state);policy=root.ClockPublic?.outsiderPolicy(state,domainRoles,counts,config);}catch(e){reject('publicLog',e.message);}
  const ranges=policy?.ranges??Object.fromEntries(Object.entries(counts).map(([t,n])=>[t,[n,n]])),base=state.publicLog?.outsiders?.base??counts['外来者'];
  const acceptInitial=ids=>Object.entries(ranges).every(([t,[min,max]])=>{const n=ids.filter(id=>roles[ref(id)]?.team===t).length;return n>=min&&n<=max;})&&!!policy?.accept(ids.map(id=>domainRoles.findIndex(r=>r.id===id)));

  for(const h of state.phases){const log=state.publicLog?.phases?.find(x=>x.phase===h.id);if(log?.execution==='executed'&&(!Number.isInteger(log.executed)||log.executed<1||log.executed>12))reject('publicLog.'+h.id,'处决目标无效');if(log&&!['names','count','unknown'].includes(log.deathMode))reject('publicLog.'+h.id,'死亡记录格式无效');}
  for(const [ri,r]of roles.entries()){
   if(r.ability&&!['effects','none','custom'].includes(r.ability.mode))reject('roles.'+r.id,'未迁移的能力表示尚未支持');
   if(r.ability?.mode==='custom'){notes.push({role:r.id,policy:'用户约定的自定义白板'});continue;}
   const profile=root.ClockRules.compile(r,roles);for(const reason of profile.unsupported)reject('roles.'+r.id,reason);
   for(const q of profile.allRules){const path='roles.'+r.id+'.'+q.id,ir=root.ClockRules.ruleIR(q);
    if(q.frequency==='持续生效'){
     const kinds=healthKinds;
     if(q.choice!=='无需选择'||!scopes.has(q.scope)||q.conditions?.length||!['无额外条件','指定角色存活','目标为恶魔','目标为镇民','目标为爪牙','目标为外来者'].includes(q.condition)||q.maxUses!==undefined||q.roleChoice)reject(path,'持续效果的选择/条件尚未支持');
     if(q.condition==='指定角色存活'&&ref(q.conditionParameter??q.parameter)<0||q.scope==='指定角色'&&ref(q.scopeParameter??q.parameter)<0)reject(path,'持续效果角色参数无效');
     for(const e of ir.steps){if(!kinds[e.effect]||kinds[e.effect]==='mayDeath'||e.duration!=='接下来的游戏时间'||e.conditional||e.targetRef!=='所选玩家')reject(path,'持续效果/期限/引用尚未支持');else passives.push({role:ri,id:q.id,scope:q.scope,scopeRole:ref(q.scopeParameter??q.parameter),conditionRole:q.condition==='指定角色存活'?ref(q.conditionParameter??q.parameter):null,targetType:q.condition.startsWith('目标为')?q.condition.slice(3):null,kind:kinds[e.effect],independent:e.independent,allowDead:e.allowDead});}
     continue;
    }

    if(!['首夜','每晚','每晚（首夜除外）','每个白天','你的首个夜晚','你的首个白天','每个黎明','白天结束时','死亡时','夜晚死亡时','被恶魔杀死时','任意玩家死亡后','恶魔死亡后','得知自己死亡时'].includes(q.frequency))reject(path,'触发/持续时机尚未支持');
    if(!basicConditions.has(q.condition)||q.conditions?.some(c=>!['存活人数至少','存活恶魔数量','目标类型'].includes(c.test)))reject(path,'条件组合尚未支持');
    if(['目标角色在场','指定角色不在场','指定角色存活'].includes(q.condition)&&ref(q.conditionParameter??q.parameter)<0&&ref(q.conditionParameter??q.parameter)!==-2)reject(path,'条件角色参数未支持');
    const triggered=['死亡时','夜晚死亡时','被恶魔杀死时','任意玩家死亡后','恶魔死亡后','得知自己死亡时'].includes(q.frequency);if(triggered&&(q.choice!=='无需选择'||q.optionalActivation||q.roleChoice||ir.steps.some(e=>['死亡','无视保护死亡','死亡延迟至黎明','复活','可能会死亡'].includes(e.effect))))reject(path,'死亡触发目前仅支持确定对象且不再次制造生死事件的组合');
    const mode=q.limitScope==='整局共享'||q.usageMemory==='整局共享'||['每局仅成功一次（整局共享）','每局仅成功转化一次'].includes(q.limit)?'shared':q.usageMemory==='随能力转移'||!q.usageMemory&&q.limit==='继承使用记录'?'instance':q.usageMemory==='同一玩家不刷新'||!q.usageMemory&&q.limit==='限次能力不刷新'?'player':'epoch';
    const usage={mode,id:q.id,role:ri,sharedKey:q.sharedKey||r.id+':'+q.id,max:q.maxUses??(['每局限一次','限次能力不刷新','继承使用记录'].includes(q.limit)?1:q.limit==='共两次'?2:null),successOnce:['每局仅成功一次（整局共享）','每局仅成功转化一次'].includes(q.limit),limit:q.limit};
    if(!q.roleChoice&&(q.scopeParameter==='本次选择的角色'||q.conditionParameter==='本次选择的角色'))reject(path,'引用所选角色必须启用角色选择');
    const mainCondition={usage,name:q.condition,role:ref(q.conditionParameter??q.parameter),number:root.ClockRules.number(q.conditionValue??q.parameter),snapshot:q.conditionSnapshot||'行动前',extras:q.conditions||[]};
    if(!['你选择','你可以选择','无需选择'].includes(q.choice))reject(path,'委托选择尚未支持');
    if(!scopes.has(q.scope)||q.scope==='指定角色'&&ref(q.scopeParameter??q.parameter)<0&&ref(q.scopeParameter??q.parameter)!==-2)reject(path,'目标范围未完整支持');
    for(const e of ir.steps){if(e.targetRef==='持有所选角色的玩家'&&(!e.independent||!healthKinds[e.effect]||['mayDeath','abilityRetained'].includes(healthKinds[e.effect])))reject(path,'动态角色持有者目前仅支持独立健康状态效果');if(!effects.has(e.effect)||(healthKinds[e.effect]?!leaseDurations.has(e.duration):!(['死亡','无视保护死亡','死亡延迟至黎明'].includes(e.effect)?['立即','延迟至黎明']:['立即']).includes(e.duration))||(e.condition&&!basicConditions.has(e.condition))||e.conditions?.length||!['所选玩家','能力使用者（行动前）','使用者与所选玩家','本次第一个所选玩家','本次第二个所选玩家','持有所选角色的玩家'].includes(e.targetRef))reject(path,'该效果/对象/期限组合尚未支持');if(e.effect==='改变角色'&&ref(e.parameter)===-1||e.effect==='改变阵营'&&!['善良','邪恶'].includes(e.parameter))reject(path,'效果参数尚未支持');}
    rules.push({definition:rules.length,usage,triggered,ordered:ir.steps.some(e=>['本次第一个所选玩家','本次第二个所选玩家'].includes(e.targetRef)||e.parameter==='本次第一个所选玩家行动前角色'),choosing:q.choice!=='无需选择',quantity:q.quantity,quantityOp:q.quantityOp,roleChoice:q.roleChoice,role:ri,id:q.id,scope:q.scope,scopeRole:ref(q.scopeParameter??q.parameter),condition:mainCondition,optional:q.optionalActivation||q.choice==='你可以选择',frequency:q.frequency,position:q.position,orders:[r.ability.firstOrder,r.ability.otherOrder],steps:ir.steps.map(e=>({index:e.index,effect:e.effect,ref:e.targetRef,role:ref(e.parameter),evil:e.parameter==='邪恶',kind:healthKinds[e.effect],independent:e.independent,allowDead:e.allowDead,duration:e.duration,condition:e.condition?{...mainCondition,name:e.condition,number:root.ClockRules.number(e.conditionValue??q.parameter),snapshot:'每步执行前'}:null}))});
   }
  }
  const checkRecord=(r,path)=>{
   if(r.kind==='custom')return;
   if(r.kind==='infoPair'){if(r.statements?.length!==2||r.statements.some(x=>!atoms.has(x.kind)||x.kind==='selection'))reject(path,'组合信息成员未支持');else r.statements.forEach((x,i)=>checkRecord(x,path+'.'+i));}
   else if(!atoms.has(r.kind))reject(path,'信息命题尚未支持');
   if(r.targets?.some(i=>!Number.isInteger(i)||i<1||i>12))reject(path,'玩家编号无效');
   if(['alignment','identity','notIdentity'].includes(r.kind)&&(!['恰有','至少','至多'].includes(r.op)||!Number.isInteger(r.count)))reject(path,'数量命题格式无效');
   if(r.kind==='roleEvent'&&(!['死亡','被处决'].includes(r.event)||!['有','无'].includes(r.value)||r.options?.length!==1||!['镇民','外来者','爪牙','恶魔'].includes(r.options[0])||!state.phases.some(h=>h.id===r.eventPhase)))reject(path,'事件命题尚未支持');
   if(r.kind==='state'&&!['存活','死亡','中毒','醉酒','清醒且健康','受到保护'].includes(r.value))reject(path,'状态命题未支持');
   if(r.kind==='alignment'&&!['善良','邪恶'].includes(r.value))reject(path,'阵营参数无效');
   if(['identity','notIdentity'].includes(r.kind)&&ref(r.value)<0||['candidate','presence'].includes(r.kind)&&(!r.options?.length||r.options.some(x=>ref(x)<0)))reject(path,'角色参数无法解析');
   if(r.kind==='alignmentRelation'&&(r.targets?.length!==2||!['同一阵营','不同阵营'].includes(r.value)))reject(path,'阵营关系格式无效');
   if(r.kind==='candidate'&&!['每人均是其中之一','是其中之一','每人均不是其中任何角色','不是其中任何角色','至少一人是其中之一'].includes(r.value))reject(path,'候选角色关系尚未支持');
   if(r.kind==='roleType'&&(!r.options?.length||r.options.some(x=>!['镇民','外来者','爪牙','恶魔','旅行者'].includes(x))||!['包含这些','均不属于','均属于'].includes(r.value)))reject(path,'角色类型命题尚未支持');
   if(r.kind==='presence'&&!['全部在场','全部不在场','至少一个在场'].includes(r.value))reject(path,'在场命题尚未支持');
   if(r.choiceLink)reject(path,'信息附加行动绑定尚未支持');
   if(r.kind==='selection'&&(r.actor!==r.player||!['选择过所选每人','未选择过所选任何人','选择过所选角色','选择过所选至少一人'].includes(r.value)||r.selectedRole&&ref(r.selectedRole)<0))reject(path,'选择关系仅支持本人报告已建模的实际选择');
   if(r.kind==='distance'&&(!Number.isInteger(r.resultNumber)||r.resultNumber<1||r.resultNumber>6||r.options?.length!==2||r.options[0]===r.options[1]||r.options.some(t=>!['镇民','外来者','爪牙','恶魔','旅行者'].includes(t))))reject(path,'距离命题格式无效');
   if(r.kind==='guessCount'&&(!Number.isInteger(r.resultNumber)||!r.guesses?.length||r.guesses.length>5||r.resultNumber<0||r.resultNumber>r.guesses.length||r.guesses.some(g=>!Number.isInteger(g.player)||g.player<1||g.player>12||ref(g.role)<0)))reject(path,'猜测数量格式无效');
   if(r.ifCondition){if(!['identity','notIdentity','alignment'].includes(r.ifCondition.kind)||!Number.isInteger(r.ifCondition.player)||r.ifCondition.player<1||r.ifCondition.player>12)reject(path,'如果条件未支持');else if(r.ifCondition.kind==='alignment'?!['善良','邪恶'].includes(r.ifCondition.value):ref(r.ifCondition.value)<0)reject(path,'如果参数无效');}
  };
  for(const r of state.records){if(r.kind!=='custom'&&r.position===undefined&&!r.timingRoleId&&rules.some(q=>q.steps.some(e=>['改变角色','交换角色','交换角色和阵营'].includes(e.effect))))reject('records.'+r.id,'角色可变化时须先提供无歧义的信息观察节点');checkRecord(r,'records.'+r.id);if(r.kind!=='custom'&&!state.phases.some(h=>h.id===r.phase))reject('records.'+r.id,'信息阶段不存在');}
  for(const r of state.facts||[]){checkRecord(r,'facts.'+r.id);if(r.kind==='custom')reject('facts.'+r.id,'自定义事实未支持');if(r.timeScope==='phase'&&!state.phases.some(h=>h.id===r.phase))reject('facts.'+r.id,'事实阶段不存在');}
  // Health dependencies are checked at role level. No fixed point is guessed
  // for cycles: an unresolved source-health dependency is explicitly unsupported.
  const canSelectSelf=q=>{
   if(['其他玩家','存活的其他玩家','对立阵营玩家','邻近玩家','对座玩家','左右各最近一名镇民','死亡玩家'].includes(q.scope))return false;
   if(q.scope==='指定角色')return q.scopeRole===q.role;
   if(q.scope==='全部镇民')return roles[q.role].team==='镇民';
   if(q.scope==='存活爪牙')return roles[q.role].team==='爪牙';
   if(q.scope==='非恶魔玩家')return roles[q.role].team!=='恶魔';return true;
  };
  const analysisRules=rules.flatMap(q=>variants({roles},q));
  const edges=roles.map(()=>new Set()),indegree=roles.map(()=>0),destinations=analysisRules.flatMap(q=>q.steps.filter(e=>e.effect==='改变角色').flatMap(e=>e.role>=0?[e.role]:roles.map((_,i)=>i))),healthRules=[...passives,...analysisRules.flatMap(q=>{let owners=[q.role];const entries=[];for(const e of q.steps){if(['交换角色','交换角色和阵营'].includes(e.effect))owners=roles.map((_,i)=>i);if(e.effect==='改变角色'&&(e.ref==='能力使用者（行动前）'||q.scope==='自己'||e.ref==='使用者与所选玩家'))owners=e.role>=0?[e.role]:roles.map((_,i)=>i);else if(e.effect==='改变角色'&&canSelectSelf(q))owners=[...new Set([...owners,...(e.role>=0?[e.role]:roles.map((_,i)=>i))])];if(e.kind)for(const role of owners)entries.push({...q,role,originRole:q.role,kind:e.kind,independent:e.independent,targetType:null,ref:e.ref,duration:e.duration,active:true});}return entries;})];
  if(healthRules.some(q=>q.kind==='demonProtected')&&healthRules.some(q=>roles[q.originRole??q.role].team==='恶魔'&&['poisoned','drunk','forceFalse'].includes(q.kind)))reject('demon-protection','恶魔保护与恶魔施加的醉毒/强错交互尚未完整建模');
  const identityStable=!rules.some(q=>q.steps.some(e=>['改变角色','交换角色','交换角色和阵营'].includes(e.effect)));
  const safeSelf=roles.map((_,r)=>{const own=healthRules.filter(q=>q.role===r&&!q.independent&&['poisoned','drunk'].includes(q.kind));return !destinations.includes(r)&&own.length===1&&(!own[0].active||own[0].frequency==='首夜'||['立即','当晚'].includes(own[0].duration));});
  for(const q of healthRules.filter(q=>['poisoned','drunk','cleanPoison','cleanDrunk','abilityRetained'].includes(q.kind)&&!q.independent)){
   if(q.kind==='cleanPoison'&&!healthRules.some(x=>x.kind==='poisoned')||q.kind==='cleanDrunk'&&!healthRules.some(x=>x.kind==='drunk'))continue;
   let targets=q.scope==='指定角色'?[q.scopeRole]:q.scope==='全部镇民'||q.scope==='左右各最近一名镇民'?roles.flatMap((r,i)=>r.team==='镇民'?[i]:[]):q.scope==='自己'?[q.role]:q.scope==='存活爪牙'?roles.flatMap((r,i)=>r.team==='爪牙'?[i]:[]):roles.map((_,i)=>i);
   if(q.ref==='能力使用者（行动前）')targets=[q.role];else if(q.ref==='使用者与所选玩家')targets.push(q.role);
   targets=targets.filter(i=>!q.targetType||roles[i].team===q.targetType);if(q.active)targets.push(...destinations,...(rules.some(r=>r.steps.some(e=>['交换角色','交换角色和阵营'].includes(e.effect)))?roles.map((_,i)=>i):[]));
   for(const target of targets)if(target>=0&&!(target===q.role&&safeSelf[q.role]&&['poisoned','drunk'].includes(q.kind))&&!edges[q.role].has(target)){edges[q.role].add(target);indegree[target]++;}
  }
  const healthOrder=[],queue=roles.flatMap((_,i)=>indegree[i]===0?[i]:[]);for(let i=0;i<queue.length;i++){const at=queue[i];healthOrder.push(at);for(const next of edges[at])if(--indegree[next]===0)queue.push(next);}
  if(healthOrder.length!==roles.length)reject('health-dependencies','来源醉毒依赖存在尚未定义的循环，不能猜测固定点');
  if(healthRules.some(q=>q.kind==='forceFalse')&&healthRules.some(q=>q.kind==='forceTrue'))reject('information-priority','强制真假同时生效的优先关系尚未定义');
  const events=[];for(const [pi,phase]of state.phases.entries()){
   for(const r of rules){if(r.triggered)continue;const day=['每个白天','你的首个白天','白天结束时'].includes(r.frequency);if(phase.type==='day'!==day||pi===0&&r.frequency==='每晚（首夜除外）'||pi!==0&&r.frequency==='首夜')continue;const position=r.position??(['每个黎明','白天结束时'].includes(r.frequency)?9998:phase.type==='day'?null:(Number.isInteger(r.orders[pi===0?0:1])?r.orders[pi===0?0:1]*10:null));if(position===null||!Number.isInteger(position)||position<0||position>9998)reject('rule.'+r.id,'行动节点缺失');else events.push({at:pi*10000+position,type:'action',rule:r,pi});}
   for(const r of state.records.filter(x=>x.phase===phase.id&&x.kind!=='custom')){const claim=root.ClockInfo.claimAt(state,state.players[r.player-1],phase.id),role=roles[ref(r.timingRoleId||claim)],order=pi===0?role?.ability?.firstOrder:role?.ability?.otherOrder,position=r.position??(phase.type==='day'?9998:Number.isInteger(order)?order*10:null);if(position===null)reject('records.'+r.id,'信息观察节点无法确定');else events.push({at:pi*10000+position,type:'information',record:r,pi});}
   for(const r of state.facts||[])if(r.timeScope==='phase'&&r.phase===phase.id&&r.position!==undefined){if(!Number.isInteger(r.position)||r.position<0||r.position>9998)reject('facts.'+r.id,'事实观察节点无效');else events.push({at:pi*10000+r.position,type:'fact',record:r,pi});}
   const publicRecord=state.publicLog?.phases?.find(x=>x.phase===phase.id);if(phase.type==='day'&&publicRecord?.execution!=='none')events.push({at:pi*10000+9997,type:'execution',record:publicRecord||{},pi});
   if(phase.type==='night'&&rules.some(q=>q.frequency==='得知自己死亡时'||q.steps.some(e=>e.effect==='死亡延迟至黎明'||e.duration==='延迟至黎明')))events.push({at:pi*10000+9998,type:'boundary',pi});
   events.push({at:pi*10000+9999,type:'phase',pi});
  }
  const priorities={boundary:0,action:1,execution:2,fact:3,information:4,phase:5};
  const initialValid=Array.isArray(initial)&&initial.length===12&&new Set(initial.filter(Boolean)).size===initial.filter(Boolean).length&&Object.entries(ranges).every(([team,[min,max]])=>initial.filter(id=>id&&roles[ref(id)]?.team===team).length<=max);
  return {initialValid,counts,ranges,setups,base,acceptInitial,version:1,supported:issues.length===0,issues,notes,state,roles,ref,passives,healthOrder,initial:initial?.slice(),triggers:rules.filter(q=>q.triggered),events:events.sort((a,b)=>a.at-b.at||priorities[a.type]-priorities[b.type])};
 }
 const concrete={T:true,F:false,and:xs=>xs.every(Boolean),or:xs=>xs.some(Boolean),not:x=>!x,eq:(a,b)=>a===b};
 function range(ir,o,w,q,source,target){
  const town=i=>o.or(w.roles[i].filter((_,r)=>ir.roles[r].team==='镇民'));
  switch(q.scope){case '事件中的玩家':return q.event?.target===target?o.T:o.F;case '自己':return source===target?o.T:o.F;case '死亡玩家':return o.not(w.alive[target]);case '存活玩家':return w.alive[target];case '其他玩家':return source!==target?o.T:o.F;case '存活的其他玩家':return source!==target?w.alive[target]:o.F;case '指定角色':return w.roles[target][q.scopeRole];case '善良玩家':return o.not(w.evil[target]);case '邪恶玩家':return w.evil[target];case '对立阵营玩家':return o.not(o.eq(w.evil[source],w.evil[target]));case '全部镇民':return town(target);case '非恶魔玩家':return o.not(o.or(w.roles[target].filter((_,r)=>ir.roles[r].team==='恶魔')));case '存活爪牙':return o.and([w.alive[target],o.or(w.roles[target].filter((_,r)=>ir.roles[r].team==='爪牙'))]);case '邻近玩家':return (source+1)%12===target||(source+11)%12===target?o.T:o.F;case '对座玩家':return (source+6)%12===target?o.T:o.F;case '左右各最近一名镇民':return o.or([-1,1].map(d=>{const between=[];for(let k=1;k<12;k++){const i=(source+d*k+24)%12;if(i===target)return o.and([town(i),...between.map(j=>o.not(town(j)))]);between.push(i);}return o.F;}));default:return o.T;}
 }
 function variants(ir,q){
  if(!q.roleChoice)return [q];
  return ir.roles.flatMap((r,i)=>r.retired||r.team==='旅行者'||q.roleChoice==='镇民或外来者角色'&&!['镇民','外来者'].includes(r.team)||q.roleChoice==='镇民角色'&&r.team!=='镇民'?[]:[{...q,selectedRole:i,scopeRole:q.scopeRole===-2?i:q.scopeRole,condition:{...q.condition,role:q.condition.role===-2?i:q.condition.role},steps:q.steps.map(e=>({...e,role:e.role===-2?i:e.role,condition:e.condition?{...e.condition,role:e.condition.role===-2?i:e.condition.role}:null}))}]);
 }
 function roleAvailable(ir,o,w,q){return q.roleChoice==='不在场的非旅行者角色'?o.not(o.or(w.roles.map(xs=>xs[q.selectedRole]))):o.T;}
 function vectorEqual(o,a,b){return o.or(Object.keys(a).map(k=>o.and([a[k],b[k]??o.F])));}
 function vectorMux(o,gate,a,b){return Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].map(k=>[k,o.or([o.and([gate,a[k]??o.F]),o.and([o.not(gate),b[k]??o.F])])]));}
 function usageMatch(o,entry,usage,source,before){
  if(entry.usage.mode!==usage.mode)return o.F;
  if(usage.mode==='shared')return entry.usage.sharedKey===usage.sharedKey?o.T:o.F;
  if(entry.usage.id!==usage.id)return o.F;
  if(usage.mode==='instance')return vectorEqual(o,entry.instance,before.instances[source]);
  if(entry.source!==source||entry.usage.role!==usage.role)return o.F;
  return usage.mode==='player'?o.T:vectorEqual(o,entry.epoch,before.epochs[source]);
 }
 function allowed(ir,o,w,q,source){let firstTime=o.T;if(['你的首个夜晚','你的首个白天'].includes(q.frequency)){const day=q.frequency==='你的首个白天';firstTime=o.or(Object.entries(w.epochs[source]).flatMap(([key,lit])=>{const at=key==='initial'?-1:Number(key),pi=Math.max(0,Math.floor(at/10000)),first=at<0?(day?1:0):pi+(ir.state.phases[pi].type===(day?'night':'day')?1:at%10000>=w.at%10000?2:0);return w.pi===first?[lit]:[];}));}const matches=w.history.map(e=>o.and([e.activated,usageMatch(o,e,q.usage,source,w)])),successes=w.history.map(e=>o.and([e.success,usageMatch(o,e,q.usage,source,w)]));return o.and([firstTime,q.usage.max===null?o.T:o.not(o.count(matches,'至少',q.usage.max)),q.usage.successOnce?o.not(o.or(successes)):o.T]);}
 function choiceRange(ir,o,w,q,source,target){
  const legal=range(ir,o,w,q,source,target);if(q.usage.limit==='不能选择其他恶魔')return o.and([legal,target===source?o.T:o.not(o.or(w.roles[target].filter((_,r)=>ir.roles[r].team==='恶魔')))]);
  if(!['不能重复选择','不能与上次相同'].includes(q.usage.limit))return legal;
  const matches=w.history.map(e=>o.and([e.activated,usageMatch(o,e,q.usage,source,w)]));
  return o.and([legal,o.not(o.or(w.history.map((e,i)=>o.and([matches[i],e.selected[target],q.usage.limit==='不能重复选择'?o.T:o.not(o.or(matches.slice(i+1)))]))))]);
 }
 function condition(ir,o,before,current,c,source,target){
  if(!c)return o.T;const w=c.snapshot==='每步执行前'?current:before,liveDemons=w.roles.map((xs,i)=>o.and([w.alive[i],o.or(xs.filter((_,r)=>ir.roles[r].team==='恶魔'))]));let value;
  if(c.name==='无额外条件')value=o.T;else if(['目标为恶魔','目标为爪牙','目标为镇民','目标为外来者'].includes(c.name))value=o.or(w.roles[target].filter((_,r)=>ir.roles[r].team===c.name.slice(3)));
  else if(c.name==='目标为善良阵营')value=o.not(w.evil[target]);else if(c.name==='目标为邪恶阵营')value=w.evil[target];
  else if(['目标角色在场','指定角色不在场','指定角色存活'].includes(c.name)){value=o.or(w.roles.map((xs,i)=>o.and([xs[c.role]??o.F,c.name==='指定角色存活'?w.alive[i]:o.T])));if(c.name==='指定角色不在场')value=o.not(value);}
  else if(c.name==='存活人数达到要求')value=c.number===null?o.F:o.count(w.alive,'至少',c.number);else if(c.name==='存活人数只剩指定数量')value=c.number===null?o.F:o.count(w.alive,'恰有',c.number);
  else if(c.name==='当前没有存活恶魔')value=o.not(o.or(liveDemons));else if(c.name==='双方均存活')value=o.and([w.alive[source],w.alive[target]]);
  else if(c.name==='目标因恶魔能力死亡')value=c.event?.mechanism==='demon'?o.T:o.F;else if(c.name==='死亡玩家满足条件')value=c.event?.target===target?o.T:o.F;
  else if(c.name==='已选择指定次数')value=c.number===null?o.F:o.count(w.history.map(e=>o.and([e.activated,e.choosing?o.T:o.F,usageMatch(o,e,c.usage,source,before)])),'恰有',c.number);
  else if(c.name==='创造了恶魔')value=current.createdDemon??o.F;
  else if(c.name==='白天无人被处决')value=o.not(o.or(current.events.filter(e=>e.kind==='execution'&&Math.floor(e.at/10000)===Math.floor(current.at/10000)).map(e=>e.active)));
  else throw Error('unlowered condition '+c.name);
  const extras=(c.extras||[]).map(e=>{const h=e.snapshot==='事件前'?before:current;return e.test==='存活人数至少'?o.count(h.alive,'至少',Number(e.value)):e.test==='存活恶魔数量'?o.count(h.roles.map((xs,i)=>o.and([h.alive[i],o.or(xs.filter((_,r)=>ir.roles[r].team==='恶魔'))])),'恰有',Number(e.value)):o.or(h.roles[target].filter((_,r)=>ir.roles[r].team===e.value));});return o.and([value,...extras]);
 }
 function transition(ir,o,before,q,source,selected,on){
  const conditionBefore=q.triggerContext?{...q.triggerContext,instances:before.instances,epochs:before.epochs}:before;
  const attempt=on,action={at:before.at,choosing:q.choosing,selectedRole:q.selectedRole,source,usage:q.usage,instance:before.instances[source],epoch:before.epochs[source],activated:attempt,success:o.F,selected};
  const mux=(g,a,b)=>o.or([o.and([g,a]),o.and([o.not(g),b])]);let w={...before,roles:before.roles.map(xs=>xs.slice()),evil:before.evil.slice(),fresh:before.fresh.slice(),instances:before.instances.slice(),epochs:before.epochs.slice(),history:[...before.history,action],queued:before.queued.slice(),delayed:before.delayed.slice(),leases:(before.leases||[]).map(e=>({...e})),alive:before.alive.slice(),deaths:before.deaths.slice(),events:before.events.slice(),at:before.at};
  for(const lease of w.leases)if(lease.untilNextChoice&&q.choosing)lease.live=o.and([lease.live,o.not(o.and([attempt,usageMatch(o,lease.action,q.usage,source,before)]))]);
  const sourceStatus=statuses(ir,o,before).players[source];
  on=o.and([on,q.triggerHealthy??o.and([o.not(sourceStatus.poisoned),o.not(sourceStatus.drunk)]),o.or(selected.map((lit,target)=>o.and([lit,condition(ir,o,conditionBefore,w,q.condition,source,target)])))]);
  for(const e of q.steps){
   if(['交换角色','交换阵营','交换角色和阵营'].includes(e.effect)){
    const eligible=Array.from({length:12},(_,target)=>o.and([e.ref==='能力使用者（行动前）'?(target===source?o.T:o.F):e.ref==='使用者与所选玩家'?o.or([selected[target],target===source?o.T:o.F]):e.ref==='本次第一个所选玩家'?q.slots[0][target]:e.ref==='本次第二个所选玩家'?q.slots[1][target]:selected[target],e.ref==='能力使用者（行动前）'?o.T:condition(ir,o,conditionBefore,w,q.condition,source,target),condition(ir,o,conditionBefore,w,e.condition,source,target)]));
    const single=q.choosing&&q.quantity===1&&q.quantityOp==='恰好',exactlyTwo=single?o.F:o.count(eligible,'恰有',2),selectedTwo=single?o.F:o.count(selected,'恰有',2),pair=eligible.map((_,target)=>o.or([o.and([exactlyTwo,eligible[target]]),o.and([o.not(exactlyTwo),selectedTwo,selected[target]]),o.and([o.not(exactlyTwo),o.not(selectedTwo),target===source?o.T:o.and([eligible[target],o.not(o.or(eligible.slice(0,target).filter((_,i)=>i!==source)))])])]));
    const hasEligible=o.or(eligible);
    for(let left=0;left<12;left++)for(let right=left+1;right<12;right++){if(single&&left!==source&&right!==source)continue;const gate=o.and([on,hasEligible,pair[left],pair[right]]);if(gate===o.F)continue;const a=w.roles[left].slice(),b=w.roles[right].slice(),ea=w.evil[left],eb=w.evil[right];
     if(e.effect!=='交换阵营'){const changed=o.and([gate,o.not(o.or(a.map((x,r)=>o.and([x,b[r]]))))]);const ia=w.instances[left],ib=w.instances[right];w.instances[left]=vectorMux(o,changed,ib,ia);w.instances[right]=vectorMux(o,changed,ia,ib);w.epochs[left]=vectorMux(o,changed,{[String(w.at)]:o.T},w.epochs[left]);w.epochs[right]=vectorMux(o,changed,{[String(w.at)]:o.T},w.epochs[right]);w.roles[left]=a.map((x,r)=>mux(gate,b[r],x));w.roles[right]=b.map((x,r)=>mux(gate,a[r],x));w.fresh[left]=o.or([w.fresh[left],changed]);w.fresh[right]=o.or([w.fresh[right],changed]);for(const lease of w.leases)if(!lease.independent&&(lease.source===left||lease.source===right))lease.valid=o.and([lease.valid,o.not(changed)]);}
     action.success=o.or([action.success,gate]);
     if(e.effect!=='交换角色'){w.evil[left]=mux(gate,eb,ea);w.evil[right]=mux(gate,ea,eb);}
    }continue;
   }
   const holder=e.ref==='持有所选角色的玩家'?conditionBefore.roles.map(xs=>xs[q.selectedRole]):null;
   const stepBefore=w,stepGates=Array.from({length:12},(_,target)=>o.and([e.ref==='能力使用者（行动前）'?o.T:condition(ir,o,conditionBefore,stepBefore,q.condition,source,target),condition(ir,o,conditionBefore,stepBefore,e.condition,source,target)]));
   for(const target of e.ref==='使用者与所选玩家'?[source,...Array.from({length:12},(_,i)=>i).filter(i=>i!==source)]:Array.from({length:12},(_,i)=>i)){
   const pick=e.ref==='能力使用者（行动前）'?(target===source?o.T:o.F):e.ref==='使用者与所选玩家'?o.or([selected[target],target===source?o.T:o.F]):e.ref==='本次第一个所选玩家'?q.slots[0][target]:e.ref==='本次第二个所选玩家'?q.slots[1][target]:holder?o.or([o.and([holder[target],o.not(o.or(holder.slice(0,target)))]),target===source?o.not(o.or(holder)):o.F]):selected[target],gate=o.and([on,pick,stepGates[target]]);if(gate===o.F)continue;
   if(e.kind){action.success=o.or([action.success,gate]);const pi=Math.floor(before.at/10000),duration=e.duration,start=['下个白天','下个白天和夜晚'].includes(duration)?(()=>{let i=pi+1;while(i<ir.state.phases.length&&ir.state.phases[i].type!=='day')i++;return i*10000;})():before.at;w.leases.push({id:'lease:'+w.leases.length,dynamicRole:holder?q.selectedRole:undefined,kind:e.kind,source,target,role:q.role,active:e.kind==='mayDeath'?o.and([gate,w.alive[target]]):gate,mechanism:ir.roles[q.role].team==='恶魔'?'demon':'ability',live:duration==='直到自身死亡'?w.alive[source]:o.T,untilSourceDeath:duration==='直到自身死亡',untilNextChoice:duration==='直到下次选择',action,valid:o.T,targetInstance:e.kind==='abilityRetained'?w.instances[target]:undefined,ownerRoles:w.roles[source].slice(),independent:e.independent,allowDead:e.allowDead,start,end:root.ClockRules.effectEnd(ir.state,pi,duration,before.at)});}
   else if(e.effect==='死亡延迟至黎明'||['死亡','无视保护死亡'].includes(e.effect)&&e.duration==='延迟至黎明'){const pi=Math.floor(w.at/10000);w.delayed.push({at:(pi+(ir.state.phases[pi].type==='day'?1:0))*10000+9998,source,target,on:o.and([gate,w.alive[target]]),force:e.effect==='无视保护死亡',mechanism:ir.roles[q.role].team==='恶魔'?'demon':'ability'});action.success=o.or([action.success,gate]);}
   else if(['死亡','无视保护死亡'].includes(e.effect)){const fatal=damage(ir,o,w,source,target,gate,e.effect==='无视保护死亡',ir.roles[q.role].team==='恶魔'?'demon':'ability');action.success=o.or([action.success,fatal]);}
   else if(e.effect==='复活'){const active=o.and([gate,o.not(w.alive[target])]);action.success=o.or([action.success,active]);w.events.push({kind:'revive',at:w.at,target,source,active,roleBefore:w.roles[target].slice()});w.alive[target]=o.or([w.alive[target],active]);}
   else if(['使邪恶阵营获胜','使目标阵营落败'].includes(e.effect)){w.events.push({kind:'forcedWin',at:w.at,target,source,active:gate,evilWinner:e.effect==='使邪恶阵营获胜'?o.T:o.not(w.evil[target]),roleBefore:w.roles[target].slice()});action.success=o.or([action.success,gate]);}
   else if(e.effect==='改变阵营'){w.evil[target]=mux(gate,e.evil?o.T:o.F,w.evil[target]);action.success=o.or([action.success,gate]);}
   else{const desired=e.role>=0?ir.roles.map((_,r)=>r===e.role?o.T:o.F):e.role===-4?conditionBefore.roles[source]:ir.roles.map((_,r)=>o.or(conditionBefore.roles.map((xs,i)=>o.and([q.slots[0][i],xs[r]]))));action.success=o.or([action.success,gate]);const created=o.and([gate,o.or(desired.filter((_,r)=>ir.roles[r].team==='恶魔')),o.not(o.or(w.roles[target].filter((_,r)=>ir.roles[r].team==='恶魔')))]);w.createdDemon=o.or([w.createdDemon??o.F,created]);const change=o.and([gate,o.not(o.or(w.roles[target].map((x,r)=>o.and([x,desired[r]]))))]);for(const lease of w.leases)if(!lease.independent&&lease.source===target)lease.valid=o.and([lease.valid,o.not(change)]);w.instances[target]=vectorMux(o,change,{['new:'+w.at+':'+q.definition+':'+source+':'+target+':'+e.index]:o.T},w.instances[target]);w.epochs[target]=vectorMux(o,change,{[String(w.at)]:o.T},w.epochs[target]);w.fresh[target]=o.or([w.fresh[target],change]);w.roles[target]=w.roles[target].map((x,r)=>mux(gate,desired[r],x));}
  }}return w;
 }
 function damage(ir,o,w,source,target,on,force,mechanism){
  const beforeHealth=statuses(ir,o,w).players,health=beforeHealth[target],beforeAlive=w.alive.slice(),fatal=o.and([on,w.alive[target],force?o.T:o.not(o.or([health.protected,mechanism==='demon'?health.demonProtected:o.F]))]);
  w.events.push({kind:'death',at:w.at,target,source,active:fatal,mechanism,roleBefore:w.roles[target].slice()});w.alive[target]=o.and([w.alive[target],o.not(fatal)]);for(const lease of w.leases)if(lease.untilSourceDeath&&lease.source===target)lease.live=o.and([lease.live,o.not(fatal)]);w.deaths[target]=o.or([w.deaths[target],fatal]);
  const event={target,source,mechanism},snapshot=capture(w);
  for(let owner=0;owner<12;owner++)for(const q of ir.triggers){const own=target===owner,match=q.frequency==='任意玩家死亡后'?o.T:q.frequency==='恶魔死亡后'?o.or(w.roles[target].filter((_,r)=>ir.roles[r].team==='恶魔')):own&&(q.frequency!=='夜晚死亡时'||ir.state.phases[w.pi].type==='night')&&(q.frequency!=='被恶魔杀死时'||mechanism==='demon')?o.T:o.F,bound=bindTrigger(q,event,snapshot,o.and([o.not(beforeHealth[owner].poisoned),o.not(beforeHealth[owner].drunk)]));const on=o.and([fatal,match,o.or([beforeAlive[owner],statuses(ir,o,w).players[owner].abilityRetained]),w.roles[owner][q.role],allowed(ir,o,w,q,owner),o.or(Array.from({length:12},(_,t)=>o.and([range(ir,o,w,bound,owner,t),condition(ir,o,snapshot,w,bound.condition,owner,t)])))]);if(on!==o.F){const queued={q,source:owner,event,snapshot,healthy:bound.triggerHealthy,on};if(q.frequency==='得知自己死亡时'&&ir.state.phases[w.pi].type==='night')w.delayed.push({...queued,kind:'notification',at:Math.max(w.at,w.pi*10000+9998)});else w.queued.push(queued);}}
  return fatal;
 }
 function capture(w){return {roles:w.roles.map(xs=>xs.slice()),evil:w.evil.slice(),alive:w.alive.slice(),history:w.history.slice(),instances:w.instances.slice(),epochs:w.epochs.slice(),at:w.at,pi:w.pi,events:w.events.slice(),createdDemon:w.createdDemon};}
 function bindTrigger(q,event,snapshot,healthy){return {...q,event,triggerContext:snapshot,triggerHealthy:healthy,condition:{...q.condition,event},steps:q.steps.map(e=>({...e,condition:e.condition?{...e.condition,event}:null}))};}
 function optionalCandidate(ir,w){
  const log=ir.state.publicLog?.phases?.find(h=>h.phase===ir.state.phases[w.pi].id);
  return w.leases.find(e=>e.kind==='mayDeath'&&e.start<=w.at&&(e.end===null||w.at<e.end)&&!w.optionalChecks[e.id+':'+w.at]&&!(log?.deathMode==='names'&&!log.deaths.includes(e.target+1)||log?.deathMode==='count'&&log.deathCount===0));
 }
 function optionalEligible(ir,o,w,e){return o.and([w.alive[e.target],o.or(statuses(ir,o,w).effects.filter(x=>x.id===e.id).map(x=>x.enabled))]);}
 function optionalTrigger(ir,o,before,e,on){
  const w={...before,optionalChecks:{...before.optionalChecks,[e.id+':'+before.at]:true},alive:before.alive.slice(),deaths:before.deaths.slice(),events:before.events.slice(),queued:before.queued.slice(),delayed:before.delayed.slice(),leases:before.leases.map(x=>({...x}))};
  const lease=w.leases.find(x=>x.id===e.id);lease.live=o.and([lease.live,o.not(on)]);damage(ir,o,w,e.source,e.target,on,false,e.mechanism);return w;
 }
 function advance(ir,o,before){
  if(!before.delayed.some(e=>e.at<=before.at))return before;
  const w={...before,alive:before.alive.slice(),deaths:before.deaths.slice(),events:before.events.slice(),queued:before.queued.slice(),leases:before.leases.map(e=>({...e})),delayed:before.delayed.slice()};
  while(w.delayed.some(e=>e.at<=w.at)){w.delayed.sort((a,b)=>a.at-b.at);const e=w.delayed.shift();if(e.kind==='notification'){const source=e.source,health=statuses(ir,o,w).players[source],on=o.and([e.on,o.not(w.alive[source]),w.roles[source][e.q.role]]);w.queued.push({...e,on,snapshot:capture(w),healthy:o.and([o.not(health.poisoned),o.not(health.drunk)])});}else damage(ir,o,w,e.source,e.target,e.on,e.force,e.mechanism);}return w;
 }
 function execute(ir,o,before,selected,on){
  const w={...before,roles:before.roles.map(xs=>xs.slice()),evil:before.evil.slice(),fresh:before.fresh.slice(),alive:before.alive.slice(),deaths:before.deaths.slice(),events:before.events.slice(),queued:before.queued.slice(),delayed:before.delayed.slice(),leases:before.leases.map(e=>({...e}))},prior=before.alive.slice(),fatal=[];
  for(let target=0;target<12;target++){const active=o.and([on,selected[target]]);w.events.push({kind:'execution',at:w.at,target,source:null,active,wasAlive:prior[target],roleBefore:w.roles[target].slice()});fatal[target]=damage(ir,o,w,null,target,active,false,'execution');}
  return {world:w,prior,fatal};
 }
 function statuses(ir,o,w){
  const kinds=['poisoned','drunk','forceFalse','forceTrue','blockGood','blockEvil','cleanPoison','cleanDrunk','protected','mayDeath','abilityRetained','demonProtected'],terms=Array.from({length:12},()=>Object.fromEntries(kinds.map(k=>[k,[]]))),effects=[];
  const apply=(q,source,healthy,filter=()=>true)=>{
   const condition=q.conditionRole===null?o.T:o.or(w.roles.map((xs,i)=>o.and([w.alive[i],xs[q.conditionRole]])));
   for(let target=0;target<12;target++){if(!filter(target))continue;const enabled=o.and([w.roles[source][q.role],q.independent||q.allowDead?o.T:o.or([w.alive[source],o.or(terms[source].abilityRetained)]),condition,range(ir,o,w,q,source,target),q.targetType?o.or(w.roles[target].filter((_,r)=>ir.roles[r].team===q.targetType)):o.T,healthy]);terms[target][q.kind].push(enabled);effects.push({source,target,role:q.role,kind:q.kind,enabled});}
  };
  const active=(w.leases||[]).filter(e=>e.start<=w.at&&(e.end===null||w.at<e.end)).flatMap(e=>e.dynamicRole===undefined?[e]:w.roles.map((xs,target)=>({...e,target,active:o.and([e.active,xs[e.dynamicRole]])}))),addLease=(e,healthy,owner=o.T)=>{const enabled=o.and([owner,e.active,e.live??o.T,e.independent?o.T:e.valid,e.independent||e.allowDead?o.T:o.or([w.alive[e.source],o.or(terms[e.source].abilityRetained)]),e.kind==='abilityRetained'?vectorEqual(o,e.targetInstance,w.instances[e.target]):o.T,healthy]);terms[e.target][e.kind].push(enabled);effects.push({...e,enabled});};
  for(const e of active.filter(e=>e.independent))addLease(e,o.T);
  for(const q of ir.passives.filter(q=>q.independent))for(let source=0;source<12;source++)apply(q,source,o.T);
  const healthyAt=source=>o.not(o.or([o.and([o.or(terms[source].poisoned),o.not(o.or(terms[source].cleanPoison))]),o.and([o.or(terms[source].drunk),o.not(o.or(terms[source].cleanDrunk))])]));
  for(const r of ir.healthOrder)for(let source=0;source<12;source++){
   const own=ir.passives.filter(q=>!q.independent&&q.role===r),leases=active.filter(e=>!e.independent&&(e.ownerRoles?true:e.role===r)&&e.source===source),impaired=q=>['poisoned','drunk'].includes(q.kind),beforeSelf=healthyAt(source);
   for(const e of leases.filter(e=>impaired(e)&&e.target===source))addLease(e,beforeSelf,e.ownerRoles?.[r]??o.T);
   for(const q of own.filter(impaired))apply(q,source,beforeSelf,target=>target===source);
   const healthy=healthyAt(source);
   for(const e of leases.filter(e=>!impaired(e)||e.target!==source))addLease(e,healthy,e.ownerRoles?.[r]??o.T);
   for(const q of own)apply(q,source,healthy,target=>!impaired(q)||target!==source);
  }
  return {players:terms.map((t,i)=>({alive:w.alive[i],...Object.fromEntries(kinds.filter(k=>k!=='mayDeath').map(k=>[k,k==='poisoned'?o.and([o.or(t[k]),o.not(o.or(t.cleanPoison))]):k==='drunk'?o.and([o.or(t[k]),o.not(o.or(t.cleanDrunk))]):o.or(t[k])]))})),effects};
 }
 function informationAllowed(ir,o,w,r){
  const s=statuses(ir,o,w).players[r.player-1],truth=predicate(ir,o,w,r),wrong=r.kind==='infoPair'?o.and(r.statements.map(x=>o.not(predicate(ir,o,w,x)))):o.not(truth),healthy=o.not(o.or([s.poisoned,s.drunk]));
  return o.or([w.evil[r.player-1],o.and([s.forceFalse,wrong]),o.and([o.not(s.forceFalse),o.or([o.and([s.forceTrue,truth]),o.and([o.not(s.forceTrue),o.or([o.not(healthy),truth])])])])]);
 }
 function predicate(ir,o,w,r){
  if(r.ifCondition){const c=r.ifCondition,premise={kind:c.kind,targets:[c.player],value:c.value,op:'恰有',count:1};return o.or([o.not(predicate(ir,o,w,premise)),predicate(ir,o,w,{...r,ifCondition:undefined})]);}
  const count=(xs,op,n)=>o.count(xs,op,n),rows=(r.targets||[]).map(p=>p-1),isRole=(i,name)=>w.roles[i][ir.ref(name)]??o.F;
  if(r.kind==='selection'){const matches=w.history.filter(e=>Math.floor(e.at/10000)===ir.state.phases.findIndex(h=>h.id===r.phase)&&e.source===r.actor-1&&(!r.ruleId||e.usage.id===r.ruleId)&&(!r.abilityRoleId||ir.roles[e.usage.role].id===r.abilityRoleId)&&(!r.selectedRole||e.selectedRole===ir.ref(r.selectedRole)));if(r.value==='选择过所选角色')return o.or(matches.map(e=>e.activated));const chosen=rows.map(i=>o.or(matches.map(e=>o.and([e.activated,e.selected[i]]))));return r.value==='选择过所选每人'?o.and(chosen):r.value==='未选择过所选任何人'?o.not(o.or(chosen)):o.or(chosen);}
  if(r.kind==='distance'){const pairs=[];for(let i=0;i<12;i++)for(let j=0;j<12;j++){const distance=Math.min(Math.abs(i-j),12-Math.abs(i-j));pairs.push({distance,lit:o.and([o.or(w.roles[i].filter((_,k)=>ir.roles[k].team===r.options[0])),o.or(w.roles[j].filter((_,k)=>ir.roles[k].team===r.options[1]))])});}return o.and([o.or(pairs.filter(x=>x.distance===r.resultNumber).map(x=>x.lit)),o.not(o.or(pairs.filter(x=>x.distance<r.resultNumber).map(x=>x.lit)))]);}
  if(r.kind==='guessCount')return count(r.guesses.map(g=>isRole(g.player-1,g.role)),'恰有',r.resultNumber);
  if(r.kind==='infoPair')return o.not(o.eq(predicate(ir,o,w,r.statements[0]),predicate(ir,o,w,r.statements[1])));
  if(r.kind==='roleEvent'){const type=r.options[0],kind=r.event==='死亡'?'death':'execution',pi=ir.state.phases.findIndex(h=>h.id===r.eventPhase),found=o.or(w.events.filter(e=>e.kind===kind&&Math.floor(e.at/10000)===pi).map(e=>o.and([e.active,o.or(e.roleBefore.filter((_,i)=>ir.roles[i].team===type))])));return r.value==='有'?found:o.not(found);}
  if(r.kind==='state'){const ss=statuses(ir,o,w).players;return o.and(rows.map(i=>r.value==='存活'?w.alive[i]:r.value==='死亡'?o.not(w.alive[i]):r.value==='受到保护'?o.or([ss[i].protected,ss[i].demonProtected]):r.value==='清醒且健康'?o.not(o.or([ss[i].poisoned,ss[i].drunk])):r.value==='中毒'?ss[i].poisoned:ss[i].drunk));}
  let values;if(r.kind==='alignment')values=rows.map(i=>r.value==='邪恶'?w.evil[i]:o.not(w.evil[i]));
  else if(['identity','notIdentity'].includes(r.kind))values=rows.map(i=>r.kind==='identity'?isRole(i,r.value):o.not(isRole(i,r.value)));
  else if(r.kind==='roleType'){const tests=rows.map(i=>o.or(w.roles[i].filter((_,j)=>(r.options||[]).includes(ir.roles[j].team))));return r.value==='包含这些'?o.and(r.options.map(t=>o.or(rows.map(i=>o.or(w.roles[i].filter((_,j)=>ir.roles[j].team===t)))))):o.and(r.value==='均不属于'?tests.map(o.not):tests);}
  else if(r.kind==='alignmentRelation'){const same=o.eq(w.evil[rows[0]],w.evil[rows[1]]);return r.value==='同一阵营'?same:o.not(same);}
  else if(r.kind==='presence'){const tests=r.options.map(name=>o.or(w.roles.map(xs=>xs[ir.ref(name)]??o.F)));return r.value==='全部在场'?o.and(tests):r.value==='全部不在场'?o.and(tests.map(o.not)):o.or(tests);}
  else if(r.kind==='candidate'){values=rows.map(i=>o.or((r.options||[]).map(name=>isRole(i,name))));return ['每人均是其中之一','是其中之一'].includes(r.value)?o.and(values):['每人均不是其中任何角色','不是其中任何角色'].includes(r.value)?o.and(values.map(o.not)):r.value==='至少一人是其中之一'?o.or(values):o.not(o.or(values));}
  return count(values,r.op,r.count);
 }
 root.ClockUnified={bindTrigger,optionalCandidate,optionalEligible,optionalTrigger,advance,variants,roleAvailable,allowed,choiceRange,usageMatch,vectorEqual,damage,execute,statuses,informationAllowed,lower,concrete,range,transition,predicate};if(typeof module!=='undefined')module.exports=root.ClockUnified;
})(globalThis);

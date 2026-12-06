(function(root){
  'use strict';
  if(typeof module!=='undefined'&&!root.ClockInfo)require('./information.js');
  const U=null,EVIL=new Set(['爪牙','恶魔']),SUPPORTED=new Set(['seatRelation','seatPairCount','outsiderBaseline','typeOrMark','alignment','identity','candidate','roleType','presence','alignmentRelation','distance','guessCount','state','roleEvent','selection','abnormalCount','infoPair']);
  const cmp=(n,op,k)=>op==='恰有'?n===k:op==='至少'?n>=k:n<=k;
  function intervalCount(values,op,k){const yes=values.filter(x=>x===true).length,unknown=values.filter(x=>x===U).length;const vals=Array.from({length:unknown+1},(_,i)=>cmp(yes+i,op,k));return vals.every(Boolean)?true:vals.every(x=>!x)?false:U;}
  const every=xs=>xs.some(x=>x===false)?false:xs.some(x=>x===U)?U:true;
  const some=xs=>xs.some(x=>x===true)?true:xs.some(x=>x===U)?U:false;
  function context(state,config){
    if(state.records.some(r=>!root.ClockInfo.validReference(r,state.phases)))throw Error('命题引用阶段须早于获得信息阶段，且限于支持的状态命题');
    const roles=state.roles.filter(r=>!r.retired&&r.team!=='旅行者'),byId=new Map(roles.map(r=>[r.id,r])),byName=new Map(roles.map(r=>[r.name,r]));
    const phaseIndex=new Map(state.phases.map((p,i)=>[p.id,i]));
    const publicData=root.ClockPublic?root.ClockPublic.compile(state,config.events||[]):null;
    const timeline=new root.ClockTimeline.Timeline(state.phases,publicData?publicData.events:config.events||[]);
    for(const at of new Set(timeline.events.flatMap(e=>[e.at,...(Number.isInteger(e.until)?[e.until]:[])]))){const x=timeline.snapshot(at);if(x.conflicts.length)throw Error('时间轴假设冲突：'+x.conflicts.join('、')+'号同时被假设为清醒健康及中毒／醉酒');}
    return {hasAbilityMarks:state.roles.some(r=>r.ability.informationMarks?.length),roles,byId,byName,phaseIndex,timeline,state,config,publicData,registrationCatalog:root.ClockInfo.roleCatalog(state)};
  }
  function evaluate(r,assignment,c){
    if(r.player===null&&r.ifCondition){const premise=evaluate(root.ClockInfo.conditionRecord(r),assignment,c);if(premise===false)return true;return root.ClockInfo.implies(premise,evaluate({...r,ifCondition:undefined},assignment,c));}
    if(r.kind==='infoPair')return root.ClockInfo.truth(root.ClockInfo.members(r).map(s=>evaluate(s,assignment,c)));
    if(r.referencePhase&&!c.runtime)return U;
    if(c.runtime){const value=c.runtime.evaluate(r);if(value!==undefined)return value;}
    const projected=c.runtime?.rolesFor(r);
    const role=p=>projected?projected[p-1]:assignment[p-1]===undefined?U:c.roles[assignment[p-1]];
    const evil=x=>x.alignment?x.alignment==='邪恶':EVIL.has(x.team);
    const test=(p,fn)=>{const x=role(p);return x===U?U:fn(x);};
    const values=fn=>r.targets.map(p=>test(p,fn));
    const nameMatches=(x,name)=>x.registrationTypeOnly?(c.registrationCatalog.has(name)?false:U):x.name===name;

    if(['seatRelation','seatPairCount'].includes(r.kind)){
      const xs=root.ClockInfo.seatPairs(12,r.relation).map(([a,b])=>every([test(a+1,x=>evil(x)===(r.options[0]==='邪恶')),test(b+1,x=>evil(x)===(r.options[0]==='邪恶'))]));
      if(r.kind==='seatPairCount')return intervalCount(xs,r.op,r.resultNumber);
      const found=some(xs);return r.value==='不存在'&&found!==U?!found:found;
    }
    if(r.kind==='outsiderBaseline'){
      const normal=intervalCount(Array.from({length:12},(_,i)=>test(i+1,x=>x.team==='外来者')),'恰有',r.baselineCount);
      return r.value==='异常'&&normal!==U?!normal:normal;
    }

    if(!c.runtime&&c.hasAbilityMarks&&root.ClockInfo.usesAbilityMarks(r))return U;
    const markMatches=(p,types)=>{
      if(!c.runtime)return root.ClockInfo.markReferences(r).length?U:false;
      const ids=root.ClockInfo.effectiveMarkIds(c.runtime.world,r).filter(id=>{const m=c.runtime.world.abilityMarks?.[id];return !m||!types.length||types.some(t=>m.types.includes(t));});
      return some(ids.map(id=>{const marked=c.runtime.world.markAssignments?.[id];return marked===undefined?U:marked===p;}));
    };
    if(r.kind==='typeOrMark'){

      const exists=some(r.targets.map(p=>{const base=test(p,x=>r.options.includes(x.team));return some([base,markMatches(p,r.options)]);}));
      return r.value==='不存在'&&exists!==U?!exists:exists;
    }

    if(r.kind==='alignment')return intervalCount(values(x=>evil(x)===(r.value==='邪恶')),r.op,r.count);
    if(r.kind==='identity')return intervalCount(values(x=>nameMatches(x,r.value)),r.op,r.count);
    if(r.kind==='candidate'){
      const xs=values(x=>some(r.options.map(name=>nameMatches(x,name))));
      if(['每人均是其中之一','是其中之一'].includes(r.value))return every(xs);
      if(['每人均不是其中任何角色','不是其中任何角色'].includes(r.value))return every(xs.map(x=>x===U?U:!x));
      return some(xs);
    }
    if(r.kind==='roleType'){
      if(!c.hasAbilityMarks||c.runtime&&!root.ClockInfo.effectiveMarkIds(c.runtime.world,r).length){
        if(r.value==='包含这些')return every(r.options.map(t=>some(values(x=>x.team===t))));
        const xs=values(x=>r.options.includes(x.team));return r.value==='均不属于'?every(xs.map(x=>x===U?U:!x)):every(xs);
      }
      if(r.value==='包含这些')return every(r.options.map(t=>some(r.targets.map(p=>some([test(p,x=>x.team===t),markMatches(p,[t])])))));
      const xs=r.targets.map(p=>some([test(p,x=>r.options.includes(x.team)),markMatches(p,r.options)]));return r.value==='均不属于'?every(xs.map(x=>x===U?U:!x)):every(xs);
    }
    if(r.kind==='presence'){
      const complete=assignment.filter(x=>x!==undefined).length===12;
      const xs=r.options.map(name=>projected?some(projected.map(x=>nameMatches(x,name))):assignment.some(i=>i!==undefined&&c.roles[i].name===name)?true:complete||!c.byName.has(name)?false:U);
      return r.value==='全部不在场'?every(xs.map(x=>x===U?U:!x)):r.value==='全部在场'?every(xs):some(xs);
    }
    if(r.kind==='alignmentRelation'){
      const [a,b]=r.targets.map(role);return a===U||b===U?U:(evil(a)===evil(b))===(r.value==='同一阵营');
    }
    if(r.kind==='distance'){
      if(assignment.filter(x=>x!==undefined).length<12)return U;
      const a=[],b=[];assignment.forEach((i,p)=>{const current=role(p+1);if(current.team===r.options[0])a.push(p);if(current.team===r.options[1])b.push(p);});
      if(!a.length||!b.length)return false;
      const min=Math.min(...a.flatMap(p=>b.map(q=>Math.min(Math.abs(p-q),12-Math.abs(p-q)))));return min===r.resultNumber;
    }
    if(r.kind==='guessCount')return intervalCount(r.guesses.map(g=>test(g.player,x=>nameMatches(x,g.role))),'恰有',r.resultNumber);
    if(r.kind==='state'){
      if(r.player===null)return U;
      // Reports are observations, never timeline mutations. Only explicit assumptions create effects.
      const source=role(r.player);if(source===U)return U;
      const pi=c.phaseIndex.get(r.phase),p=c.state.phases[pi];
      const order=p.type==='night'?(pi===0?source.ability.firstOrder:source.ability.otherOrder):null;
      if(p.type==='night'&&(!Number.isInteger(order)||order<0||order*10>9998))return U;
      const pos=r.position??(p.type==='night'?Math.min(9998,order*10):9999);
      const snapshot=c.timeline.snapshot(root.ClockTimeline.tick(pi,pos));
      return every(r.targets.map(id=>{
        const x=snapshot.players[id-1];
        if(r.value==='中毒')return x.poisoned?true:x.knownHealthy?false:U;
        if(r.value==='醉酒')return x.drunk?true:x.knownHealthy?false:U;
        if(r.value==='清醒且健康')return x.poisoned||x.drunk?false:x.knownHealthy?true:U;
        if(r.value==='受到保护')return x.protected?true:U;
        if(['存活','死亡'].includes(r.value)){if(c.publicData?.uncertain.some(e=>e.player===id&&e.start<=snapshot.at&&snapshot.at<e.end))return U;const complete=c.config.completeLife||c.publicData?.lifeCompleteAt(pi);return complete?(r.value==='存活'?x.alive:!x.alive):U;}
        return U;
      }));
    }
    if(r.kind==='roleEvent'){
      const pi=c.phaseIndex.get(r.eventPhase);if(pi===undefined)return U;
      const logs=c.timeline.events.filter(e=>Math.floor(e.at/root.ClockTimeline.STEP)===pi&&e.effect===r.event);
      const possible=logs.map(e=>test(e.player,x=>x.team===r.options[0]));
      const found=some(possible);const publicRecord=c.publicData?.byPhase.get(r.eventPhase);const unknownDead=r.event==='死亡'&&publicRecord?.deathMode==='count'&&publicRecord.deathCount>0;const complete=!unknownDead&&(c.config.completeEvents||c.publicData?.eventComplete(pi,r.event));const outcome=found===true?true:complete&&found!==U?false:U;
      return r.value==='没有'&&outcome!==U?!outcome:outcome;
    }
    return U;
  }
  function score(assignment,c,details=false){
    const wrong=new Set(),unknown=new Set(),claimErrorPlayers=[],wrongRecords=[],uncheckedRecords=[];
    c.state.players.forEach((p,i)=>{if(p.role&&!p.claimsAreCurrent&&assignment[i]!==undefined&&c.roles[assignment[i]].id!==p.role){wrong.add(p.id);if(details)claimErrorPlayers.push(p.id);}});
    if(c.runtime)for(const p of c.state.players)for(const h of c.runtime.world.phaseIdentities){const claim=c.config.carryForwardClaims===false?p.phaseClaims?.[h.phase]:root.ClockInfo.claimAt(c.state,p,h.phase);if(claim&&h.roles[p.id-1]!==claim){wrong.add(p.id);if(details&&!claimErrorPlayers.includes(p.id))claimErrorPlayers.push(p.id);}}
    if(c.staticClaims)for(const p of c.state.players)for(const h of c.state.phases){const claim=c.config.carryForwardClaims===false?p.phaseClaims?.[h.id]:root.ClockInfo.claimAt(c.state,p,h.id);if(claim&&assignment[p.id-1]!==undefined&&c.roles[assignment[p.id-1]].id!==claim){wrong.add(p.id);if(details&&!claimErrorPlayers.includes(p.id))claimErrorPlayers.push(p.id);}}
    for(const r of c.state.records){if(r.kind==='custom')continue;const v=c.ignoreAllReports||c.ignoreTemporal&&['state','selection','action'].includes(r.kind)?U:evaluate(r,assignment,c);if(v===false){wrong.add(r.player);if(details)wrongRecords.push({...r,...(c.runtime?.recordReason?.(r)?{conflictReason:c.runtime.recordReason(r)}:{})});}else if(v===U){unknown.add(r.id);if(details)uncheckedRecords.push({...r});}}
    return {cost:wrong.size,wrong,unknown,...(details?{errorPlayers:[...wrong].sort((a,b)=>a-b),claimErrorPlayers:claimErrorPlayers.sort((a,b)=>a-b),informationErrorPlayers:[...new Set(wrongRecords.map(r=>r.player))].sort((a,b)=>a-b),wrongRecords,uncheckedRecords}:{})};
  }
  function solveLegacy(state,config={},notify=()=>{}){
    config={...config,whiteboardUnsupported:true,trustNoInfluence:true,honestGoodIdentity:config.honestGoodIdentity!==false,honestGoodInfo:config.honestGoodInfo!==false};
    const c=context(state,config),warnings=['本局共识硬约束：每晚结算后最多一个存活恶魔，不论阵营。只执行已保存的能力词条，角色名不决定技能。'];
    const skillEnabled=!!root.ClockSkills&&config.skillsEnabled===true;
    c.staticClaims=!skillEnabled;
    const dynamic=skillEnabled&&c.roles.some(r=>root.ClockRules.compile(r).allRules.some(q=>root.ClockRules.steps(q).some(s=>['改变角色','交换角色','交换角色和阵营','改变阵营','交换阵营','改变角色类型','被识别为指定角色／阵营','获得指定角色的能力'].includes(s.effect))));
    const counts=config.counts||{'镇民':7,'外来者':2,'爪牙':2,'恶魔':1};
    if(Object.values(counts).some(x=>!Number.isInteger(x)||x<0)||Object.values(counts).reduce((a,b)=>a+b,0)!==12)throw Error('初始角色类型数量必须为非负整数，总和为12');
    if(c.roles.length<12)throw Error('当前角色库不足12个不同角色；首版按角色不重复的假设搜索');
    const policy=root.ClockPublic?root.ClockPublic.outsiderPolicy(state,c.roles,counts,config):{ranges:Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,[v,v]])),accept:()=>true,warnings:[]};
    for(const type of Object.keys(policy.ranges))if(c.roles.filter(r=>r.team===type).length<policy.ranges[type][0])throw Error(type+'角色数量不足，请调整配置假设');
    warnings.push(...policy.warnings,...(c.publicData?.warnings||[]));
    if(!skillEnabled&&state.selectionReports?.length)throw Error('独立选择目标需要开启技能过程搜索');
    if(!skillEnabled&&(state.informationMarks?.length||c.hasAbilityMarks||state.records.some(r=>root.ClockInfo.markReferences(r).length)))throw Error('固定隐藏标记需要开启技能过程搜索');
    if(!skillEnabled&&state.records.some(root.ClockInfo.hasReference))throw Error('跨阶段信息需要开启技能过程搜索');
    if(!skillEnabled&&state.publicLog?.phases?.length)warnings.push('死亡与处决公共事实已接入时间轴，但尚未模拟攻击、保护等角色技能，不能证明某身份组合能开出N刀。');
    if(!state.selectionReports?.length&&!state.records.some(r=>r.kind!=='custom')&&!state.players.some(p=>p.role)&&!(state.facts||[]).length&&!state.publicLog?.phases?.length)throw Error('请先录入玩家自称角色或信息');
    if(config.honestGoodIdentity)warnings.push('默认前提：自称按阶段沿用，善良玩家阶段末自称须符合真实身份或已配置的类型例外；邪恶玩家仍可谎报。');
    if(config.honestGoodInfo&&!skillEnabled)warnings.push('当前未启用技能过程搜索：善良身份声称约束已执行，信息是否因醉毒失真尚未验证。');
    const missing=state.roles.filter(r=>!r.retired&&r.ability.mode!=='none');
    if(!skillEnabled&&missing.length)warnings.push('尚未自动模拟角色技能：'+missing.map(r=>r.name).join('、')+'。中毒、死亡等仅按你明确添加的时间轴假设检查。');
    if(state.records.some(r=>!SUPPORTED.has(r.kind)&&r.kind!=='custom'))warnings.push('部分行动信息尚未完整参与求解。');
    if(state.records.some(r=>r.kind==='abnormalCount'))warnings.push(skillEnabled?'数学家按所填统计区间，统计其他玩家实际发生的能力异常；醉毒本身及邪恶谎报不直接计数。未录入的醉毒信息枚举真假，并在同一条过程中共同核对。未实现的白板能力不产生异常。':'数学家异常人数需要开启技能过程搜索才能核验。');
    warnings.push('初始数量与已确认初始身份单独约束；身份变化、死亡替代及事件触发由用户配置的通用词条执行。未实现的能力效果按白板处理，不生成额外身份变化或终局例外；基础终局与客观事实照常核对。');
    warnings.push('初始数量按你选择的确定值、范围或配置修正规则处理；角色不重复仍是搜索假设。');
    const facts=state.facts||[];
    if(!skillEnabled&&facts.some(f=>f.timeScope==='phase'||f.kind==='state'))throw Error('阶段事实及状态事实需要开启技能过程搜索');
    if(facts.some(f=>!['identity','alignment','candidate','roleType','presence','alignmentRelation','distance','guessCount','state'].includes(f.kind)))throw Error('客观事实包含尚不支持的类型，未进行求解');
    if(facts.some(f=>f.kind==='state'&&!['中毒','醉酒','清醒且健康','存活','死亡','受到保护'].includes(f.value)))throw Error('该状态事实尚未接通，请选择基本状态');
    const maxNodes=Math.max(1,Math.min(config.maxNodes||200000,10000000)),maxMs=config.unlimitedTime&&config.searchEngine!=='hybrid'?Infinity:Math.max(1,Math.min(config.maxMs||5000,60000)),limit=Math.max(1,Math.min(config.limit||30,200));
    const start=Date.now();let taskDeadline=start+maxMs,identityExhausted=false;const assignment=Array(12),used=new Set(),chosen={'镇民':0,'外来者':0,'爪牙':0,'恶魔':0},results=[],deferredResults=[];
    let nodes=0,stopped=false,leaves=0,unresolved=0,skillNodes=0,skillRejected=0,terminalRejected=0,skillUnverified=0,processIncomplete=false,firstResultMs=null;
    const fullSkillCap=Math.max(100,config.maxSkillNodes||1000000),firstSkillCap=config.fairSkillSearch===false?fullSkillCap:Math.min(fullSkillCap,5000);
    const optimizationStats={earlyFacts:0,earlyChoices:0,earlyEndgame:0,equivalentMerged:0,skippedSlots:0,earlyClaims:0,directionTurns:0,statusCacheHits:0,statusCacheMisses:0,statusCacheBytes:0,roleChoicesMerged:0,roleVariantsExpanded:0};
    const verifiedDirections=new Set();
    const directionKey=world=>JSON.stringify([world.roles.flatMap((r,i)=>r.team==='恶魔'&&world.alive[i]?[i+1]:[]),world.alignments.flatMap((a,i)=>a==='邪恶'?[i+1]:[])]);
    const preparedSkillConfig=skillEnabled&&root.ClockSkills.prepareConfig?root.ClockSkills.prepareConfig(state,config):config;
    let skillCap=firstSkillCap;const pendingAssignments=new Map(),processStates=new Map(),continuations=new Map(),fullAttempts=new Set();
    let resumedSlices=0;const evictedContinuations=[];
    const resultKey=row=>JSON.stringify([row.initialRoles,row.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses))]);
    const weight=p=>10*facts.filter(f=>f.targets.includes(p.id)||f.ifCondition?.player===p.id||f.guesses?.some(g=>g.player===p.id)).length+state.records.filter(r=>r.player===p.id||r.targets.includes(p.id)||r.guesses?.some(g=>g.player===p.id)).length+(p.role?2:0);
    const order=state.players.map((p,i)=>i).sort((a,b)=>weight(state.players[b])-weight(state.players[a])||a-b);
    const fixed=config.fixedRoles||{};
    for(const [player,id] of Object.entries(fixed))if(!Number.isInteger(Number(player))||Number(player)<1||Number(player)>12||!c.byId.has(id))throw Error('已确认身份不属于当前可用角色');
    if(new Set(Object.values(fixed)).size!==Object.values(fixed).length)throw Error('当前不重复角色假设与已确认身份冲突');
    const firstNightMutable=skillEnabled&&state.players.some(p=>p.claimsAreCurrent)?root.ClockInfo.firstNightMutableRoles(state):new Set();
    const domains=state.players.map(p=>c.roles.map((r,i)=>i).filter(i=>!fixed[p.id]||c.roles[i].id===fixed[p.id]).filter(i=>!config.honestGoodIdentity||!p.role||EVIL.has(c.roles[i].team)||root.ClockInfo.claimAllowed(c.roles[i],p.role,state.roles)||p.claimsAreCurrent&&firstNightMutable.has(c.roles[i].id)).filter(i=>skillEnabled||!config.honestGoodIdentity||EVIL.has(c.roles[i].team)||state.phases.every(h=>{const claim=config.carryForwardClaims===false?p.phaseClaims?.[h.id]:root.ClockInfo.claimAt(state,p,h.id);return root.ClockInfo.claimAllowed(c.roles[i],claim,state.roles);})).sort((a,b)=>(c.roles[a].id===p.role?-1:0)-(c.roles[b].id===p.role?-1:0)));
    const constraintPlan=skillEnabled&&config.constraintSearch!==false&&root.ClockCausal?root.ClockCausal.compile(state):null;
    const allocations=[];let collecting=!!constraintPlan,processing=false,allocationExhausted=null,processedAllocations=0;
    const propagation=constraintPlan?root.ClockCausal.propagator(state,c.roles,config,constraintPlan,(r,a)=>evaluate(r,a,c),policy.ranges,()=>Date.now()<taskDeadline):null;
    const inputConflicts=[];
    for(const [type,[minimum]] of Object.entries(policy.ranges)){
      const possible=domains.flatMap((xs,p)=>xs.some(i=>c.roles[i].team===type)?[p+1]:[]);
      if(possible.length<minimum){const message=`初始${type}至少需要${minimum}名，但按已确认身份和当前自称规则，${possible.length?'只有'+possible.map(p=>p+'号').join('、')+'可能属于该类型':'没有玩家能属于该类型'}（最多${possible.length}名）。`+(type==='外来者'?'若人数未知，可在“昼夜公共记录 → 初始外来者数量”选择“按实际在场角色自动应用配置修正”；若人数已知，请核对人数和身份声明。':'请核对初始人数与玩家身份声明。');inputConflicts.push({type:'initial-type-capacity',roleType:type,minimum,maximum:possible.length,players:possible,message});}
    }
    warnings.unshift(...inputConflicts.map(x=>x.message));
    function visit(depth){
      if(stopped)return;
      if(!processing)nodes++;if(!processing&&nodes>maxNodes||Date.now()>=taskDeadline){stopped=true;return;}
      const nextVariable=depth<12&&propagation?propagation.propagate(assignment,domains,used,chosen,order):null;
      if(depth<12&&propagation&&!nextVariable){if(propagation.interrupted)stopped=true;return;}
      for(const fact of facts){if(fact.timeScope==='phase'||fact.kind==='state')continue;const value=evaluate(fact,assignment,c);if(value===false||(depth===12&&value!==true))return;}
      const s=score(assignment,skillEnabled?{...c,ignoreTemporal:true,ignoreAllReports:dynamic}:c);
      const threshold=results.length>=limit?results.at(-1).errors:Infinity;
      // Each already-false reporter contributes once; partial unknown predicates never count as false.
      if(s.cost>threshold)return;
      if(depth===12){
        if(!Object.entries(policy.ranges).every(([t,[min,max]])=>chosen[t]>=min&&chosen[t]<=max)||!policy.accept(assignment))return;
        if(collecting){allocations.push({values:assignment.slice(),priority:root.ClockCausal.initialRank(constraintPlan,state,assignment.map(i=>c.roles[i]),r=>evaluate(r,assignment,c),config),order:allocations.length});return;}
        const assignmentKey=assignment.join(',');if(!processStates.has(assignmentKey))leaves++;unresolved=Math.max(unresolved,s.unknown.size);
        const terminal=root.ClockEndgame?.assess(state,assignment.map(i=>c.roles[i]),config)||{caveats:[]};
        if(terminal.impossible){terminalRejected++;return;}
        let detail=score(assignment,c,true),processStatus='not-run',processReasons=[],witness=null;
        let alternatives=[],whiteboardNotes=[];
        if(skillEnabled){
          let best=null;const paths=new Map();
          const selectedRoles=assignment.map(i=>c.roles[i]);
          const skillConfig={...preparedSkillConfig,maxSkillNodes:skillCap,factValue:(r,runtime)=>evaluate(r,assignment,{...c,runtime}),...(config.diverseSearch===false?{}:{directionEpoch:()=>verifiedDirections.size,directionPenalty:world=>verifiedDirections.has(directionKey(world))?1:0})};
          const accept=runtime=>{
            if(firstResultMs===null){firstResultMs=Date.now()-start;notify({nodes,leaves,elapsed:firstResultMs,firstResultMs});}
            const candidate=score(assignment,{...c,runtime},true);
            const world=runtime.world;
            verifiedDirections.add(directionKey(world));
            const key=JSON.stringify(world.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses)));
            const item={detail:candidate,witness:{actions:world.actions,events:world.events,marks:world.markWitness||[],registrations:world.registrationWitness,observations:world.observations,observationTimes:world.observationTimes,informationSources:world.informationSources||{},activityBindings:world.activityBindings||{},changes:world.changes,mathDetails:world.mathDetails||[],abnormalEvents:world.abnormalEvents||[]},phaseIdentities:world.phaseIdentities.map(h=>({phase:h.phase,roles:h.roles,alignments:h.alignments,statuses:h.statuses})),roles:world.roles.map(r=>r.id)};
            const prev=paths.get(key);if(!prev||candidate.cost<prev.detail.cost||candidate.cost===prev.detail.cost&&candidate.unknown.size<prev.detail.unknown.size)paths.set(key,item);
            if(!best||candidate.cost<best.detail.cost||candidate.cost===best.detail.cost&&candidate.unknown.size<best.detail.unknown.size)best=item;
          };
          const continuation=continuations.get(assignmentKey);continuations.delete(assignmentKey);
          let verified=continuation?(resumedSlices++,continuation.resume(skillConfig,accept,()=>Date.now()<taskDeadline)):root.ClockSkills.search(state,selectedRoles,skillConfig,accept,()=>Date.now()<taskDeadline);
          // A verified identity can still have unseen FINAL directions in its
          // frontier. Give those a bounded turn before returning to identity
          // enumeration; never spend an unbounded full search on one family.
          const priorDirections=verifiedDirections.size;
          for(let burst=0;best&&verified.resume&&verified.unseenFrontier&&burst<3&&Date.now()<taskDeadline;burst++){
            resumedSlices++;
            const next=verified.resume({...skillConfig,maxSkillNodes:Math.min(skillCap,2000)},accept,()=>Date.now()<taskDeadline);
            verified={...next,nodes:verified.nodes+next.nodes,found:verified.found+next.found,optimizationStats:Object.fromEntries(Object.keys(optimizationStats).map(k=>[k,k==='statusCacheBytes'?Math.max(verified.optimizationStats?.[k]||0,next.optimizationStats?.[k]||0):(verified.optimizationStats?.[k]||0)+(next.optimizationStats?.[k]||0)]))};
            if(verifiedDirections.size>priorDirections)break;
          }
          // Bound retained heaps. Eviction only loses an optimization: that
          // identity remains pending and may be restarted, never ruled out.
          if(config.resumeSearch!==false&&verified.resume&&verified.frontierSize<=1500){
            while(continuations.size>=Math.max(1,config.retainedContinuations||8)||[...continuations.values()].reduce((n,x)=>n+x.size,0)+verified.frontierSize>6000){const victim=[...continuations.keys()].find(k=>!processStates.get(k)?.hasBest)||continuations.keys().next().value;continuations.delete(victim);if(config.taskSession)evictedContinuations.push(victim);}
            continuations.set(assignmentKey,{resume:verified.resume,size:verified.frontierSize});
          }
          for(const name of Object.keys(optimizationStats))optimizationStats[name]=name==='statusCacheBytes'?Math.max(optimizationStats[name],verified.optimizationStats?.[name]||0):optimizationStats[name]+(verified.optimizationStats?.[name]||0);
          whiteboardNotes=verified.whiteboardNotes||[];skillNodes+=verified.nodes||0;processStatus=verified.status;processReasons=verified.reasons||[];
          processStates.set(assignmentKey,{assignment:assignment.slice(),processStatus:verified.status,processReasons,whiteboardNotes,deepestPhase:verified.deepestPhase||0,hasBest:!!best||!!processStates.get(assignmentKey)?.hasBest});
          if(verified.status==='limited')pendingAssignments.set(assignmentKey,assignment.slice());else pendingAssignments.delete(assignmentKey);
          if(verified.status==='impossible'){skillRejected++;return;}
          if(verified.status==='limited')stopped=Date.now()>=taskDeadline;
          if(best){detail=best.detail;witness=best.witness;alternatives=[...paths.values()];}
          if(!best)return;
        }
        for(const item of alternatives.length?alternatives:[{detail,witness}]){
          const d=item.detail;
          const row={roles:item.roles||assignment.map(i=>c.roles[i].id),initialRoles:assignment.map(i=>c.roles[i].id),phaseIdentities:item.phaseIdentities||[],currentIdentityKnown:!!item.phaseIdentities,projectionKind:item.phaseIdentities?'verified':'initial',unmodeledBranch:false,whiteboardNotes,errors:d.cost,modeledErrors:d.cost,unchecked:d.unknown.size,processStatus,processReasons,witness:item.witness,errorPlayers:d.errorPlayers,claimErrorPlayers:d.claimErrorPlayers,informationErrorPlayers:d.informationErrorPlayers,wrongRecords:d.wrongRecords,uncheckedRecords:d.uncheckedRecords};
          const key=resultKey(row),previous=results.findIndex(x=>resultKey(x)===key);
          if(previous<0)results.push(row);else if(row.errors<results[previous].errors||row.errors===results[previous].errors&&row.unchecked<=results[previous].unchecked)results[previous]=row;
          if(firstResultMs===null)firstResultMs=Date.now()-start;
          if(notify.candidate&&(previous<0||results[previous]===row))notify.candidate(row);
        }
        results.sort((a,b)=>a.errors-b.errors||a.roles.join('|').localeCompare(b.roles.join('|')));if(results.length>limit)results.length=limit;return;
      }
      const player=nextVariable?nextVariable.player:order[depth];
      for(const index of nextVariable?nextVariable.values:domains[player]){
        const r=c.roles[index];if(used.has(index)||chosen[r.team]>=policy.ranges[r.team][1])continue;
        assignment[player]=index;used.add(index);chosen[r.team]++;
        visit(depth+1);chosen[r.team]--;used.delete(index);assignment[player]=undefined;if(stopped)break;
      }
      if(nodes%2000===0)notify({nodes,leaves,elapsed:Date.now()-start});
    }
    function createTaskSession(){
      const enumDomains=domains.map((xs,p)=>xs.slice().sort((a,b)=>{const rank=r=>c.roles[r].id===state.players[p].role?0:EVIL.has(c.roles[r].team)?1:2;return rank(a)-rank(b);}));
      const initialFacts=facts.filter(f=>f.timeScope!=='phase'&&f.kind!=='state');
      let enumDone=!!inputConflicts.length,enumCount=0,enumCursor=0,enumRounds=0,enumWorkUnits=0,legacyCount=0,balancedCount=0,legacyMember=null,enumTurn=0;
      const published=new Map(),members=[];
      const leafPriority=values=>constraintPlan?root.ClockCausal.initialRank(constraintPlan,state,values.map(i=>c.roles[i]),r=>evaluate(r,values,c),config):0;
      const alternatePriority=values=>values.reduce((sum,r,p)=>sum+(config.honestGoodIdentity&&state.players[p].role&&!EVIL.has(c.roles[r].team)&&!root.ClockInfo.claimAllowed(c.roles[r],state.players[p].role,state.roles)?16:0),0);
      function* enumerateSeed(seed,preferredDomains=enumDomains,source='balanced'){
        let partitionOrder=0,work=0;const quantum=Math.max(1,Math.floor(Number(config.enumerationQuantum)||16));
        const a=Array(12),u=new Set(),ch={'镇民':0,'外来者':0,'爪牙':0,'恶魔':0};
        for(const [p,r] of seed){if(u.has(r))return;a[p]=r;u.add(r);ch[c.roles[r].team]++;}
        function* descend(){
          if(work>=quantum){work=0;yield {type:'quantum'};}work++;nodes++;
          if(Object.entries(policy.ranges).some(([type,[,max]])=>ch[type]>max))return;
          if(nodes%maxNodes===0){enumRounds++;yield {type:'pause'};}
          while(Date.now()>=taskDeadline)yield {type:'pause'};
          let nextVariable;
          if(u.size<12){
            if(propagation){for(;;){nextVariable=propagation.propagate(a,preferredDomains,u,ch,order);if(!propagation.interrupted)break;yield {type:'pause'};}if(!nextVariable)return;}
          }
          for(const fact of initialFacts){const value=evaluate(fact,a,c);if(value===false||u.size===12&&value!==true)return;}
          const sc=score(a,skillEnabled?{...c,ignoreTemporal:true,ignoreAllReports:dynamic}:c);
          if(results.length>=limit&&sc.cost>results.at(-1).errors)return;
          if(u.size===12){if(!Object.entries(policy.ranges).every(([t,[min,max]])=>ch[t]>=min&&ch[t]<=max)||!policy.accept(a))return;enumCount++;work=0;yield {type:'identity',values:a.slice(),priority:leafPriority(a),alternatePriority:alternatePriority(a),partitionOrder:++partitionOrder,order:enumCount,source,sourceOrder:source==='legacy'?++legacyCount:++balancedCount};return;}
          const player=nextVariable?nextVariable.player:order.find(p=>a[p]===undefined);
          for(const r of nextVariable?nextVariable.values:preferredDomains[player]){if(u.has(r)||ch[c.roles[r].team]>=policy.ranges[c.roles[r].team][1])continue;a[player]=r;u.add(r);ch[c.roles[r].team]++;yield* descend();a[player]=undefined;u.delete(r);ch[c.roles[r].team]--;}
        }
        yield* descend();
      }
      // Partition by informative, genuinely uncertain variables, then rotate
      // their exact generators. The partitions are disjoint and exhaustive.
      if(!enumDone&&!config.processOnly){
        const possible=enumDomains.map((xs,p)=>xs.filter(r=>{const a=Array(12);a[p]=r;return initialFacts.every(f=>evaluate(f,a,c)!==false);}));
        const maxDomain=Math.max(...possible.map(xs=>xs.length)),anchors=state.players.map((_,p)=>p).filter(p=>possible[p].length>1&&possible[p].length>=maxDomain/2).sort((a,b)=>{
          const w=p=>state.records.filter(r=>r.player===p+1||r.targets?.includes(p+1)||r.guesses?.some(g=>g.player===p+1)).length;
          return w(b)-w(a)||order.indexOf(a)-order.indexOf(b);
        }).slice(0,config.enumerationFairness===false?0:2);
        if(!anchors.length)members.push(enumerateSeed([]));else{
          const seed=(i,items)=>{if(i===anchors.length){members.push(enumerateSeed(items));return;}for(const r of possible[anchors[i]])if(!items.some(x=>x[1]===r))seed(i+1,[...items,[anchors[i],r]]);};seed(0,[]);
        }
      }
      if(!enumDone&&!config.processOnly&&config.enumerationFairness!==false)legacyMember=enumerateSeed([],domains,'legacy');
      return {
        roles:c.roles,counts,limit,inputConflicts,warnings,
        addDirections(keys){for(const key of keys||[])verifiedDirections.add(key);},
        pull({nodeBudget=maxNodes,batchSize=256,ms=25,strategy='mixed',workBudget=Infinity}={}){
          taskDeadline=Date.now()+Math.max(1,ms);const begin=nodes,beginWork=enumWorkUnits,items=[];
          while((members.length||legacyMember)&&items.length<batchSize&&nodes-begin<nodeBudget&&enumWorkUnits-beginWork<workBudget&&Date.now()<taskDeadline){
            const useLegacy=legacyMember&&(strategy==='legacy'||strategy!=='balanced'&&enumTurn%2===0);
            if(useLegacy){const item=legacyMember.next();if(item.done){legacyMember=null;members.length=0;enumDone=true;break;}if(item.value.type==='identity'){items.push(item.value);enumWorkUnits++;enumTurn++;}if(item.value.type==='pause')break;if(item.value.type==='quantum'){enumWorkUnits++;enumTurn++;}continue;}
            if(!members.length){legacyMember=null;enumDone=true;break;}
            if(enumCursor>=members.length)enumCursor=0;const item=members[enumCursor].next();
            if(item.done){members.splice(enumCursor,1);enumTurn++;continue;}if(item.value.type==='pause')break;if(item.value.type==='quantum'){enumWorkUnits++;enumCursor=(enumCursor+1)%members.length;enumTurn++;}
            if(item.value.type==='identity'){items.push(item.value);enumWorkUnits++;enumCursor=(enumCursor+1)%members.length;enumTurn++;}
          }
          enumDone=enumDone||members.length===0&&!legacyMember;return {items,done:enumDone,nodes,generated:enumCount,rounds:enumRounds,cache:propagation?.exportCache()};
        },
        process(values,{ms=200,cap=firstSkillCap}={}){
          taskDeadline=Date.now()+Math.max(1,ms);collecting=false;processing=true;stopped=false;skillCap=cap;
          const wasResume=continuations.has(values.join(',')),beforeResumed=resumedSlices,beforeTerminal=terminalRejected,beforeNodes=skillNodes,beforeLeaves=leaves,beforeStats={...optimizationStats},key=values.join(',');
          assignment.splice(0,12,...values);for(const type of Object.keys(chosen))chosen[type]=0;for(const r of values)chosen[c.roles[r].team]++;
          visit(12);if(leaves>beforeLeaves)processedAllocations++;
          const info=processStates.get(key),rows=[];
          for(const row of results){const k=resultKey(row),stamp=row.errors+':'+row.unchecked;if(published.get(k)!==stamp){published.set(k,stamp);rows.push(row);}}
          return {rows,evicted:evictedContinuations.splice(0),terminalRejected:terminalRejected-beforeTerminal,directions:[...verifiedDirections],resumed:wasResume,resumeCount:resumedSlices-beforeResumed,status:info?.processStatus||'filtered',hasBest:!!info?.hasBest,hasResume:continuations.has(key),deepestPhase:info?.deepestPhase??0,frontier:continuations.get(key)?.size||0,nodes:skillNodes-beforeNodes,stats:Object.fromEntries(Object.keys(optimizationStats).map(k=>[k,k==='statusCacheBytes'?optimizationStats[k]:optimizationStats[k]-beforeStats[k]]))};
        },
        snapshot(){identityExhausted=enumDone&&processedAllocations>=enumCount;stopped=!identityExhausted;return buildResult();},
        get enumeration(){return {done:enumDone,nodes,generated:enumCount,rounds:enumRounds,workUnits:enumWorkUnits,partitions:members.length};}
      };
    }

    if(config.taskSession)return createTaskSession();
    if(!inputConflicts.length)visit(0);
    if(collecting){
      allocationExhausted=!stopped;collecting=false;processing=true;stopped=Date.now()>=taskDeadline;
      allocations.sort((a,b)=>a.priority-b.priority||a.order-b.order);
      for(const item of allocations){
        if(stopped)break;
        assignment.splice(0,12,...item.values);for(const type of Object.keys(chosen))chosen[type]=0;
        for(const value of item.values)chosen[c.roles[value].team]++;
        visit(12);processedAllocations++;
        // Reuse exact retained heaps during the first pass, rather than waiting
        // for every initial allocation. All unvisited allocations remain queued.
        if(config.revisitContinuations!==false&&!stopped&&processedAllocations%64===0){
          const candidate=[...continuations.keys()].find(k=>processStates.get(k)?.hasBest);
          if(candidate){const values=pendingAssignments.get(candidate);if(values){assignment.splice(0,12,...values);for(const type of Object.keys(chosen))chosen[type]=0;for(const value of values)chosen[c.roles[value].team]++;visit(12);}}
        }
      }
    }
    identityExhausted=allocationExhausted===null?!stopped:allocationExhausted&&processedAllocations===allocations.length;
    // Explore many identities before allowing an early expensive process to use
    // the entire budget. Retry limited identities with the full node allowance;
    // every emitted candidate still comes from a fully checked matching path.
    while(!stopped&&pendingAssignments.size){
      skillCap=fullSkillCap;
      let progressed=false;
      for(const [key,values] of [...pendingAssignments]){
        if(fullAttempts.has(key)&&!continuations.has(key))continue;
        if(Date.now()>=taskDeadline){stopped=true;break;}
        fullAttempts.add(key);progressed=true;
        assignment.splice(0,12,...values);for(const type of Object.keys(chosen))chosen[type]=0;
        for(const value of values)chosen[c.roles[value].team]++;
        visit(12);if(stopped)break;
      }
      if(!progressed)break;
    }
    return buildResult();
    function buildResult(){
    deferredResults.length=0;processIncomplete=pendingAssignments.size>0;
    skillUnverified=[...processStates.values()].filter(x=>x.processStatus==='unsupported'||x.processStatus==='limited'&&!x.hasBest).length;
    for(const info of processStates.values())if(!info.hasBest&&['limited','unsupported'].includes(info.processStatus)&&deferredResults.length<limit)deferredResults.push({initialRoles:info.assignment.map(i=>c.roles[i].id),processStatus:info.processStatus,processReasons:info.processReasons,whiteboardNotes:info.whiteboardNotes});
    for(const row of results){const info=processStates.get(row.initialRoles.map(id=>c.roles.findIndex(r=>r.id===id)).join(','));if(info)row.processStatus=info.processStatus;}
    if(processIncomplete)warnings.push('复杂身份采用分轮搜索：先检查更多身份，再逐步深入未完成的过程。已有结果均有匹配过程；未完成部分不能当作无解，也不能保证当前排名是全局最优。');
    if(skillEnabled){warnings.push('本次模型：未实现能力效果按白板处理；已实现的技能、信息逻辑、客观事实和基础终局照常约束。排名按同一条匹配过程中的实际不符人数。若真实对局用到了被忽略的能力，本模型可能无解。');if(config.honestGoodInfo)warnings.push('本次前提：善良玩家如实报告技能所得信息。醉毒时仍允许真、假信息；未假定自己的能力正常。');if(skillUnverified)warnings.push('部分已实现规则的计算尚未完成；未得到匹配过程的身份组合单列为待核验，不参与错误人数排名。');}
    if(unresolved)warnings.push('部分信息尚未完整验证，未作确定错误判定。');
    return {learnedInitialCache:propagation?.exportCache(),results,deferredResults,inputConflicts,optimizationStats,constraintStats:propagation?.stats,resumedSlices,directionGroups:verifiedDirections.size,searchMethod:constraintPlan?'causal-constraints':'legacy',firstResultMs,nodes,leaves,elapsed:Date.now()-start,identityExhausted,exhausted:!stopped&&!processIncomplete&&skillUnverified===0,skillNodes,skillRejected,terminalRejected,skillUnverified,scope:skillEnabled?'basic-skill-search':'identity-filter',warnings:[...new Set(warnings)],counts,factCount:facts.length};
  }
  }
  function createSession(state,config={},notify=()=>{}){return solveLegacy(state,{...config,retainedContinuations:config.retainedContinuations??16,taskSession:true},notify);}
  function solve(state,config={},notify=()=>{}){if(!root.ClockSearchDriver&&typeof module!=='undefined')require('./search-driver.js');if(config.resumableEnumeration===false||!root.ClockSearchDriver)return solveLegacy(state,config,notify);return root.ClockSearchDriver.solve(state,config,notify);}
  root.ClockSolver={solve,solveLegacy,createSession,evaluate,context,score,intervalCount};
  if(typeof module!=='undefined')module.exports=root.ClockSolver;
})(globalThis);

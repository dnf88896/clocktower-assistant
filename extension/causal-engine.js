(function(root){
  'use strict';
 if(typeof module!=='undefined'&&!globalThis.ClockInfo)require('./information.js');
  const predicates=new Set(['seatRelation','seatPairCount','outsiderBaseline','alignment','identity','candidate','roleType','presence','alignmentRelation','distance','guessCount','state','infoPair']);
  const mutations=new Set(['首次死亡改为假死','改变角色','交换角色','交换角色和阵营','改变阵营','交换阵营','改变角色类型','获得指定角色的能力','失去额外能力']);
  const modifiers=new Set(['解除引用绑定状态','中毒','醉酒','解除中毒','解除醉酒','必定获得错误信息','必定获得正确信息','被识别为指定角色／阵营']);
  const stableEffects=new Set(['按死亡来源保护','记录选择','跳过主动行动','死亡','复活','不会死亡','保护免受恶魔伤害','死亡延迟至黎明','无视保护死亡','限制当晚死亡来源','取消本次死亡','保留能力','阻止善良阵营获胜','阻止邪恶阵营获胜','使邪恶阵营获胜','使目标阵营落败','替代本夜死亡结算','可能会死亡']);
  function dependencies(r,n=12){
    const ds=new Set(root.ClockInfo.relevant(r,n));
    if(r.player!==null)ds.add(r.player-1);
    if(r.ifCondition)ds.add(r.ifCondition.player-1);
    return [...ds].filter(p=>p>=0&&p<n);
  }
  function compile(state){
    const rules=state.roles.flatMap(role=>root.ClockRules.compile(role,state.roles).allRules.map(rule=>({role,rule,steps:root.ClockRules.steps(rule)})));
    const observations=state.records.filter(r=>!(state.roles.some(x=>x.ability.informationMarks?.length)&&root.ClockInfo.usesAbilityMarks(r))&&predicates.has(r.kind)&&!r.choiceLink&&!r.ruleId);
    return {rules,observations,dependencies,
      // Optimistic capability set. It deliberately includes borrowed/created
      // abilities and disregards source health, target restrictions and limits.
      // An available cause is NOT proof it actually happened.
      capabilities:new Set(rules.flatMap(x=>x.steps.map(s=>s.effect))),
      readSets:observations.map(r=>({id:r.id,players:dependencies(r),phase:r.phase})),
      hasDynamic:rules.some(x=>x.steps.some(s=>mutations.has(s.effect))),
      hasModifiers:rules.some(x=>x.steps.some(s=>modifiers.has(s.effect))),
      // A future executable word is unsafe for static propagation until its
      // dependency semantics have explicitly been classified.
      hasOpaque:rules.some(x=>x.steps.some(s=>!mutations.has(s.effect)&&!modifiers.has(s.effect)&&!stableEffects.has(s.effect)))
    };
  }
  function obligations(plan,world,phase,statuses,runtime,evaluate,config){
    const result=[];
    for(const r of plan.observations){
      if(r.phase!==phase||world.observations[r.id]||statuses[r.player-1].alignment!=='善良'||statuses[r.player-1].informationUnrestricted||config.honestGoodInfo===false)continue;
      // This is a speculative ordering score. The observation is attached to
      // this provisional state only; no report or actual timeline is changed.
      const frame={...world,observations:{...world.observations,[r.id]:statuses}};
      const rt=runtime(frame,true),status=statuses[r.player-1];
      if(root.ClockInfo.allowed(r,status,x=>evaluate(x,rt))===false)
        result.push({id:r.id,player:r.player,phase,needs:['命题改变','阵营改变','有效信息影响'],dependencies:dependencies(r)});
    }
    return result;
  }
  function rank(plan,world,phase,statuses,runtime,evaluate,config){
    let cost=obligations(plan,world,phase,statuses,runtime,evaluate,config).length*8;
    if(config.honestGoodIdentity!==false)for(const p of world.state.players){
      const claim=root.ClockInfo.claimAt(world.state,p,phase);
      if(claim&&statuses[p.id-1].alignment==='善良'&&!root.ClockInfo.claimAllowed(world.state.roles.find(r=>r.id===statuses[p.id-1].roleId),claim,world.state.roles))cost+=12;
    }
    const demons=statuses.filter(s=>(s.actualAlive??s.alive)&&s.team==='恶魔').length;
    if(!demons)cost+=16;
    // Night-end uniqueness is a final constraint, not an immediate ban on
    // creating a second Demon. Prefer trials requiring fewer later deaths.
    if(demons>1)cost+=(demons-1)*20;
    return cost;
  }
  function initialRank(plan,state,roles,evaluate,config){
    // Speculative queue priority, never a constraint. Genuine first-night
    // changes, intoxication and later creation of an absent ability remain
    // legal and are verified by the chronological engine.
    const evil=r=>['爪牙','恶魔'].includes(r.team),first=state.phases[0]?.id;
    let cost=config.honestGoodIdentity===false?0:roles.reduce((n,r,i)=>n+(!evil(r)&&state.players[i].role&&!root.ClockInfo.claimAllowed(r,state.players[i].role,state.roles)?16:0),0);
    if(config.honestGoodInfo!==false)for(const r of state.records.filter(r=>r.phase===first&&!evil(roles[r.player-1])&&!root.ClockInfo.informationUnrestricted(roles[r.player-1]))){
      if(r.kind!=='abnormalCount'){if(evaluate(r)===false)cost+=8;continue;}
      if(r.resultNumber<=0)continue;
      const possible=roles.some((role,p)=>plan.rules.some(({role:owner,rule,steps})=>owner.id===role.id&&['持续生效','首夜','每晚','你的首个夜晚','每个黎明'].includes(rule.frequency)&&!(!plan.rules.some(x=>x.steps.some(s=>s.effect==='复活'))&&rule.maxUses===1&&state.records.some(x=>x.kind==='selection'&&x.actor===p+1&&x.player===p+1&&x.ruleId===rule.id&&x.abilityRoleId===role.id&&x.phase!==first&&x.value==='选择过所选角色'))&&steps.some(s=>modifiers.has(s.effect))));
      if(!possible)cost+=20;
    }
    const extra=(state.publicLog?.phases||[]).some(r=>state.phases.find(p=>p.id===r.phase)?.type==='day'&&r.deathMode==='names'&&r.deaths.some(p=>p!==r.executed));
    if(extra&&!plan.rules.some(({role,rule,steps})=>roles.some(r=>r.id===role.id)&&steps.some(s=>s.effect==='可能会死亡'||!['每晚','每晚（首夜除外）','首夜','你的首个夜晚'].includes(rule.frequency)&&['死亡','无视保护死亡','死亡延迟至黎明'].includes(s.effect))))cost+=40;
    return cost;
  }
  function propagator(state,roles,config,plan,evaluate,ranges,budget=()=>true){
    const stats={domainRemoved:0,capacityRejected:0,conflictHits:0,conflictsLearned:0,conflictsRestored:0};
    const stable=r=>predicates.has(r.kind)&&!root.ClockInfo.hasReference(r)&&r.kind!=='state'&&(r.kind!=='infoPair'||root.ClockInfo.members(r).every(stable));
    // Static report propagation is allowed only when the compiled vocabulary
    // cannot change its truth/credibility. Otherwise leave the disjunction
    // (truth, evil, real modifier) to chronological causal search.
    const staticReports=!plan.hasDynamic&&!plan.hasModifiers&&!plan.hasOpaque&&!(config.events||[]).length&&config.honestGoodInfo!==false;
    const constraints=[...(state.facts||[]).filter(r=>r.timeScope!=='phase'&&r.kind!=='state').map(record=>({record,report:false})),...(staticReports?plan.observations.filter(stable).map(record=>({record,report:true})):[])];
    const cache=new Map(),buckets=new Map(),proofs=[];let impossible=false;
    const semanticConfig=Object.fromEntries(Object.entries(config).filter(([key,value])=>!['maxMs','maxNodes','maxSkillNodes','limit','learnedInitialCache'].includes(key)&&typeof value!=='function'));
    const signature=JSON.stringify([state.roles,state.selectionReports,state.possibleSelectionRoles,state.abilityStatements,state.informationRoles,state.informationMarks,state.players,state.phases,state.publicLog,semanticConfig]),sources=constraints.map(x=>JSON.stringify([x.report,x.record])),inputs=[...(state.records||[]),...(state.facts||[])].map(x=>JSON.stringify(x)),prior=config.learnedInitialCache;
    function remember(literals,source){const key=JSON.stringify(literals);if(cache.has(key)||cache.size>=20000)return false;cache.set(key,literals);proofs.push({literals,source});if(!literals.length)impossible=true;else{const anchor=literals[0].join(':'),bucket=buckets.get(anchor)||[];bucket.push(literals);buckets.set(anchor,bucket);}return true;}
    // Restore only complete proofs under identical semantics, with every old
    // constraint still present verbatim. Additions are allowed; edits reset.
    if(config.reuseInitialConflicts!==false&&prior?.signature===signature&&Array.isArray(prior.inputs)&&prior.inputs.every(x=>inputs.includes(x))&&Array.isArray(prior.sources)&&prior.sources.every(x=>sources.includes(x)))for(const proof of (prior.proofs||[]).slice(0,20000)){
      if(sources.includes(proof.source)&&Array.isArray(proof.literals)&&proof.literals.every(x=>Array.isArray(x)&&x.length===2&&Number.isInteger(x[0])&&x[0]>=0&&x[0]<12&&Number.isInteger(x[1])&&x[1]>=0&&x[1]<roles.length)&&remember(proof.literals,proof.source))stats.conflictsRestored++;
    }
    function cached(assignment){
      if(impossible){stats.conflictHits++;return true;}
      for(let p=0;p<assignment.length;p++)if(assignment[p]!==undefined){
        for(const literals of buckets.get(p+':'+assignment[p])||[])if(literals.every(([v,r])=>assignment[v]===r)){stats.conflictHits++;return true;}
      }
      return false;
    }
    function learn(record,assignment){
      const literals=dependencies(record).filter(p=>assignment[p]!==undefined).map(p=>[p,assignment[p]]),source=sources[constraints.findIndex(x=>x.record===record)];
      if(remember(literals,source))stats.conflictsLearned++;
    }

    function consistent(assignment){
      if(cached(assignment))return false;
      for(const {record,report} of constraints){
        if(report){const source=assignment[record.player-1];if(source===undefined||['爪牙','恶魔'].includes(roles[source].team)||root.ClockInfo.informationUnrestricted(roles[source]))continue;}
        if(evaluate(record,assignment)===false){learn(record,assignment);return false;}
      }
      return true;
    }
    let interrupted=false;
    function propagate(assignment,domains,used,chosen,order){
      interrupted=false;
      if(!budget()){interrupted=true;return null;}
      if(!consistent(assignment))return null;
      const pending=[];
      for(const player of order){
        if(assignment[player]!==undefined)continue;
        const values=[];
        for(const role of domains[player]){
          if(!budget()){interrupted=true;return null;}
          if(used.has(role)||chosen[roles[role].team]>=ranges[roles[role].team][1])continue;
          assignment[player]=role;let ok;try{ok=consistent(assignment);}finally{assignment[player]=undefined;}
          if(ok)values.push(role);else stats.domainRemoved++;
        }
        if(!values.length)return null;pending.push({player,values});
      }
      for(const [team,[min]] of Object.entries(ranges))if(chosen[team]+pending.filter(p=>p.values.some(r=>roles[r].team===team)).length<min){stats.capacityRejected++;return null;}
      // Optimistic all-different support. Type capacities remain independently
      // checked; ignoring them here can retain extra possibilities, never prune
      // a valid matching.
      const matched=new Map();
      function augment(i,seen){for(const role of pending[i].values){if(seen.has(role))continue;seen.add(role);if(!matched.has(role)||augment(matched.get(role),seen)){matched.set(role,i);return true;}}return false;}
      for(let i=0;i<pending.length;i++)if(!augment(i,new Set())){stats.capacityRejected++;return null;}
      pending.sort((a,b)=>a.values.length-b.values.length||order.indexOf(a.player)-order.indexOf(b.player));
      return pending[0]||{player:null,values:[]};
    }
    return {exportCache:()=>({signature,sources,inputs,proofs}),consistent,propagate,stats,get interrupted(){return interrupted;},constraintCount:constraints.length,staticReports};
  }
  // Necessary conditions only. This optional projection is deliberately
  // limited to invariant identities with a history-dependent target count.
  // It never creates a game event or certifies a candidate.
  function necessaryNightResources(state,config,m){
    const {p,roles,profiles,frames,predicate}=m,N=12,and=xs=>p.and(xs),or=xs=>p.or(xs),not=x=>p.not(x),steps=q=>root.ClockRules.steps(q);
    const rules=profiles.flatMap((pr,r)=>pr.allRules.map(q=>({r,q}))),fatal=s=>['死亡','无视保护死亡','死亡延迟至黎明','可能会死亡'].includes(s.effect);
    if(config.necessaryNightResources===false||profiles.some(pr=>new Set(pr.allRules.map(q=>q.id)).size!==pr.allRules.length)||!rules.some(x=>x.q.quantityWhenLastCount)||rules.some(x=>steps(x.q).some(s=>['首次死亡改为假死','改变角色','改变角色类型','交换角色','交换角色和阵营','改变阵营','交换阵营','获得指定角色的能力','保留能力','替代本夜死亡结算'].includes(s.effect))))return {enabled:false};
    const logs=state.publicLog?.phases||[],logAt=i=>logs.find(x=>x.phase===state.phases[i]?.id),roleAt=(b,r)=>frames[0].roles[b][r],evil=b=>frames[0].evil[b],canRevive=ri=>rules.some(({q})=>steps(q).some(st=>st.effect==='复活'&&(st.targetRef!=='所选玩家'||!['目标为镇民','目标为外来者','目标为爪牙'].includes(q.condition)||q.condition.slice(3)===roles[ri].team))),pastDead=(b,pi)=>state.phases.slice(0,pi).some((_,i)=>logAt(i)?.deathMode==='names'&&logAt(i).deaths.includes(b+1));
    const present=(b,r,pi,q)=>and([roleAt(b,r),!pastDead(b,pi)||canRevive(r)||['仅死亡','存活或死亡'].includes(q.actionLife)||profiles[r].triggers.includes(q)&&['死亡时','夜晚死亡时','被恶魔杀死时','得知自己死亡时','死亡后的当晚立即'].includes(q.frequency)?1:2]);
    const resources=Array.from({length:frames.length},()=>[]),usage=new Map();let clauses=0,states=0;
    // Night death of an invariant Demon needs a possible true Demon revival
    // or a possible win blocker. Townsfolk-only revival is insufficient.
    for(let pi=0;pi<frames.length;pi++){
      const log=logAt(pi);if(state.phases[pi].type!=='night'||log?.deathMode!=='names'||!root.ClockEndgame.evidence(state,config).continuesAfter(pi))continue;
      for(const victim of log.deaths)for(let ri=0;ri<roles.length;ri++)if(roles[ri].team==='恶魔'){
        const escapes=[];
        for(const {r,q}of rules){
          if(steps(q).some(st=>st.effect==='复活'&&(st.targetRef!=='所选玩家'||!['目标为镇民','目标为外来者','目标为爪牙'].includes(q.condition))))escapes.push(or(Array.from({length:N},(_,b)=>roleAt(b,r))));
          if(!steps(q).some(st=>st.effect==='阻止善良阵营获胜'))continue;
          const executionOnly=q.condition==='死亡原因为处决'&&q.conditions?.some(c=>c.test==='事件玩家类型'&&c.value==='恶魔');
          if(executionOnly&&state.phases.slice(0,pi+1).every((h,j)=>h.type!=='day'||logAt(j)?.execution==='none'||logAt(j)?.execution==='executed'&&logAt(j).executed!==victim||logAt(j)?.execution==='executed'&&['survived','survivedAlive','deadBefore'].includes(logAt(j).outcome)))continue;
          escapes.push(or(Array.from({length:N},(_,b)=>roleAt(b,r))));
        }
        p.require(or([not(roleAt(victim-1,ri)),...escapes]));clauses++;
      }
    }
    function primaryMay(q,b,t,view){
      if(['其他玩家','存活的其他玩家','非旅行者的其他玩家'].includes(q.scope)&&b===t)return 2;
      if(q.scope==='自己'&&b!==t)return 2;
      if(q.scope==='善良玩家')return not(evil(t));if(q.scope==='邪恶玩家')return evil(t);
      return 1; // Alive, registration and spatial details remain exact-replay work.
    }
    function conditionMay(q,r,b,pi,view){
      if(['命题成立','命题不成立'].includes(q.condition)){
        let ip=pi;if(q.predicateTime==='前一个白天'){ip--;while(ip>=0&&state.phases[ip].type!=='day')ip--;}
        const st=(state.abilityStatements||[]).find(x=>x.player===b+1&&x.phase===state.phases[ip]?.id&&x.ruleId===q.id&&x.abilityRoleId===roles[r].id);if(!st)return 2;
        const truth=predicate({...st,player:null},frames[ip]);return truth===null?1:q.condition==='命题成立'?truth:not(truth);
      }
      if(q.condition==='前一个白天有指定类型死亡'){
        let ip=pi-1;while(ip>=0&&state.phases[ip].type!=='day')ip--;const log=logAt(ip);if(log?.deathMode!=='names')return 1;
        return or(log.deaths.flatMap(t=>roles.map((role,ri)=>role.team===q.conditionValue?roleAt(t-1,ri):2)));
      }
      return 1;
    }
    for(const {r,q}of rules){
      const killing=steps(q).filter(fatal);if(!killing.length)continue;
      const pr=profiles[r],trigger=pr.triggers.includes(q),bounded=q.maxUses??(['每局限一次','限次能力不刷新','继承使用记录'].includes(q.limit)?1:q.limit==='共两次'?2:null);
      for(let b=0;b<N;b++){
        let charged=2;const used=[];
        for(let pi=0;pi<frames.length;pi++){
          if(state.phases[pi].type!=='night')continue;const log=logAt(pi),victims=log?.deathMode==='names'?log.deaths:Array.from({length:N},(_,i)=>i+1),view=frames[pi];
          const night=trigger||['每晚','每个黎明','你的首个夜晚'].includes(q.frequency)||q.frequency==='每晚（首夜除外）'&&pi>0||q.frequency==='首夜'&&pi===0;
          const previousDay=pi>0&&state.phases[pi-1].type==='day',delayedDay=previousDay&&['每个白天','你的首个白天','白天结束时'].includes(q.frequency)&&killing.some(st=>st.effect==='可能会死亡'||st.effect==='死亡延迟至黎明'||['下一个夜晚','延迟至黎明','当晚','接下来的游戏时间','下个白天和夜晚','直到自身死亡','即使自身已死亡','持续指定阶段数','直到下次选择'].includes(st.duration));
          const persistent=trigger||killing.some(st=>st.effect==='可能会死亡'||st.duration==='下一个夜晚'&&!['每个白天','你的首个白天','白天结束时'].includes(q.frequency));
          if(!night&&!delayedDay&&!persistent)continue;
          // Multiple trigger opportunities are an upper bound of 12 distinct
          // deaths, never a fabricated one-use fact.
          const ownOnly=killing.every(st=>st.targetRef==='能力使用者（行动前）'||q.scope==='自己'&&st.targetRef==='所选玩家');
          let max=ownOnly?1:trigger&&bounded===null?12:q.quantityOp==='至少'?12:q.quantityWhenLastCount?Math.max(q.quantity,q.quantityWhenLastCount.quantity):q.quantity;
          if(killing.some(st=>st.targetRef==='使用者与所选玩家'))max=Math.min(12,max+1);
          if(killing.some(st=>st.targetRef==='持有所选角色的玩家'))max=12;
          max=Math.min(12,max*killing.length);
          let cause=or(victims.map(t=>ownOnly?(t===b+1?1:2):primaryMay(q,b,t-1,view)));
          if(q.condition==='死亡原因为处决'&&night&&!delayedDay&&!(trigger&&killing.some(st=>st.effect==='可能会死亡'||st.effect==='死亡延迟至黎明'||['下一个夜晚','延迟至黎明'].includes(st.duration))))cause=2;
          const records=state.records.filter(x=>x.player===b+1&&x.actor===b+1&&x.kind==='selection'&&x.phase===state.phases[delayedDay?pi-1:pi]?.id&&(!x.ruleId||x.ruleId===q.id)&&(!x.abilityRoleId||x.abilityRoleId===roles[r].id));
          const unique=pr.allRules.filter(x=>['你选择','你可以选择'].includes(x.choice)).length===1;
          const rec=persistent?null:records.find(x=>x.ruleId||unique),reliable=config.honestGoodInfo===false?2:and([not(evil(b)),not(m.informationUnrestricted(view.roles[b]))]);
          if(rec&&rec.value==='选择过所选每人'&&rec.targets.length===1&&rec.selectedRole&&q.quantity===1&&q.quantityOp==='恰好'&&!q.quantityWhenLastCount&&q.condition==='目标不是所选角色'){
            const ri=roles.findIndex(x=>x.id===rec.selectedRole);if(ri>=0)cause=and([cause,or([not(reliable),not(roleAt(rec.targets[0]-1,ri))])]);
          }
          if(rec&&rec.value==='选择过所选每人'&&rec.targets.length===1&&q.quantity===1&&q.quantityOp==='恰好'&&['目标为善良阵营','目标为邪恶阵营'].includes(q.condition))cause=and([cause,or([not(reliable),q.condition==='目标为善良阵营'?not(evil(rec.targets[0]-1)):evil(rec.targets[0]-1)])]);
          let eligible=and([present(b,r,pi,q),cause,conditionMay(q,r,b,pi,view)]);
          if(delayedDay)eligible=and([roleAt(b,r),cause,conditionMay(q,r,b,pi-1,frames[pi-1])]);
          if(persistent)eligible=and([roleAt(b,r),cause]);
          if(config.resourceFactsPruning===true&&q.actionLife==='仅死亡'){
            const through=delayedDay?pi-1:pi,earlier=state.phases.slice(0,through+1).map((_,j)=>logAt(j));
            if(earlier.every(log=>log?.deathMode==='names'||log?.deathMode==='count'&&log.deathCount===0)&&!earlier.some(log=>log?.deaths?.includes(b+1)))eligible=2;
          }
 // A dead daytime actor may queue a death.
          if(q.quantityWhenLastCount?.count===0&&q.quantityWhenLastCount.quantity===3&&q.quantityOp==='至多'&&q.quantity===1&&!trigger&&night&&steps(q).length===1&&killing[0].targetRef==='所选玩家'&&['死亡','无视保护死亡'].includes(killing[0].effect)&&killing[0].duration==='立即'){
            const zero=p.variable(['resource-zero',r,q.id,b,pi]),one=p.variable(['resource-one',r,q.id,b,pi]),three=p.variable(['resource-three',r,q.id,b,pi]),skip=p.variable(['resource-skip',r,q.id,b,pi]);p.one([zero,one,three,skip]);
            p.require(p.implies(or([zero,one,three]),present(b,r,pi,q)));p.require(p.implies(three,charged));p.require(p.implies(or([zero,one]),not(charged)));
            charged=or([zero,and([skip,charged])]);resources[pi].push(and([one,eligible]),...Array(3).fill(and([three,eligible])));states+=4;
          }else{
            const on=p.variable(['resource-action',r,q.id,b,pi]);p.require(p.implies(on,eligible));resources[pi].push(...Array(max).fill(on));used.push(on);states++;
          }
        }
        if(bounded!==null&&!rules.some(({q})=>steps(q).some(s=>s.effect==='复活'))&&!(config.events||[]).some(e=>e.effect==='复活')&&!trigger&&!steps(q).some(st=>st.effect==='可能会死亡'||st.duration==='下一个夜晚'&&!['每个白天','你的首个白天','白天结束时'].includes(q.frequency))&&used.length)p.require(p.count(used,'至多',bounded));
      }
    }
    for(let pi=0;pi<frames.length;pi++)for(const victim of config.resourceFactsPruning===true?logAt(pi)?.revivals||[]:[]){
      const causes=[];
      for(const {r,q}of rules)for(const st of steps(q).filter(s=>s.effect==='复活'))for(let b=0;b<N;b++){
        if(st.targetRef==='能力使用者（行动前）'&&b!==victim-1||st.targetRef==='所选玩家'&&q.scope==='自己'&&b!==victim-1)continue;
        let target=1;
        if(st.targetRef==='所选玩家'&&['目标为镇民','目标为外来者','目标为爪牙','目标为恶魔'].includes(q.condition))target=or(roles.map((role,ri)=>role.team===q.condition.slice(3)?roleAt(victim-1,ri):2));
        causes.push(and([roleAt(b,r),target]));
      }p.require(or(causes));clauses++;
    }
    for(let pi=0;pi<frames.length;pi++){const log=logAt(pi);if(state.phases[pi].type!=='night')continue;const n=log?.deathMode==='names'?log.deaths.length:log?.deathMode==='count'?log.deathCount:0;if(n){p.require(p.count(resources[pi],'至少',n));clauses++;}}
    return {enabled:true,clauses,states};
  }
  root.ClockCausal={necessaryNightResources,compile,dependencies,obligations,rank,initialRank,propagator,predicates};
  if(typeof module!=='undefined')module.exports=root.ClockCausal;
})(globalThis);

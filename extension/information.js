(function(root){
  'use strict';
  const pairKinds=['alignment','identity','candidate','roleType','presence','alignmentRelation','distance','guessCount','state','roleEvent','typeOrMark','seatRelation','seatPairCount','outsiderBaseline'];
  const referenceKinds=['alignment','identity','candidate','roleType','presence','alignmentRelation','distance','guessCount','state','typeOrMark','seatRelation','seatPairCount'];
  const pairCache=new Map();
  function seatPairs(n,relation){const key=n+':'+relation;if(!pairCache.has(key))pairCache.set(key,Object.freeze((relation==='对坐'?(n%2?[]:Array.from({length:n/2},(_,i)=>[i,i+n/2])):Array.from({length:n},(_,i)=>[i,(i+1)%n])).map(Object.freeze)));return pairCache.get(key);}
  const informationUnrestricted=role=>role?.ability?.honesty?.informationUnrestricted===true;
  function claimAllowed(role,claim,roles){const types=role?.ability?.honesty?.claimTypes;return !claim||role?.id===claim||!!types?.length&&types.includes(roles.find(r=>r.id===claim)?.team);}
  function markReferences(r){return r.kind==='infoPair'?[...new Set(members(r).flatMap(markReferences))]:r.kind==='typeOrMark'&&r.markId!=='@ability'?[r.markId]:[];}
  function usesAbilityMarks(r){return r.player!==null&&(r.kind==='infoPair'?members(r).some(usesAbilityMarks):r.kind==='roleType'||r.kind==='typeOrMark'&&r.markId==='@ability');}
  function effectiveMarkIds(world,r){if(r.kind==='infoPair')return [...new Set(members(r).flatMap(x=>effectiveMarkIds(world,x)))];return [...markReferences(r),...(usesAbilityMarks(r)?(world.informationMarkBindings?.[observationId(r)]||[]).filter(id=>{const m=world.abilityMarks?.[id];return m&&(r.kind==='typeOrMark'&&!r.options.length||r.options.some(t=>m.types.includes(t)));}):[])];}
  const observationId=r=>r.observationId||r.id;
  function markDomain(mark,alignments){return (mark.fixedPlayer?[mark.fixedPlayer]:mark.candidates).filter(p=>mark.candidates.includes(p)&&(mark.alignment==='任意'||alignments[p-1]===mark.alignment));}
  const canReference=r=>referenceKinds.includes(r.kind)||r.kind==='infoPair'&&(r.statements||[]).every(s=>referenceKinds.includes(s.kind));
  const hasReference=r=>!!r.referencePhase||r.kind==='infoPair'&&(r.statements||[]).some(s=>!!s.referencePhase);
  const viewKey=r=>(r.observationId||r.id)+(r.kind==='outsiderBaseline'?'@initial':r.referencePhase?'@'+r.referencePhase:'');
  function validReference(r,phases){
    if(r.referencePhase!==undefined){const i=phases.findIndex(p=>p.id===r.referencePhase),j=phases.findIndex(p=>p.id===r.phase);if(typeof r.referencePhase!=='string'||!canReference(r)||r.choiceLink||r.player===null||i<0||i>=j)return false;}
    return r.kind!=='infoPair'||members(r).every(s=>validReference(s,phases));
  }
  // Phase metadata, not a proposition: null means unspecified, [] means an
  // explicitly empty eligibility list. Matching uses the executed capability's
  // role ID (including borrowed abilities), never the body's claim/alignment.
  function selectionRolesAt(state,phase){const row=state.possibleSelectionRoles?.find(x=>x.phase===phase);return row?row.roles.slice():null;}
  function maySelectPlayers(state,phase,abilityRole){const id=typeof abilityRole==='string'?abilityRole:abilityRole?.id;if(!state.roles.some(r=>r.id===id))return null;const roles=selectionRolesAt(state,phase);return roles===null?null:roles.includes(id);}
  // Independent action declarations. They never become information activities.
  const selectionReportsAt=(state,phase,player)=> (state.selectionReports||[]).filter(r=>r.phase===phase&&(player===undefined||r.player===player));
  const playerSelection=role=>role?.ability?.playerSelection||null;
  function selectionMatches(r,a){const xs=a.chosenTargets||a.targets;return (r.position===undefined||r.position===a.at%10000)&&(r.activated!==false)===a.activated&&(!r.abilityRoleId||r.abilityRoleId===a.roleId)&&(!r.ruleId||r.ruleId===a.ruleId)&&(!r.selectedRole||r.selectedRole===a.selectedRole)&&xs.length===r.targets.length&&(r.ordered?r.targets.every((p,i)=>xs[i]===p):r.targets.every(p=>xs.includes(p)));}
  function selectionDomain(spec,source,statuses){return statuses.flatMap((s,p)=> (!spec||spec.scope!=='其他玩家'&&spec.scope!=='其他存活玩家'||p!==source)&&(!spec||!['存活玩家','其他存活玩家'].includes(spec.scope)||s.alive)&&(!spec||spec.scope!=='死亡玩家'||!s.alive)&&(!spec?.excludeTravellers||s.team!=='旅行者')?[p]:[]);}
  function inferPlayerSelection(text){
    text=String(text||'').replace(/\s/g,'');const m=text.match(/你(?:可以|要)?选择(?:除你(?:及|和|与)旅行者以外的|除你以外的)?([一二三四五六七八九十两]|\d+)名(?:存活的?|死亡的?|其他)?玩家/);
    if(!m)return null;const n=Number(m[1])||({'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10}[m[1]]);if(!n||n>12)return null;
    const self=/除你|其他/.test(m[0]),live=/存活/.test(m[0]);return {mode:'players',min:n,max:n,scope:/死亡/.test(m[0])?'死亡玩家':self?(live?'其他存活玩家':'其他玩家'):(live?'存活玩家':'玩家'),excludeTravellers:/旅行者/.test(m[0])};
  }
  const actualAlive=s=>s?.actualAlive??s?.alive;
  function withLifeKey(base,statuses){return statuses?.some(s=>s.actualAlive!==undefined)?[...base,statuses.map(s=>[s.alive,s.actualAlive,s.publicAlive])]:base;}
  function roleCatalog(state){const catalog=new Map();for(const r of state.informationRoles||[])catalog.set(r.name,{name:r.name,team:r.team});for(const r of state.roles||[])catalog.set(r.name,r);return catalog;}
  function namedReferences(r){if(r.kind==='infoPair')return [...new Set(members(r).flatMap(namedReferences))];return r.kind==='identity'?[r.value]:['candidate','presence'].includes(r.kind)?r.options||[]:r.kind==='guessCount'?(r.guesses||[]).map(g=>g.role):[];}
  function members(r){return (r.statements||[]).map((s,i)=>({...s,id:r.id+':'+i,observationId:r.observationId||r.id,player:r.player,phase:r.phase,position:r.position,timingRoleId:r.timingRoleId,referencePhase:r.referencePhase??s.referencePhase}));}
  function truth(values){if(values.length!==2||values.some(v=>v===null||v===undefined))return null;return values.filter(v=>v===true).length===1;}
  const ownSelection=r=>r.kind==='selection'&&r.actor===r.player&&r.value!=='得知该能力选择了所选每人';
  function allowed(r,status,evaluate){
    if(ownSelection(r))return evaluate(r);
    if(status.informationUnrestricted)return true;
    if(r.kind!=='infoPair'){const v=evaluate(r);if(v===null||v===undefined)return null;return status.forceFalse?!v:status.forceTrue||!status.poisoned&&!status.drunk?v:true;}
    const values=members(r).map(evaluate);
    // Forced wrong information applies to each statement, not to the XOR.
    if(status.forceFalse)return values.some(v=>v===true)?false:values.some(v=>v===null||v===undefined)?null:true;
    if(!status.forceTrue&&(status.poisoned||status.drunk))return true;
    return truth(values);
  }
  function falseFailed(r,evaluate){return (r.kind==='infoPair'?members(r):[r]).some(s=>evaluate(s)===true);}
  function relevant(r,n=12){
    if(r.kind==='infoPair')return [...new Set(members(r).flatMap(s=>relevant(s,n)))];
    return ['presence','distance','seatRelation','seatPairCount','outsiderBaseline'].includes(r.kind)?Array.from({length:n},(_,i)=>i):r.kind==='guessCount'?(r.guesses||[]).map(g=>g.player-1):(r.targets||[]).map(p=>p-1);
  }
  function conditionRecord(r){
    const c=r.ifCondition;return {id:r.id+':if',player:null,timeScope:r.timeScope,phase:r.phase,position:r.position,kind:c.kind==='notIdentity'?'candidate':c.kind,targets:[c.player],op:'恰有',count:1,value:c.kind==='notIdentity'?'每人均不是其中任何角色':c.value,...(c.kind==='notIdentity'?{options:[c.value]}:{}),note:''};
  }
  function implies(condition,conclusion){return condition===false||conclusion===true?true:condition===true?conclusion:null;}
  function claimAt(state,player,phase){
    const end=state.phases.findIndex(p=>p.id===phase);let claim=player.role||'';
    for(let i=0;i<=end;i++)if(Object.hasOwn(player.phaseClaims||{},state.phases[i].id))claim=player.phaseClaims[state.phases[i].id]||'';
    return claim;
  }
  function firstNightMutableRoles(state){
    const roles=state.roles.filter(r=>!r.retired),result=new Set();
    const first=state.publicLog?.phases?.find(p=>p.phase===state.phases[0]?.id);
    const noDeath=first?.deathMode==='names'&&first.deaths.length===0||first?.deathMode==='count'&&first.deathCount===0;
    const eligible=q=>q.frequency==='每夜首次被玩家能力选择时'||['首夜','每晚','你的首个夜晚','每个黎明'].includes(q.frequency)||!noDeath&&['死亡时','夜晚死亡时','得知自己死亡时','被恶魔杀死时','恶魔死亡后','任意玩家死亡前','任意玩家死亡后'].includes(q.frequency);
    const rules=roles.flatMap(owner=>(root.ClockRules?.compile(owner,roles).allRules||[]).filter(eligible).map(q=>({owner,q})));
    const changes=new Set(['改变角色','交换角色','交换角色和阵营','改变阵营','交换阵营','改变角色类型']);
    // A superset of initial identities whose holder could change that night.
    // Do not impose ability conditions here: actual timing/availability is
    // verified by the chronological engine, including borrowed abilities.
    for(const {owner,q} of rules)for(const step of root.ClockRules.steps(q)){
      if(!changes.has(step.effect))continue;
      if(step.effect.startsWith('交换')||['能力使用者（行动前）','使用者与所选玩家'].includes(step.targetRef)||q.scope==='自己')result.add(owner.id);
      if(q.scope==='自己'&&['所选玩家','使用者与所选玩家','本次第一个所选玩家','本次第二个所选玩家'].includes(step.targetRef)||step.targetRef==='能力使用者（行动前）')continue;
      for(const role of roles){
        if(['目标为镇民','目标为外来者','目标为爪牙','目标为恶魔'].includes(q.condition)&&q.condition!=='目标为'+role.team)continue;
        if(q.condition==='目标为邪恶阵营'&&!['爪牙','恶魔'].includes(role.team))continue;
        if(q.condition==='目标为善良阵营'&&['爪牙','恶魔'].includes(role.team))continue;
        result.add(role.id);
      }
    }
    // Acquiring an identity-changing ability can also change the acquirer's
    // identity. Granting it to other players is conservatively unrestricted.
    let changed=true;while(changed){changed=false;for(const {owner,q} of rules){
      if(!root.ClockRules.steps(q).some(s=>s.effect==='获得指定角色的能力'))continue;
      if(q.scope!=='自己'||root.ClockRules.steps(q).some(s=>s.effect==='获得指定角色的能力'&&!['所选玩家','能力使用者（行动前）'].includes(s.targetRef))){if(result.size!==roles.length){roles.forEach(r=>result.add(r.id));changed=true;}continue;}
      if(result.has(owner.id))continue;
      const possible=roles.filter(r=>q.roleChoice==='镇民或外来者角色'?['镇民','外来者'].includes(r.team):q.roleChoice==='镇民角色'?r.team==='镇民':true);
      if(possible.some(r=>result.has(r.id))){result.add(owner.id);changed=true;}
    }}
    return result;
  }
  const api={ownSelection,selectionReportsAt,playerSelection,selectionMatches,selectionDomain,inferPlayerSelection,actualAlive,withLifeKey,selectionRolesAt,maySelectPlayers,seatPairs,claimAllowed,informationUnrestricted,usesAbilityMarks,effectiveMarkIds,markReferences,markDomain,roleCatalog,namedReferences,referenceKinds,canReference,hasReference,viewKey,validReference,claimAt,firstNightMutableRoles,conditionRecord,implies,pairKinds,members,truth,allowed,falseFailed,relevant,observationId};
  root.ClockInfo=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

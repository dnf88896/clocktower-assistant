(function(root){
  'use strict';
  function evidence(state,config={}){
    const ix=id=>state.phases.findIndex(p=>p.id===id),publics=state.publicLog?.phases||[];
    const observed=[0,...(state.selectionReports||[]).map(r=>ix(r.phase)),...(state.abilityStatements||[]).map(r=>ix(r.phase)),...(state.facts||[]).filter(r=>r.timeScope==='phase').map(r=>ix(r.phase)),...state.players.flatMap(p=>Object.keys(p.phaseClaims||{}).map(ix)),...state.records.filter(r=>r.kind!=='custom').map(r=>ix(r.phase)),...publics.filter(r=>r.revivals?.length||r.revivalsComplete===true||r.deathMode!=='unknown'||r.execution&&r.execution!=='unknown'||r.gameState&&r.gameState!=='unknown').map(r=>ix(r.phase)),...(config.events||[]).map(e=>Math.floor(e.at/10000))];
    const latest=Math.max(...observed);
    return {latest,continuesAfter(pi){return config.assumeOngoing===true&&latest>=pi||latest>pi||publics.some(r=>r.gameState==='ongoing'&&ix(r.phase)>=pi);}};
  }
  function deathsUntil(state,config,index,inclusive=true){
    const dead=new Set(),limit=(index+(inclusive?1:0))*10000;
    const events=(config.events||[]).filter(e=>e.at<limit&&['死亡','复活'].includes(e.effect)).map(e=>({...e}));
    for(let i=0;i<state.phases.length&&i<(inclusive?index+1:index);i++){
      const r=state.publicLog?.phases.find(r=>r.phase===state.phases[i].id);if(!r)continue;
      for(const p of r.deathMode==='names'?r.deaths:[])events.push({at:i*10000+9999,player:p,effect:'死亡'});
      if(r.execution==='executed'&&r.outcome==='died')events.push({at:i*10000+9999,player:r.executed,effect:'死亡'});
    }
    events.sort((a,b)=>a.at-b.at);for(const e of events){if(e.effect==='死亡')dead.add(e.player);else dead.delete(e.player);}return dead;
  }
  function fullyImpaired(config,player,pi){return (config.events||[]).some(e=>e.player===player&&['中毒','醉酒'].includes(e.effect)&&e.at<=pi*10000&&(e.until===null||e.until>pi*10000+9999));}
  function possibleTransitions(state,roles,config,pi){
    const effects=roles.flatMap(r=>(root.ClockRules?.compile(r).allRules||[]).flatMap(q=>root.ClockRules.steps(q).map(s=>s.effect)));
    const reasons=[];
    if(effects.some(e=>['获得指定角色的能力','首次死亡改为假死','交换角色','交换角色和阵营','改变角色','改变角色类型','复活','取消本次死亡','阻止善良阵营获胜','阻止邪恶阵营获胜','使邪恶阵营获胜','使目标阵营落败'].includes(e)))reasons.push('存在身份变化、死亡替代或复活规则，需核对实际过程');
    if((config.events||[]).some(e=>e.effect==='复活'&&e.at<(pi+1)*10000))reasons.push('有复活记录，需核对实际过程');
    return reasons;
  }
  function assess(state,roles,config={}){
    config={whiteboardUnsupported:true,...config};
    const ev=evidence(state,config),demons=roles.map((r,i)=>r.team==='恶魔'?i+1:null).filter(Boolean),caveats=[];
    // Initial identity is not automatically the identity at execution. Restrict hard deductions to a
    // single initial Demon, a confirmed daytime death, and no possible transfer/blocking mechanism.
    if(demons.length!==1)return {impossible:false,caveats:demons.length>1?['多恶魔或初始身份接续的终局尚需验证']:[]};
    const demon=demons[0];
    for(let pi=0;pi<state.phases.length;pi++){
      if(state.phases[pi].type!=='day'||!ev.continuesAfter(pi))continue;
      const r=state.publicLog?.phases.find(r=>r.phase===state.phases[pi].id);
      if(!r)continue;
      const confirmed=r.deathMode==='names'&&r.deaths.includes(demon)||r.execution==='executed'&&r.executed===demon&&r.outcome==='died';
      if(!confirmed)continue;
      if(deathsUntil(state,config,pi,false).has(demon)){caveats.push('该玩家此前已死亡，不能把对死者处决视为恶魔再次死亡');continue;}
      const exceptions=possibleTransitions(state,roles,config,pi);

      const before=deathsUntil(state,config,pi,false),after=deathsUntil(state,config,pi,true);
      if(exceptions.length){caveats.push(...exceptions);continue;}
      return {impossible:true,reason:`${demon}号若在该白天仍为唯一恶魔并死亡，对局应结束，无法进入已记录的后续阶段`,phase:state.phases[pi].id,caveats:[]};
    }
    return {impossible:false,caveats:[...new Set(caveats)]};
  }
  function staticNightVerdict(state,roles,config={}){
    const demons=roles.flatMap((r,i)=>r.team==='恶魔'?[i+1]:[]);if(demons.length!==1)return {compatible:true};
    const qs=roles.flatMap(r=>root.ClockRules.compile(r,state.roles).allRules),steps=q=>root.ClockRules.steps(q);
    if(qs.some(q=>steps(q).some(s=>['首次死亡改为假死','改变角色','改变角色类型','改变阵营','交换角色','交换阵营','交换角色和阵营','获得指定角色的能力'].includes(s.effect))))return {compatible:true};
    const demon=demons[0],ev=evidence(state,config);
    if(qs.some(q=>steps(q).some(s=>s.effect==='复活'&&(!['目标为镇民','目标为外来者','目标为爪牙'].includes(q.condition)||s.targetRef!=='所选玩家'))))return {compatible:true};
    for(let pi=0;pi<state.phases.length;pi++){
      const log=state.publicLog?.phases?.find(x=>x.phase===state.phases[pi].id);
      if(state.phases[pi].type!=='night'||log?.deathMode!=='names'||!log.deaths.includes(demon)||!ev.continuesAfter(pi))continue;
      const possibleBlock=qs.some(q=>steps(q).some(s=>s.effect==='阻止善良阵营获胜')&&!(q.condition==='死亡原因为处决'&&q.conditions?.some(c=>c.test==='事件玩家类型'&&c.value==='恶魔')&&state.phases.slice(0,pi+1).every((h,j)=>{if(h.type!=='day')return true;const r=state.publicLog?.phases?.find(x=>x.phase===h.id);return r?.execution==='none'||r?.execution==='executed'&&r.executed!==demon;})));
      if(!possibleBlock)return {compatible:false,reason:'身份不变且无可行复活或阻胜来源，唯一恶魔夜间死亡后不能继续',phase:state.phases[pi].id};
    }return {compatible:true};
  }
  function coverage(){return [];}
  function nightVerdict(world,pi){
    if(world.state.phases[pi]?.type!=='night')return {compatible:true};
    const demons=world.roles.flatMap((r,i)=>r.team==='恶魔'&&world.alive[i]?[i+1]:[]);
    return demons.length<=1?{compatible:true}:{compatible:false,reason:'共识规则：每晚结算后最多一个存活恶魔（不论阵营）',phase:world.state.phases[pi].id,demons};
  }
  function rolesAt(world,at){const h=world.identityHistory?.filter(h=>h.at<=at).at(-1);return h?h.roles.map((id,i)=>({...world.state.roles.find(r=>r.id===id),team:h.teams?.[i]||world.state.roles.find(r=>r.id===id).team})):world.roles;}
  function worldVerdict(world,config={}){
    const evidenceInfo=evidence(world.state,config),publics=world.state.publicLog?.phases||[];
    const life=Array(12).fill(true),events=world.events.filter(e=>e.effect==='死亡'||e.effect==='复活').slice().sort((a,b)=>a.at-b.at);
    // Check each completed night separately: a later daytime death cannot repair
    // an earlier dawn that still had two living Demons.
    const horizon=Math.min(world.state.phases.length-1,evidenceInfo.latest,config.throughPhase??Infinity);
    for(let pi=0;pi<=horizon;pi++){
      if(world.state.phases[pi].type!=='night')continue;
      const alive=Array(12).fill(true);
      for(const e of events){if(e.at>pi*10000+9999)break;alive[e.player-1]=e.effect==='复活';}
      const verdict=nightVerdict({...world,roles:rolesAt(world,pi*10000+9999),alive},pi);if(!verdict.compatible)return verdict;
    }
    let ended=null;
    const forced=world.events.filter(e=>e.effect==='胜负'),history=world.history||[];
    const snapshots=[...new Map(history.map(h=>[h.at,h.statuses])).entries()].sort((a,b)=>a[0]-b[0]);let si=-1;
    const moments=[...new Set([...snapshots.map(([at])=>at),...forced.map(e=>e.at)])].sort((a,b)=>a-b);
    for(const at of moments){
      while(si+1<snapshots.length&&snapshots[si+1][0]<=at)si++;const statuses=snapshots[si]?.[1];if(!statuses)continue;
      const blocked=statuses.some(s=>s.blockGood),blockedEvil=statuses.some(s=>s.blockEvil);
      const winners=[...new Set(forced.filter(e=>e.at===at&&!(e.winner==='good'?blocked:blockedEvil)).map(e=>e.winner))];
      if(winners.length>1)return {compatible:false,unknown:true,reason:'同一节点的胜负与阻止获胜规则存在未定义的优先关系'};
      if(winners.length)ended={at,winner:winners[0],reason:'配置的胜负效果生效'};
      else {
        const demon=statuses.some(s=>s.team==='恶魔'&&(s.actualAlive??s.alive));
        if(!demon&&!blocked)ended={at,winner:'good',reason:'没有存活恶魔'};
        else if(demon&&statuses.filter(s=>s.actualAlive??s.alive).length<=2&&!blockedEvil)ended={at,winner:'evil',reason:'只剩两名或更少玩家存活且仍有恶魔'};
      }
      if(ended)break;
    }
    if(ended){const pi=Math.floor(ended.at/10000);if(evidenceInfo.continuesAfter(pi))return {compatible:false,reason:ended.reason+'后仍有继续对局的记录',ended};}
    for(const r of config.assumeOngoing===true?[]:publics){
      if(!['good','evil','ended'].includes(r.gameState))continue;
      const pi=world.state.phases.findIndex(p=>p.id===r.phase);
      if(!ended||Math.floor(ended.at/10000)!==pi)return {compatible:false,reason:'已记录对局结束，但基础过程没有匹配的终局'};
      if(r.gameState!=='ended'&&r.gameState!==ended.winner)return {compatible:false,reason:'基础过程胜方与客观记录不符'};
    }
    return {compatible:true,ended};
  }
  root.ClockEndgame={staticNightVerdict,evidence,assess,worldVerdict,nightVerdict,coverage};if(typeof module!=='undefined')module.exports=root.ClockEndgame;
})(globalThis);

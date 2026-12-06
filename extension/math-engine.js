(function(root){
  'use strict';
  if(typeof module!=='undefined'&&!root.ClockInfo)require('./information.js');
  const INFO=new Set(['seatRelation','seatPairCount','outsiderBaseline','typeOrMark','alignment','identity','candidate','roleType','presence','alignmentRelation','distance','guessCount','roleEvent','state','selection','infoPair']);
  const isInformation=r=>INFO.has(r.kind)&&!(r.kind==='selection'&&r.value!=='得知该能力选择了所选每人'&&r.actor===r.player);
  const externalOrigins=(xs,player,roleId)=>!Array.isArray(xs)||xs.some(x=>x.player!==player||x.roleId!==roleId);
  const externalImpairment=(s,player)=>(s.poisoned||s.drunk)&&externalOrigins(s.impairmentSources,player,s.roleId);
  function add(world,player,at,reason,certain=true,onceKey=null,category=null){
    if(world.abnormalEvents.some(e=>e.player===player&&e.at===at&&e.reason===reason&&e.certain===certain))return;
    world.abnormalEvents.push({player,at,reason,certain,onceKey,category});
  }
  function information(world,node,config,resolve,runtime){
    const {source,at}=node;
    const infoAdd=(world,player,at,reason,certain=true)=>add(world,player,at,reason,certain,null,'information');
    const records=world.state.records.filter(r=>r.player===source+1&&isInformation(r)&&world.observationTimes[r.id]===at);
    if(!records.length)return;
    const s=world.observations[records[0].id][source];if(s.informationUnrestricted)return;
    const values=s.alignment==='善良'&&config.honestGoodInfo!==false?records.map(r=>config.factValue?.(r,runtime(world))):[];
    // Information modifiers are tested when information is actually received,
    // just as protection is tested by an attack, not by intoxication alone.
    for(const e of [...world.effects,...world.failedEffects]){
      if(e.target!==source||!['falseInfo','trueInfo'].includes(e.kind)||e.start>at||e.end!==null&&at>=e.end||s.activeEffects?.includes(e.id))continue;
      const owner=resolve(world,at)[e.source];
      if(!owner.alive&&!owner.abilityRetained&&!e.independent&&!e.allowDead)continue;
      const origins=[...(owner.impairmentSources||[]),...(s.protectionOrigins||[])];
      if(!e.externalCause&&!externalOrigins(origins,e.source,e.sourceRoleId||e.roleId))continue;
      const failed=e.kind==='falseInfo'?records.some(r=>root.ClockInfo.falseFailed(r,x=>config.factValue?.(x,runtime(world)))):values.some(v=>v===false);
      if(failed)infoAdd(world,e.source,at,'其他能力导致信息修改效果未生效');
      else if(!values.length||values.some(v=>v===null||v===undefined))infoAdd(world,e.source,at,'信息修改效果是否异常尚未确定',false);
    }
    if(!s.poisoned&&!s.drunk&&!s.forceFalse||s.forceTrue)return;
    if(!externalImpairment(s,source)&&!(s.forceFalse&&externalOrigins(s.falseInfoOrigins,source,s.roleId)))return;
    if(values.some(v=>v===false))infoAdd(world,source,at,'其他能力导致所录信息错误');
    else if(s.forceFalse)infoAdd(world,source,at,'其他能力强制错误信息');
    else if(!values.length||values.some(v=>v===null||v===undefined))infoAdd(world,source,at,'所录醉毒信息真假尚未确定',false);
  }
  function passives(world,at,statuses){
    if(!world.state.records.some(r=>r.kind==='abnormalCount'))return;
    for(const e of world.effects.flatMap(e=>e.dynamicRole?world.roles.flatMap((r,p)=>r.id===e.dynamicRole?[{...e,target:p}]:[]):[e])){
      if(e.rangeDormant||e.start>at||e.end!==null&&at>=e.end||!(statuses[e.source].actualAlive??statuses[e.source].alive)&&!statuses[e.source].abilityRetained)continue;
      if(e.requiresTargetAlive&&!world.alive[e.target]||e.kind==='retain'&&e.targetInstance!==world.instances[e.target])continue;
      if(['sourceShield','suppressAction','shield','demonShield','falseInfo','trueInfo','mayDeath','registration','borrow'].includes(e.kind))continue;
      if(e.kind==='blockEvil'&&!(world.roles.some((r,p)=>r.team==='恶魔'&&world.alive[p])&&world.alive.filter(Boolean).length<=2)&&!world.events.some(x=>x.effect==='胜负'&&x.winner==='evil'&&x.at===at))continue;
      if(e.kind==='blockGood'&&world.roles.some((r,p)=>r.team==='恶魔'&&world.alive[p]))continue;
      const origins=[...(statuses[e.source].impairmentSources||[]),...(statuses[e.target].protectionOrigins||[]),...(statuses[e.target].cleanOrigins||[])];
      if(!statuses[e.target].activeEffects.includes(e.id)&&externalOrigins(origins,e.source,e.sourceRoleId))add(world,e.source,at,'其他能力阻止持续效果生效');
    }
    const pi=Math.floor(at/10000),phase=world.state.phases[pi]?.id;
    for(let source=0;source<12;source++){
      const status=statuses[source];if(!(status.actualAlive??status.alive)||!externalImpairment(status,source))continue;
      if(world.state.records.some(r=>r.player===source+1&&r.phase===phase&&isInformation(r)))continue;
      if(world.abnormalEvents.some(e=>!e.certain&&e.player===source&&Math.floor(e.at/10000)===pi))continue;
      add(world,source,at,'本阶段未录入该醉毒玩家的信息，是否有信息异常未知',false);
    }
  }
  function windowFor(world,r){
    return windowRange(world.state.phases,world.state.phases.findIndex(p=>p.id===r.phase),world.observationTimes[r.id],r.details);
  }
  function windowRange(phases,pi,at,details){
    let start=pi*10000,end=at;
    if(['本白天','本夜'].includes(details)){
      const type=details==='本白天'?'day':'night';
      let target=pi;while(target>=0&&phases[target].type!==type)target--;
      if(target<0)return {start:0,end:-1};start=target*10000;end=Math.min(at,(target+1)*10000-1);
    }else if(!['本夜','本阶段'].includes(details)){
      let day=pi;while(day>=0&&phases[day].type!=='day')day--;
      start=day<0?0:day*10000;
    }
    return {start,end};
  }
  function variants(world,config,emit,step){
    const records=world.state.records.filter(r=>r.kind==='abnormalCount');if(!records.length){emit(world);return;}
    const specs=records.map(r=>{
      const range=windowFor(world,r),status=world.observations[r.id]?.[r.player-1];
      let required=null;
      if(config.honestGoodInfo&&status?.alignment==='善良'&&!status.informationUnrestricted){
        if(status.forceFalse)required=false;
        else if(status.forceTrue||!status.poisoned&&!status.drunk)required=true;
      }
      return {r,...range,required};
    });
    const relevant=e=>specs.some(s=>e.at>=s.start&&e.at<=s.end&&e.player!==s.r.player-1);
    const fixed=world.abnormalEvents.filter(e=>e.certain&&relevant(e));
    const optional=world.abnormalEvents.filter(e=>!e.certain&&relevant(e)&&!world.mathUses.some(u=>u.key===e.onceKey&&u.at!==e.at));
    const events=[...fixed],seen=new Set(),memo=new Set();
    const players=(s,es)=>new Set(es.filter(e=>e.at>=s.start&&e.at<=s.end&&e.player!==s.r.player-1).map(e=>e.player));
    function visit(index){
      if(!step())return;
      const lo=specs.map(s=>players(s,events)),hi=specs.map((s,i)=>new Set([...lo[i],...players(s,optional.slice(index))]));
      for(let i=0;i<specs.length;i++){
        const s=specs[i],n=s.r.resultNumber;
        if(s.required===true&&(n<lo[i].size||n>hi[i].size))return;
        if(s.required===false&&lo[i].size===hi[i].size&&lo[i].size===n)return;
      }
      const key=index+'|'+lo.map(xs=>[...xs].sort((a,b)=>a-b).join(',')).join('|')+'|'+events.filter(e=>e.onceKey).map(e=>e.onceKey+':'+e.at).join(',');
      if(memo.has(key))return;memo.add(key);
      if(index<optional.length){
        visit(index+1);
        const e=optional[index];if(!e.onceKey||!events.some(x=>x.onceKey===e.onceKey&&x.at!==e.at)){events.push(e);visit(index+1);events.pop();}
        return;
      }
      const details=specs.map((s,i)=>({id:s.r.id,phase:s.r.phase,player:s.r.player,from:s.start,to:s.end,count:lo[i].size,players:[...lo[i]].map(p=>p+1).sort((a,b)=>a-b),reported:s.r.resultNumber,truth:lo[i].size===s.r.resultNumber}));
      const signature=details.map(d=>Number(d.truth)).join('');if(seen.has(signature))return;seen.add(signature);
      emit({...world,mathTruth:Object.fromEntries(details.map(d=>[d.id,d.truth])),mathDetails:details,abnormalEvents:events.slice()});
    }
    visit(0);
  }
  root.ClockMath={windowRange,INFO,isInformation,add,information,passives,variants,windowFor,externalOrigins,externalImpairment};
  if(typeof module!=='undefined')module.exports=root.ClockMath;
})(globalThis);

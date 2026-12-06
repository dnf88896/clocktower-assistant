(function(root){
  'use strict';
  function origins(world){return [...world.effects.filter(e=>e.kind==='borrow'),...world.failedEffects.filter(e=>e.kind==='borrowTiming')];}
  function policy(role){
    const a=role.ability||{};
    if(a.informationTiming==='both')return true;
    if(a.informationTiming==='acquired')return false;
    return !!a.informationMarks?.length||a.kind==='信息能力'||a.mode==='none'||a.mode==='custom';
  }
  function acquires(world,role){return (world.profileLibrary[role.id]?.allRules||[]).some(q=>root.ClockRules.steps(q).some(s=>s.effect==='获得指定角色的能力'));}
  const live=(e,at)=>e.start<=at&&(e.end===null||at<e.end);
  function phaseOrigins(world,instance,pi){return origins(world).filter(e=>e.targetInstance===instance&&e.start<(pi+1)*10000&&(e.end===null||e.end>pi*10000));}
  function sources(world,player,at,statuses,instances){
    const instance=instances[player],role=world.state.roles.find(r=>r.id===statuses[player].roleId),pi=Math.floor(at/10000),all=phaseOrigins(world,instance,pi),out=[];
    if(!role)return out;
    const acquiredBeforeEnd=origins(world).some(e=>e.targetInstance===instance&&e.start<(pi+1)*10000);
    if(policy(role)||!acquires(world,role)&&!acquiredBeforeEnd&&role.ability.informationTiming!=='acquired')out.push({kind:'native',roleId:role.id,instance,at});
    for(const lease of all.filter(e=>live(e,at))){
      const ability=world.state.roles.find(r=>r.id===lease.abilityRoleId);if(!ability)continue;
      // An acquisition-only capability's action node is not an information
      // node. Chains bind to their actual information capability, not to an
      // earlier intermediate acquisition. Hybrids explicitly retain native info.
      if(acquires(world,ability)&&!policy(ability))continue;
      out.push({kind:lease.kind==='borrow'?'acquired':'attempted',roleId:ability.id,grantId:lease.id,instance,at});
    }
    return out;
  }
  function valid(world,binding){
    if(!binding||!['native','acquired','attempted'].includes(binding.kind))return true;
    if(binding.kind==='native'){
      const role=world.state.roles.find(r=>r.id===binding.roleId);
      return !!role&&(policy(role)||!acquires(world,role)&&role.ability.informationTiming!=='acquired'&&!origins(world).some(e=>e.targetInstance===binding.instance&&e.start<(Math.floor(binding.at/10000)+1)*10000));
    }
    const lease=origins(world).find(e=>e.id===binding.grantId&&e.targetInstance===binding.instance);
    return !!lease&&lease.abilityRoleId===binding.roleId&&live(lease,binding.at);
  }
  const linked=r=>((r.choiceLink||r).actor||r.player)===r.player&&(!!r.choiceLink||!!r.ruleId||r.kind==='selection');
  const manual=r=>r.position!==undefined||!!r.timingRoleId;
  function bindMarks(world,record,binding){
    if(!world.hasAbilityMarks||!root.ClockInfo.usesAbilityMarks(record))return;
    const lease=binding.kind==='acquired'?world.effects.find(e=>e.kind==='borrow'&&e.id===binding.grantId):null;
    if(binding.kind==='attempted'||binding.kind==='unrestricted'||world.observations[record.id]?.[record.player-1].informationUnrestricted)return;
    const actual=world.observations[record.id]?.[record.player-1];
    if(!lease&&actual?.roleId!==binding.roleId)return;
    const role=world.state.roles.find(r=>r.id===binding.roleId),specs=world.profileLibrary[binding.roleId]?.informationMarks||[];
    let life=world.abilityLives?.[binding.instance];while(life&&life.at>binding.at)life=life.previous;
    const origin=life|| (lease?{at:lease.start,alignments:lease.markAlignments}:world.abilityInstanceOrigins?.[binding.instance]);
    if(!specs.length||!origin)return;
    const ids=[];let definitions=world.abilityMarks||{};
    for(const spec of specs){
      if(record.kind!=='infoPair'&&record.options?.length&&!record.options.some(t=>spec.types.includes(t)))continue;
      let id='@ability:'+JSON.stringify([lease?'grant:'+lease.id:'native:'+binding.instance,...(life?[life.id]:[]),binding.roleId,spec.id]);
      while((world.state.informationMarks||[]).some(m=>m.id===id))id+='~';
      if(!definitions[id])definitions={...definitions,[id]:{...spec,id,owner:record.player,abilityRoleId:role.id,capability:(lease?'grant:'+lease.id:binding.instance)+(life?':life:'+life.id:''),createdAt:origin.at,eligibilityAlignments:spec.eligibility==='开局'?world.initialAlignments:origin.alignments}};
      ids.push(id);
    }
    world.abilityMarks=definitions;world.informationMarkBindings={...(world.informationMarkBindings||{}),[record.id]:ids};
  }
  root.ClockInformationTiming={bindMarks,origins,policy,sources,valid,linked,manual};
  if(typeof module!=='undefined')module.exports=root.ClockInformationTiming;
})(globalThis);

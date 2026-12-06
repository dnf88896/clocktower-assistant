(function(root){
  'use strict';
  const executionOutcomes={unknown:'结果未确定',died:'因处决死亡（处决前存活）',deadBefore:'处决时已经死亡',survivedAlive:'处决前存活，但未因处决死亡',survived:'未因处决死亡（处决前生死不详，兼容旧记录）'};
  function validate(state){
    const log=state.publicLog;if(log===undefined)return;
    if(!log||!Array.isArray(log.phases))throw Error('公共记录格式无效');
    const seen=new Set();
    for(const r of log.phases){
      const phase=state.phases.find(p=>p.id===r.phase);
      if(r.gameState!==undefined&&!['unknown','ongoing','good','evil','ended'].includes(r.gameState))throw Error('对局进展记录无效');
      if(!phase||seen.has(r.phase))throw Error('公共记录阶段重复或不存在');seen.add(r.phase);
      if(!['unknown','names','count'].includes(r.deathMode)||!Array.isArray(r.deaths)||new Set(r.deaths).size!==r.deaths.length||!r.deaths.every(n=>Number.isInteger(n)&&n>=1&&n<=12)||!Number.isInteger(r.deathCount)||r.deathCount<0||r.deathCount>12)throw Error('公共死亡记录无效');
      if(r.revivals!==undefined&&(!Array.isArray(r.revivals)||new Set(r.revivals).size!==r.revivals.length||r.revivals.some(n=>!Number.isInteger(n)||n<1||n>12)))throw Error('公共复活记录无效');
      if(r.revivalsComplete!==undefined&&typeof r.revivalsComplete!=='boolean')throw Error('复活完整性标记无效');
      if(r.deathMode==='names'&&r.deathCount!==r.deaths.length)throw Error('死亡名单和人数不一致');
      if(phase.type==='day'&&(!['unknown','none','executed'].includes(r.execution)||r.execution==='executed'&&(!Number.isInteger(r.executed)||r.executed<1||r.executed>12)||!Object.hasOwn(executionOutcomes,r.outcome)))throw Error('处决记录无效');
      if(phase.type==='day'&&r.execution==='executed'&&r.outcome==='died'&&r.deathMode==='count'&&r.deathCount===0)throw Error('处决致死与当天死亡0人冲突');
      if(phase.type==='day'&&r.execution==='executed'&&r.outcome==='died'&&r.deathMode==='names'&&!r.deaths.includes(r.executed))throw Error('处决后死亡的玩家必须包含在当天完整死亡名单中');
    }
    const o=log.outsiders;if(o){
      if(!['fixed','range','setup'].includes(o.mode)||!['exact','min','max','base'].every(k=>Number.isInteger(o[k])&&o[k]>=0&&o[k]<=12)||o.min>o.max)throw Error('外来者数量配置无效');
    }
  }
  function setupRules(roles,standard=true){return roles.map(r=>{
    if(r.setup?.disabled)return null;
    if(r.setup?.deltas)return {roleId:r.id,name:r.name,deltas:r.setup.deltas,raw:r.setup.deltas.map(n=>(n>=0?'+':'')+n).join('/')+'外来者'};
    if(r.setup?.any)return {roleId:r.id,name:r.name,any:true,raw:'任意数量外来者'};
    const text=r.sourceDescription||r.ability?.note||'';
    const bracket=[...text.matchAll(/[\[［【]([^\]］】]*外来者[^\]］】]*)[\]］】]/g)].map(m=>m[1].replace(/\s/g,''));
    if(!bracket.length)return null;
    const all=bracket.join('；');
    if(all==='任意数量外来者')return {roleId:r.id,name:r.name,any:true,raw:all};
    const m=all.match(/^([+\-＋－]\d+(?:\/[+\-＋－]\d+)*)外来者$/);
    if(!m)return {roleId:r.id,name:r.name,unsupported:true,raw:all};
    return {roleId:r.id,name:r.name,deltas:m[1].replace(/＋/g,'+').replace(/－/g,'-').split('/').map(Number),raw:all};
  }).filter(Boolean);}
  function compile(state,manualEvents=[]){
    validate(state);const phases=state.phases,entries=state.publicLog?.phases||[],byPhase=new Map(entries.map(r=>[r.phase,r])),events=[...manualEvents],uncertain=[],warnings=[];
    const deathComplete=r=>r&&(r.deathMode==='names'||r.deathMode==='count'&&r.deathCount===0);
    for(let i=0;i<phases.length;i++){
      const r=byPhase.get(phases[i].id);if(!r)continue;
      const start=i*10000,end=start+9999;
      const exactDeaths=manualEvents.filter(e=>e.effect==='死亡'&&e.at>=start&&e.at<=end);
      const known=new Set(exactDeaths.map(e=>e.player));
      const mandatory=new Set(known);if(phases[i].type==='day'&&r.execution==='executed'&&r.outcome==='died')mandatory.add(r.executed);
      if(r.deathMode==='count'&&mandatory.size>r.deathCount)throw Error('明确死亡事件超过'+phases[i].id+'记录的死亡人数');
      if(r.deathMode==='names'&&[...known].some(n=>!r.deaths.includes(n)))throw Error('明确死亡事件与'+phases[i].id+'完整死亡名单冲突');
      for(const player of r.revivals||[])uncertain.push({player,start,end:Infinity}); // Phase-only revival does not imply an exact event time or final life state.
      const names=r.deathMode==='names'?r.deaths:[];
      for(const player of names)if(!known.has(player)){
        events.push({id:'public-death:'+r.phase+':'+player,player,at:end,effect:'死亡'});
        uncertain.push({player,start,end});
      }
      if(phases[i].type==='day'&&r.execution==='executed'){
        const manual=manualEvents.filter(e=>e.effect==='被处决'&&e.at>=start&&e.at<=end);
        if(manual.some(e=>e.player!==r.executed))throw Error('明确处决事件与公共处决记录冲突');
        if(!manual.length)events.push({id:'public-execution:'+r.phase,player:r.executed,at:end,effect:'被处决'});
        if(r.outcome==='died'&&!names.includes(r.executed)&&!known.has(r.executed)){events.push({id:'public-execution-death:'+r.phase,player:r.executed,at:end,effect:'死亡'});uncertain.push({player:r.executed,start,end});}
        if(['survived','survivedAlive','deadBefore'].includes(r.outcome)&&(names.includes(r.executed)||known.has(r.executed)))warnings.push(r.phase+'：该玩家本阶段有其他死亡，不能把处决事件计为再次死亡；先后由技能过程核对。');
      }
      if(phases[i].type==='day'&&r.execution==='none'&&manualEvents.some(e=>e.effect==='被处决'&&e.at>=start&&e.at<=end))throw Error('“无人被处决”与明确处决事件冲突');
      if(r.deathMode==='count'&&r.deathCount>0)warnings.push(r.phase+'只有死亡人数，没有完整名单：不会擅自给具体玩家标记死亡。');
    }
    return {events,warnings,uncertain,byPhase,
      lifeCompleteAt(index){return phases.slice(0,index+1).every(p=>deathComplete(byPhase.get(p.id))&&byPhase.get(p.id).revivalsComplete===true);},
      eventComplete(index,effect){const r=byPhase.get(phases[index]?.id);return effect==='死亡'?!!deathComplete(r):effect==='被处决'?!!r&&r.execution!=='unknown'&&phases[index]?.type==='day':false;}
    };
  }
  function outsiderPolicy(state,roles,counts,config={}){
    const o=state.publicLog?.outsiders||{mode:'setup',base:counts['外来者']};
    const evil=counts['爪牙']+counts['恶魔'],maxGood=12-evil;
    let min=o.mode==='fixed'?o.exact:o.mode==='range'?o.min:0,max=o.mode==='fixed'?o.exact:o.mode==='range'?o.max:maxGood;
    max=Math.min(max,maxGood);if(min>max)throw Error('外来者数量与爪牙／恶魔数量冲突');
    const rules=setupRules(roles,config.standardSkills!==false),warnings=[];
    const base=o.base??2;
    warnings.push('初始外来者须同时符合基础'+base+'人及实际初始在场角色的配置修正，以及填写的确定人数／范围；后续变换不改变初始配置。');
    if(rules.some(r=>r.unsupported))warnings.push('以下外来者配置修正尚未支持，按白板不产生修正：'+rules.filter(r=>r.unsupported).map(r=>r.name).join('、'));
    const ranges={'镇民':[12-evil-max,12-evil-min],'外来者':[min,max],'爪牙':[counts['爪牙'],counts['爪牙']],'恶魔':[counts['恶魔'],counts['恶魔']]};
    return {ranges,warnings,accept(assignment){
      const ids=new Set(assignment.map(i=>roles[i].id)),active=rules.filter(r=>ids.has(r.roleId)&&!r.unsupported);
      if(active.some(r=>r.any))return true;
      let possible=new Set([base]);for(const r of active)possible=new Set([...possible].flatMap(n=>r.deltas.map(d=>n+d)));
      const n=assignment.filter(i=>roles[i].team==='外来者').length;return possible.has(n);
    }};
  }
  root.ClockPublic={validate,compile,setupRules,outsiderPolicy,executionOutcomes};if(typeof module!=='undefined')module.exports=root.ClockPublic;
})(globalThis);

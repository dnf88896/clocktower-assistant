(function(root){
  if(typeof module!=='undefined'&&!root.ClockInfo)require('./information.js');

  const kinds = ['信息能力','状态与行动能力','自定义能力'];
  const frequencies = ['首夜','每晚','每晚（首夜除外）','白天','每天','每局一次（白天）','每局一次（夜晚）','被动／触发时'];
  const effects = ['得知信息','死亡','中毒','醉酒','保护免受恶魔伤害','改变角色','改变阵营','无法死亡','自定义效果'];
  function blankAbility(){return {kind:'自定义能力',frequency:'被动／触发时',choice:'无需选择',quantity:1,scope:'玩家',effect:'自定义效果',order:null,firstOrder:null,otherOrder:null,note:''};}
  function fresh(){const s = {version:1,abilityWordsVersion:1,players:Array.from({length:12},(_,i)=>({id:i+1,name:'',role:''})),phases:[{id:'n1',type:'night',day:1},{id:'d1',type:'day',day:1}],roles:[],records:[],facts:[],vocab:{frequencies:[...frequencies],effects:[...effects]}};return root.ClockTags?root.ClockTags.migrate(s):s;}
  function applyBoard(previous,board,mode){
    root.ClockReader.validateBoard(board);
    if(!['new','update'].includes(mode))throw Error('无效的导入方式');
    const s=mode==='new'?fresh():JSON.parse(JSON.stringify(previous));
    const old=s.roles;
    const used=new Set([...(s.possibleSelectionRoles||[]).flatMap(x=>x.roles),...(s.selectionReports||[]).flatMap(r=>[r.abilityRoleId,r.selectedRole]),...s.players.flatMap(p=>[p.role,...Object.values(p.phaseClaims||{})]),...[...s.records,...(s.abilityStatements||[])].flatMap(r=>[r.abilityRoleId,r.selectedRole,r.timingRoleId,r.choiceLink?.abilityRoleId,r.choiceLink?.selectedRole])].filter(Boolean));
    const named=new Set([...s.records,...(s.abilityStatements||[]),...(s.facts||[])].flatMap(r=>r.ifCondition?[r,root.ClockInfo.conditionRecord(r)]:[r]).flatMap(r=>r.kind==='infoPair'?root.ClockInfo.members(r):[r]).flatMap(r=>r.kind==='identity'?[r.value]:['candidate','presence'].includes(r.kind)?r.options||[]:r.kind==='guessCount'?(r.guesses||[]).map(g=>g.role):[]));
    const roles=board.roles.map(r=>{
      const existing=old.find(x=>x.siteId===r.siteId&&r.siteId)||old.find(x=>x.name===r.name);
      return {...existing,id:existing?.id||r.id,siteId:r.siteId,name:r.name,team:r.team,source:board.name,sourceDescription:r.description,ability:{...blankAbility(),...existing?.ability,firstOrder:r.firstOrder,otherOrder:r.otherOrder,note:existing?.ability.note||r.description}};
    });
    const taken=new Set();for(const r of roles){if(taken.has(r.id)||old.some(x=>x.id===r.id&&x.name!==r.name))r.id='import:'+r.id+':'+roles.indexOf(r);taken.add(r.id);}
    for(const r of old)if(!roles.some(x=>x.id===r.id)&&(used.has(r.id)||named.has(r.name)))roles.push({...r,retired:true});
    s.roles=roles;s.board=JSON.parse(JSON.stringify(board));return validate(s);
  }
  function phaseLabel(p){return `第${p.day}${p.type==='night'?'夜':'个白天'}${p.id==='n1'?' · 首夜':''}`;}
  function nextPhase(s){const last=s.phases.at(-1);return last.type==='night'?{id:'d'+last.day,type:'day',day:last.day}:{id:'n'+(last.day+1),type:'night',day:last.day+1};}
  function validate(s){
    const fail=()=>{throw Error('备份格式不正确或含有不支持的数据');};
    if(!s||s.version!==1||!Array.isArray(s.players)||s.players.length!==12||!Array.isArray(s.roles)||!Array.isArray(s.phases)||!s.phases.length||!Array.isArray(s.records)||!s.vocab)fail();
    const strings=a=>Array.isArray(a)&&a.every(x=>typeof x==='string');
    if(!strings(s.vocab.effects)||!strings(s.vocab.frequencies))fail();
    const unique=a=>new Set(a).size===a.length;
    if(s.selectionReports!==undefined){
      if(!Array.isArray(s.selectionReports)||s.selectionReports.length>3000||!unique(s.selectionReports.map(r=>r?.id)))fail();
      for(const r of s.selectionReports)if(!r||typeof r.id!=='string'||!r.id||!Number.isInteger(r.player)||r.player<1||r.player>12||!s.phases.some(p=>p.id===r.phase)||!Array.isArray(r.targets)||!unique(r.targets)||r.targets.some(p=>!Number.isInteger(p)||p<1||p>12)||r.activated!==undefined&&typeof r.activated!=='boolean'||r.activated===false&&(r.targets.length||r.selectedRole)||r.ordered!==undefined&&typeof r.ordered!=='boolean'||r.abilityRoleId!==undefined&&!s.roles.some(x=>x.id===r.abilityRoleId)||r.selectedRole!==undefined&&!s.roles.some(x=>x.id===r.selectedRole)||r.ruleId!==undefined&&typeof r.ruleId!=='string'||r.position!==undefined&&(!Number.isInteger(r.position)||r.position<0||r.position>9998)||Object.keys(r).some(k=>!['id','phase','player','targets','activated','ordered','abilityRoleId','selectedRole','ruleId','position'].includes(k)))fail();
    }
    if(s.possibleSelectionRoles!==undefined){
      if(!Array.isArray(s.possibleSelectionRoles)||s.possibleSelectionRoles.length>s.phases.length||!unique(s.possibleSelectionRoles.map(x=>x?.phase)))fail();
      for(const x of s.possibleSelectionRoles)if(!x||typeof x.phase!=='string'||!s.phases.some(p=>p.id===x.phase)||!Array.isArray(x.roles)||!unique(x.roles)||x.roles.some(id=>typeof id!=='string'||!s.roles.some(r=>r.id===id))||Object.keys(x).some(k=>!['phase','roles'].includes(k)))fail();
    }
    if(s.informationMarks!==undefined){
      if(!Array.isArray(s.informationMarks)||s.informationMarks.length>24||!unique(s.informationMarks.map(m=>m?.id)))fail();
      for(const m of s.informationMarks)if(!m||typeof m.id!=='string'||!m.id||typeof m.name!=='string'||!m.name.trim()||m.name.length>80||!Number.isInteger(m.owner)||m.owner<1||m.owner>12||!['善良','邪恶','任意'].includes(m.alignment)||!Array.isArray(m.candidates)||!m.candidates.length||!unique(m.candidates)||m.candidates.some(p=>!Number.isInteger(p)||p<1||p>12)||m.fixedPlayer!==undefined&&(!Number.isInteger(m.fixedPlayer)||!m.candidates.includes(m.fixedPlayer))||Object.keys(m).some(k=>!['id','name','owner','alignment','candidates','fixedPlayer'].includes(k)))fail();
    }
    if(s.informationRoles!==undefined){if(!Array.isArray(s.informationRoles)||s.informationRoles.length>500||s.informationRoles.some(r=>!r||typeof r.name!=='string'||!r.name.trim()||r.name.length>80||!['镇民','外来者','爪牙','恶魔','旅行者'].includes(r.team)||Object.keys(r).some(k=>!['name','team'].includes(k)))||!unique(s.informationRoles.map(r=>r.name)))fail();for(const r of s.informationRoles){const actual=s.roles.find(x=>x.name===r.name);if(actual&&actual.team!==r.team)fail();}}
    if(!unique(s.roles.map(x=>x.id))||!unique(s.phases.map(x=>x.id))||!unique(s.records.map(x=>x.id)))fail();
    s.roles.forEach(r=>{if(!r||typeof r.id!=='string'||typeof r.name!=='string'||!['镇民','外来者','爪牙','恶魔','旅行者'].includes(r.team)||!r.ability)fail();const a=r.ability;for(const key of ['firstOrder','otherOrder'])if(a[key]!==undefined&&a[key]!==null&&(!Number.isInteger(a[key])||a[key]<0))fail();if(!kinds.includes(a.kind)||!s.vocab.frequencies.includes(a.frequency)||!['你选择','说书人选择','无需选择'].includes(a.choice)||![1,2,3].includes(a.quantity)||!['玩家','存活玩家','死亡玩家','自己','角色'].includes(a.scope)||!s.vocab.effects.includes(a.effect)||(a.order!==null&&(!Number.isInteger(a.order)||a.order<0))||typeof a.note!=='string')fail();});
    if(s.players.some(p=>p.claimsAreCurrent!==undefined&&typeof p.claimsAreCurrent!=='boolean'))fail();
    s.players.forEach((p,i)=>{if(p.id!==i+1||typeof p.name!=='string'||typeof p.role!=='string'||(p.role&&!s.roles.some(r=>r.id===p.role)))fail();});
    s.players.forEach(p=>{if(p.phaseClaims!==undefined&&(!p.phaseClaims||Array.isArray(p.phaseClaims)||typeof p.phaseClaims!=='object'||Object.entries(p.phaseClaims).some(([phase,id])=>!s.phases.some(x=>x.id===phase)||typeof id!=='string'||id&&!s.roles.some(r=>r.id===id))))fail();});
    s.phases.forEach((p,i)=>{const day=Math.floor(i/2)+1,type=i%2?'day':'night';if(p.type!==type||p.day!==day||p.id!==(type==='night'?'n':'d')+day)fail();});
    s.records.forEach(r=>{if(typeof r.id!=='string'||!s.players.some(p=>p.id===r.player)||!s.phases.some(p=>p.id===r.phase)||!['alignment','identity','state','action','candidate','roleType','presence','selection','alignmentRelation','distance','abnormalCount','roleEvent','guessCount','infoPair','typeOrMark','seatRelation','seatPairCount','outsiderBaseline','custom'].includes(r.kind)||!Array.isArray(r.targets)||!unique(r.targets)||!r.targets.every(id=>s.players.some(p=>p.id===id))||!['恰有','至少','至多'].includes(r.op)||!Number.isInteger(r.count)||r.count<0||r.count>r.targets.length||typeof r.value!=='string'||typeof r.note!=='string'||(!['custom','presence','distance','abnormalCount','roleEvent','guessCount','infoPair','seatRelation','seatPairCount','outsiderBaseline'].includes(r.kind)&&!r.targets.length&&!(r.kind==='selection'&&(r.selectedRole||r.value==='选择零名玩家'))))fail();});
    if(s.records.some(r=>r.ifCondition!==undefined||!root.ClockInfo.validReference(r,s.phases)))fail();
    for(const r of s.records)if(r.kind==='infoPair'){
      if(!Array.isArray(r.statements)||r.statements.length!==2||r.statements.some(x=>!x||!root.ClockInfo.pairKinds.includes(x.kind)||x.statements||x.choiceLink||x.observationId))fail();
      validate({...s,facts:[],records:root.ClockInfo.members(r).map(({observationId,...x})=>x),abilityWordsVersion:1});
    }
    for(const r of s.records){if(['candidate','roleType','presence'].includes(r.kind)&&(!Array.isArray(r.options)||!r.options.length||!r.options.every(x=>typeof x==='string')))fail();if(r.kind==='selection'&&(!Number.isInteger(r.actor)||r.actor<1||r.actor>12))fail();if(r.details!==undefined&&typeof r.details!=='string')fail();}
    for(const r of s.records){
      if(['seatRelation','seatPairCount'].includes(r.kind)&&(!['邻座','对坐'].includes(r.relation)||!Array.isArray(r.options)||r.options.length!==1||!['善良','邪恶'].includes(r.options[0])||r.targets.length))fail();
      if(r.kind==='seatRelation'&&!['存在','不存在'].includes(r.value))fail();
      if(r.kind==='seatPairCount'&&(!Number.isInteger(r.resultNumber)||r.resultNumber<0||r.resultNumber>(r.relation==='对坐'?6:12)))fail();
      if(r.kind==='outsiderBaseline'&&(!['正常','异常'].includes(r.value)||!Number.isInteger(r.baselineCount)||r.baselineCount<0||r.baselineCount>12||r.targets.length))fail();
      if(r.kind==='typeOrMark'&&(!['存在','不存在'].includes(r.value)||!Array.isArray(r.options)||!r.options.every(t=>['镇民','外来者','爪牙','恶魔','旅行者'].includes(t))||typeof r.markId!=='string'||r.markId!=='@ability'&&!(s.informationMarks||[]).some(m=>m.id===r.markId&&m.owner===r.player)))fail();
      if(r.kind==='roleType'&&(!['均属于其中之一','均不属于','包含这些'].includes(r.value)||!r.options.every(t=>['镇民','外来者','爪牙','恶魔','旅行者'].includes(t))))fail();
      if(r.kind==='alignmentRelation'&&(r.targets.length!==2||!['同一阵营','不同阵营'].includes(r.value)))fail();
      if(['distance','abnormalCount','guessCount'].includes(r.kind)&&(!Number.isInteger(r.resultNumber)||r.resultNumber<(r.kind==='distance'?1:0)||r.resultNumber>(r.kind==='distance'?6:r.kind==='guessCount'?5:12)))fail();
      if(r.kind==='distance'&&(!Array.isArray(r.options)||r.options.length!==2||r.options[0]===r.options[1]||!r.options.every(x=>['镇民','外来者','爪牙','恶魔','旅行者'].includes(x))))fail();
      if(r.kind==='roleEvent'&&(!['投过票','发起过提名','被提名','被处决','死亡'].includes(r.event)||!['有','没有'].includes(r.value)||!Array.isArray(r.options)||r.options.length!==1||!['镇民','外来者','爪牙','恶魔','旅行者'].includes(r.options[0])||!s.phases.some(p=>p.id===r.eventPhase)))fail();
      if(r.kind==='guessCount'&&(!Array.isArray(r.guesses)||!r.guesses.length||r.guesses.length>5||r.resultNumber>r.guesses.length||!r.guesses.every(g=>Number.isInteger(g.player)&&g.player>=1&&g.player<=12&&typeof g.role==='string'&&g.role)))fail();
    }
    if(s.facts===undefined)s.facts=[];
    if(!Array.isArray(s.facts))fail();
    if(s.facts.some(f=>f.referencePhase!==undefined))fail();
    if(s.facts.some(f=>f.timeScope!==undefined&&!['initial','phase'].includes(f.timeScope)))fail();
    for(const f of s.facts)if(f.ifCondition!==undefined){const c=f.ifCondition;if(f.player!==null||!c||typeof c!=='object'||Array.isArray(c)||!Number.isInteger(c.player)||c.player<1||c.player>12||!['alignment','identity','notIdentity'].includes(c.kind)||typeof c.value!=='string'||!c.value.trim()||c.kind==='alignment'&&!['善良','邪恶'].includes(c.value)||Object.keys(c).some(k=>!['player','kind','value'].includes(k)))fail();}
    if(s.facts.length){
      const allowed=['identity','alignment','candidate','roleType','presence','alignmentRelation','distance','guessCount','state'];
      if(!unique(s.facts.map(f=>f.id))||s.facts.some(f=>!allowed.includes(f.kind)||f.kind==='state'&&!['中毒','醉酒','清醒且健康','存活','死亡','受到保护'].includes(f.value)))fail();
      validate({...s,abilityWordsVersion:1,facts:[],records:s.facts.map(({ifCondition,...f})=>({...f,player:1}))});
    }
    if(s.publicLog!==undefined&&root.ClockPublic)root.ClockPublic.validate(s);
    if(s.board)root.ClockReader.validateBoard(s.board);
    if(root.ClockTags)root.ClockTags.migrate(s);
    for(const r of s.roles){const a=r.ability;if(a.rules!==undefined){if(!['none','effects','custom'].includes(a.mode)||!Array.isArray(a.rules)||a.rules.length>100)fail();for(const q of a.rules){if(!q||typeof q.id!=='string'||!['frequency','choice','scope','effect','condition','duration','limit','parameter','note'].every(k=>typeof q[k]==='string')||(!Number.isInteger(q.quantity)||q.quantity<1||q.quantity>12))fail();if(q.targetRef!==undefined&&typeof q.targetRef!=='string')fail();if(q.conditionSnapshot!==undefined&&!['行动前','每步执行前'].includes(q.conditionSnapshot))fail();if(q.steps!==undefined&&(!Array.isArray(q.steps)||q.steps.length>50||q.steps.some(step=>!step||!['id','effect','targetRef','duration'].every(k=>typeof step[k]==='string'))))fail();}}}
    for(const role of s.roles){
      const selection=role.ability.playerSelection;if(selection!==undefined&&(!selection||typeof selection!=='object'||Array.isArray(selection)||!['none','players'].includes(selection.mode)||Object.keys(selection).some(k=>!['mode','min','max','scope','excludeTravellers'].includes(k))||selection.mode==='players'&&(!Number.isInteger(selection.min)||!Number.isInteger(selection.max)||selection.min<0||selection.max<selection.min||selection.max>12||!['玩家','其他玩家','存活玩家','其他存活玩家','死亡玩家'].includes(selection.scope))||selection.excludeTravellers!==undefined&&typeof selection.excludeTravellers!=='boolean'))fail();
      const h=role.ability.honesty;if(h!==undefined&&(!h||typeof h!=='object'||Array.isArray(h)||Object.keys(h).some(k=>!['claimTypes','informationUnrestricted'].includes(k))||h.claimTypes!==undefined&&(!Array.isArray(h.claimTypes)||!unique(h.claimTypes)||h.claimTypes.some(t=>!['镇民','外来者','爪牙','恶魔','旅行者'].includes(t)))||h.informationUnrestricted!==undefined&&typeof h.informationUnrestricted!=='boolean'))fail();
      const marks=role.ability.informationMarks;
      if(marks!==undefined){
        if(!Array.isArray(marks)||marks.length>12||!unique(marks.map(m=>m?.id)))fail();
        for(const m of marks)if(!m||typeof m.id!=='string'||!m.id||typeof m.name!=='string'||!m.name.trim()||m.name.length>80||!['善良','邪恶','任意'].includes(m.alignment)||!['开局','获得时'].includes(m.eligibility)||!Array.isArray(m.types)||!m.types.length||!unique(m.types)||m.types.some(t=>!['镇民','外来者','爪牙','恶魔','旅行者'].includes(t))||!Array.isArray(m.candidates)||!m.candidates.length||!unique(m.candidates)||m.candidates.some(p=>!Number.isInteger(p)||p<1||p>12)||Object.keys(m).some(k=>!['id','name','alignment','eligibility','types','candidates'].includes(k)))fail();
      }
      if(role.ability.informationTiming!==undefined&&!['auto','both','acquired'].includes(role.ability.informationTiming))fail();
      const setup=role.setup;if(setup&&(typeof setup!=='object'||Array.isArray(setup)||setup.deltas&&(!Array.isArray(setup.deltas)||!setup.deltas.length||setup.deltas.some(n=>!Number.isInteger(n)||n< -12||n>12))))fail();
      for(const q of role.ability.rules||[]){
        if(q.quantityWhenLastCount!==undefined){const x=q.quantityWhenLastCount;if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!['count','quantity'].includes(k))||!Number.isInteger(x.count)||x.count<0||x.count>12||!Number.isInteger(x.quantity)||x.quantity<0||x.quantity>12)fail();}
        if(q.orderedTargets!==undefined&&typeof q.orderedTargets!=='boolean')fail();
        if(q.actionLife!==undefined&&!['仅存活','存活或死亡','仅死亡'].includes(q.actionLife)||q.requiresSelectionRecord!==undefined&&typeof q.requiresSelectionRecord!=='boolean')fail();
        for(const step of [q,...(q.steps||[])])if(step.optionalProtection!==undefined&&typeof step.optionalProtection!=='boolean'||step.protectionUses!==undefined&&(!Number.isInteger(step.protectionUses)||step.protectionUses<1||step.protectionUses>100))fail();
        for(const step of [q,...(q.steps||[])])if(step.durationPhases!==undefined&&(!Number.isInteger(step.durationPhases)||step.durationPhases<1||step.durationPhases>100))fail();
        if(q.predicateTime!==undefined&&!['当前阶段','前一个白天'].includes(q.predicateTime))fail();
        if(q.ignoreChoiceImpairment!==undefined&&typeof q.ignoreChoiceImpairment!=='boolean')fail();
        if(q.automaticResolution!==undefined&&typeof q.automaticResolution!=='boolean')fail();
        for(const step of [q,...(q.steps||[])])if(step.bindUntilResolved!==undefined&&typeof step.bindUntilResolved!=='boolean')fail();
        if(q.countRuleId!==undefined&&typeof q.countRuleId!=='string'||q.historyPhase!==undefined&&!['不限阶段','前一个夜晚'].includes(q.historyPhase)||q.historyDeadOnly!==undefined&&typeof q.historyDeadOnly!=='boolean')fail();
        if(q.historyRuleId!==undefined&&typeof q.historyRuleId!=='string'||q.historyMode!==undefined&&!['首次选择','上次选择'].includes(q.historyMode))fail();
        for(const step of [q,...(q.steps||[])])if(step.recipientCount!==undefined&&(!Number.isInteger(step.recipientCount)||step.recipientCount<1||step.recipientCount>12))fail();
        if(q.conditions!==undefined&&(!Array.isArray(q.conditions)||q.conditions.length>30||q.conditions.some(c=>!c||typeof c.test!=='string'||!['事件前','事件后'].includes(c.snapshot))))fail();
        if(q.sourceBound!==undefined&&!['随来源生效','独立持续','来源死亡后仍有效'].includes(q.sourceBound))fail();
        if(q.optionalActivation!==undefined&&typeof q.optionalActivation!=='boolean')fail();
        if(q.maxUses!==undefined&&(!Number.isInteger(q.maxUses)||q.maxUses<0||q.maxUses>100))fail();
        if(q.usageMemory!==undefined&&!['每次获得身份重新计数','同一玩家不刷新','随能力转移','整局共享'].includes(q.usageMemory))fail();
        if(q.position!==undefined&&(!Number.isInteger(q.position)||q.position<0||q.position>9998))fail();
        for(const step of q.steps||[])if(step.parameter!==undefined&&typeof step.parameter!=='string'||step.sourceBound!==undefined&&!['随来源生效','独立持续','来源死亡后仍有效'].includes(step.sourceBound))fail();
      }
    }
    if(s.abilityStatements!==undefined){
      if(!Array.isArray(s.abilityStatements)||s.abilityStatements.length>1000)fail();
      for(const st of s.abilityStatements){
        if(!st||!s.roles.some(r=>r.id===st.abilityRoleId)||typeof st.ruleId!=='string'||!['alignment','identity','candidate','roleType','presence','alignmentRelation','distance','guessCount','state','seatRelation','seatPairCount','outsiderBaseline'].includes(st.kind)||st.referencePhase||st.choiceLink||st.ifCondition)fail();
        const probe=JSON.parse(JSON.stringify(s));delete probe.abilityStatements;probe.records=[st];probe.facts=[];validate(probe);
      }
    }
    for(const r of s.records)if(r.timingRoleId!==undefined&&!s.roles.some(role=>role.id===r.timingRoleId))fail();
    for(const r of s.records){if(r.position!==undefined&&(!Number.isInteger(r.position)||r.position<0||r.position>9998))fail();for(const ref of [r,r.choiceLink].filter(Boolean)){if(ref.selectedRole!==undefined&&!s.roles.some(role=>role.id===ref.selectedRole))fail();}for(const ref of [r,r.choiceLink].filter(Boolean))if(ref.ruleId!==undefined&&typeof ref.ruleId!=='string'||ref.abilityRoleId!==undefined&&!s.roles.some(role=>role.id===ref.abilityRoleId))fail();}
    for(const r of s.records){const link=r.choiceLink;if(link&&(!Number.isInteger(link.actor)||link.actor<1||link.actor>12||!Array.isArray(link.targets)||!link.targets.length||link.targets.some(p=>!Number.isInteger(p)||p<1||p>12)||link.options!==undefined&&(!Array.isArray(link.options)||link.options.some(n=>typeof n!=='string'))))fail();}
    if(root.ClockLegacyAbilities)root.ClockLegacyAbilities.migrate(s);
    return s;
  }
  root.ClockModel={claimAt:root.ClockInfo.claimAt,fresh,applyBoard,phaseLabel,nextPhase,validate,kinds};
  if(typeof module!=='undefined')module.exports=root.ClockModel;
})(globalThis);

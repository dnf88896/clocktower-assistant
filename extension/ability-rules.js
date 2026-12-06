(function(root){
  'use strict';
  const effects=['首次死亡改为假死','解除引用绑定状态','按死亡来源保护','记录选择','跳过主动行动','被识别为指定角色／阵营','获得指定角色的能力','失去额外能力','替代本夜死亡结算','可能会死亡','中毒','醉酒','解除中毒','解除醉酒','死亡','复活','不会死亡','保护免受恶魔伤害','死亡延迟至黎明','无视保护死亡','限制当晚死亡来源','必定获得错误信息','必定获得正确信息','交换角色','交换阵营','交换角色和阵营','改变角色','改变阵营','改变角色类型','取消本次死亡','保留能力','阻止善良阵营获胜','阻止邪恶阵营获胜','使邪恶阵营获胜','使目标阵营落败'];
  const frequencies=['每夜首次被玩家能力选择时','首夜','每晚','每晚（首夜除外）','你的首个夜晚','每个白天','每个黎明','你的首个白天','白天结束时','持续生效','得知自己死亡时','死亡时','死亡后的当晚立即','夜晚死亡时','被恶魔杀死时','恶魔死亡后','任意玩家死亡前','任意玩家死亡后'];
  const scopes=['此前生效绑定玩家','左右最近存活玩家','此前所选玩家','玩家','其他玩家','存活玩家','存活的其他玩家','死亡玩家','善良玩家','其他善良玩家','邪恶玩家','非恶魔玩家','存活爪牙','指定角色','邻近玩家','对座玩家','左右各最近一名镇民','全部镇民','全部玩家','对立阵营玩家','非旅行者的其他玩家','自己','事件中的玩家'];
  const refs=['所选玩家','使用者与所选玩家','能力使用者（行动前）','本次第一个所选玩家','本次第二个所选玩家','事件中的玩家','事件来源','持有所选角色的玩家'];
  const conditions=['前一个白天无人死亡','此前夜晚累计击杀大于上一夜编号','所选玩家均为善良','死亡原因为处决','目标不是所选角色','命题成立','命题不成立','前一个白天有指定类型死亡','无额外条件','目标为善良阵营','目标为邪恶阵营','目标为镇民','目标为恶魔','目标为爪牙','目标为外来者','目标角色在场','指定角色不在场','指定角色存活','存活人数达到要求','存活人数只剩指定数量','目标因恶魔能力死亡','死亡玩家满足条件','双方均存活','本能力将导致目标死亡','当前没有存活恶魔','创造了恶魔','已选择指定次数','白天无人被处决'];
  const durations=['持续指定阶段数','下一个夜晚','下个白天','立即','当晚','直到下个黄昏','直到下次选择','接下来的游戏时间','直到自身死亡','即使自身已死亡','下个白天和夜晚','延迟至黎明'];
  const limits=['无额外限制','每局限一次','可以多次','不能重复选择','不能与上次相同','共两次','限次能力不刷新','继承使用记录','每局仅成功转化一次','每局仅成功一次（整局共享）','不能选择其他恶魔'];
  const choices=['你选择','你可以选择','说书人选择','恶魔选择','事件中的玩家选择','无需选择'];
  const number=x=>{const m=String(x??'').match(/[+\-]?\d+/);return m?Number(m[0]):null;};
  const steps=q=>[{effect:q.effect,targetRef:q.targetRef||'所选玩家',duration:q.duration,parameter:q.parameter||'',sourceBound:q.sourceBound||'随来源生效',recipientCount:q.recipientCount,durationPhases:q.durationPhases,optionalProtection:q.optionalProtection,protectionUses:q.protectionUses,bindUntilResolved:q.bindUntilResolved},...(q.steps||[]).map(s=>({...s,parameter:s.parameter??q.parameter??'',sourceBound:s.sourceBound||q.sourceBound||'随来源生效'}))];
  function normalize(q){
    const out={...q,steps:(q.steps||[]).map(s=>({...s,effect:s.effect==='无法死亡'?'不会死亡':s.effect}))};
    if(out.effect==='无法死亡')out.effect='不会死亡';
    if(out.choice==='被选玩家选择')out.choice='事件中的玩家选择';
    if(out.frequency==='恶魔死亡时')out.frequency='恶魔死亡后';
    if(out.scope==='邻近镇民')out.scope='左右各最近一名镇民';
    if(['白天','每天'].includes(out.frequency))out.frequency='每个白天';
    if(['每局一次（白天）','每局一次（夜晚）'].includes(out.frequency)){out.frequency=out.frequency.includes('白天')?'每个白天':'每晚';out.maxUses=Math.min(out.maxUses??1,1);}
    return out;
  }
  function check(input,roles=[]){
    const q=normalize(input),why=[];
    for(const [field,values,label] of [['frequency',frequencies,'生效时间'],['scope',scopes,'目标范围'],['condition',conditions,'条件'],['limit',limits,'使用限制'],['choice',choices,'选择方式']])if(!values.includes(q[field]))why.push(label+'：'+q[field]);
    if(!['恰好','至多','至少'].includes(q.quantityOp||'恰好')||!Number.isInteger(q.quantity)||q.quantity<1||q.quantity>12)why.push('目标数量无效');
    for(const s of steps(q)){
      if(!effects.includes(s.effect))why.push('效果：'+s.effect);
      if(s.condition&&['命题成立','命题不成立','目标不是所选角色'].includes(s.condition))why.push('命题／所选角色比较目前须设为主条件');
      if(s.condition&&s.condition!=='无额外条件')why.push(...check({...q,steps:[],effect:s.effect,targetRef:s.targetRef,duration:s.duration,parameter:s.parameter,condition:s.condition,conditionValue:s.conditionValue,conditionSnapshot:'每步执行前'},roles).map(x=>'后续效果条件：'+x));
      if(s.effect==='替代本夜死亡结算'&&s.parameter!=='按公共记录'&&(!/^\d+$/.test(String(s.parameter))||Number(s.parameter)>12))why.push('替代本夜死亡结算参数须为“按公共记录”或0至12的死亡人数');
      if(s.effect==='替代本夜死亡结算'&&['每个白天','你的首个白天','白天结束时'].includes(q.frequency))why.push('替代本夜死亡结算只能在夜间使用');
      if(s.recipientCount!==undefined&&(!Number.isInteger(s.recipientCount)||s.recipientCount<1||s.recipientCount>12))why.push('效果承受人数须为1至12');
      if(s.duration==='持续指定阶段数'&&(!Number.isInteger(s.durationPhases)||s.durationPhases<1||s.durationPhases>100))why.push('持续阶段数须为1至100');
      if(s.duration==='下一个夜晚'&&!['死亡','无视保护死亡','死亡延迟至黎明'].includes(s.effect))why.push('下一个夜晚目前用于延迟死亡');
      if(s.recipientCount!==undefined&&['持续生效','每夜首次被玩家能力选择时','任意玩家死亡前'].includes(q.frequency))why.push('效果承受者二次选取须用于可分支的行动或死亡后触发');
      if(s.effect==='跳过主动行动'&&s.parameter&&!['目标当前角色','全部主动能力'].includes(s.parameter)&&roles.length&&!roles.some(r=>r.id===s.parameter||r.name===s.parameter))why.push('主动行动抑制参数须为目标当前角色、全部主动能力或现有角色');
      if(s.effect==='首次死亡改为假死'&&(s.optionalProtection||s.protectionUses!==undefined&&s.protectionUses!==1))why.push('首次假死使用一次，且不能选择放弃');
      if(s.effect==='按死亡来源保护'&&!['全部死亡','处决','恶魔能力','其他能力'].includes(s.parameter))why.push('保护来源须为全部死亡、处决、恶魔能力或其他能力');
      if(s.optionalProtection!==undefined&&typeof s.optionalProtection!=='boolean')why.push('可选保护须为布尔值');
      if(s.protectionUses!==undefined&&(!Number.isInteger(s.protectionUses)||s.protectionUses<1||s.protectionUses>100))why.push('保护次数须为1至100');
      if(!refs.includes(s.targetRef))why.push('效果对象：'+s.targetRef);
      if(!durations.includes(s.duration))why.push('持续时间：'+s.duration);
      if(s.duration==='延迟至黎明'&&!['死亡','无视保护死亡','死亡延迟至黎明'].includes(s.effect))why.push('延迟至黎明须用于死亡结算；状态效果请选择明确的有效区间');
      if(!['随来源生效','独立持续','来源死亡后仍有效'].includes(s.sourceBound))why.push('效果来源约束无效');
      if(s.effect==='改变阵营'&&!['善良','邪恶','事件来源的阵营'].includes(s.parameter))why.push('改变阵营参数须为善良或邪恶');
      if(s.effect==='改变角色类型'&&!['镇民','外来者','爪牙','恶魔','旅行者'].includes(s.parameter))why.push('改变角色类型参数须为角色类型');
      const dynamic=['本次选择的角色','能力使用者行动前角色','事件中的角色','本次第一个所选玩家行动前角色'];
      if(['改变角色','获得指定角色的能力'].includes(s.effect)&&s.parameter&&!dynamic.includes(s.parameter)&&Array.isArray(roles)&&roles.length&&!roles.some(r=>r.id===s.parameter||r.name===s.parameter))why.push('找不到效果参数对应的角色：'+s.parameter);
      if(s.effect==='被识别为指定角色／阵营'&&s.parameter&&!['善良','邪恶','镇民','外来者','爪牙','恶魔','旅行者',...dynamic].includes(s.parameter)&&Array.isArray(roles)&&roles.length&&!roles.some(r=>r.id===s.parameter||r.name===s.parameter))why.push('识别参数须为阵营、类型或现有角色');

      if(['改变角色','改变阵营','改变角色类型','限制当晚死亡来源','被识别为指定角色／阵营','获得指定角色的能力'].includes(s.effect)&&!String(s.parameter).trim())why.push(s.effect+'需要填写参数');
      if(['交换角色','交换阵营','交换角色和阵营','改变角色','改变阵营','改变角色类型','复活','取消本次死亡','使邪恶阵营获胜','使目标阵营落败'].includes(s.effect)&&!['立即','接下来的游戏时间'].includes(s.duration))why.push(s.effect+'是即时变化；临时变化后自动恢复尚未接通，请选立即或接下来的游戏时间');
    }
    if(q.conditionSnapshot&&!['行动前','每步执行前'].includes(q.conditionSnapshot))why.push('条件快照无效');
    for(const c of q.conditions||[]){
      if(!['存活人数至少','存活恶魔数量','目标类型','事件玩家类型','事件玩家为目标','来源是自己'].includes(c.test))why.push('组合条件：'+c.test);
      if(['存活人数至少','存活恶魔数量'].includes(c.test)&&(!Number.isInteger(Number(c.value))||Number(c.value)<0||Number(c.value)>12))why.push('附加人数条件须为0至12');
      if(['目标类型','事件玩家类型'].includes(c.test)&&!['镇民','外来者','爪牙','恶魔','旅行者'].includes(c.value))why.push('附加目标类型无效');
      if(!['事件前','事件后'].includes(c.snapshot))why.push('附加条件须指定事件前或事件后');
    }
    if(q.choice==='无需选择'&&!['自己','事件中的玩家','此前所选玩家','此前生效绑定玩家','邻近玩家','左右最近存活玩家','左右各最近一名镇民','全部镇民','全部玩家','非旅行者的其他玩家'].includes(q.scope))why.push('无需选择时必须指定确定的目标范围');
    if(q.choice==='无需选择'&&['邻近玩家','左右各最近一名镇民'].includes(q.scope)&&q.quantity!==2)why.push('左右两侧的确定目标须填2名；若只取一侧，请选择由玩家或说书人选择1名');
    if(q.choice==='无需选择'&&['自己','事件中的玩家'].includes(q.scope)&&q.quantity!==1)why.push('自身或单个事件对象须填1名');
    if(q.frequency==='任意玩家死亡前'&&q.choice!=='无需选择')why.push('死亡前替代目前须使用确定目标，不能在替代中增加选择');
    if(q.frequency==='持续生效'&&(q.choice!=='无需选择'||q.roleChoice||q.optionalActivation))why.push('持续生效必须使用确定对象；需要选择时请用行动触发并设置持续时间');
    if(steps(q).some(s=>s.targetRef==='持有所选角色的玩家')&&!q.roleChoice)why.push('持有所选角色的玩家需要启用额外角色选择');
    if(q.frequency==='持续生效'&&steps(q).some(s=>!['首次死亡改为假死','按死亡来源保护','中毒','醉酒','解除中毒','解除醉酒','不会死亡','保护免受恶魔伤害','必定获得错误信息','必定获得正确信息','限制当晚死亡来源','阻止善良阵营获胜','阻止邪恶阵营获胜','被识别为指定角色／阵营'].includes(s.effect)))why.push('持续生效只能组合持续状态效果；即时效果请使用事件触发');
    if(q.choice==='事件中的玩家选择'&&!['得知自己死亡时','死亡时','死亡后的当晚立即','夜晚死亡时','被恶魔杀死时','任意玩家死亡后','恶魔死亡后'].includes(q.frequency))why.push('被选玩家选择目前需要事件中的玩家作为选择者');
    if(q.steps&&q.steps.some(s=>s.effect==='取消本次死亡')&&q.frequency!=='任意玩家死亡前'||q.effect==='取消本次死亡'&&q.frequency!=='任意玩家死亡前')why.push('取消死亡须用于死亡前事件');
    if(steps(q).some(s=>s.effect==='限制当晚死亡来源'&&!['恶魔能力','其他能力','处决','demon','ability','execution'].includes(s.parameter)))why.push('死亡来源参数须为恶魔能力、其他能力或处决');
    if(steps(q).some(s=>s.parameter==='事件来源的阵营')&&q.frequency!=='每夜首次被玩家能力选择时')why.push('事件来源的阵营须用于被玩家能力选择事件');
    if(q.ignoreChoiceImpairment!==undefined&&typeof q.ignoreChoiceImpairment!=='boolean')why.push('无视选择触发造成的新失能须为布尔值');
    if(q.frequency==='每夜首次被玩家能力选择时'&&(q.choice!=='无需选择'||q.scope!=='自己'||q.optionalActivation))why.push('首次被选择触发须自身、无需选择且不可放弃');
    if(q.position!==undefined&&(!Number.isInteger(q.position)||q.position<0||q.position>9998))why.push('行动节点必须为0至9998');
    if(['每个白天','你的首个白天'].includes(q.frequency)&&q.position===undefined)why.push('自由白天发动的时点尚未自动搜索，请填写本模型采用的行动节点');
    if(q.scope==='此前生效绑定玩家'&&!q.historyRuleId)why.push('生效绑定范围须指定来源规则');
    if(q.automaticResolution!==undefined&&typeof q.automaticResolution!=='boolean')why.push('自动结算须为布尔值');
    if(q.automaticResolution&&(q.choice!=='无需选择'||q.optionalActivation||q.roleChoice))why.push('自动结算须无需选择且不可选择不发动');
    for(const step of steps(q)){
      if(step.bindUntilResolved!==undefined&&typeof step.bindUntilResolved!=='boolean')why.push('绑定至结算须为布尔值');
      if(step.bindUntilResolved&&(!['中毒','醉酒'].includes(step.effect)||!['接下来的游戏时间','直到自身死亡','即使自身已死亡'].includes(step.duration)))why.push('绑定至结算须用于持续中毒或醉酒');
      if(step.effect==='解除引用绑定状态'&&(!q.historyRuleId||q.scope!=='此前生效绑定玩家'))why.push('解除引用绑定状态须引用生效绑定范围及来源规则');
    }
    if(q.scope==='此前所选玩家'&&(!q.historyRuleId||!['首次选择','上次选择'].includes(q.historyMode||'首次选择')))why.push('历史目标须指定选择规则和首次／上次选择');
    if(q.condition==='目标不是所选角色'&&!q.roleChoice)why.push('角色比较条件需要额外选择角色');
    if(['命题成立','命题不成立'].includes(q.condition)&&!['当前阶段','前一个白天'].includes(q.predicateTime||'当前阶段'))why.push('命题时点无效');
    if(q.actionLife!==undefined&&!['仅存活','存活或死亡','仅死亡'].includes(q.actionLife))why.push('行动者生死条件无效');
    if(q.requiresSelectionRecord!==undefined&&typeof q.requiresSelectionRecord!=='boolean')why.push('需要已录入选择须为布尔值');
    if(q.quantityWhenLastCount!==undefined){const x=q.quantityWhenLastCount;if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!['count','quantity'].includes(k))||!Number.isInteger(x.count)||x.count<0||x.count>12||!Number.isInteger(x.quantity)||x.quantity<0||x.quantity>12)why.push('历史选择数量规则无效');if(q.choice==='无需选择'||q.choice==='你可以选择'||q.optionalActivation)why.push('历史数量规则须使用实际选择；零人请用数量至多，不用不发动');}
    if(q.quantityWhenLastCount&&q.usageMemory&&q.usageMemory!=='随能力转移')why.push('历史数量规则的记忆须随能力实例转移');
    if(q.orderedTargets!==undefined&&typeof q.orderedTargets!=='boolean')why.push('目标顺序须为布尔值');
    if(q.orderedTargets&&(q.quantity>3||(q.quantityWhenLastCount?.quantity??0)>3||q.quantityOp==='至少'))why.push('完整有序目标目前最多支持3名');
    if(q.condition==='此前夜晚累计击杀大于上一夜编号'&&!String(q.countRuleId||q.historyRuleId||''))why.push('累计击杀条件须指定来源规则');
    if(q.countRuleId!==undefined&&typeof q.countRuleId!=='string')why.push('击杀计数来源规则无效');
    if(q.historyPhase!==undefined&&!['不限阶段','前一个夜晚'].includes(q.historyPhase))why.push('历史选择阶段无效');
    if(q.historyDeadOnly!==undefined&&typeof q.historyDeadOnly!=='boolean')why.push('历史目标死亡限制须为布尔值');
    if(q.historyRuleId!==undefined&&typeof q.historyRuleId!=='string')why.push('历史选择规则标识无效');
    if(q.condition==='前一个白天有指定类型死亡'&&!['镇民','外来者','爪牙','恶魔','旅行者'].includes(q.conditionValue))why.push('历史死亡条件须指定角色类型');
    if(q.scope==='指定角色'&&!String(q.scopeParameter??q.parameter??'').trim())why.push('指定角色的目标范围需要填写角色参数');
    if(['目标角色在场','指定角色不在场','指定角色存活'].includes(q.condition)&&!String(q.conditionParameter??q.parameter??'').trim())why.push('角色在场条件需要填写角色参数');
    if(q.condition==='指定角色存活'&&String(q.conditionParameter??q.parameter??'').trim()&&roles.length&&!roles.some(r=>r.id===(q.conditionParameter??q.parameter)||r.name===(q.conditionParameter??q.parameter)))why.push('指定角色存活需要选择当前角色库中的角色');
    if(['存活人数达到要求','存活人数只剩指定数量','已选择指定次数'].includes(q.condition)){const n=number(q.conditionValue===undefined||q.conditionValue===''?q.parameter:q.conditionValue);if(n===null||n<0||n>(q.condition==='已选择指定次数'?100:12))why.push('数量条件需要填写有效数值');}
    if(q.optionalActivation!==undefined&&typeof q.optionalActivation!=='boolean')why.push('可选择不发动须为布尔值');
    if(q.maxUses!==undefined&&(!Number.isInteger(q.maxUses)||q.maxUses<0||q.maxUses>100))why.push('最多发动次数须为0至100');
    if(q.usageMemory!==undefined&&!['每次获得身份重新计数','同一玩家不刷新','随能力转移','整局共享'].includes(q.usageMemory))why.push('次数记录范围无效');
    if(q.roleChoice&&!['非旅行者角色','不在场的非旅行者角色','镇民或外来者角色','镇民角色'].includes(q.roleChoice))why.push('额外角色选择范围无效');
    if(!q.roleChoice&&(q.parameter==='本次选择的角色'||steps(q).some(s=>s.parameter==='本次选择的角色')))why.push('引用本次选择的角色时，须启用额外角色选择');
    const playerEvent=['每夜首次被玩家能力选择时','得知自己死亡时','死亡时','死亡后的当晚立即','夜晚死亡时','被恶魔杀死时','恶魔死亡后','任意玩家死亡前','任意玩家死亡后'].includes(q.frequency);
    if(!playerEvent&&(q.scope==='事件中的玩家'||steps(q).some(s=>['事件中的玩家','事件来源'].includes(s.targetRef)||s.parameter==='事件中的角色')))why.push('事件对象引用须使用对应的事件触发时机');
    return [...new Set(why)];
  }
  // Shared temporal semantics. Both executors use the same exclusive end.
  function effectEnd(state,pi,duration,at=pi*10000,durationPhases){
    if(duration==='持续指定阶段数')return (pi+durationPhases)*10000;
    if(duration==='立即')return at+1;
    if(duration==='当晚')return (pi+(state.phases[pi].type==='night'?1:2))*10000;
    if(duration==='直到下个黄昏'){let j=pi+1;while(j<state.phases.length&&state.phases[j].type!=='night')j++;return j*10000;}
    if(duration==='下个白天'){let j=pi+1;while(j<state.phases.length&&state.phases[j].type!=='day')j++;return (j+1)*10000;}
    if(duration==='下个白天和夜晚'){let j=pi+1;while(j<state.phases.length&&state.phases[j].type!=='day')j++;return Math.min(state.phases.length,j+2)*10000;}
    return null;
  }
  function ruleIR(q){return {version:1,id:q.id,frequency:q.frequency,conditionSnapshot:q.conditionSnapshot,steps:steps(q).map((s,index)=>({...s,index,impairsAbility:['中毒','醉酒'].includes(s.effect),independent:s.sourceBound==='独立持续',allowDead:s.sourceBound==='来源死亡后仍有效'||s.duration==='即使自身已死亡',conditional:!!s.condition&&s.condition!=='无额外条件'||!!s.conditions?.length}))};}
  function compile(role,roles=[]){
    const a=role.ability||{},all=a.mode==='effects'?(a.rules||[]).map(normalize):[],invalidHistory=new Set(all.filter(q=>[q.historyRuleId,q.countRuleId].some(id=>id&&!all.some(x=>x.id===id))).map(q=>q.id)),supported=all.filter(q=>!invalidHistory.has(q.id)&&!check(q,roles).length);
    return {honesty:a.honesty||{},informationMarks:a.informationMarks||[],rules:supported.filter(q=>!['持续生效','每夜首次被玩家能力选择时','任意玩家死亡前','任意玩家死亡后','得知自己死亡时','死亡时','死亡后的当晚立即','夜晚死亡时','被恶魔杀死时','恶魔死亡后'].includes(q.frequency)),passives:supported.filter(q=>q.frequency==='持续生效'),triggers:supported.filter(q=>['每夜首次被玩家能力选择时','任意玩家死亡前','任意玩家死亡后','得知自己死亡时','死亡时','死亡后的当晚立即','夜晚死亡时','被恶魔杀死时','恶魔死亡后'].includes(q.frequency)),allRules:supported,completeChoices:all.length>0&&supported.length===all.length,unsupported:all.flatMap((q,i)=>[...check(q,roles),...(invalidHistory.has(q.id)?['找不到历史选择来源规则']:[])].map(s=>'第'+(i+1)+'条影响：'+s)).concat(a.mode==='custom'&&a.rules?.length?['保存的影响组合处于人工参考模式，不执行']:[])};
  }
  root.ClockRules={effectEnd,ruleIR,normalize,effects,frequencies,scopes,refs,conditions,durations,limits,choices,steps,check,compile,number};
  if(typeof module!=='undefined')module.exports=root.ClockRules;
})(globalThis);

(function(root){
  'use strict';
  // One-time DATA migration only. The solver never imports this module or
  // dispatches skills by these names. Edited v1 word rules are never overwritten.
  const q=(id,frequency,scope,effect,extra={})=>({id,frequency,choice:'你选择',quantityOp:'恰好',quantity:1,scope,effect,condition:'无额外条件',duration:'立即',limit:'无额外限制',parameter:'',note:'',targetRef:'所选玩家',conditionSnapshot:'行动前',steps:[],...extra});
  const templates={
    '舞蛇人':()=>[q('legacy-exchange','每晚','存活玩家','交换角色和阵营',{targetRef:'使用者与所选玩家',condition:'目标为恶魔',steps:[{id:'lasting-impair',effect:'中毒',targetRef:'所选玩家',duration:'接下来的游戏时间',sourceBound:'独立持续'}]})],
    '方古':()=>[q('legacy-attack','每晚（首夜除外）','玩家','死亡'),q('legacy-replace','任意玩家死亡前','事件中的玩家','取消本次死亡',{choice:'无需选择',condition:'本能力将导致目标死亡',conditions:[{test:'目标类型',value:'外来者',snapshot:'事件前'}],limit:'每局仅成功一次（整局共享）',steps:[{id:'become',effect:'改变角色',targetRef:'所选玩家',duration:'立即',parameter:'能力使用者行动前角色'},{id:'alignment',effect:'改变阵营',targetRef:'所选玩家',duration:'立即',parameter:'邪恶'},{id:'instead',effect:'死亡',targetRef:'能力使用者（行动前）',duration:'立即'}]})],
    '红唇女郎':()=>[q('legacy-inherit','恶魔死亡后','自己','改变角色',{choice:'无需选择',parameter:'事件中的角色',conditions:[{test:'存活人数至少',value:5,snapshot:'事件前'},{test:'存活恶魔数量',value:0,snapshot:'事件后'}]})],
    '投毒者':()=>[q('legacy-poison','每晚','玩家','中毒',{duration:'直到下个黄昏'})],
    '僧侣':()=>[q('legacy-protect','每晚（首夜除外）','其他玩家','保护免受恶魔伤害',{duration:'当晚'})],
    '诺-达鲺':()=>[q('legacy-attack','每晚（首夜除外）','玩家','死亡'),q('legacy-adjacent','持续生效','左右各最近一名镇民','中毒',{choice:'无需选择',quantity:2,duration:'直到自身死亡'})],
    '涡流':()=>[q('legacy-attack','每晚（首夜除外）','玩家','死亡')],
    '士兵':()=>[q('legacy-self-protect','持续生效','自己','保护免受恶魔伤害',{choice:'无需选择',duration:'直到自身死亡'})]
  };
  const labels=['条件交换与独立持续中毒','夜间攻击与死亡替代转化','死亡事件接续角色','每晚投毒','夜间保护其他玩家','夜间攻击与邻近持续中毒','普通夜间攻击','持续自身保护'];
  const templateList=Object.values(templates).map((make,i)=>({label:labels[i],make}));
  templateList.push({label:'每夜两次攻击；累计击杀超过上一夜编号时可复活历史目标（先复活）',make:()=>[q('generic-history-revive','每晚（首夜除外）','此前所选玩家','复活',{choice:'说书人选择',optionalActivation:true,historyRuleId:'generic-counted-attack',countRuleId:'generic-counted-attack',historyMode:'上次选择',historyPhase:'前一个夜晚',historyDeadOnly:true,condition:'此前夜晚累计击杀大于上一夜编号'}),q('generic-counted-attack','每晚（首夜除外）','玩家','死亡',{quantity:2,orderedTargets:true})]});
  templateList.push({label:'选择角色、获得其能力并使原持有者醉酒',make:()=>[q('generic-borrow','每晚','自己','获得指定角色的能力',{choice:'你可以选择',roleChoice:'镇民或外来者角色',parameter:'本次选择的角色',targetRef:'能力使用者（行动前）',duration:'接下来的游戏时间',maxUses:1,usageMemory:'随能力转移',steps:[{id:'matching-holder',effect:'醉酒',targetRef:'持有所选角色的玩家',duration:'接下来的游戏时间',sourceBound:'随来源生效'}]})]});
  templateList.push({label:'选择不在场角色并改变目标；新增恶魔后按公共记录结算死亡',make:()=>[q('generic-transform','每晚（首夜除外）','玩家','改变角色',{roleChoice:'不在场的非旅行者角色',parameter:'本次选择的角色',steps:[{id:'replace-night',effect:'替代本夜死亡结算',targetRef:'能力使用者（行动前）',duration:'当晚',parameter:'按公共记录',condition:'创造了恶魔'}]})]});
  templateList.push({label:'指定角色存活时阻止获胜（默认自身／善良）',make:role=>[q('generic-alive-win-block','持续生效','自己','阻止善良阵营获胜',{choice:'无需选择',condition:'指定角色存活',conditionParameter:role?.id||'',duration:'接下来的游戏时间',sourceBound:'随来源生效'})]});
  templateList.push({label:'死亡后的当晚立即，由恶魔选择两人交换角色',make:()=>[q('generic-death-night-swap','死亡后的当晚立即','玩家','交换角色',{choice:'恶魔选择',quantity:2,optionalActivation:true,limit:'不能选择其他恶魔'})]});
  for(const [label,values]of [['按邪恶阵营及爪牙／恶魔类型登记',['邪恶','爪牙','恶魔']],['按善良阵营及镇民／外来者类型登记',['善良','镇民','外来者']]])templateList.push({label,make:()=>values.map((parameter,i)=>q('generic-registration-'+parameter+'-'+i,'持续生效','自己','被识别为指定角色／阵营',{choice:'无需选择',parameter,duration:'接下来的游戏时间',sourceBound:'来源死亡后仍有效'}))});
  templateList.push({label:'前一个白天指定类型死亡，夜间选择一人死亡',make:()=>[q('generic-history-attack','每晚（首夜除外）','玩家','死亡',{condition:'前一个白天有指定类型死亡',conditionValue:'外来者'})]});
  templateList.push({label:'首次选择绑定目标，该目标被恶魔杀死时自身死亡',make:()=>[q('generic-bind','你的首个夜晚','善良玩家','记录选择',{choice:'说书人选择'}),q('generic-bound-death','任意玩家死亡后','此前所选玩家','死亡',{choice:'无需选择',historyRuleId:'generic-bind',historyMode:'首次选择',condition:'目标因恶魔能力死亡',conditions:[{test:'事件玩家为目标',value:1,snapshot:'事件前'}],targetRef:'能力使用者（行动前）'})]});
  templateList.push({label:'自身或所选玩家之一醉酒，自身持续免死',make:()=>[q('generic-one-drunk','每晚','存活玩家','醉酒',{targetRef:'使用者与所选玩家',recipientCount:1,duration:'直到下个黄昏'}),q('generic-self-shield','持续生效','自己','不会死亡',{choice:'无需选择',duration:'接下来的游戏时间'})]});
  templateList.push({label:'选择恶魔，跳过当晚自身角色主动行动',make:()=>[q('generic-suppress','每晚（首夜除外）','玩家','跳过主动行动',{condition:'目标为恶魔',duration:'当晚',limit:'不能与上次相同',parameter:'目标当前角色'})]});
  templateList.push({label:'选择玩家并猜角色，猜错则自己死亡',make:()=>[q('generic-guess-death','每晚（首夜除外）','玩家','死亡',{roleChoice:'非旅行者角色',condition:'目标不是所选角色',targetRef:'能力使用者（行动前）'})]});
  templateList.push({label:'前一个白天声明命题为真，夜间选择一人死亡',make:()=>[q('generic-statement-death','每晚（首夜除外）','玩家','死亡',{choice:'说书人选择',condition:'命题成立',predicateTime:'前一个白天'})]});
  templateList.push({label:'每局一次选择角色，使一名持有者醉酒六阶段',make:()=>[q('generic-six-phase-drunk','每晚','自己','醉酒',{choice:'你可以选择',optionalActivation:true,roleChoice:'非旅行者角色',targetRef:'持有所选角色的玩家',recipientCount:1,duration:'持续指定阶段数',durationPhases:6,maxUses:1})]});
  templateList.push({label:'死者白天选择善良目标，下个夜晚死亡（仅按已录选择执行）',make:()=>[q('generic-dead-day-choice','每个白天','存活玩家','死亡',{position:9998,actionLife:'仅死亡',requiresSelectionRecord:true,maxUses:1,condition:'目标为善良阵营',duration:'下一个夜晚'})]});
  templateList.push({label:'爪牙因处决死亡后，其他非旅行者醉酒至明天黄昏',make:()=>[q('generic-execution-minion-drunk','任意玩家死亡后','非旅行者的其他玩家','醉酒',{choice:'无需选择',quantity:12,condition:'死亡原因为处决',conditions:[{test:'事件玩家类型',value:'爪牙',snapshot:'事件前'}],duration:'持续指定阶段数',durationPhases:3})]});
  templateList.push({label:'恶魔因处决死亡后，持续阻止善良获胜',make:()=>[q('generic-executed-demon-block','任意玩家死亡后','自己','阻止善良阵营获胜',{choice:'无需选择',condition:'死亡原因为处决',conditions:[{test:'事件玩家类型',value:'恶魔',snapshot:'事件前'}],duration:'接下来的游戏时间'})]});
  templateList.push({label:'按每晚顺序自身可能死亡',make:()=>[q('generic-night-possible-death','每晚','自己','可能会死亡',{choice:'无需选择',duration:'立即'})]});
  templateList.push({label:'两名最近存活邻座均善良时免死',make:()=>[q('generic-neighbour-shield','持续生效','左右最近存活玩家','不会死亡',{choice:'无需选择',quantity:2,condition:'所选玩家均为善良',duration:'接下来的游戏时间'})]});
  templateList.push({label:'善良玩家的处决死亡可选保护',make:()=>[q('generic-optional-execution-shield','持续生效','全部玩家','按死亡来源保护',{choice:'无需选择',quantity:12,condition:'目标为善良阵营',parameter:'处决',optionalProtection:true,duration:'接下来的游戏时间'})]});
  templateList.push({label:'每晚选择不同存活目标，仅保护次日处决',make:()=>[q('generic-next-day-execution-shield','每晚','存活玩家','按死亡来源保护',{parameter:'处决',duration:'下个白天',limit:'不能与上次相同'})]});
  templateList.push({label:'自身首次死亡保护，可被无视保护穿透',make:()=>[q('generic-first-death-shield','持续生效','自己','按死亡来源保护',{choice:'无需选择',parameter:'全部死亡',protectionUses:1,usageMemory:'随能力转移',duration:'接下来的游戏时间'})]});
  templateList.push({label:'上次实际选择零人后，本次必须有序选择三人死亡',make:()=>[q('generic-charged-attack','每晚（首夜除外）','玩家','死亡',{quantity:1,quantityOp:'至多',quantityWhenLastCount:{count:0,quantity:3},orderedTargets:true,usageMemory:'随能力转移'})]});
  templateList.push({label:'每夜施毒并绑定；随后结算此前生效目标死亡并解除该来源状态',make:()=>[
    q('generic-bound-poison','每晚','玩家','中毒',{duration:'接下来的游戏时间',bindUntilResolved:true}),
    q('generic-bound-settle','每晚','此前生效绑定玩家','死亡',{choice:'无需选择',automaticResolution:true,historyRuleId:'generic-bound-poison',quantity:12,steps:[{id:'release-binding',effect:'解除引用绑定状态',targetRef:'所选玩家',duration:'立即',parameter:'保留死亡触发信息状态'}]})
  ]});
  templateList.push({label:'每夜首次被玩家能力选择：使选择者醉酒并跟随其阵营（允许谎报）',honesty:{claimTypes:['镇民','外来者','爪牙','恶魔'],informationUnrestricted:true},make:()=>[
    q('generic-first-player-choice','每夜首次被玩家能力选择时','自己','醉酒',{choice:'无需选择',targetRef:'事件来源',duration:'直到下个黄昏',steps:[{id:'follow-chooser',effect:'改变阵营',targetRef:'能力使用者（行动前）',duration:'立即',parameter:'事件来源的阵营'}]})
  ]});
  templateList.push({label:'首次死亡改为假死；前一个白天无人死亡时夜间攻击',make:()=>[
    q('generic-first-false-death','持续生效','自己','首次死亡改为假死',{choice:'无需选择',protectionUses:1,usageMemory:'随能力转移',duration:'接下来的游戏时间'}),
    q('generic-no-day-death-attack','每晚（首夜除外）','玩家','死亡',{condition:'前一个白天无人死亡'})
  ]});
  function migrate(s){
    // Only repair the exact generated old template; user-authored immediate
    // death triggers retain their saved semantics. No runtime name dispatch.
    for(const role of s.roles||[])for(const rule of role.ability?.rules||[]){
      if(rule.frequency==='死亡时'&&rule.choice==='恶魔选择'&&rule.quantity===2&&rule.scope==='玩家'&&rule.effect==='交换角色'&&rule.duration==='立即'&&rule.limit==='不能选择其他恶魔'&&rule.optionalActivation===true&&rule.note==='按本项目约定：死亡立即发动；恶魔可选择不发动。'&&!rule.steps?.length){
        rule.frequency='死亡后的当晚立即';rule.note='白天死亡在下一夜行动；夜间死亡在本夜死亡后行动。恶魔可选择不发动。';
        role.ability.timingMigration={version:1,ruleId:rule.id,previousFrequency:'死亡时'};
        if(role.ability.note==='按已确认简化：死亡立即发动，由恶魔选择是否交换两名玩家的角色；允许选择自己，不能选择其他恶魔；阵营不交换。')role.ability.note='死亡后的当晚立即，由恶魔选择是否交换两名玩家的角色；允许选择自己，不能选择其他恶魔；阵营不交换。';
      }
    }
    if(s.abilityWordsVersion>=1)return s;
    const standard=s.solverConfig?.standardSkills!==false;
    for(const role of s.roles||[]){
      const delta=standard?{'方古':1,'亡骨魔':-1,'男爵':2}[role.name]:undefined;
      if(delta!==undefined&&!role.setup&&!/[\[［【][^\]］】]*外来者/.test(role.sourceDescription||role.ability?.note||''))role.setup={deltas:[delta]};
      const make=standard&&templates[role.name];if(!make)continue;
      const a=role.ability;role.legacyAbility=JSON.parse(JSON.stringify(a));
      role.ability={...a,mode:'effects',rules:make(),migrationNote:'旧版本实际生效的内置规则已转为显式词条；原标签保留在 legacyAbility。今后只执行本页保存的词条。'};
    }
    // Preserve explicit target reports while removing name-dependent inference.
    for(const r of s.records||[]){
      const claim=s.players[r.player-1]?.phaseClaims?.[r.phase]||s.players[r.player-1]?.role;
      const a=s.roles.find(x=>x.id===claim)?.ability;
      const demons=s.roles.filter(x=>!x.retired&&x.team==='恶魔').map(x=>x.name);
      if(a?.migrationNote&&a.rules.some(q=>q.effect==='交换角色和阵营')&&r.kind==='candidate'&&r.targets.length===1&&r.value==='每人均不是其中任何角色'&&demons.length&&demons.every(n=>r.options?.includes(n))&&r.options.every(n=>demons.includes(n))){
        r.choiceLink={actor:r.player,targets:r.targets.slice(),result:'选择时目标不是所列角色',options:r.options.slice(),requireAbility:true,abilityRoleId:claim,ruleId:a.rules.find(q=>q.effect==='交换角色和阵营').id};
      }
    }
    s.abilityWordsVersion=1;return s;
  }
  root.ClockLegacyAbilities={migrate,templateList};if(typeof module!=='undefined')module.exports=root.ClockLegacyAbilities;
})(globalThis);


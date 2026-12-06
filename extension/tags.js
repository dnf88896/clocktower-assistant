(function(root){
  const tags={
    effects:['可能会死亡','中毒','醉酒','解除醉酒','死亡','不会死亡','死亡延迟至黎明','无视保护死亡','限制当晚死亡来源','必定获得正确信息','必定获得错误信息','改变角色','改变阵营','交换角色','交换阵营','交换角色和阵营','改变角色类型','被识别为指定角色／阵营','是恶魔','保留能力','施加提名死亡诅咒','要求疯狂证明指定角色','可能被处决','由说书人决定死亡','以角色与阵营转化替代死亡','阻止善良阵营获胜','使邪恶阵营获胜','使目标阵营落败','自定义影响'],
    frequencies:['你的首个夜晚','每晚','每晚（首夜除外）','每个白天','每个黎明','死亡时','夜晚死亡时','恶魔死亡时','你的首个白天','被恶魔杀死时','得知自己死亡时','目标发起提名时','白天结束时','条件触发时'],
    scopes:['玩家','其他玩家','存活玩家','存活的其他玩家','死亡玩家','善良玩家','存活爪牙','指定角色','邻近玩家','对座玩家','非旅行者的其他玩家','非恶魔玩家','邻近镇民','全部镇民','对立阵营玩家'],
    conditions:['无额外条件','目标为善良阵营','目标为邪恶阵营','目标为镇民','目标角色在场','目标因恶魔能力死亡','存活人数达到要求','已选择指定次数','死亡玩家满足条件','目标为恶魔','目标为外来者','目标为爪牙','指定角色不在场','目标明天发起提名','未疯狂证明指定角色','创造了恶魔','存活人数只剩指定数量','双方均存活','善良一方被处决','白天无人被处决','自定义条件'],
    durations:['下个白天','立即','当晚','延迟至黎明','直到下次选择','直到下个黄昏','接下来的游戏时间','下个白天和夜晚','直到自身死亡','即使自身已死亡','自定义持续时间'],
    limits:['无额外限制','每局限一次','可以多次','不能重复选择','不能与上次相同','共两次','限次能力不刷新','继承使用记录','每局仅成功转化一次','不能选择其他恶魔'],
    teams:['镇民','外来者','爪牙','恶魔','旅行者'],
    states:['中毒','醉酒','清醒且健康','存活','死亡','受到保护','解除中毒','解除醉酒','角色变化','阵营变化','获得能力','失去能力','被诅咒','被要求疯狂证明角色','被处决','未被处决'],
    records:[['seatRelation','全场邻座／对坐是否存在'],['seatPairCount','全场邻座／对坐对数'],['outsiderBaseline','初始外来者人数正常／异常'],['typeOrMark','角色类型或固定标记'],['alignment','阵营数量'],['identity','角色数量'],['candidate','候选角色'],['roleType','角色类型'],['presence','角色在场情况'],['selection','选择关系'],['action','行动与技能'],['state','状态与变化'],['alignmentRelation','两人阵营关系'],['distance','角色类型之间的最近距离'],['abnormalCount','能力未正常生效人数'],['roleEvent','指定类型是否参与事件'],['guessCount','角色猜测正确数量'],['infoPair','两条信息：恰好一条为真'],['custom','自定义信息（人工参考）']]
  };
  function rule(seed={}){return {id:globalThis.crypto.randomUUID(),frequency:'每晚（首夜除外）',choice:'你选择',quantityOp:'恰好',quantity:1,scope:'其他玩家',effect:'中毒',condition:'无额外条件',duration:'当晚',limit:'无额外限制',parameter:'',note:'',targetRef:'所选玩家',conditionSnapshot:'行动前',steps:[],...seed};}
  function migrate(s){
    for(const key of ['effects','frequencies']){s.vocab[key]=[...new Set([...(s.vocab[key]||[]),...tags[key],...(root.ClockRules?.[key]||[])])];}
    if(s.tagsVersion===2)return s;
    s.vocab.effects=[...new Set([...tags.effects,...s.vocab.effects])];
    s.vocab.frequencies=[...new Set([...tags.frequencies,...s.vocab.frequencies])];
    for(const r of s.roles){const a=r.ability;if(!Array.isArray(a.rules)){a.mode=a.kind==='信息能力'?'none':'custom';a.rules=[];if(a.kind==='状态与行动能力'&&a.effect!=='得知信息'){a.mode='effects';a.rules.push(rule({frequency:a.frequency,choice:a.choice,quantity:a.quantity,scope:a.scope,effect:a.effect==='自定义效果'?'自定义影响':a.effect,note:''}));}}}
    s.tagsVersion=2;return s;
  }
  for(const key of ['effects','frequencies','scopes','conditions','durations','limits'])if(root.ClockRules)tags[key]=root.ClockRules[key].slice();
  root.ClockTags={...tags,rule,migrate};
  if(typeof module!=='undefined')module.exports=root.ClockTags;
})(globalThis);

(function(root){
 'use strict';
 const KEY='clocktower-role-ability-library-v1',clone=x=>JSON.parse(JSON.stringify(x)),teams=['镇民','外来者','爪牙','恶魔','旅行者'];
 const identity=r=>JSON.stringify([r.siteId?'site':'name',r.siteId||r.name.trim(),r.team]);
 const verifiedSiteAliases={"35yiyeweiqi": "bonecollector", "36yiyeweiqi": "deviant", "13yiyeweiqi": "clockmaker", "29yiyeweiqi": "mathematician", "9yiyeweiqi": "savant", "5yiyeweiqi": "seamstress", "8yiyeweiqi": "philosopher", "6yiyeweiqi": "juggler", "15yiyeweiqi": "barber", "10yiyeweiqi": "cerenovus", "31yiyeweiqi": "bureaucrat", "33yiyeweiqi": "thief", "28yiyeweiqi": "virgin", "17yiyeweiqi": "scarletwoman", "34yiyeweiqi": "voudon", "7yiyeweiqi": "innkeeper", "11yiyeweiqi": "dreamer", "3yiyeweiqi": "fortuneteller", "30yiyeweiqi": "towncrier", "yiyeweiqi": "oracle", "38yiyeweiqi": "sweetheart", "2yiyeweiqi": "puzzlemaster", "20yiyeweiqi": "pithag", "19yiyeweiqi": "eviltwin", "39yiyeweiqi": "vortox"};
 const canonicalSite=id=>verifiedSiteAliases[id]||id;
 function sameRole(a,b){return a.team===b.team&&(a.siteId&&b.siteId?canonicalSite(a.siteId)===canonicalSite(b.siteId):a.name.trim()===b.name.trim());}
 function find(entries,role){return entries.find(e=>e.team===role.team&&e.siteId&&role.siteId&&e.siteId===role.siteId)||entries.find(e=>sameRole(e,role));}
 const roleEffects=new Set(['改变角色','获得指定角色的能力','被识别为指定角色／阵营']);
 const roleConditions=new Set(['目标角色在场','指定角色不在场','指定角色存活']);
 const reserved=new Set(['本次选择的角色','能力使用者行动前角色','事件中的角色','本次第一个所选玩家行动前角色','善良','邪恶',...teams]);
 function fields(ability,visit){
  for(const q of ability.rules||[])for(const item of [q,...(q.steps||[])]){
   if(roleEffects.has(item.effect)||item.scope==='指定角色'&&!item.scopeParameter||roleConditions.has(item.condition)&&!item.conditionParameter)visit(item,'parameter');
   visit(item,'scopeParameter');visit(item,'conditionParameter');
  }
 }
 const descriptor=r=>({id:r.id,name:r.name,team:r.team,...(r.siteId?{siteId:r.siteId}:{})});
 const missingReference=r=>'@role-library-missing:'+identity(r);
 function capture(role,roles,knownReferences=[]){
  const ability=clone(role.ability);delete ability.firstOrder;delete ability.otherOrder;delete ability.order;
  const references=[descriptor(role)];fields(ability,(item,key)=>{const value=item[key];if(typeof value!=='string'||reserved.has(value))return;const target=roles.find(r=>r.id===value)||roles.find(r=>r.name===value)||knownReferences.find(r=>r.id===value||r.name===value||missingReference(r)===value);if(target&&!references.some(r=>r.id===target.id))references.push(descriptor(target));});
  return {key:identity(role),...descriptor(role),ability,...(role.setup!==undefined?{setup:clone(role.setup)}:{}),references,updatedAt:Date.now()};
 }
 function validDescriptor(r){return r&&typeof r.id==='string'&&r.id&&typeof r.name==='string'&&r.name.trim()&&teams.includes(r.team)&&(r.siteId===undefined||typeof r.siteId==='string');}
 function validateEntry(entry){
  if(!validDescriptor(entry)||entry.key!==identity(entry)||!entry.ability||typeof entry.ability!=='object'||Array.isArray(entry.ability)||!Array.isArray(entry.references)||!entry.references.every(validDescriptor)||new Set(entry.references.map(r=>r.id)).size!==entry.references.length||!entry.references.some(r=>r.id===entry.id))throw Error('本地能力库格式异常，未覆盖原库');
  const s=root.ClockModel.fresh();
  // Validate saved words with the same import validator as the workspace.
  // Legacy display-only fields are preserved; timeline order is never stored.
  const blank={kind:'自定义能力',frequency:'被动／触发时',choice:'无需选择',quantity:1,scope:'玩家',effect:'自定义效果',order:null,firstOrder:null,otherOrder:null,note:'',mode:'none',rules:[]};
  s.roles=entry.references.map(r=>({...r,ability:{...blank}}));const own=s.roles.find(r=>r.id===entry.id);own.ability={...blank,...clone(entry.ability),firstOrder:null,otherOrder:null,order:null};if(entry.setup!==undefined)own.setup=clone(entry.setup);
  if(typeof own.ability.frequency==='string'&&!s.vocab.frequencies.includes(own.ability.frequency))s.vocab.frequencies.push(own.ability.frequency);
  if(typeof own.ability.effect==='string'&&!s.vocab.effects.includes(own.ability.effect))s.vocab.effects.push(own.ability.effect);
  root.ClockModel.validate(s);return entry;
 }
 function load(storage){const raw=storage.getItem(KEY);if(!raw)return {version:1,entries:[]};let data;try{data=JSON.parse(raw);}catch{throw Error('本地能力库无法读取，原库未覆盖');}if(data?.version!==1||!Array.isArray(data.entries)||data.entries.length>500||new Set(data.entries.map(e=>e?.key)).size!==data.entries.length)throw Error('本地能力库格式异常，原库未覆盖');data.entries.forEach(validateEntry);const merged=[];for(const entry of data.entries){const at=merged.findIndex(e=>sameRole(e,entry));if(at<0)merged.push(entry);else if(Number(entry.updatedAt||0)>=Number(merged[at].updatedAt||0))merged[at]=entry;}if(merged.length!==data.entries.length){const next={...data,entries:merged};storage.setItem(KEY+'-before-verified-alias-merge',raw);storage.setItem(KEY,JSON.stringify(next));return next;}return data;}
 function saveMany(storage,roles,catalog=roles){const bank=load(storage);let entries=bank.entries.slice();for(const role of roles){const prior=find(entries,role),entry=validateEntry(capture(role,catalog,prior?.references||[]));entries=entries.filter(e=>e.key!==entry.key&&!sameRole(e,entry));entries.push(entry);}if(entries.length>500)throw Error('本地能力库最多保存500个角色');storage.setItem(KEY,JSON.stringify({version:1,entries}));return entries.length;}
 function apply(state,bank,{skipIds=[],onlyIds=null}={}){
  const next=clone(state),skipped=new Set(skipIds),selected=onlyIds&&new Set(onlyIds),warnings=[],applied=[];
  for(const role of next.roles){if(role.retired||skipped.has(role.id)||selected&&!selected.has(role.id))continue;const entry=find(bank.entries,role);if(!entry)continue;
   const ability=clone(entry.ability);fields(ability,(item,key)=>{const value=item[key];if(typeof value!=='string'||reserved.has(value))return;const ref=entry.references.find(r=>r.id===value)||entry.references.find(r=>r.name===value||missingReference(r)===value);if(!ref)return;const target=ref.id===entry.id?role:find(next.roles,ref);item[key]=target?target.id:next.roles.some(r=>r.name===ref.name||r.id===ref.name)?missingReference(ref):ref.name;if(!target)warnings.push(role.name+'引用的「'+ref.name+'」不在当前角色库，请检查相关参数');});
   role.ability={...role.ability,...ability,firstOrder:role.ability.firstOrder,otherOrder:role.ability.otherOrder,order:role.ability.order};
   if(entry.setup!==undefined)role.setup=clone(entry.setup);else delete role.setup;
   for(const [field,vocab] of [['frequency','frequencies'],['effect','effects']])if(typeof role.ability[field]==='string'&&!next.vocab[vocab].includes(role.ability[field]))next.vocab[vocab].push(role.ability[field]);
   applied.push(role.id);
  }
  return {state:root.ClockModel.validate(next),applied,warnings:[...new Set(warnings)]};
 }
 root.ClockRoleLibrary={KEY,identity,sameRole,find,capture,load,saveMany,apply};if(typeof module!=='undefined')module.exports=root.ClockRoleLibrary;
})(globalThis);

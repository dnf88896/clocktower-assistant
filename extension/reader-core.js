(function(root){
  'use strict';
  const teams={townsfolk:'镇民',outsider:'外来者',minion:'爪牙',demon:'恶魔',traveler:'旅行者'};
  function buildBoard(input){
    if(!input||!Array.isArray(input.roles)||!input.roles.length)throw Error('当前网页还没有加载剧本，请先选择板子');
    const definitions=input.roles.filter(r=>r&&teams[r.team]);
    if(!definitions.length)throw Error('没有读到可用的角色定义');
    const warnings=[];
    if(definitions.some(r=>r.team==='traveler'))warnings.push('旅行者的夜间顺序与是否在场有关，本版留空，请手动校对。');
    const extras=(input.fabled||[]).filter(x=>x&&typeof x.id==='string');
    function sequence(field,custom){
      const rows=definitions.filter(r=>r.team!=='traveler'&&Number(r[field])>0).map(r=>({id:r.id,name:r.name,order:Number(r[field])}));
      rows.push(...extras.filter(r=>Number(r[field])>0).map(r=>({id:r.id,name:r.name,order:Number(r[field])})));
      const roleIds=[...definitions.filter(r=>Number(r[field])>0).map(r=>r.id),...extras.filter(r=>Number(r[field])>0).map(r=>r.id),'dusk','dawn'];
      if(field==='firstNight'){
        roleIds.push('minioninfo','demoninfo');
        if(input.playerCount>6)rows.unshift({id:'minioninfo',name:'爪牙信息',order:input.forwardEvilInfo?0:15},{id:'demoninfo',name:'恶魔信息与伪装身份',order:input.forwardEvilInfo?0:21});
      }
      // Match NightOrderModal.vue: custom order applies only when all expected IDs are present.
      const customized=Array.isArray(custom)&&custom.every(id=>roleIds.includes(id))&&roleIds.every(id=>custom.includes(id));
      rows.sort((a,b)=>customized?custom.indexOf(a.id)-custom.indexOf(b.id):a.order-b.order);
      return rows.map(({id,name})=>({id,name}));
    }
    const first=sequence('firstNight',input.firstNight),other=sequence('otherNight',input.otherNight);
    const ids=new Set(),names=new Set();
    const roles=definitions.map(r=>{
      if(typeof r.id!=='string'||!r.id||typeof r.name!=='string'||!r.name.trim()||ids.has(r.id)||names.has(r.name))throw Error('网页包含重复或无效的角色，请检查剧本');
      ids.add(r.id);names.add(r.name);
      const at=(list)=>{const n=list.findIndex(x=>x.id===r.id);return n<0?null:n+1;};
      return {id:'web:'+r.id,siteId:r.id,name:r.name,team:teams[r.team],description:typeof r.ability==='string'?r.ability:'',firstOrder:at(first),otherOrder:at(other)};
    });
    return validateBoard({name:String(input.name||'自定义剧本'),author:String(input.author||''),source:'https://botcgrimoire.top/',roles,firstNight:first.map(x=>x.name),otherNight:other.map(x=>x.name),warnings});
  }
  function validateBoard(b){
    const invalid=()=>{throw Error('网页返回的剧本数据不完整，请刷新游戏页面后重试');};
    if(!b||typeof b.name!=='string'||!b.name||!Array.isArray(b.roles)||!b.roles.length||b.roles.length>1000||!Array.isArray(b.firstNight)||!Array.isArray(b.otherNight)||!Array.isArray(b.warnings))invalid();
    if(![...b.firstNight,...b.otherNight,...b.warnings].every(x=>typeof x==='string'))invalid();
    const ids=new Set(),names=new Set();
    for(const r of b.roles){if(!r||typeof r.id!=='string'||!r.id||typeof r.name!=='string'||!r.name||typeof r.description!=='string'||!Object.values(teams).includes(r.team)||ids.has(r.id)||names.has(r.name))invalid();ids.add(r.id);names.add(r.name);for(const [key,list] of [['firstOrder',b.firstNight],['otherOrder',b.otherNight]])if(r[key]!==null&&(!Number.isInteger(r[key])||r[key]<1||r[key]>list.length||list[r[key]-1]!==r.name))invalid();}
    return b;
  }
  function fingerprint(b){return JSON.stringify([b.name,b.roles.map(r=>[r.siteId||r.id,r.name,r.team,r.description,r.firstOrder,r.otherOrder]),b.firstNight,b.otherNight]);}
  root.ClockReader={buildBoard,validateBoard,fingerprint};
  if(typeof module!=='undefined')module.exports=root.ClockReader;
})(globalThis);

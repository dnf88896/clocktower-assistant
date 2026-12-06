const assert=require('node:assert/strict');const K=require('../extension/skill-engine.js');
const roles=Array.from({length:12},(_,i)=>({id:'r'+i,name:'R'+i,team:i<7?'镇民':i<9?'外来者':i<11?'爪牙':'恶魔',ability:{mode:'none',firstOrder:i+4,otherOrder:i+4}}));
const rule=(id,effect,scope,duration)=>({id,effect,scope,duration,frequency:'每晚',choice:'你选择',quantity:1,quantityOp:'恰好',condition:'无额外条件',limit:'无额外限制',targetRef:'所选玩家',steps:[]});
roles[9].ability={mode:'effects',firstOrder:1,rules:[rule('p','中毒','玩家','直到下个黄昏')]};roles[0].ability={mode:'effects',firstOrder:2,rules:[rule('m','保护免受恶魔伤害','其他玩家','当晚')]};roles[11].ability={mode:'effects',firstOrder:3,rules:[rule('d','死亡','玩家','立即')]};roles[1].ability.firstOrder=4;
for(const count of [0,1,2]){
 const expected=new Map();
 for(let p=0;p<12;p++)for(let m=1;m<12;m++)for(let d=0;d<12;d++){
  const blocked=p!==0&&m===d;const victim=p===11||blocked?null:d;
  if((victim===null?0:1)!==count)continue;
  expected.set([p+1,m+1,d+1].join(','),{poisoned:p===1&&victim!==9,alive:victim!==1});
 }
 const state={roles,phases:[{id:'n1',type:'night',day:1}],players:roles.map((r,i)=>({id:i+1,role:r.id})),records:[{id:'obs',kind:'state',player:2,phase:'n1',targets:[2],value:'中毒'}],publicLog:{phases:[{phase:'n1',deathMode:'count',deaths:[],deathCount:count}]}};
 const actual=new Map();const result=K.search(state,roles,{enumerateEquivalentChoices:true,standardSkills:false,trustNoInfluence:true,maxSkillNodes:1000000},runtime=>{
   const a=runtime.world.actions;const key=[10,1,12].map(p=>a.find(x=>x.player===p).targets[0]).join(',');
   const status=runtime.world.observations.obs[1];actual.set(key,{poisoned:status.poisoned,alive:status.alive});
 });
 assert.equal(result.status,expected.size?'verified':'impossible');assert.deepEqual([...actual].sort(),[...expected].sort());
}
const world={roles,profiles:roles.map(()=>({})),alive:Array(12).fill(true),effects:[{id:1,source:0,target:1,start:10,end:100,kind:'poison'},{id:2,source:2,target:0,start:20,end:30,kind:'drunk'}]};
assert.equal(K.resolve(world,15)[1].poisoned,true);assert.equal(K.resolve(world,25)[1].poisoned,false);assert.equal(K.resolve(world,35)[1].poisoned,true);assert.equal(K.resolve(world,100)[1].poisoned,false);
world.effects.push({id:3,source:3,target:1,start:10,end:100,kind:'poison'});assert.equal(K.resolve(world,25)[1].poisoned,true);
console.log('PASS: all 1,584 independent poison/protect/attack combinations per death-count case match exact world and observation oracle; source intoxication suspends/restores effects; overlapping sources remain independent');

(function(root){
  'use strict';
  // Integer ticks: phase-start=0, action positions=1..9998, phase-end=9999.
  const STEP=10000;
  function tick(phaseIndex,position=0){if(!Number.isInteger(phaseIndex)||phaseIndex<0||!Number.isInteger(position)||position<0||position>=STEP)throw Error('无效时间节点');return phaseIndex*STEP+position;}
  function expiry(phases,index,duration){
    if(duration==='当晚'||duration==='本阶段')return tick(index+1);
    if(duration==='直到下个黄昏'){let i=index+1;while(i<phases.length&&phases[i].type!=='night')i++;return tick(i);}
    if(duration==='直到下次选择'||duration==='持续')return Infinity;
    throw Error('尚未支持的持续时间：'+duration);
  }
  class Timeline{
    constructor(phases,events=[]){this.phases=phases;this.events=[];for(const event of events)this.add(event);}
    add(event){
      const e={...event};
      if(typeof e.id!=='string'||!e.id||this.events.some(x=>x.id===e.id)||!Number.isInteger(e.player)||e.player<1||e.player>12||!Number.isInteger(e.at)||e.at<0||!['中毒','醉酒','保护','死亡','复活','清醒且健康','投过票','发起过提名','被提名','被处决'].includes(e.effect))throw Error('无效时间轴事件');
      if(['中毒','醉酒','保护','清醒且健康'].includes(e.effect)){
        if(typeof e.source!=='string'||!e.source)throw Error('持续效果需要独立来源');
        if(e.until!==null&&(!Number.isInteger(e.until)||e.until<=e.at))throw Error('结束时点必须晚于开始时点');
      }
      // Replacement closes only the same source's lease, without touching another source.
      if(e.replaceSource)for(const prior of this.events)if(prior.source===e.source&&prior.at<=e.at&&(prior.until===null||prior.until>e.at))prior.until=e.at;
      this.events.push(e);this.events.sort((a,b)=>a.at-b.at);return this;
    }
    snapshot(at){
      const players=Array.from({length:12},()=>({alive:true,poisoned:false,drunk:false,protected:false,knownHealthy:false}));
      const active=[];
      for(const e of this.events){if(e.at>at)break;const p=players[e.player-1];
        if(e.effect==='死亡')p.alive=false;
        if(e.effect==='复活')p.alive=true;
        if(e.until===undefined||e.at>at||(e.until!==null&&e.until<=at))continue;
        active.push(e);
        if(e.effect==='中毒')p.poisoned=true;if(e.effect==='醉酒')p.drunk=true;if(e.effect==='保护')p.protected=true;if(e.effect==='清醒且健康')p.knownHealthy=true;
      }
      const conflicts=[];players.forEach((p,i)=>{if(p.knownHealthy&&(p.poisoned||p.drunk))conflicts.push(i+1);if(p.poisoned||p.drunk)p.knownHealthy=false;});
      return {at,players,active,conflicts};
    }
  }
  root.ClockTimeline={STEP,tick,expiry,Timeline};
  if(typeof module!=='undefined')module.exports=root.ClockTimeline;
})(globalThis);

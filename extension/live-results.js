(function(root){
 'use strict';
 if(typeof module!=='undefined'&&!globalThis.ClockInfo)require('./information.js');
 const keyOf=row=>JSON.stringify([row.initialRoles,row.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses))]);
 const compare=(a,b)=>a.errors-b.errors||a.unchecked-b.unchecked||a.roles.join('|').localeCompare(b.roles.join('|'));
 // Called only for published candidates, never from a search node or budget
 // check. Send each new/better witness once, rather than entire result lists.
 function create(send,{limit=30,now=Date.now}={}){
  const seen=new Map();let lastProgress=-Infinity,lastStage,hadFirst=false;
  function candidates(rows){
   const delta=[];
   for(const row of rows){const key=keyOf(row),old=seen.get(key);
    if(old&&(old.errors<row.errors||old.errors===row.errors&&old.unchecked<=row.unchecked))continue;
    seen.set(key,{errors:row.errors,unchecked:row.unchecked});delta.push(row);
    if(seen.size>Math.max(64,limit*4))seen.delete(seen.keys().next().value);
   }
   if(delta.length)send({candidates:delta});
  }
  function progress(p){
   const at=now(),first=!hadFirst&&p.firstResultMs!==null&&p.firstResultMs!==undefined;
   if(at-lastProgress<1000&&p.stage===lastStage&&!first)return;
   lastProgress=at;lastStage=p.stage;if(first)hadFirst=true;send({progress:p});
  }
  return {candidate:row=>candidates([row]),candidates,progress};
 }
 root.ClockLiveResults={keyOf,compare,create};if(typeof module!=='undefined')module.exports=root.ClockLiveResults;
})(globalThis);

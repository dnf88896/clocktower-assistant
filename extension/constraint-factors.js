(function(root){
  'use strict';
  // Algebraic factoring of mutually exclusive first-night native self-grants.
  // No process is discarded. Earlier snapshots and action choices stay intact.
  function firstNight(frame,p,roles){
    const yes=1,no=2,and=(...x)=>p.and(x.flat()),or=(...x)=>p.or(x.flat()),aliases=new Map(),groups=new Map();
    const key=g=>g.factorKey&&!(g.parents||[]).length&&g.instanceRole?.filter(v=>v===yes).length===1?JSON.stringify([g.factorKey,g.instanceRole,g.end,!!g.independent,!!g.allowDead]):null;
    for(let i=0;i<frame.grants.length;i++){const g=frame.grants[i],k=key(g);if(k){if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);}}
    const grants=frame.grants.slice();let merged=0;
    for(const indices of groups.values()){if(indices.length<2)continue;const members=indices.map(i=>frame.grants[i]),first=indices[0],id=grants[first].id;p.require(p.count(members.map(g=>g.live),'至多',1));grants[first]={...grants[first],live:or(members.map(g=>g.live)),role:roles.map((_,r)=>or(members.map(g=>and(g.live,g.role[r])))),holder:Array.from({length:12},(_,body)=>or(members.map(g=>and(g.live,g.holder[body]))))};for(const i of indices){aliases.set(frame.grants[i].id,id);if(i!==first){grants[i]={...grants[i],live:no,role:roles.map(()=>no),holder:Array(12).fill(no)};merged++;}}}
    const hints=frame.hints.slice(),hintGroups=new Map();for(let i=0;i<hints.length;i++){const k=key(hints[i]);if(k){if(!hintGroups.has(k))hintGroups.set(k,[]);hintGroups.get(k).push(i);}}for(const indices of hintGroups.values()){if(indices.length<2)continue;const members=indices.map(i=>frame.hints[i]),first=indices[0];p.require(p.count(members.map(g=>g.live),'至多',1));hints[first]={...hints[first],live:or(members.map(g=>g.live)),role:roles.map((_,r)=>or(members.map(g=>and(g.live,g.role[r])))),holder:Array.from({length:12},(_,body)=>or(members.map(g=>and(g.live,g.holder[body]))))};for(const i of indices.slice(1))hints[i]={...hints[i],live:no,role:roles.map(()=>no),holder:Array(12).fill(no)};}
    if(!aliases.size)return {...frame,hints};
    const effects=[],pieces=new Map();
    for(const e of frame.effects){const parent=e.parents?.length===1?e.parents[0]:null,canonical=parent?aliases.get(parent.id):undefined;if(canonical===undefined||e.independent||!e.factorEffectKey){effects.push({...e,parents:(e.parents||[]).map(x=>({...x,id:aliases.get(x.id)??x.id}))});continue;}
      const direct=and(e.live,e.bodyBound===undefined?yes:e.bodyBound);if(direct!==no)effects.push({...e,live:direct,bodyBound:yes,parents:[]});
      const live=and(e.live,parent.guard);if(live===no)continue;const k=JSON.stringify([canonical,e.factorEffectKey,e.kind,e.target,e.start,e.end,!!e.allowDead,!!e.untilDeath,!!e.requiresTargetAlive,!!e.dynamicRole]);if(!pieces.has(k))pieces.set(k,[]);pieces.get(k).push({...e,live,parentId:canonical});
    }
    for(const members of pieces.values()){const e=members[0];effects.push({...e,live:or(members.map(x=>x.live)),nativeRole:undefined,bodyBound:no,parents:[{id:e.parentId,guard:yes}],dynamicRole:e.dynamicRole?roles.map((_,r)=>or(members.map(x=>and(x.live,x.dynamicRole[r])))):undefined});}
    const remap=list=>list.map(g=>({...g,parents:(g.parents||[]).map(x=>({...x,id:aliases.get(x.id)??x.id}))}));
    return {...frame,grants:remap(grants),hints,effects,uses:frame.uses.map(u=>u.borrowed?{...u,grant:aliases.get(u.grant)??u.grant}:u),factorStats:{mergedGrants:merged},_status:undefined};
  }
  root.ClockConstraintFactors={firstNight};if(typeof module!=='undefined')module.exports=root.ClockConstraintFactors;
})(globalThis);

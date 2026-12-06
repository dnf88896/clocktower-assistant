(function(root){
  'use strict';
  // Numeric propositional IR: never interpolate player text into executable ASP.
  // Every compound is defined by earlier literals; base variables alone choose.
  class Program {
    constructor(){this.lines=['v(1).',':- v(2).'];this.next=3;this.memo=new Map();this.variables=[];this.errorLits=new Map();this.conjunctions=new Map();this.literalConstants=new Map();this.requiredAncestors=new Map();this.dependents=new Map();this._known=new Map();}
    allocate(){if(this.next>(this.maxVariables??Infinity)||(this.next%256===0&&Date.now()>=(this.deadline??Infinity))){const e=new Error('constraint compilation budget reached');e.code='CONSTRAINT_COMPILATION_LIMIT';throw e;}return this.next++;}
    get known(){return this._known;}
    set known(values){const entries=[...(values||[])];for(const [n,value] of entries)this.learn(n,value);}
    literal(x){if(x===true)return 1;if(x===false)return 2;if(x===1||x===2)return x;const v=this._known.get(Math.abs(x));return v===undefined?x:(x<0?!v:v)?1:2;}
    dependency(n,children){for(const x of new Set(children.map(Math.abs))){if(x<=2)continue;let ys=this.dependents.get(x);if(!ys)this.dependents.set(x,ys=[]);ys.push(n);}}
    learn(n,value){
      n=Math.abs(n);const todo=[[n,!!value]];
      for(let i=0;i<todo.length;i++){
        const [key,v]=todo[i],old=this._known.get(key);if(old!==undefined){if(old!==v){const e=new Error('conflicting proved constants');e.code='CONSTRAINT_PREFIX_UNSAT';throw e;}continue;}
        this._known.set(key,v);
        for(const parent of this.dependents.get(key)||[]){if(this._known.has(parent))continue;const children=this.conjunctions.get(parent),count=this.countExpressions?.get(parent);let result;
          if(children){const vals=children.map(x=>this.literal(x));if(vals.includes(2))result=false;else if(vals.every(x=>x===1))result=true;}
          else if(count){const vals=count.xs.map(x=>this.literal(x)),lo=vals.filter(x=>x===1).length,hi=lo+vals.filter(x=>x!==1&&x!==2).length;
            if(count.op==='恰有'){if(count.n<lo||count.n>hi)result=false;else if(lo===hi)result=true;}else if(count.op==='至少'){if(count.n<=lo)result=true;else if(count.n>hi)result=false;}else{if(count.n>=hi)result=true;else if(count.n<lo)result=false;}}
          if(result!==undefined)todo.push([parent,result]);
        }
      }
    }
    term(x){x=this.literal(x);return x<0?'not v('+(-x)+')':'v('+x+')';}
    variable(label){const n=this.allocate();this.lines.push('{v('+n+')}.');this.variables.push({n,label});return n;}
    not(x){x=this.literal(x);return x===1?2:x===2?1:-x;}
    required(g){if(this.requiredAncestors.has(g))return this.requiredAncestors.get(g);const todo=[g],seen=new Set();let checked=0;while(todo.length&&checked++<48){const x=todo.pop();if(seen.has(x))continue;seen.add(x);if(x>0)todo.push(...(this.conjunctions.get(x)||[]));}if(this.requiredAncestors.size<100000)this.requiredAncestors.set(g,seen);return seen;}
    requires(g,lit){return this.required(g).has(lit);}
    and(xs){xs=[...new Set(xs.map(x=>this.literal(x)).filter(x=>x!==1))];const literals=new Set(xs),negated=new Set(xs.filter(x=>x<0).map(x=>-x));if(literals.has(2)||xs.some(x=>literals.has(-x))||xs.some(y=>y>0&&negated.size&&[...this.required(y)].some(x=>negated.has(x))))return 2;if(!xs.length)return 1;if(xs.length===1)return xs[0];const key='a'+xs.slice().sort((a,b)=>a-b).join(',');if(this.memo.has(key))return this.memo.get(key);const n=this.allocate();this.lines.push('v('+n+') :- '+xs.map(x=>this.term(x)).join(',')+'.');this.memo.set(key,n);this.conjunctions.set(n,xs);this.dependency(n,xs);return n;}
    or(xs){return this.not(this.and(xs.map(x=>this.not(x))));}
    implies(a,b){return this.or([this.not(a),b]);}
    iff(a,b){return this.and([this.implies(a,b),this.implies(b,a)]);}
    xor(a,b){return this.not(this.iff(a,b));}
    count(xs,op,n){xs=xs.map(x=>this.literal(x));const lo=xs.filter(x=>x===1).length,unknown=xs.filter(x=>x!==1&&x!==2),hi=lo+unknown.length;if(op==='恰有'){if(n<lo||n>hi)return 2;if(n===lo)return this.and(unknown.map(x=>this.not(x)));if(n===hi)return this.and(unknown);}else if(op==='至少'){if(n<=lo)return 1;if(n>hi)return 2;}else{if(n>=hi)return 1;if(n<lo)return 2;}const cmp=op==='恰有'?'=':op==='至少'?'>=':'<=',key='c'+cmp+(n-lo)+':'+unknown.join(',');if(this.memo.has(key))return this.memo.get(key);const g=this.allocate();this.lines.push('v('+g+') :- #count {'+unknown.map((x,i)=>i+':'+this.term(x)).join(';')+'} '+cmp+' '+(n-lo)+'.');this.memo.set(key,g);this.countExpressions=this.countExpressions||new Map();this.countExpressions.set(g,{xs:unknown,op,n:n-lo});this.dependency(g,unknown);return g;}
    require(x){this.lines.push(':- '+this.term(this.not(x))+'.');}
    one(xs){this.require(this.count(xs,'恰有',1));}
    text(){return this.lines.join('\n');}
  }
  function firstNightPairInvariant(state,roles,config){
    const first=state.phases[0];if(config.honestGoodIdentity===false||first?.type!=='night'||(config.events||[]).length)return false;const claims=state.players.map(player=>root.ClockInfo.claimAt(state,player,first.id));if(claims.some(x=>!x))return false;
    const log=state.publicLog?.phases?.find(x=>x.phase===first.id),noDeath=log?.deathMode==='names'&&!log.deaths.length||log?.deathMode==='count'&&log.deathCount===0;if(!noDeath)return false;
    const profiles=state.roles.filter(r=>!r.retired).map(r=>root.ClockRules.compile(r,state.roles)),firstActive=q=>['首夜','每晚','你的首个夜晚','每个黎明'].includes(q.frequency);
    const attempt=profiles.some(pr=>pr.rules.filter(firstActive).some(q=>root.ClockRules.steps(q).some(s=>['死亡','无视保护死亡','死亡延迟至黎明'].includes(s.effect)||s.effect==='可能会死亡'&&!['下个白天','下个白天和夜晚'].includes(s.duration))));
    const breaking=new Set(['改变角色','改变角色类型','改变阵营','交换角色','交换阵营']);
    for(const pr of profiles)for(const q of pr.allRules){const relevant=q.frequency==='每夜首次被玩家能力选择时'||pr.passives.includes(q)||pr.rules.includes(q)&&firstActive(q)||attempt&&q.frequency==='任意玩家死亡前';if(relevant&&root.ClockRules.steps(q).some(s=>breaking.has(s.effect)))return false;}
    // A full role+alignment swap preserves which identities are held by good
    // players. With all claims filled, an unclaimed good identity cannot exist.
    return true;
  }
  function unclaimedInvariantRoles(state,roles,config){if(!firstNightPairInvariant(state,roles,config))return new Set();const claims=state.players.map(player=>root.ClockInfo.claimAt(state,player,state.phases[0].id));return new Set(roles.filter(r=>['镇民','外来者'].includes(r.team)&&!claims.includes(r.id)&&!r.ability.honesty?.claimTypes?.length).map(r=>r.id));}

  function cubePairs(state,config={}){if(config.honestGoodIdentity===false)return [];const roles=state.roles.filter(r=>!r.retired&&r.team!=='旅行者'),mutable=root.ClockInfo.firstNightMutableRoles(state),forbidden=unclaimedInvariantRoles(state,roles,config),pairs=[];for(const r of roles)if(['镇民','外来者'].includes(r.team)&&!forbidden.has(r.id))for(const player of state.players)if(player.role&&player.role!==r.id&&(root.ClockInfo.claimAllowed(r,player.role,state.roles)||player.claimsAreCurrent&&mutable.has(r.id))&&(!config.fixedRoles?.[player.id]||config.fixedRoles[player.id]===r.id))pairs.push({player:player.id,role:r.id});return pairs;}

  function initial(state,config={}){
    const roles=state.roles.filter(r=>!r.retired&&r.team!=='旅行者'),p=new Program(),rindex=new Map(roles.map((r,i)=>[r.id,i])),byName=new Map(roles.map((r,i)=>[r.name,i]));
    const forbidden=unclaimedInvariantRoles(state,roles,config),mutable=root.ClockInfo.firstNightMutableRoles(state),honest=config.honestGoodIdentity!==false;
    const cube=config.initialCube,forced=cube?.mode==='foreign'?cube.pairs[cube.index]:null,excluded=new Set((cube?.mode==='reported'?cube.pairs:cube?.mode==='foreign'?cube.pairs.slice(0,cube.index):[]).map(x=>x.player+':'+x.role));const R=state.players.map(player=>{const allowed=roles.map(role=>(!config.initialEvilSeats||config.initialEvilSeats.includes(player.id)===['爪牙','恶魔'].includes(role.team))&&(!forced||player.id!==forced.player&&role.id!==forced.role||player.id===forced.player&&role.id===forced.role)&&!excluded.has(player.id+':'+role.id)&&!forbidden.has(role.id)&&(!config.fixedRoles?.[player.id]||config.fixedRoles[player.id]===role.id)&&(!honest||!player.role||['爪牙','恶魔'].includes(role.team)||root.ClockInfo.claimAllowed(role,player.role,state.roles)||player.claimsAreCurrent&&mutable.has(role.id)));const count=allowed.filter(Boolean).length;return roles.map((role,i)=>!allowed[i]?2:count===1?1:p.variable(['initial-role',player.id,role.id]));});
    const evil=R.map(xs=>p.or(xs.filter((_,i)=>['爪牙','恶魔'].includes(roles[i].team))));
    for(let i=0;i<12;i++){p.one(R[i]);const player=state.players[i];for(let r=0;r<roles.length;r++){
      if(config.fixedRoles?.[player.id]&&config.fixedRoles[player.id]!==roles[r].id)p.require(p.not(R[i][r]));
      if(honest&&player.role&&!['爪牙','恶魔'].includes(roles[r].team)&&!root.ClockInfo.claimAllowed(roles[r],player.role,state.roles)&&!(player.claimsAreCurrent&&mutable.has(roles[r].id)))p.require(p.not(R[i][r]));
    }}
    for(let r=0;r<roles.length;r++)p.require(p.count(R.map(xs=>xs[r]),'至多',1));
    const counts=config.counts||{'镇民':7,'外来者':2,'爪牙':2,'恶魔':1},policy=root.ClockPublic.outsiderPolicy(state,roles,counts,config),types=Object.fromEntries(Object.keys(counts).map(t=>[t,R.map(xs=>p.or(xs.filter((_,i)=>roles[i].team===t)))]));
    for(const [type,[min,max]] of Object.entries(policy.ranges)){p.require(p.count(types[type],'至少',min));p.require(p.count(types[type],'至多',max));}
    const base=state.publicLog?.outsiders?.base??counts['外来者'],setups=root.ClockPublic.setupRules(roles,config.standardSkills!==false);
    let sums=new Map([[0,1]]);const anySetup=[];
    for(const [source,rule] of setups.entries()){
      if(rule.unsupported)continue;const exists=p.or(R.map(xs=>xs[rindex.get(rule.roleId)]));if(rule.any){anySetup.push(exists);continue;}
      const deltas=[...new Set(rule.deltas)],choice=deltas.map(delta=>({delta,lit:exists===2?2:p.variable(['setup-delta',source,delta])}));p.require(p.iff(p.or(choice.map(x=>x.lit)),exists));p.require(p.count(choice.map(x=>x.lit),'至多',1));const options=[{delta:0,lit:p.not(exists)},...choice],next=new Map();for(const [total,prior] of sums)for(const item of options){const sum=total+item.delta,value=p.and([prior,item.lit]);next.set(sum,p.or([next.get(sum)??2,value]));}sums=next;
    }
    const outsiderMatches=Array.from({length:13},(_,total)=>p.and([sums.get(total-base)??2,p.count(types['外来者'],'恰有',total)]));p.require(p.or([...anySetup,...outsiderMatches]));

    function predicate(record,view=null){
      if(record.referencePhase&&!view)return null;
      const rows=view?.roles||R,align=view?.evil||evil,typeRows=view?.types||types;
      if(record.ifCondition){const premise=root.ClockInfo.conditionRecord(record),a=predicate(premise,view),b=predicate({...record,ifCondition:undefined},view);return a===null||b===null?null:p.implies(a,b);}
      if(['seatRelation','seatPairCount'].includes(record.kind)){
        const xs=root.ClockInfo.seatPairs(12,record.relation).map(([a,b])=>p.and([record.options[0]==='邪恶'?align[a]:p.not(align[a]),record.options[0]==='邪恶'?align[b]:p.not(align[b])]));
        return record.kind==='seatPairCount'?p.count(xs,record.op,record.resultNumber):record.value==='不存在'?p.not(p.or(xs)):p.or(xs);
      }
      if(record.kind==='outsiderBaseline'){const normal=p.count(types['外来者'],'恰有',record.baselineCount);return record.value==='异常'?p.not(normal):normal;}
      if(record.kind==='infoPair'){const xs=root.ClockInfo.members(record).map(x=>predicate(x,view));return xs.length===2&&xs.every(x=>x!==null)?p.xor(...xs):null;}
      const tests=record.targets?.map(id=>{const xs=rows[id-1];switch(record.kind){case 'alignment':return record.value==='邪恶'?align[id-1]:p.not(align[id-1]);case 'identity':return xs[byName.get(record.value)]??2;case 'candidate':return p.or((record.options||[]).map(n=>xs[byName.get(n)]??2));case 'roleType':return p.or(xs.filter((_,r)=>(record.options||[]).includes(roles[r].team)));default:return null;}})||[];
      if(['alignment','identity'].includes(record.kind))return p.count(tests,record.op,record.count);
      if(record.kind==='candidate')return ['每人均是其中之一','是其中之一'].includes(record.value)?p.and(tests):['每人均不是其中任何角色','不是其中任何角色'].includes(record.value)?p.and(tests.map(x=>p.not(x))):p.or(tests);
      if(record.kind==='roleType'){if(record.value==='包含这些')return p.and(record.options.map(t=>p.or(record.targets.map(id=>typeRows[t]?.[id-1]??2))));return p.and(record.value==='均不属于'?tests.map(x=>p.not(x)):tests);}
      if(record.kind==='presence'){const xs=record.options.map(n=>p.or(rows.map(xs=>xs[byName.get(n)]??2)));return record.value==='全部在场'?p.and(xs):record.value==='全部不在场'?p.and(xs.map(x=>p.not(x))):p.or(xs);}
      if(record.kind==='alignmentRelation'){const [a,b]=record.targets.map(id=>align[id-1]);return record.value==='同一阵营'?p.iff(a,b):p.xor(a,b);}
      if(record.kind==='guessCount')return p.count(record.guesses.map(g=>rows[g.player-1][byName.get(g.role)]??2),'恰有',record.resultNumber);
      if(record.kind==='distance'){
        const hasAtMost=n=>p.or(Array.from({length:12},(_,a)=>Array.from({length:12},(_,b)=>{const d=Math.min(Math.abs(a-b),12-Math.abs(a-b));return d<=n?p.and([typeRows[record.options[0]]?.[a]??2,typeRows[record.options[1]]?.[b]??2]):2;})).flat());
        return p.and([hasAtMost(record.resultNumber),p.not(hasAtMost(record.resultNumber-1))]);
      }
      if(record.kind==='state'&&view){const field={'中毒':'poisoned','醉酒':'drunk','存活':'alive','死亡':'alive','受到保护':'protected'}[record.value];if(record.value==='清醒且健康'&&view.poisoned&&view.drunk)return p.and(record.targets.map(id=>p.not(p.or([view.poisoned[id-1],view.drunk[id-1]]))));if(field&&view[field])return p.and(record.targets.map(id=>record.value==='死亡'?p.not(view[field][id-1]):view[field][id-1]));}
      return null;
    }
    const claimAllowed=(xs,claim)=>p.or(xs.filter((_,i)=>root.ClockInfo.claimAllowed(roles[i],claim,state.roles)));
    const informationUnrestricted=xs=>p.or(xs.filter((_,i)=>root.ClockInfo.informationUnrestricted(roles[i])));
    const unresolved=[];
    for(const fact of state.facts||[]){if(fact.timeScope==='phase'||fact.kind==='state'){unresolved.push({id:fact.id,reason:'requires-time-state'});continue;}const lit=predicate(fact);if(lit===null)unresolved.push({id:fact.id,reason:'unsupported-predicate'});else p.require(lit);}
    return {p,roles,R,evil,types,predicate,claimAllowed,informationUnrestricted,unresolved,decode(values){const yes=new Set(values);return R.map(xs=>roles[xs.findIndex(n=>yes.has('v('+n+')'))]?.id);}};
  }
  function staticModel(state,config={}){
    const c=initial(state,config),{p}=c;
    const rules=state.roles.flatMap(r=>root.ClockRules.compile(r,state.roles).allRules);
    const unsupported=rules.length?['effectful-timeline-not-yet-lowered']:[];if(state.selectionReports?.length)unsupported.push('independent-player-selections-require-exact-engine');
    if((config.events||[]).length)unsupported.push('manual-timeline-not-yet-lowered');
    for(const player of state.players){const i=player.id-1;for(const phase of state.phases){const claim=config.carryForwardClaims===false?player.phaseClaims?.[phase.id]:root.ClockInfo.claimAt(state,player,phase.id);if(claim&&config.honestGoodIdentity!==false)p.require(p.implies(p.not(c.evil[i]),c.claimAllowed(c.R[i],claim)));}}
    const failures=new Map(state.players.map(x=>[x.id,[]]));
    for(const r of state.records){if(r.kind==='custom')continue;const lit=c.predicate(r);if(lit===null){unsupported.push('record:'+r.id);continue;}if(config.honestGoodInfo!==false)p.require(p.implies(p.not(p.or([c.evil[r.player-1],c.informationUnrestricted(c.R[r.player-1])])),lit));failures.get(r.player).push(p.not(lit));}
    for(const player of state.players){const i=player.id-1;if(player.role&&!player.claimsAreCurrent)failures.get(player.id).push(p.not(c.R[i][c.roles.findIndex(r=>r.id===player.role)]??2));for(const phase of state.phases){const claim=config.carryForwardClaims===false?player.phaseClaims?.[phase.id]:root.ClockInfo.claimAt(state,player,phase.id);if(claim)failures.get(player.id).push(p.not(c.R[i][c.roles.findIndex(r=>r.id===claim)]??2));}const error=p.or(failures.get(player.id));p.errorLits.set(player.id,error);p.lines.push('error('+player.id+') :- '+p.term(error)+'.');}
    p.lines.push('#minimize {1@1,P:error(P)}.','#show error/1.','#show v/1.');
    return {...c,coverage:{complete:unsupported.length===0&&c.unresolved.length===0,unsupported,unresolved:c.unresolved},program:p.text()};
  }
  root.ClockConstraintIR={Program,initial,staticModel,unclaimedInvariantRoles,firstNightPairInvariant,cubePairs};if(typeof module!=='undefined')module.exports=root.ClockConstraintIR;
})(globalThis);

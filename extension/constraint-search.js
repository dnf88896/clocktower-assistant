(function(root){
  'use strict';
 if(typeof module!=='undefined'&&!globalThis.ClockInfo)require('./information.js');
  // Experimental orchestration; no saved inputs are changed. Every emitted
  // process must pass the chronological verifier and its shared math model.
  async function solveSingle(state,config={},runtime,emit=()=>{},budget=()=>true){
    const start=Date.now(),maxMs=config.maxMs??60000,limit=config.limit??30,stats={models:0,verified:0,rejected:0,unresolved:0},pending=[],paths=new Map();let firstResultMs=null;
    const sat=root.ClockConstraintSAT&&(root.ClockCadical||root.ClockMiniSatFactory)&&config.constraintBackend!=='asp'?new root.ClockConstraintSAT.ProofSolver(root.ClockCadical?await root.ClockCadical.create({quiet:true,luckyassumptions:false}):root.ClockMiniSatFactory):null;
    try{
    const compileConfig={...config,...(sat?{constraintIncrementalProof:true,constraintGuardInterval:config.constraintGuardInterval??0,constraintProofBoundaryOnly:true,constraintFeasible:(ir,lit)=>{if(Date.now()>=ir.deadline){const error=new Error('constraint compilation budget reached');error.code='CONSTRAINT_COMPILATION_LIMIT';throw error;}sat.sync(ir);const possible=sat.possible(lit);if(!possible){ir.learn(Math.abs(lit),lit<0);}return possible;}}:{}),constraintCompileMs:Math.min(config.constraintCompileMs??maxMs,maxMs)};
    let model;
    try{
      model=sat?await root.ClockConstraintTimeline.compileAsync(state,compileConfig,snapshot=>{const result=sat.prove(snapshot);config.onConstraintProgress?.({at:snapshot.at,variables:snapshot.variables,proven:result.length,elapsed:Date.now()-start});return result;}):
        root.ClockConstraintRefine&&config.constraintPropagation!==false?await root.ClockConstraintTimeline.compileAsync(state,config,snapshot=>root.ClockConstraintRefine.prove(snapshot,runtime,config)):
        root.ClockConstraintTimeline.compile(state,config);
    }catch(error){
      if(error.code==='CONSTRAINT_PREFIX_UNSAT')return {status:'complete',exhausted:true,rows:[],pending:[],stats,stage:'prefix-proof'};
      if(error.code==='CONSTRAINT_COMPILATION_LIMIT')return {status:'limited',exhausted:false,reason:error.message,stage:'compilation',elapsed:Date.now()-start,stats};
      throw error;
    }
    if(!model.coverage.complete)return {status:'unsupported',exhausted:false,coverage:model.coverage,stats};
    const blocks=[],directions=new Set(),unseen=[];let exhausted=false,lastResult=null,preferUnseen=true;
    const projection=row=>JSON.stringify([row.initialRoles,row.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses))]);
    while(paths.size<limit&&budget()&&Date.now()-start<maxMs){
      const remaining=maxMs-(Date.now()-start);
      model.p.deadline=start+maxMs;
      let result=sat?sat.optimize(model.p,{deadline:start+maxMs,assumptions:preferUnseen?unseen:[]}):await runtime.solve(model.program+'\n'+blocks.join('\n'),{models:1,seconds:Math.max(1,Math.ceil(Math.min(remaining,config.constraintSliceMs??5000)/1000)),options:['--opt-mode=opt']});
      if(sat&&preferUnseen&&unseen.length&&result.Result==='UNSATISFIABLE'){preferUnseen=false;result=sat.optimize(model.p,{deadline:start+maxMs});}
      lastResult=result.Result;
      if(result.Result==='ERROR')return {status:'error',exhausted:false,error:result.Error,stats,pending,rows:[...paths.values()]};
      const witnesses=(result.Call||[]).flatMap(c=>c.Witnesses||[]);
      if(!witnesses.length){if(result.Result==='UNSATISFIABLE')exhausted=pending.length===0;break;}
      const witness=witnesses[witnesses.length-1],values=new Set(witness.Value),proposal=model.decodeModel(witness.Value);stats.models++;
      const checked=root.ClockConstraintReplay.replay(state,proposal,{...config,replayMs:Math.max(1,Math.min(config.replayMs??1000,maxMs-(Date.now()-start)))});
      // Only this exact symbolic valuation leaves the queue. Unknown checks
      // remain pending; no identity/direction equivalence pruning is applied.
      if(sat)sat.block(model.p,witness.Value);else{const literals=model.p.variables.map(({n})=>(values.has('v('+n+')')?'':'not ')+'v('+n+')');blocks.push(literals.length?':- '+literals.join(',')+'.':':-.');}
      if(checked.matched){stats.verified++;
        if(sat&&config.diverseSearch!==false){const last=proposal.phases.at(-1),key=JSON.stringify([last.alignments,last.roles.flatMap((id,i)=>last.alive[i]&&model.roles.find(r=>r.id===id)?.team==='恶魔'?[i]:[])]);if(!directions.has(key)){directions.add(key);const f=model.phaseFrames.at(-1).frame,notSame=[];for(let i=0;i<12;i++){notSame.push(last.alignments[i]==='邪恶'?model.p.not(f.evil[i]):f.evil[i]);const demon=model.p.and([f.alive[i],model.p.or(f.roles[i].filter((_,r)=>model.roles[r].team==='恶魔'))]),isDemon=last.alive[i]&&model.roles.find(r=>r.id===last.roles[i])?.team==='恶魔';notSame.push(isDemon?model.p.not(demon):demon);}unseen.push(model.p.or(notSame));preferUnseen=true;}}
        const row=checked.row,key=projection(row),previous=paths.get(key);if(!previous||row.errors<previous.errors||row.errors===previous.errors&&row.unchecked<previous.unchecked){paths.set(key,row);if(firstResultMs===null)firstResultMs=Date.now()-start;emit(row,{elapsed:Date.now()-start,firstResultMs,...stats});}}
      else if(checked.canLearnImpossible)stats.rejected++;
      else{stats.unresolved++;pending.push({proposal,status:checked.status});}
    }
    const rows=[...paths.values()].sort((a,b)=>a.errors-b.errors||a.unchecked-b.unchecked);
    return {status:exhausted?'complete':'limited',exhausted,lastResult,elapsed:Date.now()-start,firstResultMs,stats,pending,rows,coverage:model.coverage,backend:sat?'incremental-cnf':'asp'};
    }catch(error){if(error.code==='CONSTRAINT_COMPILATION_LIMIT'||/memory|allocation|out of bounds/i.test(error.message))return {status:'limited',exhausted:false,reason:error.message,stage:'constraint-runtime',elapsed:Date.now()-start,firstResultMs,stats,pending,rows:[...paths.values()].sort((a,b)=>a.errors-b.errors||a.unchecked-b.unchecked)};throw error;}finally{sat?.dispose();}
  }
  async function solve(state,config={},runtime,emit=()=>{},budget=()=>true){
    const pairs=root.ClockConstraintIR.cubePairs(state,config);
    if(config.initialCube||config.constraintCubes===false||!pairs.length)return solveSingle(state,config,runtime,emit,budget);
    // First-true partition: all foreign initial ownerships false, or exactly
    // the first true pair fixed. Later pairs remain free. Disjoint/exhaustive;
    // unvisited cubes are pending work, never an impossibility proof.
    const start=Date.now(),maxMs=config.maxMs??60000,limit=config.limit??30,
      cubes=[{quiet:true},{mode:'reported',pairs},...pairs.map((_,index)=>({mode:'foreign',pairs,index}))],
      paths=new Map(),pending=[],stats={models:0,verified:0,rejected:0,unresolved:0,cubes:cubes.length,visitedCubes:0},
      projection=row=>JSON.stringify([row.initialRoles,row.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses))]);
    let firstResultMs=null,coverage=null;
    for(let i=0;i<cubes.length;i++){
      const remaining=maxMs-(Date.now()-start);
      if(remaining<=0||!budget()||paths.size>=limit){pending.push(...cubes.slice(i).map(cube=>({cube,status:'unvisited'})));break;}
      const slice=Math.min(remaining,i===0?(config.constraintPrimaryMs??40000):(config.constraintCubeMs??10000));
      config.onConstraintCube?.({index:i,total:cubes.length,cube:cubes[i],elapsed:Date.now()-start});
      const out=await solveSingle(state,{...config,initialCube:cubes[i].quiet?undefined:cubes[i],constraintFirstAcquisitions:!cubes[i].quiet,maxMs:slice,constraintCompileMs:Math.min(config.constraintCompileMs??maxMs,slice)},runtime,(row)=>{
        const key=projection(row),previous=paths.get(key);
        if(!previous||row.errors<previous.errors||row.errors===previous.errors&&row.unchecked<previous.unchecked){paths.set(key,row);if(firstResultMs===null)firstResultMs=Date.now()-start;emit(row,{elapsed:Date.now()-start,firstResultMs,...stats});}
      },budget);
      stats.visitedCubes++;for(const key of ['models','verified','rejected','unresolved'])stats[key]+=out.stats?.[key]||0;
      coverage=out.coverage||coverage;if(!out.exhausted)pending.push({cube:cubes[i],status:out.status,stage:out.stage,reason:out.reason,pending:out.pending});
    }
    return {status:pending.length?'limited':'complete',exhausted:pending.length===0,elapsed:Date.now()-start,firstResultMs,stats,pending,coverage,rows:[...paths.values()].sort((a,b)=>a.errors-b.errors||a.unchecked-b.unchecked),backend:'partitioned-constraint'};
  }
  root.ClockConstraintSearch={solve,solveSingle};if(typeof module!=='undefined')module.exports=root.ClockConstraintSearch;
})(globalThis);

(function(root){
  'use strict';
  // Only closed cautious consequences are constants. An intermediate model's
  // intersection, optimization incumbent, or timeout is never a proof.
  async function prove(snapshot,runtime,config={}){
    if(snapshot.unsupported?.length||!snapshot.watch.length)return [];
    const projections=snapshot.watch.map(n=>'proof('+n+',1) :- v('+n+').\nproof('+n+',0) :- not v('+n+').').join('\n');
    const result=await runtime.solve(snapshot.program+'\n'+projections+'\n#show proof/2.',{models:0,seconds:config.constraintProofSeconds??2,options:['--enum-mode=cautious','--opt-mode=ignore']});
    if(result.Result==='UNSATISFIABLE'){const error=new Error('constraint prefix is inconsistent');error.code='CONSTRAINT_PREFIX_UNSAT';throw error;}
    if(result.Result==='ERROR'||result.Models?.More!=='no'||result.Models?.Consequences?.Open!==0)return [];
    const values=(result.Call||[]).flatMap(c=>c.Witnesses||[]).at(-1)?.Value||[],proof=[];
    for(const atom of values){const m=/^proof\((\d+),([01])\)$/.exec(atom);if(m)proof.push([Number(m[1]),m[2]==='1']);}
    config.onConstraintProof?.({at:snapshot.at,variables:snapshot.variables,watched:snapshot.watch.length,proven:proof.length,true:proof.filter(x=>x[1]).length});return proof;
  }
  root.ClockConstraintRefine={prove};if(typeof module!=='undefined')module.exports=root.ClockConstraintRefine;
})(globalThis);

(function(root){
  'use strict';
  // Incremental CNF proof service. Unsupported ASP constructs are omitted,
  // making this a relaxation: only UNSAT implications may simplify the IR.
  class ProofSolver {
    constructor(factory){if(typeof factory==='function'){this.C=factory({TOTAL_MEMORY:256*1024*1024});this.C._createTheSolver();}else{this.native=factory;this.native.setTerminate(()=>Date.now()>=(this.deadline??Infinity));}this.ids=new Map();this.next=1;this.cursor=0;this.ok=true;this.thresholds=new Map();}
    fresh(){const v=this.next++;if(this.native)this.native.ensureVars(v);else this.C._ensureVar(v);return v;}
    solveNative(assumption){if(!this.native)return !!(assumption?this.C._solveAssuming(assumption):this.C._solve());const result=this.native.solve(assumption?{assumptions:[assumption]}:{});if(result==='unknown'){const e=new Error('SAT proof interrupted');e.code='CONSTRAINT_COMPILATION_LIMIT';throw e;}return result==='satisfiable';}
    retire(v){if(this.native)this.native.addClause([-v]);else this.C._retireVar(v);}
    dispose(){this.native?.dispose();}
    term(lit){const n=Math.abs(lit);if(!this.ids.has(n))this.ids.set(n,this.fresh());return (lit<0?-1:1)*this.ids.get(n);}
    clause(xs){if(!this.ok)return;const unique=new Set(xs);if([...unique].some(x=>unique.has(-x)))return;xs=[...unique];if(this.native){this.native.addClause(xs);return;}const C=this.C,sp=C.Runtime.stackSave();try{const heap=xs.length>8192,ptr=heap?C._malloc((xs.length+1)*4):C.allocate((xs.length+1)*4,'i32',C.ALLOC_STACK);for(let i=0;i<xs.length;i++)C.setValue(ptr+i*4,xs[i],'i32');C.setValue(ptr+xs.length*4,0,'i32');this.ok=!!C._addClause(ptr);if(heap)C._free(ptr);}finally{C.Runtime.stackRestore(sp);}}
    and(xs){if(xs.length===1)return xs[0];const g=this.fresh();for(const x of xs)this.clause([-g,x]);this.clause([g,...xs.map(x=>-x)]);return g;}
    or(xs){return -this.and(xs.map(x=>-x));}
    equivalent(a,b){this.clause([-a,b]);this.clause([a,-b]);}
    threshold(xs,n){if(n<=0)return this.term(1);if(n>xs.length)return this.term(2);const key=n+':'+xs.join(',');if(this.thresholds.has(key))return this.thresholds.get(key);let prev=Array(n+1).fill(this.term(2));prev[0]=this.term(1);for(let i=0;i<xs.length;i++){const row=[this.term(1)];for(let k=1;k<=n;k++)row[k]=this.or([prev[k],this.and([xs[i],prev[k-1]])]);prev=row;}this.thresholds.set(key,prev[n]);return prev[n];}
    parseTerm(text){const m=/^(not )?v\((\d+)\)$/.exec(text.trim());return m?(m[1]?-1:1)*Number(m[2]):null;}
    sync(ir){this.deadline=ir.deadline??Infinity;while(this.cursor<ir.lines.length){const line=ir.lines[this.cursor++];let m;
      if((m=/^v\((\d+)\)\.$/.exec(line))){this.clause([this.term(Number(m[1]))]);continue;}
      if((m=/^:- ((?:not )?v\(\d+\))\.$/.exec(line))){this.clause([-this.term(this.parseTerm(m[1]))]);continue;}
      if((m=/^v\((\d+)\) :- #count \{(.*)\} (=|>=|<=) (-?\d+)\.$/.exec(line))){const raw=m[2]?m[2].split(';').map(x=>this.parseTerm(x.slice(x.indexOf(':')+1))):[];if(raw.some(x=>x===null))continue;const xs=raw.map(x=>this.term(x)),n=Number(m[4]),test=m[3]==='>='?this.threshold(xs,n):m[3]==='<='?-this.threshold(xs,n+1):this.and([this.threshold(xs,n),-this.threshold(xs,n+1)]);this.equivalent(this.term(Number(m[1])),test);continue;}
      if((m=/^v\((\d+)\) :- (.+)\.$/.exec(line))){const raw=m[2].split(',').map(x=>this.parseTerm(x));if(raw.some(x=>x===null))continue;const g=this.term(Number(m[1])),xs=raw.map(x=>this.term(x));for(const x of xs)this.clause([-g,x]);this.clause([g,...xs.map(x=>-x)]);}
      // Choice variables need no clauses. Setup aggregation and other ASP
      // syntax remain in the final exact model and are not guessed here.
    }}
    possible(lit){
      if(!this.ok)return false;const term=this.term(lit),fixed=this.native?.fixed(term);if(fixed!==undefined&&fixed!==null)return fixed;
      const outer=this.deadline,assumption=this.fresh();this.clause([-assumption,term]);this.deadline=Math.min(outer??Infinity,Date.now()+(this.possibleBudgetMs??500));
      try{if(!this.ok)return false;const sat=this.solveNative(assumption);if(!sat)this.clause([-term]);return sat;}
      catch(error){if(error.code==='CONSTRAINT_COMPILATION_LIMIT'&&Date.now()<(outer??Infinity))return true;throw error;}
      finally{this.retire(assumption);this.deadline=outer;}
    }
    values(ir){const out=[];for(const [n,v] of this.ids)if(this.modelValue(v))out.push('v('+n+')');for(const [player,lit] of ir.errorLits||[])if(this.modelValue(this.term(lit)))out.push('error('+player+')');return out;}
    optimize(ir,{deadline=Infinity,assumptions=[]}={}){
      this.sync(ir);this.deadline=deadline;for(const {n} of ir.variables)this.term(n);
      const errors=[...(ir.errorLits||new Map()).values()].map(x=>this.term(x)),base=assumptions.length?this.fresh():null;
      if(base)for(const lit of assumptions)this.clause([-base,this.term(lit)]);
      try{
        if(!this.ok||!this.solveNative(base))return {Result:'UNSATISFIABLE',Models:{More:'no'},Call:[]};
        let best=this.values(ir),lo=0,hi=errors.filter(x=>this.modelValue(x)).length;
        while(lo<hi&&Date.now()<deadline){const bound=Math.floor((lo+hi)/2),atMost=-this.threshold(errors,bound+1),assumption=this.fresh();this.clause([-assumption,atMost]);if(base)this.clause([-assumption,base]);
          try{if(this.solveNative(assumption)){best=this.values(ir);hi=errors.filter(x=>this.modelValue(x)).length;}else lo=bound+1;}catch(error){if(error.code==='CONSTRAINT_COMPILATION_LIMIT')break;throw error;}finally{this.retire(assumption);}
        }
        return {Result:lo===hi?'OPTIMUM FOUND':'SATISFIABLE',Models:{More:'yes'},Call:[{Witnesses:[{Value:best,Costs:[hi]}]}]};
      }finally{if(base)this.retire(base);}
    }
    block(ir,values){const yes=new Set(values),xs=ir.variables.map(({n})=>(yes.has('v('+n+')')?-1:1)*this.term(n));this.clause(xs);}
    modelValue(lit){if(this.native)return this.native.value(lit);const value=this.C.getValue(this.C._getSolution()+Math.abs(lit)-1,'i8')===0;return lit<0?!value:value;}
    prove(snapshot){
      if(snapshot.unsupported?.length)return [];this.sync(snapshot.ir);
      const inconsistent=()=>{const e=new Error('constraint prefix is inconsistent');e.code='CONSTRAINT_PREFIX_UNSAT';throw e;};
      if(!this.ok)inconsistent();
      if(snapshot.guard!==undefined){return this.possible(snapshot.guard)?[]:[[Math.abs(snapshot.guard),snapshot.guard<0]];}
      let watched=snapshot.watch.map(n=>({n,term:this.term(n)}));const outer=this.deadline,proven=[];
      this.deadline=Math.min(outer??Infinity,Date.now()+(this.proofBudgetMs??2000));
      try{
        if(this.native)watched=watched.filter(x=>{const fixed=this.native.fixed(x.term);if(fixed!==null){proven.push([x.n,fixed]);return false;}return true;});
        if(!watched.length)return proven;
        if(!this.solveNative())inconsistent();
        // Save the initial model before assumption queries change it. Every
        // backbone must have this value; countermodels only remove candidates.
        watched=watched.map(x=>({...x,value:this.modelValue(x.term)}));
        for(let first=0;first<watched.length&&Date.now()<this.deadline;first+=32){
          let candidates=watched.slice(first,first+32);
          while(candidates.length&&Date.now()<this.deadline){
            const assumption=this.fresh();this.clause([-assumption,...candidates.map(x=>x.value?-x.term:x.term)]);
            try{const sat=this.solveNative(assumption);if(!sat){for(const x of candidates)this.clause([x.value?x.term:-x.term]);proven.push(...candidates.map(x=>[x.n,x.value]));break;}candidates=candidates.filter(x=>this.modelValue(x.term)===x.value);}
            finally{this.retire(assumption);}
          }
        }
        return proven;
      }catch(error){if(error.code==='CONSTRAINT_COMPILATION_LIMIT'&&Date.now()<(outer??Infinity))return proven;throw error;}
      finally{this.deadline=outer;}
    }



  }
  root.ClockConstraintSAT={ProofSolver};if(typeof module!=='undefined')module.exports=root.ClockConstraintSAT;
})(globalThis);

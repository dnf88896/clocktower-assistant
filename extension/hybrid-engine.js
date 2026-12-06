(function(root){
 'use strict';
 if(typeof module!=='undefined'&&!globalThis.ClockInfo)require('./information.js');
 const key=row=>JSON.stringify([row.initialRoles,row.phaseIdentities.map(h=>ClockInfo.withLifeKey([h.phase,h.roles,h.alignments,h.statuses.map(s=>s.team)],h.statuses))]);
 async function solve(state,config={},factory,notify=()=>{},runForward,onCandidate){
  const start=Date.now(),total=Math.max(1,Math.min(config.maxMs??120000,300000)),ratio=Number.isFinite(config.hybridForwardRatio)?Math.max(0,Math.min(1,config.hybridForwardRatio)):0.25,forwardBudget=Math.max(0,Math.min(total,config.hybridForwardMs??total*ratio));
  const rows=new Map(),accept=row=>{const k=key(row),old=rows.get(k);if(!old||row.errors<old.errors||row.errors===old.errors&&row.unchecked<old.unchecked){rows.set(k,row);onCandidate?.(row);}};let first=null;
  const progress=(stage,p)=>{if(first===null&&p.firstResultMs!==null&&p.firstResultMs!==undefined)first=stage==='forward'?p.firstResultMs:Date.now()-start-(p.elapsed||0)+p.firstResultMs;notify({...p,stage,elapsed:Date.now()-start,firstResultMs:first});};
  notify({stage:'forward',elapsed:0,firstResultMs:null});
  const forward=forwardBudget===0?{...root.ClockSolver.createSession(state,config).snapshot(),results:[],elapsed:0,firstResultMs:null,exhausted:false}:await (runForward||((s,c,n)=>root.ClockSearchDriver.solve(s,c,n)))(state,{...config,maxMs:Math.max(1,forwardBudget),exportHandoff:true},p=>progress('forward',p));
  forward.results.forEach(accept);if(first===null&&forward.firstResultMs!==null&&forward.firstResultMs!==undefined)first=forward.firstResultMs;
  const remaining=total-(Date.now()-start);let reverse=null;
  if(!forward.exhausted&&remaining>0){notify({stage:'reverse',elapsed:Date.now()-start,firstResultMs:first,nodes:forward.nodes});reverse=await root.ClockReverse.solve(state,{...config,maxMs:remaining,forwardHandoff:forward.forwardHandoff},factory,(row,p)=>{accept(row);progress('reverse',p);});reverse.results.forEach(accept);}
  const deferred=new Map();for(const row of [...(forward.deferredResults||[]),...(reverse?.pending||[]).filter(p=>!p.matched).map(p=>({initialRoles:p.initialRoles,processStatus:'limited',processReasons:[],whiteboardNotes:[]}))])deferred.set(JSON.stringify(row.initialRoles),row);
  const {forwardHandoff,...base}=forward;return {...base,searchMethod:'hybrid-forward-reverse',elapsed:Date.now()-start,firstResultMs:first,results:[...rows.values()].sort((a,b)=>a.errors-b.errors||a.unchecked-b.unchecked).slice(0,config.limit??30),deferredResults:[...deferred.values()].slice(0,config.limit??30),skillNodes:(forward.skillNodes||0)+(reverse?.stats.skillNodes||0)+(reverse?.stats.prefixNodes||0),skillRejected:(forward.skillRejected||0)+(reverse?.stats.rejected||0),skillUnverified:deferred.size,exhausted:!!forward.exhausted,reverseStats:reverse?.stats,hybridStats:{totalBudgetMs:total,forwardBudgetMs:forwardBudget,forwardMs:forward.elapsed,reverseMs:reverse?.elapsed||0,forwardResults:forward.results.length,reverseResults:reverse?.results.length||0,reverseAdded:[...rows.keys()].filter(k=>!forward.results.some(r=>key(r)===k)).length,handoffCompleted:forwardHandoff?.completedKeys.length||0,handoffTruncated:!!forwardHandoff?.truncated,reverseSkipped:!reverse},warnings:[...new Set([...(forward.warnings||[]),'混合模式先正向再反向，已找到结果合并保留；仅跳过正向完整核验结束的初始身份。未枚举和超时任务均未排除。',...(!forward.exhausted?['混合模式未证明穷尽；反向提案模型覆盖仍有限，预算内未找到不代表无解。']:[])])]};
 }
 root.ClockHybrid={solve};if(typeof module!=='undefined')module.exports=root.ClockHybrid;
})(globalThis);

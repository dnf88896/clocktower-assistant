(function(root){
  'use strict';
  // Exact replay bridge. It constrains choices, not outcomes. No extra user
  // facts are inserted and no guessed poison/identity is treated as truth.
  function replay(state,proposal,config={}){
    const context=root.ClockSolver.context(state,config),roles=proposal.initialRoles.map(id=>state.roles.find(r=>r.id===id)),assignment=roles.map(r=>context.roles.findIndex(x=>x.id===r.id));
    if(roles.some(r=>!r))return {status:'invalid-model',matched:false};
    const exactMath=state.records.some(rec=>rec.kind==='abnormalCount');
    const expected=proposal.actions,observationTimes=proposal.observations||{},start=Date.now();let row=null;const diagnostics=config.constraintReplayDiagnostics?{actions:0,phases:0,truth:0,score:0,sample:null}:null;
    const signature=actions=>JSON.stringify(actions.map(a=>[a.at,a.owner,a.player,a.roleId,a.ruleId,a.activated,a.targets,a.selectedRole]));
    const expectedActions=signature(expected),expectedPhases=JSON.stringify(proposal.phases.map(h=>[h.phase,h.roles,h.alignments,h.alive,h.poisoned,h.drunk,h.forceFalse]));
    const verified=root.ClockSkills.search(state,roles,{...config,maxSkillNodes:config.replayNodes||100000,enumerateEquivalentChoices:true,equivalenceMerging:false,constraintWitness:expected,constraintObservations:Object.fromEntries(Object.entries(observationTimes).filter(([id])=>{const rec=state.records.find(r=>r.id===id);return !rec||!root.ClockInformationTiming.linked(rec);})),factValue:(r,runtime)=>root.ClockSolver.evaluate(r,assignment,{...context,runtime})},runtime=>{
      const world=runtime.world;
      if(Object.entries(observationTimes).some(([id,at])=>world.observationTimes[id]!==at))return;
      if(signature(world.actions)!==expectedActions){if(diagnostics)diagnostics.actions++;return;}
      const phases=world.phaseIdentities.map(h=>[h.phase,h.roles,h.alignments,h.statuses.map(x=>x.alive),h.statuses.map(x=>x.poisoned),h.statuses.map(x=>x.drunk),h.statuses.map(x=>x.forceFalse)]);
      if(JSON.stringify(phases)!==expectedPhases){if(diagnostics){diagnostics.phases++;diagnostics.sample??={type:'phases',actual:phases};}return;}
      if(proposal.recordTruth&&state.records.some(rec=>rec.kind!=='abnormalCount'&&Object.hasOwn(proposal.recordTruth,rec.id)&&root.ClockSolver.evaluate(rec,assignment,{...context,runtime})!==proposal.recordTruth[rec.id])){if(diagnostics){diagnostics.truth++;diagnostics.sample??={type:'truth',actual:Object.fromEntries(state.records.map(rec=>[rec.id,root.ClockSolver.evaluate(rec,assignment,{...context,runtime})]))};}return;}
      const score=root.ClockSolver.score(assignment,{...context,runtime},true);
      if(!exactMath&&JSON.stringify(score.errorPlayers)!==JSON.stringify(proposal.errors.slice().sort((a,b)=>a-b))){if(diagnostics){diagnostics.score++;diagnostics.sample??={type:'score',actual:score.errorPlayers};}return;}
      row={initialRoles:proposal.initialRoles,roles:world.roles.map(r=>r.id),phaseIdentities:world.phaseIdentities,currentIdentityKnown:true,projectionKind:'verified',unmodeledBranch:false,whiteboardNotes:world.whiteboardNotes,errors:score.cost,modeledErrors:score.cost,unchecked:score.unknown.size,processStatus:'verified',processReasons:[],errorPlayers:score.errorPlayers,claimErrorPlayers:score.claimErrorPlayers,informationErrorPlayers:score.informationErrorPlayers,wrongRecords:score.wrongRecords,uncheckedRecords:score.uncheckedRecords,witness:{actions:world.actions,events:world.events,observations:world.observations,observationTimes:world.observationTimes,informationSources:world.informationSources,changes:world.changes,registrations:world.registrationWitness,mathDetails:world.mathDetails||[],abnormalEvents:world.abnormalEvents}};
    },()=>Date.now()-start<(config.replayMs||1000));
    return {diagnostics,status:row?'verified':verified.status==='verified'?'model-mismatch':verified.status,matched:!!row,row,nodes:verified.nodes,elapsed:Date.now()-start,canLearnImpossible:!row&&['impossible','verified'].includes(verified.status)};
  }
  root.ClockConstraintReplay={replay};if(typeof module!=='undefined')module.exports=root.ClockConstraintReplay;
})(globalThis);

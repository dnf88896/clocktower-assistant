'use strict';
// A new round keeps the board and editable role rules; no role-name migration.
function clearedRound(current){
  const next=structuredClone(current),blank=M.fresh();
  next.players=blank.players;next.phases=blank.phases;next.records=[];delete next.abilityStatements;delete next.possibleSelectionRoles;delete next.selectionReports;next.informationMarks=[];next.facts=[];next.publicLog={phases:[]};
  const preferences=['maxMs','unlimitedTime','maxNodes','limit','maxSkillNodes','skillsEnabled','standardSkills','honestGoodInfo','honestGoodIdentity','goodHonestyVersion','trustNoInfluence','whiteboardUnsupported','assumeOngoing','fairSkillSearch','earlyPruning','stateMemoization','workerCount','reverseWorkerCount','equivalenceMerging','constraintSearch','enumerationWorker','necessaryNightResources'];
  next.solverConfig={...Object.fromEntries(preferences.filter(k=>current.solverConfig?.[k]!==undefined).map(k=>[k,current.solverConfig[k]])),counts:{'镇民':7,'外来者':2,'爪牙':2,'恶魔':1},events:[],fixedRoles:{},completeLife:false,completeEvents:false};
  return M.validate(next);
}
document.body.insertAdjacentHTML('beforeend',`<dialog id="clear-input-dialog" aria-labelledby="clear-input-title"><form id="clear-input-form"><div class="dialog-head"><h2 id="clear-input-title">清空本局输入</h2><button type="button" id="clear-input-close" aria-label="取消清空">×</button></div><div id="clear-input-content"></div><div class="actions"><button type="button" id="clear-input-cancel">取消，保留全部输入</button><button type="submit" class="danger" id="clear-input-next"></button></div></form></dialog>`);
let clearInputStep=0,clearInputBusy=false;
const clearInputDialog=$('#clear-input-dialog'),clearInputPhrase='清空本局';
function cancelInputClear(){clearInputStep=0;clearInputDialog.close();}
function drawInputClear(){
  const counts=`${state.records.length}条阶段信息、${(state.facts||[]).length}条客观事实、${state.phases.length}个阶段`;
  let html=`<p class="badge">第${clearInputStep}次确认 / 共3次</p><p>当前：${esc(counts)}。</p>`;
  if(clearInputStep===1)html+=`<p>将清空所有玩家昵称、初始及阶段身份声明、阶段信息、各阶段可能选择角色名单、客观事实（包括如果条件）、昼夜公共记录、外来者数量输入、时间轴假设、已确认身份与旧推理结果。</p><p>阶段重置为首夜和第一个白天，人数配置回到普通12人默认值。</p><p><b>保留当前板子、角色库、角色能力词条及夜间顺序。</b>清空前会在本机保存一份副本。</p><button type="button" id="clear-input-export">先导出当前备份</button>`;
  if(clearInputStep===2)html+=`<p>再次确认：这是清空整局输入，不是只删除当前阶段。</p><label><input type="checkbox" id="clear-input-ack" style="display:inline;width:auto"> 我确认清空当前对局，保留板子和角色能力。</label>`;
  if(clearInputStep===3)html+=`<p>最后确认。请输入 <b>${clearInputPhrase}</b>，再点击清空按钮。</p><label>确认文字<input id="clear-input-token" autocomplete="off" spellcheck="false" placeholder="${clearInputPhrase}"></label>`;
  $('#clear-input-content').innerHTML=html;
  const button=$('#clear-input-next');button.textContent=clearInputStep===1?'确认清空范围，继续（1/3）':clearInputStep===2?'再次确认，继续（2/3）':'清空本局输入（3/3）';button.disabled=clearInputStep!==1;
  if($('#clear-input-export'))$('#clear-input-export').onclick=()=>$('#export').click();
  if($('#clear-input-ack'))$('#clear-input-ack').onchange=()=>{button.disabled=!$('#clear-input-ack').checked;};
  if($('#clear-input-token')){$('#clear-input-token').oninput=()=>{button.disabled=$('#clear-input-token').value.trim()!==clearInputPhrase;};$('#clear-input-token').focus();}
}
$('#clear-inputs').onclick=()=>{clearInputBusy=false;clearInputStep=1;drawInputClear();clearInputDialog.showModal();};
$('#clear-input-close').onclick=$('#clear-input-cancel').onclick=cancelInputClear;
clearInputDialog.addEventListener('cancel',e=>{e.preventDefault();cancelInputClear();});
clearInputDialog.addEventListener('close',()=>{clearInputStep=0;});
$('#clear-input-form').onsubmit=e=>{
  e.preventDefault();if(!clearInputDialog.open||clearInputBusy)return;
  if(clearInputStep===1){clearInputStep=2;drawInputClear();return;}
  if(clearInputStep===2){if(!$('#clear-input-ack')?.checked)return;clearInputStep=3;drawInputClear();return;}
  if(clearInputStep!==3||$('#clear-input-token')?.value.trim()!==clearInputPhrase)return;
  clearInputBusy=true;$('#clear-input-next').disabled=true;
  try{
    const next=clearedRound(state),before=JSON.stringify(state);
    // Both writes must succeed before touching the live state or active worker.
    localStorage.setItem(KEY+'-before-clear',before);
    localStorage.setItem(KEY,JSON.stringify(next));
    discardSolverSession();solverRunId=null;if(solverWorker){solverWorker.onmessage=null;solverWorker.onerror=null;solverWorker.terminate();}solverWorker=null;solverResult=null;solverSnapshotRevision++;ClockResultStore.clear().catch(()=>toast('旧候选快照清除失败'));solverSnapshot='';solverDisplayPhase=null;
    state=next;phase=next.phases[0].id;tab='reports';editing=null;owner=null;detectedBoard=null;$('#file').value='';
    for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
    clearInputStep=0;clearInputBusy=false;render();$('#save-status').textContent='新对局已保存到本机';toast('已清空本局输入，板子和角色能力已保留');
  }catch(error){clearInputBusy=false;$('#clear-input-next').disabled=false;toast('清空失败，当前输入未清空：'+(error.message||'保存失败'));}
};

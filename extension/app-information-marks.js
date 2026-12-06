'use strict';
const reportsWithoutMarks=renderReports;
let editingInformationMark=null;
renderReports=function(){
 reportsWithoutMarks();
 const mark=(state.informationMarks||[]).find(m=>m.id===editingInformationMark);
 $('#main').insertAdjacentHTML('beforeend',`<details class="panel" id="information-mark-panel" ${mark?'open':''}><summary>固定隐藏标记（跨阶段共用）</summary><p class="notice">标记属于指定玩家的信息，不改变目标的真实身份。每个标记固定在一名座位上，不因死亡、变角色或阵营变化移动；范围按初始真实阵营判断。不同标记可以指向同一人。可留给算法推断，或填写已知人选作为硬约束。</p><form id="information-mark-form"><div class="fields"><label>标记名称<input id="mark-name" maxlength="80" value="${esc(mark?.name||'善良标记')}" required></label><label>供谁的信息使用<select id="mark-owner">${opts(state.players.map(p=>[p.id,playerName(p.id)]),mark?.owner||1)}</select></label><label>目标初始阵营<select id="mark-alignment">${opts(['善良','邪恶','任意'],mark?.alignment||'善良')}</select></label><label>已知标记人选（硬约束）<select id="mark-fixed">${opts([['','未知，由算法推断'],...state.players.map(p=>[p.id,playerName(p.id)])],mark?.fixedPlayer||'')}</select></label></div><label>候选座位（可多选）</label><div class="target-grid">${state.players.map(p=>`<label><input type="checkbox" name="mark-candidate" value="${p.id}" ${!mark||mark.candidates.includes(p.id)?'checked':''}>${p.id}号</label>`).join('')}</div><button type="submit">${mark?'保存修改':'添加固定标记'}</button>${mark?'<button type="button" id="mark-cancel">取消修改</button>':''}</form><div>${(state.informationMarks||[]).map(m=>`<p>${esc(m.name)} · ${m.owner}号专用 · 初始${esc(m.alignment)} · ${m.fixedPlayer?'已确定'+m.fixedPlayer+'号':'算法推断'} <button type="button" data-edit-mark="${esc(m.id)}">修改</button> <button type="button" data-remove-mark="${esc(m.id)}">删除</button></p>`).join('')}</div></details>`);
 $('#information-mark-form').onsubmit=e=>{
  e.preventDefault();const m={id:mark?.id||crypto.randomUUID(),name:$('#mark-name').value.trim(),owner:Number($('#mark-owner').value),alignment:$('#mark-alignment').value,candidates:selectedValues('mark-candidate').map(Number)};
  if($('#mark-fixed').value)m.fixedPlayer=Number($('#mark-fixed').value);
  if(!m.name||!m.candidates.length)return toast('请填写名称并选择候选座位');
  if(m.fixedPlayer&&!m.candidates.includes(m.fixedPlayer))return toast('已知人选必须在候选座位中');
  const next=structuredClone(state);next.informationMarks=next.informationMarks||[];const i=next.informationMarks.findIndex(x=>x.id===m.id);if(i<0)next.informationMarks.push(m);else next.informationMarks[i]=m;
  try{M.validate(next);state=next;editingInformationMark=null;persist();render();toast('固定标记已保存，各阶段共用');}catch(error){toast('保存失败；若修改来源，请先调整引用信息。'+error.message);}
 };
 if($('#mark-cancel'))$('#mark-cancel').onclick=()=>{editingInformationMark=null;render();};
 document.querySelectorAll('[data-edit-mark]').forEach(b=>b.onclick=()=>{editingInformationMark=b.dataset.editMark;render();$('#information-mark-panel').scrollIntoView?.({block:'nearest'});});
 document.querySelectorAll('[data-remove-mark]').forEach(b=>b.onclick=()=>{if(state.records.some(r=>ClockInfo.markReferences(r).includes(b.dataset.removeMark)))return toast('仍有信息引用此标记，请先修改或删除这些信息');state.informationMarks=state.informationMarks.filter(m=>m.id!==b.dataset.removeMark);editingInformationMark=null;persist();render();});
};

if(tab==='reports')render();

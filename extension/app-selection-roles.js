'use strict';
const renderReportsWithoutSelectionRoles=renderReports;
renderReports=function(){
  renderReportsWithoutSelectionRoles();
  const selected=ClockInfo.selectionRolesAt(state,phase),saved=selected!==null,ids=new Set(selected||[]);
  const roles=state.roles.filter(r=>!r.retired||ids.has(r.id)),groups=T.teams.map(team=>({team,roles:roles.filter(r=>r.team===team)})).filter(g=>g.roles.length);
  $('#main .timeline').insertAdjacentHTML('afterend',`<details class="panel" id="selection-roles-panel"><summary>本阶段可能选择玩家的能力角色 · ${saved?selected.length+'个角色':'未设置'}</summary><p class="notice">旧版兼容名单：新角色选人规则优先于此名单。这是本阶段的可能选择资格名单，不代表已经行动或选中过谁，不计入真假信息和错误人数。按实际使用的能力角色匹配，包括复制来的能力；不需要知道玩家真实阵营。各阶段分别保存。已配置的主动能力按实际选择结算；此名单用于补充信息位等未建模的选择。未设置时保留未知可能，明确空名单不补充。</p><form id="selection-roles-form"><div class="actions"><button type="button" id="selection-add-evil">勾选板子中的邪恶角色</button><button type="button" id="selection-add-claims">勾选本阶段善良角色自称</button><button type="button" id="selection-clear-checks">取消全部勾选</button></div>${groups.map(g=>`<fieldset><legend>${esc(g.team)}</legend><div class="tag-options">${g.roles.map(r=>`<label><input type="checkbox" name="possible-selector-role" value="${esc(r.id)}" ${ids.has(r.id)?'checked':''}>${esc(r.name)}${r.retired?'（已离开当前板子）':''}</label>`).join('')}</div></fieldset>`).join('')||'<p class="empty">请先导入板子角色。</p>'}<p class="small">不勾选任何角色再保存，表示本阶段名单明确为空；“移除本阶段名单”恢复为未设置。未保存的勾选不会生效。</p><div class="actions"><button type="submit" class="primary">保存本阶段名单</button><button type="button" id="selection-remove-phase" ${saved?'':'disabled'}>移除本阶段名单</button></div></form></details>`);
  const boxes=()=>[...document.querySelectorAll('input[name="possible-selector-role"]')];
  const add=predicate=>boxes().forEach(el=>{const r=state.roles.find(r=>r.id===el.value);if(predicate(r))el.checked=true;});
  $('#selection-add-evil').onclick=()=>add(r=>!r.retired&&['爪牙','恶魔'].includes(r.team));
  $('#selection-add-claims').onclick=()=>{const claims=new Set(state.players.map(p=>M.claimAt(state,p,phase)));add(r=>claims.has(r.id)&&['镇民','外来者'].includes(r.team));};
  $('#selection-clear-checks').onclick=()=>boxes().forEach(el=>el.checked=false);
  function save(roles){
    const previous=state,next=structuredClone(state);next.possibleSelectionRoles=(next.possibleSelectionRoles||[]).filter(x=>x.phase!==phase);
    if(roles!==null)next.possibleSelectionRoles.push({phase,roles});
    next.possibleSelectionRoles.sort((a,b)=>next.phases.findIndex(p=>p.id===a.phase)-next.phases.findIndex(p=>p.id===b.phase));
    if(!next.possibleSelectionRoles.length)delete next.possibleSelectionRoles;
    try{M.validate(next);state=next;if(!persist()){state=previous;return;}render();toast(roles===null?'已移除本阶段名单，恢复为未设置':'已保存本阶段可能选择角色名单');}catch(e){state=previous;toast(e.message);}
  }
  $('#selection-roles-form').onsubmit=e=>{e.preventDefault();save(boxes().filter(el=>el.checked).map(el=>el.value));};
  $('#selection-remove-phase').onclick=()=>save(null);
};
// Earlier modules have already rendered the initial page before this extension loads.
if(tab==='reports')renderReports();

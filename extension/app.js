'use strict';
const M=ClockModel, KEY='clocktower-input-v1';
let state=M.fresh(), tab='reports', phase='n1', roleId='r0', editing=null, owner=null;
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let loadError='';try{const stored=localStorage.getItem(KEY);if(stored){const parsed=JSON.parse(stored);if(!parsed.abilityWordsVersion&&!localStorage.getItem(KEY+'-before-words'))localStorage.setItem(KEY+'-before-words',stored);const migrated=!parsed.abilityWordsVersion;state=M.validate(parsed);if(migrated)localStorage.setItem(KEY,JSON.stringify(state));}}catch(e){loadError='无法读取本地数据，请先导入有效备份。';}
const opts=(items,current)=>items.map(x=>{const [v,t]=Array.isArray(x)?x:[x,x];return `<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(t)}</option>`;}).join('');
const appVersion=globalThis.chrome?.runtime?.getManifest?.()?.version;if(appVersion&&$('#app-version'))$('#app-version').textContent='推理初筛 · v'+appVersion;
const roleName=id=>state.roles.find(r=>r.id===id)?.name||'未声明';
const playerName=id=>`${id}号${state.players[id-1]?.name?' · '+state.players[id-1].name:''}`;
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').style.display='none',3200);}
function persist(){if(typeof invalidateSolverSession==='function')invalidateSolverSession();try{localStorage.setItem(KEY,JSON.stringify(state));$('#save-status').textContent='已保存到本机';return true;}catch(e){$('#save-status').textContent='保存失败，请导出备份';toast('本地保存失败，请立即导出备份');return false;}}
function describe(r){const t=r.targets.map(n=>n+'号').join('、');if(r.kind==='alignment')return `${t}中${r.op}${r.count}名${r.value}阵营`;if(r.kind==='identity')return `${t}中${r.op}${r.count}名是「${r.value}」`;if(r.kind==='state')return `${t}：${r.value}`;if(r.kind==='action')return `选择${t}，声称效果：${r.value}`;return r.value||'自定义信息';}
function render(){document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));if(tab==='reports')renderReports();else if(tab==='roles')renderRoles();else renderOverview();}
function renderReports(){const current=state.phases.find(p=>p.id===phase)||state.phases[0];phase=current.id;
  $('#main').innerHTML=`<div class="heading"><div><span class="badge">阶段信息</span><h2 style="margin-top:8px">${esc(M.phaseLabel(current))}</h2><p>选择对应阶段，录入每个人当前版本的说法。可返回任意阶段修改。</p></div><button id="next-phase" class="primary">添加下一阶段</button></div><div class="timeline">${state.phases.map(p=>`<button data-phase="${p.id}" class="${phase===p.id?'selected':''}">${M.phaseLabel(p)} <span class="small">${[...state.records,...(state.abilityStatements||[])].filter(r=>r.phase===p.id).length}</span></button>`).join('')}</div><div class="grid">${state.players.map(p=>{const records=[...state.records,...(state.abilityStatements||[])].filter(r=>r.player===p.id&&r.phase===phase);return `<article class="card"><div class="card-head"><h3><span class="seat">${p.id}</span>${esc(p.name||'玩家')}</h3><span class="small">${records.length}条</span></div><label>玩家昵称<input data-name="${p.id}" value="${esc(p.name)}" placeholder="可选昵称" maxlength="30"></label><label>自称角色 · 本阶段结束时<select data-claim="${p.id}">${opts([['','未知／未声明'],...state.roles.map(r=>[r.id,r.name])],M.claimAt(state,p,phase))}</select></label><p class="small">后续阶段默认沿用；变身当晚在这里更新，之前阶段保留。</p>${records.length?records.map(r=>`<div class="record">${(state.abilityStatements||[]).some(x=>x.id===r.id)?'<span class="badge">能力声明（允许真假）</span>':''}<p>${esc(describe(r))}</p>${r.kind==='custom'?'<span class="badge">不计入逻辑推理</span>':''}${r.note?`<div class="small">${esc(r.note)}</div>`:''}<div class="actions"><button data-edit="${r.id}">修改</button><button data-delete="${r.id}">删除</button></div></div>`).join(''):'<div class="empty">这个阶段还没有录入信息</div>'}<button class="add-record" data-add="${p.id}">＋ 添加信息</button></article>`;}).join('')}</div>`;
  $('#next-phase').onclick=()=>{const p=M.nextPhase(state);state.phases.push(p);phase=p.id;persist();render();};
  document.querySelectorAll('[data-phase]').forEach(b=>b.onclick=()=>{phase=b.dataset.phase;render();});
  document.querySelectorAll('[data-name]').forEach(i=>i.onchange=()=>{state.players[Number(i.dataset.name)-1].name=i.value.trim();persist();render();});
  document.querySelectorAll('[data-claim]').forEach(i=>i.onchange=()=>{const p=state.players[Number(i.dataset.claim)-1];if(phase===state.phases[0].id){p.role=i.value;p.claimsAreCurrent=true;if(p.phaseClaims)delete p.phaseClaims[phase];}else{p.phaseClaims={...(p.phaseClaims||{}),[phase]:i.value};}persist();render();});
  document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>openRecord(Number(b.dataset.add)));
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const r=[...state.records,...(state.abilityStatements||[])].find(r=>r.id===b.dataset.edit);openRecord(r.player,r);});
  document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{state.records=state.records.filter(r=>r.id!==b.dataset.delete);if(state.abilityStatements)state.abilityStatements=state.abilityStatements.filter(r=>r.id!==b.dataset.delete);persist();render();});
}
let openRecord,recordFields,renderRoles;
$('#close-dialog').onclick=$('#cancel-dialog').onclick=()=>$('#editor').close();
function renderOverview(){const rows=state.phases.flatMap(p=>[...state.records,...(state.abilityStatements||[])].filter(r=>r.phase===p.id).sort((a,b)=>a.player-b.player).map(r=>`<tr><td>${M.phaseLabel(p)}</td><td>${esc(playerName(r.player))}</td><td>${esc(roleName(M.claimAt(state,state.players[r.player-1],r.phase)))}</td><td>${(state.abilityStatements||[]).some(x=>x.id===r.id)?'<span class="badge">能力声明</span> ':''}${esc(describe(r))}${r.kind==='custom'?' <span class="badge">人工参考</span>':''}${r.note?`<p>${esc(r.note)}</p>`:''}</td></tr>`));$('#main').innerHTML=`<div class="heading"><div><span class="badge">全局总览</span><h2 style="margin-top:8px">已录入的线索</h2><p>按信息所属阶段整理，不记录发言时间。</p></div></div><div class="metrics"><div class="metric"><strong>12</strong>名玩家</div><div class="metric"><strong>${state.phases.length}</strong>个阶段</div><div class="metric"><strong>${state.records.length+(state.abilityStatements||[]).length}</strong>条信息／声明</div></div><div class="panel scroll"><table><thead><tr><th>阶段</th><th>来源</th><th>该阶段自称角色</th><th>所报信息</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="4" class="empty">尚无信息。请在“阶段信息”中添加。</td></tr>'}</tbody></table></div><p class="notice">“逻辑推理”页提供按已建模信息错误人数排序的身份初筛；完整技能过程尚未自动求解。</p>`;}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render();});
$('#export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='钟楼推演备份.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('#import').onclick=()=>$('#file').click();
$('#file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>5e6)throw Error('备份文件不能超过5MB');const next=M.validate(JSON.parse(await f.text()));if(!confirm('导入将替换当前全部数据。建议先导出当前备份，是否继续？'))return;state=next;phase=state.phases[0].id;roleId=state.roles[0]?.id||'';persist();render();toast('备份已导入');}catch(err){toast(err.message||'导入失败');}finally{e.target.value='';}};

let detectedBoard=null;
async function requestCurrentBoard(){
  if(window.parent!==window)return new Promise((resolve,reject)=>{
    const id=crypto.randomUUID();
    const finish=()=>{clearTimeout(timer);window.removeEventListener('message',receive);};
    const receive=e=>{
      if(e.source!==window.parent||e.origin!=='https://botcgrimoire.top'||e.data?.channel!=='clocktower-frame-result'||e.data.id!==id)return;
      finish();if(e.data.error)reject(Error(e.data.error));else resolve(ClockReader.buildBoard(e.data.snapshot));
    };
    const timer=setTimeout(()=>{finish();reject(Error('无法连接游戏页面，请重新加载扩展并刷新游戏网页'));},7000);
    window.addEventListener('message',receive);
    window.parent.postMessage({channel:'clocktower-frame-request',id},'https://botcgrimoire.top');
  });
  if(!globalThis.chrome?.runtime?.id)throw Error('自动读取需要使用浏览器扩展。请在游戏网站右下角打开“钟楼推演”');
  const response=await chrome.runtime.sendMessage({type:'READ_BOARD_FROM_SITE'});
  if(!response||response.error)throw Error(response?.error||'未读取到剧本');return ClockReader.buildBoard(response.snapshot);
}
$('#read-board').onclick=async()=>{
  const button=$('#read-board');button.disabled=true;button.textContent='正在读取…';
  try{
    const board=ClockReader.validateBoard(await requestCurrentBoard());detectedBoard=board;
    const same=state.board&&ClockReader.fingerprint(state.board)===ClockReader.fingerprint(board);
    const occupied=state.records.length>0||state.players.some(p=>p.role||p.name);
    $('#board-preview').innerHTML=`<h3>${esc(board.name)}</h3><p>${board.roles.length}个角色 · 首夜${board.firstNight.length}个步骤 · 其他夜${board.otherNight.length}个步骤</p><p class="notice">${same?'与已导入板子一致，可刷新角色和顺序。':state.board?'检测到新板子或顺序发生变化，请选择导入方式。':'已读取网页当前板子，请核对后导入。'}</p>${board.warnings.map(w=>`<p class="notice">${esc(w)}</p>`).join('')}<label>导入方式<select id="board-mode">${opts([['new','开始新对局（清空当前玩家声称和阶段信息）'],['update','更新当前对局（保留已有信息和角色配置）']],same||!occupied?'update':'new')}</select></label><p class="notice">更新当前对局时，已被信息引用的旧角色会标为“旧剧本引用”；未引用的旧角色会移出。建议换板子时开始新对局。</p><label><input type="checkbox" id="board-use-library" checked style="display:inline;width:auto"> 从本地能力库自动套用新导入角色（保留当前已有配置，顺序以本板为准）</label><div class="scroll" style="max-height:35vh"><table><thead><tr><th>角色</th><th>首夜</th><th>其他夜</th></tr></thead><tbody>${board.roles.map(r=>`<tr><td>${esc(r.name)} <span class="small">${esc(r.team)}</span></td><td>${r.firstOrder??'—'}</td><td>${r.otherOrder??'—'}</td></tr>`).join('')}</tbody></table></div>`;
    $('#board-dialog').showModal();
  }catch(e){toast(e.message||'读取失败，请刷新游戏网页后重试');}
  finally{button.disabled=false;button.textContent='读取当前板子';}
};
$('#close-board').onclick=()=>$('#board-dialog').close();
$('#backup-before-board').onclick=()=>$('#export').click();
$('#apply-board').onclick=()=>{
  if(!detectedBoard)return;
  try{
    const mode=$('#board-mode').value;let next=M.applyBoard(state,detectedBoard,mode),restored=0,warnings=[];
    if($('#board-use-library')?.checked){try{const loaded=ClockRoleLibrary.apply(next,ClockRoleLibrary.load(localStorage),{skipIds:mode==='update'?state.roles.map(r=>r.id):[]});next=loaded.state;restored=loaded.applied.length;warnings=loaded.warnings;}catch(error){warnings=['本地能力库未套用：'+error.message];}}

    // Keep a recovery copy before replacing the workspace. A failed write leaves current data unchanged.
    localStorage.setItem(KEY+'-before-board',JSON.stringify(state));
    localStorage.setItem(KEY,JSON.stringify(next));
    state=next;globalThis.roleLibraryWarnings=warnings;phase=state.phases[0].id;roleId=state.roles[0]?.id||'';tab='roles';
    $('#board-dialog').close();persist();render();toast('已导入角色和夜间顺序'+(restored?'，复用'+restored+'个本地能力配置':'')+(warnings.length?'，请查看能力库提示':''));
  }catch(e){toast(e.message||'导入失败，当前数据未变更');}
};
render();if(loadError)toast(loadError);


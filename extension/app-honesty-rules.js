'use strict';
function honestyRuleFields(a){const h=a.honesty||{};return `<details style="margin-top:12px"><summary>自称与信息的例外词条（按真实身份）</summary><p class="notice">仅当玩家当时的真实身份具有这些词条时生效。允许的额外自称按角色类型限制，不执行自称角色的能力。信息真假不限不添加真实醉酒状态，也不因信息错误自动计入数学家异常。本人声明的选择仍按善良玩家如实选择核对，不受此信息例外或毒醉放宽。这两项是本项目的简化身份规则，不随复制能力继承。</p><label>允许额外自称哪些类型的角色（可多选）</label><div class="tag-options">${T.teams.map(t=>`<label><input type="checkbox" name="honesty-claim-type" value="${esc(t)}" ${(h.claimTypes||[]).includes(t)?'checked':''}>${esc(t)}</label>`).join('')}</div><label><input id="honesty-information-unrestricted" type="checkbox" style="display:inline;width:auto" ${h.informationUnrestricted?'checked':''}> 本人信息允许正确或错误（不作为真假硬约束）</label><div class="actions"><button type="button" id="honesty-town-template">预填：镇民自称＋信息真假不限</button><button type="button" id="honesty-good-template">预填：镇民／外来者自称＋信息真假不限</button></div></details>`;}
function setupHonestyRuleEditor(){
 const fill=types=>{document.querySelectorAll('[name="honesty-claim-type"]').forEach(x=>x.checked=types.includes(x.value));$('#honesty-information-unrestricted').checked=true;};
 $('#honesty-town-template').onclick=()=>fill(['镇民']);$('#honesty-good-template').onclick=()=>fill(['镇民','外来者']);
 return ()=>({claimTypes:selectedValues('honesty-claim-type'),informationUnrestricted:$('#honesty-information-unrestricted').checked});
}

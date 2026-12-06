// Runs in the page world. Read only public script definitions, never seat identities or reminders.
(() => {
  if(window.__clockReaderInstalled)return;
  window.__clockReaderInstalled=true;
  window.addEventListener('message',event=>{
    if(event.source!==window||event.origin!==location.origin||event.data?.channel!=='clocktower-page-request'||typeof event.data.id!=='string')return;
    const id=event.data.id;
    try{
      const vm=document.querySelector('#app')?.__vue__;
      const s=vm?.$store?.state;
      if(!s?.roles||typeof s.roles.values!=='function')throw Error('无法识别网站剧本数据，请等待网页加载完成后重试');
      const safe=r=>({id:r.id,name:r.name,team:r.team,ability:r.ability,firstNight:r.firstNight,otherNight:r.otherNight});
      const snapshot={name:s.edition?.name,author:s.edition?.author,roles:[...s.roles.values()].map(safe),firstNight:Array.isArray(s.firstNight)?[...s.firstNight]:[],otherNight:Array.isArray(s.otherNight)?[...s.otherNight]:[],playerCount:s.players?.players?.length||0,fabled:(s.players?.fabled||[]).map(safe),forwardEvilInfo:!!s.grimoire?.isForwardEvilInfo};
      window.postMessage({channel:'clocktower-page-result',id,snapshot},location.origin);
    }catch(error){window.postMessage({channel:'clocktower-page-result',id,error:String(error.message||error)},location.origin);}
  });
})();

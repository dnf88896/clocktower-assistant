(() => {
  if (document.getElementById('clocktower-assistant-host')) return;
  const host = document.createElement('div');
  host.id = 'clocktower-assistant-host';
  host.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;max-width:calc(100vw - 24px);';
  const root = host.attachShadow({mode:'open'});
  const style = document.createElement('style');
  style.textContent = `
    [hidden]{display:none!important}
    button{border:1px solid #d3aa65;background:#17202c;color:#f2dfb8;padding:11px 16px;border-radius:30px;cursor:pointer;font:14px sans-serif;white-space:nowrap}
    iframe{position:fixed;inset:12px 12px 76px auto;width:min(1400px,calc(100vw - 24px));height:calc(100dvh - 88px);border:1px solid #566071;border-radius:16px;background:#111923;box-shadow:0 20px 80px #0008;transition:opacity .1s linear}
    .transparency{display:flex;align-items:center;gap:6px;padding:9px;border:1px solid #667386;border-radius:24px;background:#17202cf5;color:#f2dfb8;font:13px sans-serif;white-space:nowrap}
    input[type=range]{width:84px;accent-color:#e7bd76;margin:0;cursor:pointer}
    output{min-width:28px;text-align:right}
    @media(max-width:400px){input[type=range]{width:64px}.transparency{gap:4px;padding:9px 7px}}
  `;
  const frame = document.createElement('iframe');
  frame.title = '钟楼推演信息录入'; frame.src = chrome.runtime.getURL('app.html'); frame.hidden = true;
  const transparencyKey='clocktower-assistant-panel-transparency';
  const transparency=document.createElement('label');transparency.className='transparency';transparency.hidden=true;
  transparency.title='透明度越高，越能看到后方板子；0%为完全不透明。';
  const slider=document.createElement('input');slider.type='range';slider.min='0';slider.max='75';slider.step='5';slider.setAttribute('aria-label','面板透明度');
  const transparencyValue=document.createElement('output');transparencyValue.setAttribute('aria-live','polite');
  let savedTransparency=35;
  try{const saved=localStorage.getItem(transparencyKey);if(saved!==null&&saved.trim()!==''&&Number.isFinite(Number(saved)))savedTransparency=Math.round(Math.max(0,Math.min(75,Number(saved)))/5)*5;}catch{}
  slider.value=String(savedTransparency);
  function applyTransparency(save){const percent=Number(slider.value);frame.style.opacity=String(1-percent/100);transparencyValue.textContent=percent+'%';slider.setAttribute('aria-valuetext','透明度'+percent+'%');if(save)try{localStorage.setItem(transparencyKey,String(percent));}catch{}}
  slider.addEventListener('input',()=>applyTransparency(true));applyTransparency(false);
  transparency.append('透明度',slider,transparencyValue);
  const extensionOrigin=chrome.runtime.getURL('').replace(/\/$/,'');
  const pending=new Map();
  function readBoard(){return new Promise((resolve,reject)=>{
    const id=crypto.randomUUID();
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('读取超时，请在扩展管理页重新加载插件，再刷新游戏页面'));},5000);
    pending.set(id,{resolve,reject,timer});
    window.postMessage({channel:'clocktower-page-request',id},location.origin);
  });}
  window.addEventListener('message',event=>{
    if(event.source===window&&event.origin===location.origin&&event.data?.channel==='clocktower-page-result'){
      const job=pending.get(event.data.id);if(!job)return;pending.delete(event.data.id);clearTimeout(job.timer);
      if(event.data.error)job.reject(Error(event.data.error));else {try{if(!Array.isArray(event.data.snapshot?.roles)||event.data.snapshot.roles.length>1000)throw Error('当前剧本数据格式无效');job.resolve(event.data.snapshot);}catch(e){job.reject(e);}}
    }
    if(event.source===frame.contentWindow&&event.origin===extensionOrigin&&event.data?.channel==='clocktower-frame-request'){
      const id=event.data.id;
      readBoard().then(snapshot=>frame.contentWindow.postMessage({channel:'clocktower-frame-result',id,snapshot},extensionOrigin)).catch(e=>frame.contentWindow.postMessage({channel:'clocktower-frame-result',id,error:e.message},extensionOrigin));
    }
  });
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(sender.id!==chrome.runtime.id||message?.type!=='READ_CURRENT_BOARD')return;
    readBoard().then(snapshot=>respond({snapshot})).catch(e=>respond({error:e.message}));return true;
  });
  const button = document.createElement('button'); button.textContent = '钟楼推演';
  button.onclick = () => { frame.hidden = !frame.hidden;transparency.hidden=frame.hidden; button.textContent = frame.hidden ? '钟楼推演' : '收起推演'; };
  root.append(style, frame, transparency, button); document.documentElement.append(host);
})();

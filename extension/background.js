chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL('app.html') }));
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL(''))||message?.type!=='READ_BOARD_FROM_SITE')return;
  (async()=>{
    const tabs=await chrome.tabs.query({url:'https://botcgrimoire.top/*',currentWindow:true});
    if(!tabs.length)throw Error('请先在当前 Edge 窗口打开游戏网站，并选择一个板子');
    if(tabs.length>1)throw Error('当前窗口有多个游戏网页，请到目标网页右下角的“钟楼推演”内读取');
    return await chrome.tabs.sendMessage(tabs[0].id,{type:'READ_CURRENT_BOARD'});
  })().then(respond).catch(e=>respond({error:e.message||'无法连接游戏页面，请刷新后重试'}));return true;
});

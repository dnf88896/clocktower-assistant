(function(root){
 'use strict';
 let connection;
 function open(){if(!connection)connection=new Promise((resolve,reject)=>{if(!root.indexedDB){reject(Error('浏览器不支持候选本地存储'));return;}const q=root.indexedDB.open('clocktower-result-snapshot-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('snapshots');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});return connection;}
 async function request(mode,action){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('snapshots',mode),q=action(tx.objectStore('snapshots'));tx.oncomplete=()=>resolve(q.result);tx.onerror=tx.onabort=()=>reject(tx.error||Error('候选保存事务失败'));});}
 root.ClockResultStore={load:()=>request('readonly',s=>s.get('latest')),save:value=>request('readwrite',s=>s.put(value,'latest')),clear:()=>request('readwrite',s=>s.delete('latest'))};
})(globalThis);

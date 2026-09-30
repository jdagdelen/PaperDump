const {contextBridge,ipcRenderer,webUtils}=require('electron');
contextBridge.exposeInMainWorld('paperdump',{
 setReaderActive:active=>ipcRenderer.invoke('reader:active',active),
 onReaderPinch:callback=>{const listener=(_event,phase)=>callback(phase);ipcRenderer.on('reader:pinch',listener);return ()=>ipcRenderer.removeListener('reader:pinch',listener);},
 onReaderZoom:callback=>{const listener=(_event,amount)=>callback(amount);ipcRenderer.on('reader:zoom',listener);return ()=>ipcRenderer.removeListener('reader:zoom',listener);},
 list:()=>ipcRenderer.invoke('papers:list'),
 get:id=>ipcRenderer.invoke('papers:get',id),
 update:(id,patch)=>ipcRenderer.invoke('papers:update',id,patch),
 read:id=>ipcRenderer.invoke('papers:read',id),
 import:()=>ipcRenderer.invoke('papers:import'),
 importDropped:files=>ipcRenderer.invoke('papers:drop',Array.from(files,file=>webUtils.getPathForFile(file))),
 citationDetails:(parentId,index)=>ipcRenderer.invoke('citation:details',parentId,index),
 downloadCitation:(parentId,index)=>ipcRenderer.invoke('citation:download',parentId,index),
 openCitation:(parentId,index,search=false)=>ipcRenderer.invoke('citation:open',parentId,index,search),
 openLink:url=>ipcRenderer.invoke('links:open',url),
 retry:id=>ipcRenderer.invoke('papers:retry',id),
 showLibrary:()=>ipcRenderer.invoke('library:show'),
 account:()=>ipcRenderer.invoke('openai:status'),
 connect:id=>ipcRenderer.invoke('openai:connect',id),
 cancelConnect:()=>ipcRenderer.invoke('openai:cancel'),
 selectAccount:id=>ipcRenderer.invoke('openai:select',id),
 disconnect:()=>ipcRenderer.invoke('openai:disconnect'),
 onChange:callback=>{const listener=()=>callback();ipcRenderer.on('library:changed',listener);return ()=>ipcRenderer.removeListener('library:changed',listener);}
});

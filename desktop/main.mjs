import {app,BrowserWindow,ipcMain,dialog,shell,safeStorage,protocol,Menu} from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {servePDF} from './pdf-protocol.mjs';
import {LinkDiscoveryQueue} from './link-discovery.mjs';
import {VenueQueue} from './venues.mjs';
import {SearchIndex} from './search-index.mjs';
import {Library} from './library.mjs';
import {OpenAIAuth} from './openai-auth.mjs';
import {ExtractionQueue} from './extraction-queue.mjs';
import {CitationDownloads} from './citation-download.mjs';
const dirname=path.dirname(fileURLToPath(import.meta.url));
let window,library,auth,queue,readerActive=false;
app.setName('PaperDump');
protocol.registerSchemesAsPrivileged([{scheme:'paperdump',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);
if(!app.requestSingleInstanceLock())app.quit();
else app.whenReady().then(async()=>{
 library=new Library(path.join(app.getPath('userData'),'library'));
 protocol.handle('paperdump',request=>servePDF(request,library));
 let searchIndex,venues,linkDiscovery;
 const notify=()=>{void searchIndex?.kick();void venues?.kick();void linkDiscovery?.kick();if(window&&!window.isDestroyed())window.webContents.send('library:changed');};
 auth=new OpenAIAuth({directory:path.join(app.getPath('userData'),'openai'),encrypt:value=>{if(!safeStorage.isEncryptionAvailable())throw new Error('Secure credential storage is unavailable on this Mac.');return safeStorage.encryptString(value);},decrypt:value=>safeStorage.decryptString(value),openBrowser:url=>shell.openExternal(url),onChange:()=>{notify();if(auth.status().connected)queue?.reconnect();}});
 try{await auth.init();}catch(e){auth.error=e.message;}
 queue=new ExtractionQueue({library,auth,onChange:notify});
 const citations=new CitationDownloads({library,queue,onChange:notify});
 let importTail=Promise.resolve();
 function importPaths(paths){if(!Array.isArray(paths)||paths.length>200||paths.some(p=>typeof p!=='string'||!path.isAbsolute(p)))throw new Error('Drop PDF files from your computer.');const task=importTail.then(async()=>{const results=[];for(const p of paths){try{if(!/\.pdf$/i.test(p))throw new Error('Only PDF files can be imported.');const paper=await library.importFile(p,async()=>({}));results.push({id:paper.id,title:paper.title,duplicate:!!paper.duplicate});queue.enqueue(paper.id);notify();}catch(e){results.push({error:e.message,filename:path.basename(p)});}}return results;});importTail=task.catch(()=>{});return task;}
 function handle(channel,fn){ipcMain.handle(channel,(event,...args)=>{const frame=event.senderFrame;const url=frame?.url||'';const trusted=process.argv.includes('--dev')?new URL(url).origin==='http://127.0.0.1:5173':url===new URL('../dist/index.html',import.meta.url).href;if(!window||event.sender!==window.webContents||frame!==window.webContents.mainFrame||!trusted)throw new Error('Untrusted request.');return fn(...args);});}
 handle('reader:active',active=>{readerActive=active===true;});
 handle('papers:list',()=>library.list());
 handle('papers:search',query=>searchIndex.search(query));
 handle('papers:get',id=>library.get(id));
 handle('papers:read-at',id=>{const paper=library.get(id);const result=library.save({...paper,lastRead:Date.now()});notify();return result;});
 handle('papers:update',(id,patch)=>{const result=library.update(id,patch);notify();return result;});
 handle('papers:read',async id=>new Uint8Array(await fs.readFile(library.file(id))));
 handle('papers:retry',id=>queue.enqueue(id,{force:true}));
 async function choosePDFs(){const {canceled,filePaths}=await dialog.showOpenDialog(window,{properties:['openFile','multiSelections'],filters:[{name:'PDF documents',extensions:['pdf']}]});return canceled?[]:importPaths(filePaths);}
 handle('papers:import',choosePDFs);
 Menu.setApplicationMenu(Menu.buildFromTemplate([...(process.platform==='darwin'?[{role:'appMenu'}]:[]),{label:'File',submenu:[{label:'Import PDFs…',accelerator:'CmdOrCtrl+O',click:async()=>{try{const results=await choosePDFs();window?.webContents.send('papers:import-result',results);}catch(error){dialog.showErrorBox('Could not import PDFs',error.message);}}},{type:'separator'},{role:process.platform==='darwin'?'close':'quit'}]},{role:'editMenu'},{role:'viewMenu'},{role:'windowMenu'}]));
 handle('papers:drop',paths=>importPaths(paths));
 handle('citation:details',(parentId,index)=>citations.details(parentId,index));
 handle('citation:download',(parentId,index)=>citations.download(parentId,index));
 handle('citation:open',async(parentId,index,search=false)=>{const {reference}=citations.reference(parentId,index);const url=search?`https://scholar.google.com/scholar?q=${encodeURIComponent(reference.title)}`:reference.doi?`https://doi.org/${encodeURIComponent(reference.doi)}`:reference.url||`https://scholar.google.com/scholar?q=${encodeURIComponent(reference.title)}`;const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Only HTTPS links can be opened.');await shell.openExternal(u.href);});
 handle('links:open',async url=>{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Only HTTPS links can be opened.');await shell.openExternal(u.href);});
 handle('library:show',()=>shell.openPath(library.root));
 handle('openai:status',()=>auth.status());
 handle('openai:connect',id=>auth.connect(id));
 handle('openai:cancel',()=>auth.cancel());
 handle('openai:select',async id=>{queue.pause();linkDiscovery.pause();return auth.select(id);});
 handle('openai:disconnect',async()=>{queue.pause();linkDiscovery.pause();return auth.disconnect();});
 function createWindow(){window=new BrowserWindow({width:1400,height:900,minWidth:850,minHeight:600,title:'PaperDump',backgroundColor:'#fafbf9',webPreferences:{preload:path.join(dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});window.webContents.on('did-start-loading',()=>{readerActive=false;});window.webContents.on('console-message',event=>{if(event.level==='error'||event.message?.startsWith('[reader timing]'))console.error('[renderer]',event.message);});window.webContents.on('render-process-gone',(_event,details)=>console.error('[renderer exit]',details.reason));window.webContents.on('input-event',(_event,input)=>{if(readerActive&&['gesturePinchBegin','gesturePinchEnd'].includes(input.type))window.webContents.send('reader:pinch',input.type==='gesturePinchBegin'?'begin':'end');});window.webContents.on('before-input-event',(event,input)=>{if(!readerActive||input.type!=='keyDown'||!(input.control||input.meta)||input.alt)return;const key=input.key;const zoomIn=['+','='].includes(key)||input.code==='NumpadAdd';const zoomOut=['-','_'].includes(key)||input.code==='NumpadSubtract';const amount=zoomIn?0.1:zoomOut?-0.1:0;if(!amount)return;event.preventDefault();window.webContents.send('reader:zoom',amount);});window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',(event,url)=>{if(url!==window.webContents.getURL())event.preventDefault();});if(process.argv.includes('--dev'))window.loadURL('http://127.0.0.1:5173');else window.loadFile(path.join(dirname,'../dist/index.html'));window.once('ready-to-show',()=>{window.show();window.focus();app.focus({steal:true});});}
 linkDiscovery=new LinkDiscoveryQueue({library,auth,onChange:notify});
 venues=new VenueQueue(library,notify);
 searchIndex=new SearchIndex(library,notify);
 app.on('before-quit',()=>{searchIndex.close();venues.close();linkDiscovery.close();});
 createWindow();queue.start();void searchIndex.kick();void venues.kick();void linkDiscovery.kick();
 app.on('second-instance',()=>{window?.show();window?.focus();});
 app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});
 app.on('window-all-closed',()=>app.quit());
 app.on('before-quit',()=>{queue.close();auth.cancel();});
}).catch(e=>{dialog.showErrorBox('PaperDump could not start',e.message);app.quit();});

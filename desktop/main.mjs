import {app,BrowserWindow,ipcMain,dialog,shell,safeStorage,protocol,Menu,screen} from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {servePDF} from './pdf-protocol.mjs';
import {keychainAccess} from './keychain-access.mjs';
import {readWindowState,rememberWindow} from './window-state.mjs';
import {resolveLibraryLocation,scheduleLibraryLocation} from './library-location.mjs';
import {FilenameQueue} from './filename-queue.mjs';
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
 if(process.platform==='darwin')app.dock.setIcon(path.join(dirname,'assets/icon.png'));
 const location=await resolveLibraryLocation(app.getPath('userData'));
 library=new Library(location.root);
 if(location.error)dialog.showErrorBox('Library location',location.error);
 protocol.handle('paperdump',request=>servePDF(request,library));
 let searchIndex,venues,linkDiscovery,filenames;
 let refreshScheduled=false;
 const notify=()=>{
  if(refreshScheduled)return;
  refreshScheduled=true;
  setImmediate(()=>{
   refreshScheduled=false;
   if(window&&!window.isDestroyed())window.webContents.send('library:changed');
   setImmediate(()=>{void searchIndex?.kick();void venues?.kick();void linkDiscovery?.kick();void filenames?.kick();});
  });
 };
 auth=new OpenAIAuth({directory:path.join(app.getPath('userData'),'openai'),encrypt:value=>{if(!safeStorage.isEncryptionAvailable())throw new Error('Secure credential storage is unavailable on this Mac.');return safeStorage.encryptString(value);},decrypt:value=>safeStorage.decryptString(value),openBrowser:url=>shell.openExternal(url),onChange:()=>{notify();if(auth.status().connected)queue?.reconnect();}});
 const unlockAuth=keychainAccess({directory:path.join(app.getPath('userData'),'openai'),executable:process.execPath,initialize:()=>auth.init(),prompt:async saved=>{
  const {response}=await dialog.showMessageBox({type:'info',title:'ChatGPT connection',message:saved?'Unlock your saved ChatGPT connection?':'Save your ChatGPT connection securely?',detail:'PaperDump uses macOS Keychain to protect your ChatGPT login. macOS may ask for your Mac login password to '+(saved?'unlock it':'save it')+', especially after the app changes. Enter it only in the macOS prompt; PaperDump never receives your Mac password.\n\nYou can continue without connecting. Your library remains available; automatic extraction waits until you connect in Settings.',buttons:['Continue','Not now'],defaultId:0,cancelId:1,noLink:true});
  return response===0;
 }});
 try{await unlockAuth();}catch(e){auth.error=e.message;}
 queue=new ExtractionQueue({library,auth,onChange:notify});
 const citations=new CitationDownloads({library,queue,onChange:notify});
 let importTail=Promise.resolve();
 function importPaths(paths,origin='file'){if(!Array.isArray(paths)||paths.length>200||paths.some(p=>typeof p!=='string'||!path.isAbsolute(p)))throw new Error('Drop PDF files from your computer.');const task=importTail.then(async()=>{const results=[];for(const p of paths){try{if(!/\.pdf$/i.test(p))throw new Error('Only PDF files can be imported.');const paper=await library.importFile(p,async()=>({importOrigin:origin}));results.push({id:paper.id,title:paper.title,duplicate:!!paper.duplicate});queue.enqueue(paper.id);notify();}catch(e){results.push({error:e.message,filename:path.basename(p)});}}return results;});importTail=task.catch(()=>{});return task;}
 function handle(channel,fn){ipcMain.handle(channel,(event,...args)=>{const frame=event.senderFrame;const url=frame?.url||'';const trusted=process.argv.includes('--dev')?new URL(url).origin==='http://127.0.0.1:5173':url===new URL('../dist/index.html',import.meta.url).href;if(!window||event.sender!==window.webContents||frame!==window.webContents.mainFrame||!trusted)throw new Error('Untrusted request.');return fn(...args);});}
 handle('reader:active',active=>{readerActive=active===true;const item=Menu.getApplicationMenu()?.getMenuItemById('save-pdf-width');if(item)item.enabled=readerActive;});
 handle('papers:list',()=>library.list());
 handle('folders:list',()=>library.folders());
 handle('folders:save',(name,id)=>{const folder=library.saveFolder(name,id);notify();return folder;});
 handle('folders:delete',id=>{library.deleteFolder(id);notify();});
 handle('folders:move-paper',(id,folderId)=>{const paper=library.movePaper(id,folderId);notify();return paper;});
 handle('papers:search',query=>searchIndex.search(query));
 handle('papers:get',id=>library.get(id));
 handle('papers:read-at',id=>{const paper=library.get(id);const result=library.save({...paper,lastRead:Date.now()});notify();return result;});
 handle('papers:update',(id,patch)=>{const result=library.update(id,patch);notify();return result;});
 handle('papers:read',async id=>new Uint8Array(await fs.readFile(library.file(id))));
 handle('papers:retry',id=>queue.enqueue(id,{force:true}));
 async function choosePDFs(){const {canceled,filePaths}=await dialog.showOpenDialog(window,{properties:['openFile','multiSelections'],filters:[{name:'PDF documents',extensions:['pdf']}]});return canceled?[]:importPaths(filePaths);}
 handle('papers:import',choosePDFs);
 Menu.setApplicationMenu(Menu.buildFromTemplate([...(process.platform==='darwin'?[{role:'appMenu'}]:[]),{label:'File',submenu:[{label:'Import PDFs…',accelerator:'CmdOrCtrl+O',click:async()=>{try{const results=await choosePDFs();window?.webContents.send('papers:import-result',results);}catch(error){dialog.showErrorBox('Could not import PDFs',error.message);}}},{type:'separator'},{role:process.platform==='darwin'?'close':'quit'}]},{role:'editMenu'},{label:'View',submenu:[{id:'save-pdf-width',label:'Use Current PDF Width as Default',enabled:false,click:()=>{if(readerActive)window.webContents.send('reader:save-default-width');}},{type:'separator'},{role:'reload'},{role:'forceReload'},{role:'toggleDevTools'},{type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'}]},{role:'windowMenu'}]));
 handle('papers:drop',paths=>importPaths(paths));
 handle('papers:drop-inbox',paths=>importPaths(paths,'inbox'));
 handle('citation:details',(parentId,index)=>citations.details(parentId,index));
 handle('citation:download',(parentId,index)=>citations.download(parentId,index));
 handle('citation:open',async(parentId,index,search=false)=>{const {reference}=citations.reference(parentId,index);const url=search?`https://scholar.google.com/scholar?q=${encodeURIComponent(reference.title)}`:reference.doi?`https://doi.org/${encodeURIComponent(reference.doi)}`:reference.url||`https://scholar.google.com/scholar?q=${encodeURIComponent(reference.title)}`;const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Only HTTPS links can be opened.');await shell.openExternal(u.href);});
 handle('links:open',async url=>{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Only HTTPS links can be opened.');await shell.openExternal(u.href);});
 handle('library:info',()=>({path:library.root}));
 let changingLocation=false;
 handle('library:change-location',async()=>{if(changingLocation)return null;changingLocation=true;try{const {canceled,filePaths}=await dialog.showOpenDialog(window,{title:'Choose an empty folder for your library',message:'PaperDump will move your library here and restart.',buttonLabel:'Move library here',properties:['openDirectory','createDirectory']});if(canceled)return null;await scheduleLibraryLocation(app.getPath('userData'),library.root,filePaths[0]);setImmediate(()=>{app.relaunch();app.quit();});return {restarting:true};}finally{changingLocation=false;}});
 handle('library:show',()=>shell.openPath(library.root));
 handle('openai:status',()=>auth.status());
 handle('openai:connect',async id=>{const connected=auth.status().connected;if(!await unlockAuth({interactive:true}))return auth.status();if(!connected&&auth.status().connected){notify();queue.reconnect();return auth.status();}return auth.connect(id);});
 handle('openai:cancel',()=>auth.cancel());
 handle('openai:select',async id=>{queue.pause();linkDiscovery.pause();filenames.pause();return auth.select(id);});
 handle('openai:disconnect',async()=>{queue.pause();linkDiscovery.pause();filenames.pause();return auth.disconnect();});
 function createWindow(){const primary=screen.getPrimaryDisplay();const areas=[primary,...screen.getAllDisplays().filter(d=>d.id!==primary.id)].map(d=>d.workArea);const {maximized,fullscreen,...bounds}=readWindowState(app.getPath('userData'),areas);window=new BrowserWindow({...bounds,minWidth:850,minHeight:600,title:'PaperDump',icon:path.join(dirname,'assets/icon.png'),backgroundColor:'#fafbf9',webPreferences:{preload:path.join(dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});rememberWindow(window,app.getPath('userData'));window.webContents.on('did-start-loading',()=>{readerActive=false;const item=Menu.getApplicationMenu()?.getMenuItemById('save-pdf-width');if(item)item.enabled=false;});window.webContents.on('console-message',event=>{if(event.level==='error'||event.message?.startsWith('[reader timing]'))console.error('[renderer]',event.message);});window.webContents.on('render-process-gone',(_event,details)=>console.error('[renderer exit]',details.reason));window.webContents.on('input-event',(_event,input)=>{if(readerActive&&['gesturePinchBegin','gesturePinchEnd'].includes(input.type))window.webContents.send('reader:pinch',input.type==='gesturePinchBegin'?'begin':'end');});window.webContents.on('before-input-event',(event,input)=>{if(!readerActive||input.type!=='keyDown'||!(input.control||input.meta)||input.alt)return;const key=input.key;const zoomIn=['+','='].includes(key)||input.code==='NumpadAdd';const zoomOut=['-','_'].includes(key)||input.code==='NumpadSubtract';const amount=zoomIn?0.1:zoomOut?-0.1:0;if(!amount)return;event.preventDefault();window.webContents.send('reader:zoom',amount);});window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',(event,url)=>{if(url!==window.webContents.getURL())event.preventDefault();});if(process.argv.includes('--dev'))window.loadURL('http://127.0.0.1:5173');else window.loadFile(path.join(dirname,'../dist/index.html'));window.once('ready-to-show',()=>{if(maximized)window.maximize();if(fullscreen)window.setFullScreen(true);window.show();window.focus();app.focus({steal:true});});}
 filenames=new FilenameQueue({library,auth,onChange:notify});
 linkDiscovery=new LinkDiscoveryQueue({library,auth,onChange:notify});
 venues=new VenueQueue(library,notify);
 searchIndex=new SearchIndex(library,notify);
 app.on('before-quit',()=>{searchIndex.close();venues.close();linkDiscovery.close();filenames.close();});
 createWindow();queue.start();void searchIndex.kick();void venues.kick();void linkDiscovery.kick();void filenames.kick();
 app.on('second-instance',()=>{window?.show();window?.focus();});
 app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});
 app.on('window-all-closed',()=>app.quit());
 app.on('before-quit',()=>{queue.close();auth.cancel();});
}).catch(e=>{dialog.showErrorBox('PaperDump could not start',e.message);app.quit();});

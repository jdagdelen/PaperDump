import {filePreview,citationPreview,visibleImports} from '../lib/inbox-progress.mjs';
import React,{useCallback,useEffect,useLayoutEffect,useRef,useState,useReducer} from 'react';
import {createRoot} from 'react-dom/client';
import {Archive,BookOpen,FileText,FolderOpen,Inbox,Layers,Plus,Search,Star,ArrowLeft,RefreshCw,UserRound,LoaderCircle,Download,X,Settings} from 'lucide-react';
import {SidebarProvider,Sidebar,SidebarHeader,SidebarContent,SidebarFooter,SidebarMenu,SidebarMenuItem,SidebarMenuButton,SidebarTrigger} from '@/components/ui/sidebar';
import {Table,TableHeader,TableBody,TableRow,TableHead,TableCell} from '@/components/ui/table';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import PaperReader from './PaperReader';
import LibraryView from './LibraryView';
import FolderSidebar from './FolderSidebar';
import {normalizePaperWidth,DEFAULT_PAPER_WIDTH} from '../lib/reader-width.mjs';
import {matchesPaper} from '../lib/paper-search.mjs';
import {paperTabs,emptyTabs} from '../lib/paper-tabs.mjs';
import '../app/globals.css';
declare global{interface Window{paperdump:any}}
function extractionLabel(p:any,connected:boolean){if(p.extractionStatus==='complete')return '';if(p.extractionStatus==='processing')return p.extractionProgress||'Extracting details';if(p.extractionStatus==='failed')return 'Extraction failed';if(p.extractionStatus==='waiting_account')return 'Reconnect ChatGPT';if(!connected)return 'Waiting for ChatGPT';if(p.extractionStatus==='retrying')return 'Waiting to retry';return 'Queued';}
function App(){
 const [papers,setPapers]=useState<any[]>([]),[section,setSection]=useState('All papers'),[q,setQ]=useState(''),[busy,setBusy]=useState(false),[message,setMessageText]=useState('');
 const messageTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const setMessage=useCallback((text:string)=>{if(messageTimer.current)clearTimeout(messageTimer.current);setMessageText(text);messageTimer.current=text?setTimeout(()=>{setMessageText('');messageTimer.current=null;},2000):null;},[]);
 useEffect(()=>()=>{if(messageTimer.current)clearTimeout(messageTimer.current);},[]);
 const [librarySidebarOpen,setLibrarySidebarOpen]=useState(true);
 const [folders,setFolders]=useState<any[]>([]);const sectionRef=useRef(section);sectionRef.current=section;
 const [account,setAccount]=useState<any>({connected:false,accounts:[]}),[settingsOpen,setSettingsOpen]=useState(false),[connecting,setConnecting]=useState(false),[sort,setSort]=useState({key:'created',ascending:false});
 const [tabs,dispatchTabs]=useReducer(paperTabs,emptyTabs);const tabsRef=useRef(tabs);tabsRef.current=tabs;const selected=tabs.papers.find((p:any)=>p.id===tabs.active);
 const draggedTab=useRef<string|null>(null),[tabDrop,setTabDrop]=useState<{id:string,side:string}|null>(null);
 function tabDropPosition(e:React.DragEvent<HTMLDivElement>){
  const tab=(e.target as Element).closest<HTMLElement>('.paper-tab');
  if(tab){const rect=tab.getBoundingClientRect();return {id:tab.dataset.paperId!,side:e.clientX<rect.left+rect.width/2?'before':'after'};}
  const first=e.currentTarget.querySelector<HTMLElement>('.paper-tab');
  return first&&e.clientX<first.getBoundingClientRect().left?{id:tabs.papers[0].id,side:'before'}:{id:tabs.papers[tabs.papers.length-1].id,side:'after'};
 }
 function dragOverTabs(e:React.DragEvent<HTMLDivElement>){
  if(!draggedTab.current)return;e.preventDefault();e.dataTransfer.dropEffect='move';setTabDrop(tabDropPosition(e));
  const rect=e.currentTarget.getBoundingClientRect();if(e.clientX>rect.right-35)e.currentTarget.scrollLeft+=15;else if(e.clientX<rect.left+35)e.currentTarget.scrollLeft-=15;
 }
 function dropTab(e:React.DragEvent<HTMLDivElement>){
  const id=draggedTab.current;if(!id)return;e.preventDefault();e.stopPropagation();
  const target=tabDropPosition(e),index=tabs.papers.findIndex((p:any)=>p.id===target.id);
  const beforeId=target.side==='before'?target.id:tabs.papers[index+1]?.id||null;
  dispatchTabs({type:'reorder',id,beforeId});draggedTab.current=null;setTabDrop(null);
 }
 const workspaceRef=useRef<HTMLElement>(null),sidebarAnimation=useRef<Animation|null>(null);
 const sidebarVisible=!selected&&librarySidebarOpen,previousSidebarVisible=useRef(sidebarVisible);
 useLayoutEffect(()=>{
  const wasVisible=previousSidebarVisible.current;previousSidebarVisible.current=sidebarVisible;
  const element=workspaceRef.current;if(!element||wasVisible===sidebarVisible)return;
  const currentTransform=getComputedStyle(element).transform;
  const currentOffset=currentTransform==='none'?0:new DOMMatrixReadOnly(currentTransform).m41;
  sidebarAnimation.current?.cancel();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const sidebar=element.parentElement?.querySelector('[data-slot="sidebar-container"]');
  const width=sidebar?.getBoundingClientRect().width||0;if(!width)return;
  const offset=(sidebarVisible?-width:width)+currentOffset;
  sidebarAnimation.current=element.animate([{transform:`translateX(${offset}px)`},{transform:'translateX(0)'}],{duration:220,easing:'cubic-bezier(.22,.61,.36,1)'});
 },[sidebarVisible]);
 useEffect(()=>()=>sidebarAnimation.current?.cancel(),[]);
 const [search,setSearch]=useState<any>(null),[searching,setSearching]=useState(false);
 useEffect(()=>{let live=true;if(!q.trim()){setSearch(null);setSearching(false);return;}setSearching(true);const timer=setTimeout(()=>{window.paperdump.search(q).then((result:any)=>{if(live){setSearch({...result,query:q});setSearching(false);}}).catch((e:any)=>{if(live){setSearching(false);setMessage(e.message);}});},180);return()=>{live=false;clearTimeout(timer)};},[q,papers]);
 const [paperWidth,setPaperWidth]=useState(()=>normalizePaperWidth(localStorage.getItem('reader-default-width')??DEFAULT_PAPER_WIDTH));
 const [widthDraft,setWidthDraft]=useState(()=>String(paperWidth||DEFAULT_PAPER_WIDTH));
 function savePaperWidth(value:number){const width=normalizePaperWidth(value);setPaperWidth(width);if(width)setWidthDraft(String(width));localStorage.setItem('reader-default-width',String(width));}
 const [libraryPath,setLibraryPath]=useState(''),[changingLocation,setChangingLocation]=useState(false),[locationDialog,setLocationDialog]=useState(false);
 useEffect(()=>{window.paperdump.libraryInfo?.().then((info:any)=>setLibraryPath(info.path)).catch((e:any)=>setMessage(e.message));},[]);
 const [dragging,setDragging]=useState(false);
 const [pending,setPending]=useState<any[]>([]);
 const papersRef=useRef(papers);papersRef.current=papers;
 const fetching=useRef(new Map<string,Promise<any>>());
 const refreshVersion=useRef(0);
 const listRequested=useRef(0),listApplied=useRef(0);
 async function refreshList(){
  const version=++listRequested.current;
  const list=await window.paperdump.list();
  if(version>listApplied.current){
   listApplied.current=version;
   setPapers(list);
  }
  return list;
 }
 async function refresh(){
  const version=++refreshVersion.current;
  const [list,status,folderList]=await Promise.all([refreshList(),window.paperdump.account(),window.paperdump.folders()]);
  if(version!==refreshVersion.current)return;
  setFolders(folderList);setAccount(status);
  const remaining=tabsRef.current.papers.filter((p:any)=>list.some((row:any)=>row.id===p.id));
  for(const p of tabsRef.current.papers)if(!list.some((row:any)=>row.id===p.id))dispatchTabs({type:'close',id:p.id});
  const updates=await Promise.all(remaining.map((p:any)=>window.paperdump.get(p.id)));
  if(version===refreshVersion.current)for(const paper of updates)dispatchTabs({type:'update',paper});
 }
 async function trackImports(previews:any[],run:()=>Promise<any>){
  const existing=new Set(papersRef.current.map(p=>p.id));
  const batch=previews.map(preview=>({...preview,id:crypto.randomUUID(),existing}));
  setPending(old=>[...batch,...old]);
  try{
   const result=await run();
   // Retire the placeholder only after the saved row is available.
   await refreshList().catch(e=>setMessage(e.message));
   return result;
  }finally{setPending(old=>old.filter(item=>!batch.includes(item)));}
 }
 function fetchCitation(parentId:string,index:number,reference:any){
  const key=parentId+':'+index;
  const active=fetching.current.get(key);
  if(active)return active;
  const task=trackImports([citationPreview(parentId,index,reference)],()=>window.paperdump.downloadCitation(parentId,index))
   .finally(()=>fetching.current.delete(key));
  fetching.current.set(key,task);
  return task;
 }
 function dropInboxFiles(files:File[]){
  setQ('');
  return trackImports(files.map(filePreview),()=>window.paperdump.importInboxFiles(files));
 }
 const previews=visibleImports(pending,papers);
 const inInbox=(p:any)=>['citation','inbox'].includes(p.importOrigin)&&!p.lastRead;
 const inboxCount=papers.filter(inInbox).length+previews.length;
 useEffect(()=>{refresh().catch(e=>setMessage(e.message));return window.paperdump.onChange(()=>refresh().catch(e=>setMessage(e.message)));},[]);
 async function movePaper(id:string,folderId:string|null){try{await window.paperdump.movePaper(id,folderId);await refresh();}catch(e:any){setMessage(e.message);}}
 async function fileImports(results:any[],folderId=sectionRef.current){if(['All papers','Starred','Inbox'].includes(folderId))return;for(const result of results)if(result.id&&!result.error&&!result.duplicate)await window.paperdump.movePaper(result.id,folderId);}
 async function importFiles(files?:File[],folderId=sectionRef.current){setBusy(true);try{const toInbox=files&&['All papers','Starred','Inbox'].includes(folderId);
 if(toInbox){setQ('');setSection('Inbox');closeReader();}
 const results=await (toInbox?dropInboxFiles(files):files?window.paperdump.importDropped(files):window.paperdump.import());
 if(!toInbox){await fileImports(results,folderId);await refresh();}const added=results.filter((r:any)=>!r.error&&!r.duplicate).length,duplicates=results.filter((r:any)=>r.duplicate).length;const errors=results.filter((r:any)=>r.error);setMessage([added?`${added} PDF${added===1?'':'s'} imported`:'',duplicates?`${duplicates} already in library`:'',...errors.map((r:any)=>r.filename+': '+r.error)].filter(Boolean).join(' · '));}catch(e:any){setMessage(e.message)}finally{setBusy(false)}}
 useEffect(()=>window.paperdump.onImportResult?.((results:any[])=>{void fileImports(results).then(refresh).catch((e:any)=>setMessage(e.message));const added=results.filter(r=>!r.error&&!r.duplicate).length;const duplicates=results.filter(r=>r.duplicate).length;setMessage([added?`${added} PDF${added===1?'':'s'} imported`:'',duplicates?`${duplicates} already in library`:'',...results.filter(r=>r.error).map(r=>r.filename+': '+r.error)].filter(Boolean).join(' · '));}),[]);
 useEffect(()=>{let depth=0;const isFiles=(e:DragEvent)=>Array.from(e.dataTransfer?.types||[]).includes('Files');const enter=(e:DragEvent)=>{if(isFiles(e)){e.preventDefault();depth++;setDragging(true);}};const over=(e:DragEvent)=>{if(isFiles(e)){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';}};const leave=(e:DragEvent)=>{if(isFiles(e)&&--depth<=0){depth=0;setDragging(false);}};const drop=(e:DragEvent)=>{if(!isFiles(e))return;e.preventDefault();e.stopPropagation();depth=0;setDragging(false);const files=Array.from(e.dataTransfer?.files||[]);if(files.length)void importFiles(files,(e.target as Element)?.closest?.('[data-folder-id]')?.getAttribute('data-folder-id')||sectionRef.current);};const reset=()=>{depth=0;setDragging(false);};window.addEventListener('dragenter',enter,true);window.addEventListener('dragover',over,true);window.addEventListener('dragleave',leave,true);window.addEventListener('drop',drop,true);window.addEventListener('dragend',reset);return()=>{window.removeEventListener('dragenter',enter,true);window.removeEventListener('dragover',over,true);window.removeEventListener('dragleave',leave,true);window.removeEventListener('drop',drop,true);window.removeEventListener('dragend',reset);};},[]);
 async function open(p:any){setSettingsOpen(false);dispatchTabs({type:'open',paper:p});try{const full=await window.paperdump.markRead(p.id);dispatchTabs({type:'update',paper:full});}catch(e:any){setMessage(e.message)}}
 function openSettings(){setSettingsOpen(true);dispatchTabs({type:'select',id:null});}
 function closeReader(){setSettingsOpen(false);dispatchTabs({type:'select',id:null});}
 function selectTab(id:string|null){setSettingsOpen(false);dispatchTabs({type:'select',id});if(id)void window.paperdump.markRead(id).catch((e:any)=>setMessage(e.message));}
 function tabKeys(e:React.KeyboardEvent){if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const ids=[null,...tabs.papers.map((p:any)=>p.id)];const current=ids.indexOf(tabs.active);const index=e.key==='Home'?0:e.key==='End'?ids.length-1:(current+(e.key==='ArrowRight'?1:-1)+ids.length)%ids.length;selectTab(ids[index]);document.getElementById(`paper-tab-${ids[index]||'library'}`)?.focus();}
 useEffect(()=>{window.paperdump.setReaderActive(!!tabs.active);},[tabs.active]);
 async function connect(id?:string){setConnecting(true);try{setAccount(await window.paperdump.connect(id));}catch(e:any){setMessage(e.message)}finally{setConnecting(false)}}
 async function retry(id:string){try{await window.paperdump.retry(id);await refresh();}catch(e:any){setMessage(e.message)}}

 const scores=new Map<string,number>(search?.query===q?search.results.map((r:any)=>[r.id,r.score]):[]);
 const filtered=papers.filter(p=>(section==='All papers'||section==='Starred'&&p.starred||section==='Inbox'&&inInbox(p)||p.folderId===section)&&(!q.trim()||(search?.query===q?scores.has(p.id):matchesPaper(p,q)))).sort((a,b)=>{if(q.trim()&&search?.query===q)return (scores.get(b.id)||0)-(scores.get(a.id)||0);const compare=['created','lastRead'].includes(sort.key)?(a[sort.key]||0)-(b[sort.key]||0):String(a[sort.key]||'').localeCompare(String(b[sort.key]||''),undefined,{numeric:true});return sort.ascending?compare:-compare;});
 const sortBy=(key:string)=>setSort(s=>({key,ascending:s.key===key?!s.ascending:true}));
 return <SidebarProvider className="paperdump-shell" open={!selected&&librarySidebarOpen} onOpenChange={open=>{if(!selected)setLibrarySidebarOpen(open);}}><Sidebar inert={!!selected||!librarySidebarOpen} aria-hidden={!!selected||!librarySidebarOpen}><SidebarHeader><div className="brand"><Layers size={25}/><span>PaperDump</span></div></SidebarHeader><SidebarContent><SidebarMenu>{[[Archive,'All papers'],[Inbox,'Inbox'],[Star,'Starred']].map(([Icon,label]:any)=><SidebarMenuItem key={label}><SidebarMenuButton isActive={!settingsOpen&&section===label} onClick={()=>{setSection(label);closeReader()}}><Icon/><span>{label}</span><span className="nav-count">{label==='Inbox'?inboxCount:papers.filter(p=>label==='All papers'||label==='Starred'&&p.starred).length}</span></SidebarMenuButton></SidebarMenuItem>)}</SidebarMenu><FolderSidebar folders={folders} papers={papers} active={!settingsOpen?section:null} onSelect={(id:string)=>{setSection(id);closeReader();}} onSave={async(name:string,id:string|null)=>{const f=await window.paperdump.saveFolder(name,id);await refresh();setSection(f.id);closeReader();}} onDelete={async(id:string)=>{await window.paperdump.deleteFolder(id);if(section===id)setSection('All papers');await refresh();}} onMove={movePaper}/></SidebarContent><SidebarFooter><button className="account-button" onClick={openSettings}><UserRound size={17}/><span>{account.connected?'ChatGPT connected':'Connect ChatGPT'}</span></button><button className="settings-button" aria-current={settingsOpen?'page':undefined} onClick={openSettings}><Settings size={17}/> Settings</button></SidebarFooter></Sidebar>
 <main ref={workspaceRef} className={'workspace'+(tabs.papers.length?' has-paper-tabs':'')}>{tabs.papers.length>0&&<div className="paper-tabs" role="tablist" aria-label="Open papers" onKeyDown={tabKeys} onDragOver={dragOverTabs} onDrop={dropTab} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setTabDrop(null);}}><button id="paper-tab-library" role="tab" aria-selected={!selected&&!settingsOpen} tabIndex={!selected&&!settingsOpen?0:-1} onClick={closeReader}><Archive size={15}/><span>Library</span></button>{tabs.papers.map((p:any)=><div className={'paper-tab'+(tabs.active===p.id?' active':'')} key={p.id} data-paper-id={p.id} data-drop-side={tabDrop&&tabDrop.id===p.id?tabDrop.side:undefined}><button id={`paper-tab-${p.id}`} draggable onDragStart={e=>{draggedTab.current=p.id;e.dataTransfer.setData('application/x-paperdump-tab',p.id);e.dataTransfer.effectAllowed='move';}} onDragEnd={()=>{draggedTab.current=null;setTabDrop(null);}} role="tab" aria-selected={tabs.active===p.id} aria-controls={`paper-panel-${p.id}`} tabIndex={tabs.active===p.id?0:-1} title={p.title} onClick={()=>selectTab(p.id)}><FileText size={15}/><span>{p.title}</span></button><button className="close-paper-tab" aria-label={`Close ${p.title}`} onClick={()=>dispatchTabs({type:'close',id:p.id})}><X size={14}/></button></div>)}</div>}
 {tabs.papers.map((p:any)=><div id={`paper-panel-${p.id}`} key={p.id} role="tabpanel" aria-labelledby={`paper-tab-${p.id}`} className="paper-tab-panel" hidden={tabs.active!==p.id}><PaperReader onFetchCitation={fetchCitation} paper={p} papers={papers} bytes={`paperdump://library/${p.id}/document.pdf`} active={tabs.active===p.id} defaultWidth={paperWidth} onSaveDefaultWidth={savePaperWidth} onOpen={open} onMessage={setMessage}/></div>)}
 {!selected&&!settingsOpen&&<LibraryView previews={section==='Inbox'?previews:[]} papers={filtered} searching={searching} searchStatus={search?.query===q?search.status:''} q={q} setQ={setQ} sort={sort} sortBy={sortBy} open={open} retry={retry} label={(p:any)=>extractionLabel(p,account.connected)} onMessage={setMessage}/>}
 {settingsOpen&&(<section className="settings-page" aria-label="Settings"><div className="settings-toolbar"><SidebarTrigger/><button className="settings-back" onClick={closeReader}><ArrowLeft size={16}/> Library</button></div><div className="settings-content"><h1>Settings</h1><section className="settings-section"><h2>Reader</h2><label className="settings-field-label" htmlFor="default-paper-width">Default PDF width</label><div className="reader-width-setting"><input id="default-paper-width" type="number" min="400" max="10000" step="50" value={widthDraft} disabled={paperWidth===0} onChange={e=>setWidthDraft(e.target.value)} onBlur={()=>{if(paperWidth!==0)savePaperWidth(Number(widthDraft)||DEFAULT_PAPER_WIDTH);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/><span>px</span><label><input type="checkbox" checked={paperWidth===0} onChange={e=>savePaperWidth(e.target.checked?0:Number(widthDraft)||DEFAULT_PAPER_WIDTH)}/> Full window width</label></div><p className="location-help">Papers open at this width. Pinch zoom pauses here until you release and pinch again. Smaller windows fit the page to the available width.</p></section><section className="settings-section"><h2>OpenAI connection</h2><p className="settings-description">PaperDump sends PDFs to OpenAI to extract their details. Your library and extracted information stay available offline.</p>
 {account.connected?<div className="account-details"><strong>{account.email}</strong><p>Automatic extraction enabled</p>{account.model&&<small>{account.model}</small>}<button className="secondary" onClick={async()=>{try{setAccount(await window.paperdump.disconnect());}catch(e:any){setMessage(e.message)}}}>Disconnect</button></div>:<button className="chatgpt-button" disabled={connecting||account.pending} onClick={()=>connect(account.active||undefined)}>{account.pending?'Finish connecting in your browser':connecting?'Opening sign-in…':'Continue with ChatGPT'}</button>}
 {account.pending&&<button className="secondary" onClick={()=>window.paperdump.cancelConnect()}>Cancel sign-in</button>}
 {account.error&&<p role="alert" className="connection-error">{account.error}</p>}
 {account.accounts.length>0&&<div className="saved-accounts"><p>Saved accounts</p>{account.accounts.map((a:any)=><button className="secondary" key={a.id} disabled={account.pending} onClick={async()=>{try{setAccount(await window.paperdump.selectAccount(a.id));}catch(e:any){setMessage(e.message)}}}>{a.label}{a.id===account.active&&account.connected?' · Active':''}</button>)}<button className="secondary" disabled={account.pending} onClick={()=>connect()}>Add another account</button></div>}
 <p className="connection-footnote">Uses your ChatGPT plan, subject to its usage limits. Imports wait locally while you’re offline.</p></section><section className="settings-section"><h2>Storage</h2><p className="settings-field-label">Library folder</p><div className="library-location-row"><p className="library-path">{libraryPath||'Loading…'}</p><button className="folder-action" title="Open library folder" aria-label="Open library folder" onClick={()=>window.paperdump.showLibrary().catch((e:any)=>setMessage(e.message))}><FolderOpen size={16}/></button></div><button className="location-action" disabled={changingLocation} onClick={()=>setLocationDialog(true)}>{changingLocation?'Moving library…':'Change location…'}</button></section></div></section>)}
 {dragging&&<div className="file-drop-overlay"><div><Download size={30}/><strong>Drop PDFs to import</strong></div></div>}
 {message&&<div className="status-message" role="status">{message}<button onClick={()=>setMessage('')} aria-label="Dismiss">×</button></div>}</main>

 <Dialog open={locationDialog} onOpenChange={value=>{if(!changingLocation)setLocationDialog(value);}}><DialogContent><DialogHeader><DialogTitle>Move library</DialogTitle><DialogDescription>Choose an empty folder for your library. PaperDump will move your PDFs, metadata, and saved assets there, then restart using the new location. The original files are removed only after the transfer is verified.</DialogDescription></DialogHeader><div className="location-dialog-actions"><button className="secondary" disabled={changingLocation} onClick={()=>setLocationDialog(false)}>Cancel</button><button className="primary" disabled={changingLocation} onClick={async()=>{setChangingLocation(true);try{const result=await window.paperdump.changeLibraryLocation();if(result)setLocationDialog(false);}catch(e:any){setMessage(e.message);}finally{setChangingLocation(false);}}}>{changingLocation?'Moving library…':'Continue'}</button></div></DialogContent></Dialog>
 </SidebarProvider>;
}
const root=import.meta.hot?.data.root||createRoot(document.getElementById('root')!);
if(import.meta.hot)import.meta.hot.data.root=root;
root.render(<App/>);

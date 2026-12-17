import {localAbstractMatch} from '../lib/abstract-identity.mjs';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {paperWidthScale,DEFAULT_PAPER_WIDTH} from '../lib/reader-width.mjs';
import {PinchZoom} from '../lib/pinch-zoom.mjs';
import {ReadingHistory} from '../lib/reading-history.mjs';
import {ArrowLeft,ArrowRight,ChevronLeft,ChevronRight,Minus,Plus,Maximize2,Download,ExternalLink,Copy,Search,BookOpen} from 'lucide-react';
import {getDocument,GlobalWorkerOptions,VerbosityLevel} from 'pdfjs-dist';
import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {EventBus,PDFViewer,PDFLinkService} from 'pdfjs-dist/web/pdf_viewer.mjs';
import {ContextMenu,ContextMenuTrigger,ContextMenuContent,ContextMenuItem,ContextMenuSeparator,ContextMenuLabel} from '@/components/ui/context-menu';
import {normalizeLabel,referencesForMarker,citationText,normalizeTitle,inlineCitationOccurrences,superscriptBounds,superscriptCitations,referenceKey,referenceLabel} from '../lib/citations.mjs';
import 'pdfjs-dist/web/pdf_viewer.css';
GlobalWorkerOptions.workerSrc=workerURL;
type Marker={key:string,host:HTMLElement,native?:boolean,left:number,top:number,width:number,height:number,references:any[]};
function Citation({onFetchCitation,marker,paper,papers,onOpen,onMessage}:any){
 const trigger=useRef<HTMLButtonElement>(null);
 const [details,setDetails]=useState(false),[abstracts,setAbstracts]=useState<Record<string,any>>({});
 const [hover,setHover]=useState(false),[menu,setMenu]=useState(false),[working,setWorking]=useState(false);
 const inLibrary=(r:any)=>papers.find((p:any)=>p.id===paper.citationLinks?.[referenceKey(r)]||localAbstractMatch(r,p));
 const index=(r:any)=>paper.references.findIndex((p:any)=>p===r||(p.label===r.label&&p.title===r.title));
 async function download(r:any,readNow=false){if(working)return;setWorking(true);onMessage(`Finding PDF: ${r.title||r.doi||r.url}`);try{const result=await onFetchCitation(paper.id,index(r),r);onMessage(result.duplicate?`Already in library: ${result.title}`:`Imported: ${result.title}`);if(readNow){const imported=await window.paperdump.get(result.id);setDetails(false);setHover(false);setMenu(false);onOpen(imported);}}catch(e:any){onMessage(e.message.replace(/^Error invoking remote method '[^']+': Error: /,''));}finally{setWorking(false)}}
 const preview=details||hover;
 useEffect(()=>{
  if(!preview)return;
  let active=true;
  const timers:number[]=[];
  async function load(r:any,attempt=0){
   const key=referenceKey(r);
   if(attempt)setAbstracts(old=>({...old,[key]:undefined}));
   const value=await window.paperdump.citationDetails(paper.id,index(r)).catch(()=>({status:'temporary'}));
   if(!active)return;
   const retry=!attempt&&['timeout','temporary','rate_limited'].includes(value.status);
   setAbstracts(old=>({...old,[key]:{...value,retry}}));
   if(retry)timers.push(window.setTimeout(()=>load(r,1),value.retryAt?Math.max(500,value.retryAt-Date.now()+50):5000));
  }
  const start=()=>marker.references.forEach((r:any)=>void load(r));
  if(details)start();else timers.push(window.setTimeout(start,150));
  return()=>{active=false;timers.forEach(t=>window.clearTimeout(t));};
 },[preview,details,paper.id,marker]);
 function abstractText(r:any){
  const result=abstracts[referenceKey(r)];
  if(result?.abstract||r.abstract)return result?.abstract||r.abstract;
  if(!result)return 'Loading abstract…';
  if(result.status==='not_found')return 'No matching abstract found in the sources checked.';
  if(result.status==='insufficient_metadata')return 'This citation needs a title or identifier to find an abstract.';
  const reason=result.status==='rate_limited'?'A source is rate limiting requests.':result.status==='timeout'?'Abstract lookup timed out.':'Some abstract sources could not be reached.';
  return reason+(result.retry?' Retrying automatically…':' Try again later.');
 }
 const label=marker.references.map((r:any)=>referenceLabel(r)).join(', ');
 const card=useRef<HTMLDivElement>(null);
 const [position,setPosition]=useState({left:0,top:0});
 const visible=hover||menu||details;
 const dismiss=()=>{setHover(false);setDetails(false)};
 useLayoutEffect(()=>{if(!visible)return;const place=()=>{const anchor=trigger.current?.getBoundingClientRect(),popup=card.current;if(!anchor||!popup)return;const width=popup.offsetWidth,height=popup.offsetHeight;const left=Math.max(12,Math.min(innerWidth-width-12,anchor.left+anchor.width/2-width/2));const top=anchor.top>=height+12?anchor.top-height-9:Math.min(innerHeight-height-12,anchor.bottom+9);setPosition({left,top:Math.max(12,top)});};place();const observer=new ResizeObserver(place);if(card.current)observer.observe(card.current);window.addEventListener('resize',place);window.addEventListener('scroll',place,true);return()=>{observer.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true)};},[visible,details]);
 useEffect(()=>{if(!visible)return;const outside=(e:PointerEvent)=>{const target=e.target as Node;if(trigger.current?.contains(target)||card.current?.contains(target)||(target as HTMLElement)?.closest?.('.citation-menu'))return;dismiss();};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')dismiss()};document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape)};},[visible]);
 // A passive preview cannot intercept the pointer and generate a spurious leave/open loop.
 return <><ContextMenu modal={false} onOpenChange={value=>{setMenu(value);if(!value)setHover(false)}}><ContextMenuTrigger asChild><button ref={trigger} className="citation-target" style={marker.native?{left:0,top:0,width:'100%',height:'100%',zIndex:20}:{left:marker.left,top:marker.top,width:marker.width,height:marker.height}} aria-label={`Citation ${label}: ${marker.references.map((r:any)=>r.title).join('; ')}`} aria-expanded={visible} onClick={e=>{e.preventDefault();e.stopPropagation();setDetails(true);setHover(true)}} onPointerEnter={e=>{if(e.pointerType!=='touch')setHover(true)}} onPointerMove={e=>{if(e.pointerType!=='touch'&&!hover)setHover(true)}} onPointerLeave={()=>setHover(false)} onPointerDown={e=>{if(e.button===2)setHover(true)}}><span className="sr-only">Citation {label}</span></button></ContextMenuTrigger><ContextMenuContent className="citation-menu" onInteractOutside={dismiss} onCloseAutoFocus={event=>event.preventDefault()}>{marker.references.map((r:any,i:number)=><div key={i}>{marker.references.length>1&&<ContextMenuLabel className="citation-menu-title">{referenceLabel(r)} {r.title}</ContextMenuLabel>}{inLibrary(r)?<ContextMenuItem onSelect={()=>onOpen(inLibrary(r))}><BookOpen/> Open in library</ContextMenuItem>:<><ContextMenuItem disabled={working} onSelect={()=>download(r)}><Download/> Import and add to Inbox</ContextMenuItem><ContextMenuItem disabled={working} onSelect={()=>download(r,true)}><BookOpen/> Import and read now</ContextMenuItem></>}<ContextMenuItem onSelect={()=>window.paperdump.openCitation(paper.id,index(r)).catch((e:any)=>onMessage(e.message))}><ExternalLink/> Open source</ContextMenuItem><ContextMenuItem onSelect={()=>window.paperdump.openCitation(paper.id,index(r),true).catch((e:any)=>onMessage(e.message))}><Search/> Search online</ContextMenuItem><ContextMenuItem onSelect={()=>navigator.clipboard.writeText(citationText(r)).then(()=>onMessage('Citation copied')).catch(()=>onMessage('Could not copy citation.'))}><Copy/> Copy citation</ContextMenuItem>{i<marker.references.length-1&&<ContextMenuSeparator/>}</div>)}</ContextMenuContent></ContextMenu>{visible&&createPortal(<div ref={card} role={details?'dialog':'tooltip'} aria-label="Citation details" className={details?'citation-card citation-card-expanded':'citation-card'} style={{position:'fixed',left:position.left,top:position.top,zIndex:50,pointerEvents:details?'auto':'none',border:'1px solid #d8dfd1',borderRadius:6}}>{marker.references.map((r:any,i:number)=><article key={i}><div className="citation-card-meta"><span>{referenceLabel(r)}{r.year?' · '+r.year:''}</span>{inLibrary(r)&&<span>In library</span>}</div><h3>{r.title||abstracts[referenceKey(r)]?.title||r.doi||r.url}</h3>{r.authors&&<p>{r.authors}</p>}{r.doi&&<small>DOI: {r.doi}</small>}{details&&<><h4>Abstract</h4><p className="citation-abstract">{abstractText(r)}</p>{inLibrary(r)?<button className="primary" onClick={()=>{setDetails(false);onOpen(inLibrary(r))}}><BookOpen size={16}/> Open in library</button>:<div className="citation-import-actions"><button className="secondary" disabled={working} onClick={()=>download(r)}><Download size={16}/>{working?'Finding PDF…':'Import and add to Inbox'}</button><button className="primary" disabled={working} onClick={()=>download(r,true)}><BookOpen size={16}/> Import and read now</button></div>}</>}</article>)}</div>,document.body)}</>;
}
function textInside(rect:DOMRect,spans:{span:HTMLElement,box:DOMRect}[]){let result='';for(const {span,box} of spans){if(box.right<rect.left||box.left>rect.right||box.bottom<rect.top||box.top>rect.bottom)continue;const node=span.firstChild;if(!node||node.nodeType!==Node.TEXT_NODE)continue;if(box.left>=rect.left-.6&&box.right<=rect.right+.6){result+=node.textContent;continue;}const range=document.createRange();for(let i=0;i<(node.textContent?.length||0);i++){range.setStart(node,i);range.setEnd(node,i+1);const r=range.getBoundingClientRect();const x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;if(x>=rect.left-.6&&x<=rect.right+.6&&y>=rect.top-1&&y<=rect.bottom+1)result+=node.textContent![i];}range.detach();}return result.trim();}
export default function PaperReader({onFetchCitation,paper,papers,bytes,active=true,defaultWidth=DEFAULT_PAPER_WIDTH,onSaveDefaultWidth,onOpen,onMessage}:any){
 const container=useRef<HTMLDivElement>(null),viewerElement=useRef<HTMLDivElement>(null),runtime=useRef<any>(null),paperRef=useRef(paper),activeRef=useRef(active);activeRef.current=active;const widthRef=useRef(defaultWidth);widthRef.current=defaultWidth;const saveWidthRef=useRef(onSaveDefaultWidth);saveWidthRef.current=onSaveDefaultWidth;
 const [page,setPage]=useState(1),[pages,setPages]=useState(0),[zoom,setZoom]=useState(100),[error,setError]=useState(''),[markers,setMarkers]=useState<Record<number,Marker[]>>({});
 useEffect(()=>{const unsubscribe=window.paperdump.onReaderZoom((amount:number)=>{const viewer=runtime.current?.viewer;if(activeRef.current&&viewer)viewer.currentScale=Math.min(3,Math.max(.5,viewer.currentScale+amount));});return()=>{unsubscribe();};},[]);
 useEffect(()=>window.paperdump.onSaveDefaultWidth?.(()=>{if(!activeRef.current)return;const viewer=runtime.current?.viewer;const page=viewer?.getPageView(viewer.currentPageNumber-1);if(page){const width=Math.round(page.width);saveWidthRef.current?.(width);if(width===widthRef.current)runtime.current.applyDefaultWidth();onMessage(`Default PDF width saved: ${width} px`);}}),[]);
 const [historyState,setHistoryState]=useState({back:false,forward:false});
 const [pageInput,setPageInput]=useState('1');paperRef.current=paper;
 useEffect(()=>{setPageInput(String(page));},[page]);
 useEffect(()=>{if(!bytes||!container.current||!viewerElement.current)return;let stopped=false;setError('');setMarkers({});setPages(0);
 const eventBus=new EventBus();const links=new PDFLinkService({eventBus,ignoreDestinationZoom:true});const viewer=new PDFViewer({container:container.current,viewer:viewerElement.current,eventBus,linkService:links,textLayerMode:1,annotationMode:1,removePageBorders:true,enableDetailCanvas:false,capCanvasAreaFactor:-1,maxCanvasPixels:32000000});links.setViewer(viewer);
 let followingDefaultWidth=true,applyingDefaultWidth=false;
 const history=new ReadingHistory();setHistoryState(history.state);
 const capture=()=>{const p=viewer.getPageView(viewer.currentPageNumber-1);return {defaultWidth:followingDefaultWidth,page:viewer.currentPageNumber,scale:viewer.currentScaleValue,x:p?(container.current!.scrollLeft-p.div.offsetLeft)/viewer.currentScale:0,y:p?(container.current!.scrollTop-p.div.offsetTop)/viewer.currentScale:0};};
 const restore=(position:any)=>{viewer.currentScaleValue=position.scale;viewer.currentPageNumber=position.page;followingDefaultWidth=!!position.defaultWidth;if(followingDefaultWidth)applyDefaultWidth();const p=viewer.getPageView(position.page-1);if(p)container.current!.scrollTo({left:p.div.offsetLeft+position.x*viewer.currentScale,top:p.div.offsetTop+position.y*viewer.currentScale,behavior:'instant'});};
 const remember=()=>{history.push(capture());setHistoryState(history.state);};
 const navigate=(direction:'back'|'forward')=>{const position=history[direction](capture());if(position)restore(position);setHistoryState(history.state);};
 const originalDestination=links.goToDestination.bind(links);
 links.goToDestination=async destination=>{const before=capture();await originalDestination(destination);if(stopped)return;const after=capture();if(before.page!==after.page||Math.abs(before.x-after.x)>1||Math.abs(before.y-after.y)>1){history.push(before);setHistoryState(history.state);}};
 const originalPage=links.goToPage.bind(links);links.goToPage=value=>{remember();originalPage(value);};
 const historyKeys=(e:KeyboardEvent)=>{if(!activeRef.current)return;if(!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;if((e.target as HTMLElement)?.closest('input,textarea,[contenteditable=true]'))return;e.preventDefault();navigate(e.key==='ArrowLeft'?'back':'forward');};
 window.addEventListener('keydown',historyKeys);
 // Chromium exposes trackpad pinch as Ctrl+wheel. Coalesce to one cursor-anchored update per frame.
 const scrollElement=container.current;let pinchFrame=0,pinchDelta=0,pinchOrigin=[0,0],pinchTimer=0,nativePinch=false;const pinchZoom=new PinchZoom();
 const widthScale=()=>{const p=viewer.getPageView(viewer.currentPageNumber-1);return p?(paperWidthScale(scrollElement.clientWidth,p.width,p.scale,widthRef.current)??viewer.currentScale):viewer.currentScale;};
 const applyDefaultWidth=()=>{followingDefaultWidth=true;if(!activeRef.current||!scrollElement.clientWidth||!viewer.pdfDocument)return;applyingDefaultWidth=true;try{viewer.currentScale=widthScale();}finally{applyingDefaultWidth=false;}};
 const refreshWidth=()=>{if(followingDefaultWidth)applyDefaultWidth();viewer.update();};
 const applyPinch=()=>{pinchFrame=0;if(!pinchDelta)return;const fit=widthScale();const proposed=Math.min(3,Math.max(.5,viewer.currentScale*Math.exp(-pinchDelta*.01)));const target=pinchZoom.target(viewer.currentScale,proposed,fit);pinchDelta=0;if(Math.abs(target-viewer.currentScale)<.0001)return;viewer.updateScale({scaleFactor:target/viewer.currentScale,origin:pinchOrigin,drawingDelay:150});followingDefaultWidth=pinchZoom.stick&&target===fit;};
 const unsubscribePinch=window.paperdump.onReaderPinch?.((phase:string)=>{if(!activeRef.current)return;clearTimeout(pinchTimer);if(phase==='begin'){nativePinch=true;pinchZoom.begin(viewer.currentScale,widthScale());}else{if(pinchFrame){cancelAnimationFrame(pinchFrame);applyPinch();}nativePinch=false;pinchZoom.end();}});
 const pinch=(e:WheelEvent)=>{if(!e.ctrlKey||!viewer.pdfDocument)return;e.preventDefault();if(!pinchZoom.active)pinchZoom.begin(viewer.currentScale,widthScale());pinchDelta+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?scrollElement.clientHeight:1);pinchOrigin=[e.clientX,e.clientY];clearTimeout(pinchTimer);if(!nativePinch)pinchTimer=window.setTimeout(()=>{if(pinchFrame){cancelAnimationFrame(pinchFrame);applyPinch();}pinchZoom.end();},350);if(!pinchFrame)pinchFrame=requestAnimationFrame(applyPinch);};
 scrollElement.addEventListener('wheel',pinch,{passive:false});


 // External PDF hyperlinks go through the desktop bridge; scripts/forms stay disabled.
 links.addLinkAttributes=(link:HTMLAnchorElement,url:string)=>{link.href='#';link.addEventListener('click',e=>{e.preventDefault();window.paperdump.openLink(url).catch((e:any)=>onMessage(e.message));});};
 const started=performance.now();let painted=false;eventBus.on('pagerendered',()=>{if(!painted){painted=true;console.info('[reader timing] first page painted',Math.round(performance.now()-started),'ms');}});
 const pageText=new WeakMap<object,Promise<any>>();
 const annotationCache=new Map<number,Promise<any[]>>();const destinationReferences=new Map<string,any[]>();const annotationRuns=new Map<number,number>();
 async function annotate(pageNumber:number){if(stopped||!activeRef.current)return;const run=(annotationRuns.get(pageNumber)||0)+1;annotationRuns.set(pageNumber,run);const view=viewer.getPageView(pageNumber-1);const pageDiv=view?.div as HTMLElement;if(!pageDiv||!view.textLayer?.div)return;const spans=Array.from(pageDiv.querySelectorAll<HTMLElement>('.textLayer span'));if(!spans.length)return;let host=pageDiv.querySelector<HTMLElement>('.citation-overlay');if(!host){host=document.createElement('div');host.className='citation-overlay';pageDiv.append(host);}const found:Marker[]=[];
 if(!annotationCache.has(pageNumber))annotationCache.set(pageNumber,view.pdfPage.getAnnotations({intent:'display'}));const annotations=await annotationCache.get(pageNumber)!;if(stopped||!pageDiv.isConnected||annotationRuns.get(pageNumber)!==run)return;const rect=pageDiv.getBoundingClientRect();const spanBoxes=spans.map(span=>({span,box:span.getBoundingClientRect()}));
 for(const a of annotations){if(!a.dest||!a.rect)continue;
 const destination=JSON.stringify(a.dest);
 // Use the native link box so hit targets inherit PDF.js positioning and zoom exactly.
 const section=pageDiv.querySelector<HTMLElement>(`section[data-annotation-id="${CSS.escape(a.id)}"]`);
 const [x1,y1]=view.viewport.convertToViewportPoint(a.rect[0],a.rect[1]);const [x2,y2]=view.viewport.convertToViewportPoint(a.rect[2],a.rect[3]);
 const box=section?.getBoundingClientRect()||new DOMRect(rect.left+Math.min(x1,x2),rect.top+Math.min(y1,y2),Math.abs(x2-x1),Math.abs(y2-y1));
 const left=box.left-rect.left,top=box.top-rect.top,width=box.width,height=box.height;
 const text=textInside(box,spanBoxes);
 if(!/cite|bib|ref/i.test(String(a.dest))&&!/^\s*\[/.test(text))continue;
 let references=referencesForMarker(text,paperRef.current.references||[]);
 if(references.length)destinationReferences.set(destination,references);
 else references=destinationReferences.get(destination)||[];
 if(!references.length)continue;
 found.push({key:`${pageNumber}:${a.id}`,host:section||host,native:!!section,left,top,width:Math.max(width,9),height:Math.max(height,12),references});}
 // A citation can span several PDF text nodes. Scan the full text stream and retain each occurrence.
 const nodes=spans.map(span=>span.firstChild).filter((node):node is Text=>!!node&&node.nodeType===Node.TEXT_NODE);
 const segments:{node:Text,start:number,end:number}[]=[];let combined='';
 for(const node of nodes){const start=combined.length;combined+=node.textContent||'';segments.push({node,start,end:combined.length});}
 for(const {start,end,references} of inlineCitationOccurrences(combined,paperRef.current.references||[])){
 const first=segments.find(s=>s.start<=start&&s.end>start),last=segments.find(s=>s.start<end&&s.end>=end);if(!first||!last)continue;
 const range=document.createRange();range.setStart(first.node,start-first.start);range.setEnd(last.node,end-last.start);
 let part=0;for(const box of Array.from(range.getClientRects())){const left=box.left-rect.left,top=box.top-rect.top;if(!box.width||!box.height||found.some(m=>m.left<left+box.width&&m.left+m.width>left&&m.top<top+box.height&&m.top+m.height>top&&m.references.some(r=>references.some((ref:any)=>referenceKey(ref)===referenceKey(r)))))continue;
 found.push({key:`${pageNumber}:text-${start}-${part++}`,host,left,top,width:box.width,height:box.height,references});}range.detach();}
 const pdfPage=view.pdfPage;
 if(!pageText.has(pdfPage))pageText.set(pdfPage,pdfPage.getTextContent());
 const content=await pageText.get(pdfPage)!.catch(()=>null);
 if(stopped||!pageDiv.isConnected||annotationRuns.get(pageNumber)!==run)return;
 for(const mark of superscriptCitations(content?.items||[],paperRef.current.references||[])){
  const {left,top,width,height}=superscriptBounds(view.viewport,mark);
  if(found.some(m=>m.left<left+width&&m.left+m.width>left&&m.top<top+height&&m.top+m.height>top))continue;
  found.push({key:`${pageNumber}:raised-${mark.x}-${mark.y}`,host,left:left-1,top:top-1,width:width+2,height:height+2,references:mark.references});
 }
 setMarkers(previous=>({...previous,[pageNumber]:found}));}
 const pending=new Map<number,number>();const safeAnnotate=(e:any)=>{const n=e.pageNumber;if(pending.has(n))window.cancelIdleCallback(pending.get(n)!);pending.set(n,window.requestIdleCallback(()=>{pending.delete(n);annotate(n).catch(error=>console.warn("Citation overlay failed on page",n,error));},{timeout:1000}));};
 eventBus.on('pagerendered',safeAnnotate);eventBus.on('textlayerrendered',safeAnnotate);eventBus.on('annotationlayerrendered',safeAnnotate);
 eventBus.on('pagechanging',(e:any)=>{setPage(e.pageNumber);localStorage.setItem(`reader-page:${paper.id}`,String(e.pageNumber));});
 eventBus.on('scalechanging',(e:any)=>{if(!applyingDefaultWidth)followingDefaultWidth=false;setZoom(Math.round(e.scale*100));});
 eventBus.on('pagesinit',()=>{setPages(viewer.pagesCount);applyDefaultWidth();const saved=Number(localStorage.getItem(`reader-page:${paper.id}`)||1);viewer.currentPageNumber=Math.min(Math.max(saved,1),viewer.pagesCount);});
 const loading=getDocument({url:bytes,rangeChunkSize:262144,enableXfa:false,verbosity:VerbosityLevel.ERRORS});
 runtime.current={viewer,links,annotate,eventBus,navigate,remember,applyDefaultWidth,refreshWidth};
 loading.promise.then(doc=>{if(stopped)return;console.info('[reader timing] document initialized',Math.round(performance.now()-started),'ms');links.setDocument(doc);viewer.setDocument(doc);}).catch(e=>{if(!stopped)setError(e.message||'Could not display this PDF.');});
 const resize=new ResizeObserver(()=>{if(!activeRef.current||!container.current?.clientWidth)return;refreshWidth();});resize.observe(container.current);
 return()=>{stopped=true;scrollElement.removeEventListener('wheel',pinch);unsubscribePinch?.();clearTimeout(pinchTimer);cancelAnimationFrame(pinchFrame);window.removeEventListener('keydown',historyKeys);for(const task of pending.values())window.cancelIdleCallback(task);resize.disconnect();runtime.current=null;viewer.setDocument(null as any);links.setDocument(null);loading.destroy();};
 },[bytes]);
 useEffect(()=>{if(!active)return;const r=runtime.current;if(r)for(let i=1;i<=r.viewer.pagesCount;i++)r.annotate(i).catch((error:unknown)=>console.warn("Citation overlay failed on page",i,error));},[paper.references,active]);
 useLayoutEffect(()=>{const r=runtime.current;if(active&&r){r.refreshWidth();}},[active]);
 useLayoutEffect(()=>{runtime.current?.applyDefaultWidth();},[defaultWidth]);
 const changePage=(n:number)=>{if(runtime.current&&n>=1&&n<=pages){runtime.current.remember();runtime.current.viewer.currentPageNumber=n;}};
 const changeZoom=(amount:number)=>{if(runtime.current)runtime.current.viewer.currentScale=Math.min(3,Math.max(.5,runtime.current.viewer.currentScale+amount));};
 return <div className="paper-reader"><header className="reading-toolbar"><div className="reader-history-controls"><button aria-label="Back to previous reading position" title="Back (Alt+Left)" disabled={!historyState.back} onClick={()=>runtime.current?.navigate('back')}><ArrowLeft size={17}/></button><button aria-label="Forward to next reading position" title="Forward (Alt+Right)" disabled={!historyState.forward} onClick={()=>runtime.current?.navigate('forward')}><ArrowRight size={17}/></button></div><h1 title={paper.title}>{paper.title}</h1><div className="reader-page-controls"><button aria-label="Previous page" disabled={page<=1} onClick={()=>changePage(page-1)}><ChevronLeft size={17}/></button><form onSubmit={e=>{e.preventDefault();const n=Number(pageInput);if(Number.isInteger(n)&&n>=1&&n<=pages)changePage(n);else setPageInput(String(page));}}><input aria-label="Page number" value={pageInput} onChange={e=>setPageInput(e.target.value)} inputMode="numeric"/></form><span>/ {pages||'—'}</span><button aria-label="Next page" disabled={page>=pages} onClick={()=>changePage(page+1)}><ChevronRight size={17}/></button></div><div className="reader-zoom-controls"><button aria-label="Zoom out" title="Zoom out (Ctrl/Cmd −)" onClick={()=>changeZoom(-.1)}><Minus size={17}/></button><span>{zoom}%</span><button aria-label="Zoom in" title="Zoom in (Ctrl/Cmd +)" onClick={()=>changeZoom(.1)}><Plus size={17}/></button><button aria-label="Default PDF width" title="Reset to default PDF width" onClick={()=>runtime.current?.applyDefaultWidth()}><Maximize2 size={16}/></button></div></header><div className="reading-surface"><div ref={container} className="pdf-scroll"><div ref={viewerElement} className="pdfViewer paper-pages"/></div>{!bytes&&!error&&<div className="reader-loading">Loading PDF…</div>}{error&&<div className="reader-error" role="alert">{error}</div>}</div>{active&&Object.values(markers).flat().map(marker=>createPortal(<Citation onFetchCitation={onFetchCitation} marker={marker} paper={paper} papers={papers} onOpen={onOpen} onMessage={onMessage}/>,marker.host,`${paper.id}:${marker.key}`))}</div>;
}

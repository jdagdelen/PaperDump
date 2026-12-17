import {preprintInfo} from '../lib/publication.mjs';
import {useEffect,useRef,useState} from 'react';
import {Search,BookOpen,ExternalLink,FileText,LoaderCircle} from 'lucide-react';
import {SidebarTrigger} from '@/components/ui/sidebar';
import {Table,TableHeader,TableRow,TableHead,TableBody,TableCell} from '@/components/ui/table';
import {paperDate} from '../lib/paper-date.mjs';
const date=(value:number)=> <span title={value?new Date(value).toLocaleString('en-US',{year:'numeric',month:'2-digit',day:'2-digit',hour:'numeric',minute:'2-digit'}):undefined}>{paperDate(value)}</span>;
export default function LibraryView({previews,papers,searching,searchStatus,q,setQ,sort,sortBy,open,retry,label,onMessage}:any){
 const dragPreview=useRef<HTMLDivElement>(null),dragTitle=useRef<HTMLSpanElement>(null);
 const [id,setId]=useState(''),[full,setFull]=useState<any>(null);
 const [,refreshDates]=useState(0);
 useEffect(()=>{const timer=setInterval(()=>refreshDates(n=>n+1),60000);return()=>clearInterval(timer)},[]);
 const paper=papers.find((p:any)=>p.id===id)||papers[0];
 useEffect(()=>{let live=true;setFull(null);if(paper)window.paperdump.get(paper.id).then((p:any)=>{if(live)setFull(p)}).catch((e:any)=>onMessage(e.message));return()=>{live=false}},[paper]);
 const detail=full?.id===paper?.id?full:paper;
 const preprint=detail&&preprintInfo(detail);
 const publication=detail?.publication;
 const sourceURL=detail?.sourceURL||(detail?.doi?`https://doi.org/${detail.doi}`:'');
 function link(url:string){window.paperdump.openLink(url).catch((e:any)=>onMessage(e.message));}
 return <div className="library-view"><div ref={dragPreview} className="paper-drag-preview" aria-hidden="true"><FileText size={16}/><span ref={dragTitle}/></div><div className="library-controls"><SidebarTrigger/><div className="searchbox"><Search size={17}/><input aria-label="Search papers" placeholder="Search papers" value={q} onChange={e=>setQ(e.target.value)}/></div>{(searching||searchStatus)&&<span className="search-progress" role="status">{searching?'Searching…':searchStatus}</span>}</div><div className="library-panes"><div className="library-list"><Table><TableHeader><TableRow>{[['title','Paper'],['year','Year'],['venue','Journal / conference'],['lastRead','Last read'],['created','Date added']].map(([key,title])=><TableHead key={key} aria-sort={!q.trim()&&sort.key===key?(sort.ascending?'ascending':'descending'):'none'}><button onClick={()=>sortBy(key)}>{title}{!q.trim()&&sort.key===key?(sort.ascending?' ↑':' ↓'):''}</button></TableHead>)}</TableRow></TableHeader><TableBody>
 {previews.map((job:any)=><TableRow key={job.id} className="import-job-row" aria-busy="true">
  <TableCell colSpan={5}>
   <div className="import-job-title"><LoaderCircle size={14} className="spin"/><span>{job.title}</span></div>
   {(job.authors||job.year||job.doi)&&<p>{[job.authors,job.year,job.doi].filter(Boolean).join(' · ')}</p>}
   <p role="status">{job.progress}</p>
  </TableCell>
 </TableRow>)}
 {papers.map((p:any)=><TableRow key={p.id} draggable onDragStart={e=>{e.dataTransfer.setData('application/x-paperdump-paper',p.id);e.dataTransfer.effectAllowed='move';if(dragPreview.current&&dragTitle.current){dragTitle.current.textContent=p.title;e.dataTransfer.setDragImage(dragPreview.current,-12,-12);}}} data-selected={p.id===paper?.id} tabIndex={0} aria-selected={p.id===paper?.id} onClick={()=>setId(p.id)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();open(p)}if(e.key===' '){e.preventDefault();setId(p.id)}}}><TableCell><button type="button" className="paper-title paper-title-button" onClick={e=>{e.stopPropagation();if(p.id===paper?.id)open(p);else setId(p.id)}} onKeyDown={e=>e.stopPropagation()}>{p.title}</button>{p.authors&&<div className="paper-authors">{p.authors}</div>}{p.institutions&&<div className="paper-row-meta">{p.institutions}</div>}{label(p)&&<span className="paper-state">{p.extractionStatus==='processing'&&<LoaderCircle size={12} className="spin"/>}{label(p)}</span>}</TableCell><TableCell>{p.year||'—'}</TableCell><TableCell>{p.venue||'—'}{p.venue&&p.publicationState==='submitted'&&<small className="venue-state">Submitted</small>}{p.venue&&p.publicationState==='accepted'&&<small className="venue-state">Accepted</small>}</TableCell><TableCell>{date(p.lastRead)}</TableCell><TableCell title={p.created?new Date(p.created).toLocaleString('en-US',{year:'numeric',month:'2-digit',day:'2-digit',hour:'numeric',minute:'2-digit',second:'2-digit'}):undefined}>{date(p.created)}</TableCell></TableRow>)}</TableBody></Table></div>{detail?<aside className="library-inspector" aria-label="Selected paper details"><div className="inspector-heading"><span>{detail.year||'Year pending'}</span><button className="primary" onClick={()=>open(detail)}><BookOpen size={16}/> Open PDF</button></div>
 {preprint&&<h3>Preprint · {preprint.server} {preprint.id}</h3>}
 <h2>{detail.title}</h2><p className="inspector-authors">{detail.authors||'Authors pending'}</p>{detail.institutions&&<p className="inspector-institutions">{detail.institutions}</p>}<div className="inspector-links"><button disabled={!sourceURL} title={sourceURL||(detail.linkDiscoveryStatus==='searching'?'Finding source…':'No verified source found yet')} onClick={()=>link(sourceURL)}><ExternalLink size={13}/>Source</button>
 {preprint?.url&&preprint.url!==sourceURL&&<button onClick={()=>link(preprint.url)}><ExternalLink size={13}/>Preprint</button>}{[['GitHub',detail.github],['Project page',detail.project]].filter(([,url])=>url).map(([title,url])=><button key={title} onClick={()=>link(url)}><ExternalLink size={13}/>{title}</button>)}</div>{detail.linkDiscoveryStatus==='searching'&&<p className="search-progress" role="status">Finding source and related links…</p>}{detail.linkDiscoveryStatus==='retrying'&&<p className="search-progress" role="status" title={detail.linkDiscoveryError}>Source and related links lookup will retry automatically.</p>}
 {publication&&<section className="published-version">
  <h3>Published version</h3>
  <strong>{publication.title}</strong>
  <p className="inspector-authors">{publication.authors}</p>
  <p>{[publication.venue,publication.year,publication.volume&&'Vol. '+publication.volume,publication.issue&&'No. '+publication.issue,publication.pages].filter(Boolean).join(' · ')}</p>
  <div className="inspector-links"><button onClick={()=>link(publication.url)}><ExternalLink size={13}/>{publication.doi}</button></div>
 </section>}
 <section><h3>Abstract</h3><p className="inspector-abstract">{detail.abstract||(detail.extractionStatus==='complete'?'No abstract extracted.':'Abstract extraction pending.')}</p></section><dl className="inspector-metadata"><div><dt>References</dt><dd>{full?.id===detail.id?full.references?.length||0:'…'}</dd></div><div><dt>Last read</dt><dd>{date(detail.lastRead)}</dd></div>{!publication&&detail.venue&&<div><dt>Journal / conference</dt><dd>{detail.venue}{detail.publicationState==='submitted'?' (submitted)':detail.publicationState==='accepted'?' (accepted)':''}</dd></div>}<div><dt>Added</dt><dd>{date(detail.created)}</dd></div><div><dt>File size</dt><dd>{detail.size?`${(detail.size/1048576).toFixed(1)} MB`:'—'}</dd></div>{label(detail)&&<div><dt>Extraction</dt><dd>{label(detail)}{detail.extractionStatus==='failed'&&<button className="retry-extraction" onClick={()=>retry(detail.id)}>Retry</button>}</dd></div>}{detail.doi&&<div><dt>DOI</dt><dd>{detail.doi}</dd></div>}<div><dt>File</dt><dd>{detail.filename}</dd></div></dl></aside>:<div className="library-empty"><FileText size={28}/><p>{q?'No matching papers':'Drop PDFs here'}</p></div>}</div></div>;
}

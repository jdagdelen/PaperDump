import {abstractKey,localAbstractMatch} from '../lib/abstract-identity.mjs';
import {fetchAbstract} from './abstracts.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {fetchPublic,lookup} from './network.mjs';
import {normalizeTitle,titleSimilarity,normalizeLabel,referenceKey} from '../lib/citations.mjs';
function https(url){try{const u=new URL(url);if(u.protocol==='http:')u.protocol='https:';return u.protocol==='https:'?u.href:'';}catch{return '';}}
export function directPDF(url){const u=new URL(https(url));if(u.hostname==='arxiv.org'||u.hostname==='www.arxiv.org'){const id=u.pathname.match(/\/(?:abs|pdf)\/(.+?)(?:\.pdf)?$/)?.[1];if(id)return `https://arxiv.org/pdf/${id}`;}if(u.hostname==='openreview.net'&&u.searchParams.has('id'))return `https://openreview.net/pdf?id=${encodeURIComponent(u.searchParams.get('id'))}`;return u.href;}
export function chooseMatch(reference,candidates){return candidates.map(c=>({...c,score:titleSimilarity(reference.title,c.title)})).filter(c=>c.score>=.88).sort((a,b)=>b.score-a.score)[0]||null;}
export async function resolveCitation(reference,{fetcher=fetchPublic,lookupWorks=lookup}={}){
 const tried=new Set();const failures=[];
 async function tryURL(raw,depth=0){const url=https(raw);if(!url||tried.has(url)||depth>2)return null;tried.add(url);try{const r=await fetcher(directPDF(url),150*1024*1024);if(Buffer.from(r.bytes).subarray(0,5).toString()==='%PDF-')return {...r,sourceURL:url};if(!/html/i.test(r.type))return null;const {document}=parseHTML(Buffer.from(r.bytes).toString());const targets=[...document.querySelectorAll('meta[name="citation_pdf_url"],meta[name="eprints.document_url"],link[type="application/pdf"]')].map(el=>el.getAttribute('content')||el.getAttribute('href')).filter(Boolean);for(const t of targets){const result=await tryURL(new URL(t,r.url).href,depth+1);if(result)return result;}}catch(e){failures.push(e.message);}return null;}
 if(reference.url){const result=await tryURL(reference.url);if(result)return {download:result,metadata:reference};}
 if(reference.doi){const result=await tryURL(`https://doi.org/${reference.doi}`);if(result)return {download:result,metadata:reference};}
 const arxivId=[reference.url,reference.doi,reference.title].join(' ').match(/(?:arxiv[:.\s/]*(?:abs\/)?)(\d{4}\.\d{4,5}(?:v\d+)?)/i)?.[1];if(arxivId){const result=await tryURL(`https://arxiv.org/pdf/${arxivId}`);if(result)return {download:result,metadata:reference};}
 let candidate;
 try{candidate=chooseMatch(reference,await lookupWorks(reference.doi||reference.title));if(candidate){for(const url of [candidate.pdf,candidate.url,candidate.doi&&`https://doi.org/${candidate.doi}`]){const result=await tryURL(url);if(result)return {download:result,metadata:candidate};}}}catch(e){failures.push(e.message);}
 try{const query=candidate?.doi?`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(candidate.doi)}`:`https://api.openalex.org/works?search=${encodeURIComponent(reference.title)}&per-page=5`;const {bytes}=await fetcher(query,5e6);const data=JSON.parse(Buffer.from(bytes).toString());const works=data.results||[data];const match=chooseMatch(reference,works.map(w=>({title:w.title||w.display_name,doi:(w.doi||'').replace('https://doi.org/',''),authors:(w.authorships||[]).map(a=>a.author?.display_name).filter(Boolean).join(', '),year:String(w.publication_year||''),pdf:w.best_oa_location?.pdf_url||w.primary_location?.pdf_url,url:w.best_oa_location?.landing_page_url||w.primary_location?.landing_page_url})));if(match)for(const url of [match.pdf,match.url]){const result=await tryURL(url);if(result)return {download:result,metadata:match};}}catch(e){failures.push(e.message);}
 try{const query='ti:'+reference.title.replace(/["{}]/g,' ').slice(0,500);const {bytes}=await fetcher(`https://export.arxiv.org/api/query?search_query=${encodeURIComponent(query)}&start=0&max_results=5`,3e6);const {document}=parseHTML(Buffer.from(bytes).toString());const candidates=[...document.querySelectorAll('entry')].map(e=>({title:e.querySelector('title')?.textContent?.replace(/\s+/g,' ').trim()||'',url:e.querySelector('id')?.textContent||'',authors:[...e.querySelectorAll('author name')].map(n=>n.textContent).join(', '),year:e.querySelector('published')?.textContent?.slice(0,4)||''}));const match=chooseMatch(reference,candidates);if(match){const result=await tryURL(match.url);if(result)return {download:result,metadata:match};}}catch(e){failures.push(e.message);}
 throw new Error('No matching downloadable PDF found. Use “Search online” to check other sources.');
}
export class CitationDownloads{
 constructor({library,queue,onChange=()=>{},resolver=resolveCitation,abstractResolver=fetchAbstract}){Object.assign(this,{library,queue,onChange,resolver,abstractResolver});this.abstractCache=new Map();this.abstractPending=new Map();this.pending=new Map();this.detailPending=new Map();}
 reference(parentId,index){const p=this.library.get(parentId);if(!Number.isInteger(index)||index<0||index>=p.references.length)throw new Error('Citation not found.');return {paper:p,reference:p.references[index]};}
 details(parentId,index){const key=parentId+':'+index;if(this.detailPending.has(key))return this.detailPending.get(key);const task=this.loadDetails(parentId,index).finally(()=>this.detailPending.delete(key));this.detailPending.set(key,task);return task;}
 activeLookups=0;
 waiting=[];
 async resolveAbstract(reference,parent){
  // Bound fan-out for grouped citations and rapid pointer movement.
  if(this.activeLookups>=3)await new Promise(resolve=>this.waiting.push(resolve));
  else this.activeLookups++;
  try{return await this.abstractResolver(reference,{parent});}
  finally{
   const next=this.waiting.shift();
   if(next)next();else this.activeLookups--;
  }
 }
 async loadDetails(parentId,index){
  const {reference,paper}=this.reference(parentId,index);
  const slot=referenceKey(reference),key=abstractKey(reference);
  const saved=paper.citationDetails?.[slot];
  if(saved?.abstract&&(!saved.key||saved.key===key))return saved;
  if(reference.abstract)return {abstract:reference.abstract};
  if(!key)return {abstract:'',status:'insufficient_metadata'};
  const papers=this.library.list();
  const local=papers.find(p=>p.id===paper.citationLinks?.[slot]||localAbstractMatch(reference,p));
  if(local){
   const full=this.library.get(local.id);
   if(full.abstract)return {abstract:full.abstract,title:full.title};
  }
  let result=this.abstractCache.get(key);
  if(result&&!result.abstract&&Date.now()>=result.retryAt)result=null;
  if(!result){
   for(const p of papers){
    result=Object.values(p.citationDetails||{}).find(value=>value?.key===key&&value.abstract);
    if(result)break;
   }
  }
  if(!result){
   let task=this.abstractPending.get(key);
   if(!task){
    task=this.resolveAbstract(reference,paper).then(value=>{
     const retryMs=value.status==='rate_limited'?60000:value.status==='not_found'?300000:5000;
     const cached={...value,key,checkedAt:Date.now(),...(!value.abstract?{retryAt:Date.now()+retryMs}:{})};
     this.abstractCache.set(key,cached);
     return cached;
    }).finally(()=>this.abstractPending.delete(key));
    this.abstractPending.set(key,task);
   }
   result=await task;
  }
  if(result.abstract){
   const latest=this.library.get(parentId);
   const current=latest.references?.[index];
   if(current&&abstractKey(current)===key&&referenceKey(current)===slot)
    this.library.save({...latest,citationDetails:{...latest.citationDetails,[slot]:result}});
  }
  return result;
 }
 download(parentId,index){const key=parentId+':'+index;if(this.pending.has(key))return this.pending.get(key);const task=this.run(parentId,index).finally(()=>this.pending.delete(key));this.pending.set(key,task);return task;}
 async run(parentId,index){const {reference}=this.reference(parentId,index);const existing=this.library.list().find(p=>localAbstractMatch(reference,p));if(existing){this.link(parentId,reference,existing.id);return {id:existing.id,title:existing.title,duplicate:true};}
 const {download,metadata}=await this.resolver(reference);const tempRoot=await fs.mkdtemp(path.join(this.library.root,'citation-import-'));try{const filename=(metadata.title||reference.title).replace(/[^\p{L}\p{N} ._-]/gu,'').slice(0,100)+'.pdf';const file=path.join(tempRoot,filename);await fs.writeFile(file,download.bytes);const paper=await this.library.importFile(file,async()=>({title:metadata.title||reference.title,authors:metadata.authors||reference.authors||'',year:metadata.year||reference.year||'',doi:metadata.doi||reference.doi||'',sourceURL:download.url,downloadURL:download.url,importOrigin:'citation',importedFromPaperId:parentId,importedFromCitationLabel:normalizeLabel(reference.label)}));this.link(parentId,reference,paper.id);this.queue.enqueue(paper.id);return {id:paper.id,title:paper.title,duplicate:!!paper.duplicate};}finally{await fs.rm(tempRoot,{recursive:true,force:true});}}
 link(parentId,reference,id){const p=this.library.get(parentId);this.library.save({...p,citationLinks:{...p.citationLinks,[referenceKey(reference)]:id},updated:Date.now()});this.onChange();}
}

import {parseHTML} from 'linkedom';
import {fetchPublic,lookup} from './network.mjs';
import {titleSimilarity} from '../lib/citations.mjs';

// Return the first verified abstract, not the first response (which may be empty).
export async function fetchAbstract(reference,{fetcher=fetchPublic,lookupWorks=lookup,timeoutMs=6500}={}){
 const controller=new AbortController();
 let timer;
 const options={signal:controller.signal};
 const request=url=>fetcher(url,3e6,options);
 const match=items=>items.filter(p=>p.abstract?.trim()&&titleSimilarity(reference.title,p.title)>=.88).sort((a,b)=>titleSimilarity(reference.title,b.title)-titleSimilarity(reference.title,a.title))[0];
 const arxiv=[reference.url,reference.doi].join(' ').match(/arxiv(?:\.org\/(?:abs|pdf)\/|[:.\/])(?:abs\/)?(\d{4}\.\d{4,5}(?:v\d+)?)/i)?.[1];
 const tasks=[];
 if(arxiv)tasks.push((async()=>{
  const url=`https://arxiv.org/abs/${arxiv}`;
  const {bytes}=await request(url);const {document}=parseHTML(Buffer.from(bytes).toString());
  const title=document.querySelector('meta[name="citation_title"]')?.getAttribute('content');
  const abstract=document.querySelector('blockquote.abstract')?.textContent?.replace(/^\s*Abstract:\s*/i,'').trim();
  return {...match([{title,abstract}]),source:url};
 })());
 const id=reference.doi?`DOI:${reference.doi}`:arxiv?`ARXIV:${arxiv}`:null;
 tasks.push((async()=>{
  const url=id?`https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(id)}?fields=title,abstract,url`:`https://api.semanticscholar.org/graph/v1/paper/search/match?query=${encodeURIComponent(reference.title)}&fields=title,abstract,url`;
  const {bytes}=await request(url);const data=JSON.parse(Buffer.from(bytes).toString());const found=match(data.data||[data]);return {...found,source:found?.url||url};
 })());
 tasks.push((async()=>{const found=match(await lookupWorks(reference.doi||reference.title,options));return {...found,source:found?.url};})());
 // arXiv title search runs concurrently: an empty/slow Crossref response cannot hold it up.
 if(!arxiv)tasks.push((async()=>{
  const url=`https://export.arxiv.org/api/query?search_query=${encodeURIComponent('ti:'+reference.title.replace(/["{}]/g,' ').slice(0,500))}&start=0&max_results=5`;
  const {bytes}=await request(url);const {document}=parseHTML(Buffer.from(bytes).toString());
  const found=match([...document.querySelectorAll('entry')].map(e=>({title:e.querySelector('title')?.textContent,abstract:e.querySelector('summary')?.textContent?.replace(/\s+/g,' ').trim(),url:e.querySelector('id')?.textContent})));return {...found,source:found?.url};
 })());
 try{
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Abstract lookup timed out')),timeoutMs);});
  const found=await Promise.race([Promise.any(tasks.map(async task=>{const result=await task;if(!result?.abstract)throw new Error('No matching abstract');return result;})),deadline]);
  return {abstract:found.abstract,source:found.source||'',fetchedAt:Date.now()};
 }catch{return {abstract:''};}finally{clearTimeout(timer);controller.abort();}
}

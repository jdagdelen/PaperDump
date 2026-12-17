import {preprintInfo,mergePublication} from '../lib/publication.mjs';
import {parseHTML} from 'linkedom';
import {fetchPublic} from './network.mjs';
import {titleSimilarity} from '../lib/citations.mjs';
const normalize=s=>String(s||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function sameWork(paper,candidate){
 if(titleSimilarity(paper.title,candidate.title)<.94)return false;
 if(paper.doi&&candidate.doi&&paper.doi.toLowerCase()===candidate.doi.toLowerCase())return true;
 const surnames=String(paper.authors||'').split(',').map(a=>normalize(a).split(' ').pop()).filter(Boolean);
 const names=normalize(candidate.authors).split(' ');
 return surnames.length>0&&surnames.some(name=>names.includes(name))&&(!paper.year||!candidate.year||Math.abs(Number(paper.year)-Number(candidate.year))<=3);
}
export function publicationCandidate(paper,candidates){
 return candidates.filter(c=>c.venue&&!/arxiv|biorxiv|medrxiv|chemrxiv|research square|ssrn|preprint/i.test(c.venue)&&sameWork(paper,c)).sort((a,b)=>titleSimilarity(paper.title,b.title)-titleSimilarity(paper.title,a.title))[0];
}
function crossrefRecord(w,source){
 return {title:w.title?.[0],authors:(w.author||[]).map(a=>[a.given,a.family].filter(Boolean).join(' ')||a.name).join(', '),
  year:w.published?.['date-parts']?.[0]?.[0],venue:w['container-title']?.[0]||w.event?.name,
  volume:w.volume,issue:w.issue,pages:w.page||w['article-number'],doi:w.DOI,url:`https://doi.org/${w.DOI}`,source,publicationState:'published'};
}
export async function resolveVenue(paper,{fetcher=fetchPublic}={}){
 const signal=AbortSignal.timeout(12000);
 const json=async url=>JSON.parse((await fetcher(url,4e6,{signal})).bytes);
 const preprint=preprintInfo(paper);
 const tasks=[(async()=>{
  const doi=preprint?null:paper.doi;
  const url=doi?`https://api.crossref.org/works/${encodeURIComponent(doi)}`:`https://api.crossref.org/works?query.title=${encodeURIComponent(paper.title)}&rows=5`;
  const data=await json(url);
  return (doi?[data.message]:data.message.items||[]).filter(w=>['journal-article','proceedings-article'].includes(w.type)).map(w=>crossrefRecord(w,url));
 })(),(async()=>{
  const url=`https://api.semanticscholar.org/graph/v1/paper/search/match?query=${encodeURIComponent(paper.title)}&fields=title,authors,year,publicationVenue,externalIds,url`;
  const data=await json(url);
  return (data.data||[]).map(w=>({title:w.title,authors:(w.authors||[]).map(a=>a.name).join(', '),year:w.year,venue:w.publicationVenue?.name,doi:w.externalIds?.DOI,url:w.externalIds?.DOI?`https://doi.org/${w.externalIds.DOI}`:w.url,source:url,publicationState:'published'}));
 })()];
 const arxiv=preprint?.url&&preprint.id.replace(/v\d+$/i,'');
 if(arxiv)tasks.push((async()=>{
  const url=`https://arxiv.org/abs/${arxiv}`;
  const {bytes}=await fetcher(url,3e6,{signal});const {document}=parseHTML(Buffer.from(bytes).toString());
  const title=document.querySelector('meta[name="citation_title"]')?.getAttribute('content');
  if(titleSimilarity(paper.title,title)<.94)return [];
  const authors=[...document.querySelectorAll('meta[name="citation_author"]')].map(e=>e.getAttribute('content')).join(', ');
  const journal=document.querySelector('.jref')?.textContent?.trim();
  const comments=document.querySelector('.comments')?.textContent?.trim()||'';
  const mention=comments.match(/(?:accepted (?:at|to|by|for(?: publication in)?)|to appear (?:in|at)|published (?:in|at)|submitted to|under review (?:at|for))\s+([^.;\n]+)/i);
  const venue=journal||mention?.[1]?.trim();
  if(!venue)return [];
  const doi=document.querySelector('meta[name="citation_doi"]')?.getAttribute('content');
  return [{title,authors,year:paper.year,venue,doi,url:doi?`https://doi.org/${doi}`:url,source:url,publicationState:journal?'published':/submitted|under review/i.test(mention[0])?'submitted':'accepted'}];
 })());
 const results=await Promise.allSettled(tasks);
 const [registry,...otherSources]=results;
 const hints=otherSources.flatMap(r=>r.status==='fulfilled'?r.value:[]);
 const checked={venueCheckedAt:Date.now(),venueCheckedTitle:paper.title};
 const records=(registry.value||[]).filter(c=>c.year&&c.authors&&/^10\.\d{4,9}\/\S+$/i.test(c.doi)&&!/^10\.(1101|48550)\//i.test(c.doi));
 const matches=records.filter(c=>publicationCandidate(paper,[c]));
 const distinct=new Set(matches.map(c=>c.doi.toLowerCase()));
 // A conference paper and its journal extension may have identical metadata.
 const published=distinct.size>1?matches.find(c=>c.doi.toLowerCase()===paper.doi?.toLowerCase()):matches[0];
 if(distinct.size>1&&!published)return checked;
 if(published)return {...checked,publication:published,venue:published.venue,publicationState:'published',publishedDoi:published.doi,publicationURL:published.url,venueSource:published.source};
 const found=publicationCandidate(paper,hints.filter(c=>c.publicationState==='published'))||publicationCandidate(paper,hints);
 if(found)return {venue:found.venue,publicationState:found.publicationState,publishedDoi:found.publicationState==='published'&&found.doi&&!/arxiv|^10\.1101\//i.test(found.doi)?found.doi:'',publicationURL:found.url,venueSource:found.source,...checked};
 if(registry.status==='rejected')throw new Error('Publication services unavailable');
 return checked;
}
export class VenueQueue{
 constructor(library,onChange,resolve=resolveVenue){this.resolve=resolve;this.library=library;this.onChange=onChange;this.retry=new Map();this.timer=setInterval(()=>void this.kick(),60000);this.timer.unref();}
 async kick(){
  if(this.running||this.closed)return;
  const enabled=this.library.setting('venueLookupEnabled');
  if(enabled===false)return;
  this.running=true;
  try{for(const row of this.library.list()){
   if(this.closed)break;
   if(row.documentType==='web'||row.extractionStatus!=='complete'||(this.retry.get(row.id)||0)>Date.now()||(row.venueCheckedTitle===row.title&&Date.now()-(row.venueCheckedAt||0)<7*86400000))continue;
   const preprint=preprintInfo(row);
   if(!enabled&&!preprint)continue;
   try{
    const paper=this.library.get(row.id);
    const result=await this.resolve(paper);
    if(this.closed)break;
    const current=this.library.get(row.id);
    if(current.removedAt||current.title!==paper.title||current.authors!==paper.authors||current.extractionStatus!=='complete')continue;
    this.library.save(mergePublication(current,{preprint,...result}));this.onChange();
   }
   catch{this.retry.set(row.id,Date.now()+5*60000);}
  }}finally{this.running=false;}
 }
 close(){this.closed=true;clearInterval(this.timer);}
}

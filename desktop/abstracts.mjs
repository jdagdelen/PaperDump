import {pubmedRecords} from './pubmed.mjs';
import {preprintInfo} from '../lib/publication.mjs';
import {parseHTML} from 'linkedom';
import {setTimeout as delay} from 'node:timers/promises';
import {fetchPublic,lookup} from './network.mjs';
import {titleSimilarity,normalizeTitle} from '../lib/citations.mjs';
import {citationDOI} from '../lib/abstract-identity.mjs';

const cooldown=new Map();
let openReviewBlockedUntil=0,europePmcRetryAt=0;
const academicHosts=new Set(['proceedings.mlr.press','proceedings.neurips.cc','papers.nips.cc','proceedings.iclr.cc','www.roboticsproceedings.org','aclanthology.org','openaccess.thecvf.com','onlinelibrary.wiley.com','www.nature.com','link.springer.com','pubs.acs.org','dl.acm.org','www.biorxiv.org','www.medrxiv.org']);
function plain(value){
 return String(value||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().replace(/^abstract\s*[:.]?\s+/i,'');
}
function reconstruct(index){
 const words=[];
 for(const [word,positions] of Object.entries(index||{})){
  if(!Array.isArray(positions))return '';
  for(const pos of positions){
   if(!Number.isInteger(pos)||pos<0||pos>=20000)return '';
   words[pos]=word;
  }
 }
 return words.join(' ');
}
function pageRecord(bytes){
 const {document}=parseHTML(Buffer.from(bytes).toString());
 const meta=name=>document.querySelector(`meta[name="${name}"],meta[property="${name}"]`)?.getAttribute('content');
 return {title:meta('citation_title')||meta('dc.title')||meta('og:title'),doi:meta('citation_doi')||meta('dc.identifier'),
  abstract:meta('citation_abstract')||document.querySelector('blockquote.abstract,#abstract,.abstract,p.abstract,[role="doc-abstract"]')?.textContent||meta('dc.description')};
}
function score(reference,record){
 const doi=citationDOI(reference),other=citationDOI(record);
 const similarity=titleSimilarity(reference.title,record.title);
 if(doi&&doi===other&&(!normalizeTitle(reference.title)||similarity>=.65))return 2;
 if(!normalizeTitle(reference.title)&&record.exactId)return 2;
 if(similarity>=.88)return similarity;
 // Allow modest wording changes only with corroborating author and date.
 const family=normalizeTitle(reference.authors?.split(',')[0]).split(' ').pop();
 if(similarity>=.76&&family?.length>=3&&normalizeTitle(record.authors).split(' ').includes(family)
    &&reference.year&&record.year&&Math.abs(Number(reference.year)-Number(record.year))<=2)return similarity;
 return 0;
}

const graphBase='https://api.semanticscholar.org/graph/v1/paper/';
const graphFields=['title','abstract','externalIds','year','authors','url'];
function graphRecord(w){
 return {title:w.title,abstract:w.abstract,url:w.url,doi:w.externalIds?.DOI,year:w.year,authors:w.authors?.map(a=>a.name).join(', ')};
}
function graphId(paper){
 if(!paper)return '';
 const preprint=preprintInfo(paper);
 if(preprint?.url)return 'ARXIV:'+preprint.id.replace(/v\d+$/i,'');
 const doi=citationDOI({doi:paper.publishedDoi})||citationDOI(paper);
 return doi?'DOI:'+doi:'';
}
// One graph request can supply the whole bibliography. Keep it alive when
// another source wins a single preview, and bound memory across open papers.
const bibliographies=new Map();
async function bibliography(id,fetcher){
 const cached=bibliographies.get(id);
 if(cached&&cached.expires>Date.now()&&cached.fetcher===fetcher)return cached.task;
 const fields=graphFields.map(field=>'references.'+field).join(',');
 const url=graphBase+encodeURIComponent(id)+'?fields=title,'+fields;
 const entry={fetcher,expires:Date.now()+3600000};
 entry.task=fetcher(url,8e6,{signal:AbortSignal.timeout(15000)}).then(({bytes})=>{
  const data=JSON.parse(bytes);
  entry.graph={title:data.title,records:(data.references||[]).filter(w=>w?.abstract).map(graphRecord)};
  return entry.graph;
 }).catch(error=>{
  entry.expires=Date.now()+60000;
  if(fetcher===fetchPublic&&/HTTP 429/.test(error.message))cooldown.set('Semantic Scholar',entry.expires);
  throw error;
 });
 if(bibliographies.size>=12)bibliographies.delete(bibliographies.keys().next().value);
 bibliographies.set(id,entry);
 return entry.task;
}

function bestAbstract(reference,records,provider){
 const best=records.map(r=>({...r,score:score(reference,r)})).filter(r=>r.score)
  .sort((a,b)=>b.score-a.score).find(r=>{
   r.abstract=plain(r.abstract);
   return r.abstract&&r.abstract.length<=100000&&!/^(?:no abstract(?: available)?|abstract unavailable|n\/a)\.?$/i.test(r.abstract);
  });
 if(best)return {abstract:best.abstract,title:best.title||'',source:best.url||'',provider,fetchedAt:Date.now()};
}

export async function fetchAbstract(reference,{fetcher=fetchPublic,lookupWorks=lookup,timeoutMs=15000,staggerMs=450,parent}={}){
 const parentId=graphId(parent);
 const cached=bibliographies.get(parentId);
 const warm=cached?.graph&&cached.expires>Date.now()&&cached.fetcher===fetcher;
 if(warm&&titleSimilarity(parent.title,cached.graph.title)>=.8){
  const match=bestAbstract(reference,cached.graph.records,'Semantic Scholar');
  if(match)return match;
 }
 const controller=new AbortController();
 const {signal}=controller;
 const doi=citationDOI(reference),title=String(reference.title||'').trim().slice(0,500);
 const arxiv=[reference.url,doi].join(' ').match(/arxiv(?:\.org\/(?:abs|pdf)\/|[:.\/])(?:abs\/)?(\d{4}\.\d{4,5}(?:v\d+)?)/i)?.[1];
 let page;
 try{page=new URL(reference.url);if(page.protocol==='http:')page.protocol='https:';}catch{}
 const request=async url=>(await fetcher(url,4e6,{signal})).bytes;
 const json=async url=>JSON.parse(await request(url));
 const tasks=[],failures=[];
 const live=fetcher===fetchPublic&&lookupWorks===lookup;
 function add(provider,run,wave=0){
  tasks.push((async()=>{
   if(wave&&staggerMs)await delay(wave*staggerMs,undefined,{signal});
   try{
    if(live&&cooldown.get(provider)>Date.now())throw Error('HTTP 429');
    const records=await run();
    const match=bestAbstract(reference,records,provider);
    if(match)return match;
   }catch(error){
    if(signal.aborted)throw error;
    if(/HTTP 429/.test(error.message)){
     if(live&&!(cooldown.get(provider)>Date.now()))cooldown.set(provider,Date.now()+60000);
     failures.push('rate_limited');
    }else if(!/HTTP (400|404|410|422)/.test(error.message))failures.push('temporary');
   }
   throw Error('No matching abstract');
  })());
 }
 if(parentId&&!warm&&(title||doi))add('Semantic Scholar',async()=>{
  const graph=await bibliography(parentId,fetcher);
  return titleSimilarity(parent.title,graph.title)>=.8?graph.records:[];
 });
 if(arxiv)add('arXiv',async()=>{
  const url='https://arxiv.org/abs/'+arxiv;
  const item=pageRecord(await request(url));
  return [{...item,url,exactId:true}];
 });
 const note=page?.hostname==='openreview.net'&&(page.searchParams.get('id')||page.pathname.match(/^\/(?:pdf|forum)\/([\w-]+)$/)?.[1]);
 if(note&&/^[\w-]+$/.test(note)){
  const url='https://openreview.net/forum?id='+note;
  add('OpenReview',async()=>{
   if(live&&openReviewBlockedUntil>Date.now())throw Error('HTTP 403');
   for(const host of ['api2.openreview.net','api.openreview.net']){
    try{
     const data=await json('https://'+host+'/notes?id='+note);
     const record=data.notes?.find(n=>n.id===note)?.content;
     if(!record)continue;
     const field=v=>typeof v==='string'?v:v?.value;
     return [{exactId:true,title:field(record.title),abstract:field(record.abstract),url}];
    }catch(error){
     if(/HTTP 404/.test(error.message))continue;
     if(live&&/HTTP 403/.test(error.message))openReviewBlockedUntil=Date.now()+300000;
     throw error;
    }
   }
   return [];
  });
  add('OpenReview page',async()=>[{...pageRecord(await request(url)),url}],2);
 }
 if(doi||title){
  add('OpenAlex',async()=>{
   const query=doi?'/https://doi.org/'+encodeURIComponent(doi)+'?':'?filter=title.search:'+encodeURIComponent(title.replace(/[,|+]/g,' '))+'&per_page=5&';
   const data=await json('https://api.openalex.org/works'+query+'select=id,title,doi,abstract_inverted_index,publication_year,authorships');
   return (data.results||[data]).map(w=>({title:w.title,doi:w.doi,year:w.publication_year,authors:w.authorships?.map(a=>a.author?.display_name).join(', '),abstract:reconstruct(w.abstract_inverted_index),url:w.id}));
  },arxiv?1:0);
  add('Crossref',()=>lookupWorks(doi||title,{signal}),doi?0:1);
  add('Europe PMC',async()=>{
   if(live&&europePmcRetryAt>Date.now())throw Error('HTTP 503');
   const q=doi?'DOI:"'+doi+'"':'TITLE:"'+title.replace(/["\\]/g,' ')+'"';
   const data=await json('https://www.ebi.ac.uk/europepmc/webservices/rest/search?query='+encodeURIComponent(q)+'&resultType=core&format=json&pageSize=5').catch(error=>{
    if(live&&/HTTP 5\d\d/.test(error.message))europePmcRetryAt=Date.now()+60000;
    throw error;
   });
   return (data.resultList?.result||[]).map(w=>({title:w.title,doi:w.doi,year:w.pubYear,authors:w.authorString,abstract:w.abstractText,url:'https://europepmc.org/article/'+w.source+'/'+w.id}));
  },doi?0:2);
  add('PubMed',()=>pubmedRecords({doi,title,request,signal,throttle:live}),live&&europePmcRetryAt>Date.now()?0:4);
 }
 if(doi||title||arxiv)add('Semantic Scholar',async()=>{
  const id=arxiv?'ARXIV:'+arxiv:doi?'DOI:'+doi:'';
  const path=id?encodeURIComponent(id)+'?':'search/match?query='+encodeURIComponent(title)+'&';
  const data=await json(graphBase+path+'fields='+graphFields.join(','));
  return (data.data||[data]).map(w=>({...graphRecord(w),exactId:!!id&&!!w.paperId}));
 },parentId&&!warm?3:arxiv||note||doi?1:0);
 if(!arxiv&&title)add('arXiv search',async()=>{
  const url='https://export.arxiv.org/api/query?search_query='+encodeURIComponent('ti:'+title.replace(/["{}]/g,' '))+'&start=0&max_results=5';
  const {document}=parseHTML(Buffer.from(await request(url)).toString());
  return [...document.querySelectorAll('entry')].map(e=>({title:e.querySelector('title')?.textContent,abstract:e.querySelector('summary')?.textContent,url:e.querySelector('id')?.textContent}));
 },2);
 // Only follow recognized scholarly links on hover. Never fetch arbitrary PDF hyperlinks.
 if(!arxiv&&!note&&(doi||academicHosts.has(page?.hostname)))add('Publisher',async()=>{
  const url=doi?'https://doi.org/'+doi:page.href.replace(/\.pdf$/i,'.html').replace(/\/file\/(.+)-Paper(.*)\.html$/,'/hash/$1-Abstract$2.html');
  const response=await fetcher(url,4e6,{signal});
  if(response.type?.includes('pdf'))return [];
  return [{...pageRecord(response.bytes),url:response.url||url}];
 },doi?3:0);
 if(!tasks.length)return {abstract:'',status:'insufficient_metadata'};
 let timer;
 try{
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),timeoutMs);});
  return await Promise.race([Promise.any(tasks),deadline]);
 }catch(error){
  const status=error.message==='timeout'?'timeout':failures.includes('rate_limited')?'rate_limited':failures.length?'temporary':'not_found';
  return {abstract:'',status};
 }finally{clearTimeout(timer);controller.abort();}
}

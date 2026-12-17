import {DOMParser} from 'linkedom';
import {setTimeout as delay} from 'node:timers/promises';

// NCBI permits three unauthenticated requests per second across all previews.
let nextRequest=0;
export async function pubmedRecords({doi,title,request,signal,throttle=true}){
 async function get(endpoint,params){
  if(throttle){
   const start=Math.max(Date.now(),nextRequest);
   nextRequest=start+360;
   await delay(Math.max(0,start-Date.now()),undefined,{signal});
  }
  const query=new URLSearchParams({db:'pubmed',tool:'PaperDump',...params});
  return request('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'+endpoint+'.fcgi?'+query);
 }
 const term='"'+(doi||title).replace(/["\[\]]/g,' ')+'"'+(doi?'[AID]':'[Title]');
 const search=JSON.parse(await get('esearch',{term,retmode:'json',retmax:'3'}));
 const ids=search.esearchresult?.idlist?.filter(id=>/^\d+$/.test(id))||[];
 if(!ids.length)return [];
 const xml=await get('efetch',{id:ids.join(','),retmode:'xml'});
 const doc=new DOMParser().parseFromString(Buffer.from(xml).toString(),'text/xml');
 return [...doc.querySelectorAll('PubmedArticle')].map(article=>{
  const text=selector=>article.querySelector(selector)?.textContent?.trim();
  const pmid=text('MedlineCitation > PMID');
  return {title:text('ArticleTitle'),doi:text('ArticleId[IdType="doi"]')||text('ELocationID[EIdType="doi"]'),
   year:text('PubDate Year'),authors:[...article.querySelectorAll('Author LastName')].map(n=>n.textContent).join(', '),
   abstract:[...article.querySelectorAll('Article > Abstract > AbstractText')].map(n=>n.textContent).join(' '),
   url:'https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/'};
 }).filter(record=>ids.some(id=>record.url.endsWith('/'+id+'/')));
}

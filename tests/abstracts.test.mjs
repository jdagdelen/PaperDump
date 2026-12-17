import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchAbstract} from '../desktop/abstracts.mjs';
import {CitationDownloads} from '../desktop/citation-download.mjs';
import {abstractKey,citationDOI} from '../lib/abstract-identity.mjs';
import {referenceKey} from '../lib/citations.mjs';

const title='Learning useful representations of molecules';
const doi='10.1234/abc';
const bytes=value=>({bytes:Buffer.from(typeof value==='string'?value:JSON.stringify(value))});
const options=(respond,extra={})=>({staggerMs:0,lookupWorks:async()=>[],fetcher:async url=>bytes(respond(url)??{}),...extra});

test('a DOI URL without a title can match the exact Europe PMC record',async()=>{
 const r={url:'https://doi.org/10.1234%2FABC'};
 assert.equal(citationDOI(r),doi);
 const result=await fetchAbstract(r,options(url=>url.includes('europepmc')?{resultList:{result:[
  {doi:'10.1234/def',abstractText:'Wrong paper'},{doi,title,abstractText:'<p>Verified text</p>',source:'MED',id:'123'}
 ]}}:null));
 assert.equal(result.provider,'Europe PMC');
 assert.equal(result.abstract,'Verified text');
 assert.equal(result.title,title);
 assert.equal(result.source,'https://europepmc.org/article/MED/123');
});
test('OpenAlex reconstructs repeated words in their original order and ignores a wrong title',async()=>{
 const result=await fetchAbstract({title},options(url=>url.includes('openalex')?{results:[
  {title:'Unrelated',abstract_inverted_index:{bad:[0]}},
  {title,abstract_inverted_index:{test:[1,3],We:[0],and:[2]}}
 ]}:null));
 assert.equal(result.abstract,'We test and test');
});
test('OpenReview and proceedings use their own record endpoints',async()=>{
 const open=await fetchAbstract({title,url:'https://openreview.net/pdf?id=abcd'},options(url=>url.includes('api2.openreview.net/notes?id=abcd')?{notes:[{id:'abcd',content:{title:{value:title},abstract:{value:'Official note'}}}]}:null));
 assert.equal(open.abstract,'Official note');
 const p=await fetchAbstract({title,url:'https://proceedings.mlr.press/v1/example.html'},options(url=>url.includes('mlr.press')?`<meta name="citation_title" content="${title}"><div id="abstract">Conference abstract</div>`:null));
 assert.equal(p.abstract,'Conference abstract');
});
test('Semantic Scholar bibliography is shared across two previews and validates the parent',async()=>{
 let count=0,total=0;
 const parent={title:'The citing paper',originalFilename:'2401.12345v2.pdf'};
 const second='Other research on material properties';
 const config=options(url=>{
  total++;
  if(!url.includes('references.abstract'))return;
  count++;
  assert.ok(url.includes('ARXIV%3A2401.12345?'));
  return {title:parent.title,references:[null,{title,abstract:'First'},{title:second,abstract:'Second'}]};
 },{parent});
 const results=await Promise.all([fetchAbstract({title},config),fetchAbstract({title:second},config)]);
 assert.equal(count,1);
 assert.deepEqual(results.map(r=>r.abstract),['First','Second']);
 const before=total;
 assert.equal((await fetchAbstract({title:second},config)).abstract,'Second');
 assert.equal(total,before);
 const wrong=await fetchAbstract({title},{...config,parent:{...parent,title:'Something else'}});
 assert.equal(wrong.status,'not_found');
});
test('partial titles require author and year evidence',async()=>{
 const work={title:'Learning useful representations of chemical molecules today',authors:'Jane Doe',year:2024,abstract:'Matched'};
 const config=options(()=>null,{lookupWorks:async()=>[work]});
 assert.equal((await fetchAbstract({title,authors:'John Smith',year:2024},config)).abstract,'');
 assert.equal((await fetchAbstract({title,authors:'Jane Doe',year:2024},config)).abstract,'Matched');
});
test('timeouts, throttling, service errors and missing identifiers remain distinguishable',async()=>{
 for(const [message,status] of [['HTTP 429','rate_limited'],['HTTP 503','temporary'],['HTTP 404','not_found']]){
  const result=await fetchAbstract({title},options(()=>{throw Error(message)}));
  assert.equal(result.status,status);
 }
 const timeout=await fetchAbstract({title},options(()=>null,{timeoutMs:10,lookupWorks:()=>new Promise(()=>{})}));
 assert.equal(timeout.status,'timeout');
 assert.equal((await fetchAbstract({url:'https://example.com/unknown'},options(()=>null))).status,'insufficient_metadata');
});
test('untitled DOI citations keep separate cache slots and successful results survive a restart',async()=>{
 const a={url:'https://doi.org/10.1234/a'},b={url:'https://doi.org/10.1234/b'};
 assert.notEqual(abstractKey(a),abstractKey(b));
 assert.notEqual(referenceKey(a),referenceKey(b));
 const parents={x:{id:'x',references:[a,b]},y:{id:'y',references:[a]}};
 const library={get:id=>parents[id],list:()=>Object.values(parents),save:p=>{parents[p.id]=p}};
 let calls=0;
 const service=()=>new CitationDownloads({library,abstractResolver:async r=>{calls++;return {abstract:r.url}}});
 const downloads=service();
 assert.equal((await downloads.details('x',0)).abstract,a.url);
 assert.equal((await downloads.details('x',1)).abstract,b.url);
 assert.equal((await service().details('y',0)).abstract,a.url);
 assert.equal(calls,2);
});

test('older OpenReview notes use scalar fields and a missing v2 record falls back to v1',async()=>{
 const r=await fetchAbstract({title,url:'https://openreview.net/pdf/abc'},options(url=>{
  if(url.includes('api2.openreview.net'))throw Error('HTTP 404');
  if(url.includes('api.openreview.net'))return {notes:[{id:'abc',content:{title,abstract:'Older abstract'}}]};
 }));
 assert.equal(r.abstract,'Older abstract');
});
test('OpenReview verification challenges leave alternate title lookups available',async()=>{
 const r=await fetchAbstract({title,url:'https://openreview.net/forum?id=xyz'},options(url=>{
  if(url.includes('openreview.net'))throw Error('HTTP 403');
  if(url.includes('openalex'))return {results:[{title,abstract_inverted_index:{Found:[0]}}]};
 }));
 assert.equal(r.provider,'OpenAlex');
});
test('PubMed recovers an untitled DOI when Europe PMC is down and merges structured abstracts',async()=>{
 const r=await fetchAbstract({doi},options(url=>{
  if(url.includes('europepmc'))throw Error('HTTP 503');
  if(url.includes('esearch.fcgi'))return {esearchresult:{idlist:['123']}};
  if(url.includes('efetch.fcgi'))return `<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>123</PMID>
  <Article><ArticleTitle>${title}</ArticleTitle><Abstract><AbstractText>One</AbstractText><AbstractText>Two</AbstractText></Abstract></Article>
  </MedlineCitation><PubmedData><ArticleIdList><ArticleId IdType="doi">${doi}</ArticleId></ArticleIdList></PubmedData></PubmedArticle></PubmedArticleSet>`;
 }));
 assert.equal(r.provider,'PubMed');
 assert.equal(r.abstract,'One Two');
 assert.equal(r.source,'https://pubmed.ncbi.nlm.nih.gov/123/');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationCandidate,resolveVenue} from '../desktop/venues.mjs';
const paper={title:'Learning robot skills with demonstrations',authors:'Jane Smith, John Doe',year:'2025'};
test('venue matching requires title and author evidence and excludes preprint repositories',()=>{
 const candidate={...paper,venue:'Conference on Robot Learning'};
 assert.equal(publicationCandidate(paper,[candidate]),candidate);
 assert.equal(publicationCandidate(paper,[{...candidate,authors:'Alan Turing'}]),undefined);
 assert.equal(publicationCandidate(paper,[{...candidate,title:'Another paper'}]),undefined);
 assert.equal(publicationCandidate(paper,[{...candidate,venue:'arXiv'}]),undefined);
});
test('arxiv conference submission remains submitted, not published',async()=>{
 const fetcher=async url=>({bytes:Buffer.from(url.includes('arxiv.org/abs')?`<meta name="citation_title" content="${paper.title}"><meta name="citation_author" content="Jane Smith"><td class="comments">Submitted to CoRL 2026</td>`:JSON.stringify(url.includes('crossref')?{message:{items:[]}}:{data:[]}))});
 const result=await resolveVenue({...paper,sourceURL:'https://arxiv.org/abs/2501.12345'},{fetcher});
 assert.equal(result.venue,'CoRL 2026');assert.equal(result.publicationState,'submitted');assert.ok(result.venueSource.includes('arxiv.org'));
});

import {VenueQueue} from '../desktop/venues.mjs';
import {mergePublication,preprintInfo} from '../lib/publication.mjs';
import {matchesPaper} from '../lib/paper-search.mjs';
const article={type:'journal-article',title:[paper.title],author:[{given:'Jane',family:'Smith'},{given:'John',family:'Doe'}],
 published:{'date-parts':[[2026]]},'container-title':['Robotics Journal'],DOI:'10.1234/robot',volume:'12',issue:'3',page:'23-30'};
const registry=items=>async url=>({bytes:Buffer.from(JSON.stringify(url.includes('crossref')?{message:{items}}:{data:[]}))});
test('a renamed arXiv PDF retains its version and gets a separate published record automatically',async()=>{
 let row={...paper,id:'1',filename:'robot.pdf',originalFilename:'2501.12345v2.pdf',extractionStatus:'complete'};
 const library={list:()=>[row],get:()=>row,setting:()=>undefined,save:value=>{row=value}};
 let calls=0;
 const queue=new VenueQueue(library,()=>{},p=>{calls++;return resolveVenue(p,{fetcher:registry([article])})});
 try{await queue.kick();await queue.kick();}finally{queue.close();}
 assert.equal(calls,1);
 assert.equal(row.preprint.url,'https://arxiv.org/abs/2501.12345v2');
 assert.equal(row.year,'2025');assert.equal(row.doi,undefined);
 assert.equal(row.publication.year,2026);assert.equal(row.publication.pages,'23-30');
 assert.equal(row.publishedDoi,article.DOI);
 assert.equal(matchesPaper(row,'Robotics 2026'),true);
 const late=mergePublication(row,{venue:'Old venue',publicationState:'submitted',github:'https://github.com/a/b'});
 assert.equal(late.venue,'Robotics Journal');assert.equal(late.publicationState,'published');assert.ok(late.github);
});
test('preprint DOI does not prevent a title search or become the published DOI',async()=>{
 const input={...paper,doi:'10.1101/2025.01.01.123456',preprintServer:'bioRxiv'};
 const result=await resolveVenue(input,{fetcher:registry([{...article,type:'posted-content',DOI:input.doi},article])});
 assert.match(result.venueSource,/query.title/);assert.equal(result.publishedDoi,article.DOI);
 assert.equal(preprintInfo(input).id,input.doi);
 assert.equal(preprintInfo({...paper,doi:'10.1234/2025.12345'}),null);
});
test('an unrelated author, preprint or incomplete registry entry cannot establish publication',async()=>{
 const result=await resolveVenue(paper,{fetcher:registry([{...article,author:[{family:'Jones'}]},{...article,type:'posted-content'},{...article,published:null}])});
 assert.equal(result.publication,undefined);assert.equal(result.publishedDoi,undefined);
});
test('ambiguous journal and conference matches leave the published DOI unresolved',async()=>{
 const conference={...article,type:'proceedings-article',DOI:'10.1234/conf'};
 const result=await resolveVenue({...paper,preprintServer:'arXiv'},{fetcher:registry([article,conference])});
 assert.equal(result.publication,undefined);assert.equal(result.publishedDoi,undefined);
});

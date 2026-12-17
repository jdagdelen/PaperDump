import {test} from 'node:test';
import assert from 'node:assert/strict';
import {referencesForMarker} from '../lib/citations.mjs';
import {CitationDownloads,chooseMatch,resolveCitation} from '../desktop/citation-download.mjs';
test('maps individual and grouped in-text citation markers to saved references',()=>{
 const references=[1,2,3,4].map(n=>({label:`[${n}]`,title:`Paper ${n}`}));
 assert.deepEqual(referencesForMarker('2',references),[references[1]]);
 assert.deepEqual(referencesForMarker('[1, 3–4]',references),[references[0],references[2],references[3]]);
 assert.deepEqual(referencesForMarker('section 2',references),[]);
 assert.deepEqual(referencesForMarker('[4–1]',references),[]);
});
test('citation details use offline cached or already imported abstracts',async()=>{
 const parent={references:[{label:'1',title:'An exact paper title'}],citationDetails:{'1':{abstract:'Saved abstract'}}};
 const full={id:'local',title:'An exact paper title',abstract:'Local abstract'};
 const library={get:id=>id==='parent'?parent:full,list:()=>[full]};
 const service=new CitationDownloads({library});
 assert.equal((await service.details('parent',0)).abstract,'Saved abstract');
 delete parent.citationDetails;
 assert.equal((await service.details('parent',0)).abstract,'Local abstract');
 assert.throws(()=>service.reference('parent',5),/not found/);
});
test('resolving a direct arxiv citation verifies PDF bytes and skips metadata search',async()=>{
 let requested;
 const result=await resolveCitation({title:'Example',url:'https://arxiv.org/abs/2606.16208'},{fetcher:async url=>{requested=url;return {bytes:Buffer.from('%PDF-1.7\n'),url,type:'application/pdf'}},lookupWorks:()=>{throw new Error('unnecessary lookup')}});
 assert.equal(requested,'https://arxiv.org/pdf/2606.16208');
 assert.equal(result.download.bytes.subarray(0,5).toString(),'%PDF-');
 assert.equal(chooseMatch({title:'Influence functions for robot data'},[{title:'Unrelated neuroscience study'}]),null);
});

test('abstract lookup does not wait for a stalled Crossref request and aborts remaining requests',async()=>{
 const {fetchAbstract}=await import('../desktop/abstracts.mjs');let signal;
 const result=await fetchAbstract({title:'A robot learning paper'},{timeoutMs:1000,lookupWorks:()=>new Promise(()=>{}),fetcher:async(url,max,options)=>{signal=options.signal;if(url.includes('semanticscholar'))return {bytes:Buffer.from(JSON.stringify({data:[{title:'A robot learning paper',abstract:'Verified abstract',url:'https://example.com/paper'}]}))};return new Promise(()=>{});}});
 assert.equal(result.abstract,'Verified abstract');assert.equal(signal.aborted,true);
});
test('empty or wrong-title responses cannot win the abstract race; lookup has a total deadline',async()=>{
 const {fetchAbstract}=await import('../desktop/abstracts.mjs');
 const result=await fetchAbstract({title:'A robot learning paper'},{timeoutMs:20,lookupWorks:async()=>[{title:'A robot learning paper',abstract:''}],fetcher:async url=>url.includes('semanticscholar')?{bytes:Buffer.from(JSON.stringify({data:[{title:'An unrelated paper',abstract:'Wrong abstract'}]}))}:new Promise(()=>{})});
 assert.equal(result.abstract,'');
});
test('repeated citations across papers share abstract lookup and saved results',async()=>{
 const parents={a:{references:[{label:'1',title:'Shared title'}]},b:{references:[{label:'2',title:'Shared title'}]}};let calls=0;
 const service=new CitationDownloads({library:{get:id=>parents[id],list:()=>[],save:()=>{}},abstractResolver:async()=>{calls++;return {abstract:'Cached shared abstract'}}});
 const values=await Promise.all([service.details('a',0),service.details('b',0)]);
 assert.equal(calls,1);assert.equal(values[1].abstract,'Cached shared abstract');
 await service.details('a',0);assert.equal(calls,1);
});

test('every repeated citation occurrence keeps a separate position including split text spans',async()=>{
 const {citationOccurrences}=await import('../lib/citations.mjs');
 const references=[{label:'7',title:'Repeated paper'},{label:'9',title:'Another paper'}];
 const text=['First [','7',']. Again [7]. Group [7,','9',']. Later [7].'].join('');
 const occurrences=citationOccurrences(text,references);
 assert.equal(occurrences.length,4);
 assert.equal(new Set(occurrences.map(o=>o.start)).size,4);
 assert.deepEqual(occurrences.map(o=>o.references.map(r=>r.label)),[['7'],['7'],['7','9'],['7']]);
 assert.deepEqual(occurrences.map(o=>text.slice(o.start,o.end)),['[7]','[7]','[7,9]','[7]']);
});

test('each number in an ATHENA-style citation group gets its own target',async()=>{
 const {citationNumberOccurrences}=await import('../lib/citations.mjs');
 const refs=[5,10,11].map(n=>({label:String(n),title:`Paper ${n}`}));const text='performance [5, 10, 11].';
 const targets=citationNumberOccurrences(text,refs);
 assert.deepEqual(targets.map(t=>text.slice(t.start,t.end)),['5','10','11']);
 assert.deepEqual(targets.map(t=>t.references[0].label),['5','10','11']);
 assert.deepEqual(referencesForMarker('10,',refs),[refs[1]]);
});

test('raised journal citations work without links, excluding subscripts, page numbers and powers',async()=>{
 const {superscriptCitations}=await import('../lib/citations.mjs');
 const refs=Array.from({length:55},(_,i)=>({label:String(i+1)}));
 const run=(str,x,y,height,width)=>({str,transform:[height,0,0,height,x,y],height,width});
 const matches=(before,number,y=104)=>superscriptCitations([run(before,30,100,9,60),run(number,90,y,6,10)],refs).flatMap(m=>m.references.map(r=>r.label));
 assert.deepEqual(matches('synthesis.','1–4 '),['1','2','3','4']);
 assert.deepEqual(matches('databases','4,18'),['4','18']);
 assert.deepEqual(matches('selectivity.','40'),['40']);
 assert.deepEqual(matches('CO','2',98),[]);
 assert.deepEqual(matches('R','2'),[]);
 assert.deepEqual(matches('page','2',100),[]);
 assert.deepEqual(matches('not cited.','84'),[]);
});

test('raised citation hit boxes cover the glyphs with the installed PDF.js viewport at multiple zooms and rotations',async()=>{
 const {PDFDocument}=await import('pdf-lib');
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const {superscriptBounds}=await import('../lib/citations.mjs');
 const pdf=await PDFDocument.create();
 pdf.addPage([600,800]);
 const loading=getDocument({data:await pdf.save(),verbosity:0});const doc=await loading.promise;
 try{
  const page=await doc.getPage(1);
  for(const rotation of [0,90,180,270])for(const scale of [1,1.8]){
   const viewport=page.getViewport({scale,rotation});
   const mark={x:112,y:100,width:12,height:6};
   const box=superscriptBounds(viewport,mark);
   const [x,y]=viewport.convertToViewportPoint(118,102);
   assert.ok(box.left<x&&box.left+box.width>x&&box.top<y&&box.top+box.height>y);
  }
 }finally{await loading.destroy();}
});

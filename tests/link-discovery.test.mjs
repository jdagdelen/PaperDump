import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverLinks,verifiedLinks} from '../desktop/link-discovery.mjs';
import {embeddedLinks} from '../desktop/openai-extract.mjs';
import {PDFDocument,PDFName,PDFString} from 'pdf-lib';
const project='https://example.org/paper/';
const result={paperSource:{url:project,source:project,evidence:'Paper by Authors'},project:{url:project,source:project,evidence:'Official project website for Paper'},github:{url:'https://github.com/authors/paper',source:project,evidence:'Code'},notes:''};
const response={status:'completed',output:[{type:'web_search_call',action:{type:'search',sources:[{url:project}]}},{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]};
test('ChatGPT search is required and receives title, authors and hidden PDF hyperlink destinations',async()=>{
 const patch=await discoverLinks({paper:{title:'Paper',authors:'Authors'},links:[{page:1,url:project}],auth:{model:async()=> 'gpt-6-astra',accessToken:async()=> 'test'},fetcher:async(url,options)=>{
  const body=JSON.parse(options.body);assert.equal(body.tools[0].type,'web_search');assert.equal(body.tool_choice,'required');assert.equal(body.store,false);assert.ok(body.text.format.schema.required.includes('paperSource'));assert.match(body.instructions,/paper landing page/);assert.ok(body.include.includes('web_search_call.action.sources'));assert.equal(JSON.parse(body.input[0].content[0].text).pdfLinks[0].url,project);
  return new Response(`data: ${JSON.stringify({type:'response.completed',response})}\n\n`);
 }});
 assert.equal(patch.sourceURL,project);assert.equal(patch.github,'https://github.com/authors/paper');assert.equal(patch.project,project);assert.equal(patch.linkEvidence.length,3);
});
test('discovery rejects unsupported links and answers without actual web search',()=>{
 assert.throws(()=>verifiedLinks(result,{output:[]}),/required web search/);
 assert.throws(()=>verifiedLinks({...result,paperSource:{...result.paperSource,source:'https://madeup.org'}},response),/unverified/);
 assert.throws(()=>verifiedLinks({...result,github:{...result.github,source:'https://madeup.org'}},response),/unverified/);
 assert.throws(()=>verifiedLinks({...result,github:{...result.github,url:'https://github.com/authors'}},response),/repository/);
 assert.throws(()=>verifiedLinks({...result,project:{...result.project,url:'javascript:alert(1)'}},response),/unverified/);
});
test('missing verified links remain empty rather than fabricated',()=>{
 const empty={url:'',source:'',evidence:''};const patch=verifiedLinks({paperSource:empty,project:empty,github:empty,notes:'No official links found'},response);
 assert.equal(patch.sourceURL,undefined);assert.equal(patch.project,undefined);assert.equal(patch.github,undefined);
});
test('project-page acceptance is saved with evidence, independently of preprint BibTeX',()=>{
 const publication={venue:'Conference on Robot Learning (CoRL) 2025',state:'accepted',source:project,evidence:'Accepted to Conference on Robot Learning (CoRL) 2025'};
 const patch=verifiedLinks({...result,publication},response);
 assert.equal(patch.venue,publication.venue);
 assert.equal(patch.publicationState,'accepted');
 assert.equal(patch.venueSource,project);
 assert.equal(patch.venueEvidence,publication.evidence);
 for(const invalid of [{source:'https://unconsulted.org'},{state:'published-ish'},{evidence:''},{venue:'arXiv'}]){
  assert.throws(()=>verifiedLinks({...result,publication:{...publication,...invalid}},response),/unverified venue/);
 }
 assert.equal(verifiedLinks({...result,publication:{venue:'',state:'',source:'',evidence:''}},response).venue,undefined);
});
test('repeated embedded links retain first-page occurrence for metadata extraction',async()=>{
 const doc=await PDFDocument.create();
 for(let i=0;i<2;i++){const page=doc.addPage();page.node.set(PDFName.of('Annots'),doc.context.obj([{Subtype:'Link',A:{S:'URI',URI:PDFString.of(project)}}]));}
 assert.deepEqual(await embeddedLinks(doc),[{page:1,url:project}]);
});

test('search provenance is retained when tool results arrive only in stream events',async()=>{
 const tool={...response.output[0],id:'search1'};
 const completed={status:'completed',output:[response.output[1]]};
 const events=[{type:'response.output_item.done',item:tool,output_index:0},{type:'response.completed',response:completed}];
 const patch=await discoverLinks({paper:{title:'Paper'},auth:{model:async()=> 'gpt-6-astra',accessToken:async()=> 'test'},fetcher:async()=>new Response(events.map(e=>`data: ${JSON.stringify(e)}\n\n`).join(''))});
 assert.equal(patch.github,'https://github.com/authors/paper');
});

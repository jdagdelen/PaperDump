import test from 'node:test';import assert from 'node:assert/strict';
import {safeFilename} from '../desktop/library.mjs';import {suggestFilename} from '../desktop/filename-queue.mjs';
test('filenames strip path separators, control characters and reserved names',()=>{
 assert.equal(safeFilename('../../CUPID: Data\u0000 Curation.pdf'),'CUPID Data Curation.pdf');assert.equal(safeFilename('CON.pdf'),'Paper - CON.pdf');assert.ok(Buffer.byteLength(safeFilename('文'.repeat(300)))<=184);assert.throws(()=>safeFilename('...'));
});
test('filename suggestion comes from ChatGPT with title and authors',async()=>{
 const filename=await suggestFilename({title:'ATHENA',authors:'Tao Xu'}, {model:async()=> 'gpt-6-astra',accessToken:async()=> 'test'}, {fetcher:async(url,options)=>{const request=JSON.parse(options.body);assert.equal(JSON.parse(request.input[0].content[0].text).title,'ATHENA');assert.equal(request.text.format.name,'paper_filename');return new Response('data: '+JSON.stringify({type:'response.completed',response:{status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({filename:'ATHENA - Robot Data Curation.pdf'})}]}]}})+'\n\n');}});
 assert.equal(filename,'ATHENA - Robot Data Curation.pdf');
});

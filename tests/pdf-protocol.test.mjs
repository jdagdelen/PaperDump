import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {servePDF} from '../desktop/pdf-protocol.mjs';
test('local PDF streaming supports byte ranges and rejects invalid requests',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pdf-stream-'));try{
 const filename=path.join(dir,'test.pdf');await fs.writeFile(filename,'%PDF-1.7\n0123456789');const library={file:()=>filename};const url='paperdump://library/'+ 'a'.repeat(64)+'/document.pdf';
 const whole=await servePDF(new Request(url),library);assert.equal(await whole.text(),'%PDF-1.7\n0123456789');
 const partial=await servePDF(new Request(url,{headers:{range:'bytes=0-4'}}),library);assert.equal(partial.status,206);assert.equal(await partial.text(),'%PDF-');assert.equal(partial.headers.get('content-range'),'bytes 0-4/19');
 assert.equal((await servePDF(new Request(url,{headers:{range:'bytes=999-'}}),library)).status,416);
 assert.equal((await servePDF(new Request('paperdump://library/../../secret'),library)).status,404);
 assert.equal((await servePDF(new Request(url,{headers:{origin:'https://example.com'}}),library)).status,403);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

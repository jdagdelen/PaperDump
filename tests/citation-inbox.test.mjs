import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Library} from '../desktop/library.mjs';
import {CitationDownloads} from '../desktop/citation-download.mjs';
test('only newly citation-imported PDFs enter Inbox; duplicates preserve their origin',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'paperdump-inbox-'));let library=new Library(root);
 try{
  const input=path.join(root,'manual.pdf');await fs.writeFile(input,'%PDF-1.7\nmanual');
  const parent=await library.importFile(input,async()=>({title:'Parent',references:[{label:'1',title:'Citation paper',url:'https://example.org/paper.pdf'},{label:'2',title:'Parent'}]}));
  const queued=[];
  const service=new CitationDownloads({library,queue:{enqueue:id=>queued.push(id)},resolver:async()=>({download:{url:'https://example.org/paper.pdf',bytes:Buffer.from('%PDF-1.7\ncitation')},metadata:{title:'Citation paper'}})});
  const result=await service.download(parent.id,0);
  assert.equal(library.get(parent.id).importOrigin,'file');
  assert.equal(library.get(result.id).importOrigin,'citation');
  assert.equal(library.get(result.id).importedFromPaperId,parent.id);
  assert.deepEqual(queued,[result.id]);
  assert.equal((await service.download(parent.id,0)).duplicate,true);
  assert.equal((await service.download(parent.id,1)).duplicate,true);
  assert.equal(library.get(parent.id).importOrigin,'file');
  library.close();library=new Library(root);
  assert.equal(library.list().filter(p=>p.importOrigin==='citation').length,1);
  // Old citation downloads had a source URL and an incoming citation link.
  const legacy=library.get(result.id);delete legacy.importOrigin;library.save(legacy);
  library.setting('citationOriginsMigrated',false);library.close();library=new Library(root);
  assert.equal(library.get(result.id).importOrigin,'citation');
  assert.equal(library.get(parent.id).importOrigin,'file');
 }finally{library.close();await fs.rm(root,{recursive:true,force:true});}
});

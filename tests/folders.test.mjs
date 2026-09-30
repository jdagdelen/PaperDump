import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Library} from '../desktop/library.mjs';
test('folders persist, reject duplicates, and preserve membership through extraction updates',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'paperdump-folders-'));let library=new Library(root);
 try{
  const input=path.join(root,'test.pdf');await fs.writeFile(input,'%PDF-1.7\nfolder test');
  const paper=await library.importFile(input,async()=>({title:'Test paper'}));
  const file=library.file(paper.id);const bytes=await fs.readFile(file);
  const first=library.saveFolder('Robotics');const second=library.saveFolder('Learning');
  assert.throws(()=>library.saveFolder(' robotics '),/already exists/);
  assert.throws(()=>library.saveFolder(' '),/folder name/);
  assert.throws(()=>library.movePaper(paper.id,'missing'),/not found/);
  library.movePaper(paper.id,first.id);
  library.save({...paper,abstract:'Late extraction result'});
  assert.equal(library.get(paper.id).folderId,first.id);
  assert.equal(library.list()[0].folderId,first.id);
  library.saveFolder('Robot learning',first.id);
  library.close();library=new Library(root);
  assert.equal(library.get(paper.id).folderId,first.id);
  assert.equal(library.folders().find(f=>f.id===first.id).name,'Robot learning');
  library.movePaper(paper.id,second.id);
  library.deleteFolder(first.id);
  assert.equal(library.get(paper.id).folderId,second.id);
  library.movePaper(paper.id,null);assert.equal(library.get(paper.id).folderId,null);
  library.movePaper(paper.id,second.id);library.deleteFolder(second.id);
  assert.equal(library.get(paper.id).folderId,null);
  assert.equal(library.get(paper.id).abstract,'Late extraction result');
  assert.deepEqual(await fs.readFile(file),bytes);
  assert.equal(library.list().length,1);
 }finally{library.close();await fs.rm(root,{recursive:true,force:true});}
});

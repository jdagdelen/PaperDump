import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Library} from '../desktop/library.mjs';
test('repeat library snapshots keep search text current across metadata and text updates',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'paperdump-list-'));
 const library=new Library(root);
 try{
  const p={id:'c'.repeat(64),title:'Initial',text:'Phase diagram',created:1};
  library.save(p);
  assert.equal(library.list()[0].searchText,'phase diagram');
  library.save({...p,title:'Renamed'});
  assert.equal(library.list()[0].title,'Renamed');
  library.save({...p,text:'New abstract'});
  assert.equal(library.list()[0].searchText,'new abstract');
 }finally{library.close();await fs.rm(root,{recursive:true,force:true});}
});

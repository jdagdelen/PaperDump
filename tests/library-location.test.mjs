import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {scheduleLibraryLocation,resolveLibraryLocation} from '../desktop/library-location.mjs';
test('location change verifies the transfer, persists new path, and removes the original library',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'paperdump-move-'));try{
 const from=path.join(root,'library'),to=path.join(root,'chosen');await fs.mkdir(path.join(from,'papers'),{recursive:true});await fs.mkdir(to);await fs.writeFile(path.join(from,'library.sqlite'),'database');await fs.writeFile(path.join(from,'papers','CUPID.pdf'),'pdf bytes');
 await scheduleLibraryLocation(root,from,to);assert.equal((await resolveLibraryLocation(root)).root,await fs.realpath(to));assert.equal(await fs.readFile(path.join(to,'papers','CUPID.pdf'),'utf8'),'pdf bytes');await assert.rejects(fs.stat(from),{code:'ENOENT'});assert.equal((await resolveLibraryLocation(root)).root,await fs.realpath(to));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('location changes reject occupied and nested destinations',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'paperdump-move-'));try{const from=path.join(root,'library'),to=path.join(root,'chosen');await fs.mkdir(path.join(from,'nested'),{recursive:true});await fs.mkdir(to);await fs.writeFile(path.join(to,'keep'),'untouched');await assert.rejects(scheduleLibraryLocation(root,from,to),/empty/);await assert.rejects(scheduleLibraryLocation(root,from,path.join(from,'nested')),/outside/);assert.equal(await fs.readFile(path.join(to,'keep'),'utf8'),'untouched');}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('a destination changed before restart falls back to the original library',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'paperdump-move-'));try{const from=path.join(root,'library'),to=path.join(root,'chosen');await fs.mkdir(from);await fs.mkdir(to);await scheduleLibraryLocation(root,from,to);await fs.writeFile(path.join(to,'keep'),'untouched');const result=await resolveLibraryLocation(root);assert.equal(result.root,await fs.realpath(from));assert.match(result.error,/original library is intact/);assert.equal(await fs.readFile(path.join(to,'keep'),'utf8'),'untouched');}finally{await fs.rm(root,{recursive:true,force:true});}
});

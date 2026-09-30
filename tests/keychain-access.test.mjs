import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {keychainAccess} from '../desktop/keychain-access.mjs';

test('Keychain explanation precedes access; declining preserves credentials and permits retry',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'paperdump-keychain-'));
 t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 await fs.writeFile(path.join(directory,'accounts.enc'),'encrypted placeholder');
 const executable=path.join(directory,'PaperDump.app/Contents/MacOS/Electron');
 const signature=path.join(directory,'PaperDump.app/Contents/_CodeSignature/CodeResources');
 await fs.mkdir(path.dirname(signature),{recursive:true});
 await fs.writeFile(signature,'signature one');
 let allow=false;const events=[];
 const options={directory,executable,platform:'darwin',initialize:async()=>events.push('access'),prompt:async()=>{events.push('explain');return allow;}};
 const unlock=keychainAccess(options);
 assert.equal(await unlock(),false);
 assert.deepEqual(events,['explain']);
 assert.equal(await fs.readFile(path.join(directory,'accounts.enc'),'utf8'),'encrypted placeholder');
 allow=true;
 assert.equal(await unlock({interactive:true}),true);
 assert.deepEqual(events,['explain','explain','access']);
 events.length=0;
 await keychainAccess(options)();
 assert.deepEqual(events,['access']);
 events.length=0;
 await fs.writeFile(signature,'signature two');
 await keychainAccess(options)();
 assert.deepEqual(events,['explain','access']);
});

test('first launch without a saved login does not access Keychain until connecting',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'paperdump-keychain-'));
 t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const events=[];
 const unlock=keychainAccess({directory,executable:'/test/PaperDump',platform:'darwin',initialize:async()=>events.push('access'),prompt:async saved=>{assert.equal(saved,false);events.push('explain');return true;}});
 assert.equal(await unlock(),false);
 assert.deepEqual(events,[]);
 await unlock({interactive:true});
 assert.deepEqual(events,['explain','access']);
});

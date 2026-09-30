import {cp, mkdir, readFile, writeFile, rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync, spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
let executable=require('electron');

// The Dock reads the bundle identity, not Electron's app.setName(). Keep a
// branded development bundle without modifying the installed Electron runtime.
if(process.platform==='darwin'){
  const cache=path.join(root,'node_modules/.cache/paperdump');
  const bundle=path.join(cache,'PaperDump.app');
  const icon=path.join(root,'desktop/assets/icon.icns');
  const fingerprint=createHash('sha256')
    .update(await readFile(fileURLToPath(import.meta.url)))
    .update(require('electron/package.json').version)
    .update(await readFile(icon)).digest('hex');
  const stamp=path.join(cache,'identity');
  if(await readFile(stamp,'utf8').catch(()=>'')!==fingerprint){
    await mkdir(cache,{recursive:true});
    await rm(bundle,{recursive:true,force:true});
    await cp(path.resolve(executable,'../../..'),bundle,{recursive:true,verbatimSymlinks:true});
    const plist=path.join(bundle,'Contents/Info.plist');
    for(const [key,value] of Object.entries({CFBundleName:'PaperDump',CFBundleDisplayName:'PaperDump',CFBundleIdentifier:'app.paperdump.desktop.dev',CFBundleIconFile:'paperdump.icns'})){
      execFileSync('/usr/libexec/PlistBuddy',['-c',`Set :${key} ${value}`,plist]);
    }
    await cp(icon,path.join(bundle,'Contents/Resources/paperdump.icns'));
    execFileSync('/usr/bin/codesign',['--force','--sign','-',bundle],{stdio:'inherit'});
    await writeFile(stamp,fingerprint);
  }
  executable=path.join(bundle,'Contents/MacOS/Electron');
}

const child=spawn(executable,[root,...process.argv.slice(2)],{stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('error',error=>{console.error(error);process.exitCode=1;});
child.on('exit',(code,signal)=>{process.exitCode=code??(signal==='SIGINT'?130:1);});

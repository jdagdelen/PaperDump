import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

export function keychainAccess({directory,executable,platform=process.platform,initialize,prompt}){
 let ready=false,pending;
 const marker=path.join(directory,'keychain-access.json');
 return async function unlock({interactive=false}={}){
  if(ready)return true;
  if(pending)return pending;
  pending=(async()=>{
   const saved=await fs.access(path.join(directory,'accounts.enc')).then(()=>true,()=>false);
   if(!saved&&!interactive)return false;
   // A different bundle/signature can make macOS request Keychain access again.
   const signature=await fs.readFile(path.resolve(executable,'../../_CodeSignature/CodeResources')).catch(()=>Buffer.alloc(0));
   const identity=createHash('sha256').update(executable).update(signature).digest('hex');
   const previous=await fs.readFile(marker,'utf8').catch(()=>'');
   if(platform==='darwin'&&previous!==identity){
    if(!await prompt(saved))return false;
   }
   await initialize();
   ready=true;
   await fs.mkdir(directory,{recursive:true,mode:0o700});
   await fs.writeFile(marker,identity,{mode:0o600});
   return true;
  })();
  try{return await pending;}finally{pending=undefined;}
 };
}

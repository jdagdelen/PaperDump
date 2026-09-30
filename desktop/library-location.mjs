import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const configPath=userData=>path.join(userData,'library-location.json');
async function writeConfig(userData,value){const temp=configPath(userData)+'.'+randomUUID()+'.tmp';await fs.writeFile(temp,JSON.stringify(value),{mode:0o600});await fs.rename(temp,configPath(userData));}
export async function validateDestination(source,destination){
 const from=await fs.realpath(source),to=await fs.realpath(destination);
 if(from===to||to.startsWith(from+path.sep)||from.startsWith(to+path.sep))throw new Error('Choose a folder outside the current library.');
 if(!(await fs.stat(to)).isDirectory()||(await fs.readdir(to)).length)throw new Error('Choose an empty folder for the library.');
 return {from,to};
}
export async function scheduleLibraryLocation(userData,source,destination){const pending=await validateDestination(source,destination);await writeConfig(userData,{path:pending.from,pending});return pending.to;}
async function digest(file){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');}
async function verifyCopy(source,destination){
 for(const entry of await fs.readdir(source,{withFileTypes:true})){
  const from=path.join(source,entry.name),to=path.join(destination,entry.name);
  if(entry.isDirectory())await verifyCopy(from,to);
  else if(entry.isFile()){if(await digest(from)!==await digest(to))throw new Error('Library copy verification failed.');}
  else throw new Error('Library contains an unsupported symbolic link.');
 }
}
export async function resolveLibraryLocation(userData){
 let config;try{config=JSON.parse(await fs.readFile(configPath(userData),'utf8'));}catch(error){if(error.code==='ENOENT')return {root:path.join(userData,'library')};throw error;}
 if(!config.path||!path.isAbsolute(config.path))throw new Error('Invalid library location.');
 if(config.pending){
  let movedTo;
  try{
   const {from,to}=await validateDestination(config.pending.from,config.pending.to);
   for(const name of await fs.readdir(from))await fs.cp(path.join(from,name),path.join(to,name),{recursive:true,force:false,errorOnExist:true});
   await verifyCopy(from,to);
   await writeConfig(userData,{path:to});
   movedTo=to;
   await fs.rm(from,{recursive:true});
   return {root:to};
  }catch(error){if(movedTo)return {root:movedTo,error:`The library now uses ${movedTo}, but the old folder could not be fully removed: ${error.message}`};await writeConfig(userData,{path:config.path});return {root:config.path,error:`Library location was not changed: ${error.message} Your original library is intact.`};}
 }
 await fs.access(path.join(config.path,'library.sqlite'));
 return {root:config.path};
}

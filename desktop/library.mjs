import {searchWords} from '../lib/paper-search.mjs';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs/promises';
import {mkdirSync,existsSync,linkSync,unlinkSync,rmdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export function validateId(id){if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))throw new Error('Invalid paper ID.');return id;}
export function parseReferences(text){const match=[...text.matchAll(/(?:^|\n)\s*(?:references|bibliography)\s*\n/ig)].pop();if(!match)return [];const tail=text.slice(match.index+match[0].length);return [...tail.matchAll(/(?:^|\n)\s*(?:\[(\d+)\]|(\d+)\.)\s+([\s\S]*?)(?=\n\s*(?:\[\d+\]|\d+\.)\s|$)/g)].slice(0,500).map(m=>({label:m[1]||m[2],title:m[3].replace(/\s+/g,' ').trim(),doi:m[3].match(/10\.\d{4,9}\/[^\s]+/)?.[0]?.replace(/[.,;]+$/,'')}));}
export function safeFilename(value,maxBytes=180){
 let name=String(value||'').normalize('NFC').replace(/\.pdf$/i,'').replace(/[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'');
 while(Buffer.byteLength(name,'utf8')>maxBytes)name=Array.from(name).slice(0,-1).join('');
 if(!name)throw new Error('A descriptive PDF filename is required.');
 if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name='Paper - '+name;
 return name.trimEnd()+'.pdf';
}
export class Library{
 constructor(root){this.root=root;mkdirSync(path.join(root,'papers'),{recursive:true});this.db=new DatabaseSync(path.join(root,'library.sqlite'));this.db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS papers(id TEXT PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY,name TEXT NOT NULL,name_key TEXT UNIQUE NOT NULL); CREATE TABLE IF NOT EXISTS paper_folders(paper_id TEXT PRIMARY KEY,folder_id TEXT NOT NULL);');this.backfillCitationOrigins();}
 directory(id){return path.join(this.root,'papers',validateId(id));}
 file(id){
  validateId(id);const row=this.db.prepare('SELECT data FROM papers WHERE id=?').get(id);const p=row&&JSON.parse(row.data);
  return this.paperPath(id,p);
 }
 paperPath(id,p){
  if(p?.storedFilename){if(safeFilename(p.storedFilename,220)!==p.storedFilename)throw new Error('Invalid stored filename.');return path.join(this.root,'papers',p.storedFilename);}
  const pending=path.join(this.root,'.pending',id+'.pdf');return existsSync(pending)?pending:path.join(this.directory(id),'document.pdf');
 }
 finalize(p){
  if(p.storedFilename||!p.suggestedFilename)return {paper:p};
  const source=this.file(p.id);if(!existsSync(source))return {paper:p};
  if(sha256(readFileSync(source))!==p.id)throw new Error('Local PDF checksum failed.');
  const name=safeFilename(p.suggestedFilename),stem=name.slice(0,-4);let filename=name;
  for(let number=2;;number++){
   const target=path.join(this.root,'papers',filename);
   try{linkSync(source,target);break;}catch(error){if(error.code!=='EEXIST')throw error;filename=stem+' ('+number+').pdf';}
  }
  return {paper:{...p,originalFilename:p.originalFilename||p.filename,filename,storedFilename:filename},source};
 }
 get(id){const row=this.db.prepare('SELECT data FROM papers WHERE id=?').get(validateId(id));if(!row)throw new Error('Paper not found.');return {...JSON.parse(row.data),folderId:this.paperFolder(id)};}
 searchCache=new Map();
 list(){
  const rows=this.db.prepare(`SELECT p.data, f.folder_id AS folderId
   FROM papers p LEFT JOIN paper_folders f ON f.paper_id=p.id
  `).all();
  const papers=[];
  for(const {data,folderId} of rows){
   const p=JSON.parse(data);
   if(p.removedAt){this.searchCache.delete(p.id);continue;}
   let cached=this.searchCache.get(p.id);
   if(!cached||cached.text!==p.text){
    cached={text:p.text,searchText:[...new Set(searchWords(p.text))].join(' ')};
    this.searchCache.set(p.id,cached);
   }
   papers.push({...p,folderId,searchText:cached.searchText,text:undefined,references:undefined,
    local:existsSync(this.paperPath(validateId(p.id),p))});
  }
  return papers.sort((a,b)=>b.created-a.created);
 }
 save(p){validateId(p.id);const finalized=this.finalize(p);p=finalized.paper;this.db.prepare('INSERT INTO papers(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(p.id,JSON.stringify(p));if(finalized.source){try{unlinkSync(finalized.source);rmdirSync(path.dirname(finalized.source));}catch{}}return p;}
 backfillCitationOrigins(){
  if(this.setting('citationOriginsMigrated'))return;
  const papers=this.db.prepare('SELECT id,data FROM papers').all().map(row=>JSON.parse(row.data));
  const linked=new Set(papers.flatMap(p=>Object.values(p.citationLinks||{})));
  this.db.exec('BEGIN');try{
   for(const p of papers)if(!p.importOrigin&&p.sourceURL&&linked.has(p.id))this.db.prepare('UPDATE papers SET data=? WHERE id=?').run(JSON.stringify({...p,importOrigin:'citation'}),p.id);
   this.setting('citationOriginsMigrated',true);this.db.exec('COMMIT');
  }catch(error){this.db.exec('ROLLBACK');throw error;}
 }
 paperFolder(id){return this.db.prepare('SELECT folder_id FROM paper_folders WHERE paper_id=?').get(id)?.folder_id||null;}
 folders(){return this.db.prepare('SELECT id,name FROM folders ORDER BY name_key').all();}
 folderName(value){if(typeof value!=='string')throw new Error('Enter a folder name.');const name=value.trim().normalize('NFC');if(!name||name.length>100||/[\x00-\x1f]/.test(name))throw new Error('Use a folder name between 1 and 100 characters.');return name;}
 saveFolder(name,id=null){name=this.folderName(name);if(id&&!this.folders().some(f=>f.id===id))throw new Error('Folder not found.');const key=name.toLocaleLowerCase();if(this.db.prepare('SELECT id FROM folders WHERE name_key=? AND id!=?').get(key,id||''))throw new Error('A folder with that name already exists.');id=id||randomUUID();this.db.prepare('INSERT INTO folders(id,name,name_key) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,name_key=excluded.name_key').run(id,name,key);return {id,name};}
 deleteFolder(id){if(typeof id!=='string'||!this.folders().some(f=>f.id===id))throw new Error('Folder not found.');this.db.exec('BEGIN');try{this.db.prepare('DELETE FROM paper_folders WHERE folder_id=?').run(id);this.db.prepare('DELETE FROM folders WHERE id=?').run(id);this.db.exec('COMMIT');}catch(error){this.db.exec('ROLLBACK');throw error;}}
 movePaper(id,folderId){this.get(id);if(folderId===null){this.db.prepare('DELETE FROM paper_folders WHERE paper_id=?').run(id);}else{if(typeof folderId!=='string'||!this.folders().some(f=>f.id===folderId))throw new Error('Folder not found.');this.db.prepare('INSERT INTO paper_folders(paper_id,folder_id) VALUES(?,?) ON CONFLICT(paper_id) DO UPDATE SET folder_id=excluded.folder_id').run(id,folderId);}return this.get(id);}
 setting(key,value){if(value===undefined){const r=this.db.prepare('SELECT value FROM settings WHERE key=?').get(key);return r?JSON.parse(r.value):undefined;}this.db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));return value;}
 async importFile(source,extract){const stat=await fs.stat(source);if(!stat.isFile()||stat.size>150*1024*1024)throw new Error('Choose a PDF smaller than 150 MB.');const bytes=await fs.readFile(source);if(bytes.subarray(0,5).toString()!=='%PDF-')throw new Error('This file is not a PDF.');const id=sha256(bytes);const existing=this.db.prepare('SELECT data FROM papers WHERE id=?').get(id);if(existing){const dest=this.file(id);if(!existsSync(dest)){await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,bytes,{flag:'wx'});}return {...JSON.parse(existing.data),duplicate:true};}const dir=path.join(this.root,'.pending');await fs.mkdir(dir,{recursive:true});const file=path.join(dir,id+'.pdf');await fs.writeFile(file+'.tmp',bytes);if(sha256(await fs.readFile(file+'.tmp'))!==id)throw new Error('File verification failed.');await fs.rename(file+'.tmp',file);let metadata={};try{metadata=await extract(bytes);}catch(e){metadata={extractionError:String(e.message||e)};}if(!metadata.title)delete metadata.title;const now=Date.now();return this.save({id,title:path.basename(source).replace(/\.pdf$/i,'').replace(/[_]/g,' '),authors:'',institutions:'',year:'',doi:'',abstract:'',text:'',references:[],github:'',project:'',status:'Inbox',starred:false,review:true,filename:path.basename(source),size:bytes.length,created:now,updated:now,hasPdf:true,importOrigin:'file',...metadata});}
 update(id,patch){const p=this.get(id);for(const k of ['title','authors','institutions','year','doi','github','project','status','notes','starred','review','abstract','references'])if(k in patch){const v=patch[k];if(['starred','review'].includes(k)){if(typeof v!=='boolean')throw new Error('Invalid value.');}else if(k==='references'){if(!Array.isArray(v)||v.length>500)throw new Error('Invalid references.');}else if(typeof v!=='string'||v.length>200000)throw new Error('Invalid text.');p[k]=v;}if(!p.title.trim())throw new Error('Title cannot be empty.');if(!['Inbox','Reading','Read'].includes(p.status))throw new Error('Invalid reading status.');for(const k of ['github','project'])if(p[k]){const u=new URL(p[k]);if(u.protocol!=='https:')throw new Error('Links must use HTTPS.');}p.updated=Date.now();return this.save(p);}
 close(){this.db.close();}
}

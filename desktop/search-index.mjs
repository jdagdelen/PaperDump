import {Worker} from 'node:worker_threads';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {matchesPaper} from '../lib/paper-search.mjs';
const VERSION='bge-small-en-v1.5-q8-cls-400-60-v1';
const fingerprint=p=>createHash('sha256').update(JSON.stringify([VERSION,p.title,p.authors,p.institutions,p.abstract])).digest('hex');
export function rankPapers(papers,entries,vector,query){
 return papers.map(p=>{
  const vectors=entries.get(p.id)||[];
  const semantic=Math.max(0,...vectors.map(v=>v.reduce((sum,value,i)=>sum+value*vector[i],0)));
  const exact=matchesPaper(p,query);
  return {id:p.id,score:semantic+(exact?.18:0),semantic,exact};
 }).filter(p=>p.exact||p.semantic>=.65).sort((a,b)=>b.score-a.score).slice(0,100);
}
export class SearchIndex{
 constructor(library,onChange,{offline=false}={}){
  this.offline=offline;
  this.library=library;this.onChange=onChange;this.pending=new Map();this.sequence=0;this.status='';this.retryAt=0;
  library.db.exec('CREATE TABLE IF NOT EXISTS search_embeddings(id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, vectors TEXT NOT NULL)');
  this.timer=setInterval(()=>void this.kick(),30000);this.timer.unref();
 }
 request(message){
  if(this.closed)return Promise.reject(new Error('Search is closed.'));
  if(!this.worker){
   const worker=this.worker=new Worker(new URL('./search-worker.mjs',import.meta.url),{execArgv:[],workerData:{offline:this.offline,cacheDir:path.join(this.library.root,'models')}});
   worker.on('message',message=>{
    if(message.status){this.setStatus(message.status==='ready'?(this.running?'Indexing papers for search':''):message.status);return;}
    const pending=this.pending.get(message.id);if(!pending)return;this.pending.delete(message.id);
    message.error?pending.reject(new Error(message.error)):pending.resolve(message.result);
   });
   const fail=error=>{if(this.worker!==worker)return;this.worker=null;for(const p of this.pending.values())p.reject(error);this.pending.clear();};
   worker.on('error',fail);worker.on('exit',()=>fail(new Error('Search worker stopped.')));
  }
  return new Promise((resolve,reject)=>{const id=++this.sequence;this.pending.set(id,{resolve,reject});this.worker.postMessage({...message,id});});
 }
 setStatus(status){if(this.status===status)return;this.status=status;this.onChange();}
 async kick(){
  if(this.closed||this.running||Date.now()<this.retryAt)return;
  this.running=true;
  try{
   // Re-read after each paper so imports arriving during indexing are included.
   while(!this.closed){
    const row=this.library.list().find(p=>this.library.db.prepare('SELECT fingerprint FROM search_embeddings WHERE id=?').get(p.id)?.fingerprint!==fingerprint(p));
    if(!row)break;
    const paper=this.library.get(row.id),key=fingerprint(paper);
    this.setStatus('Indexing papers for search');
    const {text,vectors}=await this.request({type:'index',paper,file:row.local?this.library.file(row.id):null});
    if(this.closed)break;
    this.library.save({...this.library.get(row.id),text,textIndexed:!!row.local});
    this.library.db.prepare('INSERT INTO search_embeddings VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET fingerprint=excluded.fingerprint,vectors=excluded.vectors').run(row.id,key,JSON.stringify(vectors));
    this.onChange();
   }
   this.setStatus('');
  }catch(error){this.retryAt=Date.now()+60000;this.setStatus('Semantic search unavailable; using keyword search. Retrying automatically.');console.error('Search indexing:',error.message);}
  finally{this.running=false;}
 }
 async search(query){
  if(typeof query!=='string'||query.length>2000)throw new Error('Invalid search query.');
  const papers=this.library.list();if(!query.trim())return {results:papers.map(p=>({id:p.id,score:0})),status:this.status};
  try{
   if(Date.now()<this.retryAt)throw new Error('Search model unavailable');
   const vector=await this.request({type:'query',query});
   const entries=new Map(this.library.db.prepare('SELECT id,vectors FROM search_embeddings').all().map(r=>[r.id,JSON.parse(r.vectors)]));
   return {results:rankPapers(papers,entries,vector,query),status:this.status};
  }catch(error){return {results:papers.filter(p=>matchesPaper(p,query)).map(p=>({id:p.id,score:0})),status:this.status||'Semantic search unavailable; using keyword search.'};}
 }
 close(){this.closed=true;clearInterval(this.timer);void this.worker?.terminate();}
}

import {parentPort,workerData} from 'node:worker_threads';
import fs from 'node:fs/promises';
import {pipeline,env} from '@huggingface/transformers';
import {extractPDF} from './extract.mjs';
env.cacheDir=workerData.cacheDir;
if(workerData.offline)globalThis.fetch=()=>{throw new Error('Network disabled for offline verification');};
let modelPromise;
function model(){
 return modelPromise ||= pipeline('feature-extraction','Xenova/bge-small-en-v1.5',{
  dtype:'q8',device:'cpu',session_options:{intraOpNumThreads:2,interOpNumThreads:1},
  progress_callback:p=>{if(p.status==='progress')parentPort.postMessage({status:'Downloading search model'});}
 }).then(extractor=>{parentPort.postMessage({status:'ready'});return extractor;}).catch(error=>{modelPromise=null;throw error;});
}
async function embed(extractor,text){return Array.from((await extractor(text,{pooling:'cls',normalize:true})).data);}
async function run({type,paper,file,query}){
 const extractor=await model();
 if(type==='query')return embed(extractor,'Represent this sentence for searching relevant passages: '+query);
 let text=paper.text||'';
 if(!paper.textIndexed&&!text&&file)text=(await extractPDF(await fs.readFile(file))).text;
 const heading=[paper.title,paper.authors,paper.institutions,paper.abstract].filter(Boolean).join('\n');
 const sections=[heading,text.replace(/(\p{L})-\s*\n\s*(\p{L})/gu,'$1$2')].filter(Boolean);
 const vectors=[];
 for(const section of sections){
  const ids=extractor.tokenizer.encode(section,{add_special_tokens:false});
  for(let i=0;i<ids.length;i+=340){
   const chunk=extractor.tokenizer.decode(ids.slice(i,i+400),{skip_special_tokens:true});
   vectors.push(await embed(extractor,chunk));
   if(i+400>=ids.length)break;
  }
 }
 return {text,vectors};
}
let tail=Promise.resolve();
parentPort.on('message',message=>{tail=tail.then(async()=>{
 try{parentPort.postMessage({id:message.id,result:await run(message)});}
 catch(error){parentPort.postMessage({id:message.id,error:error.message});}
});});

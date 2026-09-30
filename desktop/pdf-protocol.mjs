import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {Readable} from 'node:stream';

export async function servePDF(request,library){
 const url=new URL(request.url);
 const match=url.pathname.match(/^\/([a-f0-9]{64})\/document\.pdf$/);
 if(url.hostname!=='library'||!match||!['GET','HEAD'].includes(request.method))return new Response(null,{status:404});
 const origin=request.headers.get('origin');
 if(origin&&!['null','http://127.0.0.1:5173','paperdump://library'].includes(origin))return new Response(null,{status:403});
 const headers={'Content-Type':'application/pdf','Accept-Ranges':'bytes','Access-Control-Allow-Origin':origin||'*','Access-Control-Expose-Headers':'Accept-Ranges,Content-Length,Content-Range','Cache-Control':'private, max-age=31536000, immutable'};
 try{
  const filename=library.file(match[1]);const {size}=await stat(filename);let start=0,end=size-1,status=200;
  const range=request.headers.get('range');
  if(range){const parts=range.match(/^bytes=(\d*)-(\d*)$/);if(!parts||(!parts[1]&&!parts[2]))return new Response(null,{status:416,headers:{...headers,'Content-Range':`bytes */${size}`}});
   if(!parts[1])start=Math.max(0,size-Number(parts[2]));else{start=Number(parts[1]);if(parts[2])end=Math.min(end,Number(parts[2]));}
   if(start>end||start>=size)return new Response(null,{status:416,headers:{...headers,'Content-Range':`bytes */${size}`}});
   status=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length']=String(end-start+1);
  return new Response(request.method==='HEAD'?null:Readable.toWeb(createReadStream(filename,{start,end})),{status,headers});
 }catch{return new Response(null,{status:404});}
}

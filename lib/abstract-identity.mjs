import {normalizeTitle} from './citations.mjs';

export function citationDOI(reference){
 for(const value of [reference.doi,reference.url]){
  let raw=String(value||'').trim();
  if(/^https?:\/\/(?:dx\.)?doi\.org\//i.test(raw)){
   try{raw=decodeURIComponent(new URL(raw).pathname.slice(1));}catch{continue;}
  }
  const match=raw.match(/^(?:doi:\s*)?(10\.\d{4,9}\/[^\s<>]+)$/i);
  if(match)return match[1].replace(/[.,;]+$/,'').toLowerCase();
 }
 return '';
}
export function abstractKey(r){
 const doi=citationDOI(r);
 if(doi)return 'doi:'+doi;
 const title=normalizeTitle(r.title);
 return title?JSON.stringify([title,r.year||'',normalizeTitle(r.authors)]):r.url?'url:'+r.url:'';
}
export function localAbstractMatch(r,p){
 const doi=citationDOI(r);
 if(doi&&[p.doi,p.publishedDoi].some(d=>d&&citationDOI({doi:d})===doi))return true;
 const title=normalizeTitle(r.title);
 return !!title&&[p.title,p.publication?.title].some(t=>normalizeTitle(t)===title);
}

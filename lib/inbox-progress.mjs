import {localAbstractMatch} from './abstract-identity.mjs';

// Only the renderer owns these rows. They must never become library records.
export function filePreview(file){
 return {title:file.name.replace(/\.pdf$/i,'').replace(/_/g,' '),filename:file.name,
  size:file.size,progress:'Importing PDF…'};
}
export function citationPreview(parentId,index,ref){
 return {parentId,index,reference:ref,title:ref.title||ref.doi||ref.url||'Cited paper',
  authors:ref.authors,year:ref.year,doi:ref.doi,progress:'Finding PDF…'};
}

// A library notification can beat the IPC result, especially during a batch.
// Match each newly saved paper once, even for identical filenames.
export function visibleImports(jobs,papers){
 const used=new Set();
 return jobs.filter(job=>{
  const saved=papers.find(p=>!used.has(p.id)&&!job.existing.has(p.id)&&(
   job.reference? p.importedFromPaperId===job.parentId&&localAbstractMatch(job.reference,p)
   : (p.originalFilename||p.filename)===job.filename&&p.size===job.size
  ));
  if(!saved)return true;
  used.add(saved.id);
  return false;
 });
}

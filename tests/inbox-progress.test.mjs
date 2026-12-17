import test from 'node:test';
import assert from 'node:assert/strict';
import {filePreview,citationPreview,visibleImports} from '../lib/inbox-progress.mjs';

test('a PDF drop has a filename immediately and each saved row replaces one preview',()=>{
 const file={name:'First_paper.pdf',size:123};
 const job={...filePreview(file),existing:new Set(['old'])};
 assert.equal(job.title,'First paper');
 const old={id:'old',filename:file.name,size:file.size};
 const saved={id:'new',originalFilename:file.name,filename:'First paper.pdf',size:file.size};
 assert.equal(visibleImports([job],[old]).length,1);
 assert.equal(visibleImports([job,job],[old,saved]).length,1);
 assert.equal(visibleImports([job],[old,saved]).length,0);
});
test('citation preview uses known metadata before resolution and matches a subsequent DOI result',()=>{
 const ref={title:'Original title',year:'2025',authors:'J. Doe',doi:'10.1234/test'};
 const job={...citationPreview('parent',1,ref),existing:new Set()};
 assert.deepEqual([job.title,job.year,job.authors,job.doi],Object.values(ref));
 const saved={id:'abc',importedFromPaperId:'parent',doi:ref.doi,title:'Updated title'};
 assert.equal(visibleImports([job],[{...saved,importedFromPaperId:'other'}]).length,1);
 assert.equal(visibleImports([job],[saved]).length,0);
 assert.equal(citationPreview('parent',2,{doi:ref.doi}).title,ref.doi);
});

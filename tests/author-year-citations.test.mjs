import test from 'node:test';
import assert from 'node:assert/strict';
import {authorYearOccurrences,inlineCitationOccurrences,referencesForMarker,referenceKey} from '../lib/citations.mjs';
import {CitationDownloads} from '../desktop/citation-download.mjs';
const references=[{label:'',title:'DoReMi',authors:'Xie, S. M., Pham, H., Dong, X.',year:'2023a'},{label:'',title:'Data selection for language models via importance resampling.',authors:'Xie, S. M., Santurkar, S., Ma, T., and Liang, P.',year:'2023b'}];
test('LESS appendix parenthetical and narrative citations resolve each occurrence and year suffix',()=>{
 const text='DSIR (Xie et al., 2023b). See Xie et al. (2023b), and (Xie et al., 2023a; Xie et al., 2023b).';
 const found=authorYearOccurrences(text,references);
 assert.deepEqual(found.map(m=>m.references[0].title),[references[1].title,references[1].title,'DoReMi',references[1].title]);
 assert.deepEqual(found.map(m=>text.slice(m.start,m.end)),['Xie et al., 2023b','Xie et al. (2023b','Xie et al., 2023a','Xie et al., 2023b']);
 assert.deepEqual(referencesForMarker('(Xie et al., 2023b).',references),[references[1]]);
 assert.deepEqual(referencesForMarker('',references),[]);
 assert.deepEqual(authorYearOccurrences('Xie et al., 2023 and Xie et al., 2023c',references),[]);
 assert.deepEqual(authorYearOccurrences('Xie et al., 2023b',[...references,{...references[1],title:'Ambiguous other work'}]),[]);
 assert.equal(inlineCitationOccurrences('Xie et al.,\n2023b and [1]',[...references,{label:'1',title:'Numbered'}]).length,2);
});
test('unnumbered citations keep separate cached abstracts and imported links',async()=>{
 const parent={id:'parent',references,citationDetails:{'':{abstract:'Old collision'}}};
 const library={get:()=>parent,list:()=>[],save:p=>Object.assign(parent,p)};
 const downloads=new CitationDownloads({library,abstractResolver:async r=>({abstract:r.title})});
 assert.equal((await downloads.details('parent',0)).abstract,'DoReMi');
 assert.equal((await downloads.details('parent',1)).abstract,references[1].title);
 downloads.link('parent',references[0],'a');downloads.link('parent',references[1],'b');
 assert.equal(parent.citationLinks[referenceKey(references[0])],'a');
 assert.equal(parent.citationLinks[referenceKey(references[1])],'b');
});

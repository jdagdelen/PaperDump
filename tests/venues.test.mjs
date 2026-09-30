import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationCandidate,resolveVenue} from '../desktop/venues.mjs';
const paper={title:'Learning robot skills with demonstrations',authors:'Jane Smith, John Doe',year:'2025'};
test('venue matching requires title and author evidence and excludes preprint repositories',()=>{
 const candidate={...paper,venue:'Conference on Robot Learning'};
 assert.equal(publicationCandidate(paper,[candidate]),candidate);
 assert.equal(publicationCandidate(paper,[{...candidate,authors:'Alan Turing'}]),undefined);
 assert.equal(publicationCandidate(paper,[{...candidate,title:'Another paper'}]),undefined);
 assert.equal(publicationCandidate(paper,[{...candidate,venue:'arXiv'}]),undefined);
});
test('arxiv conference submission remains submitted, not published',async()=>{
 const fetcher=async url=>({bytes:Buffer.from(url.includes('arxiv.org/abs')?`<meta name="citation_title" content="${paper.title}"><meta name="citation_author" content="Jane Smith"><td class="comments">Submitted to CoRL 2026</td>`:JSON.stringify(url.includes('crossref')?{message:{items:[]}}:{data:[]}))});
 const result=await resolveVenue({...paper,sourceURL:'https://arxiv.org/abs/2501.12345'},{fetcher});
 assert.equal(result.venue,'CoRL 2026');assert.equal(result.publicationState,'submitted');assert.ok(result.venueSource.includes('arxiv.org'));
});

export function preprintInfo(paper){
 const filename=paper.originalFilename||paper.filename||'';
 const arxiv=[paper.preprintId,filename].map(v=>v?.match(/^(?:arxiv[:. _-]*)?(\d{4}\.\d{4,5}(?:v\d+)?)(?:\.pdf)?$/i)?.[1]).find(Boolean)
  ||[paper.doi,paper.sourceURL,paper.importedFromURL,paper.preprint?.url].join(' ').match(/arxiv(?:\.org\/(?:abs|pdf)\/|[:.])\s*(\d{4}\.\d{4,5}(?:v\d+)?)/i)?.[1];
 if(arxiv)return {server:'arXiv',id:arxiv,url:`https://arxiv.org/abs/${arxiv}`};
 const server=paper.preprintServer||paper.preprint?.server||paper.sourceURL?.match(/^https:\/\/(?:www\.)?(bioRxiv|medRxiv|chemRxiv)\.org\//i)?.[1]
  ||(/^10\.1101\//.test(paper.doi)?'bioRxiv / medRxiv':'');
 return server?{server,id:paper.preprintId||paper.preprint?.id||paper.doi||''}:null;
}

// Link discovery and registry lookup can finish in either order.
export function mergePublication(current,patch){
 const rank={submitted:1,accepted:2,published:3};
 const next={...current,...patch};
 if(!patch.publication && (current.publication ||
    (rank[current.publicationState]||0)>(rank[patch.publicationState]||0))){
  for(const key of ['venue','publicationState','publishedDoi','publicationURL','venueSource','venueEvidence'])next[key]=current[key];
 }
 if(patch.publication)delete next.venueEvidence;
 return next;
}

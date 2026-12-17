export const normalizeLabel=value=>String(value||'').replace(/^[\s\[\(]+|[\s\]\).]+$/g,'').replace(/\s+/g,' ').trim();
export function normalizeTitle(value){return String(value||'').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();}
export function titleSimilarity(a,b){const x=new Set(normalizeTitle(a).split(' ').filter(Boolean)),y=new Set(normalizeTitle(b).split(' ').filter(Boolean));if(!x.size||!y.size)return 0;const same=[...x].filter(w=>y.has(w)).length;return 2*same/(x.size+y.size);}
export function referencesForMarker(marker,references){const cleaned=normalizeLabel(marker).replace(/^[,;\s]+|[,;\s]+$/g,'');if(!cleaned)return [];const exact=references.filter(r=>normalizeLabel(r.label)===cleaned);if(exact.length)return exact;if(!/^[\d\s,;–—-]+$/.test(cleaned))return authorYearOccurrences(cleaned,references).filter(m=>m.start===0&&m.end===cleaned.length).flatMap(m=>m.references);const labels=[];for(const piece of cleaned.split(/[,;]/)){const range=piece.trim().match(/^(\d+)\s*[-–—]\s*(\d+)$/);if(range){const lo=Number(range[1]),hi=Number(range[2]);if(hi<lo||hi-lo>100)return [];for(let n=lo;n<=hi;n++)labels.push(String(n));}else if(/^\d+$/.test(piece.trim()))labels.push(String(Number(piece.trim())));else return [];}return [...new Set(labels)].map(label=>references.find(r=>normalizeLabel(r.label)===label)).filter(Boolean);}
export function citationText(reference){const label=normalizeLabel(reference.label);return `${label?'['+label+'] ':''}${[reference.authors?.replace(/[.\s]+$/,''),reference.title?.replace(/[.\s]+$/,''),reference.year].filter(Boolean).join('. ')}${reference.doi?' https://doi.org/'+reference.doi:''}`;}

// Keep positions rather than deduplicating by reference label: every mention is interactive.
export function citationOccurrences(text,references){
 return [...text.matchAll(/\[\s*\d+(?:\s*[,;–—-]\s*\d+)*\s*\]/g)].flatMap(match=>{
  const found=referencesForMarker(match[0],references);
  return found.length?[{start:match.index,end:match.index+match[0].length,references:found}]:[];
 });
}

export function citationNumberOccurrences(text,references){
 return citationOccurrences(text,references).flatMap(group=>{
  const source=text.slice(group.start,group.end);
  return [...source.matchAll(/\d+(?:\s*[-–—]\s*\d+)?/g)].flatMap(token=>{
   const found=referencesForMarker(token[0],references);
   const start=group.start+token.index;
   return found.length?[{start,end:start+token[0].length,references:found}]:[];
  });
 });
}

// Author–year bibliographies often have no label. Never key those citations by
// the empty string: abstracts and imported-paper links would overwrite each other.
export function referenceKey(reference){return normalizeLabel(reference.label)||`work:${normalizeTitle(reference.title)||reference.doi||reference.url||''}:${String(reference.year||'').toLowerCase()}`;}
function firstSurname(reference){const first=String(reference.authors||'').split(/,|;|\band\b/)[0].trim();return first.split(/\s+/).filter(Boolean).at(-1)||'';}
export function referenceLabel(reference){return normalizeLabel(reference.label)||[firstSurname(reference)&&`${firstSurname(reference)} et al.`,reference.year].filter(Boolean).join(', ');}
const escapePattern=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function authorYearOccurrences(text,references){
 const matches=new Map();
 for(const reference of references){
  const surname=firstSurname(reference);
  const year=String(reference.label||'').match(/(?:19|20)\d{2}[a-z]?/i)?.[0]||String(reference.year||'').match(/^(?:19|20)\d{2}[a-z]?$/i)?.[0];
  if(!surname||!year)continue;
  const pattern=new RegExp(`(?<![\\p{L}\\p{N}])${escapePattern(surname)}(?:\\s+et\\s+al\\.?|\\s+(?:and|&)\\s+([\\p{L}\\p{M}'’.-]+))?\\s*(?:,\\s*|\\(\\s*|\\s+)${escapePattern(year)}(?![\\p{L}\\p{N}])`,'giu');
  for(const match of text.matchAll(pattern)){
   if(match[1]&&!normalizeTitle(reference.authors).split(' ').includes(normalizeTitle(match[1])))continue;
   const start=match.index,end=start+match[0].length,key=`${start}:${end}`;
   const prior=matches.get(key);
   if(prior)prior.references.push(reference);else matches.set(key,{start,end,references:[reference]});
  }
 }
 // Ambiguous author/year pairs need stronger evidence; don't guess a paper.
 return [...matches.values()].filter(m=>m.references.length===1).sort((a,b)=>a.start-b.start);
}
export function inlineCitationOccurrences(text,references){return [...citationNumberOccurrences(text,references),...authorYearOccurrences(text,references)].sort((a,b)=>a.start-b.start);}

// Some publishers print reference numbers as separate raised glyph runs
// without brackets or link annotations. Use PDF baselines, not font size alone.
export function superscriptCitations(items,references){
 const markers=[];
 let previous;
 for(const item of items){
  if(!item.str?.trim())continue;
  const base=previous;
  previous=item;
  if(!base||!/^\s*\d{1,3}(?:\s*[,;–—-]\s*\d{1,3})*\s*$/.test(item.str))continue;
  if(!base.height||base.transform[1]||item.transform[1])continue;
  const size=item.height/base.height;
  const rise=(item.transform[5]-base.transform[5])/base.height;
  const gap=(item.transform[4]-base.transform[4]-base.width)/base.height;
  if(size<.45||size>.85||rise<.18||rise>.7||gap<-.18||gap>.35)continue;
  // Exclude isolated variables, units, and powers in equations.
  if(!/(?:[.,;:!?)]|[\p{L}]{3,}|\p{L}{2,}\d+\p{L}*\d*)$/u.test(base.str.trimEnd()))continue;
  const refs=referencesForMarker(item.str,references);
  if(refs.length)markers.push({x:item.transform[4],y:item.transform[5],width:item.width*item.str.trimEnd().length/item.str.length,height:item.height,references:refs});
 }
 return markers;
}

export function superscriptBounds(viewport,mark){
 const [x1,y1]=viewport.convertToViewportPoint(mark.x,mark.y-mark.height*.22);
 const [x2,y2]=viewport.convertToViewportPoint(mark.x+mark.width,mark.y+mark.height*.9);
 return {left:Math.min(x1,x2),top:Math.min(y1,y2),width:Math.abs(x2-x1),height:Math.abs(y2-y1)};
}

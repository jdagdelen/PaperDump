const stopWords=new Set('a an and are as at be by for from in is it of on or that the this to was were with'.split(' '));
export function searchWords(text){return String(text||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/(\p{L})-\s*\n\s*(\p{L})/gu,'$1$2').match(/[\p{L}\p{N}]+/gu)||[];}
export function matchesPaper(paper,query){
 const words=searchWords(query).filter(word=>!stopWords.has(word));
 if(!words.length)return true;
 const content=searchWords([paper.title,paper.authors,paper.institutions,paper.year,paper.abstract,paper.venue,paper.preprint?.server,paper.preprint?.id,paper.publication?.title,paper.publication?.authors,paper.publication?.year,paper.publishedDoi,paper.doi,paper.notes,paper.searchText,paper.text].filter(Boolean).join(' '));
 const tokens=new Set(content);
 return words.every(word=>tokens.has(word)||word.length>3&&content.some(token=>token.startsWith(word)||word.endsWith('s')&&token===word.slice(0,-1)));
}

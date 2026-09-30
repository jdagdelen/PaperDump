import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesPaper} from '../lib/paper-search.mjs';
test('matches independent words across metadata, abstract and body, ignoring stopwords',()=>{
 const p={title:'Influence functions',abstract:'Training demonstrations',searchText:'sample selection'};
 assert.equal(matchesPaper(p,'influence of training samples'),true);
 assert.equal(matchesPaper(p,'training influence'),true);
 assert.equal(matchesPaper(p,'influence galaxies'),false);
});
test('normalizes accents, case, punctuation and line-wrapped words',()=>{
 assert.equal(matchesPaper({authors:'José',text:'Sam-\nples'},'JOSE samples'),true);
 assert.equal(matchesPaper({},''),true);
});

import {rankPapers} from '../desktop/search-index.mjs';
test('semantic matches do not require shared query terms and irrelevant results are excluded',()=>{
 const papers=[{id:'a',title:'Robot demonstrations'},{id:'b',title:'Marine ecology'},{id:'c',title:'influence of training samples'}];
 const entries=new Map([['a',[[.85,.52]]],['b',[[.1,.99]]]]);
 const results=rankPapers(papers,entries,[1,0],'influence of training samples');
 assert.deepEqual(results.map(p=>p.id),['a','c']);
});
test('weak embedding similarity is not sufficient to return unrelated papers',()=>{
 const papers=[{id:'cupid',title:'CUPID'},{id:'athena',title:'ATHENA'}];
 for(const [query,scores] of [['dogs',[.533,.523]],['zebra mating',[.545,.537]],['marine biology',[.593,.587]]]){
  const entries=new Map(papers.map((p,i)=>[p.id,[[scores[i]]]]));
  assert.deepEqual(rankPapers(papers,entries,[1],query),[]);
 }
 const relevant=new Map([['cupid',[[.771]]],['athena',[[.756]]]]);
 assert.equal(rankPapers(papers,relevant,[1],'influence of training samples').length,2);
});

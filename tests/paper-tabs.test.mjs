import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paperTabs,emptyTabs} from '../lib/paper-tabs.mjs';
test('opening papers keeps existing tabs, selects duplicates, and preserves tabs when returning to library',()=>{let state=paperTabs(emptyTabs,{type:'open',paper:{id:'a'}});state=paperTabs(state,{type:'open',paper:{id:'b'}});state=paperTabs(state,{type:'open',paper:{id:'a'}});assert.equal(state.papers.length,2);assert.equal(state.active,'a');state=paperTabs(state,{type:'select',id:null});assert.equal(state.active,null);assert.equal(state.papers.length,2);});
test('closing selects a neighbor and late metadata never resurrects closed tabs',()=>{let state=paperTabs(emptyTabs,{type:'open',paper:{id:'a'}});state=paperTabs(state,{type:'open',paper:{id:'b'}});state=paperTabs(state,{type:'close',id:'b'});assert.equal(state.active,'a');state=paperTabs(state,{type:'update',paper:{id:'b',title:'Late update'}});assert.equal(state.papers.length,1);state=paperTabs(state,{type:'close',id:'a'});assert.deepEqual(state,emptyTabs);});
test('closing a background tab keeps the active paper',()=>{let state=paperTabs(emptyTabs,{type:'open',paper:{id:'a'}});state=paperTabs(state,{type:'open',paper:{id:'b'}});state=paperTabs(state,{type:'close',id:'a'});assert.equal(state.active,'b');});
test('drag reordering preserves the selected paper and existing reader data',()=>{
 const papers=[{id:'a',title:'A'},{id:'b',title:'B'},{id:'c',title:'C'}];const state={papers,active:'b'};
 const first=paperTabs(state,{type:'reorder',id:'c',beforeId:'a'});
 assert.deepEqual(first.papers.map(p=>p.id),['c','a','b']);assert.equal(first.active,'b');assert.equal(first.papers[0],papers[2]);
 const last=paperTabs(first,{type:'reorder',id:'c',beforeId:null});assert.deepEqual(last.papers.map(p=>p.id),['a','b','c']);
 assert.equal(paperTabs(state,{type:'reorder',id:'b',beforeId:'b'}),state);
 assert.equal(paperTabs(state,{type:'reorder',id:'missing',beforeId:null}),state);
 assert.equal(paperTabs(state,{type:'reorder',id:'b',beforeId:'missing'}),state);
 assert.deepEqual(state.papers,papers);
});

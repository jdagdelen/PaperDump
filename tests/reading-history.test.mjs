import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ReadingHistory} from '../lib/reading-history.mjs';
test('jump history preserves position and zoom and captures manual scrolling on return',()=>{
 const history=new ReadingHistory();const origin={page:2,x:0,y:42,scale:'page-width'},destination={page:9,x:0,y:150,scale:'2'};
 history.push(origin);assert.deepEqual(history.back(destination),origin);assert.deepEqual(history.state,{back:false,forward:true});
 const scrolled={...origin,y:73};assert.deepEqual(history.forward(scrolled),destination);assert.deepEqual(history.back(destination),scrolled);
 history.push({page:4});assert.equal(history.forward(origin),null);
});
test('history is bounded and empty navigation is a no-op',()=>{const history=new ReadingHistory(2);assert.equal(history.back({}),null);history.push(1);history.push(2);history.push(3);assert.equal(history.back(4),3);assert.equal(history.back(3),2);assert.equal(history.back(2),null);});

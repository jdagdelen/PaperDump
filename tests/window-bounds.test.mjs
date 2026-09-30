import test from 'node:test';import assert from 'node:assert/strict';import {windowBounds} from '../lib/window-bounds.mjs';
const main={x:0,y:25,width:2400,height:1400};
test('window defaults to most of the available screen and restores saved bounds',()=>{assert.deepEqual(windowBounds(null,[main]),{x:120,y:95,width:2160,height:1260});const saved={x:200,y:100,width:1800,height:1100};assert.deepEqual(windowBounds(saved,[main]),saved);});
test('window is brought onscreen if a monitor was removed',()=>{assert.deepEqual(windowBounds({x:3000,y:50,width:3000,height:2000},[main]),{x:0,y:25,width:2400,height:1400});});
test('window restores on a connected secondary display',()=>{const secondary={x:2400,y:0,width:1920,height:1080};const saved={x:2500,y:100,width:1400,height:850};assert.deepEqual(windowBounds(saved,[main,secondary]),saved);});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PinchZoom} from '../lib/pinch-zoom.mjs';
test('zoom out sticks at page width for the entire gesture and releases for the next',()=>{const pinch=new PinchZoom();pinch.begin(2,1.5);assert.equal(pinch.target(2,1.7,1.5),1.7);assert.equal(pinch.target(1.7,1.3,1.5),1.5);assert.equal(pinch.target(1.5,.7,1.5),1.5);pinch.end();assert.equal(pinch.target(1.5,1.2,1.5),1.2);});
test('pinching from below width stays free and reversing direction can zoom in',()=>{const pinch=new PinchZoom();pinch.begin(1,1.5);assert.equal(pinch.target(1,.8,1.5),.8);pinch.end();pinch.begin(2,1.5);assert.equal(pinch.target(2,1.4,1.5),1.5);assert.equal(pinch.target(1.5,1.8,1.5),1.8);assert.equal(pinch.target(1.8,1.3,1.5),1.5);});

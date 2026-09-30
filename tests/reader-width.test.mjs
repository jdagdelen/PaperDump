import test from 'node:test';import assert from 'node:assert/strict';
import {paperWidthScale,normalizePaperWidth} from '../lib/reader-width.mjs';import {PinchZoom} from '../lib/pinch-zoom.mjs';
test('default width caps large screens and fits smaller windows',()=>{assert.equal(paperWidthScale(2000,800,1,1000),1.25);assert.equal(paperWidthScale(700,800,1,1000),.875);assert.equal(paperWidthScale(2000,800,1,0),2.5);assert.equal(paperWidthScale(0,800,1,1000),null);});
test('width computation stays constant as the current zoom changes',()=>{assert.equal(paperWidthScale(2000,1600,2,1000),1.25);assert.equal(paperWidthScale(2000,400,.5,1000),1.25);});
test('pinch sticks at custom width until a new gesture',()=>{const fit=paperWidthScale(2000,800,1,1000);const p=new PinchZoom();p.begin(2,fit);assert.equal(p.target(2,.8,fit),1.25);assert.equal(p.target(1.25,.6,fit),1.25);p.end();assert.equal(p.target(1.25,1,fit),1);});
test('saved width is validated with a full-window option',()=>{assert.equal(normalizePaperWidth('900'),900);assert.equal(normalizePaperWidth(0),0);assert.equal(normalizePaperWidth('bad'),1000);assert.equal(normalizePaperWidth(-10),1000);});

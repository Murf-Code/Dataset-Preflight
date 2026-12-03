import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {eligible} from '../src/review.js';
const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const state=source.split('\n').find(l=>l.startsWith('function duplicateSuccessState('));
const fn=new Function('eligible',state+';return duplicateSuccessState')(eligible);
test('duplicate success only appears after scan and distinguishes clean and resolved',()=>{assert.equal(fn(0,false,[],false),null);assert.equal(fn(24,true,[],false),null);assert.equal(fn(24,false,[],false),'clean');assert.equal(fn(24,false,[[{},{}]],false),null);assert.equal(fn(24,false,[[{},{decision:'poor'}]],true),'resolved');assert.equal(fn(24,false,[],true),'resolved')});

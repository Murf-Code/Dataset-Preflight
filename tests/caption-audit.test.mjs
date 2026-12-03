import test from 'node:test';
import assert from 'node:assert/strict';
import {duplicateTags,dedupeTags,hasTrigger,captionIssues} from '../src/review.js';
test('complete repeated comma-delimited tags are detected regardless of case and spacing',()=>{assert.deepEqual(duplicateTags('fox, blue eyes, FOX, blue   eyes, blue eyes'),['FOX','blue   eyes']);assert.equal(dedupeTags('fox, blue eyes, FOX, blue   eyes, blue eyes'),'fox, blue eyes')});
test('repeated words within a prose clause are preserved',()=>{const c='A very very nice image, with a fox and another fox.';assert.deepEqual(duplicateTags(c),[]);assert.equal(dedupeTags(c),c)});
test('trigger is optional, literal, case insensitive and respects word boundaries',()=>{assert.equal(hasTrigger('',''),true);assert.equal(hasTrigger('MyToken, fox','mytoken'),true);assert.equal(hasTrigger('mytoken_extra, fox','mytoken'),false);assert.equal(hasTrigger('a tok.en near a fox','tok.en'),true);assert.equal(hasTrigger('a tokXen near a fox','tok.en'),false);assert.equal(hasTrigger('a BLUE   fox here','blue fox'),true);assert.equal(hasTrigger('foxes','fox'),false)});
test('flags combine local caption issues without modifying text',()=>{assert.deepEqual(captionIssues('fox, FOX',3,'mytoken'),['Short caption (2 words/tokens)','Repeated tags: FOX','Missing trigger word']);assert.deepEqual(captionIssues('a brown fox',3,''),[])});

import {captionForGrading} from '../src/grading.js';
test('outbound caption removes only literal bounded trigger occurrences',()=>{assert.equal(captionForGrading('MurfStyle, fox, murfstyle, blue jacket','murfstyle'),'fox, blue jacket');assert.equal(captionForGrading('murfstyle_extra, fox','murfstyle'),'murfstyle_extra, fox');assert.equal(captionForGrading('tok.en, tokXen, fox','tok.en'),'tokXen, fox');assert.equal(captionForGrading('a MY   TOKEN fox','my token'),'a fox');assert.equal(captionForGrading('fox,  blue jacket',''),'fox,  blue jacket');assert.equal(captionForGrading('mytoken','mytoken'),'');assert.equal(captionForGrading('fox','','image-only'),'')});

test('punctuated trigger-only captions and prose fragments',()=>{assert.equal(captionForGrading('mytoken.','mytoken'),'');const c='very bright, very bright, but not overexposed.';assert.equal(dedupeTags(c),c)});

test('automatic tag cleanup preserves distinct complete tags, first occurrence, and order',()=>{assert.equal(dedupeTags('Bambi, young bambi, BAMBI, young Bambi, brown eyes'),'Bambi, young bambi, brown eyes');assert.equal(dedupeTags('bambi, young bambi, bambi_ears'),'bambi, young bambi, bambi_ears');assert.equal(dedupeTags('bambi, Bambi, young banbi'),'bambi, young banbi')});
test('sentence-like captions, including unpunctuated clauses, are preserved',()=>{for(const c of ['A deer stands, a deer stands','The fox, the fox, in a forest','Bambi runs, Bambi runs','a very very nice image, with a fox and another fox','fox, fox, while the birds fly','狐、狐。','Young deer, young deer.','fox, fox\ncaption']){assert.deepEqual(duplicateTags(c),[],c);assert.equal(dedupeTags(c),c)}});

test('style label does not prevent whole-tag dedupe',()=>{assert.equal(dedupeTags('The Style of Disney, bambi, young bambi, Bambi'),'The Style of Disney, bambi, young bambi');});

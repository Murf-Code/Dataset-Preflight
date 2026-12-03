import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planDuplicateRemovals,activeDuplicateIds,eligible,isPoor} from '../src/review.js';
import {visibleInReview,decisionChanges} from '../src/review-ui.js';
const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const commit=source.split('\n').find(l=>l.startsWith('function commitDupeGroups('));
const navigate=source.split('\n').find(l=>l.startsWith('function navigate('));
const actualVisibility=source.match(/let list=rows.filter\(r=>visibleInReview\(r,filter\)&&matchFilter\(r,filter\)\);/)[0];
const run=new Function('planDuplicateRemovals','activeDuplicateIds','eligible','isPoor','visibleInReview','mode',`
 const rows=Array.from({length:216},(_,i)=>({id:String(i),decision:'auto'}));
 const dupes=Array.from({length:72},(_,i)=>rows.slice(i*3,i*3+3));
 const keptCopies=g=>[g[0].id],history=[],picked=new Set();let anchor=null,busy=false,stage=1,view='waterfall',stageViews={2:'waterfall'},queue=null,visitedStages=new Set([0,1]);
 const nodes={filter:{value:mode},'ai-filter':{value:'all'}},$=id=>nodes[id],canGo=()=>true,render=()=>{},renderDupes=()=>{},reviewChanged=()=>{},status=s=>{if(!s.startsWith('Removed '))throw Error(s)},closeMenu=()=>{},cancelRemoval=()=>{},scrolls=[],document={documentElement:{scrollIntoView:o=>scrolls.push(['root',o])}},window={scrollTo:o=>scrolls.push(['window',o])};
 const matchFilter=(r,f)=>f==='all'||f==='poor'&&isPoor(r)||f==='duplicate-images'&&r.duplicateRemoved;
 ${commit}
 ${navigate}
 commitDupeGroups(dupes);
 navigate(2);
 const filter=nodes.filter.value;
 ${actualVisibility}
 return {filter,visible:list.map(r=>r.id),removed:rows.filter(isPoor).length,marked:rows.filter(r=>r.duplicateRemoved).length,audit:rows.filter(r=>visibleInReview(r,'poor')&&matchFilter(r,'poor')).length,history:history.length,scrolls};
`);
test('216-image duplicate cleanup and stage transition exclude all 144 removed copies',()=>{for(const mode of ['all','poor','duplicate-images']){const result=run(planDuplicateRemovals,activeDuplicateIds,eligible,isPoor,visibleInReview,mode);assert.equal(result.filter,'all');assert.deepEqual(result.visible,Array.from({length:72},(_,i)=>String(i*3)));assert.equal(result.removed,144);assert.equal(result.marked,144);assert.equal(result.audit,144);assert.equal(result.history,1);assert.deepEqual(result.scrolls,[['root',{block:'start',inline:'nearest',behavior:'instant'}],['window',{top:0,left:0,behavior:'instant'}]])}});

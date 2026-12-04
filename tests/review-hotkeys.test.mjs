import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Execute the application's actual registered keyboard listener and inspect action.
// The fixture supplies only the DOM/state interfaces those functions use.
const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const handler=source.split('\n').find(line=>line.startsWith("document.addEventListener('keydown'"));
const inspectDecision=source.split('\n').find(line=>line.startsWith('function inspectDecision(')).split('for(const [id,value]')[0];
const resultsGuard=source.split('\n').find(line=>line.startsWith('const resultsReadOnly='));
assert.ok(handler&&inspectDecision&&resultsGuard);
const run=new Function('fixture',`
 let calls=[],view=fixture.view??'waterfall',stage=fixture.stage??2,busy=!!fixture.busy;
 const rows=['1','2','3'].map(id=>({id})),picked=new Set(fixture.picked??[]),inspectGroup=[];
 let inspectId=fixture.inspectId??'2',fn,reviewEntry=fixture.entry??'queue',reviewReturnId=null,pendingRemoval=null;const cancelRemoval=()=>{pendingRemoval=null};
 const document={addEventListener:(name,cb)=>fn=cb};
 const dialog={open:!!fixture.inspect||fixture.view==='quick'&&fixture.stage!==1,close(){this.open=false;calls.push(['close'])}};
 const $=id=>id==='inspect-dialog'?dialog:{hidden:true};
 const quickCurrent=()=>rows.find(r=>r.id===fixture.quick);
 const scopeIds=()=>fixture.scope??['1','2','3'];
 const applyDecision=(ids,value)=>{calls.push(['apply',ids,value]);return true};
 const quickDecide=value=>calls.push(['advance',fixture.quick,value]);
 const inspect=r=>calls.push(['inspect',r.id]);const moveReview=d=>calls.push(['move',d]);const undoDecision=()=>calls.push(['undo']);
 ${resultsGuard}
 ${inspectDecision}
 ${handler}
 fn({key:fixture.key??'Delete',ctrlKey:!!fixture.ctrl,metaKey:false,altKey:false,shiftKey:false,repeat:!!fixture.repeat,isComposing:!!fixture.composing,target:{matches:()=>!!fixture.editing,isContentEditable:false,closest:()=>fixture.focus?{dataset:{id:fixture.focus}}:null},preventDefault(){}});
 return calls;
`);
test('Waterfall ignores a stale Quick Review queue without visible selection or focus',()=>{
 for(const key of ['Delete','Backspace','a','d','s','w'])assert.deepEqual(run({quick:'2',key}),[]);
 assert.deepEqual(run({quick:'2',ctrl:true}),[]);
});
test('Waterfall decisions affect only visible selected or focused images',()=>{
 assert.deepEqual(run({picked:['1','3'],quick:'2'}),[['apply',['1','3'],'poor']]);
 assert.deepEqual(run({picked:['1','3'],scope:['1','2'],quick:'2'}),[['apply',['1'],'poor']]);
 assert.deepEqual(run({focus:'3',quick:'2',key:'Backspace'}),[['apply',['3'],'auto']]);
 assert.deepEqual(run({focus:'3',scope:['1','2'],quick:'2'}),[]);
});
test('Quick Review Delete and Ctrl+Delete act on the active image and advance',()=>{
 for(const ctrl of [false,true])assert.deepEqual(run({view:'quick',picked:['1'],quick:'2',ctrl}),[['advance','2','poor']]);
 assert.deepEqual(run({view:'quick',picked:['1'],ctrl:true}),[]);
});
test('Shared viewer advances queue entry but closes inspect entry after decision',()=>{for(const [key,value] of [['d','keep'],['Delete','poor'],['Backspace','auto'],['s','auto']]){assert.deepEqual(run({view:'quick',quick:'2',key}),[['advance','2',value]]);assert.deepEqual(run({view:'quick',quick:'2',entry:'inspect',key}),[['apply',['2'],value],['close']])}assert.deepEqual(run({view:'quick',quick:'2',key:'q'}),[['move',-1]]);assert.deepEqual(run({view:'quick',quick:'2',key:'z',ctrl:true}),[['undo']])});
test('Repeated removal, editing, composition and busy operations cannot change decisions',()=>{
 for(const view of ['quick','waterfall'])for(const ctrl of [false,true])for(const option of ['repeat','editing','composing','busy'])assert.deepEqual(run({view,ctrl,picked:['1'],quick:'2',[option]:true}),[]);
});
test('Duplicate stage cannot inherit the hidden Quick Review queue',()=>{
 assert.deepEqual(run({view:'quick',stage:1,quick:'2'}),[]);
 assert.deepEqual(run({view:'quick',stage:1,quick:'2',picked:['1']}),[['apply',['1'],'poor']]);
});

test('Quick Review does not open redundant inspection with W or Up',()=>{for(const key of ['w','ArrowUp'])assert.deepEqual(run({view:'quick',quick:'2',key}),[]);assert.deepEqual(run({view:'waterfall',focus:'2',key:'w'}),[['inspect','2']])});

test('Results hotkeys never change decisions; viewer arrows only browse',()=>{for(const view of ['quick','waterfall'])for(const key of ['a','d','s','Delete','Backspace'])assert.deepEqual(run({view,stage:4,quick:'2',picked:['1'],focus:'2',key}),[]);assert.deepEqual(run({view:'quick',stage:4,quick:'2',key:'ArrowRight'}),[['move',1]]);assert.deepEqual(run({view:'quick',stage:4,quick:'2',key:'ArrowLeft'}),[['move',-1]]);assert.deepEqual(run({view:'quick',stage:4,quick:'2',key:'z',ctrl:true}),[])});

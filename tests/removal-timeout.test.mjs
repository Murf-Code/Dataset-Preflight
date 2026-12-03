import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {removalKey,removalTargets} from '../src/review-ui.js';
const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('const REMOVE_CONFIRM_MS='),source.indexOf('function clearAllMarks()'));
function make(){return new Function('removalKey','removalTargets',String.raw`
let time=0,next=0,stage=2,view='waterfall';const timers=new Map(),rows=[{id:'a',decision:'auto'},{id:'b',decision:'auto'}],picked=new Set(['a','b']),menuRows=rows;
const performance={now:()=>time},setTimeout=(fn,ms)=>{timers.set(++next,{fn,at:time+ms});return next},clearTimeout=id=>timers.delete(id);
const menu={textContent:''},label={textContent:''},button={dataset:{removeTarget:'selection',removeLabel:'Remove selected'},classList:{toggle(_name,v){button.armed=v}},querySelector:()=>label,setAttribute(){}};
const nodes={status:{textContent:''},'image-menu':{querySelector:()=>menu}},$=id=>nodes[id],status=s=>nodes.status.textContent=s,document={querySelectorAll:()=>[button]},quickCurrent=()=>null;
`+code+String.raw`
return {confirm:confirmRemoval,cancel:cancelRemoval,armed:removalArmed,label,menu,button,nodes,timers,tick(ms,run=true){time+=ms;if(run)for(const [id,t] of [...timers])if(t.at<=time){timers.delete(id);t.fn()}},switchView(){view='quick'}};
`)(removalKey,removalTargets)}
test('confirmation expires after 3000 ms and restores all labels without changing decisions',()=>{const f=make();assert.equal(f.confirm(['a','b']),false);assert.equal(f.label.textContent,'CONFIRM (2)');assert.equal(f.menu.textContent,'CONFIRM REMOVE');f.tick(2999);assert.equal(f.armed(['a','b']),true);f.tick(1);assert.equal(f.armed(['a','b']),false);assert.equal(f.label.textContent,'Remove selected');assert.equal(f.menu.textContent,'Remove from dataset');assert.equal(f.button.armed,false);assert.match(f.nodes.status.textContent,/No images removed/);assert.equal(f.confirm(['a','b']),false);assert.equal(f.confirm(['a','b']),true);assert.equal(f.timers.size,0)});
test('late click cannot confirm even if browser delayed the timer',()=>{const f=make();f.confirm(['a']);f.tick(3000,false);assert.equal(f.confirm(['a']),false);assert.equal(f.timers.size,1);assert.equal(f.confirm(['a']),true)});
test('new target restarts deadline and cancellation clears timer',()=>{const f=make();f.confirm(['a']);f.tick(2000);f.confirm(['b']);f.tick(1000);assert.equal(f.armed(['b']),true);assert.equal(f.armed(['a']),false);f.cancel();assert.equal(f.timers.size,0);assert.equal(f.armed(['b']),false)});
test('confirmation in a different view is never inherited',()=>{const f=make();f.confirm(['a']);f.switchView();assert.equal(f.confirm(['a']),false);assert.equal(f.confirm(['a']),true)});

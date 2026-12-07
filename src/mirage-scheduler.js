// Message tasks avoid the nested/hidden-tab timer clamping of setTimeout(0).
// Browsers can still suspend or throttle a hidden frame.
export function yieldBrowser(){
 if(typeof globalThis.scheduler?.yield==='function')return globalThis.scheduler.yield();
 if(typeof MessageChannel==='function')return new Promise(resolve=>{const ch=new MessageChannel();ch.port1.onmessage=()=>{ch.port1.close();ch.port2.close();resolve()};ch.port2.postMessage(null)});
 return new Promise(resolve=>setTimeout(resolve,0));
}

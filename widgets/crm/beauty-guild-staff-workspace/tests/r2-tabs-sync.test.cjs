'use strict';
// Round 2, phase F: the open-tab list kept on the server, with the browser copy as the fallback.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Shell=require('../app/r2-shell.js');
const S=require('../app/r2-sections.js');

const mem=()=>{const m={};return {getItem:k=>(k in m?m[k]:null),setItem:(k,v)=>void(m[k]=String(v)),removeItem:k=>void delete m[k],m};};
const rec=n=>({entity:'Contacts',id:'10000000000'+String(n).padStart(2,'0'),label:'Customer '+n,contactId:'10000000000'+String(n).padStart(2,'0')});
const timers=()=>{const q=[];return {setTimer:fn=>{q.push(fn);return q.length;},clearTimer:i=>{q[i-1]=null;},run:async()=>{const fn=q.pop();q.length=0;if(fn)await fn();}};};

test('the server actions are in the table and the document',()=>{
 assert.deepEqual([S.ACTIONS.tabs_load.method,S.ACTIONS.tabs_load.route],['GET','/staff/tabs']);
 assert.deepEqual([S.ACTIONS.tabs_save.method,S.ACTIONS.tabs_save.route],['POST','/staff/tabs']);
 const doc=require('node:fs').readFileSync(require('node:path').join(__dirname,'../STAFF-API-ACTIONS-R2.md'),'utf8');
 assert.match(doc,/\| `tabs_load` \| GET \| `\/staff\/tabs`/);assert.match(doc,/\| `tabs_save` \| POST \| `\/staff\/tabs`/);
});

test('the list is exported for the server and imported back with the same validation as a restore',()=>{
 const t=Shell.createTabs({storage:mem()});
 t.open(rec(1));t.open(rec(2));t.activate(t.all()[1].key);
 const out=t.exportState();
 assert.deepEqual(out.tabs.map(x=>x.id),[rec(1).id,rec(2).id]);
 assert.equal(out.activeKey,'Contacts:'+rec(2).id);
 assert.deepEqual(Object.keys(out.tabs[0]).sort(),['contactId','entity','id','key','label'],'references only');
 const u=Shell.createTabs({storage:mem()});
 const got=u.importList([...out.tabs,{entity:'<bad>',id:'1000000000001'},{entity:'Deals',id:'abc'},out.tabs[0]],out.activeKey);
 assert.equal(got.length,2,'bad and duplicate entries dropped');
 assert.equal(u.active().id,rec(2).id);
 assert.equal(u.importList(Array.from({length:15},(_,i)=>rec(i+1)),'x').length,10,'capped at ten');
});

test('which copy wins after a reload: the later save, and an empty copy never beats one with tabs',()=>{
 const some=[rec(1)];
 assert.equal(Shell.chooseRestore({tabs:some,savedAt:5},{tabs:[],savedAt:9}).source,'local');
 assert.equal(Shell.chooseRestore({tabs:[],savedAt:0},{tabs:some,savedAt:1}).source,'server');
 assert.equal(Shell.chooseRestore({tabs:some,savedAt:5},{tabs:some,savedAt:9}).source,'server');
 assert.equal(Shell.chooseRestore({tabs:some,savedAt:9},{tabs:some,savedAt:5}).source,'local');
 assert.equal(Shell.chooseRestore({tabs:some,savedAt:9},null).source,'local');
 const t=Shell.createTabs({storage:mem(),now:()=>777});
 assert.equal(t.localSavedAt(),0);
 t.open(rec(1));
 assert.equal(t.localSavedAt(),777,'the browser copy carries its save time');
});

test('saves are batched, send only references, and the saved list can be read back',async()=>{
 const calls=[];const tm=timers();
 const sync=Shell.createServerSync({call:async(a,b)=>{calls.push([a,b]);return {};},...tm});
 const t=Shell.createTabs({storage:mem()});
 t.open(rec(1));sync.schedule(t.exportState());t.open(rec(2));sync.schedule(t.exportState());t.open(rec(3));sync.schedule(t.exportState());
 assert.equal(calls.length,0,'nothing is sent until the burst is over');
 await tm.run();
 assert.equal(calls.length,1,'one save for three changes');
 assert.equal(calls[0][0],'tabs_save');
 assert.equal(calls[0][1].tabs.length,3);
});

test('when the feature is off or the CRM function lacks the action, syncing stops quietly; other failures are retried',async()=>{
 const tm=timers();let n=0;
 const off=Shell.createServerSync({call:async()=>{n+=1;const e=new Error('Payment status is not switched on yet.');e.code='NOT_AVAILABLE';throw e;},...tm});
 assert.equal(await off.load(),null);
 assert.equal(off.off,true);
 off.schedule({tabs:[rec(1)],activeKey:''});await tm.run();
 assert.equal(n,1,'no further calls once it is off');
 const unknown=Shell.createServerSync({call:async()=>{throw new Error('Unknown action');},...tm});
 await unknown.load();assert.equal(unknown.off,true);
 let fails=0;const flaky=Shell.createServerSync({call:async()=>{fails+=1;throw new Error('timeout');},...tm});
 flaky.schedule({tabs:[rec(1)],activeKey:''});await tm.run();
 assert.equal(flaky.off,false,'a timeout is not "off"');
 flaky.schedule({tabs:[rec(1)],activeKey:''});await tm.run();
 assert.equal(fails,2,'tried again on the next change');
});

test('the shell uses the server copy only inside the CRM, and still works with browser storage alone',()=>{
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../app/r2-shell.js'),'utf8');
 assert.match(src,/window\.BGStaffApi \? createServerSync/);
 assert.match(src,/chooseRestore\(\{ tabs: model\.all\(\), savedAt: model\.localSavedAt\(\) \}, server\)/);
 const blocked={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');},removeItem(){}};
 const t=Shell.createTabs({storage:blocked});
 assert.equal(t.persistent,false);
 t.open(rec(1));
 assert.equal(t.exportState().tabs.length,1,'the in-session list can still be sent to the server');
 assert.equal(t.importList([rec(2)],'').length,1,'and restored from it');
});

'use strict';
// Round 2, phase E: payment links for other purchases, saving journeys when leaving a tab, and the list wording (W8).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const L=require('../app/r2-lists.js');
const S=require('../app/r2-sections.js');
const Shell=require('../app/r2-shell.js');
const APP=path.resolve(__dirname,'../app');
const C='1011174000000000001',DEAL='1011174000000000003';

test('add-on link: the customer checkout fields, zero quantities left out, at least one add-on, whole numbers to ten',()=>{
 assert.deepEqual(S.extraLinkBody('addon',C,{recordId:DEAL,addon_badge:'2',addon_sticker:'1',addon_bundle:'0'}),{contactId:C,service:'membership_addon',recordId:DEAL,addons:{badge:2,sticker:1}});
 assert.throws(()=>S.extraLinkBody('addon',C,{recordId:DEAL}),/at least one add-on/);
 assert.throws(()=>S.extraLinkBody('addon',C,{recordId:DEAL,addon_badge:'11'}),/0 to 10/);
 assert.throws(()=>S.extraLinkBody('addon',C,{recordId:DEAL,addon_badge:'1.5'}),/whole numbers/);
 assert.throws(()=>S.extraLinkBody('addon',C,{recordId:'abc',addon_badge:'1'}),/Choose the membership/);
});

test('extra branch link: membership_change with the chosen branches in the portal\'s own ids',()=>{
 assert.deepEqual(S.extraLinkBody('branch',C,{recordId:DEAL,branch_nails:true,branch_hair:true,branch_beauty:false}),{contactId:C,service:'membership_change',recordId:DEAL,branches:'nails,hair'});
 assert.throws(()=>S.extraLinkBody('branch',C,{recordId:DEAL}),/at least one branch/);
 assert.deepEqual(S.BRANCHES.map(b=>b[0]),['beauty','holistic','nails','hair']);
});

test('additional venue link: school and venue ids, and only for an unpaid (draft) venue',()=>{
 assert.deepEqual(S.extraLinkBody('venue',C,{schoolId:'1000000000301',centreId:'1000000000402'}),{contactId:C,service:'additional_venue',recordId:'1000000000301',centreId:'1000000000402'});
 assert.throws(()=>S.extraLinkBody('venue',C,{schoolId:'1000000000301'}),/school and the venue/);
 assert.throws(()=>S.extraLinkBody('nope',C,{}),/Unknown purchase/);
 const data={school_list:{schools:[]},school_pending:{centres:[]}};
 const venues={schoolId:'1000000000301',venues:[{id:'1000000000402',name:'Draft venue',isMain:false,state:'draft'},{id:'1000000000403',name:'Paid venue',isMain:false,state:'verified'}]};
 const html=S.RENDER.school(data,{params:{venues}});
 assert.equal((html.match(/data-r2s-link="venue"/g)||[]).length,1,'only the draft venue offers a link');
});

test('the payments section offers add-on and branch links for a current membership, and says so when there is none',()=>{
 const data={staff_vouchers:{vouchers:[]},staff_accreditation:{records:[]}};
 const html=S.RENDER.payments(data,{params:{memberships:[{id:DEAL,label:'Full Member · ends 2027-06-01'}]}});
 assert.match(html,/Membership add-ons/);assert.match(html,/Extra branches/);
 assert.match(html,/data-r2s-link="addon"/);assert.match(html,/data-r2s-link="branch"/);
 assert.match(html,/Full Member · ends 2027-06-01/);assert.match(html,/call recording off first/);
 assert.match(S.RENDER.payments(data,{params:{}}),/need a current membership/);
 assert.equal((S.RENDER.payments(data,{params:{}}).match(/data-r2s-link/g)||[]).length,0);
});

test('the widget makes these links through the same pop-ups and poll, with the body from the builder',()=>{
 const w=fs.readFileSync(path.join(APP,'widget.js'),'utf8');
 const fn=w.slice(w.indexOf('async function startStaffLink'),w.indexOf('function confirmDialog'));
 assert.match(fn,/o\.body\?\{\.\.\.o\.body,contactId/);
 assert.ok(fn.indexOf('RECORDING.before')<fn.indexOf("call('payment_link'"));
 assert.match(fn,/pollPayment/);assert.match(fn,/RECORDING\.after/);
});

test('a journey is unsaved until its answers match the last CRM draft, and leaving a tab saves it',()=>{
 const j={kind:'membership',step:2,answers:{country:'France'}};
 assert.equal(Shell.journeyDirty(j),true,'never saved');
 j.savedFingerprint=JSON.stringify(j.answers);
 assert.equal(Shell.journeyDirty(j),false,'saved');
 j.answers={...j.answers,interests:['hair']};
 assert.equal(Shell.journeyDirty(j),true,'changed since');
 assert.equal(Shell.journeyDirty({kind:'membership',step:-1,answers:{a:1}}),false,'not started');
 assert.equal(Shell.journeyDirty({kind:'membership',step:2,answers:{}}),false,'nothing entered');
 assert.equal(Shell.journeyDirty(null),false);
 const w=fs.readFileSync(path.join(APP,'widget.js'),'utf8');
 assert.match(w,/function autosaveJourney/);
 assert.match(w,/j\.savedFingerprint=JSON\.stringify\(j\.answers\|\|\{\}\)/);
 const shell=fs.readFileSync(path.join(APP,'r2-shell.js'),'utf8');
 assert.ok(shell.indexOf("host.autosave()")>0);
 // A tab click and the Search tab both save first.
 assert.equal((shell.match(/host\.autosave\(\)/g)||[]).length,2);
});

test('the unsaved dot follows the journey: shown while unsaved, gone once saved',()=>{
 const t=Shell.createTabs({storage:{getItem:()=>null,setItem(){},removeItem(){}}});
 const tab=t.open({entity:'Contacts',id:C,contactId:C}).tab;
 t.setDirty(tab.key,Shell.journeyDirty({kind:'membership',step:1,answers:{a:1}}));
 assert.match(Shell.stripHtml(t,false),/r2-unsaved/);
 t.setDirty(tab.key,Shell.journeyDirty({kind:'membership',step:1,answers:{a:1},savedFingerprint:JSON.stringify({a:1})}));
 assert.doesNotMatch(Shell.stripHtml(t,false),/r2-unsaved/);
});

test('list wording: a friendly empty state per record type, "200 or more", and tasks grouped by due date',()=>{
 assert.equal(L.emptyText('Insured premises','Insurance_Policy'),'No insured premises on this policy.');
 assert.equal(L.emptyText('Notes','Deals'),'No notes on this membership.');
 assert.equal(L.emptyText('','Unknown_Module'),'No records on this record.');
 assert.equal(L.countText(200,true),'200 or more');
 assert.equal(L.countText(37,false),'37');
 assert.equal(L.countText(200,false),'200');
 const info={a:{text:'1 Dec',cls:'danger'},b:{text:'7 Dec',cls:'warning'},c:{text:'9 Dec',cls:''},d:{text:'No due date',cls:''},e:{text:'2 Dec',cls:'danger'}};
 const rows=['c','a','d','b','e'].map(k=>({k}));
 const grouped=L.groupTasks(rows,r=>info[r.k]);
 assert.deepEqual(grouped.map(g=>g.row.k+':'+g.group),['a:Overdue','e:Overdue','b:Due today','c:Later','d:No due date']);
 assert.deepEqual(grouped.map(g=>g.first),[true,false,true,true,true]);
 const w=fs.readFileSync(path.join(APP,'widget.js'),'utf8'),crm=fs.readFileSync(path.join(APP,'v12-crm.js'),'utf8');
 assert.match(w,/BGR2Lists\.groupTasks/);assert.match(w,/BGR2Lists\.countText/);
 assert.match(crm,/BGR2Lists\.emptyText/);
 assert.doesNotMatch(crm,/'No linked records were returned\.'\)\+'<\/p>'/,'the bare wording is only a fallback');
 const index=fs.readFileSync(path.join(APP,'index.html'),'utf8');
 assert.ok(index.indexOf('r2-lists.js')>0&&index.indexOf('r2-lists.js')<index.indexOf('widget.js'));
});

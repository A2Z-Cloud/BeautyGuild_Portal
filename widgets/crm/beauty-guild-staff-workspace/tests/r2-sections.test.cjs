'use strict';
// Round 2, phase D (W9): the customer-tab sections for the staff routes (contact, renewals, documents, sign-in, register, payments, school).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const S=require('../app/r2-sections.js');
const Shell=require('../app/r2-shell.js');
const APP=path.resolve(__dirname,'../app');
const C='1011174000000000001';

// A fake staff_api_call: records every call and answers from a table.
function fake(answers={}){
 const calls=[];
 const call=async(action,body)=>{
  calls.push([action,body]);
  const a=answers[action];
  if(a instanceof Error)throw a;
  return typeof a==='function'?a(body):(a||{});
 };
 return {calls,call};
}
const ctl=(f,over={})=>S.createController({call:f.call,confirm:async()=>true,...over});
const PROFILE={contact:{id:C},details:{firstName:'Alice',lastName:'Test',email:'alice@example.test',phone:'',mobile:'07700 900123',addressLine1:'1 High Street',addressLine2:'',addressLine3:'',town:'Leeds',county:'',postcode:'LS1 1AB',country:'United Kingdom'},preferences:{email:true,sms:false,post:false,guildGazette:true,newsAndOffers:false,updatedOn:'2026-11-01'},preferencesSource:'Portal Account'};
const same=(extra={})=>({firstName:'Alice',lastName:'Test',email:'alice@example.test',phone:'',mobile:'07700 900123',addressLine1:'1 High Street',addressLine2:'',addressLine3:'',town:'Leeds',county:'',postcode:'LS1 1AB',country:'United Kingdom',pref_email:true,pref_guildGazette:true,reason:'Customer rang',...extra});

test('every action the sections use is in the table and in the actions document, with the same method and route',()=>{
 const doc=fs.readFileSync(path.join(APP,'../STAFF-API-ACTIONS-R2.md'),'utf8');
 const used=new Set([...Object.values(S.OPS).map(o=>o.action),...S.SECTIONS.flatMap(s=>s.load(C,{}).map(x=>x[0])),'contact_stage','school_venues']);
 for(const a of used)assert.ok(S.ACTIONS[a],a+' is in the table');
 for(const [name,def] of Object.entries(S.ACTIONS)){
  const line=doc.split('\n').find(l=>l.startsWith('| `'+name+'` |'));
  assert.ok(line,name+' is documented');
  assert.ok(line.includes(def.method)&&line.includes('`'+def.route+'`'),name+' method and route match the doc');
 }
 assert.equal(Object.keys(S.ACTIONS).length,29);
 for(const d of Object.values(S.ACTIONS))assert.match(d.route,/^\/staff\//);
});

test('sections load only when opened, one request per section, and a failure is shown with a retry',async()=>{
 const f=fake({contact_profile:PROFILE,renewals:()=>{throw new Error('Not available yet.');}});
 const c=ctl(f);
 assert.equal(c.get(C,'contact').status,'idle');
 await c.load(C,'contact');
 assert.deepEqual(f.calls,[['contact_profile',{contactId:C}]]);
 assert.equal(c.get(C,'contact').status,'ready');
 await c.load(C,'renewals');
 assert.equal(c.get(C,'renewals').status,'error');
 assert.match(S.sectionHtml(S.SECTIONS[1],c.get(C,'renewals')),/Not available yet\.[\s\S]*Try again/);
 assert.equal(await c.load('abc','contact'),null,'a bad contact id makes no call');
 assert.equal(f.calls.length,2);
});

test('contact: only the changed groups are sent, a reason is required, a consent change asks first, and the notes are shown',async()=>{
 const f=fake({contact_profile:PROFILE,contact_profile_save:{contact:{id:C},saved:['Mobile'],consentChanged:true,signInEmailUnchanged:true,auditNote:false}});
 const asked=[];
 const c=ctl(f,{confirm:async o=>{asked.push(o);return true;}});
 await c.load(C,'contact');
 // No reason: no call.
 let r=await c.run(C,'contact','contact_save',same({reason:'',mobile:'07700 900999'}));
 assert.match(r.notice.text,/Say why/);
 assert.equal(f.calls.filter(x=>x[0]==='contact_profile_save').length,0);
 // Nothing changed.
 r=await c.run(C,'contact','contact_save',same());
 assert.match(r.notice.text,/Nothing has changed/);
 // A mobile change alone: only details go.
 await c.run(C,'contact','contact_save',same({mobile:'07700 900999'}));
 let [,body]=f.calls.filter(x=>x[0]==='contact_profile_save').at(-1);
 assert.deepEqual(Object.keys(body).sort(),['contactId','details','reason']);
 assert.equal(body.details.mobile,'07700 900999');
 assert.equal(asked.length,0,'no consent pop-up for a mobile change');
 // Name, email and a preference: all three groups, and the consent pop-up.
 r=await c.run(C,'contact','contact_save',same({lastName:'Smith',email:'a.smith@example.test',pref_sms:true}));
 [,body]=f.calls.filter(x=>x[0]==='contact_profile_save').at(-1);
 assert.deepEqual(body.name,{firstName:'Alice',lastName:'Smith'});
 assert.equal(body.email,'a.smith@example.test');
 assert.deepEqual(body.preferences,{email:true,sms:true,post:false,guildGazette:true,newsAndOffers:false});
 assert.equal(asked.length,1);assert.match(asked[0].title,/consent/i);
 assert.equal(r.notice.tone,'warn');
 assert.match(r.notice.text,/audit note.*could not be written/);
 assert.match(r.notice.text,/sign-in email did not/);
 // Declining the pop-up sends nothing.
 const n=f.calls.length;
 const c2=ctl(f,{confirm:async()=>false});await c2.load(C,'contact');
 await c2.run(C,'contact','contact_save',same({pref_post:true}));
 assert.equal(f.calls.slice(n).filter(x=>x[0]==='contact_profile_save').length,0);
});

test('a server message is shown as it is, and the section is not left busy',async()=>{
 const f=fake({contact_profile:PROFILE,contact_profile_save:new Error('Another customer already uses this email address.')});
 const c=ctl(f);await c.load(C,'contact');
 const r=await c.run(C,'contact','contact_save',same({email:'taken@example.test'}));
 assert.equal(r.notice.tone,'error');assert.equal(r.notice.text,'Another customer already uses this email address.');
 assert.equal(r.busy,false);
});

test('renewals: shows hold, retry state and who set it, and the toggle needs a reason and asks first',async()=>{
 const items=[{id:'7001',kind:'membership',paymentFrequency:'Monthly',nextPaymentDate:'2026-12-15',termEnd:'2027-06-01',instalments:null,outstandingBalancePence:null,staff:{autoRenew:true,renewalStatus:'Retrying',holdReason:'Payment issue',holdSetBy:'Pat Processor',subscriptionStatus:'active'}}];
 const f=fake({renewals:{items,autoRenewHistory:[{changedOn:'2026-11-02T10:00:00',service:'membership',from:true,to:false,source:'Portal',changedBy:null}]},auto_renew_set:{autoRenew:false,changed:true,auditNote:true}});
 const asked=[];const c=ctl(f,{confirm:async o=>{asked.push(o);return true;}});
 await c.load(C,'renewals');
 const html=S.sectionHtml(S.SECTIONS[1],c.get(C,'renewals'));
 for(const t of [/On hold: Payment issue/,/Retrying/,/Pat Processor/,/Not available yet/,/Switch auto-renew off/,/Auto-renew changes/])assert.match(html,t);
 let r=await c.run(C,'renewals','renew_toggle',{service:'membership',autoRenew:'false',reason:''});
 assert.match(r.notice.text,/Say why/);assert.equal(asked.length,0);
 await c.run(C,'renewals','renew_toggle',{service:'membership',autoRenew:'false',reason:'Customer asked'});
 assert.match(asked[0].title,/off/);
 assert.deepEqual(f.calls.find(x=>x[0]==='auto_renew_set')[1],{contactId:C,service:'membership',autoRenew:false,reason:'Customer asked'});
 assert.equal(f.calls.at(-1)[0],'renewals','reloaded after the change');
});

test('documents: the folder list, going into a folder, and an upload with a reason',async()=>{
 const f=fake({documents:b=>({contact:{id:C},folderId:'f1',items:[{id:'sub1',name:'Invoices',isFolder:true},{id:'a1',name:'Certificate.pdf',isFolder:false,modifiedAt:'2026-11-01'}],path:b.path}),document_upload:{file:{id:'n1',name:'Form.pdf'},auditNote:true}});
 const c=ctl(f);
 await c.load(C,'documents');
 let html=S.sectionHtml(S.SECTIONS[2],c.get(C,'documents'));
 assert.match(html,/Invoices/);assert.match(html,/Certificate\.pdf/);assert.match(html,/data-r2s-open-folder="sub1"/);assert.match(html,/Upload for the customer/);
 await c.load(C,'documents',{path:'sub1'});
 assert.deepEqual(f.calls.at(-1),['documents',{contactId:C,kind:'membership',recordId:'current',path:'sub1'}]);
 assert.match(S.sectionHtml(S.SECTIONS[2],c.get(C,'documents')),/Up one folder/);
 let r=await c.run(C,'documents','doc_upload',{reason:'x'});
 assert.match(r.notice.text,/Choose a file/);
 await c.run(C,'documents','doc_upload',{fileName:'Form.pdf',mimeType:'application/pdf',dataBase64:'JVBERg==',reason:'Customer emailed it',path:'sub1'});
 const sent=f.calls.find(x=>x[0]==='document_upload')[1];
 assert.deepEqual([sent.contactId,sent.path,sent.fileName,sent.reason],[C,'sub1','Form.pdf','Customer emailed it']);
});

test('sign-in help: account state, the sign-up email, a reset, each asks first and needs a reason',async()=>{
 for(const [account,expect] of [[{exists:false},/No account yet/],[{exists:true,confirmed:false,status:'INVITED'},/Invited, not accepted/],[{exists:true,confirmed:true,status:'ACTIVE'},/Has an account/]]){
  const f=fake({account_status:{contact:{id:C},email:'alice@example.test',account}});
  const c=ctl(f);await c.load(C,'signin');
  const html=S.sectionHtml(S.SECTIONS[3],c.get(C,'signin'));
  assert.match(html,expect);
  assert.equal(/Send a password reset/.test(html),Boolean(account.confirmed));
  assert.equal(/Send the sign-up email|Replace the unaccepted/.test(html),!account.confirmed);
 }
 const f=fake({account_status:{account:{exists:true,confirmed:false}},account_signup_email:{sent:true,replaced:true},account_password_reset:{sent:true}});
 const asked=[];const c=ctl(f,{confirm:async o=>{asked.push(o.title);return true;}});
 await c.load(C,'signin');
 assert.match((await c.run(C,'signin','signup_email',{reason:''})).notice.text,/Say why/);
 await c.run(C,'signin','signup_email',{reason:'Never got it',replacePending:true});
 assert.deepEqual(f.calls.find(x=>x[0]==='account_signup_email')[1],{contactId:C,reason:'Never got it',replacePending:true});
 await c.run(C,'signin','password_reset',{reason:'Locked out'});
 assert.deepEqual(asked,['Send the sign-up email?','Send a password reset?']);
});

test('register: the entry and listings with sync state, edits with a reason, unpublish and republish, Enhanced grant, sync retry',async()=>{
 const reg={contact:{id:C},entry:{id:'E1',status:'Current',endDate:'2027-01-01',published:true,staffUnpublished:false,sync:{status:'Failed',error:'WordPress down'}},listings:[{id:'L1',name:'Studio A',about:'x',publicEmail:'a@b.test',instagram:'',facebook:'',deliveryModes:['Salon'],areasCovered:'Bristol',level:'Simple',enhancedUntil:null,staffUnpublished:false,sync:{status:'Failed'}}]};
 const f=fake({register:reg,register_listing_save:{listingId:'L1',auditNote:true},register_unpublish:{id:'E1'},register_enhanced:{level:'Enhanced'},register_retry_sync:{syncStatus:'Pending'}});
 const asked=[];const c=ctl(f,{confirm:async o=>{asked.push(o.title);return true;}});
 await c.load(C,'register');
 const html=S.sectionHtml(S.SECTIONS[4],c.get(C,'register'));
 for(const t of [/Website: Failed/,/WordPress down/,/Studio A/,/Unpublish the entry/,/Grant Enhanced listing/,/New business listing/])assert.match(html,t);
 await c.run(C,'register','listing_save',{listingId:'L1',name:'Studio B',about:'y',publicEmail:'a@b.test',mode_Salon:true,mode_Mobile:true,areasCovered:'Bristol',reason:'Customer asked'});
 assert.deepEqual(f.calls.find(x=>x[0]==='register_listing_save')[1],{contactId:C,listingId:'L1',reason:'Customer asked',fields:{name:'Studio B',about:'y',publicEmail:'a@b.test',instagram:'',facebook:'',deliveryModes:['Salon','Mobile'],areasCovered:'Bristol'}});
 await c.run(C,'register','listing_save',{name:'New one',reason:'Created for them'});
 assert.equal('listingId' in f.calls.filter(x=>x[0]==='register_listing_save').at(-1)[1],false,'no listing id creates');
 assert.match((await c.run(C,'register','unpublish',{reason:''})).notice.text,/Say why/);
 await c.run(C,'register','unpublish',{reason:'Complaint upheld'});
 assert.deepEqual(f.calls.find(x=>x[0]==='register_unpublish')[1],{contactId:C,reason:'Complaint upheld'});
 await c.run(C,'register','unpublish',{reason:'Wrong claims',listingId:'L1'});
 assert.equal(f.calls.filter(x=>x[0]==='register_unpublish').at(-1)[1].listingId,'L1');
 await c.run(C,'register','enhanced',{listingId:'L1',until:'2027-03-01',reason:'Goodwill'});
 assert.deepEqual(f.calls.find(x=>x[0]==='register_enhanced')[1],{contactId:C,listingId:'L1',until:'2027-03-01',reason:'Goodwill'});
 assert.match((await c.run(C,'register','enhanced',{listingId:'L1',reason:'x'})).notice.text,/end date/);
 await c.run(C,'register','retry_sync',{});
 assert.deepEqual(f.calls.find(x=>x[0]==='register_retry_sync')[1],{contactId:C,recordKind:'entry'});
 assert.ok(asked.includes('Take this off the Register?')&&asked.includes('Grant an Enhanced listing?'));
 // A not-current entry offers the override tick; a staff-unpublished one offers Republish.
 const html2=S.sectionHtml(S.SECTIONS[4],{status:'ready',data:{...reg,entry:{...reg.entry,status:'Not current',staffUnpublished:true}}});
 assert.match(html2,/not current/);assert.match(html2,/Republish the entry/);
 assert.equal(S.sectionHtml(S.SECTIONS[4],{status:'ready',data:{entry:null,listings:[]}}).includes('not activated'),true);
});

test('payments: vouchers read only, accreditation status with a payment link only where it can be paid',async()=>{
 const f=fake({staff_vouchers:{customerSees:false,vouchers:[{title:'£25 Off GTi Course Voucher',value:25,validUntil:'2027-01-01',status:'Active',usable:true,code:'GTI-ABC'}]},staff_accreditation:{records:[{id:'7001',reference:'ACC-1',status:'Awaiting Payment',type:'Standard',paymentStatus:'Unpaid',payableOnline:true},{id:'7002',reference:'ACC-2',status:'Verified',payableOnline:false}]}});
 const c=ctl(f);await c.load(C,'payments');
 assert.deepEqual(f.calls.map(x=>x[0]),['staff_vouchers','staff_accreditation']);
 const html=S.sectionHtml(S.SECTIONS[5],c.get(C,'payments'));
 assert.match(html,/GTI-ABC/);assert.match(html,/Customers do not see vouchers yet/);
 assert.equal((html.match(/data-r2s-pay="accreditation"/g)||[]).length,1,'a link only for the payable application');
 assert.match(html,/data-id="7001"/);
 // No write action exists for vouchers.
 assert.ok(!Object.values(S.OPS).some(o=>/voucher/i.test(o.action)));
});

test('school: the schools, a refused verification queue does not hide them, venue edits and verification need a reason',async()=>{
 const f=fake({school_list:{schools:[{id:'1000000000301',name:'Grace School',status:'Verified'}]},school_pending:new Error('Not authorised.'),school_venue_pin:{ok:true,auditNote:true},school_venue_contact:{ok:true},school_verify:{centre:{id:'c1'},registrationCode:'24681'}});
 const asked=[];const c=ctl(f,{confirm:async o=>{asked.push(o);return true;}});
 await c.load(C,'school');
 let html=S.sectionHtml(S.SECTIONS[6],c.get(C,'school'));
 assert.match(html,/Grace School/);assert.match(html,/verification queue is not available/);
 // Venues: the main centre is not editable here; additional ones are.
 const venues={schoolId:'1000000000301',venues:[{id:'m1',name:'Grace School',isMain:true},{id:'1000000000402',name:'Grace Leeds',isMain:false,status:'Verified',publicEmail:'l@x.test',location:{latitude:'53.8',longitude:'-1.55'}}]};
 html=S.sectionHtml(S.SECTIONS[6],{status:'ready',data:c.get(C,'school').data,params:{venues}});
 assert.match(html,/Grace Leeds/);assert.doesNotMatch(html,/data-r2s-form="venue-m1"/);assert.match(html,/value="53\.8"/);
 // The school page link: shown for an https link, with a note when there is none, and never for another scheme.
 assert.match(html,/no page on the website yet/);
 const withPage=S.sectionHtml(S.SECTIONS[6],{status:'ready',data:c.get(C,'school').data,params:{venues:{...venues,schoolPageUrl:'https://paula356.sg-host.com/training-venue/grace-school/'}}});
 assert.match(withPage,/href="https:\/\/paula356\.sg-host\.com\/training-venue\/grace-school\/"[^>]*rel="noopener noreferrer">View school page/);
 const bad=S.sectionHtml(S.SECTIONS[6],{status:'ready',data:c.get(C,'school').data,params:{venues:{...venues,schoolPageUrl:'javascript:alert(1)'}}});
 assert.doesNotMatch(bad,/javascript:/);assert.doesNotMatch(bad,/View school page/);
 const v={schoolId:'1000000000301',venueId:'1000000000402',latitude:'53.9',longitude:'-1.6',publicEmail:'n@x.test',publicMobile:'07700 900123'};
 assert.match((await c.run(C,'school','venue_pin',{...v,reason:''})).notice.text,/Say why/);
 await c.run(C,'school','venue_pin',{...v,reason:'Moved the pin'});
 assert.deepEqual(f.calls.find(x=>x[0]==='school_venue_pin')[1],{contactId:C,schoolId:v.schoolId,venueId:v.venueId,reason:'Moved the pin',latitude:'53.9',longitude:'-1.6'});
 await c.run(C,'school','venue_contact',{...v,reason:'School rang'});
 assert.equal(f.calls.find(x=>x[0]==='school_venue_contact')[1].publicEmail,'n@x.test');
 // Verify: a reason, asks first, an optional code.
 assert.match((await c.run(C,'school','verify',{centreId:'c1',reason:''})).notice.text,/Say why/);
 await c.run(C,'school','verify',{centreId:'c1',reason:'Documents checked',generateCode:true});
 assert.deepEqual(f.calls.find(x=>x[0]==='school_verify')[1],{centreId:'c1',reason:'Documents checked',generateCode:true});
 assert.match(asked.at(-1).body,/new registration code/);
});

test('the pending verification queue lists centres with a verify form',()=>{
 const html=S.RENDER.school({school_list:{schools:[]},school_pending:{centres:[{id:'1000000000403',name:'New Brows Academy',town:'Bath',postcode:'BA1 1AA'}]}},{params:{}});
 assert.match(html,/New Brows Academy/);assert.match(html,/data-r2s-op="verify"/);assert.match(html,/Make a registration code if the school has none/);
 assert.match(html,/no school application/);
});

test('the stage for the banner: "Stage 2: current membership", with the customer visibility',()=>{
 assert.equal(S.stageLabel({stage:'2',reason:'Current membership',customerSees:true}),'Stage 2: Current membership');
 assert.equal(S.stageLabel({stage:'1',subgroup:'1b',reason:'',customerSees:false}),'Stage 1b (not shown to customers yet)');
 assert.equal(S.stageLabel({stage:null}),'');
 assert.match(Shell.bannerHtml({contact:{id:C,First_Name:'Alice'},stage:'Stage 2: Current membership'}),/Stage 2: Current membership/);
});

test('the shell is one collapsed panel per section, mounted on the customer page, and everything is escaped',()=>{
 const html=S.shellHtml(C);
 assert.equal((html.match(/<details class="r2s-sec"/g)||[]).length,7);
 assert.doesNotMatch(html,/<details[^>]* open/);
 assert.equal(S.shellHtml('abc'),'');
 assert.equal((S.shellHtml(C,{hide:['school']}).match(/<details/g)||[]).length,6);
 const evil=S.sectionHtml(S.SECTIONS[4],{status:'ready',data:{entry:{id:'E',status:'<img src=x>',published:false,sync:{}},listings:[{id:'L',name:'<script>x</script>',level:'Simple',deliveryModes:[],sync:{}}]}});
 assert.doesNotMatch(evil,/<script>x/);assert.doesNotMatch(evil,/<img src=x>/);
 const w=fs.readFileSync(path.join(APP,'widget.js'),'utf8');
 assert.match(w,/BGR2Sections\.shellHtml\(c\.id\)/);
 assert.match(w,/startLink:/);
 const index=fs.readFileSync(path.join(APP,'index.html'),'utf8');
 assert.ok(index.indexOf('r2-sections.js')>0&&index.indexOf('r2-sections.js')<index.indexOf('widget.js'));
 assert.match(index,/r2-sections\.css/);
});

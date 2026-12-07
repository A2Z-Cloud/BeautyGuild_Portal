'use strict';
// Round 2, phase C (W4): construction, employees 5 to 10, second equipment address, salon route, limits, declarations answered No.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const S=require('../app/r2-staff.js');
const R=require('../app/r2-review.js');
const Shell=require('../app/r2-shell.js');
const APP=path.resolve(__dirname,'../app');

let J;
async function journey(){
 if(J)return J;
 globalThis.window=globalThis.window||{};globalThis.window.BGR2Review=R;globalThis.window.BGR2Staff=S;
 await import(pathToFileURL(path.join(APP,'v12-journeys.js')).href);
 J=globalThis.window.BGJourney12;return J;
}
const contact={id:'1011174000000000001',First_Name:'Alice',Last_Name:'Test'};
// A few rows of the CRM Construction_Materials list.
const M=(id,Name,Applies_To,Outcome,extra={})=>({id,Name,Applies_To,Outcome,Active:true,Sort_Order:Number(id.slice(-2)),...extra});
const ROWS=[
 M('3000000000001','Brick','Wall','Standard'),M('3000000000002','Cob (old construction method)','Wall','Non standard'),
 M('3000000000003','Composite panels/linings - insulation materials of any type','Wall','Standard',{Needs_Insulation_Check:true}),
 M('3000000000004','Mud and wattle','Wall','Refer'),M('3000000000005','Straw bale','Wall','Decline'),
 M('3000000000011','Slate','Roof','Standard'),M('3000000000012','Corrugated metal','Roof','Non standard'),
 M('3000000000013','Composite panels/linings - insulation materials of any type','Roof','Standard',{Needs_Insulation_Check:true}),
 M('3000000000014','Thatched (reed or fibre)','Roof','Decline'),M('3000000000015','Old tile','Roof','Refer'),
 M('3000000000099','Retired roof','Roof','Standard',{Active:false}),
];
const row=id=>ROWS.find(r=>r.id===id);
const base=(x={})=>({country:'United Kingdom',insuranceRequired:'yes',working:['insMobile'],insWorking:['insMobile'],insRoute:'non_salon',insEquipmentTier:5000,insStandardConstruction:'no',insNonStandardOver15:'yes',start:R.todayISO(),...x});
const salon=(x={})=>base({insRoute:'salon',working:['insSalon'],insWorking:['insSalon'],insContents:'yes',insEquipmentTier:0,...x});
const names=(steps)=>steps.flatMap(s=>(s.fields||[]).map(f=>f.name));

test('construction results: standard, non standard, referred and declined, the worse part wins',()=>{
 const p=(w,r,wi,ri)=>S.previewConstruction(row(w),row(r),wi,ri);
 assert.equal(p('3000000000001','3000000000011').result,'Standard');
 assert.equal(p('3000000000001','3000000000011').blocksPayment,false);
 const non=p('3000000000002','3000000000011');
 assert.equal(non.result,'Non standard');assert.equal(non.nonStandard,true);assert.equal(non.blocksPayment,false,'the quote carries on at the non-standard rate');
 const ref=p('3000000000001','3000000000015');
 assert.equal(ref.result,'Referred');assert.equal(ref.blocksPayment,true);
 const dec=p('3000000000004','3000000000014');
 assert.equal(dec.result,'Declined');assert.equal(dec.blocksPayment,true);
 assert.equal(p('3000000000005','3000000000012').result,'Declined','a decline beats a non standard');
 assert.equal(p('3000000000002','3000000000015').result,'Referred','a refer beats a non standard');
 assert.equal(S.previewConstruction(null,row('3000000000011')),null);
});

test('composite panels need the insulation: standard materials pass, others and "not stated" are referred',()=>{
 const w='3000000000003',r='3000000000011';
 assert.equal(S.previewConstruction(row(w),row(r),'Rockwool','').result,'Standard');
 assert.equal(S.previewConstruction(row(w),row(r),'Glass fibre','').result,'Standard');
 assert.equal(S.previewConstruction(row(w),row(r),'PIR','').result,'Referred');
 assert.equal(S.previewConstruction(row(w),row(r),'','').result,'Referred');
 assert.equal(S.previewConstruction(row(w),row(r),'something odd','').result,'Referred','an unknown answer is "Not known"');
 assert.equal(S.needsInsulation(row(w)),true);assert.equal(S.needsInsulation(row('3000000000001')),false);
});

test('the drop-downs come from the CRM rows: one side, active only, in order, each with its outcome chip',()=>{
 const walls=S.materialOptions(ROWS,'Wall'),roofs=S.materialOptions(ROWS,'Roof');
 assert.deepEqual(walls.map(o=>o.outcome),['Standard','Non standard','Standard','Refer','Decline']);
 assert.equal(roofs.some(o=>o.label==='Retired roof'),false,'inactive rows are not offered');
 assert.ok(walls.every(o=>ROWS.find(r=>r.id===o.value).Applies_To==='Wall'));
 assert.equal(walls.find(o=>o.label.startsWith('Composite')).needsInsulation,true);
 assert.deepEqual(walls.map(o=>o.tone),['ok','warn','ok','danger','danger']);
});

test('the construction panel is on the Cover step, only when more than 15% is non-standard, and sends ids never an outcome',async()=>{
 const j=await journey();
 const steps=j.config('membership',base());
 const cover=steps.find(s=>s.id==='cover');
 for(const n of ['insWallMaterial','insRoofMaterial','constructionResult'])assert.ok(names([cover]).includes(n),n);
 assert.equal(S.constructionAsked(base()),true);
 assert.equal(S.constructionAsked(base({insNonStandardOver15:'no'})),false);
 assert.equal(S.constructionAsked(base({insStandardConstruction:'yes'})),false);
 assert.equal(S.constructionAsked(base({insEquipmentTier:0})),false,'no premises cover, no question');
 const a=base({insWallMaterial:'3000000000002',insRoofMaterial:'3000000000013',insRoofInsulation:'Rockwool',insWallInsulation:''});
 const req=j.apiRequest({kind:'membership',contact,answers:a});
 assert.equal(req.insurance.insWallMaterial,'3000000000002');
 assert.equal(req.insurance.insRoofMaterial,'3000000000013');
 assert.equal(req.insurance.insRoofInsulation,'Rockwool');
 assert.equal('insWallInsulation' in req.insurance,false,'a blank insulation answer is not sent');
 assert.doesNotMatch(JSON.stringify(req),/Outcome|outcome|Referred|Declined|constructionResult/,'no outcome from the browser');
 // Not asked: nothing about materials goes.
 assert.equal('insWallMaterial' in j.apiRequest({kind:'membership',contact,answers:base({insNonStandardOver15:'no',insWallMaterial:'3000000000002'})}).insurance,false);
});

test('the review and banner show the result and reason from the quote, never one worked out in the browser',async()=>{
 const j=await journey();
 const q={payable:false,totalPence:20000,lines:[{name:'Insurance - Business equipment',quantity:1,unitPence:20000,totalPence:20000}],blocked:{status:'REFER',reasons:['Construction']},
  staff:{construction:{result:'Referred',reason:'Roof: Old tile (Refer)',nonStandard:true,parts:[]},referral:{reasons:['Construction'],blocksPayment:true},extraPremises:[]}};
 const a=base({insWallMaterial:'3000000000001',insRoofMaterial:'3000000000015',country:'United Kingdom'});
 const jj={kind:'membership',contact,answers:a,step:99,liveQuote:{quote:q},lastQuoteInputs:JSON.stringify(j.apiRequest({kind:'membership',contact,answers:a}))};
 const html=j.render(jj);
 assert.match(html,/Construction: Referred/);
 assert.match(html,/Roof: Old tile \(Refer\)/);
 assert.match(html,/Referral reason/);
 assert.match(html,/payment is blocked until a manager clears it/i);
 assert.match(html,/r2-link-locked/);
 assert.match(html,/Referred: .*Construction/,'the journey notice');
 assert.match(R.referralOf(q),/^Referred: Construction/);
 assert.match(Shell.bannerHtml({contact,referred:R.referralOf(q)}),/Referred: payment blocked/);
 assert.equal(R.linkLock(jj,jj.lastQuoteInputs).locked,true);
 assert.match(R.linkLock(jj,jj.lastQuoteInputs).reason,/Referred: Construction/);
 // A Declined result reads the same way.
 assert.equal(S.resultLine('Declined').tone,'danger');assert.equal(S.resultLine('Non standard').tone,'warn');
});

test('employees: four with no fuss, a pop-up from the fifth every time, a hard stop at ten',async()=>{
 const j=await journey();
 const asked=[];
 window.BGR2Host={confirm:async o=>{asked.push(o);return true;},render(){}};
 const people=n=>Array.from({length:n},(_,i)=>({type:'employee',firstName:'A'+i,lastName:'B'}));
 const jj=n=>({kind:'membership',contact,step:2,answers:base({insNamedPeopleCover:'yes',insNamedPeople:people(n)})});
 assert.deepEqual(S.addPerson(3),{ok:true,needsPopup:false});
 assert.deepEqual(S.addPerson(4),{ok:true,needsPopup:true},'the fifth');
 assert.deepEqual(S.addPerson(8),{ok:true,needsPopup:true});
 assert.equal(S.addPerson(10).ok,false);
 // Through the journey click handler.
 let x=jj(3);assert.equal(j.click(x,{dataset:{v12Add:'insNamedPeople'}}),true);
 assert.equal(x.answers.insNamedPeople.length,4);assert.equal(asked.length,0,'no pop-up up to four');
 x=jj(4);j.click(x,{dataset:{v12Add:'insNamedPeople'}});await new Promise(r=>setTimeout(r,5));
 assert.equal(asked.length,1);assert.match(asked[0].body,/approval from management and Hiscox before adding another employee or subcontractor/);
 assert.equal(x.answers.insNamedPeople.length,5,'added once acknowledged');
 x=jj(5);j.click(x,{dataset:{v12Add:'insNamedPeople'}});await new Promise(r=>setTimeout(r,5));
 assert.equal(asked.length,2,'a pop-up every time');
 // Declined pop-up adds nobody.
 window.BGR2Host.confirm=async()=>false;x=jj(6);j.click(x,{dataset:{v12Add:'insNamedPeople'}});await new Promise(r=>setTimeout(r,5));
 assert.equal(x.answers.insNamedPeople.length,6);
 // Ten is the end.
 window.BGR2Host.confirm=async o=>{asked.push(o);return true;};
 x=jj(10);const before=asked.length;j.click(x,{dataset:{v12Add:'insNamedPeople'}});
 assert.equal(x.answers.insNamedPeople.length,10);assert.equal(asked.length,before);assert.match(x.formError,/No more than 10/);
 // The field allows ten, not four.
 const f=j.config('membership',jj(4).answers).flatMap(s=>s.fields).find(f=>f.name==='insNamedPeople');
 assert.equal(f.max,10);
});

test('from the fifth person the approval confirmation and reference are required and sent as P2 expects',async()=>{
 const j=await journey();
 const a=base({insNamedPeopleCover:'yes',insNamedPeople:Array.from({length:5},(_,i)=>({type:'employee',firstName:'A'+i,lastName:'B'}))});
 assert.equal(S.approvalNeeded(a),true);
 assert.match(S.approvalIssue(a),/Confirm you have approval/);
 assert.match(S.approvalIssue({...a,insExtraStaffApproval:true}),/approval reference/);
 assert.equal(S.approvalIssue({...a,insExtraStaffApproval:true,insApprovalReference:'HX-4471'}),'');
 assert.equal(S.approvalNeeded({...a,insNamedPeople:a.insNamedPeople.slice(0,4)}),false);
 const names2=names(j.config('membership',a));
 assert.ok(names2.includes('insExtraStaffApproval')&&names2.includes('insApprovalReference'));
 const req=j.apiRequest({kind:'membership',contact,answers:{...a,insExtraStaffApproval:true,insApprovalReference:'HX-4471'}});
 assert.equal(req.insurance.insExtraStaffApproval,true);
 assert.equal(req.insurance.insApprovalReference,'HX-4471');
 assert.equal(req.insurance.insNamedPeople.length,5);
 // Four people: nothing about approval is sent.
 const four=j.apiRequest({kind:'membership',contact,answers:{...a,insNamedPeople:a.insNamedPeople.slice(0,4)}});
 assert.equal('insExtraStaffApproval' in four.insurance,false);
});

test('equipment at more than one address: an inline panel for the extra address, sent as P2 expects',async()=>{
 const j=await journey();
 const a=base({insMultipleAddresses:'yes'});
 assert.equal(S.equipmentAddressNeeded(a),true);
 assert.equal(S.equipmentAddressNeeded(base({insMultipleAddresses:'no'})),false);
 assert.ok(names(j.config('membership',a)).includes('insEquipmentAddress'));
 assert.match(S.addressIssues(a)[0],/second address where the equipment is kept/);
 const full={...a,insEquipmentAddress:{l1:' 2 Mill Lane ',town:'Bath',postcode:'BA1 1AA',extra:'x'}};
 assert.deepEqual(S.addressIssues(full),[]);
 const req=j.apiRequest({kind:'membership',contact,answers:full});
 assert.deepEqual(req.insurance.insEquipmentAddress,{l1:'2 Mill Lane',l2:'',town:'Bath',county:'',postcode:'BA1 1AA',country:''},'the fixed address shape, trimmed, nothing extra');
 // Typing into the panel.
 const jj={kind:'membership',contact,step:1,answers:a};
 assert.equal(j.input(jj,{dataset:{v12AddrField:'insEquipmentAddress',v12AddrIndex:'0',v12AddrKey:'postcode'},value:'BA1 1AA'}),true);
 assert.equal(jj.answers.insEquipmentAddress.postcode,'BA1 1AA');
 assert.equal(j.input(jj,{dataset:{v12AddrField:'address1',v12AddrIndex:'0',v12AddrKey:'l1'},value:'x'}),false,'only the two staff address fields are accepted');
});

test('salon route: wage roll over £125,000 is accepted and flagged, two or three salons take extra addresses, more than three stops',async()=>{
 const j=await journey();
 const a=salon({insWageRollOver125k:'yes',insSalonCount:3});
 assert.equal(S.wageRollFlag(a),true);
 assert.equal(S.wageRollFlag(salon({insWageRollOver125k:'no'})),false);
 assert.equal(S.wageRollFlag(base({insWageRollOver125k:'yes'})),false,'a non salon is not asked');
 assert.match(S.WAGE_ROLL_FLAG_TEXT,/flagged for review/);
 const stop=j.config('membership',a);
 // The portal's own stop for the wage roll is passed for staff; nothing else is.
 const portalStops=['Please call the office on 0800 123 456 to discuss.','Unfortunately, we are unable to offer you a quote.'];
 const fake=v=>[...(v.insWageRollOver125k==='yes'?[portalStops[0]]:[]),...(Number(v.insSalonCount)>3?[portalStops[1]]:[])];
 assert.deepEqual(S.staffStops(fake,a),[],'wage roll passes');
 assert.deepEqual(S.staffStops(fake,salon({insWageRollOver125k:'yes',insSalonCount:4})),[portalStops[1]],'more than three salons still stops');
 assert.deepEqual(S.staffStops(fake,base({insWageRollOver125k:'yes'})),[portalStops[0]],'only a salon may pass it');
 // Turnover, wage roll and the number of salons are asked on the Business step.
 const biz=stop.find(s=>s.id==='business');
 for(const n of ['insTurnover','insWageRollOver125k','insSalonCount','insExtraSalons'])assert.ok(names([biz]).includes(n),n);
 // Extra salons.
 assert.equal(S.extraSalonsNeeded(salon({insSalonCount:1})),0);
 assert.equal(S.extraSalonsNeeded(salon({insSalonCount:2})),1);
 assert.equal(S.extraSalonsNeeded(salon({insSalonCount:3})),2);
 assert.equal(S.extraSalonsNeeded(salon({insSalonCount:4})),0);
 assert.equal(S.salonStop(salon({insSalonCount:4})),true);assert.equal(S.salonStop(salon({insSalonCount:3})),false);
 assert.equal(S.addressIssues(salon({insSalonCount:3,insExtraSalons:[{l1:'1 A St',postcode:'B1 1AA'}]})).length,1,'the second extra salon has no address');
 const full=salon({insSalonCount:3,insExtraSalons:[{l1:'1 A St',postcode:'B1 1AA'},{l1:'2 B St',postcode:'B2 2BB'},{l1:'3 C St',postcode:'B3 3CC'}]});
 assert.deepEqual(S.addressIssues(full),[]);
 const req=j.apiRequest({kind:'membership',contact,answers:full});
 assert.equal(req.insurance.insExtraSalons.length,2,'one address per extra salon, no more');
});

test('limits stop at the point of typing, from the portal definitions',async()=>{
 const j=await journey();
 const a=salon({insSalonCount:2});
 const field=j.config('membership',a).flatMap(s=>s.fields).find(f=>f.name==='insSalonCount');
 assert.equal(field.stopAbove,3);
 assert.match(S.limitIssue(field,4),/unable to offer you a quote/);
 assert.equal(S.limitIssue(field,3),'');assert.equal(S.limitIssue(field,''),'');
 const jj={kind:'membership',contact,step:1,answers:a,v12Errors:{}};
 assert.equal(j.input(jj,{dataset:{v12Field:'insSalonCount'},value:'4'}),true);
 assert.match(jj.v12Errors.insSalonCount,/unable to offer you a quote/,'refused as it is typed');
 assert.match(jj.formError,/unable to offer you a quote/);
 j.input(jj,{dataset:{v12Field:'insSalonCount'},value:'3'});
 assert.equal(jj.v12Errors.insSalonCount,undefined);
 assert.match(S.limitIssue({type:'number',max:10},11),/most that can be entered/);
});

test('a declaration answered No is shown on the review and keeps the payment link locked with the reason',async()=>{
 const j=await journey();
 const statements=window.BGR2Staff.DECLARATION_STATEMENTS;
 assert.equal(statements.length,7);
 const a=base({insDecl1:'agree',insDecl2:'disagree',insDecl3:'agree',insDecl6:'disagree'});
 const issues=S.declarationIssues(a,statements);
 assert.deepEqual(issues.map(i=>i.index),[1,5]);
 // A quote that is otherwise payable.
 const q={payable:true,totalPence:11000,lines:[{name:'Insurance - Medical malpractice',quantity:1,unitPence:11000,totalPence:11000}]};
 const jj={kind:'membership',contact,answers:a,step:99,liveQuote:{quote:q}};
 jj.lastQuoteInputs=JSON.stringify(j.apiRequest(jj));
 const lock=R.linkLock(jj,jj.lastQuoteInputs);
 assert.equal(lock.locked,true);assert.match(lock.reason,/declaration 2, declaration 6/);assert.match(lock.reason,/manager must clear it/);
 assert.equal(R.quoteState(jj,jj.lastQuoteInputs).id,'referred');
 const html=j.render(jj);
 assert.match(html,/Declarations answered No/);
 assert.match(html,new RegExp(statements[1].slice(0,40).replace(/[()]/g,'.')));
 assert.match(html,/r2-link-locked/);
 // Answered Yes (agree) everywhere: the link is open.
 const ok={...jj,answers:base({insDecl1:'agree',insDecl2:'agree',accepted:true})};ok.lastQuoteInputs=JSON.stringify(j.apiRequest(ok));
 assert.equal(R.linkLock(ok,ok.lastQuoteInputs).locked,false);
 assert.doesNotMatch(j.render(ok),/Declarations answered No/);
});

test('the tab shows Referred while a journey quote is referred, and keeps a referred record referred',()=>{
 const t=Shell.createTabs({storage:{getItem:()=>null,setItem(){},removeItem(){}}});
 const tab=t.open({entity:'Contacts',id:'1011174000000000001',contactId:'1011174000000000001'}).tab;
 const rec=t.open({entity:'Insurance_Policy',id:'1011174000000000009',contactId:'1011174000000000001',referred:true}).tab;
 // The shell sets referred from the journey quote and the record together.
 t.setReferred(tab.key,true);assert.match(Shell.stripHtml(t,false),/r2-referred/);
 t.setReferred(tab.key,false||Boolean(tab.referredRecord));
 assert.equal(tab.referred,false);assert.equal(rec.referredRecord,true);
 assert.match(Shell.stripHtml(t,false),/r2-referred/,'the referred policy tab still shows it');
});

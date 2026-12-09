'use strict';
// Round 2, phase B: the journey step rules (W3) and the review, quote and payment rules (W5).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const R=require('../app/r2-review.js');
const APP=path.resolve(__dirname,'../app');

// The journey module is an ES module that registers itself on window.
let J;
async function journey(){
 if(J)return J;
 globalThis.window=globalThis.window||{};globalThis.window.BGR2Review=R;
 await import(pathToFileURL(path.join(APP,'v12-journeys.js')).href);
 J=globalThis.window.BGJourney12;return J;
}
const contact={id:'1011174000000000001',First_Name:'Alice',Last_Name:'Test',Email:'alice@example.test'};
const answers=(x={})=>({country:'France',interests:['hair','beauty'],start:R.todayISO(),firstName:'Alice',lastName:'Test',email:'alice@example.test',tradingName:'Alice Brows',mobile:'07700 900123',address1:'1 High Street',town:'Leeds',postcode:'LS1 1AB',...x});
const fields=steps=>steps.flatMap(s=>s.fields||[]);

test('step 1 has the fixed interests list and the start date, and no primary branch',async()=>{
 const j=await journey();
 const about=j.config('membership',answers())[0];
 const names=about.fields.map(f=>f.name);
 assert.ok(names.includes('interests')&&names.includes('start'));
 assert.ok(!names.includes('branch'),'no primary branch question');
 assert.deepEqual(about.fields.find(f=>f.name==='interests').options.map(o=>o.label),['Hair','Beauty','Nails','Holistic']);
 const start=about.fields.find(f=>f.name==='start');
 assert.equal(start.caption,'This can only be amended with management approval');
 assert.equal(start.required,true);
});

test('the branch follows the interests in the Guild order and goes to the quote request',async()=>{
 const j=await journey();
 assert.equal(R.branchOf({interests:['hair','nails']}),'nails');
 assert.equal(R.branchOf({interests:['hair','holistic','beauty']}),'beauty');
 const req=j.apiRequest({kind:'membership',contact,answers:answers({interests:['hair','nails']})});
 assert.equal(req.branch,'nails');
 assert.equal(req.interests,'hair,nails');
 assert.equal(req.start,R.todayISO());
 assert.equal(req.contactId,contact.id);
});

test('start date: today to 30 days ahead, with the dates refused outside that',()=>{
 const now=()=>Date.parse('2026-12-10T12:00:00Z');
 assert.deepEqual(R.startWindow(now),{min:'2026-12-10',max:'2027-01-09'});
 assert.equal(R.startIssue('2026-12-10',now),'');
 assert.equal(R.startIssue('2027-01-09',now),'');
 assert.match(R.startIssue('2026-12-09',now),/past/);
 assert.match(R.startIssue('2027-01-10',now),/30 days/);
 assert.match(R.startIssue('',now),/Enter/);
});

test('application type is set by the route, payment frequency is not on the details step, and mobile is required',async()=>{
 const j=await journey();
 const steps=j.config('membership',answers());
 const all=fields(steps).map(f=>f.name);
 assert.ok(!all.includes('purchaseType'),'application type is not a question');
 assert.ok(!all.includes('billing'),'payment frequency moves to the review page');
 assert.equal(fields(steps).find(f=>f.name==='mobile').required,true);
 assert.equal(R.purchaseTypeOf({}),'new');
 assert.equal(R.purchaseTypeOf({previousId:'1',changeType:'renewal'}),'renewal');
 assert.equal(R.purchaseTypeOf({previousId:'1',changeType:'upgrade'}),'upgrade');
});

test('the address lookup is on the details step and a missing field is named',async()=>{
 const j=await journey();
 const details=j.config('membership',answers()).find(s=>s.id==='details');
 assert.ok(details.fields.some(f=>f.type==='addresslookup'));
 const jj={kind:'membership',contact,step:0,answers:answers({interests:[]}),v12Errors:{}};
 assert.equal(j.advance(jj,1),false);
 assert.match(jj.formError,/Please complete: .*interested/i);
});

test('several ways of working are allowed and sent as a list',async()=>{
 const j=await journey();
 const a=answers({country:'United Kingdom',insuranceRequired:'yes',working:['insSalon','insMobile']});
 const working=j.config('membership',a).find(s=>s.id==='working').fields[0];
 assert.equal(working.type,'multi');
 const req=j.apiRequest({kind:'membership',contact,answers:a});
 assert.deepEqual(req.answers.working,['insSalon','insMobile']);
 assert.throws(()=>j.apiRequest({kind:'membership',contact,answers:answers({country:'United Kingdom',insuranceRequired:'yes',working:[]})}),/at least one way of working/);
 assert.deepEqual(R.workingList('insSalon'),['insSalon'],'an older draft kept one value');
});

test('the membership declaration is one line with three links',async()=>{
 const j=await journey();
 const terms=j.config('membership',answers()).find(s=>s.id==='terms');
 const f=terms.fields[0];
 assert.equal(f.label,'Do you agree to our Terms of Business, Privacy Policy and Guild Code of Ethics which can all be found on our website at beautyguild.com?');
 assert.deepEqual(Object.keys(f.links),['Terms of Business','Privacy Policy','Guild Code of Ethics']);
 for(const u of Object.values(f.links))assert.match(u,/^https:\/\//);
});

test('the two treatment declarations are always shown on the insurance business step',async()=>{
 const j=await journey();
 const a=answers({country:'United Kingdom',insuranceRequired:'yes',working:['insMobile']});
 const names=fields(j.config('membership',a)).map(f=>f.name);
 assert.ok(names.includes('insQualifiedForTreatments'));
 assert.ok(names.includes('insPatchTesting'));
});

test('quote lines read "1 × £55.00", never "× 1£55.00"',()=>{
 assert.equal(R.qtyText(1,5500),'1 × £55.00');
 assert.equal(R.qtyText(3,1250),'3 × £12.50');
 const v=R.lineView({name:'Membership',quantity:2,unitPence:5500,totalPence:11000});
 assert.deepEqual(v,{name:'Membership',qty:'2 × £55.00',total:'£110.00'});
 assert.doesNotMatch(R.qtyText(1,5500),/×\s*1£/);
});

test('the quote state line: not quoted, out of date, verified, referred, link sent, paid',()=>{
 const q=(x={})=>({quote:{payable:true,totalPence:5500,...x}});
 assert.equal(R.quoteState({},'a').id,'not-quoted');
 assert.equal(R.quoteState({liveQuote:q(),lastQuoteInputs:'a'},'a').id,'verified');
 assert.equal(R.quoteState({liveQuote:q(),lastQuoteInputs:'a'},'b').id,'out-of-date');
 assert.equal(R.quoteState({liveQuote:q({blocked:{reasons:['x']},payable:false}),lastQuoteInputs:'a'},'a').id,'referred');
 assert.equal(R.quoteState({liveQuote:q(),lastQuoteInputs:'a',paymentLink:'https://checkout.stripe.com/c/pay/cs_test_x'},'a').id,'link-sent');
 assert.equal(R.quoteState({liveQuote:q(),paid:true},'a').id,'paid');
});

test('the payment link is locked with the reason: no quote, stale quote, referral, discount, no terms; an uncleared referral can be retried',()=>{
 const base={liveQuote:{quote:{payable:true,totalPence:5500}},lastQuoteInputs:'a',answers:{accepted:true}};
 assert.deepEqual(R.linkLock(base,'a'),{locked:false,reason:''});
 assert.match(R.linkLock({},'a').reason,/Calculate a quote/);
 assert.match(R.linkLock(base,'b').reason,/Recalculate/);
 const referred=R.linkLock({...base,liveQuote:{quote:{payable:false,blocked:{riskMessage:'Needs the Insurance team.'}}}},'a');
 assert.equal(referred.locked,true);assert.equal(referred.reason,'Needs the Insurance team.');
 assert.match(R.linkLock({...base,discountedQuote:true},'a').reason,/voucher or code discount/);
 assert.match(R.linkLock({...base,answers:{}},'a').reason,/Terms of Business/);
 const server=R.linkLock({...base,referralLock:'This policy has a referral that a manager has not cleared yet.'},'a');
 assert.deepEqual([server.locked,server.retry],[true,true]);
});

test('one confirmation only: the declarations tick is the terms confirmation',()=>{
 assert.equal(R.termsConfirmed({accepted:true}),true);
 assert.equal(R.termsConfirmed({insEthicsAccepted:'yes'}),true);
 assert.equal(R.termsConfirmed({}),false);
 const html=fs.readFileSync(path.join(APP,'v12-journeys.js'),'utf8');
 assert.doesNotMatch(html,/staff-customer-accepted/,'the second tick is gone');
});

test('the payment link always carries an explicit start date (P3c), and the referral policy when one is known',()=>{
 const now=()=>Date.parse('2026-12-10T09:00:00Z');
 const a={accepted:true};
 assert.equal(R.linkRequest({service:'membership'},a,now).start,'2026-12-10','today when the agent never set one');
 assert.equal(R.linkRequest({service:'insurance',start:''},{...a,start:'2026-12-15'},now).start,'2026-12-15');
 assert.equal(R.linkRequest({service:'insurance',start:'2026-12-20'},a,now).start,'2026-12-20');
 assert.equal(R.linkRequest({},{...a,referralPolicyId:'1011174000000000900'},now).policyId,'1011174000000000900');
 assert.equal(R.linkRequest({},{},now).accepted,'');
 assert.equal(R.linkRequest({},a,now).accepted,'yes');
});

test('the call recording pop-ups say what the Guild asked, before the link and when paid',()=>{
 assert.match(R.RECORDING.before.body,/turn off the call recording/);
 assert.match(R.RECORDING.after.body,/turn the call recording back on/);
 assert.equal(R.RECORDING.after.no,undefined,'the paid notice has one button');
 const w=fs.readFileSync(path.join(APP,'widget.js'),'utf8');
 const pay=w.slice(w.indexOf("action==='journey-payment'"),w.indexOf("action==='journey-refresh-payment'"));
 assert.ok(pay.indexOf('confirmDialog(R.RECORDING.before)')>0,'asked before the link is made');
 assert.ok(pay.indexOf('confirmDialog(R.RECORDING.before)')<pay.indexOf("call('payment_link'"),'and only then is the link made');
 assert.match(w,/confirmDialog\(R\.RECORDING\.after\)/);
});

test('review sections are readable, carry the step to edit, and skip empty answers',async()=>{
 const j=await journey();
 const steps=j.config('membership',answers());
 const secs=R.reviewSections(steps,answers({interests:['hair','nails'],county:''}),()=>true);
 const about=secs.find(s=>s.id==='about');
 assert.equal(about.step,0);
 assert.equal(about.rows.find(r=>r.label==='What are you interested in?').value,'Hair, Nails','labels, not internal values');
 assert.ok(!secs.some(s=>s.rows.some(r=>r.name==='county')),'a blank answer is not listed');
 assert.ok(secs.every(s=>s.rows.every(r=>!/^ins[A-Z]/.test(r.label))),'no internal names');
});

test('polling watches payment-status until paid, stops when expired or cancelled, and survives an error',async()=>{
 const seen=[];let n=0;
 const paid=await R.pollPayment({call:async(a,b)=>{seen.push([a,b]);n+=1;return {payment:{status:n<3?'waiting':'paid',paid:n>=3}};},link:'https://checkout.stripe.com/c/pay/cs_test_abc123456',wait:async()=>{}});
 assert.equal(paid.paid,true);assert.equal(n,3);
 assert.deepEqual(seen[0],['payment_status',{sessionId:'cs_test_abc123456'}],'the session id, never the whole link');
 const expired=await R.pollPayment({call:async()=>({payment:{status:'expired',paid:false}}),link:'https://checkout.stripe.com/c/pay/cs_test_xyz123',wait:async()=>{}});
 assert.equal(expired.expired,true);
 let calls=0;const flaky=await R.pollPayment({call:async()=>{calls+=1;if(calls===1)throw new Error('down');return {payment:{status:'paid',paid:true}};},link:'https://checkout.stripe.com/c/pay/cs_test_xyz123',wait:async()=>{}});
 assert.equal(flaky.paid,true);
 let stop=false;const cancelled=await R.pollPayment({call:async()=>{stop=true;return {payment:{status:'waiting',paid:false}};},link:'https://checkout.stripe.com/c/pay/cs_test_xyz123',wait:async()=>{},cancelled:()=>stop});
 assert.equal(cancelled.cancelled,true);
 const limited=await R.pollPayment({call:async()=>({payment:{status:'waiting',paid:false}}),link:'https://checkout.stripe.com/c/pay/cs_test_xyz123',wait:async()=>{},maxTries:3});
 assert.equal(limited.timedOut,true);
});

test('the review page renders once: sections, one quote, billing on the page, and a locked link that explains itself',async()=>{
 const j=await journey();
 const q={quote:{service:'Membership',payable:false,blocked:{riskMessage:'Needs the Insurance team.'},totalPence:5500,lines:[{name:'Associate membership',quantity:1,unitPence:5500,totalPence:5500}]}};
 const a=answers({country:'United Kingdom',insuranceRequired:'no',billing:'annual'});
 const html=j.render({kind:'membership',contact,answers:a,step:99,liveQuote:q,lastQuoteInputs:JSON.stringify(j.apiRequest({kind:'membership',contact,answers:a}))});
 assert.match(html,/Review and quote/);
 assert.match(html,/1 × £55\.00/);
 assert.equal((html.match(/Quoted total/g)||[]).length,1,'the quote is shown once');
 assert.match(html,/data-v12-bill="monthly"/);
 assert.match(html,/r2-link-locked/);
 assert.match(html,/Needs the Insurance team\./);
 assert.match(html,/data-action="journey-jump"/);
 assert.match(html,/data-action="journey-quote"/);
 assert.match(html,/Referred/);
 assert.match(html,/For <strong>Alice Test<\/strong>/);
 // Out of date: the answers changed after the quote.
 const stale=j.render({kind:'membership',contact,answers:{...a,billing:'monthly'},step:99,liveQuote:q,lastQuoteInputs:'something else'});
 assert.match(stale,/Quote out of date/);
 assert.match(stale,/r2-btn-calc is-stale/);
});

test('changing monthly or annual on the review makes the quote out of date',async()=>{
 const j=await journey();
 const jj={kind:'membership',contact,step:99,answers:answers({country:'United Kingdom',insuranceRequired:'no',billing:'annual'}),liveQuote:{quote:{payable:true}},paymentLink:'x'};
 assert.equal(j.click(jj,{dataset:{v12Bill:'monthly'}}),true);
 assert.equal(jj.answers.billing,'monthly');
 assert.equal(jj.liveQuote,null);assert.equal(jj.paymentLink,'');
});

test('the portal definitions are the refreshed snapshot and the widget serves no .mjs',()=>{
 assert.ok(fs.existsSync(path.join(APP,'portal-defs/policyLinks.js')));
 assert.ok(fs.existsSync(path.join(APP,'portal-defs/logic.js')));
 assert.ok(!fs.existsSync(path.join(APP,'portal-defs/logic.mjs')));
 const html=fs.readFileSync(path.join(APP,'index.html'),'utf8');
 assert.ok(html.indexOf('r2-review.js')<html.indexOf('v12-journeys.js'),'the review rules load before the journey module');
 assert.match(html,/r2-review\.css/);
});

test('a voucher or waiver quote sends the saved draft journey id as applicationId, and asks to save first when there is none',()=>{
 const src=fs.readFileSync(path.join(APP,'widget.js'),'utf8');
 const at=src.indexOf("action==='journey-quote'");
 const block=src.slice(at,at+2600);
 assert.match(block,/payload\.voucherCode\|\|payload\.waivers\?\.length/);
 assert.match(block,/j\.remote\?\.journeyId/);
 assert.match(block,/payload\.applicationId=ref/);
 assert.match(block,/Save to CRM first/);
});

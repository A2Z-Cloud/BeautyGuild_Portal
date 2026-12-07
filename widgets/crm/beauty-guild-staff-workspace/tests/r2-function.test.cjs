'use strict';
// The CRM custom function (staff_api_call.deluge) and the widget agree: every action, method, route, path id and query field.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const S=require('../app/r2-sections.js');
const ROOT=path.resolve(__dirname,'..');
const deluge=fs.readFileSync(path.join(ROOT,'staff_api_call.deluge'),'utf8');

// Parse the function's action blocks.
function parse(){
 const out={};
 const re=/(?:else )?if\(action == "([a-z_]+)"\)\n\{([\s\S]*?)\n\}/g;
 let m;
 while((m=re.exec(deluge))){
  const b=m[2];
  out[m[1]]={method:(b.match(/method = "([A-Z]+)"/)||[])[1],route:(b.match(/route = "([^"]+)"/)||[])[1],path:((b.match(/path_names = "([^"]*)"/)||[])[1]||'').split(',').filter(Boolean),query:((b.match(/query_specs = "([^"]*)"/)||[])[1]||'').split(',').filter(Boolean).map(x=>x.split(':')[0])};
 }
 return out;
}
const F=parse();

test('the function has every action the widget uses, with the same method, route and query fields',()=>{
 assert.ok(Object.keys(F).length>=46,'all actions parsed: '+Object.keys(F).length);
 for(const [name,def] of Object.entries(S.ACTIONS)){
  assert.ok(F[name],name+' is in the function');
  assert.equal(F[name].method,def.method,name+' method');
  assert.equal(F[name].route,def.route,name+' route');
  assert.deepEqual([...F[name].query].sort(),[...(def.query||[])].sort(),name+' query fields');
 }
 // Every call the widget code makes names an action the function knows.
 const src=['widget.js','v12-journeys.js','staff-addons.js','r2-sections.js','r2-review.js','r2-shell.js'].map(f=>fs.readFileSync(path.join(ROOT,'app',f),'utf8')).join('\n');
 const used=new Set([...src.matchAll(/(?:call|BGStaffApi\.call)\('([a-z_]+)'/g)].map(m=>m[1]));
 for(const a of Object.values(S.OPS))used.add(a.action);
 for(const s of S.SECTIONS)for(const [a] of s.load('1011174000000000001',{}))used.add(a);
 used.delete('ping');used.delete('me');
 for(const a of used)assert.ok(F[a],'the widget calls '+a+' but the function does not have it');
});

test('the old actions are unchanged and nothing is open: an unknown action is refused',()=>{
 const was={quote:['POST','/staff/quote'],save_revision:['POST','/staff/insurance-change/revision'],payment_link:['POST','/staff/payment-link'],membership_options:['GET','/staff/membership-options'],cover:['GET','/staff/cover'],drafts_save:['POST','/staff/drafts'],drafts_list:['GET','/staff/drafts'],drafts_get:['GET','/staff/drafts'],drafts_update:['PUT','/staff/drafts'],drafts_discard:['DELETE','/staff/drafts'],accreditation_submit:['POST','/staff/drafts/accreditation/submit'],cancellation_quote:['POST','/staff/cancellation/quote'],cancellation_confirm:['POST','/staff/cancellation'],cancellation_retry:['POST','/staff/cancellation/retry'],renewal_rate:['POST','/staff/renewal/rate'],ping:['GET','/staff/ping'],me:['GET','/staff/me']};
 for(const [a,[m,r]] of Object.entries(was))assert.deepEqual([F[a].method,F[a].route],[m,r],a);
 assert.deepEqual(F.drafts_get.path,['service','id']);assert.deepEqual(F.drafts_get.query,['contactId']);
 assert.match(deluge,/"UNKNOWN_ACTION"/);
 assert.match(deluge,/string standalone\.staff_api_call\(String action,String body,String params\)/);
 // The identity, time, nonce and signature lines are the ones already in the CRM.
 for(const line of ['user_response = zoho.crm.invokeConnector("crm.getusers",Map());','body_hash = zoho.encryption.sha256(body,"hex");','signature = zoho.encryption.hmacsha256(secret,to_sign,"hex");','to_sign = method + nl + route + nl + body_hash + nl + time + nl + nonce + nl + user_id;'])assert.ok(deluge.includes(line),line);
});

test('an unreachable portal is reported, not thrown, and every call has its own nonce',()=>{
 // The time call and the final request are each inside try and catch, and a null answer is handled.
 const timeBlock=deluge.slice(deluge.indexOf('time_response = Map();'),deluge.indexOf('time = time_response.get("serverTime")'));
 assert.match(timeBlock,/try\n\{[\s\S]*\/staff\/time[\s\S]*\}\ncatch \(e\)/);
 assert.match(timeBlock,/time_response == null \|\| time_response\.get\("serverTime"\) == null/);
 assert.ok(deluge.indexOf('time = time_response.get("serverTime").toLong()')>deluge.indexOf('time_response.get("serverTime") == null'),'the null check comes before toLong');
 const last=deluge.slice(deluge.indexOf('\nresponse = Map();'));
 assert.match(last,/try\n\{[\s\S]*type :GET[\s\S]*type :DELETE[\s\S]*type :PUT[\s\S]*type :POST[\s\S]*\}\ncatch \(e\)/);
 assert.match(last,/if\(response == null\)/);
 assert.equal((deluge.match(/"STAFF_API_UNREACHABLE"/g)||[]).length,4);
 // The nonce seed carries the action and the final route, after the route is built.
 const seed=deluge.match(/nonce_seed = (.*);/)[1];
 assert.match(seed,/\+ action \+ ":" \+ route/);
 assert.ok(deluge.indexOf('nonce_seed =')>deluge.indexOf('route = route + query;'),'built after the query is added to the route');
 // A portal answer is passed on untouched.
 assert.match(last,/return response;\n\}\n?$/);
});

test('path ids and query values are checked in the function by type, optional fields may be missing, nothing else gets through',()=>{
 for(const t of ['id','rid','kind','path','session','ref','text'])assert.match(deluge,new RegExp('t == "'+t+'"'),t);
 assert.match(deluge,/v\.matches\("\[0-9\]\{10,25\}"\) \|\| v == "current"/);
 assert.match(deluge,/cs_\(test\|live\)_\[A-Za-z0-9\]\{6,200\}/);
 assert.match(deluge,/if\(t\.endsWith\("\?"\)\)/);
 assert.match(deluge,/continue;/);
 assert.match(deluge,/route\.replaceAll\(":" \+ p,v\)/);
 // Encoded one way, because the signature covers the exact text that is sent.
 assert.match(deluge,/urlEncode\(v\)\.replaceAll\("\\\\\+","%20"\)/);
 // Every action with a placeholder in its route lists it in path_names.
 for(const [a,f] of Object.entries(F))for(const [,name] of f.route.matchAll(/:([A-Za-z]+)/g))assert.ok(f.path.includes(name),a+' :'+name);
 // A GET or DELETE never signs a body.
 assert.match(deluge,/if\(method == "GET" \|\| method == "DELETE"\)\n\{\n\tbody = "";/);
});

// The widget's own argument builder, loaded the way the page loads it.
function load(){
 const w={ZOHO:undefined};
 const el=()=>({addEventListener(){},querySelectorAll:()=>[],dataset:{}});
 vm.runInNewContext(fs.readFileSync(path.join(ROOT,'app/staff-api-test.js'),'utf8'),{window:w,document:{getElementById:()=>null,querySelectorAll:()=>[],addEventListener(){}},console,JSON,Object,Set,Error,String,Promise});
 return w.BGStaffApi;
}
test('the widget sends GET and DELETE fields, and the ids in a route, as params',()=>{
 const api=load();
 const get=api.buildArgs('contact_profile',{contactId:'1011174000000000001'});
 assert.deepEqual(JSON.parse(get.params),{contactId:'1011174000000000001'});assert.equal(get.body,'');
 const docs=api.buildArgs('documents',{contactId:'1011174000000000001',kind:'membership',recordId:'current',path:'a.b'});
 assert.deepEqual(JSON.parse(docs.params),{contactId:'1011174000000000001',kind:'membership',recordId:'current',path:'a.b'});
 const st=api.buildArgs('payment_status',{sessionId:'cs_test_abc123456'});
 assert.deepEqual(JSON.parse(st.params),{sessionId:'cs_test_abc123456'});
 // A PUT with ids in its path keeps its body and also sends the ids.
 const put=api.buildArgs('school_venue_pin',{contactId:'1',schoolId:'1000000000301',venueId:'1000000000402',latitude:'53.9',longitude:'-1.6',reason:'x'});
 assert.equal(JSON.parse(put.params).venueId,'1000000000402');assert.equal(JSON.parse(put.body).latitude,'53.9');
 const upd=api.buildArgs('drafts_update',{contactId:'1',service:'membership',id:'1000000000009',answers:{a:1},revision:3});
 assert.deepEqual(JSON.parse(upd.params),{contactId:'1',service:'membership',id:'1000000000009',revision:'3'},'nested answers stay out of params');
 assert.equal(JSON.parse(upd.body).answers.a,1);
 // A plain POST has a body and no params: a large body is not sent twice.
 const post=api.buildArgs('contact_profile_save',{contactId:'1011174000000000001',reason:'x',details:{a:1}});
 assert.equal(post.params,'');assert.equal(JSON.parse(post.body).details.a,1);
 const up=api.buildArgs('document_upload',{dataBase64:'AAAA'.repeat(100)});assert.equal(up.params,'');
 assert.equal(api.buildArgs('ping').body,'');
});

test('every action the function reads params for is on the widget list, and every GET or DELETE has no body',()=>{
 const src=fs.readFileSync(path.join(ROOT,'app/staff-api-test.js'),'utf8');
 const list=name=>new Set([...src.match(new RegExp('const '+name+'=new Set\\(\\[([^\\]]*)\\]\\)'))[1].matchAll(/'([a-z_]+)'/g)].map(m=>m[1]));
 const P=list('PARAM_ACTIONS'),B=list('BODYLESS');
 for(const [a,f] of Object.entries(F)){
  const needsParams=f.query.length>0||f.path.length>0;
  if(needsParams)assert.ok(P.has(a)||a==='drafts_list',a+' must send params');
  if(f.method==='GET'||f.method==='DELETE')assert.ok(B.has(a),a+' is bodyless');
  else assert.ok(!B.has(a),a+' keeps its body');
 }
});

test('the function file and its notes are in the widget folder for Meghana',()=>{
 const doc=fs.readFileSync(path.join(ROOT,'STAFF-API-ACTIONS-R2.md'),'utf8');
 assert.match(doc,/staff_api_call\.deluge/);
 assert.match(doc,/params/);
});

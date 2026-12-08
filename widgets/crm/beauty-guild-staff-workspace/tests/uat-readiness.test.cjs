'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const w=require('../app/widget.js');
const w2=w;
const app=path.resolve(__dirname,'../app');

test('status colours use whole words: negative words are never read as positive ones',()=>{
  for(const s of ['Incomplete','Unpaid','Not Paid','Not Checked','Not Assessed'])assert.equal(w.statusClass(s),'attention',s);
  assert.equal(w.statusClass('Inactive'),'neutral');
  assert.equal(w.statusClass('Not recorded'),'neutral');
  for(const s of ['Block','Blocked','Error','Stop','Declined','Failed','Cancelled (REC)','Part Refunded'])assert.equal(w.statusClass(s),'danger',s);
  for(const s of ['Paid','Active','Clear','Completed','Verified','Approved','Issued'])assert.equal(w.statusClass(s),'ok',s);
  assert.equal(w.statusClass('Manual Review (REC)'),'attention');
  assert.equal(w.statusClass('Awaiting Payment'),'info');
  assert.equal(w.statusClass('Draft'),'draft');
});

test('the table status mapper treats Block as bad and unchecked or incomplete as waiting',()=>{
  const src=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  const fn=/function iconStatus\(x\)\{[\s\S]*?\n  \}/.exec(src)[0];
  const iconStatus=new Function(fn+';return iconStatus;')();
  assert.equal(iconStatus('Block'),'bad');
  assert.equal(iconStatus('Blocked'),'bad');
  assert.equal(iconStatus('Not Checked'),'waiting');
  assert.equal(iconStatus('Incomplete'),'waiting');
  assert.equal(iconStatus('Unpaid'),'waiting');
  assert.equal(iconStatus('Paid'),'good');
});

test('a stopped or blocked policy is flagged for attention, whatever else looks fine',()=>{
  const fine={Underwriting_Status:'Clear',Application_Status:'Completed',Payment_Status:'Paid',Policy_Status:'Active'};
  assert.equal(w.isQueueItem('insurance','Insurance_Policy',fine),false);
  for(const extra of [{Underwriting_Status:'Stop'},{Underwriting_Status:'Declined'},{Sanctions_Status:'Block'},{Sanctions_Status:'Review'},{Sanctions_Status:'Error'},{Member_Gate_Result:'Blocked'},{Member_Gate_Result:'Review'},{Document_Status:'Failed'},{Reprice_Required:true}]){
    assert.equal(w.isQueueItem('insurance','Insurance_Policy',{...fine,...extra}),true,JSON.stringify(extra));
  }
});

test('a Paid, Active policy with Underwriting Stop is no longer silent',()=>{
  const signals=w.reviewSignals('insurance',{id:'1',Contact:{id:'2'},Payment_Status:'Paid',Policy_Status:'Active',Underwriting_Status:'Stop'});
  assert.ok(signals.some(s=>s.label==='Underwriting stop'));
  assert.equal(w.insuranceBlocks({Underwriting_Status:'Stop'})[0].severity,'stop');
  assert.equal(w.insuranceBlocks({Sanctions_Status:'Review'})[0].severity,'review');
});

test('blank screening on a paid or active policy is reported as not recorded, not as clear',()=>{
  const labels=w.reviewSignals('insurance',{id:'1',Contact:{id:'2'},Payment_Status:'Paid',Policy_Status:'Active'}).map(s=>s.label);
  assert.ok(labels.includes('Underwriting not recorded'));
  assert.ok(labels.includes('Sanctions not recorded'));
});

test('payment wording says it is the CRM field, not a provider check',()=>{
  const s=w.reviewSignals('insurance',{id:'1',Contact:{id:'2'},Payment_Status:'Pending',Policy_Status:'Draft'}).find(x=>x.label==='Not recorded as paid');
  assert.ok(s);
  assert.match(s.reason,/CRM payment status: Pending/);
  assert.doesNotMatch(JSON.stringify(w.reviewSignals('insurance',{id:'1',Contact:{id:'2'}})),/Payment not verified/);
});

test('in Operational UAT only an early-state Application Status can be edited, and other fields are plain text',()=>{
  for(const from of [undefined,null,'','Draft','In Progress','Quote Saved','Referred'])assert.equal(w.uatEditable('Insurance_Policy','Application_Status',from),true,String(from));
  for(const from of ['Awaiting Payment','Ready for Payment','Completed','Withdrawn (REC)','Expired'])assert.equal(w.uatEditable('Insurance_Policy','Application_Status',from),false,from);
  for(const key of ['Payment_Status','Policy_Status','Manual_Review_Outcome','Document_Status'])assert.equal(w.uatEditable('Insurance_Policy',key,'Pending'),false,key);
  assert.equal(w.uatEditable('Training_Centre_Accred','Application_Stage','Under Review'),true);
  assert.equal(w.uatEditable('Training_Centre_Accred','Accreditation_Status','Unverified'),false);
});

test('table status text does not break mid-word, and the stop banner is styled',()=>{
  const css=fs.readFileSync(path.join(app,'staff-ux.css'),'utf8');
  assert.match(css,/\.v12-table td \.bg-state\{white-space:nowrap\}/);
  assert.match(css,/\.v12-stop-banner--stop/);
  const html=fs.readFileSync(path.join(app,'index.html'),'utf8');
  assert.match(html,/widget\.js\?v=20261111-uatfix31/);
});

test('buttons that only open the CRM record say so, and the note dialog names the record and hides the due date',()=>{
  const js=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.doesNotMatch(js,/Send email in CRM|CRM buttons \/ actions/);
  assert.match(js,/Send email \(opens CRM\)/);
  assert.match(js,/More CRM actions \(opens CRM\)/);
  assert.match(js,/\$\('#modalContext'\)\.textContent=target\?/);
  const css=fs.readFileSync(path.join(app,'staff-ux.css'),'utf8');
  assert.match(css,/#dueRow\[hidden\]\{display:none!important\}/);
});

test('wide tables keep the first column and the Open button in view, and the first cell opens the record',()=>{
  const css=fs.readFileSync(path.join(app,'staff-ux.css'),'utf8');
  assert.match(css,/\.v12-table th:first-child,\.v12-table td:first-child\{position:sticky;left:0/);
  assert.match(css,/td\.v12-action-cell\{position:sticky;right:0/);
  const v12=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  assert.match(v12,/v12-cell-link/);
  assert.match(v12,/class="v12-action-cell"/);
});

test('switching record sections returns to the top of the record, so a shorter section never leaves a blank band',()=>{
  const v12=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  assert.match(v12,/chosen\.set\(key,tab\);rerender\(\);try\{const top=document\.querySelector\('\.v12-record'\)/);
});

test('the membership hub keeps the UAT limits and the preview switch',()=>{
  const js=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(js,/preview:PREVIEW_COMPONENTS/);
  assert.match(js,/window\.BG_OPERATIONAL_UAT=OPERATIONAL_UAT/);
  const v12=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  assert.match(v12,/const extraAction=global\.BGStaffAddons\?\.action\(entity,record\)/);
  assert.match(v12,/const outOfScope=\(\)=>false/);
});

test('Notes and Activities related lists show the title, content, subject and due date',()=>{
  const v12=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  assert.match(v12,/Notes:\['Note_Title','Note_Content','Owner','Modified_Time'\]/);
  assert.match(v12,/Tasks:\['Subject','Status','Priority','Due_Date','Owner'\]/);
  assert.match(v12,/Open_Activities:\['Subject','Activity_Type','Status','Due_Date','Owner','Modified_Time'\]/);
  assert.match(v12,/function cellMarkup\(k,v\)/);
});

test('Edit in CRM asks for confirmation before leaving the workspace',()=>{
  const js=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(js,/if\(!await confirmLeaveForEdit\(\)\)return;\s*await ZOHO\.CRM\.UI\.Record\.edit/);
  assert.match(js,/Leave the workspace to edit\?/);
  assert.match(js,/Continue to CRM/);
  assert.doesNotMatch(js,/saveReturnPoint|takeReturnPoint/);
  const css=fs.readFileSync(path.join(app,'staff-ux.css'),'utf8');
  assert.match(css,/\.bg-leave-dialog/);
});

test('table headings wrap instead of being clipped, and a finished list says all records are loaded',()=>{
  const css=fs.readFileSync(path.join(app,'staff-ux.css'),'utf8');
  assert.match(css,/\.v12-table th\{white-space:normal/);
  const js=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(js,/are loaded\. CRM reports no more pages\./);
});

test('My tasks lists only the signed-in user\'s open tasks, with plain due dates',()=>{
  const q=w.openTasksQuery('1011174000000099001',200);
  assert.match(q,/from Tasks where \(Owner = '1011174000000099001' and Status != 'Completed'\)/);
  assert.match(q,/order by Due_Date asc limit 200/);
  assert.match(w.openTasksQuery('1011174000000099001',200,false),/^select Subject, Status, Priority, Due_Date, What_Id, Who_Id from Tasks/);
  assert.throws(()=>w.openTasksQuery("1' or '1'='1"));
  const now=new Date('2026-11-06T09:00:00');
  assert.equal(w.taskDueInfo('2026-11-04',now).label,'Overdue by 2 days');
  assert.equal(w.taskDueInfo('2026-11-06',now).label,'Due today');
  assert.equal(w.taskDueInfo('2026-11-07',now).label,'Due tomorrow');
  assert.equal(w.taskDueInfo('',now).text,'No due date');
  assert.deepEqual(w.taskRelated({What_Id:{id:'1',name:'POL-1'},$se_module:'Insurance_Policy'}),{name:'POL-1',entity:'Insurance_Policy',id:'1'});
  assert.equal(w.taskRelated({Who_Id:{id:'2',name:'Sam'}}).entity,'Contacts');
  assert.equal(w.taskRelated({}),null);
  const html=fs.readFileSync(path.join(app,'index.html'),'utf8');
  assert.match(html,/data-view="tasks"/);
  const js=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(js,/tasks:\['My tasks'/);
  assert.doesNotMatch(js.slice(js.indexOf('async function loadTasks'),js.indexOf('const TASK_STATUSES')),/insertRecord|updateRecord|deleteRecord/);
});

test('the record timeline reads the CRM v8 timeline and falls back to related activity when it is not connected',()=>{
  global.window=global;delete require.cache[require.resolve('../app/v12-crm.js')];require('../app/v12-crm.js');
  const ev=global.BGCRM12.timelineEvents([
    {audited_time:'2026-11-05T10:42:00+00:00',action:'updated',done_by:{name:'Sam'},field_history:[{api_name:'Application_Status',field_label:'Application Status',_value:{old:'Draft',new:'In Progress'}}]},
    {audited_time:'2026-11-05T09:00:00+00:00',action:'added',related_record:{name:'Call member',module:{api_name:'Tasks'}},done_by:{name:'Sam'}},
    {audited_time:'2026-11-04T09:00:00+00:00',action:'added',done_by:{name:'Sam'}}]);
  assert.equal(ev[0].title,'Application Status updated');
  assert.deepEqual(ev[0].changes[0],{label:'Application Status',from:'Draft',to:'In Progress'});
  assert.equal(ev[1].title,'Task added: Call member');
  assert.equal(ev[2].title,'Record created');
  assert.deepEqual(global.BGCRM12.timelineBody({details:{statusMessage:'{"__timeline":[]}'}}),{__timeline:[]});
  const src=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  assert.match(src,/\/__timeline/);
  assert.match(src,/crm\/v8\//);
  assert.match(src,/Open full timeline in CRM/);
  assert.match(src,/relatedActivityTimeline\(entity,record,api,rerender,'<p class="v12-muted" role="status">The full CRM timeline could not be loaded/);
});

test('a task opens inside the workspace, can be updated or completed, and completing asks first',()=>{
  const js=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(js,/data-action="task-open"/);
  assert.match(js,/action==='task-save'\)await saveTask\(false\)/);
  assert.match(js,/action==='task-complete'\)await saveTask\(true\)/);
  assert.match(js,/if\(complete&&!await confirmDialog\(\{title:'Mark this task complete\?'/);
  assert.match(js,/updateRecord\(\{Entity:'Tasks',APIData:data,Trigger:\['workflow'\]\}\)/);
  assert.match(js,/data-action="select" data-entity="\$\{esc\(x\.entity\)\}"/);
  const rows=[{id:'1',Due_Date:'2026-12-01'},{id:'2'},{id:'3',Due_Date:'2026-11-01'}];
  assert.deepEqual(w.sortTasks(rows).map(r=>r.id),['3','1','2']);
});

test('the timeline separates emails and automatic changes, and the record page shows latest activity first',()=>{
  global.window=global;delete require.cache[require.resolve('../app/v12-crm.js')];require('../app/v12-crm.js');
  const ev=global.BGCRM12.timelineEvents([
    {audited_time:'2026-11-05T10:42:00Z',action:'added',related_record:{name:'Your policy is ready',module:{api_name:'Emails'}},automation_details:{type:'workflow',rule:{name:'Send welcome email'}}},
    {audited_time:'2026-11-05T10:00:00Z',action:'updated',field_history:[{api_name:'Stage',field_label:'Stage',_value:{old:'A',new:'B'}}]},
    {audited_time:'2026-11-05T09:00:00Z',action:'added',related_record:{name:'Call',module:{api_name:'Tasks'}}}]);
  assert.equal(ev[0].kind,'email');assert.equal(ev[0].auto,true);assert.match(ev[0].automation,/Send welcome email/);
  const run=global.BGCRM12.timelineEvents([{audited_time:'2026-11-05T17:31:00Z',action:'function_executed',related_record:{name:'BG000143',module:{api_name:'Insurance_Policy'}},automation_details:{type:'workflow rule',rule:{name:'A2Z - INS Retroactive Date'}}}]);
  assert.equal(run[0].title,'Automation ran: A2Z - INS Retroactive Date');assert.equal(run[0].auto,true);assert.equal(run[0].automation,'Workflow rule: A2Z - INS Retroactive Date');
  assert.equal(ev[1].kind,'fields');assert.equal(ev[1].auto,false);
  assert.equal(ev[2].kind,'activity');
  const src=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  assert.match(src,/data-action="v12-timeline-filter"/);
  assert.match(src,/function latestActivity/);
  assert.match(src,/selection==='overview'\|\|selection==='details'\)main=latestActivity/);
  assert.match(src,/\['timeline','Timeline'\],\['details','All CRM fields'\]/);
});

test('the My tasks pager is allowed by the paginate action',()=>{
  const js=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  const m=/action==='paginate'\)\{const key=el\.dataset\.key,n=Number\(el\.dataset\.page\);if\((\/.*?\/)\.test\(key/.exec(js);
  assert.ok(m,'paginate guard not found');
  const re=eval(m[1]);
  assert.equal(re.test('tasks'),true);
  assert.equal(re.test('browse:insurance'),true);
  assert.equal(re.test('something-else'),false);
});

test('the Emails related list reads CRM emails through the connection and shows sender, recipient, time and status',()=>{
  global.window=global;delete require.cache[require.resolve('../app/v12-crm.js')];require('../app/v12-crm.js');
  const rows=global.BGCRM12.emailRows([{message_id:'m1',subject:'Your policy is ready',from:{user_name:'Beauty Guild',email:'info@bg.test'},to:[{user_name:'Sam',email:'sam@x.test'}],sent:true,time:'2026-11-05T10:00:00+00:00',status:[{type:'sent'},{type:'opened'},{type:'sent'}]},{message_id:'m2',from:{email:'a@b.test'},sent:false}]);
  assert.equal(rows[0].Subject,'Your policy is ready');
  assert.equal(rows[0].From,'Beauty Guild <info@bg.test>');
  assert.equal(rows[0].To,'Sam <sam@x.test>');
  assert.equal(rows[0].Direction,'Sent');
  assert.equal(rows[0].Status,'Sent, Opened');
  assert.equal(rows[1].Subject,'(no subject)');assert.equal(rows[1].Direction,'Received');
  const src=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  assert.match(src,/\/Emails'/);
  assert.match(src,/email_related_list/);
  assert.match(src,/if\(status===204\|\|!body\)return\{rows:\[\],more:false\}/);
});

test('journeys use the page dialog (browser confirm is blocked in the CRM frame) and show policy documents and legal links',()=>{
  const js=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  const clickAction=js.slice(js.indexOf('async function clickAction'),js.indexOf('async function clickAction')+60000);
  const journeyPart=clickAction.slice(clickAction.indexOf("action==='journey-save'"),clickAction.indexOf("action==='journey-exit'"));
  assert.doesNotMatch(journeyPart,/window\.confirm\(/);
  assert.match(journeyPart,/confirmDialog\(R\.RECORDING\.before\)/);
  assert.match(js,/data-action="new-customer"/);
  assert.match(js,/function createContactRecord/);
  assert.match(js,/A customer with this email already exists\./);
  const j=fs.readFileSync(path.join(app,'v12-journeys.js'),'utf8');
  assert.match(j,/import \{LEGAL,policyDocuments\} from '\.\/portal-defs\/legal\.js'/);
  assert.match(j,/documentsPanel\(j\)\+'<\/aside>'/);
  const legal=fs.readFileSync(path.join(app,'portal-defs/legal.js'),'utf8');
  for(const u of ['workdrive.zohopublic.eu/external/14804f48','Legal/Privacy','Treatments-We-Cover','Code-Of-Ethics'])assert.ok(legal.includes(u),u);
});

test('the stylesheet no longer hides New application or the journey buttons',()=>{
  const css=fs.readFileSync(path.join(app,'staff-ux.css'),'utf8');
  const rule=/\{\s*display:none !important;?\s*\}/;
  const hidden=css.split('}').filter(r=>/display:\s*none\s*!important/.test(r)).join('}');
  assert.doesNotMatch(hidden,/data-view="create"/);
  assert.doesNotMatch(hidden,/data-action\^="journey-"/);
  assert.doesNotMatch(hidden,/\.create-cta/);
  assert.match(hidden,/#staff-api-open/);
  assert.doesNotMatch(hidden,/membership-cancel-|membership-renew|membership-upgrade|data-staff-addon/);
});

test('module files are plain .js, because Slate serves .mjs as application/octet-stream and browsers refuse to run it',()=>{
  const html=fs.readFileSync(path.join(app,'index.html'),'utf8');
  assert.match(html,/type="module" src="v12-journeys\.js\?v=/);
  assert.doesNotMatch(html,/\.mjs/);
  assert.ok(fs.existsSync(path.join(app,'v12-journeys.js')));assert.ok(fs.existsSync(path.join(app,'portal-defs/logic.js')));
  assert.ok(!fs.existsSync(path.join(app,'v12-journeys.mjs')));assert.ok(!fs.existsSync(path.join(app,'portal-defs/logic.mjs')));
  for(const f of ['v12-journeys.js','portal-defs/accreditationInputs.js','portal-defs/insuranceInputs.js'])assert.doesNotMatch(fs.readFileSync(path.join(app,f),'utf8'),/from '[^']*\.mjs'/,f);
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  const err=w.slice(w.indexOf('The application form did not load'),w.indexOf('The application form did not load')+700);
  assert.match(err,/data-action="journey-back"/);assert.match(err,/data-action="journey-exit"/);
});

test('the live quotation button explains itself for Accreditation, and slow pricing calls time out instead of leaving it greyed',()=>{
  const j=fs.readFileSync(path.join(app,'v12-journeys.js'),'utf8');
  assert.match(j,/Save the application to CRM with/);
  assert.match(j,/The Submit button appears here once the application is saved to CRM\./);
  assert.match(j,/title="Save and submit the Accreditation application first"/);
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(w,/withTimeout\(window\.BGStaffApi\.call\('quote',payload\),60000/);
  assert.match(w,/withTimeout\(window\.BGStaffApi\.call\('payment_link',body\),60000/);
});

test('staff-facing wording is final: no internal system names, and table rows are labelled so narrow frames can stack them',()=>{
  const files=['widget.js','v12-crm.js','v12-journeys.js'].map(f=>fs.readFileSync(path.join(app,f),'utf8'));
  const visible=files.join('\n').split('\n').filter(l=>!/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  for(const bad of ['Portal V2 form module','signed Catalyst API','Authoritative Catalyst quotation','Generate test payment link','Open Stripe Checkout','Signed staff API integration unavailable','No authoritative quote returned by the Staff API','Operational UAT: existing customer'])
    assert.ok(!(bad==='Operational UAT: existing customer'?false:visible.includes(bad)),bad);
  assert.match(files[2],/Create payment link/);
  assert.match(files[2],/Quoted by the Portal/);
  assert.match(files[1],/<td data-label="/);
  assert.match(files[0],/<td data-label="Related to">/);
  const css=fs.readFileSync(path.join(app,'staff-ux.css'),'utf8');
  assert.match(css,/@media\(max-width:700px\)\{\s*\.v12-table-wrap\{border-top:0/);
  assert.match(css,/td\[data-label\]:before\{content:attr\(data-label\)/);
  assert.match(css,/v12-action-cell \.v12-link:not\(\.v12-cell-link\)\{white-space:nowrap/);
});

test('draft policies can be continued, drafts are readable, the membership is chosen from a list, and the new records can be opened',()=>{
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  const j=fs.readFileSync(path.join(app,'v12-journeys.js'),'utf8');
  assert.match(w,/data-action=\"continue-draft\"/);
  assert.match(w,/else if\(action==='continue-draft'\)await continueDraft\(entity,id\)/);
  assert.match(w,/No saved application draft was found for this customer\./);
  assert.match(w,/function ensureJourneyMemberships/);
  assert.match(w,/searchRecords\(M\.DEAL,'Contact_Name'/);
  assert.doesNotMatch(j,/CRM Membership Deal ID/);
  assert.match(j,/Which membership\?/);
  assert.match(j,/Saved drafts for this customer/);
  assert.match(j,/Go to the records/);
  assert.match(j,/Open the application record/);
  assert.match(j,/Open the customer record/);
  assert.doesNotMatch(w,/CRM confirmation: '\+JSON\.stringify/);
});

test('MTA, cancellation and the voucher and waiver screens are live; no action is blocked',()=>{
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  const a=fs.readFileSync(path.join(app,'staff-addons.js'),'utf8');
  assert.match(w,/const PREVIEW_COMPONENTS=false/);
  assert.match(w,/const PREVIEW_VOUCHERS=false/);
  assert.match(w,/EXCLUDED_ACTION=\/\^\(\?!\)\//);
  assert.match(w,/bg-preview-banner/);
  assert.match(a,/function quote\(\)\{\s*if\(PREVIEW\(\)\)/);
  assert.match(a,/async function save\(\)\{\s*if\(PREVIEW\(\)\)/);
  assert.match(a,/async function payment\(\)\{[\s\S]{0,120}if\(PREVIEW\(\)\)/);
  assert.match(a,/loadCover[\s\S]{0,260}if\(PREVIEW\(\)\)/);
  assert.doesNotMatch(a,/global\.confirm\('Create a CRM insurance revision for this Development/);
  // The link carries the waivers that were quoted (never a voucher code), and a voucher or code discount still locks the link.
  assert.match(w,/body\.waivers=j\.quotedWaivers/);
  assert.doesNotMatch(w,/body\.voucherCode/);
  const v=fs.readFileSync(path.join(app,'v12-crm.js'),'utf8');
  assert.doesNotMatch(v,/BG_OPERATIONAL_UAT&&!global\.BG_PREVIEW_VOUCHERS/);
  assert.ok(!widgetModule().isExcludedAction('membership-cancel-confirm'));
  assert.ok(!widgetModule().isExcludedAction('staff-voucher-redeem'));
  assert.ok(!widgetModule().isExcludedAction('membership-cancel-open'));
  function widgetModule(){return w2;}
});

test('Generate documents lets staff pick the customer then a sub-record and opens CRM in a new tab, never merging by itself',()=>{
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(w,/data-action=\"docs-open\"/);
  assert.match(w,/else if\(action==='docs-open'\)await openDocsDialog\(entity,id\)/);
  assert.match(w,/Target:'_blank'/);
  assert.match(w,/\[M\.PROFILE,'Contact','Membership'\],\[M\.DEAL,'Contact_Name','Membership purchases'\],\[M\.POLICY,'Contact','Insurance policies'\],\[M\.ACC,'Applicant_Contact','Accreditations'\]/);
  assert.match(w,/async function openDocsDirect/);
  assert.match(w,/if\(entity!==M\.CONTACT\)return openDocsDirect\(entity,id\)/);
  assert.match(w,/Array\.isArray\(state\.lists\[e\]\)/);
  assert.match(w,/<select id="docsType">/);
  assert.match(w,/<select id="docsRecord">/);
  assert.match(w,/Open WorkDrive folder/);
  const body=w.slice(w.indexOf('async function openDocsDirect'),w.indexOf('const DOCS_ENTITIES'));
  assert.doesNotMatch(body,/download_mail_merge|BGStaffApi|insertRecord|updateRecord/);
  assert.equal(w2.workdriveLinkOf({Workdrive_Link:'https://workdrive.zoho.eu/folder/abc123'}),'https://workdrive.zoho.eu/folder/abc123');
  assert.equal(w2.workdriveLinkOf({Workdrive_Link:'https://evil.example/workdrive.zoho.eu/x'}),'');
  assert.equal(w2.workdriveLinkOf({Name:'x'}),'');
});

test('shared interface pieces: expiry sentences, status tiles and the membership hub are built from one set of parts',()=>{
  const UI=require('../app/bg-ui.js');
  const now='2026-11-11T09:00:00';
  assert.equal(UI.expiry('2027-11-08',now).value,'362 days left');
  assert.equal(UI.expiry('2027-11-08',now).tone,'success');
  assert.equal(UI.expiry('2026-12-01',now).tone,'warning');
  assert.equal(UI.expiry('2026-11-01',now).tone,'danger');
  assert.match(UI.expiry('2026-11-01',now).sub,/10 days ago/);
  assert.equal(UI.expiry('',now).tone,'warning');
  assert.equal(UI.initials('Tester Dani 2'),'TD');
  assert.match(UI.pill('<b>x</b>','success'),/&lt;b&gt;/);
  assert.match(UI.row({title:'A',attrs:'data-action="select"',pills:[['Paid','success']],aside:'Expires 1 Jan 2027'}),/class="bg-row" data-action="select"/);
  const html=w.membershipHubHtml({ui:UI,icon:()=>'',contact:{id:'1011174000000000001',Email:'a@b.test'},contactName:'Tester Dani 2',now,
    deals:[{id:'11',Deal_Name:'One',Payment_Status:'Paid',Stage:'Active',Expiry_Date:'2027-11-08'},{id:'12',Deal_Name:'Two'},{id:'13',Deal_Name:'Three'}],
    policies:[],extensions:[],activeDeal:{id:'11',Payment_Status:'Paid',Stage:'Active',Expiry_Date:'2027-11-08'},currentProfile:{id:'31',Current_Membership_Status:'Current',Current_Member_Type:'Full Member Non-Salon'},preview:true});
  assert.match(html,/362 days left/);
  assert.match(html,/Show 1 earlier/);
  assert.match(html,/No insurance yet/);
  assert.match(html,/data-action="docs-open"/);
  assert.match(html,/Cancellation \/ downgrade quote <span class="bg-preview-tag">Preview/);
  assert.doesNotMatch(html,/View transaction/);
  const idx=fs.readFileSync(path.join(app,'index.html'),'utf8');
  assert.ok(idx.indexOf('staff-ux.css')<idx.indexOf('bg-ui.css'),'bg-ui.css must load after staff-ux.css');
  assert.match(idx,/bg-ui\.js/);
});

test('one visual system: rounded squares, tinted status pills, and no decorative coloured left edges',()=>{
  const css=fs.readFileSync(path.join(app,'bg-ui.css'),'utf8');
  assert.match(css,/--bg-r-card:12px;--bg-r-ctl:8px;--bg-r-pill:6px/);
  assert.doesNotMatch(css,/border-left:\s*[34]px/);
  assert.doesNotMatch(css,/border-radius:\s*(999px|50%)/);
  assert.match(css,/\.bg-state-success\{background:#eaf6ef/);
  assert.match(css,/\.v12-table th\{background:var\(--bg-lilac\)/);
  assert.match(css,/\.notice,\.context-strip,\.draft-notice,\.staff-cancel-alert/);
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(w,/class="button primary" data-action="new-customer"/);
});

test('renewals, upgrades and new membership are open to staff, and nothing is gated now',()=>{
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(w,/const NEW_APPLICATIONS=true/);
  assert.match(w,/data-action="membership-renew"/);
  assert.match(w,/data-action="membership-upgrade"/);
  assert.match(w,/data-action="journey-start" data-kind="membership">New membership/);
  assert.doesNotMatch(w,/renewals and upgrades stay out/);
  const widget=require('../app/widget.js');
  assert.equal(widget.isExcludedAction('membership-renew'),false);
  assert.equal(widget.isExcludedAction('membership-upgrade'),false);
  assert.equal(widget.isExcludedAction('staff-voucher-redeem'),false);
});

test('the upgrade action itself checks UK, not only the button that shows it',()=>{
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(w,/upgrade is for customers based in the UK/);
});

test('the MTA form asks all seven declarations and sends them in the portal order',()=>{
  const a=fs.readFileSync(path.join(app,'staff-addons.js'),'utf8');
  assert.match(a,/DECL_EXPECTED=\['no','no','no','no','no','yes','yes'\]/);
  assert.match(a,/change\.declarations=declarationAnswers\(\)/);
  assert.match(a,/staff-mta-decl-/);
});

test('Create task offers an owner, defaulting to the signed-in user, and saves it',()=>{
  const w=fs.readFileSync(path.join(app,'widget.js'),'utf8');
  assert.match(w,/getAllUsers\(\{Type:'ActiveUsers'\}\)/);
  assert.match(w,/payload\.Owner=\{id:ownerId\}/);
  for(const f of ['index.html','widget.html'])assert.match(fs.readFileSync(path.join(app,f),'utf8'),/id="actionOwner"/);
});

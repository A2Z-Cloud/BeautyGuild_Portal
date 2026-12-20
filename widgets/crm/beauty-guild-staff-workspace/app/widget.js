/* Beauty Guild CRM Staff Workspace V1.1 - 21 October 2026.
   Live Zoho CRM SDK, no fake records. Existing native CRM actions remain authoritative.
   V1 writes only authorised Notes and Tasks. Creation/checkout are Coming Soon.
*/
(function () {
  'use strict';
  // Operational UAT is an explicitly limited workspace release. Excluded workflows remain in the source,
  // but are inaccessible from its navigation and delegated actions.
  const OPERATIONAL_UAT=true;
  if(typeof window!=='undefined')window.BG_OPERATIONAL_UAT=OPERATIONAL_UAT;
  // New applications, renewals and upgrades are live for staff (December 2026): they use the same quote, draft and payment routes as the portal. Only the voucher and waiver screens stay gated (EXCLUDED_ACTION).
  const NEW_APPLICATIONS=true;
  // PREVIEW_COMPONENTS covers MTA and cancellation (now false = live). PREVIEW_VOUCHERS covers the voucher and waiver screens (still a preview).
  const PREVIEW_COMPONENTS=false;
  if(typeof window!=='undefined')window.BG_PREVIEW_COMPONENTS=PREVIEW_COMPONENTS;
  // MTA, cancellations and the voucher and waiver screens are live (December 2026, portal P5: a payment link carries a waiver).
  const PREVIEW_VOUCHERS=false;
  if(typeof window!=='undefined')window.BG_PREVIEW_VOUCHERS=PREVIEW_VOUCHERS;
  const EXCLUDED_ACTION=/^(?!)/;
  const isExcludedAction=a=>OPERATIONAL_UAT&&EXCLUDED_ACTION.test(String(a||''));
  const M = Object.freeze({CONTACT:'Contacts',ACCOUNT:'Accounts',PROFILE:'Membership',DEAL:'Deals',ADDON:'Membership_Extension',POLICY:'Insurance_Policy',EXT:'Insurance_Extension',PERSON:'Insured_People',PREMISES:'Insured_Premises',DECLARATION:'Declarations',REVISION:'Policy_Revisions',RISK:'Risk_Screenings',ACC:'Training_Centre_Accred',CENTRE:'Training_Centres',QUAL:'Qualifications',OFFER:'TC_Course_Offering',TUTOR:'Tutor_Relationships',ACCLINK:'Accreditation_Centre_Link',ACCEXT:'Accreditation_Extensions',TASK:'Tasks'});
  const ICON_PATHS={
    'layout-dashboard':'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    'clipboard-list':'<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h6"/>',
    'contact-round':'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M5 17c.7-2 2-3 4-3s3.3 1 4 3M15 9h3M15 13h3"/>',
    'users-round':'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6M17 15a5 5 0 0 1 4 5"/>',
    'shield-check':'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
    'graduation-cap':'<path d="m2 10 10-5 10 5-10 5-10-5Z"/><path d="M6 12v5c3 2 9 2 12 0v-5M22 10v7"/>',
    'plus-circle':'<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    'search':'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    'refresh-cw':'<path d="M20 8a8 8 0 0 0-14-2L4 8m0-5v5h5M4 16a8 8 0 0 0 14 2l2-2m0 5v-5h-5"/>',
    'arrow-up-right':'<path d="M7 17 17 7M8 7h9v9"/>',
    'chevron-right':'<path d="m9 18 6-6-6-6"/>',
    'arrow-left':'<path d="m12 19-7-7 7-7M5 12h14"/>',
    'file-search':'<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-7-7Z"/><path d="M13 2v7h7"/><circle cx="10" cy="15" r="2.5"/><path d="m12 17 2 2"/>',
    'alert-circle':'<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 17h.01"/>',
    'sticky-note':'<path d="M4 3h16v13l-5 5H4V3Z"/><path d="M15 21v-5h5M8 8h8M8 12h5"/>',
    'list-todo':'<rect x="4" y="4" width="4" height="4" rx=".5"/><path d="m5 6 1 1 2-2M12 6h8M5 14h3M12 14h8M5 20h3M12 20h8"/>',
    'link':'<path d="M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2"/>',
    'file-plus':'<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-7-7Z"/><path d="M13 2v7h7M12 13v6M9 16h6"/>'
  };
  function icon(name){return '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(ICON_PATHS[name]||ICON_PATHS['file-search'])+'</svg>';}
  function installStaticIcons(){document.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon);});}
  const VIEW_TITLES={processing:['Staff Workspace','Applications and customer records'],overview:['Customers','Contact, organisation and membership information'],membership:['Membership','Membership records and renewals'],insurance:['Insurance','Policies, cover and underwriting'],accreditation:['Accreditation','Applications, qualifications, centres and courses'],queue:['Applications','Applications requiring attention'],tasks:['My tasks','Open CRM tasks assigned to you'],create:['New application','Take an application with a customer']};
  const VIEWS_FOR={Contacts:'overview',Accounts:'overview',Membership:'membership',Deals:'membership',Membership_Extension:'membership',Insurance_Policy:'insurance',Insurance_Extension:'insurance',Declarations:'insurance',Insured_People:'insurance',Insured_Premises:'insurance',Policy_Revisions:'insurance',Risk_Screenings:'insurance',Training_Centre_Accred:'accreditation',Training_Centres:'accreditation',Qualifications:'accreditation',TC_Course_Offering:'accreditation',Tutor_Relationships:'accreditation'};
  const ALL_ENTITIES=new Set(Object.values(M));
  const CONTACT_RELATIONS=[['Membership','Contact'],['Deals','Contact_Name'],['Insurance_Policy','Contact'],['Training_Centre_Accred','Applicant_Contact'],['Qualifications','Contact'],['Training_Centres','Contact']];
  const RELATIONS={
    Insurance_Policy:[['Insurance_Extension','Policy'],['Insured_People','Policy'],['Insured_Premises','Policy'],['Declarations','Insurance_Policy'],['Policy_Revisions','Policy'],['Risk_Screenings','Policy']],
    Training_Centre_Accred:[['Accreditation_Centre_Link','Accreditation'],['Accreditation_Extensions','Accreditation'],['TC_Course_Offering','Accreditation'],['Tutor_Relationships','Accreditation'],['Qualifications','Primary_Accreditation']],
    Deals:[['Membership_Extension','Membership_Extension']]
  };
  // API names are the CRM related-list names, which can differ from module names.
  // Restricted or unavailable related lists are reported rather than silently omitted.
  const NATIVE_RELATIONS = Object.freeze({
    Contacts:[['Notes','Notes'],['Attachments','Attachments'],['Tasks','Tasks']],
    Accounts:[['Notes','Notes'],['Attachments','Attachments'],['Tasks','Tasks']],
    Membership:[['Notes','Notes'],['Attachments','Attachments'],['Tasks','Tasks']],
    Deals:[['Notes','Notes'],['Attachments','Attachments'],['Tasks','Tasks'],['Membership','Member profile'],['Insurance_Policy','Insurance policies'],['Accreditation1','Accreditations'],['Membership_Extension1','Membership extensions']],
    Insurance_Policy:[['Notes','Notes'],['Attachments','Attachments'],['Tasks','Tasks'],['Insurance_Extensions','Insurance extensions'],['Insured_People','Insured people'],['Insured_Premises','Insured premises'],['Declarations','Declarations'],['Risk_Screenings','Risk screenings'],['Policy_Revisions','Policy revisions']],
    Training_Centre_Accred:[['Notes','Notes'],['Attachments','Attachments'],['Tasks','Tasks'],['Accreditation_Centre_Link','Accreditation centre links'],['Training_Centre_Course_Offering','Course offerings'],['Tutor_Relationship','Tutors'],['Accreditation_Extensions','Accreditation extensions']],
    Training_Centres:[['Notes','Notes'],['Attachments','Attachments'],['Tasks','Tasks']]
  });
  // Whole-word matching only: "Incomplete", "Unpaid" and "Inactive" must never be read as "complete", "paid" or "active".
  const STATUS_WORDS={
    danger:/\b(declined|failed|failure|cancelled|canceled|refunded|banned|rejected|expired|stop|stopped|block|blocked|error|potential match|listed postcode)\b/,
    attention:/\b(refer|referred|pending|outstanding|review|awaiting|processing|not paid|not assessed|not checked|unverified|incomplete|unpaid|needs)\b/,
    ok:/\b(paid|current|verified|approved|active|clear|cleared|complete|completed|fulfilled|scheduled|issued)\b/
  };
  const FIELDS={
    Accounts:[['Account_Name','Organisation'],['Email_Address','Email'],['Phone','Telephone'],['Website','Website'],['Address_Line_1','Address'],['Town','Town'],['Country','Country'],['Status','Status'],['Workdrive_Link','Documents']],
    Contacts:[['Full_Name','Full name'],['Email','Email'],['Mobile','Mobile'],['Phone','Phone'],['Catalyst_User_ID','Portal account ID'],['Correspondence_Postcode','Postcode']],
    Membership:[['Name','Member reference'],['Current_Member_Type','Member type'],['Current_Membership_Status','Current status'],['Is_GTI_Member','GTi member'],['Business_Trading_Name','Trading name'],['Require_Insurance','Requires insurance'],['Banned_From_Insurance','Banned from insurance'],['Has_Insurance_Issue','Insurance issue']],
    Deals:[['Deal_Name','Membership transaction'],['Stage','Membership stage'],['Membership_Type','Membership type'],['Membership_Branch','Guild branch'],['Purchase_Type','Purchase type'],['Payment_Status','Payment status'],['Start_Date','Start date'],['Expiry_Date','Expiry date'],['Amount','Amount'],['Membership_Subscription_Type','Billing frequency'],['Next_Payment_Date','Next payment date'],['Banned_From_Membership','Banned from membership'],['Banned_From_Insurance','Banned from insurance'],['Has_Insurance_Issue','Insurance issue']],
    Membership_Extension:[['Name','Extension'],['Extension_Type','Type'],['Status','Status'],['Payment_Status','Payment status'],['Quantity','Quantity'],['Final_Price','Price'],['Start_Date','Start date'],['End_Date','End date']],
    Insurance_Policy:[['Name','Policy reference'],['Insured_Trading_Name','Trading name'],['Application_Status','Application status'],['Underwriting_Status','Underwriting'],['Policy_Status','Policy status'],['Payment_Status','Payment status'],['Finance_Sync_Status','Finance sync'],['Policy_Type','Policy type'],['Policy_Start_Date','Start date'],['Policy_End_Date','End date'],['Annual_Turnover','Annual turnover'],['Entry_Route','Entry route'],['Risk_Status','Risk status'],['Member_Gate_Result','Member gate'],['Sanctions_Status','Sanctions'],['Sanctions_Checked_At','Last sanctions check'],['Manual_Review_Outcome','Manual review'],['Quote_Version','Quote version'],['Reprice_Required','Reprice required'],['Next_Action','Next action'],['Next_Action_Date','Next action date'],['Document_Status','Document status'],['Documents_Generated_At','Documents generated'],['Insurance_Schedule_Link','Schedule link'],['Statement_of_Fact_Link','Statement of fact'],['Workdrive_Link','WorkDrive'],['Stop_Reason','Stop reason']],
    Insurance_Extension:[['Name','Extension'],['Cover_Type','Cover'],['Cover_Code','Cover code'],['Cover_Option','Option'],['Status','Status'],['Sum_Insured','Sum insured'],['Premium_Net','Net premium'],['IPT_Amount','IPT'],['Gross_Amount','Gross amount'],['Effective_From','Effective from'],['Effective_To','Effective to']],
    Insured_People:[['Name','Name'],['First_Name','First name'],['Last_Name','Last name'],['Person_Type','Person type'],['Status','Status']],
    Insured_Premises:[['Name','Premises'],['Address_Line_1','Address'],['Town','Town'],['Postcode','Postcode'],['Country','Country']],
    Declarations:[['Name','Declaration'],['Previous_Claims_or_Losses','Claims or losses'],['Bankrupt_or_Insolvent','Insolvency'],['Known_Claim_Circumstances','Known circumstances'],['Criminal_Convictions','Convictions'],['Insurance_Declined','Previously declined'],['Qualifications_Held','Qualifications held'],['Information_Accurate','Information accurate'],['Terms_and_Privacy_Accepted','Terms accepted'],['Referral_Required','Referral required']],
    Risk_Screenings:[['Name','Screening'],['Check','Check type'],['Result','Result'],['Investigation_Status','Investigation status'],['Screened_At','Screening date'],['Data_Version','Source version']],
    Policy_Revisions:[['Revision_Reference','Revision'],['Change_Type','Type'],['Change_Scope','Scope'],['Revision_Status','Status'],['Requested_Effective_Date','Requested date'],['Applied_Effective_Date','Applied date'],['Premium_Delta_Net','Net adjustment'],['IPT_Delta','IPT adjustment'],['Refund_Status','Refund status'],['Reason','Reason']],
    Training_Centre_Accred:[['Name','Accreditation reference'],['Application_Stage','Application stage'],['Accreditation_Status','Accreditation status'],['Accreditation_Level','Level'],['Payment_Status','Payment status'],['Purchase_Type','Purchase type'],['Valid_From','Valid from'],['Valid_To','Valid to'],['Total_Quoted','Quoted amount'],['Other_Tutors_Used','Uses other tutors'],['Number_of_Tutors','Number of tutors'],['Additional_Centres_Used','Additional centres']],
    Training_Centres:[['Name','Centre name'],['Centre_Status','Centre status'],['Email_Address','Email'],['Town','Town'],['Country','Country'],['Shown_on_Website','Shown on website']],
    Accreditation_Centre_Link:[['Name','Centre link'],['Centre_Relationship_Type','Relationship'],['Start_Date','Start date'],['End_Date','End date']],
    Accreditation_Extensions:[['Name','Extension'],['Verification_Status','Verification status'],['Payment_Status','Payment status'],['Gross_Amount','Gross amount'],['Start_Date','Start date'],['End_Date','End date']],
    Qualifications:[['Name','Qualification'],['Verification_Status','Verification'],['Date_Completed_Month','Completed month'],['Date_Completed_Year','Completed year']],
    TC_Course_Offering:[['Name','Offering'],['Offering_Status','Status'],['Training_Sessions_Allowed','Sessions allowed'],['Public_Website_Listing','Public listing'],['Valid_From','Valid from'],['Valid_To','Valid to']],
    Tutor_Relationships:[['Name','Tutor relationship'],['Status','Status'],['Membership_Exists','Membership exists']],
    Tasks:[['Subject','Subject'],['Status','Status'],['Priority','Priority'],['Due_Date','Due date']]
  };
  const META={
    Accounts:{title:'Organisations',desc:'Company and training provider information',kind:'account'},
    Contacts:{title:'Contacts',desc:'People associated with an organisation',kind:'contact'},
    Membership:{title:'Member profiles',desc:'Member record and current membership status',kind:'profile'},
    Deals:{title:'Membership transactions',desc:'Renewals, upgrades, payments and membership history',kind:'deal'},
    Membership_Extension:{title:'Membership extensions',desc:'Branches, certificates and add-ons',kind:'addon'},
    Insurance_Policy:{title:'Insurance policies',desc:'Applications, underwriting and policy status',kind:'policy'},
    Insurance_Extension:{title:'Insurance covers',desc:'Cover lines, premiums and taxes',kind:'extension'},
    Insured_People:{title:'Insured people',desc:'Individuals associated with this policy',kind:'person'},
    Insured_Premises:{title:'Insured premises',desc:'Locations associated with this policy',kind:'premises'},
    Declarations:{title:'Declarations',desc:'Customer risk declarations and confirmations',kind:'declaration'},
    Risk_Screenings:{title:'Risk screenings',desc:'Sanctions and postcode checks',kind:'risk'},
    Policy_Revisions:{title:'Policy revisions',desc:'Amendments, cancellations and refunds (view only)',kind:'revision'},
    Training_Centre_Accred:{title:'Accreditation applications',desc:'Submission, verification and payment status',kind:'accreditation'},
    Training_Centres:{title:'Training centres',desc:'Centre profiles and verification',kind:'centre'},
    Accreditation_Centre_Link:{title:'Linked centres',desc:'Additional centres under accreditation',kind:'centrelink'},
    Accreditation_Extensions:{title:'Accreditation extensions',desc:'Additional fees and verification',kind:'accrext'},
    Qualifications:{title:'Qualifications',desc:'Candidate qualifications and verification',kind:'qual'},
    TC_Course_Offering:{title:'Course offerings',desc:'Offerings and their approval status',kind:'offer'},
    Tutor_Relationships:{title:'Tutor relationships',desc:'Tutors associated with training centres',kind:'tutor'}
  };
  // Staff-assisted journey is a preview only; customer creation is an explicitly triggered live CRM write.
  const DEMO=false; // This CRM release cannot enter sample-data mode.
  const safeStore=()=>{try{return window.localStorage;}catch(_){return null;}};
  const state={tasks:{rows:[],loaded:false,loading:false,error:'',more:false,focus:null,focusId:'',focusLoading:false,focusError:'',saving:false,names:{},pending:{}},pages:{},limited:{},connected:false,demo:DEMO,view:'processing',contact:null,focus:null,focusRelation:{},lists:{},errors:{},queueKind:'insurance',queue:[],queueLimit:100,crmPageLimit:2,queueLoaded:false,browse:{},browseViews:{},browseSearchByKind:{},customerNames:{},browseFilter:'all',browseKind:'insurance',busy:false,requestId:0,searchResults:[],searchQuery:'',directory:[],directoryLoaded:false,nativeLists:{},nativeErrors:{},actionTarget:null,actionType:'note',currentUser:null,reviewDrafts:{},savingReview:false,history:[]};
  const $=s=>document.querySelector(s);
  function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function txt(x){if(x===null||x===undefined||x==='')return '—';if(typeof x==='boolean')return x?'Yes':'No';if(Array.isArray(x))return x.map(txt).join(', ');if(typeof x==='object')return x.name||x.display_value||x.id||'—';return String(x);}
  function asRows(r){if(Array.isArray(r))return r;if(!r)return[];if(Array.isArray(r.data))return r.data;if(r.data&&typeof r.data==='object'&&r.data.id)return[r.data];return[];}
  function idsEqual(a,b){return String(a||'')===String(b||'');}
  function refId(v){return v&&typeof v==='object'?String(v.id||''):String(v||'');}
  function date(x){if(!x)return '—';const d=new Date(String(x).slice(0,10)+'T12:00:00');return Number.isNaN(d.getTime())?txt(x):d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});}
  function money(x){return x===null||x===undefined||x===''?'—':Number.isFinite(Number(x))?new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(Number(x)):esc(txt(x));}
  const cashNames=/Amount|Price|Premium|Fee|Quoted|Turnover|IPT_Amount|VAT_Amount|Sum_Insured|Discount|Refundable|Gross|Net/;
  const DEAL_STAGE_LABELS={'Qualification':'Draft','Closed Won':'Draft Quote','Needs Analysis':'Awaiting Payment','Value Proposition':'Paid','Id. Decision Makers':'Active','Proposal/Price Quote':'Expired','Negotiation/Review':'Cancelled','Refunded':'Refunded'};
  function valueFor(k,v){if(k==='Stage'&&v!=null)return DEAL_STAGE_LABELS[v]||txt(v);if(v==null||v==='')return '—';if(/Date$|_Date$|_At$|Valid_From|Valid_To|Start_Date|End_Date|Effective_From|Effective_To/.test(k)&&!k.includes('Amount'))return date(v);if(cashNames.test(k)&&typeof v!=='object')return money(v);return txt(v);}
  function statusClass(v){const s=String(txt(v)).toLowerCase().trim();if(!s||s==='—'||s==='not recorded'||s==='inactive')return'neutral';if(s.startsWith('not '))return'attention';if(STATUS_WORDS.danger.test(s))return'danger';if(/awaiting payment|payment processing|in progress|submitted/.test(s))return'info';if(/draft|paused|on hold/.test(s))return'draft';if(STATUS_WORDS.attention.test(s))return'attention';if(STATUS_WORDS.ok.test(s))return'ok';return'neutral';}
  function badge(v){return v?`<span class="pill ${statusClass(v)}">${esc(txt(v))}</span>`:'';}
  function customerName(entity,r){
    if(entity==='Contacts')return [r.First_Name,r.Last_Name].filter(Boolean).join(' ')||r.Full_Name||'';
    const source={Insurance_Policy:'Contact',Training_Centre_Accred:'Applicant_Contact',Deals:'Contact_Name',Membership:'Contact',Qualifications:'Contact',Training_Centres:'Contact',Insurance_Extension:'Contact'}[entity];
    const v=r[source];return (v&&typeof v==='object'&&(v.name||v.display_value))||state.customerNames[refId(v)]||'';
  }
  function rowTitle(entity,r){if(!r)return'';const names={Accounts:r.Account_Name,Contacts:r.Full_Name||[r.First_Name,r.Last_Name].filter(Boolean).join(' '),Membership:r.Name,Deals:r.Deal_Name,Insurance_Policy:r.Name||r.Policy_Number,Training_Centre_Accred:r.Name||r.Accreditation_Reference,Training_Centres:r.Name,Qualifications:r.Name,Insurance_Extension:r.Cover_Type||r.Name,Insured_People:[r.First_Name,r.Last_Name].filter(Boolean).join(' ')||r.Name,Insured_Premises:r.Name||r.Postcode,Declarations:r.Name,Risk_Screenings:r.Name||r.Check,Policy_Revisions:r.Revision_Reference||r.Name,TC_Course_Offering:r.Course&&r.Course.name||r.Name,Tutor_Relationships:r.Tutor_Contact&&r.Tutor_Contact.name||r.Name};return txt(names[entity]||r.Name||r.id);}
  const STATUS_FIELDS={Membership:['Current_Membership_Status'],Deals:['Stage','Payment_Status'],Insurance_Policy:['Application_Status','Underwriting_Status','Policy_Status','Payment_Status'],Insurance_Extension:['Status'],Risk_Screenings:['Result','Investigation_Status'],Policy_Revisions:['Revision_Status'],Training_Centre_Accred:['Application_Stage','Accreditation_Status','Payment_Status'],Training_Centres:['Centre_Status'],Qualifications:['Verification_Status'],TC_Course_Offering:['Offering_Status'],Tutor_Relationships:['Status'],Membership_Extension:['Status']};
  function rowStatus(entity,r){return (STATUS_FIELDS[entity]||[]).map(k=>({key:k,label:valueFor(k,r[k]),value:r[k]}));}
  function rowMeta(entity,r){const fields={Accounts:['Town','Country'],Membership:['Current_Member_Type'],Deals:['Expiry_Date','Membership_Branch'],Insurance_Policy:['Insured_Trading_Name','Policy_End_Date'],Insurance_Extension:['Gross_Amount'],Training_Centre_Accred:['Valid_To','Accreditation_Level'],Training_Centres:['Town'],Risk_Screenings:['Screened_At','Check'],Policy_Revisions:['Change_Type','Requested_Effective_Date'],TC_Course_Offering:['Training_Centre'],Qualifications:['Date_Completed_Year']};return (fields[entity]||[]).map(k=>valueFor(k,r[k])).filter(v=>v!=='—').join(' · ');}
  function recordSummary(entity,r){const name=customerName(entity,r),fallback=r.Email||r.Insured_Trading_Name||r.Business_Trading_Name||'';return [name,fallback,rowMeta(entity,r)].filter(Boolean).join(' · ');}
  function setNotice(message,type='info'){const el=$('#notice');if(!message){el.hidden=true;return}el.hidden=false;el.className='notice '+type;el.textContent=message;}
  function loading(){return'<div class="skeleton"></div><div class="skeleton" style="height:65px"></div>';}
  function empty(head,body){return`<div class="empty"><span class="symbol">${icon('file-search')}</span><strong>${esc(head)}</strong><p>${esc(body)}</p></div>`;}
  function panel(title,desc,body,aside=''){return`<section class="panel"><div class="panel-head"><div><h2>${esc(title)}</h2>${desc?`<p>${esc(desc)}</p>`:''}</div>${aside}</div>${body}</section>`;}
  function kvs(entity,r){const pairs=(FIELDS[entity]||Object.keys(r).slice(0,15).map(k=>[k,k])).filter(([key])=>r[key]!==null&&r[key]!==undefined&&r[key]!==''||STATUS_FIELDS[entity]?.includes(key));return`<div class="kv-grid">${pairs.map(([k,label])=>`<div class="kv"><div class="kv-label">${esc(label)}</div><div class="kv-value">${esc(valueFor(k,r[k]))}</div></div>`).join('')}</div>`;}
  function detailSections(entity,r){
    const all=FIELDS[entity]||[];
    const groupings={
      Insurance_Policy:[['Application and customer',['Name','Insured_Trading_Name','Policy_Type','Application_Status','Entry_Route']],['Underwriting and screening',['Underwriting_Status','Risk_Status','Member_Gate_Result','Sanctions_Status','Sanctions_Checked_At','Manual_Review_Outcome','Stop_Reason']],['Payment and cover',['Payment_Status','Policy_Status','Finance_Sync_Status','Quote_Version','Reprice_Required','Policy_Start_Date','Policy_End_Date','Annual_Turnover']],['Documents and follow-up',['Next_Action','Next_Action_Date','Document_Status','Documents_Generated_At','Insurance_Schedule_Link','Statement_of_Fact_Link','Workdrive_Link']]],
      Training_Centre_Accred:[['Application',['Name','Application_Stage','Accreditation_Status','Accreditation_Level','Purchase_Type']],['Payment and validity',['Payment_Status','Quoted_Amount','Valid_From','Valid_To']],['Verification and delivery',['Other_Tutors_Used','Number_of_Tutors','Additional_Centres_Used']]],
      Deals:[['Membership application',['Deal_Name','Stage','Membership_Type','Membership_Branch','Purchase_Type','Membership_Subscription_Type']],['Payment and renewal',['Payment_Status','Amount','Start_Date','Expiry_Date','Next_Payment_Date']],['Restrictions',['Banned_From_Membership','Banned_From_Insurance','Has_Insurance_Issue']]]
    }[entity];
    if(!groupings)return panel('Record details','Information recorded in Zoho CRM',kvs(entity,r));
    const assigned=new Set(groupings.flatMap(x=>x[1]));
    const groups=[...groupings,['Other information',all.map(x=>x[0]).filter(k=>!assigned.has(k))]];
    const html=groups.map(([name,keys])=>{
      const pairs=all.filter(([key])=>keys.includes(key)&&(r[key]!==null&&r[key]!==undefined&&r[key]!==''||STATUS_FIELDS[entity]?.includes(key)));
      if(!pairs.length)return'';
      return `<section class="detail-section"><h3>${esc(name)}</h3><div class="kv-grid">${pairs.map(([k,label])=>`<div class="kv"><div class="kv-label">${esc(label)}</div><div class="kv-value">${esc(valueFor(k,r[k]))}</div></div>`).join('')}</div></section>`;
    }).join('');
    return `<div class="detail-section-grid">${html}</div>`;
  }
  function recordRow(entity,r){const title=rowTitle(entity,r),summary=recordSummary(entity,r);const statuses=rowStatus(entity,r);
    const contact=customerName(entity,r);return `<article class="record-row rich-record" aria-label="${esc(title)}"><div class="record-identity"><div class="record-title">${esc(title)}</div><div class="record-meta">${esc(contact||summary||META[entity]?.title||entity)}</div>${contact&&summary!==contact?`<div class="record-meta secondary-meta">${esc(rowMeta(entity,r))}</div>`:''}</div><div class="record-statuses">${statuses.length?statuses.map(x=>`<div class="status-pair"><small>${esc(x.key.replaceAll('_',' '))}</small>${x.value?badge(x.label):'<span class="status-missing">Not recorded</span>'}</div>`).join(''):''}</div><div class="record-actions"><button class="button tiny secondary" data-action="select" data-entity="${esc(entity)}" data-id="${esc(r.id)}">View details</button><button class="linklike" data-action="open" data-entity="${esc(entity)}" data-id="${esc(r.id)}">Open in CRM ${icon('arrow-up-right')}</button></div></article>`;}
  const SIZES={related:10,queue:15,search:15,customers:15,native:10};
  function pageItems(key,rows,size){const total=rows.length,pages=Math.max(1,Math.ceil(total/size));const page=Math.max(1,Math.min(pages,state.pages[key]||1));state.pages[key]=page;const start=(page-1)*size;const controls=pages>1?`<nav class="pagination" aria-label="Record pages"><span>${start+1}–${Math.min(total,start+size)} of ${total} loaded</span><button class="page-button" data-action="paginate" data-key="${esc(key)}" data-page="${page-1}" ${page===1?'disabled':''}>Previous</button><span>${page} / ${pages}</span><button class="page-button" data-action="paginate" data-key="${esc(key)}" data-page="${page+1}" ${page===pages?'disabled':''}>Next</button></nav>`:'';return{rows:rows.slice(start,start+size),controls};}
  function listPanel(entity,items,opts={}){const meta=META[entity]||{title:entity,desc:''};const fault=state.errors[entity];const text=fault?`<div class="risk-banner">${esc(fault)}</div>`:items.length?pageItems('related:'+entity,items,SIZES.related).rows.map(r=>recordRow(entity,r)).join('')+pageItems('related:'+entity,items,SIZES.related).controls:empty('No linked records','No records to show.');return panel(meta.title,`${meta.desc} · ${items.length} loaded${state.limited[entity]?' · Further records may exist in CRM':''}`,text,opts.focus?'':'');}
  function stat(label,value,hint){return`<div class="stat-card"><span class="stat-label">${esc(label)}</span><span class="stat-value">${esc(txt(value))}</span><span class="stat-hint">${esc(hint||'')}</span></div>`;}
  // Workflow trigger fields: every field whose change fires a CRM workflow is editable inline wherever it is shown
  // in the record view. A change is held until staff confirm it, then saved with Trigger:['workflow'], exactly like
  // an inline edit in CRM, and an audit note is added. Options mirror the CRM picklists (excluding -None-).
  const WF_FIELDS={
    Deals:{
      Payment_Status:{options:['Pending','Paid','Not Paid','Part Refunded','Refunded','Failed'],workflow:'Paid: activates the membership, marks linked membership extensions as paid and emails the acceptance letter (New) or renewal receipt (Renewal).'},
      Purchase_Type:{options:['New','Renewal','Upgrade'],workflow:'Renewal: copies the previous membership details onto this transaction when none is linked yet.'}
    },
    Insurance_Policy:{
      Application_Status:{options:['Draft','In Progress','Quote Saved','Referred','Ready for Payment','Awaiting Payment','Completed','Withdrawn (REC)','Expired'],workflow:'Re-runs the insurance member gate (checks the member profile for insurance bans or issues) while the application is open.'},
      Payment_Status:{options:['Paid','Not Paid','Pending','Failed','Expired'],workflow:'Paid: runs policy activation (checks the gates, sets the policy Active with start and end dates and activates the covers).'},
      Policy_Status:{options:['Draft','Scheduled','Active','Expired','Cancelled (REC)'],workflow:'Active: generates the policy documents in WorkDrive.'},
      Manual_Review_Outcome:{options:['Approved','Approved with Endorsement','Declined'],workflow:'Completes the manual review: Approved releases the referral, Declined stops and withdraws the application.'},
      Document_Status:{options:['Not Generated','Draft','Issued','Regenerate','Failed'],workflow:'Regenerate: rebuilds the policy documents in WorkDrive.'}
    },
    Risk_Screenings:{
      Result:{options:['Clear','Potential match','Listed postcode','Error'],workflow:'Sanctions checks only: rolls the result up to the policy sanctions status and creates a staff task if review is needed.'},
      Investigation_Status:{options:['Open','Cleared','Confirmed'],workflow:'Sanctions checks only: rolls the result up to the policy sanctions status and creates a staff task if review is needed.'}
    },
    Training_Centre_Accred:{
      Application_Stage:{options:['Draft','Quote Saved','Submitted','Qualifications Outstanding','Awaiting Payment','Paid','Approved','Payment Failed','Needs Processing','Under Review','Needs Information','Rejected','Cancelled','Payment Processing'],workflow:'Approved: emails the approval and acceptance letter. Paid: emails payment confirmation. Payment Failed: emails the payment failed notice. Payment Processing: updates the payment log.'},
      Accreditation_Status:{options:['Verified','Unverified'],workflow:'Verified: publishes the accreditation to the website.'}
    },
    TC_Course_Offering:{
      Offering_Status:{options:['Pending Review','Approved','Rejected','Removed'],workflow:'Approved: creates the course as a product.'}
    },
    Tutor_Relationships:{
      Membership_Exists:{type:'boolean',workflow:'Emails the tutor (with-membership or without-membership version).'}
    }
  };
  function wfConfig(entity,key){return WF_FIELDS[entity]&&Object.prototype.hasOwnProperty.call(WF_FIELDS[entity],key)?WF_FIELDS[entity][key]:null;}
  function wfLabel(key){return(FIELDS_LABEL_LOOKUP[key]||key.replaceAll('_',' '));}
  const FIELDS_LABEL_LOOKUP={};Object.values(FIELDS).forEach(rows=>rows.forEach(([k,l])=>{if(!FIELDS_LABEL_LOOKUP[k])FIELDS_LABEL_LOOKUP[k]=l;}));
  function wfOptions(cfg){return cfg.type==='boolean'?[['true','Yes'],['false','No']]:cfg.options.map(v=>[v,v]);}
  function wfCurrent(cfg,raw){return cfg.type==='boolean'?(raw===true?'true':raw===false?'false':''):(raw==null?'':String(raw));}
  function wfText(cfg,v){return cfg.type==='boolean'?(v==='true'?'Yes':v==='false'?'No':'not recorded'):(v||'not recorded');}
  function workflowFieldEditor(entity,record,key){
    const cfg=wfConfig(entity,key);if(!cfg||!record||!record.id)return null;
    // In Operational UAT a field that cannot be changed here shows as plain text, never as a dropdown with nothing to choose.
    if(!uatEditable(entity,key,record[key]))return null;
    const current=wfCurrent(cfg,record[key]),opts=OPERATIONAL_UAT?(wfOptions(cfg).filter(([value])=>(UAT_STAGE_OPTIONS[entity]?.[key]||[]).includes(value))):wfOptions(cfg),tag=entity+':'+record.id+':'+key;
    const pending=state.wfPending&&state.wfPending.tag===tag?state.wfPending.value:null,shown=pending!=null?pending:current,saving=state.wfSaving===tag;
    const html=(opts.some(o=>o[0]===shown)?[]:[`<option value="" selected disabled>${esc(current?valueFor(key,record[key]):'Not recorded')}</option>`]).concat(opts.map(([v,l])=>`<option value="${esc(v)}" ${v===shown?'selected':''}>${esc(l)}</option>`)).join('');
    return `<select class="accred-status-select wf-edit-select" data-wf-edit="true" data-entity="${esc(entity)}" data-id="${esc(record.id)}" data-field="${esc(key)}" aria-label="${esc(wfLabel(key))}" title="Editable. ${esc(cfg.workflow)}" ${state.wfSaving?'disabled':''}>${html}</select>${saving?' <small>Saving…</small>':''}`;
  }
  if(typeof window!=='undefined')window.BGAccredEdit={render:workflowFieldEditor};
  // Operational UAT keeps the existing inline editor but avoids exposing payment,
  // policy-issue, publication and underwriting decision triggers as test controls.
  // Other supported fields remain accessible through native CRM after internal QA.
  const UAT_EDIT_FIELDS={
    Insurance_Policy:['Application_Status'],
    Training_Centre_Accred:['Application_Stage']
  };
  // A policy's Application Status can only be changed from an early state. Once it is Awaiting Payment, Completed, Withdrawn or Expired,
  // a customer may have an open checkout or an issued policy, so a change must be made in CRM instead.
  const UAT_EDIT_FROM={
    Insurance_Policy:{Application_Status:['','Draft','In Progress','Quote Saved','Referred']}
  };
  function uatEditable(entity,key,raw){
    if(!OPERATIONAL_UAT)return true;
    if(!(UAT_STAGE_OPTIONS[entity]&&UAT_STAGE_OPTIONS[entity][key]))return false;
    const from=UAT_EDIT_FROM[entity]&&UAT_EDIT_FROM[entity][key];
    return !from||from.includes(raw==null?'':String(raw));
  }
  const UAT_STAGE_OPTIONS={
    Insurance_Policy:{Application_Status:['Draft','In Progress','Quote Saved','Referred']},
    Training_Centre_Accred:{Application_Stage:['Needs Processing','Under Review','Needs Information','Qualifications Outstanding','Approved']}
  };
  function operationalFieldEditors(entity,record){
    const candidates=Object.keys(WF_FIELDS[entity]||{});
    const allowed=OPERATIONAL_UAT?candidates.filter(k=>(UAT_EDIT_FIELDS[entity]||[]).includes(k)):candidates;
    const rows=allowed.filter(k=>record&&Object.prototype.hasOwnProperty.call(record,k)).map(key=>{
      const editor=workflowFieldEditor(entity,record,key);
      return editor?'<div class="uat-field-row"><label>'+esc(wfLabel(key))+'</label>'+editor+'</div>':'';
    }).filter(Boolean);
    return rows.length?'<div class="uat-field-editors">'+rows.join('')+'</div>':'';
  }
  function wfBar(){let el=document.getElementById('wfConfirm');if(!el){el=document.createElement('div');el.id='wfConfirm';el.className='wf-confirm';el.setAttribute('role','alertdialog');el.setAttribute('aria-live','polite');el.hidden=true;document.body.appendChild(el);}return el;}
  function wfHide(){state.wfPending=null;const el=document.getElementById('wfConfirm');if(el){el.hidden=true;el.innerHTML='';}}
  function askWorkflowEdit(entity,id,key,value){
    const cfg=wfConfig(entity,key);if(!cfg||OPERATIONAL_UAT&&!(UAT_STAGE_OPTIONS[entity]?.[key]||[]).includes(value)||!/^\d{8,30}$/.test(String(id||''))||!wfOptions(cfg).some(o=>o[0]===value)){setNotice('Select a valid record and value first.');return}
    const record=state.focus&&idsEqual(state.focus.record.id,id)?state.focus.record:null,current=record?wfCurrent(cfg,record[key]):'';
    if(!record||!uatEditable(entity,key,record[key])){setNotice('This status cannot be changed here from its current value. Use CRM.');wfHide();render();return}
    if(value===current){wfHide();render();return}
    state.wfPending={tag:entity+':'+id+':'+key,entity,id:String(id),key,value,previous:current};
    const el=wfBar();
    el.innerHTML=`<div class="wf-confirm-text"><strong>Change ${esc(wfLabel(key))} from ${esc(wfText(cfg,current))} to ${esc(wfText(cfg,value))}?</strong><span>This runs the CRM workflow. ${esc(cfg.workflow)}</span></div><div class="wf-confirm-actions"><button type="button" class="button tiny secondary" data-wf-cancel="true">Cancel</button><button type="button" class="button tiny" data-wf-save="true">Save change</button></div>`;
    el.hidden=false;render();
  }
  async function saveWorkflowEdit(){
    const p=state.wfPending;if(!p||state.wfSaving)return;const cfg=wfConfig(p.entity,p.key);if(!cfg){wfHide();return}
    const apiValue=cfg.type==='boolean'?p.value==='true':p.value;
    state.wfSaving=p.tag;wfHide();render();setNotice(`Saving ${wfLabel(p.key)} as ${wfText(cfg,p.value)}…`,'info');
    try{
      const result=await api().updateRecord({Entity:p.entity,APIData:{id:p.id,[p.key]:apiValue},Trigger:['workflow']});assertSaved(result);
      try{const who=state.currentUser&&(state.currentUser.full_name||state.currentUser.email)||'staff user';await api().addNotes({Entity:p.entity,RecordID:p.id,Title:`${wfLabel(p.key)} changed to ${wfText(cfg,p.value)}`,Content:`${wfLabel(p.key)} changed from ${wfText(cfg,p.previous)} to ${wfText(cfg,p.value)} by ${who} in the Staff Workspace. CRM workflows were triggered.`});}catch(_){/* The change is saved; the audit note is best effort. */}
      state.wfSaving=null;await select(p.entity,p.id);setNotice(`${wfLabel(p.key)} updated to ${wfText(cfg,p.value)}. CRM workflows have been triggered.`,'success');
    }catch(err){state.wfSaving=null;render();setNotice(`Could not update ${wfLabel(p.key)}: ${err.message||err}`,'error')}
  }

  // A policy that is still a draft can be carried on from its saved application draft.
  const DRAFT_STATES={Insurance_Policy:{field:'Application_Status',values:['','Draft','In Progress','Quote Saved','Referred']},Training_Centre_Accred:{field:'Application_Stage',values:['Draft','In Progress']}};
  function isDraftRecord(entity,record){
    const d=DRAFT_STATES[entity];if(!d||!record)return false;
    if(entity==='Insurance_Policy'&&/^(active|issued)$/i.test(String(record.Policy_Status||'')))return false;
    return d.values.includes(record[d.field]==null?'':String(record[d.field]));
  }
  async function continueDraft(entity,id){
    const rec=state.focus&&state.focus.entity===entity&&String(state.focus.record.id)===String(id)?state.focus.record:null;
    const owner=rec&&(rec.Contact||rec.Contact_Name||rec.Applicant_Contact);
    if(!owner||!owner.id){setNotice('This record has no customer, so the application cannot be continued here. Use Edit in CRM instead.','error');return;}
    try{
      const contact=await getRecord(M.CONTACT,String(owner.id));
      const kind=entity===M.ACC?'accreditation':'membership';
      state.journey=null;initJourney(kind);const j=state.journey;
      j.contact=contact;state.contact=contact;j.kind=kind;j.step=-1;j.answers={};
      state.view='create';state.focus=null;state.focusEntityView=null;state.history=[];setNotice('');render();
      await loadJourneyDrafts(j);
      const fit=(j.availableDrafts||[]).filter(d=>kind==='accreditation'?d.service==='accreditation':['combined','membership','insurance'].includes(d.service));
      if(fit.length===1){await clickAction({target:{closest:()=>({dataset:{action:'journey-load-draft',id:String(fit[0].id),service:String(fit[0].service)}})}});}
      else if(!fit.length){j.draftsMessage='No saved application draft was found for this customer. Use Edit in CRM to change this record, or start a new application.';render();}
    }catch(e){setNotice('The application could not be reopened: '+String(e&&e.message||e),'error');}
  }

  // Generate documents: choose the customer's record, then open CRM's own Mail Merge in a new tab (the default Zoho flow), so staff can edit the text, download the file and email it or upload it to WorkDrive.
  function workdriveLinkOf(r){
    if(!r||typeof r!=='object')return '';
    for(const k of Object.keys(r)){
      if(!/workdrive/i.test(k))continue;
      const v=typeof r[k]==='string'?r[k]:(r[k]&&r[k].url)||'';
      if(/^https:\/\/([a-z0-9-]+\.)*workdrive\.zoho\.[a-z.]+\//i.test(v))return v;
    }
    return '';
  }
  function docsStatus(entity,r){
    const f={Insurance_Policy:['Policy_Type','Application_Status','Policy_Status'],Deals:['Membership_Type','Stage'],Membership:['Current_Member_Type','Current_Membership_Status'],Training_Centre_Accred:['Application_Stage','Accreditation_Status']}[entity]||[];
    return f.map(k=>txt(r[k])).filter(v=>v&&v!=='—').join(' · ');
  }
  // From a policy, membership or accreditation the document is for that record, so go straight to it in CRM.
  async function openDocsDirect(entity,id){
    try{
      await ZOHO.CRM.UI.Record.open({Entity:entity,RecordID:String(id),Target:'_blank'});
      setNotice('Opened in a new tab. There, click the Mail Merge button, choose a template, change any text, merge and download. To make a document for a different record, open the customer and choose Generate documents.','info');
    }catch(e){setNotice('CRM could not open the record: '+String(e&&e.message||e),'error');}
  }
  // From the customer, choose which of their records the document is for. Two drop-downs scale to any number of records.
  async function openDocsDialog(entity,id){
    if(entity!==M.CONTACT)return openDocsDirect(entity,id);
    const cid=String(id);
    setNotice('Finding this customer’s records…','info');
    let contact,items=[];const failed=[];
    try{
      contact=state.focus&&state.focus.entity===M.CONTACT&&String(state.focus.record.id)===cid?state.focus.record:await getRecord(M.CONTACT,cid);
      const defs=[[M.PROFILE,'Contact','Membership'],[M.DEAL,'Contact_Name','Membership purchases'],[M.POLICY,'Contact','Insurance policies'],[M.ACC,'Applicant_Contact','Accreditations']];
      const loaded=state.contact&&String(state.contact.id)===cid;
      const found=await Promise.allSettled(defs.map(([e,f])=>loaded&&Array.isArray(state.lists[e])?Promise.resolve(state.lists[e]):searchRecords(e,f,cid)));
      items.push({group:'Customer',entity:M.CONTACT,id:cid,title:rowTitle(M.CONTACT,contact)||'This customer',meta:'The customer’s own record',record:contact});
      found.forEach((res,i)=>{
        if(res.status!=='fulfilled'){failed.push(defs[i][2]);return;}
        const rows=[...res.value].sort((x,y)=>String(y.Modified_Time||y.Created_Time||'').localeCompare(String(x.Modified_Time||x.Created_Time||'')));
        for(const r of rows)items.push({group:defs[i][2],entity:defs[i][0],id:String(r.id),title:rowTitle(defs[i][0],r)||String(r.Name||r.id),meta:docsStatus(defs[i][0],r),record:r});
      });
    }catch(e){setNotice('Could not load this customer’s records: '+String(e&&e.message||e),'error');return;}
    setNotice('');
    return new Promise(resolve=>{
      const d=document.createElement('dialog');d.className='bg-leave-dialog bg-docs-dialog';d.setAttribute('aria-labelledby','bgDocsTitle');
      const groups=[...new Set(items.map(x=>x.group))];
      const none=['Membership','Membership purchases','Insurance policies','Accreditations'].filter(g=>!groups.includes(g)&&!failed.includes(g));
      const typeOptions=groups.map(g=>'<option value="'+esc(g)+'">'+esc(g==='Customer'?'The customer':g)+(g==='Customer'?'':' ('+items.filter(x=>x.group===g).length+')')+'</option>').join('');
      d.innerHTML='<form method="dialog" novalidate><h2 id="bgDocsTitle">Generate documents</h2><p>For <strong>'+esc(rowTitle(M.CONTACT,contact)||'this customer')+'</strong>. Choose what the document is for.</p>'+
        '<div class="bg-docs-fields"><label class="bg-docs-field">What is it for?<select id="docsType">'+typeOptions+'</select></label><label class="bg-docs-field" id="docsRecordWrap">Which one?<select id="docsRecord"></select></label></div>'+
        '<p class="bg-docs-info" id="docsInfo"></p>'+
        (none.length?'<p class="bg-docs-none">No '+esc(none.join(', ').toLowerCase())+' found for this customer.</p>':'')+(failed.length?'<p class="bg-docs-none">Could not load: '+esc(failed.join(', ').toLowerCase())+'.</p>':'')+
        '<p class="bg-docs-how">CRM opens the record in a <strong>new tab</strong>. Click the <strong>Mail Merge</strong> button there, choose a template, change any text, merge and download. Then email it to the customer and/or upload it to the record’s WorkDrive folder.</p><p class="bg-contact-error" role="alert" hidden></p><div class="bg-leave-actions"><button type="button" class="button secondary" data-docs="close">Close</button><button type="button" class="button secondary" data-docs="workdrive" hidden>Open WorkDrive folder</button><button type="button" class="button" data-docs="merge">Open in CRM</button></div></form>';
      const err=d.querySelector('.bg-contact-error'),wd=d.querySelector('[data-docs="workdrive"]'),typeSel=d.querySelector('#docsType'),recSel=d.querySelector('#docsRecord'),recWrap=d.querySelector('#docsRecordWrap'),info=d.querySelector('#docsInfo');
      const selected=()=>{const [e,i]=String(recSel.value||'').split('|');return items.find(x=>x.entity===e&&x.id===i)||null;};
      const sync=()=>{const s=selected(),link=s?workdriveLinkOf(s.record):'';wd.hidden=!link;wd.dataset.url=link;info.textContent=s&&s.meta?s.meta:'';};
      const fill=()=>{
        const list=items.filter(x=>x.group===typeSel.value);
        recSel.innerHTML=list.map(x=>'<option value="'+esc(x.entity+'|'+x.id)+'">'+esc(x.title+(x.meta&&x.group!=='Customer'?' · '+x.meta:''))+'</option>').join('');
        recWrap.hidden=typeSel.value==='Customer';
        sync();
      };
      typeSel.addEventListener('change',fill);recSel.addEventListener('change',sync);
      const done=v=>{try{d.close();}catch(_){}d.remove();resolve(v);};
      d.addEventListener('click',async e=>{
        const b=e.target.closest&&e.target.closest('[data-docs]');if(!b)return;
        if(b.dataset.docs==='close')return done(null);
        err.hidden=true;
        if(b.dataset.docs==='workdrive'){const u=wd.dataset.url;if(u)window.open(u,'_blank','noopener,noreferrer');return;}
        if(b.dataset.docs==='merge'){
          const s=selected();if(!s){err.textContent='Choose a record first.';err.hidden=false;return;}
          try{await ZOHO.CRM.UI.Record.open({Entity:s.entity,RecordID:String(s.id),Target:'_blank'});}
          catch(ex){err.textContent='CRM could not open the record: '+String(ex&&ex.message||ex);err.hidden=false;}
        }
      });
      d.addEventListener('cancel',e=>{e.preventDefault();done(null);});
      document.body.appendChild(d);
      if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');
      fill();
    });
  }
  const DOCS_ENTITIES=new Set(['Contacts','Membership','Deals','Insurance_Policy','Training_Centre_Accred']);
  function crmActionBar(entity,id){
    const focusRec=state.focus&&state.focus.entity===entity&&String(state.focus.record.id)===String(id)?state.focus.record:null;
    const cont=isDraftRecord(entity,focusRec)?`<button type="button" class="button" data-action="continue-draft" data-entity="${esc(entity)}" data-id="${esc(id)}">${icon('chevron-right')} Continue application</button>`:'';
    const docs=DOCS_ENTITIES.has(entity)?`<button type="button" class="button secondary" data-action="docs-open" data-entity="${esc(entity)}" data-id="${esc(id)}">${icon('file-plus')} Generate documents</button>`:'';
    return `<div class="sheet-actions workspace-actions">${cont}${docs}<button type="button" class="button secondary" data-action="edit" data-entity="${esc(entity)}" data-id="${esc(id)}">${icon('link')} Edit in CRM</button><button type="button" class="button secondary" data-action="email" data-entity="${esc(entity)}" data-id="${esc(id)}">${icon('link')} Send email (opens CRM)</button><button type="button" class="button secondary" data-action="crm-actions" data-entity="${esc(entity)}" data-id="${esc(id)}">${icon('arrow-up-right')} More CRM actions (opens CRM)</button><button type="button" class="button secondary" data-action="note" data-entity="${esc(entity)}" data-id="${esc(id)}">${icon('sticky-note')} Add note</button><button type="button" class="button secondary" data-action="task" data-entity="${esc(entity)}" data-id="${esc(id)}">${icon('list-todo')} Create task</button></div>`;
  }
  const RELATED_MODULES={Insurance_Extensions:M.EXT,Insurance_Policy:M.POLICY,Accreditation1:M.ACC,Membership:M.PROFILE,Membership_Extension1:M.ADDON,Training_Centre_Course_Offering:M.OFFER,Tutor_Relationship:M.TUTOR};
  function nativeRow(list,row){
    const title=txt(row.Note_Title||row.Subject||row.File_Name||row.file_name||row.Name||row.name||row.Description||row.id);
    const detail=txt(row.Note_Content||row.Created_Time||row.Due_Date||row.File_Size||row.Status||'');
    return `<div class="native-row"><div><strong>${esc(title)}</strong><small>${esc(detail==='—'?'':detail)}</small></div>${row.id&&ALL_ENTITIES.has(RELATED_MODULES[list]||list)?`<button class="button tiny secondary" data-action="select" data-entity="${esc(RELATED_MODULES[list]||list)}" data-id="${esc(row.id)}">View</button>`:''}</div>`;
  }
  function nativeRelatedPanel(){
    const f=state.focus;if(!f)return'';
    const cfg=NATIVE_RELATIONS[f.entity]||[];if(!cfg.length)return'';
    return `<h3 class="section-title">CRM related lists</h3><div class="native-grid">${cfg.map(([list,label])=>{
      const key=f.entity+':'+f.record.id+':'+list, rows=state.nativeLists[key],error=state.nativeErrors[key];
      let body=rows===undefined?(error?`<p class="native-error">${esc(error)} <button class="linklike" type="button" data-action="open" data-entity="${esc(f.entity)}" data-id="${esc(f.record.id)}">Open in CRM</button></p>`:'<p class="muted">Loading related records…</p>'):
        rows.length?`${pageItems('native:'+list,rows,SIZES.native).rows.map(row=>nativeRow(list,row)).join('')}${pageItems('native:'+list,rows,SIZES.native).controls}${error?`<p class="native-error">${esc(error)}</p>`:''}`:'<p class="native-empty">No linked records returned.</p>';
      return panel(label,rows?`${rows.length} loaded`:'From CRM',body);
    }).join('')}</div>`;
  }
  async function fetchNativeRelated(entity,id,token){
    const cfg=NATIVE_RELATIONS[entity]||[];if(!cfg.length)return;
    if(typeof api().getRelatedRecords!=='function'){
      cfg.forEach(([name])=>{state.nativeErrors[entity+':'+id+':'+name]='Related lists are not available right now.';});render();return;
    }
    await Promise.all(cfg.map(async ([name])=>{
      const key=entity+':'+id+':'+name;
      try{
        const result=await api().getRelatedRecords({Entity:entity,RecordID:String(id),RelatedList:name,page:1,per_page:100});
        if(token!==state.requestId)return;
        if(result?.code&&!['SUCCESS','NO_CONTENT'].includes(result.code)&&!Array.isArray(result.data))throw Error(result.message||result.code);
        state.nativeLists[key]=asRows(result);
        if(result?.info?.more_records)state.nativeErrors[key]='More records exist in CRM. Open the native related list for the complete history.';
      }catch(err){if(token===state.requestId)state.nativeErrors[key]=String(err.message||err).slice(0,180);}
    }));
    if(token===state.requestId)render();
  }
  function contextBar(actions=true){const c=state.contact;if(!c)return'';if(!window.BGR2Shell)return`<div class="context-strip"><strong>${esc(rowTitle('Contacts',c))}</strong> <small>${esc(c.Email||'No email recorded')}</small></div>`;const member=(state.lists[M.PROFILE]||[]).find(p=>String(p.Current_Membership_Status||'').toLowerCase()==='current')||(state.lists[M.PROFILE]||[])[0];const jq=state.journey&&state.journey.contact&&String(state.journey.contact.id)===String(c.id)?state.journey.liveQuote?.quote:null;const referred=window.BGR2Review?window.BGR2Review.referralOf(jq):'';const stage=window.BGR2Sections&&window.__bgStage&&String(window.__bgStage.contactId)===String(c.id)?window.BGR2Sections.stageLabel(window.__bgStage.dashboard):'';return window.BGR2Shell.bannerHtml({contact:c,membershipType:member?.Current_Member_Type||'',referred,stage,icon});}
  function allFor(entity){return state.lists[entity]||[];}
  function customerProfileSnapshot(){
    const c=state.contact;if(!c||!window.BGUI)return '';
    const UI=window.BGUI,cid=esc(c.id);
    const byRecent=(x,y)=>String(y.Modified_Time||y.Created_Time||'').localeCompare(String(x.Modified_Time||x.Created_Time||''));
    const profiles=allFor(M.PROFILE),memberships=allFor(M.DEAL).slice().sort(byRecent),policies=allFor(M.POLICY).slice().sort(byRecent),accreditations=allFor(M.ACC).slice().sort(byRecent);
    const member=profiles.find(p=>String(p.Current_Membership_Status||'').toLowerCase()==='current')||profiles[0];
    const membership=memberships[0],policy=policies[0],accreditation=accreditations[0];
    const link=(entity,record,tile)=>record&&record.id?'<button type="button" class="bg-tile-btn" data-action="select" data-entity="'+esc(entity)+'" data-id="'+esc(record.id)+'" aria-label="Open this record">'+tile+'</button>':tile;
    const mk=(label,iconName,title,status,detail,entity,record)=>link(entity,record,UI.tile({icon:icon(iconName),label,value:title||'None yet',sub:(status||'Not recorded')+(detail?' · '+detail:''),tone:record?uiTone(status):'neutral'}));
    const restrictions=memberships.filter(d=>d.Banned_From_Membership||d.Banned_From_Insurance||d.Has_Insurance_Issue);
    const header=UI.header({kicker:'Customer profile',name:rowTitle(M.CONTACT,c),badge:member?.Current_Member_Type||'',chips:[c.Email||'Email not recorded',c.Mobile||c.Phone].filter(Boolean).map(x=>txt(x)),actions:
      `<button type="button" class="button secondary" data-action="note" data-entity="Contacts" data-id="${cid}">${icon('sticky-note')} Add note</button><button type="button" class="button secondary" data-action="task" data-entity="Contacts" data-id="${cid}">${icon('list-todo')} Create task</button><button type="button" class="button secondary" data-action="docs-open" data-entity="Contacts" data-id="${cid}">${icon('file-plus')} Generate documents</button><button type="button" class="button primary" data-action="journey-start">New application</button>`});
    return '<section class="staff-profile-overview bg-hub" aria-label="Customer profile overview">'+
      (restrictions.length?'<p class="v12-warning">Potential membership or insurance restrictions are recorded. Review linked records before proceeding.</p>':'')+
      '<div class="bg-tiles bg-tiles--3">'+
      mk('Membership','users-round',member?.Current_Member_Type||membership?.Deal_Name||'No linked membership',member?.Current_Membership_Status||membership?.Stage||'',memberships.length+' transaction'+(memberships.length===1?'':'s'),member?M.PROFILE:M.DEAL,member||membership)+
      mk('Insurance','shield-check',policy?.Policy_Number||policy?.Name||'No linked policy',policy?.Policy_Status||policy?.Application_Status||'',policies.length+' polic'+(policies.length===1?'y':'ies'),M.POLICY,policy)+
      mk('Accreditation','graduation-cap',accreditation?.Accreditation_Reference||accreditation?.Name||'No linked accreditation',accreditation?.Application_Stage||accreditation?.Accreditation_Status||'',accreditations.length+' application'+(accreditations.length===1?'':'s'),M.ACC,accreditation)+
      '</div></section>';
  }
  function contextCard(){const c=state.contact;if(c&&window.BGCRM12){window.BGCRM12.prime(M.CONTACT,ZOHO.CRM,render);return contextBar()+customerProfileSnapshot()+(window.BGR2Sections?window.BGR2Sections.shellHtml(c.id):'')+window.BGCRM12.detailPage(M.CONTACT,c,{crm:ZOHO.CRM,rerender:render,title:rowTitle,summary:recordSummary,actions:crmActionBar,editableFields:operationalFieldEditors,operationalUat:OPERATIONAL_UAT,processing:processingPanel});}if(!c)return empty('Select a customer','Search for a contact, or open this widget from a CRM Contact, Membership, Insurance Policy or Accreditation record.');const profiles=allFor(M.PROFILE),deals=allFor(M.DEAL),policies=allFor(M.POLICY),apps=allFor(M.ACC);const current=profiles.find(p=>p.Current_Membership_Status==='Current')||profiles[0];const risky=deals.filter(d=>d.Banned_From_Membership||d.Banned_From_Insurance||d.Has_Insurance_Issue);return`${contextBar()}${risky.length?'<div class="risk-banner"><strong>Customer restrictions or insurance issues are recorded.</strong> Review the relevant Membership transaction before proceeding.</div>':''}<div class="stats">${stat('Member profile',current?current.Current_Member_Type:'Not found',current?current.Current_Membership_Status:'No member profile linked')}${stat('Insurance policies',policies.length,'Across linked policy records')}${stat('Accreditation applications',apps.length,'Across the applicant contact')}</div>${crmActionBar('Contacts',c.id)}${panel('Customer details','Contact record',kvs(M.CONTACT,c))}${nativeRelatedPanel()}<div class="columns">${listPanel(M.PROFILE,profiles)}${listPanel(M.POLICY,policies)}</div><div class="columns">${listPanel(M.DEAL,deals)}${listPanel(M.ACC,apps)}</div>${allFor(M.ACCOUNT).length?listPanel(M.ACCOUNT,allFor(M.ACCOUNT)):''}`;}
  function accountCard(){const a=state.focus?.record;if(a&&window.BGCRM12){window.BGCRM12.prime(M.ACCOUNT,ZOHO.CRM,render);return window.BGCRM12.detailPage(M.ACCOUNT,a,{crm:ZOHO.CRM,rerender:render,title:rowTitle,summary:recordSummary,actions:crmActionBar,editableFields:operationalFieldEditors,operationalUat:OPERATIONAL_UAT,processing:processingPanel});}if(!a||state.focus.entity!==M.ACCOUNT)return noContact();return `<div class="context-strip"><div><small>ORGANISATION</small><strong>${esc(rowTitle(M.ACCOUNT,a))}</strong><small>${esc(a.Email_Address||a.Phone||'Organisation record')}</small></div><div class="action-bar"><button class="button tiny secondary" data-action="open" data-entity="Accounts" data-id="${esc(a.id)}">${icon('arrow-up-right')} Open in CRM</button></div></div>${crmActionBar('Accounts',a.id)}${panel('Organisation details','Organisation',kvs(M.ACCOUNT,a))}${nativeRelatedPanel()}<h3 class="section-title">Related records</h3><div class="columns">${listPanel(M.CONTACT,allFor(M.CONTACT))}${listPanel(M.CENTRE,allFor(M.CENTRE))}</div><div class="columns">${listPanel(M.ACC,allFor(M.ACC))}${listPanel(M.POLICY,allFor(M.POLICY))}</div>`}
  function noContact(){return panel('Find a record','Search for a customer or application',empty('Nothing selected','Search for a customer above, or open a record from the application lists.'));}
  function focusPanel(entity,r){if(window.BGCRM12){window.BGCRM12.prime(entity,ZOHO.CRM,render);return window.BGCRM12.detailPage(entity,r,{crm:ZOHO.CRM,rerender:render,title:rowTitle,summary:recordSummary,actions:crmActionBar,processing:processingPanel});}const fields=FIELDS[entity];if(!fields)return'';const statuses=rowStatus(entity,r);return `<div class="detail-intro"><div><small>${esc(META[entity]?.title||entity)}</small><h2>${esc(rowTitle(entity,r))}</h2><p>${esc(recordSummary(entity,r))}</p></div><div class="detail-statuses">${statuses.map(x=>`<div><small>${esc(x.key.replaceAll('_',' '))}</small>${x.value?badge(x.label):'<span class="status-missing">Not recorded</span>'}</div>`).join('')}</div></div>${reviewKind(entity)?'':crmActionBar(entity,r.id)}${detailSections(entity,r)}${nativeRelatedPanel()}`;}
  function findFocus(preferred){if(state.focus&&preferred.includes(state.focus.entity))return state.focus;for(const e of preferred){const list=allFor(e);if(list.length)return{entity:e,record:list[0]};}return null;}

  // REVIEW MODEL: checklists guide staff; they do not assert that CRM workflows or underwriting are configured.
  // Review decisions are documented in native CRM Notes; lifecycle updates remain with authorised CRM processes.
  const REVIEW_GROUPS = {
    membership: {
      label:'Membership',
      intro:'Check the portal-submitted membership and its CRM relationships before processing.',
      checks:[
        ['identity','Contact and member profile match the submitted customer'],
        ['selection','Membership type, Guild branch and subscription match the submission'],
        ['payment','Payment status and reference have been verified against the payment source'],
        ['dates','Membership start, expiry and renewal dates have been checked'],
        ['restrictions','Any bans, insurance issues or duplicate membership records have been reviewed']
      ],
      outcomes:['Reviewed – no issue identified','Information or correction required','Escalated for investigation','Unable to proceed']
    },
    insurance: {
      label:'Insurance',
      intro:'Review the policy application and underwriting information. A successful payment does not activate cover.',
      checks:[
        ['customer','Insured customer, business and linked membership have been checked'],
        ['cover','Cover extensions, premiums and risk details match the submitted application'],
        ['people','Insured people and premises information is complete where applicable'],
        ['declarations','All required declarations and supporting evidence have been reviewed'],
        ['underwriting','Underwriting referral, sanctions and eligibility requirements have been assessed or escalated'],
        ['statuses','Application, underwriting, payment and policy statuses have been independently checked']
      ],
      outcomes:['Reviewed – no issue identified','Additional information required','Underwriting referral / escalation','Unable to proceed']
    },
    accreditation: {
      label:'Accreditation',
      intro:'Review the submitted application, centre, course and qualification details.',
      checks:[
        ['applicant','Applicant, Contact and training centre/Account records have been checked'],
        ['centre','Training centre details and any additional centres have been reviewed'],
        ['qualifications','Required qualifications and evidence have been checked'],
        ['offerings','Course offerings and tutor details have been reviewed'],
        ['payment','Quoted fee and payment status have been checked'],
        ['decision','Outstanding requirements and appropriate verification authority have been considered']
      ],
      outcomes:['Reviewed – no issue identified','Information or qualifications required','Escalated for verification','Unable to proceed']
    }
  };
  function reviewKind(entity){return ({Membership:'membership',Deals:'membership',Insurance_Policy:'insurance',Training_Centre_Accred:'accreditation'})[entity]||null;}
  function reviewKey(entity,id){return `${entity}:${id}`;}
  function reviewDraft(entity,id){const key=reviewKey(entity,id);if(!state.reviewDrafts[key])state.reviewDrafts[key]={checked:{},outcome:'',comment:''};return state.reviewDrafts[key];}
  // Reasons an insurance policy must not go ahead without staff action. Used by the attention filter, the Needs attention box and the
  // red banner at the top of the record, so all three always agree. `stop` means do not proceed; `review` means a person must look.
  function insuranceBlocks(r){
    const out=[];if(!r)return out;
    const add=(severity,label,reason)=>out.push({severity,label,reason});
    const why=r.Stop_Reason?` ${r.Stop_Reason}`:'';
    if(r.Underwriting_Status==='Stop')add('stop','Underwriting stop','Underwriting status is Stop. Do not proceed.'+why);
    if(r.Underwriting_Status==='Declined')add('stop','Underwriting declined','Underwriting status is Declined.'+why);
    if(r.Sanctions_Status==='Block')add('stop','Sanctions block','Sanctions status is Block. Do not proceed.');
    if(r.Sanctions_Status==='Review')add('review','Sanctions review','Sanctions status is Review. A manual check is needed.');
    if(r.Sanctions_Status==='Error')add('review','Sanctions check error','The sanctions check returned an error. It has not cleared.');
    if(r.Member_Gate_Result==='Blocked')add('stop','Member gate blocked','The member gate result is Blocked.'+(r.Next_Action?` ${r.Next_Action}`:''));
    if(r.Member_Gate_Result==='Review')add('review','Member gate review','The member gate result is Review.');
    if(r.Document_Status==='Failed')add('review','Policy documents failed','Document status is Failed. Regenerate or check in CRM.');
    if(r.Reprice_Required===true)add('review','Reprice required','The quote needs repricing before payment.');
    return out;
  }
  if(typeof window!=='undefined')window.BGInsurance={blocks:insuranceBlocks};
  function reviewSignals(kind,record){
    const checks=[];const missing=(label,reason)=>checks.push({label,reason});
    const id=record&&record.id;
    if(!id)return checks;
    if(kind==='membership'){
      if(record.Payment_Status && record.Payment_Status!=='Paid')missing('Payment exception',`Payment status: ${record.Payment_Status}`);
      if(record.Banned_From_Membership||record.Banned_From_Insurance||record.Has_Insurance_Issue)missing('Membership restriction','One or more restriction / insurance issue flags are recorded.');
      if(record.Current_Membership_Status==='Expired')missing('Member profile expired','The member profile shows Expired.');
      if(record.Stage && !['Id. Decision Makers','Closed Won','Qualification'].includes(record.Stage))missing('Membership stage to review',`Membership stage: ${DEAL_STAGE_LABELS[record.Stage]||record.Stage}. Check the current membership.`);
    }else if(kind==='insurance'){
      insuranceBlocks(record).forEach(b=>missing(b.label,b.reason));
      if(['Refer','Pending','Manual Review (REC)'].includes(record.Underwriting_Status))missing('Underwriting attention',`Underwriting status: ${record.Underwriting_Status}`);
      if((record.Payment_Status==='Paid'||record.Policy_Status==='Active')&&['','Not Assessed',undefined,null].includes(record.Underwriting_Status))missing('Underwriting not recorded','Paid or active, but no underwriting result is recorded. Check in CRM.');
      if((record.Payment_Status==='Paid'||record.Policy_Status==='Active')&&['','Not Checked',undefined,null].includes(record.Sanctions_Status))missing('Sanctions not recorded','Paid or active, but no sanctions result is recorded. Check in CRM.');
      if(record.Payment_Status!=='Paid')missing('Not recorded as paid',`CRM payment status: ${record.Payment_Status||'not provided'}. This is the CRM field, not a check against the payment provider.`);
      if(record.Policy_Status!=='Active')missing('Policy not active',`Policy status: ${record.Policy_Status||'not provided'}`);
      if(!refId(record.Contact))missing('Customer details missing','The customer could not be confirmed.');
    }else if(kind==='accreditation'){
      if(['Qualifications Outstanding','Needs Information','Needs Processing','Payment Failed'].includes(record.Application_Stage))missing('Action required',`Application stage: ${record.Application_Stage}`);
      if(record.Payment_Status!=='Paid')missing('Payment to review',`Payment status: ${record.Payment_Status||'not provided'}`);
      if(record.Accreditation_Status!=='Verified')missing('Verification not complete',`Accreditation status: ${record.Accreditation_Status||'not provided'}`);
      if(!refId(record.Applicant_Contact))missing('Applicant link missing','Applicant has not been linked.');
    }
    return checks;
  }
  function processingHome(){
    const modules=[['membership','Membership','Membership records, renewals and payments','users-round'],['insurance','Insurance','Policies, declarations and referrals','shield-check'],['accreditation','Accreditation','Applications, qualifications and centres','graduation-cap']];
    return `<div class="process-hero"><span class="process-kicker">APPLICATIONS</span><h2>Review applications</h2><p>Find a submitted application, review its details and continue processing in CRM.</p></div>
      <div class="process-entry-grid">${modules.map(([kind,label,desc,iconName])=>`<article class="process-entry process-entry--${kind}"><div class="entry-icon">${icon(iconName)}</div><h3>${label}</h3><p>${desc}</p><button type="button" class="button secondary" data-action="browse" data-kind="${kind}">View applications ${icon('chevron-right')}</button></article>`).join('')}</div>
      ${OPERATIONAL_UAT&&!NEW_APPLICATIONS?'<p class="v12-muted">Operational UAT: existing customer and application records only. New applications and financial journeys are not available in this release.</p>':`<div class="create-cta"><div><strong>Start a new application</strong><p>Start a combined Membership and Insurance or Accreditation application.</p></div><div class="create-cta-actions"><button type="button" class="button secondary" data-action="journey-start" data-kind="membership">Membership and Insurance</button><button type="button" class="button secondary" data-action="journey-start" data-kind="accreditation">Accreditation</button></div></div>`}`;
  }
  function processingPanel(entity,record){
    const kind=reviewKind(entity);if(!kind)return'';
    const signals=reviewSignals(kind,record);
    return `<section class="process-sheet" aria-label="Application actions">
      <div class="sheet-heading"><div><span class="process-kicker">APPLICATION REVIEW</span><h2>${esc(rowTitle(entity,record))}</h2><p>Review the information below, then make any changes using the existing CRM process.</p></div>${badge(record.Application_Stage||record.Underwriting_Status||record.Payment_Status||record.Current_Membership_Status)}</div>
      ${signals.length?`<div class="signal-list"><strong>${icon('alert-circle')} Needs attention</strong>${signals.map(s=>`<div class="signal"><b>${esc(s.label)}</b><span>${esc(s.reason)}</span></div>`).join('')}</div>`:''}
      <div class="sheet-actions"><button type="button" class="button primary" data-action="open" data-entity="${esc(entity)}" data-id="${esc(record.id)}">${icon('arrow-up-right')} Open in CRM</button><button type="button" class="button secondary" data-action="email" data-entity="${esc(entity)}" data-id="${esc(record.id)}">Send email (opens CRM)</button><button type="button" class="button secondary" data-action="crm-actions" data-entity="${esc(entity)}" data-id="${esc(record.id)}">More CRM actions (opens CRM)</button><button type="button" class="button secondary" data-action="note" data-entity="${esc(entity)}" data-id="${esc(record.id)}">${icon('sticky-note')} Add note</button><button type="button" class="button secondary" data-action="task" data-entity="${esc(entity)}" data-id="${esc(record.id)}">${icon('list-todo')} Create task</button><button type="button" class="button secondary" data-action="refresh-record" data-entity="${esc(entity)}" data-id="${esc(record.id)}">${icon('refresh-cw')} Refresh</button></div>
    </section>`;
  }
  async function saveReview(entity,id){
    const focus=state.focus;
    if(!focus||focus.entity!==entity||!idsEqual(focus.record.id,id))return setNotice('Open the record to review it first.','error');
    const kind=reviewKind(entity),cfg=REVIEW_GROUPS[kind],draft=reviewDraft(entity,id);
    if(!draft.outcome)return setNotice('Choose a review outcome before saving.','error');
    if(!draft.comment.trim())return setNotice('Please add a note explaining the review.','error');
    if(state.savingReview)return;
    const done=cfg.checks.filter(([key])=>draft.checked[key]).map(([,label])=>label);
    const pending=cfg.checks.filter(([key])=>!draft.checked[key]).map(([,label])=>label);
    const note=`Beauty Guild · Phase 1 processing review\nArea: ${cfg.label}\nOutcome: ${draft.outcome}\nChecked (${done.length}/${cfg.checks.length}):\n${done.map(x=>'- '+x).join('\n')||'- None'}\nNot yet checked:\n${pending.map(x=>'- '+x).join('\n')||'- None'}\nReviewer's notes:\n${draft.comment.trim()}\n\nThis note documents a staff review. It is not an underwriting, accreditation, membership activation or payment approval.`;
    state.savingReview=true;setNotice('');render();
    try{
      if(state.demo){setNotice('Demonstration only: review was not saved to CRM.','info');return;}
      assertSaved(await api().addNotes({Entity:entity,RecordID:id,Title:`${cfg.label} processing review · ${draft.outcome}`,Content:note}));
      setNotice('Review notes saved.','success');
      state.reviewDrafts[reviewKey(entity,id)]={checked:{},outcome:'',comment:''};
    }catch(err){setNotice(`Could not save review: ${err.message||err}`,'error');}
    finally{state.savingReview=false;render();}
  }

  const cancellationState={busy:false,quote:null,error:'',response:null,dealId:'',contactId:'',scenario:'',effectiveDate:'',reason:'',request:null,confirmed:null,failedCancellationId:'',tab:'details',overridePence:'',overrideReason:'',customerName:'',memberType:''};
  function cancellationDialog(){
    let d=document.getElementById('staff-cancellation-dialog');
    if(!d){d=document.createElement('dialog');d.id='staff-cancellation-dialog';d.className='staff-cancellation-dialog';document.body.appendChild(d);}
    return d;
  }
  function cancellationHtml(){
    const c=cancellationState,q=c.quote;
    const money=n=>n!==null&&n!==undefined&&n!==''&&Number.isSafeInteger(Number(n))?'£'+(Number(n)/100).toFixed(2):'Not supplied';
    const warnings=a=>Array.isArray(a)&&a.length?'<div class="staff-cancel-alert" role="note"><strong>Important information</strong><ul>'+a.map(v=>'<li>'+esc(v.message||v.code||String(v))+'</li>').join('')+'</ul></div>':'';
    const tabs=[['details','Membership'],['quote','Refund quote'],['review','Review & authorise'],['outcome','Outcome']];
    const allowed=id=>PREVIEW_COMPONENTS||id==='details'||id==='quote'&&!!c.response||id==='review'&&!!(c.response?.quotable&&q&&/^[a-f0-9]{32}$/i.test(c.response.inputsHash||''))||id==='outcome'&&!!(c.confirmed||c.failedCancellationId);
    const tabNav='<nav class="staff-cancellation-tabs" role="tablist" aria-label="Cancellation steps">'+tabs.map(([id,label],idx)=>'<button type="button" role="tab" id="staff-cancel-tab-'+id+'" aria-controls="staff-cancel-panel-'+id+'" aria-selected="'+(c.tab===id?'true':'false')+'" tabindex="'+(c.tab===id?'0':'-1')+'" class="staff-cancellation-tab '+(c.tab===id?'active':'')+'" data-action="membership-cancel-tab" data-tab="'+id+'" '+(allowed(id)?'':'disabled')+'>'+(idx+1)+'. '+label+'</button>').join('')+'</nav>';
    const breakdown=q?'<div class="staff-cancellation-amounts"><div><span>Membership refund</span><strong>'+money(q.membership?.refundPence)+'</strong></div><div><span>Insurance refund</span><strong>'+money(q.insurance?.refundPence)+'</strong></div><div><span>Cancellation fee</span><strong>'+money(q.feeAppliedPence)+'</strong></div><div class="staff-cancel-total"><span>Net refund</span><strong>'+money(q.netRefundPence)+'</strong></div></div>':'';
    const form='<div class="staff-cancellation-form"><label>Requested action<select id="staff-cancellation-scenario"><option value="cancel_associate" '+(c.scenario==='cancel_associate'?'selected':'')+'>Cancel Associate membership</option><option value="cancel_full" '+(c.scenario==='cancel_full'?'selected':'')+'>Cancel Full membership</option><option value="downgrade_full" '+(c.scenario==='downgrade_full'?'selected':'')+'>Downgrade Full to Associate</option></select></label><label>Effective date<input id="staff-cancellation-date" type="date" value="'+esc(c.effectiveDate)+'"></label></div>'+
      '<details class="staff-cancel-advanced"><summary>Advanced refund adjustment</summary><p class="v12-muted">Only enter an override when authorised. Values are in pence and require a reason.</p><div class="staff-cancellation-form"><label>Membership refund override (pence)<input id="staff-cancellation-override" type="number" min="0" step="1" value="'+esc(c.overridePence)+'" placeholder="Use standard calculation"></label><label>Reason for override<input id="staff-cancellation-reason" value="'+esc(c.overrideReason)+'" placeholder="Required for an override"></label></div></details>'+
      '<div class="staff-cancellation-actions"><button type="button" class="button primary" data-action="membership-cancel-quote" '+(c.busy?'disabled':'')+'>Calculate refund quote →</button></div>';
    const panel=(id,body)=>'<section class="staff-cancellation-panel" id="staff-cancel-panel-'+id+'" role="tabpanel" aria-labelledby="staff-cancel-tab-'+id+'" '+(c.tab===id?'':'hidden')+'>'+body+'</section>';
    return '<div class="staff-cancellation-head"><div><h2>Cancellation & downgrade</h2><p>'+esc(c.customerName||'Selected customer')+' · '+esc(c.memberType||'Membership')+'</p></div><button type="button" class="button secondary" data-action="membership-cancel-close">Close</button></div>'+
      (PREVIEW_COMPONENTS?'<div class="bg-preview-banner" role="note"><strong>Preview</strong> This shows how cancellation and downgrade will look. Nothing is quoted, refunded or cancelled yet.</div>':'')+
      tabNav+
      '<div class="staff-cancellation-context"><span>Membership reference</span><strong>'+esc(c.dealId||'Not recorded')+'</strong><span class="staff-cancel-context-note">Quoting does not cancel membership or issue a refund.</span></div>'+
      (c.busy?'<p role="status" class="staff-cancellation-busy">Checking CRM and the payment records…</p>':'')+
      (c.error?'<p class="v12-warning" role="alert">'+esc(c.error)+'</p>':'')+
      panel('details','<h3>What would the customer like to do?</h3>'+form)+
      panel('quote','<h3>Refund quotation</h3>'+(c.response?(c.response.quotable&&q?breakdown+'<p class="v12-muted">Effective: '+esc(q.effectiveDate||'Not recorded')+' · Cooling off: '+(q.coolingOff?'Yes':'No')+'</p>':'<p class="v12-warning">The backend could not produce an eligible cancellation quote.</p>')+warnings(c.response.blocking)+warnings(c.response.warnings):'<p class="v12-muted">Calculate the refund using the current membership and payment information.</p>')+
        '<div class="staff-cancellation-actions"><button type="button" class="button secondary" data-action="membership-cancel-tab" data-tab="details">← Edit request</button>'+(allowed('review')?'<button type="button" class="button primary" data-action="membership-cancel-tab" data-tab="review">Review & authorise →</button>':'')+'</div>')+
      panel('review','<h3>Review before processing</h3><p class="v12-muted">Confirm the refund, effective date and warnings with the customer. The backend will recheck the quote before performing any action.</p>'+breakdown+warnings(c.response?.blocking)+warnings(c.response?.warnings)+
        (allowed('review')?'<label class="staff-cancel-authorise"><input type="checkbox" id="staff-cancel-authorise"> I have reviewed this change, refund, effective date and warnings, and authorise the cancellation.</label><div class="staff-cancellation-actions"><button type="button" class="button secondary" data-action="membership-cancel-tab" data-tab="quote">← Refund quote</button><button type="button" class="button primary" data-action="membership-cancel-confirm" '+(c.busy?'disabled':'')+'>Confirm and process change</button></div>':'<p class="v12-warning">Obtain an eligible quotation first.</p>'))+
      panel('outcome','<h3>Processing outcome</h3>'+(c.confirmed?'<div class="staff-cancel-outcome"><p><strong>Status:</strong> '+esc(c.confirmed.status||'Not recorded')+'</p><p><strong>Cancellation reference:</strong> '+esc(c.confirmed.cancellationId||'Not returned')+'</p><p><strong>Net refund:</strong> '+money(c.confirmed.netRefundPence)+'</p><p><strong>Refund operations:</strong> '+esc((c.confirmed.refunds||[]).length)+' recorded</p></div><p class="v12-muted">Refresh the CRM Membership and policy records to see the latest statuses.</p>':'<p class="v12-muted">No completed cancellation recorded in this session.</p>')+
        (c.failedCancellationId?'<div class="staff-cancellation-actions"><button type="button" class="button secondary" data-action="membership-cancel-retry" '+(c.busy?'disabled':'')+'>Retry incomplete cancellation</button></div>':''));
  }
  function saveCancellationForm(){
    const c=cancellationState,d=cancellationDialog();
    const scenario=d.querySelector('#staff-cancellation-scenario')?.value;
    const date=d.querySelector('#staff-cancellation-date')?.value;
    const override=d.querySelector('#staff-cancellation-override')?.value?.trim();
    const reason=d.querySelector('#staff-cancellation-reason')?.value;
    if(scenario!==undefined)c.scenario=scenario;
    if(date!==undefined)c.effectiveDate=date;
    if(override!==undefined)c.overridePence=override;
    if(reason!==undefined)c.overrideReason=reason;
    if(c.request&&(c.request.scenario!==c.scenario||c.request.effectiveDate!==c.effectiveDate||
        String(c.request.membershipRefundPence??'')!==String(c.overridePence||'')||
        String(c.request.overrideReason||'')!==String(c.overridePence?c.overrideReason:''))){
      c.response=null;c.quote=null;c.request=null;c.confirmed=null;
      c.error='The request has changed. Calculate a new quote before authorising.';
      c.tab='details';
    }
  }
  if(typeof document!=='undefined')document.addEventListener('click',event=>{
    const action=event.target?.closest?.('[data-action]')?.dataset?.action;
    if(!event.target?.closest?.('#staff-cancellation-dialog'))return;
    if(action==='membership-cancel-tab'){
      saveCancellationForm();
      const tab=event.target.closest('[data-tab]')?.dataset.tab;
      const c=cancellationState;
      const enabled=tab==='details'||tab==='quote'&&c.response||tab==='review'&&c.response?.quotable&&c.quote||tab==='outcome'&&(c.confirmed||c.failedCancellationId);
      if(enabled){c.tab=tab;cancellationDialog().innerHTML=cancellationHtml();const target=cancellationDialog().querySelector('#staff-cancel-tab-'+tab);target?.focus();}
      event.preventDefault();
    }
    else if(action==='membership-cancel-close'){cancellationDialog().close();event.preventDefault();}
    else if(action==='membership-cancel-quote'){quoteCancellation();event.preventDefault();}
    else if(action==='membership-cancel-confirm'){confirmCancellation();event.preventDefault();}
    else if(action==='membership-cancel-retry'){retryCancellation();event.preventDefault();}
  });
  if(typeof document!=='undefined')document.addEventListener('keydown',event=>{
    const current=event.target?.closest?.('#staff-cancellation-dialog [role="tab"]');
    if(!current||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const candidates=[...cancellationDialog().querySelectorAll('.staff-cancellation-tab:not(:disabled)')];
    if(!candidates.length)return;
    const index=candidates.indexOf(current),last=candidates.length-1;
    const next=event.key==='Home'?0:event.key==='End'?last:event.key==='ArrowRight'?(index+1)%(last+1):(index-1+last+1)%(last+1);
    candidates[next]?.click();event.preventDefault();
  });
  function openCancellation(record){
    if(!state.contact?.id||!record?.id){setNotice('Open a Membership transaction linked to a CRM Contact before requesting cancellation.','error');return;}
    const type=String(record.Membership_Type||record.Member_Type||record.Membership_Level||'').toLowerCase();
    const scenario=type.includes('associate')?'cancel_associate':'cancel_full';
    Object.assign(cancellationState,{busy:false,quote:null,response:null,error:'',request:null,confirmed:null,failedCancellationId:'',dealId:String(record.id),contactId:String(state.contact.id),scenario,effectiveDate:new Date().toISOString().slice(0,10),overridePence:'',overrideReason:'',tab:'details',customerName:rowTitle(M.CONTACT,state.contact),memberType:String(record.Membership_Type||record.Member_Type||'Membership')});
    const d=cancellationDialog();d.innerHTML=cancellationHtml();d.showModal?.();
  }
  async function quoteCancellation(){
    const c=cancellationState;if(c.busy)return;
    const d=cancellationDialog();
    saveCancellationForm();
    const refund=c.overridePence,reason=c.overrideReason;
    if(!c.effectiveDate){c.error='An effective date is required.';d.innerHTML=cancellationHtml();return;}
    const body={contactId:c.contactId,membershipId:c.dealId,scenario:c.scenario,effectiveDate:c.effectiveDate};
    if(refund!==''){if(!/^\d+$/.test(refund)){c.error='Refund override must be a whole number of pence.';d.innerHTML=cancellationHtml();return;}if(!reason){c.error='Give a reason for the refund override.';d.innerHTML=cancellationHtml();return;}body.membershipRefundPence=Number(refund);body.overrideReason=reason;}
    c.busy=true;c.error='';c.response=null;c.quote=null;c.request=null;c.confirmed=null;c.failedCancellationId='';d.innerHTML=cancellationHtml();
    try{
      const result=await window.BGStaffApi.call('cancellation_quote',body);
      if(typeof result?.quotable!=='boolean')throw Error('The CRM dispatcher has not returned the cancellation quote contract. Confirm that cancellation_quote is mapped to POST /staff/cancellation.');
      c.response=result;c.quote=result.quotable?result.quote:null;c.request=body;c.tab='quote';
    }catch(e){c.error=String(e.message||e);}
    finally{c.busy=false;d.innerHTML=cancellationHtml();}
  }
  async function confirmCancellation(){
    const c=cancellationState,d=cancellationDialog();
    if(c.busy||!c.response?.quotable||!c.request||!c.quote)return;
    if(!/^[a-f0-9]{32}$/i.test(String(c.response.inputsHash||'')))return;
    if(!Number.isSafeInteger(c.quote.netRefundPence)){c.error='An exact refund amount was not returned by the backend.';d.innerHTML=cancellationHtml();return;}
    if(!d.querySelector('#staff-cancel-authorise')?.checked){c.error='Review and authorise the cancellation before confirming.';d.innerHTML=cancellationHtml();return;}
    const approved=window.confirm('FINAL CONFIRMATION: This will create a CRM cancellation, end or schedule the end of Stripe subscriptions and issue any eligible refunds. Continue?');
    if(!approved)return;
    c.busy=true;c.error='';d.innerHTML=cancellationHtml();
    try{
      const result=await window.BGStaffApi.call('cancellation_confirm',{...c.request,confirmNetRefundPence:c.quote.netRefundPence,inputsHash:c.response.inputsHash});
      if(!result?.cancellationId||!result?.status)throw Error('Cancellation execution was not confirmed by the backend. Check CRM before retrying.');
      c.confirmed=result;c.response=null;c.quote=null;c.failedCancellationId=/failed|pending|partial/i.test(result.status)?String(result.cancellationId):'';c.tab='outcome';
    }catch(e){
      c.error=String(e.message||e);
      const id=e?.details?.cancellationId||e?.response?.details?.cancellationId;
      if(/^\d{10,25}$/.test(String(id||''))){c.failedCancellationId=String(id);c.tab='outcome';}
      c.response=null;c.quote=null;
    }finally{c.busy=false;d.innerHTML=cancellationHtml();}
  }
  async function retryCancellation(){
    const c=cancellationState,d=cancellationDialog(),id=c.failedCancellationId;
    if(c.busy||!/^\d{10,25}$/.test(String(id||'')))return;
    if(!window.confirm('Resume the existing cancellation from the step recorded in CRM? The backend prevents duplicate refunds.'))return;
    c.busy=true;c.error='';d.innerHTML=cancellationHtml();
    try{
      const result=await window.BGStaffApi.call('cancellation_retry',{cancellationId:id});
      if(!result?.cancellationId||!result?.status)throw Error('Retry did not return a confirmed cancellation state.');
      c.confirmed=result;c.failedCancellationId=/failed|pending|partial/i.test(result.status)?id:'';c.tab='outcome';
    }catch(e){c.error=String(e.message||e);}
    finally{c.busy=false;d.innerHTML=cancellationHtml();}
  }
  function uiTone(v){return({ok:'success',attention:'warning',danger:'danger',info:'info',draft:'draft',neutral:'neutral'})[statusClass(v)]||'neutral';}
  // Pure builder for the membership hub, so the layout can be tested and reused without CRM.
  function membershipHubHtml(d){
    const UI=d.ui,c=d.contact,deals=d.deals||[],policies=d.policies||[],ext=d.extensions||[],active=d.activeDeal,prof=d.currentProfile,ic=d.icon||(()=>'');
    const val=(r,f)=>{const k=f.find(x=>r&&r[x]!==undefined&&r[x]!==null&&r[x]!=='');return k?txt(r[k]):'';};
    const cid=esc(c.id),name=d.contactName||'Customer';
    const memberType=val(prof,['Current_Member_Type','Membership_Type'])||val(active,['Membership_Type']);
    const memberStatus=val(prof,['Current_Membership_Status','Membership_Status']);
    const pay=val(active,['Payment_Status']);
    const exp=UI.expiry(active&&(active.Expiry_Date||active.Renewal_Date||active.End_Date),d.now);
    const mainPolicy=policies[0],polStatus=val(mainPolicy,['Policy_Status','Application_Status']);
    const header=UI.header({kicker:'Membership management',name,badge:memberType,chips:[c.Email,c.Mobile||c.Phone].filter(Boolean).map(x=>txt(x)),actions:
      `<button type="button" class="button secondary" data-action="note" data-entity="Contacts" data-id="${cid}">${ic('sticky-note')} Add note</button><button type="button" class="button secondary" data-action="task" data-entity="Contacts" data-id="${cid}">${ic('list-todo')} Create task</button><button type="button" class="button secondary" data-action="docs-open" data-entity="Contacts" data-id="${cid}">${ic('file-plus')} Generate documents</button><button type="button" class="button secondary" data-action="select" data-entity="Contacts" data-id="${cid}">Customer profile</button>`});
    const tiles='<div class="bg-tiles">'+
      UI.tile({icon:ic('users-round'),label:'Member status',value:memberStatus||'Not recorded',sub:memberType,tone:memberStatus?uiTone(memberStatus):'warning'})+
      UI.tile({icon:ic('clipboard-list'),label:'Membership payment',value:pay||'Not recorded',sub:val(active,['Stage','Purchase_Type']),tone:pay?uiTone(pay):'warning'})+
      UI.tile({icon:ic('refresh-cw'),label:'Renewal and expiry',value:exp.value,sub:exp.sub,tone:exp.tone,pct:exp.pct})+
      UI.tile({icon:ic('shield-check'),label:'Insurance',value:policies.length?policies.length+(policies.length===1?' policy':' policies'):'None',sub:policies.length?polStatus:'No linked policy',tone:policies.length?uiTone(polStatus):'neutral'})+'</div>';
    const dealRow=(x,i)=>{const when=UI.niceDate(x.Expiry_Date||x.Renewal_Date||x.End_Date);return UI.row({attrs:'data-action="select" data-entity="Deals" data-id="'+esc(x.id)+'"',title:val(x,['Deal_Name','Name'])||'Membership',tag:i===0?'Latest':'',pills:[val(x,['Payment_Status'])?[val(x,['Payment_Status']),uiTone(val(x,['Payment_Status']))]:null,val(x,['Stage'])?[val(x,['Stage']),uiTone(val(x,['Stage']))]:null],aside:when?'Expires '+when:'No expiry recorded'});};
    const shownDeals=deals.slice(0,2).map(dealRow).join(''),olderDeals=deals.slice(2).map((x,i)=>dealRow(x,i+2)).join('');
    const membershipBody=deals.length?shownDeals+(olderDeals?'<details class="bg-more"><summary>Show '+(deals.length-2)+' earlier</summary>'+olderDeals+'</details>':''):UI.empty({title:'No memberships yet',text:'No membership transactions were returned from CRM.',action:'<button type="button" class="button secondary" data-action="journey-start" data-kind="membership">Start a membership</button>'});
    const polRow=p=>{const st=val(p,['Policy_Status','Application_Status']),pp=val(p,['Payment_Status']),end=UI.niceDate(p.Policy_End_Date||p.End_Date);return UI.row({attrs:'data-action="select" data-entity="Insurance_Policy" data-id="'+esc(p.id)+'"',title:val(p,['Policy_Number','Name'])||'Policy',pills:[st?[st,uiTone(st)]:null,pp?['Payment '+pp.toLowerCase(),uiTone(pp)]:null],aside:end?'Ends '+end:''});};
    const insuranceBody=policies.length?policies.map(polRow).join(''):UI.empty({title:'No insurance yet',text:'This customer has no linked policy.',action:'<button type="button" class="button secondary" data-action="journey-start" data-kind="membership">Start an application</button>'});
    const showCancel=d.cancellation!==false;
    const associateUk=/associate/i.test(String(memberType))&&/^(united kingdom|england|scotland|wales|northern ireland)$/i.test(String(c.Correspondence_Country||c.Mailing_Country||c.Country||'').trim());
    const actions='<div class="bg-actions">'+
      (active&&active.id?'<div class="bg-action-block"><span class="bg-action-label">Change this membership</span><div class="bg-action-btns"><button type="button" class="button secondary" data-action="membership-renew" data-id="'+esc(active.id)+'">Renew membership</button>'+(associateUk?'<button type="button" class="button secondary" data-action="membership-upgrade" data-id="'+esc(active.id)+'">Upgrade to Full with insurance</button>':'')+'</div></div>':'')+
      '<div class="bg-action-block"><span class="bg-action-label">Start something new</span><div class="bg-action-btns"><button type="button" class="button primary" data-action="journey-start" data-kind="membership">New membership</button></div></div>'+
      (active&&active.id&&showCancel?'<div class="bg-action-block bg-action-block--quiet"><span class="bg-action-label">Cancel or downgrade</span><div class="bg-action-btns"><button type="button" class="button secondary" data-action="membership-cancel-open" data-id="'+esc(active.id)+'">Cancellation / downgrade quote'+(d.preview!==false?' <span class="bg-preview-tag">Preview</span>':'')+'</button></div></div>':'')+
      (active&&active.id?'<button type="button" class="bg-row" data-action="select" data-entity="Deals" data-id="'+esc(active.id)+'"><span class="bg-row-main"><span class="bg-row-title">Review current transaction</span></span><span class="bg-row-chev" aria-hidden="true">&rsaquo;</span></button>':'')+'</div>';
    const extBody=ext.length?ext.map(x=>UI.row({attrs:'data-action="select" data-entity="Membership_Extension" data-id="'+esc(x.id)+'"',title:val(x,['Name','Extension_Name','Product_Name'])||'Extension',pills:[val(x,['Status','Payment_Status'])?[val(x,['Status','Payment_Status']),uiTone(val(x,['Status','Payment_Status']))]:null],aside:val(x,['Quantity'])?'Qty '+val(x,['Quantity']):''})).join(''):'No extensions on this membership.';
    return '<section class="membership-workspace bg-hub" aria-label="Membership management">'+header+
      (d.restricted?'<p class="v12-warning">Membership or insurance restrictions are present on a linked transaction. Review before processing a change.</p>':'')+tiles+
      '<div class="bg-grid">'+UI.group({icon:ic('users-round'),title:'Membership',count:deals.length,body:membershipBody,footer:prof&&prof.id?'<button type="button" class="button secondary" data-action="select" data-entity="Membership" data-id="'+esc(prof.id)+'">View member profile</button>':''})+
        UI.group({icon:ic('shield-check'),title:'Insurance',count:policies.length,body:insuranceBody,footer:policies.length?'Open a policy to review its cover'+', request a change (MTA) or generate documents.':''})+'</div>'+
      '<div class="bg-grid">'+UI.group({icon:ic('file-plus'),title:'Extensions',count:ext.length,body:extBody,compact:!ext.length})+
        UI.group({icon:ic('arrow-up-right'),title:'Services',body:actions,footer:'Renewals and upgrades use the same application and payment steps.'+(d.preview!==false?' Cancellation and downgrade are a preview for now.':'')})+'</div></section>';
  }
  function membershipServiceDashboard(entity,record){
    if(![M.PROFILE,M.DEAL].includes(entity)||!state.contact||!window.BGUI)return '';
    const c=state.contact;
    const byRecent=(a,b)=>String(b.Modified_Time||b.Created_Time||'').localeCompare(String(a.Modified_Time||a.Created_Time||''));
    const deals=allFor(M.DEAL).slice().sort(byRecent),profiles=allFor(M.PROFILE),policies=allFor(M.POLICY);
    const currentProfile=profiles.find(x=>String(x.Current_Membership_Status||'').toLowerCase()==='current')||profiles[0];
    const activeDeal=entity===M.DEAL?record:deals.find(x=>String(x.Payment_Status||'').toLowerCase()==='paid')||deals[0];
    const coverage=policies.filter(x=>!activeDeal?.id||String(x.Membership?.id||x.Deal?.id||'')===String(activeDeal.id));
    const shown=(coverage.length?coverage:policies).slice().sort(byRecent);
    return membershipHubHtml({ui:window.BGUI,icon,contact:c,contactName:rowTitle(M.CONTACT,c),deals,policies:shown,extensions:allFor(M.ADDON),activeDeal,currentProfile,restricted:deals.some(x=>x.Banned_From_Membership||x.Banned_From_Insurance||x.Has_Insurance_Issue),preview:PREVIEW_COMPONENTS,cancellation:true});
  }
  function sectionView(kind){const config={membership:{primary:[M.PROFILE,M.DEAL],groups:[[M.PROFILE,M.DEAL],[M.ADDON]]},insurance:{primary:[M.POLICY],groups:[[M.POLICY],[M.EXT,M.PERSON],[M.PREMISES,M.DECLARATION],[M.REVISION]]},accreditation:{primary:[M.ACC],groups:[[M.ACC,M.CENTRE],[M.QUAL,M.OFFER],[M.TUTOR,M.ACCLINK],[M.ACCEXT]]}}[kind];if(!config)return'';
    const f=state.focus;if(!f||state.focusEntityView!==kind)return browserList(kind,state.browseFilter==='attention');if(window.BGCRM12)return `${state.history.length?'<button type="button" class="button secondary" data-action="go-back">'+icon('arrow-left')+' Previous record or list</button>':''}<button class="button secondary" type="button" data-action="back-to-list" data-kind="${kind}">${icon('arrow-left')} All ${kind} records</button>`+contextBar(false)+(kind==='membership'?membershipServiceDashboard(f.entity,f.record):'')+focusPanel(f.entity,f.record);
    const relatedEntities=config.groups.flat().filter(e=>e!==f.entity&&(allFor(e).length||state.errors[e]));const rowGroups=relatedEntities.length?`<div class="related-grid">${relatedEntities.map(e=>listPanel(e,allFor(e))).join('')}</div>`:empty('No additional linked records','The available CRM data does not include additional related records for this application.');
    return `${contextBar()}${reviewKind(f.entity)?processingPanel(f.entity,f.record):''}${focusPanel(f.entity,f.record)}<h3 class="section-title">Linked records</h3>${rowGroups}`;
  }
  function queueView(){return `<div class="queue-controls">${Object.keys(BROWSE_MODULE).map(k=>`<button class="queue-tab ${k===state.queueKind?'selected':''}" data-queue="${k}">${esc(k[0].toUpperCase()+k.slice(1))}</button>`).join('')}</div>${browserList(state.queueKind,state.browseFilter==='attention')}`;}
  // Staff application walkthrough. It deliberately stops before creating application
  // records, saving portal drafts or initiating Stripe. These need the Catalyst staff adapter.
  // Labels and step groups follow Portal V2; this is a demonstration, not a second pricing engine.
  const JOPTIONS={
    yn:[['yes','Yes'],['no','No']],
    countries:[['United Kingdom','United Kingdom'],['England','England'],['Scotland','Scotland'],['Wales','Wales'],['Northern Ireland','Northern Ireland'],['Ireland','Ireland'],['Other','Other']]
  };
  const J=(name,label,type='text',options=null,required=false,when=null)=>({name,label,type,options,required,when});
  const JOURNEY_FLOW={
    membership:{title:'Membership and Insurance',description:'Take a membership application, with insurance where the customer needs it. The Portal decides eligibility and prices.',steps:[]},
    insurance:{title:'Insurance',description:'Use the existing Guild insurance quotation questions and referral process.',steps:[
      {title:'How you work',description:'Select each relevant way the applicant works.',fields:[
        J('insWorking','How you work','multi',[['insWorkingFromHome','I work from home'],['insMobile','I work on a mobile basis'],['insRentedRoom','I rent a treatment room'],['insSubcontractor','I am a self-employed subcontractor'],['insSalon','I own or operate a salon']],true),
        J('country','Country','select',JOPTIONS.countries,true)]},
      {title:'Professional activities',description:'Choose treatments and the cover requested.',fields:[
        J('insTurnover','Annual turnover','select',[['100000','Up to £100,000'],['175000','£100,001 to £175,000'],['250000','£175,001 to £250,000']],true),
        J('insTreatmentExtensions','Specialist treatments','multi',[['advanced_electrolysis','Advanced electrolysis'],['microneedling','Microneedling / dermarolling'],['piercing','Nose / cartilage piercing'],['spmu','Microblading and semi-permanent make-up'],['dermaplaning','Dermaplaning']]),
        J('insTeachingCover','Teaching cover','select',[['none','Not required'],['standard','Standard'],['additional','Additional']])]},
      {title:'People and premises',description:'Additional cover depends on the chosen working method.',fields:[
        J('insNamedPeopleCover','Cover for named employees or subcontractors','radio',JOPTIONS.yn),
        J('insEquipmentTier','Equipment cover','select',[['0','None'],['5000','Up to £5,000'],['10000','Up to £10,000'],['15000','Up to £15,000'],['20000','Up to £20,000']]),
        J('insContents','Contents cover','radio',JOPTIONS.yn),J('insBuildingsCover','Buildings cover','radio',JOPTIONS.yn,null,a=>(a.insWorking||[]).includes('insSalon')),
        J('insPremisesPostcode','Premises postcode') ]},
      {title:'Underwriting declarations',description:'Any referral or stop decision is made by the Portal and CRM automations, not by staff.',fields:[
        J('insClaims','Previous claims or losses','radio',JOPTIONS.yn,true),J('insDeclined','Insurance previously declined','radio',JOPTIONS.yn,true),
        J('insFloodHistory','Flood history','radio',JOPTIONS.yn),J('insSubsidenceHistory','Subsidence history','radio',JOPTIONS.yn)]},
      {title:'Review and confirmations',description:'Check the details before seeking a real quote.',fields:[
        J('insQualified','Appropriate qualifications confirmed','radio',JOPTIONS.yn,true),
        J('insAccuracy','Information supplied is accurate','radio',JOPTIONS.yn,true),
        J('insTerms','Terms and non-advised sale confirmed','radio',JOPTIONS.yn,true),J('startDate','Requested policy start date','date')]}
    ]},
    accreditation:{title:'Accreditation',description:'Training centre accreditation with qualifications, tutors and courses.',steps:[
      {title:'Applicant and school',description:'Applicant and training organisation.',fields:[
        J('schoolName','School or training organisation','text',null,true),J('phone','School telephone','tel'),J('email','School email','email'),J('website','Website')]},
      {title:'Training centre',description:'The centre country determines UK or international accreditation.',fields:[
        J('centreName','Training centre name','text',null,true),J('centreAddress1','Address line 1'),J('centreTown','Town / city'),J('centrePostcode','Postcode'),J('centreCountry','Centre country','select',JOPTIONS.countries,true)]},
      {title:'Tutors and additional venues',description:'Collect the number of tutors and venues. The Portal links the actual records.',fields:[
        J('otherTutors','Additional tutors used','radio',JOPTIONS.yn,true),J('tutorsCount','Number of tutors','number',null,false,a=>a.otherTutors==='yes'),
        J('additionalCentres','Additional training centres','radio',JOPTIONS.yn,true)]},
      {title:'Courses',description:'Course offerings must be selected from live permitted GTi courses in production.',fields:[
        J('courseSummary','Courses to be offered','textarea'),J('teachingQualification','Recognised teaching qualification held','radio',JOPTIONS.yn,true)]},
      {title:'Declarations and start date',description:'Customer declarations and qualification evidence.',fields:[
        J('qualifiedSixMonths','Qualified in subjects for at least six months','radio',JOPTIONS.yn,true),
        J('evidenceAvailable','Qualification evidence is available','radio',JOPTIONS.yn,true),
        J('termsAccepted','Terms and privacy confirmed','radio',JOPTIONS.yn,true),J('startDate','Requested accreditation start date','date')]}
    ]}
  };
  function initJourney(kind){if(!state.journey)state.journey={kind:kind||null,step:-1,contact:state.contact?{...state.contact}:null,answers:{},contactResults:[],customerSearch:'',formError:'',contactCreating:false};else if(kind&&state.journey.kind!==kind){state.journey.kind=kind;state.journey.step=-1;state.journey.answers={};}}
  function journeyField(f,a){if(f.when&&!f.when(a))return'';const id='j-'+f.name;const v=a[f.name];const val=x=>String(x??'');const options=f.options||[];
    if(f.type==='radio'||f.type==='multi'||f.type==='checkbox'){
      const multi=f.type==='multi',opts=f.type==='checkbox'?[[true,'Include']]:options;
      return `<fieldset class="journey-field"><legend>${esc(f.label)}${f.required?' *':''}</legend><div class="journey-options">${opts.map(([key,label])=>{const selected=multi?Array.isArray(v)&&v.includes(key):f.type==='checkbox'?Boolean(v):v===key;return `<label class="journey-choice"><input data-journey-field="${esc(f.name)}" type="${multi||f.type==='checkbox'?'checkbox':'radio'}" name="${esc(f.name)}" value="${esc(key)}" ${selected?'checked':''}/><span>${esc(label)}</span></label>`}).join('')}</div></fieldset>`;
    }
    const common=`id="${id}" data-journey-field="${esc(f.name)}" ${f.required?'required':''}`;
    let input=f.type==='select'?`<select ${common}><option value="">Select…</option>${options.map(([key,label])=>`<option value="${esc(key)}" ${v===key?'selected':''}>${esc(label)}</option>`).join('')}</select>`:f.type==='textarea'?`<textarea ${common} rows="3">${esc(val(v))}</textarea>`:`<input ${common} type="${esc(f.type)}" value="${esc(val(v))}" />`;
    return `<label class="journey-field" for="${id}"><span>${esc(f.label)}${f.required?' *':''}</span>${input}</label>`;
  }
  function visibleJourneySteps(){const j=state.journey;return(j&&JOURNEY_FLOW[j.kind]?.steps||[]).filter(x=>!x.when||x.when(j.answers));}
  function ensureJourneyMemberships(j){
    if(!j||j.kind!=='membership'||!j.contact||!j.contact.id||j.step<0||j.membershipChoices||j.membershipChoicesLoading||state.demo)return;
    j.membershipChoicesLoading=true;
    searchRecords(M.DEAL,'Contact_Name',String(j.contact.id)).then(rows=>{j.membershipChoices=rows.map(r=>({id:String(r.id),label:[r.Deal_Name||r.Name||'Membership',r.Membership_Type,r.Stage,r.Expiry_Date?'expires '+r.Expiry_Date:''].filter(Boolean).join(' · ')}));}).catch(()=>{j.membershipChoices=[];}).finally(()=>{j.membershipChoicesLoading=false;if(state.view==='create')render();});
  }
  function renderJourney(){initJourney();const j=state.journey;if(j.kind&&j.step>=0){if(window.BGJourney12){ensureJourneyMemberships(j);return window.BGJourney12.render(j);}return '<section class="journey-shell"><div class="journey-validation" role="alert">The application form did not load. Refresh the Staff Workspace and try again. If it still does not load, tell your A2Z Cloud contact. Your entries cannot be saved until it loads.</div><div class="journey-top-nav"><button type="button" class="button secondary" data-action="journey-back">← Back</button> <button type="button" class="button secondary" data-action="journey-reset">Start again</button> <button type="button" class="button secondary" data-action="journey-exit">Leave New application</button></div></section>';}if(!j.kind){return `<section class="journey-shell"><div class="journey-top-nav"><button type="button" class="button secondary journey-top-back" data-action="journey-exit">← Back to workspace</button></div><div class="journey-heading"><span class="process-kicker">NEW APPLICATION</span><h2>Select application type</h2><p>Start a staff-assisted Guild application for an existing or new CRM customer.</p></div><div class="journey-draft-entry"><strong>Resume an existing application</strong><p>Choose a customer below, or use the current CRM customer, to retrieve their saved applications.</p><button type="button" class="button secondary" data-action="journey-find-drafts">Find draft applications</button></div><div class="journey-type-grid">${Object.entries(JOURNEY_FLOW).filter(([kind])=>kind!=='insurance').map(([kind,c])=>`<button class="journey-type-card journey-type-card--${kind}" data-action="journey-type" data-kind="${kind}"><strong>${esc(c.title)}</strong><small>${esc(c.description)}</small><span>Start journey →</span></button>`).join('')}</div></section>`;}
    const cfg=JOURNEY_FLOW[j.kind],steps=visibleJourneySteps(),index=Math.min(j.step,steps.length);const current=steps[index],isContact=index<0,atPay=index>=steps.length;
    const labels=['Customer',...steps.map(x=>x.title),'Payment'];const active=isContact?0:atPay?labels.length-1:index+1;
    const bar=`<div class="journey-progress">${labels.map((l,i)=>`<span class="${i===active?'current':i<active?'done':''}">${i+1}. ${esc(l)}</span>`).join('')}</div>`;
    const notice='<div class="journey-preview-notice"><strong>Customer selection</strong><span>Choose the customer first, or create them if they are new. You can then save the application to CRM and resume it later.</span></div>';
    let body='';
    if(isContact){
      const person=j.contact;
      const full=person?rowTitle('Contacts',person):'';
      const initials=full.trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
      let contactBody='';
      if(person){
        contactBody='<div class="selected-customer"><span class="staff-contact-avatar" aria-hidden="true">'+esc(initials)+'</span><div class="staff-selected-info"><small>SELECTED CUSTOMER</small><strong>'+esc(full)+'</strong><small>'+esc(person.Email||'No email recorded')+'</small></div><button type="button" class="linklike" data-action="journey-clear-contact">Change customer</button></div>'+
          '<p class="v12-muted">The application will use this CRM Contact. Confirm the customer with them before continuing.</p>';
      }else{
        const list=j.contactResults.length?'<div class="journey-contact-results" role="list">'+j.contactResults.map(c=>{
          const label=rowTitle('Contacts',c),abbr=label.trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
          return '<button type="button" role="listitem" data-action="journey-select-contact" data-id="'+esc(c.id)+'"><span class="staff-contact-avatar" aria-hidden="true">'+esc(abbr)+'</span><span class="staff-contact-label"><strong>'+esc(label)+'</strong><small>'+esc(c.Email||'No email recorded')+'</small></span><span class="staff-contact-select">Select →</span></button>';
        }).join('')+'</div>':'';
        contactBody='<div class="journey-customer-find"><label>Find an existing CRM customer<input type="search" data-journey-customer-search="true" placeholder="Search name or email address" value="'+esc(j.customerSearch||'')+'" /></label><button type="button" class="button secondary" data-action="journey-search-customer">Search CRM</button></div>'+list+
          '<details class="journey-contact-add"><summary>Customer not found? Create a CRM Contact</summary><p>Creating a Contact is a real CRM write. The system checks for an existing email first.</p><div class="journey-form"><label>First name<input data-journey-new-contact="First_Name" /></label><label>Last name<input data-journey-new-contact="Last_Name" /></label><label>Email<input type="email" data-journey-new-contact="Email" /></label><label>Mobile<input type="tel" data-journey-new-contact="Mobile" /></label></div><button class="button secondary" data-action="journey-create-contact" '+(j.contactCreating?'disabled':'')+'>'+(j.contactCreating?'Creating…':'Create CRM Contact')+'</button></details>';
      }
      body='<div class="journey-step"><h3 class="staff-contact-intro">'+(person?'Customer confirmed':'Who is this application for?')+'</h3>'+contactBody+'</div>';
    }
    else if(atPay){const entries=steps.flatMap(s=>s.fields).filter(f=>(!f.when||f.when(j.answers))&&j.answers[f.name]!==undefined&&j.answers[f.name]!==''&&j.answers[f.name]!==false);body=`<div class="journey-step"><span class="process-kicker">REVIEW AND PAYMENT</span><h3>Application preview complete</h3><p>Review the entered information. The quote and payment link will be generated by the existing Catalyst service in a future integration; no price has been calculated here.</p><div class="journey-review"><div><b>Customer</b><span>${esc(rowTitle('Contacts',j.contact))}</span></div><div><b>Service</b><span>${esc(cfg.title)}</span></div>${entries.map(f=>`<div><b>${esc(f.label)}</b><span>${esc(Array.isArray(j.answers[f.name])?j.answers[f.name].join(', '):j.answers[f.name])}</span></div>`).join('')}</div><div class="payment-stop"><strong>Payment link</strong><p>Reached the agreed demonstration stopping point. Generating a payable quote, saving the application and calling Stripe are not enabled in this build.</p><button type="button" class="button primary" disabled>Generate payment link · Coming soon</button></div></div>`;}
    else body=`<div class="journey-step"><span class="process-kicker">${esc(cfg.title.toUpperCase())} · STEP ${index+1} OF ${steps.length}</span><h3>${esc(current.title)}</h3><p>${esc(current.description||'')}</p><div class="journey-form">${current.fields.map(f=>journeyField(f,j.answers)).join('')}</div></div>`;
    return `<section class="journey-shell"><div class="journey-top-nav"><button type="button" class="button secondary journey-top-back" data-action="journey-back">← ${isContact?"Application types":"Previous step"}</button></div><div class="journey-heading"><span class="process-kicker">STAFF-ASSISTED APPLICATION</span><h2>${esc(cfg.title)} application</h2><p>${esc(cfg.description)}</p></div>${notice}${isContact&&j.contact?`<div class="journey-footer"><button type="button" class="button secondary" data-action="journey-drafts">Find saved drafts for this customer</button></div>${j.draftsError?`<div class="journey-validation">${esc(j.draftsError)}</div>`:""}${Array.isArray(j.availableDrafts)?j.availableDrafts.map(d=>`<button type="button" class="button secondary" data-action="journey-load-draft" data-service="${esc(d.service)}" data-id="${esc(d.id)}">Resume ${esc(d.service)} draft</button>`).join(""):""}`:""}${bar}${j.formError?`<div class="journey-validation">${esc(j.formError)}</div>`:''}${body}<div class="journey-footer"><button type="button" class="button secondary" data-action="journey-back">← Back</button>${!atPay?`<button type="button" class="button primary" data-action="journey-next">${isContact?'Continue with customer':index===steps.length-1?'Review / Payment step':'Continue'} →</button>`:''}<button type="button" class="linklike" data-action="journey-reset">Start again</button></div></section>`;
  }
  function setJourneyField(el){const j=state.journey;if(!j||!el.dataset.journeyField)return;const name=el.dataset.journeyField;if(el.type==='checkbox'){if(el.value==='true'){j.answers[name]=el.checked;}else{const current=Array.isArray(j.answers[name])?[...j.answers[name]]:[];j.answers[name]=el.checked?[...new Set([...current,el.value])]:current.filter(x=>x!==el.value);}}else{j.answers[name]=el.value;}j.formError='';}
  function advanceJourney(delta){const j=state.journey;if(!j?.kind)return;if(j.step>=0&&window.BGJourney12){window.BGJourney12.advance(j,delta);render();return;}const steps=visibleJourneySteps();if(delta<0){j.step=Math.max(-1,j.step-1);j.formError='';render();return;}
    if(j.step===-1){if(!j.contact){j.formError='Select an existing CRM Contact or create a Contact first.';render();return;}}
    else if(j.step<steps.length){const incomplete=steps[j.step].fields.find(f=>(!f.when||f.when(j.answers))&&f.required&&(Array.isArray(j.answers[f.name])?!j.answers[f.name].length:!String(j.answers[f.name]??'').trim()));if(incomplete){j.formError='Complete the required field: '+incomplete.label;render();return;}}
    j.formError='';j.step=Math.min(steps.length,j.step+1);render();
  }
  async function searchJourneyContacts(){const j=state.journey,q=j.customerSearch.trim();if(q.length<2){j.formError='Enter at least two characters.';render();return;}try{const result=await api().searchRecord({Entity:M.CONTACT,Type:q.includes('@')?'email':'word',Query:q,page:1,per_page:15});j.contactResults=asRows(result);j.formError=j.contactResults.length?'':'No matching Contact found. Create a Contact if appropriate.';}catch(e){j.formError='CRM Contact search failed: '+(e.message||e)}render();}

  // Creates a CRM Contact after checking for an existing one with the same email. Used by New customer.
  async function createContactRecord(values){
    const first=String(values.First_Name||'').trim(),last=String(values.Last_Name||'').trim(),email=String(values.Email||'').trim().toLowerCase(),mobile=String(values.Mobile||'').trim();
    if(!first||!last||!/^\S+@\S+\.\S+$/.test(email))throw Error('Enter a first name, surname and a valid email address.');
    let existing=[];
    try{existing=asRows(await api().searchRecord({Entity:M.CONTACT,Type:'email',Query:email,page:1,per_page:20})).filter(x=>String(x.Email||'').trim().toLowerCase()===email);}
    catch(e){if(!/NO_CONTENT|204|no content/i.test(String(e&&e.message||e)))throw e;}
    if(existing.length){const err=Error('A customer with this email already exists.');err.existing=existing[0];throw err;}
    const result=await api().insertRecord({Entity:M.CONTACT,APIData:{First_Name:first,Last_Name:last,Email:email,...(mobile?{Mobile:mobile}:{})}});
    const entry=asRows(result)[0];const id=String(entry&&entry.details&&entry.details.id||result&&result.data&&result.data[0]&&result.data[0].details&&result.data[0].details.id||'');
    if((entry&&entry.status==='error')||!id)throw Error(entry&&entry.message||'CRM did not return a Contact ID.');
    return getRecord(M.CONTACT,id);
  }
  function newCustomerDialog(){
    return new Promise(resolve=>{
      const d=document.createElement('dialog');d.className='bg-leave-dialog bg-contact-dialog';d.setAttribute('aria-labelledby','bgContactTitle');
      d.innerHTML='<form method="dialog" novalidate><h2 id="bgContactTitle">New customer</h2><p>This creates a real Contact in CRM. We check for an existing customer with the same email first.</p><div class="bg-contact-fields"><label>First name<input name="First_Name" autocomplete="off"></label><label>Surname<input name="Last_Name" autocomplete="off"></label><label>Email<input name="Email" type="email" autocomplete="off"></label><label>Mobile (optional)<input name="Mobile" type="tel" autocomplete="off"></label></div><p class="bg-contact-error" role="alert" hidden></p><div class="bg-leave-actions"><button type="button" class="button secondary" data-c="cancel">Cancel</button><button type="button" class="button secondary" data-c="existing" hidden>Open existing customer</button><button type="button" class="button" data-c="create">Create customer</button></div></form>';
      let existing=null;const err=d.querySelector('.bg-contact-error'),create=d.querySelector('[data-c="create"]'),open=d.querySelector('[data-c="existing"]');
      const done=v=>{try{d.close();}catch(_){}d.remove();resolve(v);};
      const val=n=>{const e=d.querySelector('[name="'+n+'"]');return e?e.value:'';};
      d.addEventListener('click',async e=>{
        const b=e.target.closest&&e.target.closest('[data-c]');if(!b)return;
        if(b.dataset.c==='cancel')return done(null);
        if(b.dataset.c==='existing'&&existing)return done({existing});
        if(b.dataset.c==='create'){
          err.hidden=true;open.hidden=true;create.disabled=true;create.textContent='Creating…';
          try{done({created:await createContactRecord({First_Name:val('First_Name'),Last_Name:val('Last_Name'),Email:val('Email'),Mobile:val('Mobile')})});}
          catch(ex){existing=ex.existing||null;err.textContent=String(ex&&ex.message||ex);err.hidden=false;open.hidden=!existing;create.disabled=false;create.textContent='Create customer';}
        }
      });
      d.addEventListener('cancel',e=>{e.preventDefault();done(null);});
      document.body.appendChild(d);
      if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');
      const first=d.querySelector('[name="First_Name"]');if(first&&first.focus)first.focus();
    });
  }
  async function startNewCustomer(){
    if(state.demo){setNotice('Demo mode: creating customers is available only inside Zoho CRM.');return;}
    const out=await newCustomerDialog();if(!out)return;
    const rec=out.created||out.existing;if(!rec||!rec.id)return;
    state.history=[];
    await select(M.CONTACT,String(rec.id));
    setNotice(out.created?'Customer created in CRM.':'This customer already exists. Showing their record.','info');
  }
  async function createJourneyContact(){const j=state.journey,values=j.newContact||{};const first=String(values.First_Name||'').trim(),last=String(values.Last_Name||'').trim(),email=String(values.Email||'').trim().toLowerCase();if(!first||!last||!/^\S+@\S+\.\S+$/.test(email)){j.formError='Enter first name, surname and a valid email before creating the CRM Contact.';render();return;}
    if(j.contactCreating)return;j.contactCreating=true;j.formError='';render();try{const existing=asRows(await api().searchRecord({Entity:M.CONTACT,Type:'email',Query:email,page:1,per_page:20})).filter(x=>String(x.Email||'').trim().toLowerCase()===email);if(existing.length){j.contactResults=existing;j.formError='A Contact with this email already exists. Select the matching record instead.';return;}
      const result=await api().insertRecord({Entity:M.CONTACT,APIData:{First_Name:first,Last_Name:last,Email:email,...(values.Mobile?{Mobile:values.Mobile}:{})}});const entry=asRows(result)[0];const id=String(entry?.details?.id||result?.data?.[0]?.details?.id||'');if(entry?.status==='error'||!id)throw Error(entry?.message||'CRM did not return a Contact ID.');const contact=await getRecord(M.CONTACT,id);j.contact=contact;state.contact=contact;j.newContact={};setNotice('Customer created in CRM. Continue the application.','success');
    }catch(e){j.formError='Unable to create CRM Contact: '+(e.message||e)}finally{j.contactCreating=false;render();}
  }

  async function loadJourneyDrafts(j){
    if(!j?.contact?.id||j.draftsBusy)return;
    j.draftsBusy=true;j.draftsError='';render();
    try{const out=await window.BGStaffApi.call('drafts_list',{contactId:String(j.contact.id)});j.availableDrafts=Array.isArray(out?.drafts)?out.drafts:[];j.draftsMessage=j.availableDrafts.length?'':'No draft applications were found for this customer.';}
    catch(e){j.draftsError=String(e.message||e);}
    finally{j.draftsBusy=false;render();}
  }
  function createView(){return renderJourney();}
  function render(){const [title,subtitle]=VIEW_TITLES[state.view];$('#pageTitle').textContent=title;$('#pageSubtitle').textContent=subtitle;document.querySelectorAll('[data-view]').forEach(b=>{const on=b.dataset.view===state.view||b.dataset.also===state.view;b.classList.toggle('active',on);b.setAttribute('aria-current',on?'page':'false')});let html='';if(state.busy){html=loading()}else if(state.view==='processing'){html=processingHome()}else if(state.view==='overview'){html=state.focus?.entity===M.ACCOUNT?accountCard():state.focus?.entity===M.CONTACT&&state.contact?`${contextCard()}`:browserList('customers')}else if(state.view==='queue'){html=queueView()}else if(state.view==='tasks'){html=tasksView()}else if(state.view==='create'){html=createView()}else{html=sectionView(state.view)}$('#contentArea').innerHTML=html;$('#searchResults').hidden=!state.searchResults.length;try{if(window.BGR2Host&&window.BGR2Host.afterRender)window.BGR2Host.afterRender();}catch(_){/* cosmetic */}if(state.searchResults.length){$('#searchResults').innerHTML=panel('Search results',`${state.searchResults.length} matches`,pageItems('search',state.searchResults,SIZES.search).rows.map(x=>recordRow(x.entity,x.record)).join('')+pageItems('search',state.searchResults,SIZES.search).controls)}}
  function api(){if(!state.connected||!window.ZOHO||!ZOHO.CRM||!ZOHO.CRM.API)throw Error('CRM connection is not ready. Open the widget inside Zoho CRM.');return ZOHO.CRM.API;}
  async function getRecord(entity,id){if(state.demo)return demoGet(entity,id);let out=await api().getRecord({Entity:entity,RecordID:String(id)});const row=asRows(out)[0];if(!row)throw Error(`${entity} record was not returned by CRM`);return row;}
  function queryCriterion(field,id){if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(field)||!/^[0-9]{8,30}$/.test(String(id)))throw Error('Invalid CRM record context');return`(${field}:equals:${id})`;}
  async function searchRecords(entity,field,id,limit=100){if(state.demo)return demoFind(entity,field,id);const q=queryCriterion(field,id);const out=await pagesFromCRM('searchRecord',{Entity:entity,Type:'criteria',Query:q},limit);if(out.limited)state.limited[entity]=true;return out.rows.filter(x=>idsEqual(refId(x[field]),id));}
  async function pagesFromCRM(method,params,perPage=100){let rows=[],limited=false;for(let page=1;page<=state.crmPageLimit;page++){let res;try{res=await api()[method]({...params,page,per_page:perPage})}catch(e){if(page===1&&/NO_CONTENT|204|no content/i.test(String(e.message||e)))break;throw e}if(res?.code==='NO_CONTENT'||res?.status===204)break;if(res?.code&&!['SUCCESS','NO_CONTENT'].includes(res.code)&&!Array.isArray(res.data))throw Error(res.message||res.code);const part=asRows(res);rows.push(...part);const more=res?.info?.more_records===true||(res?.info?.more_records==null&&part.length>=perPage);if(!more)break;if(page===state.crmPageLimit)limited=true;}return{rows,limited};}
  async function getPage(entity,perPage=100){if(state.demo)return demoQueue(entity);const out=await pagesFromCRM('getAllRecords',{Entity:entity},perPage);if(out.limited)state.limited[entity]=true;return out.rows;}
  async function manySearch(descriptors,id){let results=await Promise.allSettled(descriptors.map(async([entity,field])=>[entity,await searchRecords(entity,field,id)]));let map={};results.forEach((result,i)=>{const entity=descriptors[i][0];if(result.status==='fulfilled')map[entity]=result.value[1];else{map[entity]=[];state.errors[entity]=`CRM could not load ${entity}: ${result.reason&&result.reason.message||'Unknown error'}`;}});return map;}
  function matchContext(c){if(!c||typeof c!=='object')return null;const entity=c.Entity||c.entity||c.module||c.Module||c.moduleName;let id=c.EntityId||c.EntityID||c.entityId||c.RecordID||c.recordId||c.id;if(Array.isArray(id))id=id[0];if(id&&typeof id==='object')id=id.id||id.recordId;if(ALL_ENTITIES.has(entity)&&/^\d{8,30}$/.test(String(id||'')))return{entity,id:String(id)};return null;}
  function contactLookup(entity,r){if(entity===M.CONTACT)return r.id;const names={Membership:'Contact',Deals:'Contact_Name',Insurance_Policy:'Contact',Training_Centre_Accred:'Applicant_Contact',Training_Centres:'Contact',Qualifications:'Contact',Declarations:'Contact'};return refId(r[names[entity]])||'';}
  function parentLookup(entity,r){const parents={Insurance_Extension:['Insurance_Policy','Policy'],Insured_People:['Insurance_Policy','Policy'],Insured_Premises:['Insurance_Policy','Policy'],Declarations:['Insurance_Policy','Insurance_Policy'],Risk_Screenings:['Insurance_Policy','Policy'],Policy_Revisions:['Insurance_Policy','Policy'],Membership_Extension:['Deals','Membership_Extension'],Accreditation_Centre_Link:['Training_Centre_Accred','Accreditation'],Accreditation_Extensions:['Training_Centre_Accred','Accreditation'],TC_Course_Offering:['Training_Centre_Accred','Accreditation'],Tutor_Relationships:['Training_Centre_Accred','Accreditation']};const c=parents[entity];return c&&refId(r[c[1]])?{entity:c[0],id:refId(r[c[1]])}:null;}
  async function select(entity,id){await select0(entity,id);try{if(window.BGR2Host&&window.BGR2Host.opened)window.BGR2Host.opened();}catch(_){/* the tab strip must never break a record */}}
  async function select0(entity,id){if(!ALL_ENTITIES.has(entity))return;const token=++state.requestId;state.busy=true;state.searchResults=[];state.errors={};render();setNotice('');try{
    const record=await getRecord(entity,id);if(token!==state.requestId)return;let anchorEntity=entity,anchorRecord=record;const parent=parentLookup(entity,record);if(parent){try{anchorRecord=await getRecord(parent.entity,parent.id);anchorEntity=parent.entity;}catch(_){/* Child record remains visible if the parent is inaccessible. */}}if(token!==state.requestId)return;state.focus={entity:entity,record:record};state.focusEntityView=VIEWS_FOR[entity]||'overview';state.focusRelation={};const contactId=contactLookup(anchorEntity,anchorRecord);
    if(contactId){const c=entity===M.CONTACT?record:await getRecord(M.CONTACT,contactId);if(token!==state.requestId)return;state.contact=c;state.lists={...await manySearch(CONTACT_RELATIONS,c.id),Contacts:[c]};const accountId=refId(c.Account_Name);if(accountId){try{state.lists[M.ACCOUNT]=[await getRecord(M.ACCOUNT,accountId)]}catch(_){/* Account inaccessible or missing. */}}if(token!==state.requestId)return;}
    else{state.contact=null;state.lists={[entity]:[record]};if(entity===M.ACCOUNT){const rel=await manySearch([[M.CONTACT,'Account_Name'],[M.CENTRE,'Account'],[M.ACC,'Account'],[M.POLICY,'Account']],record.id);Object.assign(state.lists,rel)}}
    if(!state.lists[entity])state.lists[entity]=[record];else if(!state.lists[entity].some(x=>idsEqual(x.id,id)))state.lists[entity].unshift(record);
    if(anchorEntity!==entity)state.lists[anchorEntity]=[anchorRecord];
    const relationDefs=RELATIONS[anchorEntity]||[];
    if(relationDefs.length){state.focusRelation[anchorEntity]=await manySearch(relationDefs,anchorRecord.id);Object.keys(state.focusRelation[anchorEntity]).forEach(e=>{state.lists[e]=state.focusRelation[anchorEntity][e]})}
    // Where a Contact was opened, lazily show the first policy and accreditation children only after selecting them.
    if(token!==state.requestId)return;state.view=VIEWS_FOR[entity]||'overview';if(!window.BGCRM12)fetchNativeRelated(entity,id,token).catch(()=>{});
  }catch(err){if(token!==state.requestId)return;setNotice(`Unable to load CRM record: ${err.message||String(err)}`,'error')}finally{if(token===state.requestId){state.busy=false;render()}}}
  async function openCRM(entity,id){if(state.demo){setNotice('Demo mode: record navigation is available only inside Zoho CRM.');return}try{await ZOHO.CRM.UI.Record.open({Entity:entity,RecordID:String(id)})}catch(e){setNotice(`Could not open the CRM record: ${e.message||e}`,'error')}}
  async function handleSearch(){const q=$('#globalSearch').value.trim();if(q.length<2){setNotice('Enter at least two characters to search.');return}if(!state.connected&&!state.demo){setNotice('This widget must be opened inside Zoho CRM.','error');return}const token=++state.requestId;state.searchQuery=q;state.searchResults=[];state.pages.search=1;setNotice('');state.busy=true;render();try{const isEmail=q.includes('@');const jobs=[M.CONTACT,M.ACCOUNT];const found=[];for(const entity of jobs){let out=[];try{if(state.demo){out=demoSearch(entity,q)}else{const result=await api().searchRecord({Entity:entity,Type:isEmail?'email':'word',Query:q,page:1,per_page:50});out=asRows(result)}}catch(_){/* Search may be unavailable on a module under this profile. */}for(const record of out)found.push({entity,record});}
    // Exact CRM IDs are supported when opened from CRM context; references are additionally searched on their owning module.
    if(!found.length&&!isEmail){for(const entity of [M.DEAL,M.POLICY,M.ACC]){try{let result=state.demo?demoSearch(entity,q):asRows(await api().searchRecord({Entity:entity,Type:'word',Query:q,page:1,per_page:20}));result.forEach(record=>found.push({entity,record}))}catch(_){/* These modules may not support a word lookup for every profile. */}}}
    if(token!==state.requestId)return;state.searchResults=found.slice(0,50);if(!found.length)setNotice('No matching CRM records were found. Check spelling or open the record directly.');
  }catch(err){if(token===state.requestId)setNotice(`CRM search failed: ${err.message||err}`,'error')}finally{if(token===state.requestId){state.busy=false;render()}}}
  function isQueueItem(kind,entity,r){if(kind==='insurance')return ['Refer','Pending','Manual Review (REC)'].includes(r.Underwriting_Status)||['Referred','Awaiting Payment'].includes(r.Application_Status)||r.Finance_Sync_Status==='Failed (REC)'||insuranceBlocks(r).length>0;if(kind==='accreditation')return['Submitted','Needs Processing','Under Review','Needs Information','Qualifications Outstanding'].includes(r.Application_Stage);if(kind==='membership'){const inDays=r.Expiry_Date?(Date.parse(r.Expiry_Date)-Date.now())/(86400*1000):9999;return (inDays>=-15&&inDays<=60)||['Failed','Not Paid','Part Refunded'].includes(r.Payment_Status)||!!(r.Has_Insurance_Issue||r.Banned_From_Membership||r.Banned_From_Insurance)}return false;}
  async function loadDirectory(){
    const token=++state.requestId;state.busy=true;render();
    try{const result=await pagesFromCRM('getAllRecords',{Entity:M.CONTACT},100);if(token!==state.requestId)return;
      state.directory=result.rows;state.directoryLoaded=true;state.limited[M.CONTACT]=result.limited;
      if(result.limited)setNotice('Showing only the first CRM customer batches. Search for a specific customer to find other records.','info');
    }catch(e){if(token===state.requestId)setNotice('Could not load customer directory: '+(e.message||e),'error');}
    finally{if(token===state.requestId){state.busy=false;render();}}
  }
  const BROWSE_MODULE={membership:M.DEAL,insurance:M.POLICY,accreditation:M.ACC,customers:M.CONTACT};
  // Metadata and CRM server filtering are kept distinct. Never display unfiltered
  // getAllRecords data under a named custom view.
  async function loadCustomViews(kind){
    const entity=BROWSE_MODULE[kind],slot=state.browseViews[kind]||(state.browseViews[kind]={items:[],loading:false,loaded:false,error:''});
    if(!entity||slot.loading||slot.loaded)return;
    slot.loading=true;slot.error='';
    try{
      if(typeof window.ZOHO?.CRM?.META?.getCustomViews!=='function')throw Error('CRM views are not available right now.');
      const response=await ZOHO.CRM.META.getCustomViews({Entity:entity});
      const views=Array.isArray(response?.custom_views)?response.custom_views:
        Array.isArray(response?.data?.custom_views)?response.data.custom_views:[];
      slot.items=views.filter(x=>x&&/^\d{8,30}$/.test(String(x.id||''))).map(x=>({
        id:String(x.id),name:String(x.display_value||x.name||x.id),
        fields:(Array.isArray(x.fields)?x.fields:[]).map(y=>y.api_name).filter(y=>/^[A-Za-z_][\w]*$/.test(y)).slice(0,18),
        category:String(x.category||'')
      }));
      slot.loaded=true;
      if(!slot.items.length)slot.error='No accessible CRM custom views were returned for this module.';
    }catch(e){slot.error=String(e.message||e);slot.loaded=true;}
    finally{slot.loading=false;render();}
  }
  function selectedCustomView(kind){
    const d=browseData(kind),id=d.cvid||'';
    return id?(state.browseViews[kind]?.items||[]).find(x=>x.id===id)||null:null;
  }
  async function chooseCustomView(kind,id){
    if(!BROWSE_MODULE[kind])return;
    const view=id?(state.browseViews[kind]?.items||[]).find(x=>x.id===id):null;
    if(id&&!view){setNotice('This CRM custom view is unavailable or no longer accessible.','error');return;}
    const d=browseData(kind);d.cvid=id||'';d.rows=[];d.next=1;d.hasMore=true;d.loaded=false;d.serverActive=false;d.serverRows=[];d.error='';d.generation=(d.generation||0)+1;
    state.pages['browse:'+kind]=1;state.browseSearch='';state.browseSearchByKind[kind]='';
    await loadBrowse(kind,{reset:true});
  }
  function customViewControls(kind){
    const meta=state.browseViews[kind]||{},d=browseData(kind);
    const options=(meta.items||[]).map(v=>'<option value="'+esc(v.id)+'" '+(d.cvid===v.id?'selected':'')+'>'+esc(v.name)+'</option>').join('');
    return '<label class="browse-search-label">CRM view<select data-crm-view="'+esc(kind)+'" aria-label="Choose CRM custom view"><option value="">All accessible records</option>'+options+'</select></label>'+
      (meta.error?'<p class="v12-muted" role="status">'+esc(meta.error)+'</p>':'')+
      (meta.loading?'<span class="v12-muted">Loading CRM views…</span>':'');
  }
  function crmViewColumns(kind){
    const view=selectedCustomView(kind);
    const fallback=({customers:['Full_Name','Email','Phone','Owner'],membership:['Deal_Name','Stage','Payment_Status','Expiry_Date','Owner'],insurance:['Name','Application_Status','Policy_Status','Payment_Status','Owner'],accreditation:['Name','Application_Stage','Accreditation_Status','Owner']})[kind]||[];
    return [...new Set(['id',...(view?.fields?.length?view.fields:fallback),'Modified_Time'])].filter(f=>/^[A-Za-z_][\w]*$/.test(f)).slice(0,20);
  }
  function customViewQuery(entity,viewId,columns,page){
    if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(entity))throw Error('Invalid CRM module name.');
    if(!/^\d{8,30}$/.test(String(viewId||'')))throw Error('Invalid CRM custom view ID.');
    if(!Number.isInteger(page)||page<1||page>20)throw Error('The current custom-view page limit is 2,000 records.');
    const fields=[...new Set(['id',...(Array.isArray(columns)?columns:[])])];
    if(fields.some(x=>!/^[A-Za-z_][A-Za-z0-9_]*$/.test(x))||fields.length>20)throw Error('Invalid custom-view column selection.');
    return 'select '+fields.join(', ')+' from '+entity+'#'+viewId+' where id is not null limit '+((page-1)*100)+', 100';
  }
  async function getCustomViewPage(kind,page){
    const entity=BROWSE_MODULE[kind],view=selectedCustomView(kind);
    if(!view)throw Error('The selected CRM view could not be checked. Choose All accessible records, or try again.');
    if(typeof api().coql!=='function')throw Error('CRM views are not available right now.');
    const offset=(page-1)*100;if(offset>=2000)throw Error('This view exceeds the current 2,000-record paging window. Open the native CRM view for more records.');
    const cols=crmViewColumns(kind);
    const query=customViewQuery(entity,view.id,cols,page);
    const response=await api().coql({select_query:query});
    if(response?.code&&response.code!=='SUCCESS'&&!Array.isArray(response.data))throw Error(response.message||response.code);
    if(!Array.isArray(response?.data)&&response?.code!=='NO_CONTENT'&&response?.status!==204)throw Error('CRM returned no readable custom-view results.');
    return response;
  }
  function browseData(kind){if(!state.browse[kind])state.browse[kind]={rows:[],next:1,hasMore:true,loaded:false,loading:false,error:'',notice:''};return state.browse[kind];}
  async function enrichCustomerRows(kind,rows){
    const mod=BROWSE_MODULE[kind];
    const todo=[...new Set(rows.map(r=>refId(r[{insurance:'Contact',membership:'Contact_Name',accreditation:'Applicant_Contact'}[kind]])).filter(Boolean))].filter(id=>!state.customerNames[id]).slice(0,15);
    // CRM lookups normally include a name. Fetch only missing names for the visible page.
    const missing=todo.filter(id=>rows.some(r=>refId(r[{insurance:'Contact',membership:'Contact_Name',accreditation:'Applicant_Contact'}[kind]])===id&&!customerName(mod,r)));
    let offset=0;
    const workers=Array.from({length:Math.min(4,missing.length)},async()=>{while(offset<missing.length){const id=missing[offset++];try{const contact=await getRecord(M.CONTACT,id);state.customerNames[id]=rowTitle(M.CONTACT,contact);}catch(_){} }});
    await Promise.all(workers);
    if(state.view===kind||state.view==='queue')render();
  }
  async function loadBrowse(kind,{reset=false}={}){
    if(!BROWSE_MODULE[kind])return;
    const data=browseData(kind);
    if(reset){data.rows=[];data.next=1;data.hasMore=true;data.loaded=false;data.error='';data.serverActive=false;data.serverRows=[];data.generation=(data.generation||0)+1;state.pages['browse:'+kind]=1;}
    if(data.loading){data.reloadPending=data.reloadPending||reset;return;}
    if(!data.hasMore&&data.loaded)return;
    const generation=data.generation||0,selectedId=data.cvid||'';
    data.loading=true;data.error='';state.browseKind=kind;if(window.BGCRM12)window.BGCRM12.prime(BROWSE_MODULE[kind],ZOHO.CRM,render);
    if(!data.loaded)state.busy=true;
    render();
    if(!state.browseViews[kind]?.loaded)loadCustomViews(kind).catch(()=>{});
    try{
      const result=selectedId?await getCustomViewPage(kind,data.next):await api().getAllRecords({Entity:BROWSE_MODULE[kind],page:data.next,per_page:100});
      if(generation!==(data.generation||0)||selectedId!==(data.cvid||''))return;
      if(result?.code&&!['SUCCESS','NO_CONTENT'].includes(result.code)&&!Array.isArray(result.data))throw Error(result.message||result.code);
      const rows=asRows(result);
      const seen=new Set(data.rows.map(x=>String(x.id)));
      data.rows.push(...rows.filter(x=>x.id&&!seen.has(String(x.id))));
      data.next++;
      data.hasMore=result?.info?.more_records===true||(result?.info?.more_records==null&&rows.length>=100);
      data.loaded=true;
      if(!rows.length)data.hasMore=false;
      if(selectedId&&data.next>20)data.hasMore=false;
      if(kind!=='customers')enrichCustomerRows(kind,rows.slice(0,15)).catch(()=>{});
    }catch(err){if(generation===(data.generation||0)){data.error=String(err.message||err);data.loaded=true;data.hasMore=false;}}
    finally{data.loading=false;state.busy=false;render();if(data.reloadPending){data.reloadPending=false;loadBrowse(kind).catch(e=>setNotice('CRM view could not refresh: '+String(e.message||e),'error'));}}
  }
  async function searchBrowse(kind,{more=false}={}){
    const data=browseData(kind),term=(state.browseSearch||'').trim();
    if(selectedCustomView(kind)){data.error='Search all CRM would ignore the selected custom view. Use the loaded-record filter or return to All accessible records.';render();return;}
    if(!term||term.length<2){data.error='Enter at least two characters to search all CRM records.';render();return;}
    if(data.serverBusy)return;
    if(!more){data.serverRows=[];data.serverPage=1;data.serverHasMore=true;data.serverTerm=term;state.pages['browse:'+kind]=1;}
    if(more&&(!data.serverActive||!data.serverHasMore))return;
    data.serverActive=true;data.serverBusy=true;data.error='';render();
    try{
      const result=await api().searchRecord({Entity:BROWSE_MODULE[kind],Type:'word',Query:data.serverTerm,page:data.serverPage,per_page:100});
      if(result?.code&& !['SUCCESS','NO_CONTENT'].includes(result.code)&&!Array.isArray(result.data))throw Error(result.message||result.code);
      const rows=asRows(result),ids=new Set(data.serverRows.map(r=>String(r.id)));
      data.serverRows.push(...rows.filter(r=>r.id&&!ids.has(String(r.id))));
      data.serverHasMore=result?.info?.more_records===true||(result?.info?.more_records==null&&rows.length===100);
      data.serverPage++;
      if(kind!=='customers')enrichCustomerRows(kind,rows.slice(0,15)).catch(()=>{});
    }catch(err){data.error='CRM search could not complete: '+String(err.message||err);data.serverHasMore=false;}
    finally{data.serverBusy=false;render();}
  }
  function browserList(kind,onlyAttention=false){
    const data=browseData(kind),entity=BROWSE_MODULE[kind];
    const key='browse:'+kind;
    const available=data.serverActive?(data.serverRows||[]):data.rows;const filtered=onlyAttention?available.filter(r=>isQueueItem(kind,entity,r)):available;
    const term=(state.browseSearch||'').trim().toLowerCase();
    const rows=!data.serverActive&&term?filtered.filter(r=>([rowTitle(entity,r),customerName(entity,r),r.Name,r.Deal_Name,r.Insured_Trading_Name,r.Application_Stage,r.Application_Status,r.Underwriting_Status,r.Payment_Status,r.Policy_Status,r.Email].join(' ').toLowerCase().includes(term))):filtered;
    const p=pageItems(key,rows,SIZES.queue);
    const view=selectedCustomView(kind);
    return `<div class="browse-shell"><div class="browse-header"><div><span class="process-kicker">LIVE CRM RECORDS</span><h2>${esc(META[entity]?.title||entity)}</h2><p>Browse the records your CRM account can access. Search is optional.</p></div><div class="browse-counter">${available.length} ${data.serverActive?'CRM search matches for '+esc(data.serverTerm||''):'loaded'}${(data.serverActive?data.serverHasMore:data.hasMore)?' · more may exist':''}</div></div>
    <div class="browse-controls">${customViewControls(kind)}<label class="browse-search-label">Filter loaded records or enter CRM search<input class="browse-search" type="search" data-browse-search="true" placeholder="Customer, reference or status" value="${esc(state.browseSearch||'')}" /></label><button class="button secondary" data-action="browse-search-crm" data-kind="${kind}" ${data.serverBusy||view?"disabled":""}>Search all CRM</button>${data.serverActive?`<button class="button secondary" data-action="browse-clear-crm" data-kind="${kind}">Clear CRM search</button>`:""}${kind==='customers'?`<button class="button primary" data-action="new-customer">${icon('plus-circle')} New customer</button>`:`<div class="filter-switch"><button class="${onlyAttention?'':'selected'}" data-action="browse-filter" data-filter="all">All records</button><button class="${onlyAttention?'selected':''}" data-action="browse-filter" data-filter="attention">Requires attention (loaded only)</button></div>`}<button class="button secondary" data-action="browse-refresh" data-kind="${kind}">${icon('refresh-cw')} Refresh list</button></div>
    ${view?'<p class="v12-muted">CRM custom view: '+esc(view.name)+'. CRM applies this view; text search and the attention filter only narrow loaded records.</p>':''}
    ${data.error?`<div class="notice error">CRM could not load ${esc(META[entity]?.title||entity)}: ${esc(data.error)} <button data-action="browse-refresh" data-kind="${kind}">Retry</button></div>`:''}
    ${data.loading&&!data.rows.length?loading():rows.length?(window.BGCRM12?window.BGCRM12.tableRows(entity,p.rows,{columns:view?.fields||null}):p.rows.map(r=>recordRow(entity,r)).join(''))+p.controls:empty(onlyAttention?'No matching attention records':'No records on this page',data.hasMore?'More records may be available on the next CRM page.':'No records match the current filter.')}
    ${(data.serverActive?data.serverHasMore:data.hasMore)?`<div class="browse-more"><button class="button secondary" data-action="${data.serverActive?'browse-search-more':'load-browse-more'}" data-kind="${kind}" ${data.loading||data.serverBusy?'disabled':''}>${data.loading||data.serverBusy?'Loading…':data.serverActive?'Load more CRM search results':'Load next CRM records'}</button><small>${data.serverActive?'Search is run against the CRM module, subject to API search support and permissions.':'Local filters apply to loaded records. Choose Search all CRM to search beyond loaded pages.'}</small></div>`:(!data.serverActive&&data.loaded&&data.rows.length?`<p class="v12-muted browse-all-loaded" role="status">All ${data.rows.length} CRM records${selectedCustomView(kind)?' in this view':''} are loaded. CRM reports no more pages.</p>`:'')}</div>`;
  }
  async function loadQueue(kind){state.queueKind=kind;state.browseKind=kind;state.browseFilter='attention';state.browseSearch='';state.view='queue';const data=browseData(kind);if(!data.loaded)await loadBrowse(kind);else render();}
  // Task owner: active CRM users, the signed-in user first and selected. If the list cannot be read, only the signed-in user is offered.
  async function loadOwners(){
    const me=state.currentUser||{},meId=String(me.id||'');
    const sel=$('#actionOwner');if(!sel)return;
    const label=u=>u.full_name||u.name||u.email||String(u.id);
    let users=state.taskOwners;
    if(!users){
      try{const r=await ZOHO.CRM.API.getAllUsers({Type:'ActiveUsers'});users=((r&&r.users)||[]).filter(u=>u&&/^\d{8,30}$/.test(String(u.id)));}catch(_){users=[];}
      if(users.length)state.taskOwners=users;
    }
    if(!users||!users.length)users=meId?[me]:[];
    const ordered=[...users.filter(u=>String(u.id)===meId),...users.filter(u=>String(u.id)!==meId).sort((a,b)=>label(a).localeCompare(label(b),'en-GB'))];
    sel.innerHTML=ordered.map(u=>'<option value="'+esc(String(u.id))+'"'+(String(u.id)===meId?' selected':'')+'>'+esc(label(u))+(String(u.id)===meId?' (me)':'')+'</option>').join('');
  }
  function openAction(type,entity,id){if(!ALL_ENTITIES.has(entity)||!/^\d{8,30}$/.test(String(id||''))){setNotice('Select a valid CRM record first.');return}state.actionType=type;state.actionTarget={entity,id};$('#modalTitle').textContent=type==='note'?'Add note':'Create follow-up task';const target=state.focus&&state.focus.record&&idsEqual(state.focus.record.id,id)?rowTitle(entity,state.focus.record):(state.contact&&entity===M.CONTACT&&idsEqual(state.contact.id,id)?rowTitle(M.CONTACT,state.contact):'');$('#modalContext').textContent=target?`For ${target} (${(META[entity]?.title||entity).toLowerCase()})`:`For the selected ${(META[entity]?.title||'record').toLowerCase()}`;$('#actionSubject').value='';$('#actionDescription').value='';$('#actionSubjectLabel').textContent=type==='note'?'Note title':'Task subject';$('#actionDescriptionLabel').textContent=type==='note'?'Note content':'Task description';$('#dueRow').hidden=type!=='task';{const o=$('#ownerRow');if(o){o.hidden=type!=='task';if(type==='task')loadOwners();}}$('#actionDue').required=type==='task';$('#actionDue').value='';$('#saveAction').textContent=type==='note'?'Save note':'Create task';$('#actionModal').showModal();$('#actionSubject').focus()}
  function assertSaved(r){if(r&&r.status==='error')throw Error(r.message||'CRM save rejected');const rows=asRows(r);if(rows.length&&(rows[0].status==='error'||rows[0].code==='INVALID_DATA'))throw Error(rows[0].message||rows[0].code||'CRM save rejected');if(r&&r.code&&r.code!=='SUCCESS'&&r.status!=='success'&&!rows.length)throw Error(r.message||r.code);return r}
  async function saveAction(){const {entity,id}=state.actionTarget||{};if(!entity)return;const type=state.actionType;const title=$('#actionSubject').value.trim(),description=$('#actionDescription').value.trim(),due=$('#actionDue').value;if(!title){setNotice('A title or subject is required.');return}if(type==='task'&&!due){setNotice('Select a due date.');return}$('#saveAction').disabled=true;setNotice('');try{if(state.demo){await new Promise(resolve=>setTimeout(resolve,20));$('#actionModal').close();setNotice('Demo mode: no CRM record was created.','info');return}let result;if(type==='note')result=await api().addNotes({Entity:entity,RecordID:id,Title:title,Content:description||title});else{let payload={Subject:title,Status:'Not Started',Priority:'Normal',Due_Date:due,Description:description};{const ownerId=String($('#actionOwner')?.value||'');if(/^\d{8,30}$/.test(ownerId))payload.Owner={id:ownerId};}if(entity===M.CONTACT)payload.Who_Id={id:String(id)};else{payload.What_Id={id:String(id)};payload.$se_module=entity;if(state.contact&&state.contact.id)payload.Who_Id={id:String(state.contact.id)};}result=await api().insertRecord({Entity:M.TASK,APIData:payload})}assertSaved(result);$('#actionModal').close();setNotice(type==='note'?'Note saved.':'Task created.','success');}catch(err){setNotice(`Could not create ${type}: ${err.message||err}`,'error')}finally{$('#saveAction').disabled=false}}

  // My tasks: read-only list of open CRM tasks owned by the signed-in user. Managing a task stays in CRM.
  function openTasksQuery(userId,limit,withModule){
    if(!/^[0-9]{8,30}$/.test(String(userId)))throw Error('Invalid CRM user');
    const n=Math.min(200,Math.max(1,Number(limit)||200));
    return `select Subject, Status, Priority, Due_Date, What_Id, Who_Id${withModule===false?'':', $se_module'} from Tasks where (Owner = '${userId}' and Status != 'Completed') order by Due_Date asc limit ${n}`;
  }
  function taskDueInfo(v,now){
    if(!v)return{text:'No due date',cls:'',label:''};
    const d=new Date(String(v).slice(0,10)+'T00:00:00');if(isNaN(d))return{text:String(v),cls:'',label:''};
    const t=new Date(now||Date.now());t.setHours(0,0,0,0);
    const diff=Math.round((d-t)/86400000),text=d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
    if(diff<0)return{text,cls:'danger',label:`Overdue by ${-diff} ${-diff===1?'day':'days'}`,days:diff};
    if(diff===0)return{text,cls:'warning',label:'Due today',days:0};
    return{text,cls:'',label:diff===1?'Due tomorrow':'',days:diff};
  }
  function taskRelated(r){
    const w=r&&r.What_Id&&typeof r.What_Id==='object'?r.What_Id:null,who=r&&r.Who_Id&&typeof r.Who_Id==='object'?r.Who_Id:null;
    if(w&&w.id)return{name:w.name||'',entity:r.$se_module||'',id:String(w.id)};
    if(who&&who.id)return{name:who.name||'',entity:'Contacts',id:String(who.id)};
    return null;
  }
  async function loadTasks(){
    const t=state.tasks;t.loading=true;t.error='';render();
    try{
      if(state.demo){t.rows=[];t.more=false;t.loaded=true;return;}
      const uid=String(state.currentUser&&state.currentUser.id||'');
      if(!/^[0-9]{8,30}$/.test(uid))throw Error('CRM did not say who you are, so your tasks cannot be listed. Refresh the page and try again.');
      if(typeof api().coql!=='function')throw Error('CRM query support is not available, so your tasks cannot be listed.');
      const run=async withModule=>{
        try{
          const res=await api().coql({select_query:openTasksQuery(uid,200,withModule)});
          if(res?.code==='NO_CONTENT'||res?.status===204)return[];
          if(res?.code&&res.code!=='SUCCESS'&&!Array.isArray(res.data))throw Error(res.message||res.code);
          return asRows(res);
        }catch(e){if(/NO_CONTENT|204|no content/i.test(String(e&&e.message||e)))return[];throw e;}
      };
      let rows;try{rows=await run(true)}catch(_){rows=await run(false)}
      rows=rows.filter(r=>!TASK_CLOSED.test(String(r.Status||'')));
      sortTasks(rows);
      t.rows=rows;t.more=rows.length>=200;t.loaded=true;
    }catch(e){t.error='Your open tasks could not be loaded from CRM: '+String(e&&e.message||e);}
    finally{t.loading=false;if(state.view==='tasks')render();}
  }

  const TASK_CLOSED=/^(completed|complete|closed|done|cancelled|canceled)$/i;
  function taskRelKey(rel){return rel.entity+':'+rel.id;}
  function resolveTaskNames(rows){
    const t=state.tasks;
    for(const r of rows){
      const rel=taskRelated(r);if(!rel||!rel.entity||!ALL_ENTITIES.has(rel.entity))continue;
      const k=taskRelKey(rel);if(rel.name||t.names[k]||t.pending[k])continue;
      t.pending[k]=true;
      getRecord(rel.entity,rel.id).then(rec=>{t.names[k]=rowTitle(rel.entity,rec)||'Open record';}).catch(()=>{t.names[k]='Open record';}).finally(()=>{delete t.pending[k];if(!Object.keys(t.pending).length&&state.view==='tasks'&&!t.focusId)render();});
    }
  }
  const TASK_STATUSES=['Not Started','In Progress','Waiting for input','Deferred','Completed'];
  const TASK_PRIORITIES=['Highest','High','Normal','Low','Lowest'];
  function taskOptions(field,fallback,current){
    let list=fallback;
    try{const m=window.BGCRM12&&window.BGCRM12.metadata('Tasks'),f=m&&m.fields&&m.fields.find(x=>x.api_name===field),v=f&&Array.isArray(f.pick_list_values)?f.pick_list_values.map(o=>o.actual_value||o.display_value).filter(x=>x&&x!=='-None-'):[];if(v.length)list=v;}catch(_){/* Fall back to the standard CRM values. */}
    if(current&&!list.includes(current))list=[current,...list];
    return list;
  }
  function sortTasks(rows){return rows.sort((a,b)=>String(a.Due_Date||'9999').localeCompare(String(b.Due_Date||'9999')));}
  if(typeof window!=='undefined')window.BGConfirmDialog=confirmDialog;
  // Watches a staff payment link until it is paid (GET /staff/payment-status, action payment_status). Stops when the journey is reset or its answers change.
  async function startPaymentPoll(j){
    const R=window.BGR2Review;j.payPollCancel=false;j.payPollError=false;
    const result=await R.pollPayment({
      call:(a,b)=>window.BGStaffApi.call(a,b),link:j.paymentLink,
      wait:ms=>new Promise(r=>setTimeout(r,ms)),
      onUpdate:u=>{j.payPollError=Boolean(u.error);if(state.journey===j&&state.view==='create')render();},
      cancelled:()=>j.payPollCancel||state.journey!==j,
    });
    if(result.paid&&state.journey===j){
      j.paid=true;render();setNotice('Payment received.','success');
      await confirmDialog(R.RECORDING.after);
      try{const b=document.querySelector('[data-action="journey-refresh-payment"]');if(b)b.click();}catch(_){/* the status is shown when refreshed by hand */}
    }
  }
  // Leaving a tab with a journey that has unsaved answers saves it to the shared CRM draft first, so a reload or a closed tab does not lose it.
  function autosaveJourney(){
    const j=state.journey;if(!j||!j.contact?.id||!j.kind||j.step<0||j.draftsBusy)return false;
    if(!window.BGR2Shell||!window.BGR2Shell.journeyDirty(j))return false;
    const b=document.querySelector('[data-action="journey-save"]');if(!b)return false;
    b.click();setNotice('Saving the application as a CRM draft…','info');return true;
  }
  // A payment link for something other than the application in progress (for example a customer's accreditation): the same pop-ups and polling.
  async function startStaffLink(o){
    const R=window.BGR2Review;if(!window.BGStaffApi||!R)return;
    if(!await confirmDialog(R.RECORDING.before))return;
    try{
      setNotice('Making the payment link…','info');
      const r=await withTimeout(window.BGStaffApi.call('payment_link',o.body?{...o.body,contactId:String(o.contactId)}:{contactId:String(o.contactId),service:o.service,recordId:String(o.recordId)}),60000,'The payment service did not answer in time. Try again.');
      if(r?.alreadyPaid){setNotice('This has already been paid.','success');return;}
      if(!/^https:\/\/checkout\.stripe\.com\//.test(r?.checkoutUrl||''))throw Error('The payment service did not return a valid payment link.');
      try{await navigator.clipboard.writeText(r.checkoutUrl);setNotice('Payment link copied. Send it to the customer. Waiting for them to pay…','success');}catch(_){setNotice('Payment link: '+r.checkoutUrl,'success');}
      const out=await R.pollPayment({call:(a,b)=>window.BGStaffApi.call(a,b),link:r.checkoutUrl,wait:ms=>new Promise(x=>setTimeout(x,ms))});
      if(out.paid){setNotice('Payment received.','success');await confirmDialog(R.RECORDING.after);}
    }catch(e){setNotice(String(e.message||e),'error');}
  }
  function confirmDialog(o){
    return new Promise(resolve=>{
      const d=document.createElement('dialog');d.className='bg-leave-dialog';d.setAttribute('aria-labelledby','bgConfirmTitle');
      d.innerHTML='<form method="dialog"><h2 id="bgConfirmTitle">'+esc(o.title)+'</h2><p>'+esc(o.body)+'</p><div class="bg-leave-actions">'+(o.no?'<button type="button" class="button secondary" data-leave="no">'+esc(o.no)+'</button>':'')+'<button type="button" class="button primary" data-leave="yes">'+esc(o.yes)+'</button></div></form>';
      const done=v=>{try{d.close();}catch(_){}d.remove();resolve(v);};
      d.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-leave]');if(b)done(b.dataset.leave==='yes');});
      d.addEventListener('cancel',e=>{e.preventDefault();done(false);});
      document.body.appendChild(d);
      if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');
      const first=d.querySelector('[data-leave="no"]')||d.querySelector('[data-leave="yes"]');if(first&&first.focus)first.focus();
    });
  }
  function withTimeout(promise,ms,message){let t;return Promise.race([promise,new Promise((_,rej)=>{t=setTimeout(()=>rej(Error(message)),ms);})]).finally(()=>clearTimeout(t));}
  async function openTask(id){
    const t=state.tasks;t.focusId=String(id);t.focus=t.rows.find(r=>String(r.id)===String(id))||null;t.focusError='';t.focusLoading=true;setNotice('');
    try{if(window.BGCRM12&&window.ZOHO&&ZOHO.CRM)window.BGCRM12.prime('Tasks',ZOHO.CRM,render);}catch(_){/* Metadata only improves the drop-downs. */}
    render();
    try{const full=await getRecord('Tasks',id);if(t.focusId===String(id))t.focus={...(t.focus||{}),...full};}
    catch(e){t.focusError='The full task could not be loaded, so only the list details are shown: '+String(e&&e.message||e);}
    finally{t.focusLoading=false;if(state.view==='tasks')render();}
  }
  function taskDetailView(){
    const t=state.tasks,r=t.focus||{},id=t.focusId;
    const what=r.What_Id&&r.What_Id.id?{name:r.What_Id.name||'Record',entity:r.$se_module||'',id:String(r.What_Id.id)}:null;
    const who=r.Who_Id&&r.Who_Id.id?{name:r.Who_Id.name||'Contact',entity:'Contacts',id:String(r.Who_Id.id)}:null;
    const link=x=>x?(ALL_ENTITIES.has(x.entity)?`<button class="v12-link" data-action="select" data-entity="${esc(x.entity)}" data-id="${esc(x.id)}">${esc(x.name)}</button>`:esc(x.name)):'None';
    const opts=(list,cur)=>list.map(o=>`<option value="${esc(o)}"${o===cur?' selected':''}>${esc(o)}</option>`).join('');
    const status=String(r.Status||''),priority=String(r.Priority||''),due=taskDueInfo(r.Due_Date);
    const owner=r.Owner&&(r.Owner.name||r.Owner.full_name)||'';
    const back=`<button type="button" class="button secondary" data-action="task-back">${icon('arrow-left')} All my tasks</button>`;
    const dis=t.saving?' disabled':'';
    const body=`<div class="bg-task-facts"><div><span>Related to</span><strong>${link(what)}</strong></div><div><span>Contact</span><strong>${link(who)}</strong></div><div><span>Owner</span><strong>${esc(owner||'—')}</strong></div><div><span>Due</span><strong>${esc(due.text)}${due.label?` <span class="bg-state bg-state-${due.cls||'neutral'}">${esc(due.label)}</span>`:''}</strong></div></div>`+
      (t.focusError?`<div class="v12-warning" role="alert">${esc(t.focusError)}</div>`:'')+
      (t.focusLoading?'<p class="v12-muted" role="status">Loading the full task…</p>':'')+
      `<form id="taskForm" class="v12-form-grid" onsubmit="return false"><div class="v12-form-field"><label for="taskSubject">Subject</label><input id="taskSubject" maxlength="255" value="${esc(r.Subject||'')}"></div>`+
      `<div class="v12-form-field"><label for="taskStatus">Status</label><select id="taskStatus">${opts(taskOptions('Status',TASK_STATUSES,status),status)}</select></div>`+
      `<div class="v12-form-field"><label for="taskPriority">Priority</label><select id="taskPriority">${opts(taskOptions('Priority',TASK_PRIORITIES,priority),priority)}</select></div>`+
      `<div class="v12-form-field"><label for="taskDue">Due date</label><input id="taskDue" type="date" value="${esc(String(r.Due_Date||'').slice(0,10))}"></div>`+
      `<div class="v12-form-field" style="grid-column:1/-1"><label for="taskDescription">Description</label><textarea id="taskDescription" rows="5">${esc(r.Description||'')}</textarea></div></form>`+
      `<div class="bg-task-actions"><button type="button" class="button" data-action="task-save"${dis}>Save changes</button><button type="button" class="button secondary" data-action="task-complete"${dis}>Mark complete</button><button type="button" class="button secondary" data-action="open" data-entity="Tasks" data-id="${esc(id)}">Open in CRM</button></div>`;
    return `<div class="bg-task-back">${back}</div>`+panel(r.Subject||'Task','Update this task here, or mark it complete. Changes are saved straight to CRM.',body,'');
  }
  async function saveTask(complete){
    const t=state.tasks,id=t.focusId;if(!id||t.saving)return;
    const val=q=>{const e=$(q);return e?String(e.value||''):''};
    const subject=val('#taskSubject').trim();if(!subject){setNotice('A task needs a subject.','error');return;}
    const done=(taskOptions('Status',TASK_STATUSES,'').find(x=>/^(completed|complete|closed|done)$/i.test(x)))||'Completed';
    const status=complete?done:val('#taskStatus');
    if(complete&&!await confirmDialog({title:'Mark this task complete?',body:'It will be set to Completed in CRM and leave your My tasks list. You can reopen it in CRM if you need to.',yes:'Mark complete',no:'Not yet'}))return;
    const data={id,Subject:subject,Status:status,Due_Date:val('#taskDue')||null,Description:val('#taskDescription')};
    if(val('#taskPriority'))data.Priority=val('#taskPriority');
    t.saving=true;setNotice(complete?'Completing the task in CRM…':'Saving the task in CRM…','info');render();
    try{
      const res=await api().updateRecord({Entity:'Tasks',APIData:data,Trigger:['workflow']});assertSaved(res);
      if(TASK_CLOSED.test(status)){t.rows=t.rows.filter(r=>String(r.id)!==String(id));t.focus=null;t.focusId='';setNotice('Task completed in CRM.','info');}
      else{t.rows=sortTasks(t.rows.map(r=>String(r.id)===String(id)?{...r,...data}:r));t.focus={...(t.focus||{}),...data};setNotice('Task saved in CRM.','info');}
    }catch(e){setNotice('The task was not saved: '+String(e&&e.message||e),'error');}
    finally{t.saving=false;render();}
  }
  function tasksView(){
    const t=state.tasks,who=state.currentUser&&(state.currentUser.full_name||state.currentUser.name)||'you';
    const refresh=`<button type="button" class="button secondary" data-action="tasks-refresh">${icon('refresh-cw')} Refresh</button>`;
    const tone={'in progress':'info','waiting for input':'warning',deferred:'warning'};
    if(t.focusId)return taskDetailView();
    let body,desc='Open tasks assigned to you in CRM, soonest due first. Open a task to update or complete it.';
    if(t.loading&&!t.loaded)body=loading();
    else if(t.error)body=`<div class="v12-warning" role="alert">${esc(t.error)}</div>`;
    else if(!t.rows.length)body=empty('No open tasks','Nothing is waiting for you in CRM. Tasks you create here stay on this list until they are completed in CRM.');
    else{
      const pg=pageItems('tasks',t.rows,15);resolveTaskNames(pg.rows);
      const info=t.rows.map(r=>taskDueInfo(r.Due_Date)),late=info.filter(x=>x.cls==='danger').length,today=info.filter(x=>x.cls==='warning').length;
      desc=`${window.BGR2Lists?window.BGR2Lists.countText(t.rows.length,t.more):t.rows.length} open ${t.rows.length===1&&!t.more?'task':'tasks'} assigned to ${who}${late?` · ${late} overdue`:''}${today?` · ${today} due today`:''}`;
      body='<div class="v12-table-wrap"><table class="v12-table"><thead><tr><th scope="col">Task</th><th scope="col">Related to</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Due</th><th scope="col" class="v12-action-cell">Action</th></tr></thead><tbody>'+
        (window.BGR2Lists?window.BGR2Lists.groupTasks(pg.rows,r=>taskDueInfo(r.Due_Date)):pg.rows.map(r=>({row:r,first:false}))).map(({row:r,group,first})=>{
          const grp=first&&group?`<tr class="r2-task-group"><th colspan="6" scope="colgroup">${esc(group)}</th></tr>`:'';
          const rel=taskRelated(r),d=taskDueInfo(r.Due_Date),st=String(r.Status||'').toLowerCase(),pr=String(r.Priority||'');
          const rname=rel?(rel.name||t.names[taskRelKey(rel)]||'Loading…'):'';const relCell=rel?(ALL_ENTITIES.has(rel.entity)?`<button class="v12-link" data-action="select" data-entity="${esc(rel.entity)}" data-id="${esc(rel.id)}">${esc(rname)}</button>`:esc(rname||'Related record')):'—';
          return grp+`<tr><td data-label="Task"><button class="v12-link v12-cell-link" data-action="task-open" data-id="${esc(r.id)}">${esc(r.Subject||'Untitled task')}</button></td><td data-label="Related to">${relCell}</td><td data-label="Status"><span class="bg-state bg-state-${tone[st]||'neutral'}">${esc(r.Status||'Not recorded')}</span></td><td data-label="Priority">${pr?`<span class="bg-state bg-state-${/high/i.test(pr)?'danger':'neutral'}">${esc(pr)}</span>`:'—'}</td><td class="bg-task-due" data-label="Due">${esc(d.text)}${d.label?` <span class="bg-state bg-state-${d.cls||'neutral'}">${esc(d.label)}</span>`:''}</td><td class="v12-action-cell"><button class="v12-link" data-action="task-open" data-id="${esc(r.id)}">Open</button></td></tr>`;
        }).join('')+'</tbody></table></div>'+pg.controls+(t.more?'<p class="v12-muted">Showing the first 200 open tasks. Open the Tasks tab in CRM to see the rest.</p>':'');
    }
    return panel('My open tasks',desc,body,refresh);
  }
  async function changeView(next){
    state.history=[];state.view=next;state.searchResults=[];setNotice('');
    if(next==='create'){if(OPERATIONAL_UAT&&!NEW_APPLICATIONS){setNotice('New applications are not available.','info');return;}initJourney();render();return;}
    if(next==='tasks'){state.focus=null;state.focusEntityView=null;state.contact=null;return loadTasks();}
    if(next==='overview'){state.focus=null;state.focusEntityView=null;state.contact=null;state.browseKind='customers';state.browseSearch=state.browseSearchByKind.customers||'';const data=browseData('customers');if(!data.loaded)return loadBrowse('customers');render();return;}
    if(next==='queue'){const d=browseData(state.queueKind);if(!d.loaded)return loadQueue(state.queueKind);render();return;}
    if(BROWSE_MODULE[next]){state.focus=null;state.focusEntityView=null;state.browseKind=next;state.browseSearch=state.browseSearchByKind[next]||'';state.browseFilter=window.BGR2Lists?window.BGR2Lists.savedFilter(safeStore(),next,'all'):'all';const d=browseData(next);if(!d.loaded)return loadBrowse(next);render();return;}
    render();
  }
  function confirmLeaveForEdit(){
    return new Promise(resolve=>{
      const d=document.createElement('dialog');d.className='bg-leave-dialog';d.setAttribute('aria-labelledby','bgLeaveTitle');
      d.innerHTML='<form method="dialog"><h2 id="bgLeaveTitle">Leave the workspace to edit?</h2><p>Editing opens the standard CRM edit form and takes you out of the Staff Workspace. When you save or cancel there, you will come back to the workspace Overview, not to this record.</p><div class="bg-leave-actions"><button type="button" class="button secondary" data-leave="no">Stay here</button><button type="button" class="button" data-leave="yes">Continue to CRM</button></div></form>';
      const done=v=>{try{d.close();}catch(_){}d.remove();resolve(v);};
      d.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-leave]');if(b)done(b.dataset.leave==='yes');});
      d.addEventListener('cancel',e=>{e.preventDefault();done(false);});
      document.body.appendChild(d);
      if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');
      const first=d.querySelector('[data-leave="no"]');if(first&&first.focus)first.focus();
    });
  }
  async function init(){installStaticIcons();document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>changeView(b.dataset.view)));$('#searchBtn').addEventListener('click',handleSearch);$('#globalSearch').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();handleSearch()}});$('#refreshBtn').addEventListener('click',()=>{if(state.view==='create'){render();}else if(state.focus)select(state.focus.entity,state.focus.record.id);else if(state.contact)select(M.CONTACT,state.contact.id);else if(state.view==='queue')loadBrowse(state.queueKind,{reset:true});else if(state.view==='overview')loadBrowse('customers',{reset:true});else if(BROWSE_MODULE[state.view])loadBrowse(state.view,{reset:true});else setNotice('Select a CRM record or choose a list to refresh.');});$('#contentArea').addEventListener('click',clickAction);$('#contentArea').addEventListener('input',event=>{if(window.BGJourney12&&window.BGJourney12.input(state.journey,event.target)){if(['checkbox','radio'].includes(event.target.type))render();}},true);$('#contentArea').addEventListener('change',event=>{if(window.BGJourney12&&window.BGJourney12.input(state.journey,event.target)&&['select-one'].includes(event.target.type))render();},true);$('#searchResults').addEventListener('click',clickAction);$('#cancelModal').addEventListener('click',()=>$('#actionModal').close());$('#cancelModal2').addEventListener('click',()=>$('#actionModal').close());$('#actionForm').addEventListener('submit',e=>{e.preventDefault();saveAction()});$('#contentArea').addEventListener('change',changeReviewField);
    $('#contentArea').addEventListener('change',event=>{const k=event.target?.dataset?.crmView;if(k)chooseCustomView(k,String(event.target.value||'')).catch(e=>setNotice(String(e.message||e),'error'));});document.addEventListener('change',event=>{const t=event.target;if(t&&t.dataset&&t.dataset.wfEdit)askWorkflowEdit(t.dataset.entity,t.dataset.id,t.dataset.field,t.value);});document.addEventListener('click',event=>{const b=event.target&&event.target.closest&&event.target.closest('[data-wf-save],[data-wf-cancel]');if(!b)return;event.preventDefault();if(b.dataset.wfSave)saveWorkflowEdit();else{wfHide();render();}});$('#contentArea').addEventListener('input',changeReviewField);$('#contentArea').addEventListener('input',event=>{if(event.target.dataset?.journeyCustomerSearch!==undefined){state.journey.customerSearch=event.target.value;}else if(event.target.dataset?.journeyNewContact){state.journey.newContact=state.journey.newContact||{};state.journey.newContact[event.target.dataset.journeyNewContact]=event.target.value;}else if(event.target.dataset?.browseSearch!==undefined){state.browseSearch=event.target.value;state.pages['browse:'+state.browseKind]=1;state.browseSearchByKind[state.browseKind]=state.browseSearch;const cursor=event.target.selectionStart;render();const el=document.querySelector('.browse-search');if(el){el.focus();if(typeof el.setSelectionRange==='function')el.setSelectionRange(cursor,cursor)}}else if(event.target.dataset?.journeyField){setJourneyField(event.target)}});$('#contentArea').addEventListener('change',event=>{if(event.target.dataset?.journeyField)setJourneyField(event.target)});render();
    
    if(!window.ZOHO||!ZOHO.embeddedApp){setNotice('The Staff Workspace could not connect to Zoho CRM. Open it from its Zoho CRM tab and check your network connection.','error');$('#connectionLabel').textContent='Not connected';return}
    try{let pendingContext=null;ZOHO.embeddedApp.on('PageLoad',context=>{const c=matchContext(context);if(c){pendingContext=c;if(state.connected)select(c.entity,c.id)}});await ZOHO.embeddedApp.init();state.connected=true;$('#connectionDot').classList.add('connected');$('#connectionLabel').textContent='Connected';try{const me=await ZOHO.CRM.CONFIG.getCurrentUser();const record=asRows(me)[0]||me.users&&me.users[0]||me;state.currentUser=record;$('#identityLabel').textContent=record.full_name||record.name||record.email||''}catch(_){/* User display is optional. */}const params=new URLSearchParams(location.search);const candidate=matchContext({Entity:params.get('module'),EntityId:params.get('id')});if(pendingContext)select(pendingContext.entity,pendingContext.id);else if(candidate&&!state.focus)select(candidate.entity,candidate.id)}catch(err){$('#connectionLabel').textContent='Connection failed';setNotice(`Could not connect to Zoho CRM: ${err.message||err}`,'error')}}
  function changeReviewField(event){const el=event.target;if(!el||!el.dataset)return;const {entity,id,reviewCheck,reviewOutcome,reviewComment}=el.dataset;if(!reviewKind(entity)||!/^[0-9]{8,30}$/.test(id||''))return;const draft=reviewDraft(entity,id);if(reviewCheck){draft.checked[reviewCheck]=Boolean(el.checked);const count=Object.values(draft.checked).filter(Boolean).length;const counter=document.querySelector('.check-count');if(counter)counter.textContent=`${count} of ${REVIEW_GROUPS[reviewKind(entity)].checks.length}`;}if(reviewOutcome!==undefined)draft.outcome=el.value;if(reviewComment!==undefined)draft.comment=el.value;}
  async function clickAction(event){
    const el=event.target.closest('[data-action],[data-queue],[data-v12-add],[data-v12-remove],[data-v12-copy]');if(!el)return;if(window.BGJourney12&&(el.dataset.v12Add||el.dataset.v12Remove||el.dataset.v12Copy)){if(window.BGJourney12.click(state.journey,el))render();return;}if(window.BGCRM12&&await window.BGCRM12.action(el,state.focus,window.ZOHO?.CRM,render))return;
    if(el.dataset.queue){state.browseFilter='attention';state.browseSearch='';return loadQueue(el.dataset.queue);}
    const action=el.dataset.action,entity=el.dataset.entity,id=el.dataset.id;
    if(isExcludedAction(action)){setNotice('Preview only. This screen shows how it will look. Nothing is sent, quoted or changed yet.','info');return;}
    if(action==='browse'){state.view=el.dataset.kind;state.focus=null;state.focusEntityView=null;state.browseKind=el.dataset.kind;state.browseFilter=window.BGR2Lists?window.BGR2Lists.savedFilter(safeStore(),el.dataset.kind,'all'):'all';state.browseSearch=state.browseSearchByKind[state.browseKind]||'';const d=browseData(state.browseKind);if(!d.loaded)await loadBrowse(state.browseKind);else render();}
    else if(action==='launchqueue'){state.view='queue';await loadQueue(el.dataset.kind||'insurance');}
    else if(action==='browse-refresh')await loadBrowse(el.dataset.kind,{reset:true});
    else if(action==='load-browse-more')await loadBrowse(el.dataset.kind);
     else if(action==='browse-search-crm')await searchBrowse(el.dataset.kind);
     else if(action==='browse-search-more')await searchBrowse(el.dataset.kind,{more:true});
     else if(action==='browse-clear-crm'){const d=browseData(el.dataset.kind);d.serverActive=false;d.serverRows=[];d.serverHasMore=false;state.browseSearch='';state.pages['browse:'+el.dataset.kind]=1;render();}
    else if(action==='browse-filter'){state.browseFilter=el.dataset.filter==='attention'?'attention':'all';if(window.BGR2Lists)window.BGR2Lists.saveFilter(safeStore(),state.browseKind,state.browseFilter);state.pages['browse:'+state.browseKind]=1;render();}
    else if(action==='back-to-list'){state.history=[];state.focus=null;state.focusEntityView=null;state.view=el.dataset.kind==='customers'?'overview':el.dataset.kind||'insurance';state.browseKind=el.dataset.kind||'customers';state.browseSearch=state.browseSearchByKind[state.browseKind]||'';state.contact=state.view==='overview'?null:state.contact;render();}
    else if(action==='coming-soon'||action==='journey-start'){state.view='create';initJourney(el.dataset.kind);render();}
    else if(action==='journey-type'){if(el.dataset.kind==='insurance'){setNotice('New customers use the combined Membership and Insurance journey.','error');return;}state.journey.kind=el.dataset.kind;state.journey.step=-1;state.journey.answers={};render();if(el.dataset.kind==='accreditation'&&window.BGJourney12)window.BGJourney12.loadCourses(ZOHO.CRM,render).catch(e=>setNotice('Course catalogue could not load: '+String(e.message||e),'error'));}
    else if(action==='journey-next'){const j=state.journey;if(j?.step===-1&&j.contact&&window.BGJourney12){try{j.contact=await getRecord(M.CONTACT,j.contact.id);state.contact=j.contact;}catch(e){j.formError='Unable to load complete CRM Contact details: '+String(e.message||e);render();return;}window.BGJourney12.prefill(j);}advanceJourney(1);}
    else if(action==='journey-membership-options'){
      const j=state.journey;
      if(!j?.contact?.id||j.kind!=='membership')return;
      const recordId=String(document.getElementById('staff-membership-record-id')?.value||'').trim();j.selectedMembership=recordId;
      if(!/^\d{10,25}$/.test(recordId)){j.optionsError='Choose a membership first.';render();return;}
      j.optionsError='';j.membershipOptionsLoading=true;render();
      try{
        const response=await window.BGStaffApi.call('membership_options',{contactId:String(j.contact.id),recordId});
        if(!response?.options)throw Error('The membership options API returned no options.');
        j.membershipOptions=response.options;
      }catch(e){j.optionsError=String(e.message||e);}
      finally{j.membershipOptionsLoading=false;render();}
    }
    else if(action==='membership-renew'||action==='membership-upgrade'){
      const deal=allFor(M.DEAL).find(x=>String(x.id)===String(el.dataset.id));
      if(!deal||!state.contact?.id){setNotice('Select an existing membership and its customer.','error');return;}
      const upgrading=action==='membership-upgrade';
      const type=String(allFor(M.PROFILE).find(p=>p.Current_Membership_Status==='Current')?.Current_Member_Type||deal.Membership_Type||'');
      if(upgrading&&!/associate/i.test(type)){setNotice('Only eligible Associate memberships can use this upgrade journey.','error');return;}
      if(upgrading&&!/^(united kingdom|england|scotland|wales|northern ireland)$/i.test(String(state.contact.Correspondence_Country||state.contact.Mailing_Country||state.contact.Country||'').trim())){setNotice('The Associate to Full upgrade is for customers based in the UK.','error');return;}
      state.view='create';initJourney('membership');state.journey.contact={...state.contact};state.journey.step=0;
      state.journey.answers={previousId:String(deal.id),changeType:upgrading?'upgrade':'renewal',purchaseType:upgrading?'upgrade':'renewal',...(upgrading?{insuranceRequired:'yes'}:{})};
      window.BGJourney12?.prefill(state.journey);render();
      setNotice('The existing membership is linked. Complete the membership questions and get a quote before taking payment.','info');
    }
    else if(action==='membership-cancel-open'){const deal=allFor(M.DEAL).find(x=>String(x.id)===String(el.dataset.id));if(deal)openCancellation(deal);}
    else if(action==='membership-cancel-quote')await quoteCancellation();
    else if(action==='membership-cancel-close')cancellationDialog().close();
    else if(action==='journey-find-drafts'){
      const j=state.journey;
      if(j?.contact?.id){await loadJourneyDrafts(j);return;}
      j.kind='membership';j.step=-1;j.answers={};render();
      setNotice('Select a customer, then choose Find saved drafts for this customer.','info');
    }
    else if(action==='journey-drafts'){
      const j=state.journey;if(!j?.contact?.id)return;
      await loadJourneyDrafts(j);
    }
    else if(action==='journey-load-draft'){
      const j=state.journey;if(!j?.contact?.id)return;
      const id=el.dataset.id,service=el.dataset.service;
      if(!/^[a-z_]+$/.test(service||'')||!/^\d{10,25}$/.test(id||''))return;
      j.draftsBusy=true;j.draftsError='';render();
      try{
        const out=await window.BGStaffApi.call('drafts_get',{contactId:String(j.contact.id),service,id});
        const d=out?.draft;if(!d?.answers)throw Error('The draft response cannot be restored.');
        j.kind=['combined','membership'].includes(d.service)?'membership':d.service;j.answers=window.BGJourney12.restoreAnswers(d);j.savedFingerprint=JSON.stringify(j.answers||{});j.customerAccepted=false;j.liveQuote=null;j.lastQuoteInputs=null;
        j.step=d.answers?.membership?.f?0:Math.max(0,Math.min(Number(d.step)||0,window.BGJourney12.config(j.kind,j.answers).length));j.remote={id:String(d.id),service:d.service,journeyId:d.journeyId,revision:d.revision};
      }catch(e){j.draftsError=String(e.message||e);}
      finally{j.draftsBusy=false;render();}
    }
    else if(action==='journey-discard'){
      const j=state.journey,id=el.dataset.id,service=el.dataset.service;
      if(!j?.contact?.id||!/^\d{10,25}$/.test(String(id||''))||!['membership','insurance','combined','accreditation'].includes(service))return;
      if(!await confirmDialog({title:'Discard this draft?',body:'This discards the customer draft in CRM and cannot be undone.',yes:'Discard draft',no:'Keep it'}))return;
      j.draftsBusy=true;j.draftsError='';render();
      try{
        await window.BGStaffApi.call('drafts_discard',{contactId:String(j.contact.id),service,id});
        j.availableDrafts=(j.availableDrafts||[]).filter(d=>String(d.id)!==String(id));
        if(j.remote?.id===id)j.remote=null;
        j.draftsMessage='Draft discarded in CRM.';
      }catch(e){j.draftsError=String(e.message||e);}
      finally{j.draftsBusy=false;render();}
    }
    else if(action==='journey-accreditation-submit'){
      const j=state.journey;
      if(j?.kind!=='accreditation'||!j.remote?.id||j.draftsBusy)return;
      if(!await confirmDialog({title:'Submit this accreditation?',body:'This submits the saved Accreditation draft to CRM for processing.',yes:'Submit',no:'Not yet'}))return;
      j.draftsBusy=true;j.draftsError='';render();
      try{
        const request={contactId:String(j.contact.id),service:'accreditation',id:j.remote.id,journeyId:j.remote.journeyId,revision:j.remote.revision,step:j.step,answers:j.answers};
        const response=await window.BGStaffApi.call('accreditation_submit',request);
        if(!response?.accreditation?.id)throw Error('Accreditation submission was not confirmed.');
        j.accreditationSubmitted=true;j.accreditationRecordId=String(response.accreditation.id);
        j.draftsMessage='Accreditation submitted to CRM. You can open the record below.';
      }catch(e){j.draftsError=String(e.message||e);}
      finally{j.draftsBusy=false;render();}
    }
    else if(action==='journey-save'){
      const j=state.journey;if(!j?.contact?.id||!j.kind||j.draftsBusy)return;
      j.draftsBusy=true;j.draftsError='';j.draftsMessage='';render();
      try{
        const service=j.kind==='membership'?(j.answers.insuranceRequired==='yes'&&/^(united kingdom|uk|great britain|england|scotland|wales|northern ireland)$/i.test(String(j.answers.country||'').trim())?'combined':'membership'):j.kind;
        const request={contactId:String(j.contact.id),service,answers:window.BGJourney12.draftAnswers(j),step:Math.max(0,j.step),journeyId:j.remote?.journeyId||window.crypto?.randomUUID?.()};
        if(!request.journeyId)throw Error('Secure journey ID generation is unavailable.');
        if(j.remote){if(j.remote.service!==service)throw Error('The insurance requirement has changed. Save a new draft for this updated application and discard the previous draft if no longer needed.');request.id=j.remote.id;request.revision=j.remote.revision;}
        const out=await window.BGStaffApi.call(j.remote?'drafts_update':'drafts_save',request);
        const d=out?.draft;if(!d?.id||!d?.revision)throw Error('Draft save was not confirmed by the server.');
        j.remote={id:String(d.id),service:d.service||service,journeyId:d.journeyId||request.journeyId,revision:d.revision};
        j.draftsMessage='CRM draft saved. The customer can continue this application in the Portal.';j.savedFingerprint=JSON.stringify(j.answers||{});
      }catch(e){j.draftsError=String(e.message||e);}
      finally{j.draftsBusy=false;render();}
    }
    else if(action==='journey-payment'){
      const j=state.journey;if(!j?.contact?.id||j.paymentBusy)return;
      const R=window.BGR2Review;let fp='';try{fp=JSON.stringify(window.BGJourney12.apiRequest(j));}catch(_){/* the request builder says what is missing */}
      const lock=R.linkLock(j,fp);
      if(lock.locked&&!lock.retry){j.paymentError=lock.reason;j.lockShake=true;render();setTimeout(()=>{if(state.journey===j){j.lockShake=false;render();}},650);return;}
      if(!await confirmDialog(R.RECORDING.before))return;
      j.paymentBusy=true;j.paymentError='';j.lockShake=false;render();
      try{
        const body=R.linkRequest(window.BGJourney12.apiRequest(j),{...j.answers,referralPolicyId:j.referralPolicyId||''});
        if(j.kind==='membership'&&j.quotedWaivers?.length)body.waivers=j.quotedWaivers;
        const response=await withTimeout(window.BGStaffApi.call('payment_link',body),60000,'The payment service did not answer in time. Try again.');
        if(response?.alreadyPaid){j.paymentAlreadyPaid=true;j.paymentLink='';}
        else if(/^https:\/\/checkout\.stripe\.com\//.test(response?.checkoutUrl||'')){j.paymentLink=response.checkoutUrl;j.referralLock='';startPaymentPoll(j);}
        else throw Error('The payment service did not return a valid payment link.');
      }catch(e){
        if(e&&e.details&&e.details.reference)j.referralPolicyId=String(e.details.reference);
        if(e&&e.code==='REFERRAL_NOT_CLEARED'||e&&e.code==='REFERRAL_REQUIRED'){j.referralLock=String(e.message||'A referral must be cleared by a manager first.');j.lockShake=true;setTimeout(()=>{if(state.journey===j){j.lockShake=false;render();}},650);}
        j.paymentError=String(e.message||e);
      }
      finally{j.paymentBusy=false;render();}
    }
    else if(action==='journey-refresh-payment'){
      const j=state.journey;if(!j?.contact?.id)return;
      const module=j.kind==='accreditation'?'Training_Centre_Accred':j.kind==='insurance'?'Insurance_Policy':'Deals';
      const id=j.kind==='accreditation'?j.accreditationRecordId:j.remote?.id;
      if(!/^\d{10,25}$/.test(String(id||''))){j.paymentError='No linked CRM application record is available yet. Open the application in CRM to check payment status.';render();return;}
      j.paymentStatusBusy=true;j.paymentError='';render();
      try{
        const record=await getRecord(module,id);
        const owner=record.Contact_Name||record.Contact||record.Applicant_Contact;
        if(owner?.id&&String(owner.id)!==String(j.contact.id))throw Error('CRM record belongs to another Contact.');
        j.paymentCrm={id:String(id),module,Payment_Status:record.Payment_Status??null,Application_Status:record.Application_Status??null,Application_Stage:record.Application_Stage??null,Policy_Status:record.Policy_Status??null,Stage:record.Stage??null,checkedAt:new Date().toLocaleString('en-GB')};
      }catch(e){j.paymentError='CRM payment status could not be loaded: '+String(e.message||e);}
      finally{j.paymentStatusBusy=false;render();}
    }
    else if(action==='journey-copy-payment'){const url=state.journey?.paymentLink;if(url)navigator.clipboard?.writeText(url).catch(()=>setNotice('Copy failed. Open the payment link and copy it from your browser.','error'));}
    else if(action==='journey-open-payment'){const url=state.journey?.paymentLink;if(url&&/^https:\/\/checkout\.stripe\.com\//.test(url))window.open(url,'_blank','noopener,noreferrer');}
    else if(action==='journey-quote'){
      const j=state.journey;
      if(!j?.contact?.id||!j.kind||j.quotePending)return;
      j.quotePending=true;j.quoteError='';j.liveQuote=null;j.referralLock='';j.paid=false;render();
      try{
        if(!window.BGStaffApi?.call)throw Error('The pricing connection is not available. Refresh the Staff Workspace and try again.');
        const kind=j.kind;
        if(j.kind==='accreditation'&&!j.accreditationSubmitted)throw Error('Save and submit Accreditation before requesting its payable quote.');
        const base=window.BGJourney12.apiRequest(j);
        const payload={...base};
        if(window.BGStaffAddons?.quoteInputs&&kind==='membership')Object.assign(payload,window.BGStaffAddons.quoteInputs());
        // A voucher or waiver is recorded against one application, so the portal needs its reference: the saved draft's journey id.
        if(payload.voucherCode||payload.waivers?.length){
          const ref=String(j.remote?.journeyId||'');
          if(!ref)throw Error('Save to CRM first so this application has a reference, then apply the voucher or waiver.');
          payload.applicationId=ref;
        }
        const result=await withTimeout(window.BGStaffApi.call('quote',payload),60000,'The pricing service did not answer in time. Press Calculate live quotation to try again.');
        if(result?.error||result?.ok===false||!result?.quote)throw Error(result?.message||result?.error||'The pricing service did not return a quote. Try again.');
        j.liveQuote=result;j.lastQuoteInputs=JSON.stringify(base);j.quotedWaivers=Array.isArray(payload.waivers)?payload.waivers:[];j.discountedQuote=Boolean(payload.voucherCode||result.quote?.discount||(result.quote?.discounts||[]).some(d=>d.source!=='staff_waiver'));
      }catch(error){j.quoteError=String(error?.message||error);}
      finally{j.quotePending=false;render();}
    }
    else if(action==='journey-exit'){state.view=state.contact?'overview':'processing';render();}
    else if(action==='journey-back'){if(state.journey?.step===-1){state.journey.kind=null;state.journey.formError='';render();}else advanceJourney(-1);}
    else if(action==='journey-reset'){state.journey=null;initJourney();render();}
    else if(action==='journey-search-customer'){await searchJourneyContacts();}
    else if(action==='journey-select-contact'){const c=state.journey.contactResults.find(x=>String(x.id)===String(id));if(c){state.journey.contact=c;state.contact=c;state.journey.formError='';render();}}
    else if(action==='journey-clear-contact'){state.journey.contact=null;state.journey.formError='';render();}
    else if(action==='journey-create-contact'){await createJourneyContact();}
    else if(action==='journey-jump'){const n=Number(el.dataset.step);const jj=state.journey;if(jj&&Number.isInteger(n)&&n>=-1&&n<jj.step){jj.step=n;render();}}
    else if(action==='new-application'){if(state.contact){state.view='create';state.focusEntityView=null;initJourney();state.journey.contact={...state.contact};render();}}
    else if(action==='journey-contact'){if(state.contact){state.journey.contact={...state.contact};render();}else{state.view='overview';state.focus=null;if(!state.directoryLoaded)await loadDirectory();else render();}}
    else if(action==='paginate'){const key=el.dataset.key,n=Number(el.dataset.page);if(/^(related:[A-Za-z_]+|native:[A-Za-z_]+|browse:(insurance|membership|accreditation|customers)|search|customers|tasks)$/.test(key||'')&&Number.isInteger(n)&&n>=1){state.pages[key]=n;render();if(key.startsWith('browse:')){const kind=key.slice(7),d=browseData(kind);enrichCustomerRows(kind,d.rows.slice((n-1)*SIZES.queue,n*SIZES.queue)).catch(()=>{});}}}
    else if(action==='refresh-record')await select(entity,id);
    else if(action==='savereview')await saveReview(entity,id);
    else if(action==='go-back'){const last=state.history.pop();if(last?.entity)await select(last.entity,last.id);else if(last){state.view=last.view;state.browseKind=last.kind||state.browseKind;state.browseSearch=last.search||'';if(last.page)state.pages['browse:'+state.browseKind]=last.page;state.focus=null;state.focusEntityView=null;if(last.view==='overview')state.contact=null;render();}}
    else if(action==='select'){state.history.push(state.focus?{entity:state.focus.entity,id:state.focus.record.id,view:state.view}:{view:state.view,kind:state.browseKind,page:state.pages['browse:'+state.browseKind]||1,search:state.browseSearch});await select(entity,id);}
    else if(action==='new-customer')await startNewCustomer();
    else if(action==='continue-draft')await continueDraft(entity,id);
    else if(action==='docs-open')await openDocsDialog(entity,id);
    else if(action==='tasks-refresh')await loadTasks();
    else if(action==='task-open')await openTask(id);
    else if(action==='task-back'){state.tasks.focusId='';state.tasks.focus=null;setNotice('');render();}
    else if(action==='task-save')await saveTask(false);
    else if(action==='task-complete')await saveTask(true);
    else if(action==='open')await openCRM(entity,id);
    else if(action==='edit'){
      try{if(typeof ZOHO?.CRM?.UI?.Record?.edit!=='function')throw Error('Editing in CRM is not available here. Open the record in CRM instead.');
        if(!await confirmLeaveForEdit())return;
        await ZOHO.CRM.UI.Record.edit({Entity:entity,RecordID:String(id)});
      }catch(e){setNotice('Unable to open the CRM edit screen: '+String(e.message||e),'error');}
    }
    else if(action==='email'||action==='crm-actions'){await openCRM(entity,id);setNotice(action==='email'?'Use the native CRM record Send Email action.':'Use the authorised CRM buttons and workflow controls on the opened record.','info');}
    else if(action==='note'||action==='task')openAction(action,entity,id);
  }
  const DEMO_RECORDS=Object.freeze({});
  function demoGet(){throw Error('Demo data is disabled');}
  function demoFind(){throw Error('Demo data is disabled');}
  function demoQueue(){throw Error('Demo data is disabled');}
  function demoSearch(){throw Error('Demo data is disabled');}
  if(typeof window!=='undefined')window.BGR2Host={state,select,render,confirm:confirmDialog,startLink:(o)=>startStaffLink(o),autosave:()=>autosaveJourney(),toast:(m)=>setNotice(m,'error'),go(view){const b=document.querySelector('[data-view="'+view+'"]');if(b)b.click();}};
  if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',()=>{init();try{if(window.BGR2Shell&&window.BGR2Host){const r=window.BGR2Shell.init(window.BGR2Host);if(window.BGR2Sections){const sc=window.BGR2Sections.init(window.BGR2Host);window.BGR2Sections._mount=sc.mount;}window.BGR2Host.opened=r.opened;window.BGR2Host.afterRender=()=>{r.paint();if(window.BGR2Sections&&window.BGR2Sections._mount)window.BGR2Sections._mount();if(window.BGR2Shell.typeFilter)window.BGR2Shell.typeFilter(window.BGR2Host)};}}catch(_){/* the tab strip is an extra: the workspace still runs without it */}});
  if(typeof module!=='undefined'&&module.exports)module.exports={icon,membershipHubHtml,uiTone,workdriveLinkOf,sortTasks,openTasksQuery,taskDueInfo,taskRelated,isExcludedAction,customViewQuery,pageItems,SIZES,esc,asRows,matchContext,isQueueItem,refId,queryCriterion,statusClass,contactLookup,reviewKind,reviewSignals,insuranceBlocks,uatEditable,REVIEW_GROUPS,DEMO_RECORDS,M};
})();

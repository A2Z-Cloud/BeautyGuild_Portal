/* V1.2 staff questionnaire: reuses the exact Portal V2 insurance and accreditation definitions.
 * This is an application intake only. Without the staff-authorised Catalyst adapter it MUST NOT
 * create a quote, CRM application, payment link or imply that customer declarations were verified. */
import {INSURANCE_STEPS,visibleSteps,stopMessages,TREATMENT_OPTIONS,DECLARATION_STATEMENTS,toRequest as insuranceRequest} from './portal-defs/insuranceInputs.js';
import {accreditationSteps,resolveFields,COPY_HOME_MAP} from './portal-defs/accreditationInputs.js';
import {validate as validatePortal} from './portal-defs/logic.js';
import {startLimits} from './portal-defs/startDate.js';
import {LEGAL,policyDocuments} from './portal-defs/legal.js';
const countries=[
  'United Kingdom',
  'England',
  'Scotland',
  'Wales',
  'Northern Ireland',
  'Ireland',
  'Afghanistan',
  'Albania',
  'Algeria',
  'Andorra',
  'Angola',
  'Antigua and Barbuda',
  'Argentina',
  'Armenia',
  'Australia',
  'Austria',
  'Azerbaijan',
  'Bahamas',
  'Bahrain',
  'Bangladesh',
  'Barbados',
  'Belarus',
  'Belgium',
  'Belize',
  'Benin',
  'Bhutan',
  'Bolivia',
  'Bosnia and Herzegovina',
  'Botswana',
  'Brazil',
  'Brunei',
  'Bulgaria',
  'Burkina Faso',
  'Burundi',
  'Cabo Verde',
  'Cambodia',
  'Cameroon',
  'Canada',
  'Central African Republic',
  'Chad',
  'Chile',
  'China',
  'Colombia',
  'Comoros',
  'Congo (Brazzaville)',
  'Congo (Kinshasa)',
  'Costa Rica',
  'Croatia',
  'Cuba',
  'Cyprus',
  'Czechia',
  'Denmark',
  'Djibouti',
  'Dominica',
  'Dominican Republic',
  'Ecuador',
  'Egypt',
  'El Salvador',
  'Equatorial Guinea',
  'Eritrea',
  'Estonia',
  'Eswatini',
  'Ethiopia',
  'Fiji',
  'Finland',
  'France',
  'Gabon',
  'Gambia',
  'Georgia',
  'Germany',
  'Ghana',
  'Greece',
  'Grenada',
  'Guatemala',
  'Guernsey',
  'Guinea',
  'Guinea-Bissau',
  'Guyana',
  'Haiti',
  'Honduras',
  'Hungary',
  'Iceland',
  'India',
  'Indonesia',
  'Iran',
  'Iraq',
  'Isle of Man',
  'Israel',
  'Italy',
  'Jamaica',
  'Japan',
  'Jersey',
  'Jordan',
  'Kazakhstan',
  'Kenya',
  'Kiribati',
  'Kosovo',
  'Kuwait',
  'Kyrgyzstan',
  'Laos',
  'Latvia',
  'Lebanon',
  'Lesotho',
  'Liberia',
  'Libya',
  'Liechtenstein',
  'Lithuania',
  'Luxembourg',
  'Madagascar',
  'Malawi',
  'Malaysia',
  'Maldives',
  'Mali',
  'Malta',
  'Marshall Islands',
  'Mauritania',
  'Mauritius',
  'Mexico',
  'Micronesia',
  'Moldova',
  'Monaco',
  'Mongolia',
  'Montenegro',
  'Morocco',
  'Mozambique',
  'Myanmar',
  'Namibia',
  'Nauru',
  'Nepal',
  'Netherlands',
  'New Zealand',
  'Nicaragua',
  'Niger',
  'Nigeria',
  'North Korea',
  'North Macedonia',
  'Norway',
  'Oman',
  'Pakistan',
  'Palau',
  'Palestine',
  'Panama',
  'Papua New Guinea',
  'Paraguay',
  'Peru',
  'Philippines',
  'Poland',
  'Portugal',
  'Qatar',
  'Romania',
  'Russia',
  'Rwanda',
  'Saint Kitts and Nevis',
  'Saint Lucia',
  'Saint Vincent and the Grenadines',
  'Samoa',
  'San Marino',
  'Sao Tome and Principe',
  'Saudi Arabia',
  'Senegal',
  'Serbia',
  'Seychelles',
  'Sierra Leone',
  'Singapore',
  'Slovakia',
  'Slovenia',
  'Solomon Islands',
  'Somalia',
  'South Africa',
  'South Korea',
  'South Sudan',
  'Spain',
  'Sri Lanka',
  'Sudan',
  'Suriname',
  'Sweden',
  'Switzerland',
  'Syria',
  'Taiwan',
  'Tajikistan',
  'Tanzania',
  'Thailand',
  'Timor-Leste',
  'Togo',
  'Tonga',
  'Trinidad and Tobago',
  'Tunisia',
  'Turkey',
  'Turkmenistan',
  'Tuvalu',
  'Uganda',
  'Ukraine',
  'United Arab Emirates',
  'United States',
  'Uruguay',
  'Uzbekistan',
  'Vanuatu',
  'Vatican City',
  'Venezuela',
  'Vietnam',
  'Yemen',
  'Zambia',
  'Zimbabwe',
  'Other',
];
const R2=()=>window.BGR2Review;
const S2=()=>window.BGR2Staff;
if(window.BGR2Staff)window.BGR2Staff.DECLARATION_STATEMENTS=DECLARATION_STATEMENTS;
const branchOf=a=>R2()?R2().branchOf(a):String(a?.branch||'');
const workingOf=a=>R2()?R2().workingList(a?.working):(a?.working?[a.working]:[]);
const branches=[['beauty','Beauty Therapists'],['holistic','Holistic Therapists'],['nails','Nail Technicians'],['hair','Hairdressers & Barbers']];
const choices=x=>x.map(([value,label])=>({value,label}));
const field=(name,label,type='text',required=false,more={})=>({name,label,type,required,...more});
const byName=(name,label,opts,more={})=>field(name,label,'radio',true,{options:choices(opts),...more});
const UK_GROUP=new Set(['united kingdom','uk','great britain','england','scotland','wales','northern ireland']);
const isUk=c=>UK_GROUP.has(String(c||'').trim().toLowerCase());
const workingOptions=INSURANCE_STEPS.flatMap(x=>x.fields||[]).find(x=>x.name==='insWorking')?.options||[];
const requestedInsurance=a=>isUk(a.country)&&a.insuranceRequired==='yes';
const membershipBase=[
 {id:'about',title:'About you',description:'Country and customer requirements determine the membership. Staff cannot choose the membership level.',fields:[
  field('country','Where are you based?','select',true,{options:choices(countries.map(c=>[c,c]))}),
  byName('insuranceRequired','Do you require insurance?',[['yes','Yes'],['no','No']],{when:a=>isUk(a.country)}),
  field('interests','What are you interested in?','multi',true,{options:[{value:'hair',label:'Hair'},{value:'beauty',label:'Beauty'},{value:'nails',label:'Nails'},{value:'holistic',label:'Holistic'}]}),
  field('start','Start date','date',true,{limit:'start',caption:'This can only be amended with management approval',defaultToday:true})]},
 {id:'working',title:'How you work',description:'Choose every way the customer works. The portal will determine whether Salon or Non-Salon cover applies.',when:a=>requestedInsurance(a),fields:[
  field('working','How do you work?','multi',true,{options:workingOptions})]},
 {id:'details',title:'Membership details',description:'Review the member and correspondence details.',fields:[
  field('firstName','First name','text',true),field('lastName','Surname','text',true),field('email','Email address','email',true),
  field('tradingName','Trading name','text',true),field('mobile','Mobile','tel',true),
  field('addressFind','Find the address','addresslookup',false),
  field('address1','Address line 1','text',true),field('address2','Address line 2'),
  field('town','Town or city','text',true),field('county','County'),field('postcode','Postcode','text',true)]},
 {id:'extras',title:'Additional branches and add-ons',description:'Membership extras and branches use the existing server pricing.',fields:[
  field('branches','Additional branches','multi',false,{options:choices(branches),excludePrimary:true}),
  ...['bundle','certificate','badge','sticker'].map(x=>field('addon_'+x,({bundle:'Membership bundle',certificate:'Certificate',badge:'Badge',sticker:'Window sticker'})[x],'number',false,{min:0,max:10}))]},
 {id:'terms',title:'Membership declarations',description:'Ask the customer this question and tick it only when they agree.',fields:[
  field('accepted','Do you agree to our Terms of Business, Privacy Policy and Guild Code of Ethics which can all be found on our website at beautyguild.com?','checkbox',true,{links:{'Terms of Business':LEGAL.terms.href,'Privacy Policy':LEGAL.privacy.href,'Guild Code of Ethics':LEGAL.ethics.href}})]}
];
const INSURANCE_GROUPS={
 business:['business','people','standardTreatments','treatments','teaching','property'],
 cover:['equipment','el','contents','money','buildings','bi','propertyAway'],
 declarations:['declarations','demands']
};
function insuranceGroup(key,a){
 const included=new Set(INSURANCE_GROUPS[key]);
 return INSURANCE_STEPS.filter(step=>included.has(step.id)&&(!step.when||step.when({...a,insWorking:workingOf(a)}))).map(step=>({
  ...step,fields:(step.fields||[]).filter(f=>f.name!=='insWorking')
 }));
}
function membershipSteps(a){
 if(!requestedInsurance(a))return membershipBase.filter(step=>step.id!=='working');
 const byId=id=>membershipBase.find(step=>step.id===id);
 return [
  byId('about'),byId('working'),
  {id:'business',title:'Business and treatments',description:'Insurance business information and treatments.',fields:insuranceGroup('business',a).flatMap(x=>x.fields)},
  {id:'cover',title:'Insurance cover options',description:'Choose the cover the customer needs.',fields:insuranceGroup('cover',a).flatMap(x=>x.fields)},
  {id:'declarations',title:'Insurance declarations',description:'Confirm applicable insurance declarations with the customer.',fields:insuranceGroup('declarations',a).flatMap(x=>x.fields)},
  byId('details'),byId('extras'),byId('terms')
 ];
}
const insuranceAbout=[{id:'about',title:'Applicant and territory',description:'Customer details and location used by the Insurance quotation.',fields:[
 field('firstName','First name','text',true),field('lastName','Surname','text',true),field('email','Email address','email',true),
 field('mobile','Mobile','tel',false),field('country','Where are you based?','select',true,{options:choices(countries.map(c=>[c,c]))})]}];
const insuranceStart={id:'start',title:'Cover start date',description:'Requested insurance cover date, up to 30 days ahead.',fields:[field('start','Start date','date',true,{limit:'start'})]};
// ---- W4: the staff-only fields, added after the portal questions they belong to (nothing here is shown to a customer) ----
const materialSource={rows:[],loading:false,loaded:false,error:''};
async function loadMaterials(crm,rerender){
 if(materialSource.loading||materialSource.loaded)return;
 materialSource.loading=true;materialSource.error='';rerender();
 try{
  if(typeof crm?.API?.searchRecord!=='function')throw Error('CRM search is unavailable for this staff account.');
  const rows=[];let more=true;
  for(let page=1;page<=5&&more;page++){
   const result=await crm.API.searchRecord({Entity:'Construction_Materials',Type:'criteria',Query:'(Active:equals:true)',page,per_page:100});
   if(result?.code==='NO_CONTENT'||result?.status===204)break;
   if(result?.code&&result.code!=='SUCCESS'&&!Array.isArray(result?.data))throw Error(result.message||result.code);
   const got=Array.isArray(result?.data)?result.data:Array.isArray(result)?result:[];
   rows.push(...got);more=result?.info?.more_records===true||(result?.info?.more_records==null&&got.length===100);
  }
  materialSource.rows=rows;materialSource.loaded=true;
 }catch(e){materialSource.error=String(e?.message||e);}
 finally{materialSource.loading=false;rerender();}
}
const needsMaterials=j=>Boolean(j&&['membership','insurance'].includes(j.kind)&&j.step>=0&&S2()&&S2().constructionAsked(j.answers||{}));
function staffify(steps,a){
 const S=S2();if(!S)return steps;
 const mat=side=>({name:side==='Wall'?'insWallMaterial':'insRoofMaterial',label:side+' material','type':'material',required:true,side,options:S.materialOptions(materialSource.rows,side),when:v=>S.constructionAsked(v)});
 const ins=side=>({name:side==='Wall'?'insWallInsulation':'insRoofInsulation',label:side+' insulation (composite panels)','type':'insulation',required:true,side,when:v=>{if(!S.constructionAsked(v))return false;const row=materialSource.rows.find(r=>String(r.id)===String(v[side==='Wall'?'insWallMaterial':'insRoofMaterial']));return S.needsInsulation(row);}});
 const after={
  insNonStandardOver15:[mat('Wall'),ins('Wall'),mat('Roof'),ins('Roof'),{name:'constructionResult',label:'Construction result',type:'constructionresult',when:v=>S.constructionAsked(v)}],
  insMultipleAddresses:[{name:'insEquipmentAddress',label:'Second address where the equipment is kept',type:'address1',required:true,when:v=>S.equipmentAddressNeeded(v)}],
  insSalonCount:[{name:'insExtraSalons',label:'Addresses of the additional salons',type:'salons',required:true,when:v=>S.extraSalonsNeeded(v)>0}],
  insNamedPeople:[{name:'insExtraStaffApproval',label:'I have approval from management and Hiscox for the people above the fourth',type:'checkbox',required:true,when:v=>S.approvalNeeded(v)},{name:'insApprovalReference',label:'Approval reference',type:'text',required:true,when:v=>S.approvalNeeded(v)}]
 };
 const done=new Set();
 return steps.map(step=>({...step,fields:(step.fields||[]).flatMap(f=>{
  const f2=f.name==='insNamedPeople'?{...f,max:S.MAX_PEOPLE_STAFF,hint:'',hintWhen:undefined}:f;
  const extra=after[f.name];
  if(!extra||done.has(f.name)||(a&&f.when&&!f.when(a)))return [f2];
  done.add(f.name);return [f2,...extra];
 })}));
}
function config(kind,answers){
 const steps=configBase(kind,answers);
 return kind==='accreditation'?steps:staffify(steps,answers);
}
function configBase(kind,answers){
 if(kind==='membership')return membershipSteps(answers);
 if(kind==='insurance')return [...insuranceAbout,...INSURANCE_STEPS,insuranceStart];
 if(kind==='accreditation')return accreditationSteps(countries);
 return [];
}
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nonblank=v=>Array.isArray(v)?v.length>0:typeof v==='boolean'?v:v!==undefined&&v!==null&&String(v).trim()!=='';
const show=(f,v)=>!f.when||f.when(v);
const opt=(p)=>typeof p==='string'?{value:p,label:p}:p;
const readonlyTerms=new Set(['terms','termsAccepted','insInformationAccurate','insEthicsAccepted','insDemandsNeedsAccepted','insNonAdvisedAccepted']);
const legal='These statements must be confirmed by the customer. Staff entry alone is not evidence of customer acceptance.';
const courseSource={items:[],loading:false,loaded:false,error:'',incomplete:false};
const COURSE_CRITERIA='((Status:equals:Active)and(Course_Type:equals:GTI))';
async function loadCourses(crm,rerender){
 if(courseSource.loading||courseSource.loaded)return;
 courseSource.loading=true;courseSource.error='';rerender();
 try{
   if(typeof crm?.API?.searchRecord!=='function')throw Error('CRM course search is unavailable for this staff account.');
   const seen=new Set(),list=[];
   let more=true;
   for(let page=1;page<=10&&more;page++){
     const result=await crm.API.searchRecord({Entity:'Courses',Type:'criteria',Query:COURSE_CRITERIA,page,per_page:100});
     if(result?.code==='NO_CONTENT'||result?.status===204)break;
     if(result?.code&&result.code!=='SUCCESS'&&!Array.isArray(result?.data))throw Error(result.message||result.code);
     const rows=Array.isArray(result?.data)?result.data:Array.isArray(result)?result:[];
     for(const row of rows){if(!row?.id||seen.has(String(row.id)))continue;if(row.Status!=='Active'||row.Course_Type!=='GTI')continue;
       seen.add(String(row.id));list.push({id:String(row.id),name:row.Name||String(row.id),category:row.Course_Category||'',requirements:row.Entry_Requirements||''});}
     more=result?.info?.more_records===true||(result?.info?.more_records==null&&rows.length===100);
     if(page===10&&more)courseSource.incomplete=true;
   }
   courseSource.items=list;courseSource.loaded=true;
 }catch(e){courseSource.error=String(e.message||e);}
 finally{courseSource.loading=false;rerender();}
}
function introText(v){
 if(v==null)return '';
 if(Array.isArray(v))return v.map(introText).join('');
 if(typeof v==='string')return '<p>'+esc(v)+'</p>';
 if(typeof v==='object'){
   if(Array.isArray(v.list))return '<ul>'+v.list.map(x=>'<li>'+introText(x)+'</li>').join('')+'</ul>';
   if(v.link&&typeof v.href==='string'&&/^https:\/\//.test(v.href))return '<p>'+esc(v.before||'')+'<a href="'+esc(v.href)+'" target="_blank" rel="noopener noreferrer">'+esc(v.link)+'</a>'+esc(v.after||'')+'</p>';
   if(v.href&&/^https:\/\//.test(v.href))return '<p><a href="'+esc(v.href)+'" target="_blank" rel="noopener noreferrer">'+esc(v.label||v.name||'Read policy document')+'</a></p>';
   return '<p>'+esc(Object.values(v).filter(x=>typeof x==='string').join(' '))+'</p>';
 }
 return '';
}
function linkedLabel(f){
 let result=esc(f.label);
 for(const [label,url] of Object.entries(f.links||{})){
   if(typeof url!=='string'||!/^https:\/\//.test(url))continue;
   const part=esc(label);result=result.replace(part,'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+part+'</a>');
 }
 return result;
}
function fieldHtml(f,v,errors){
 if(!show(f,v))return '';
 const name=f.name,raw=v[name],fid='v12-'+name,required=typeof f.required==='function'?f.required(v):f.required;
 const label=linkedLabel(f)+(required?' *':'');const err=errors?.[name]?'<span class="v12-form-error" role="alert">'+esc(errors[name])+'</span>':'';
 const options=(f.options||[]).map(opt).filter(o=>!f.optionWhen?.[o.value]||f.optionWhen[o.value](v)).filter(o=>!f.excludePrimary||o.value!==branchOf(v));
 const base=' data-v12-field="'+esc(name)+'" ';
 let control='';
 if(['checkbox','radio','multi'].includes(f.type)){
   if(f.type==='checkbox'){
     control='<label class="v12-choice"><input type="checkbox"'+base+(raw===true?' checked':'')+' /><span>'+label+'</span></label>';
   }else{
     const multi=f.type==='multi';const current=Array.isArray(raw)?raw:[];
     control='<div class="v12-choice-grid">'+options.map(o=>{
       const selected=multi?current.includes(o.value):raw===o.value;
       return '<label class="v12-choice"><input type="'+(multi?'checkbox':'radio')+'" name="'+esc(name)+'" value="'+esc(o.value)+'" '+base+(selected?' checked':'')+' /><span>'+esc(o.label)+'</span></label>';
     }).join('')+'</div>';
   }
 }else if(f.type==='people'||f.type==='tutors'){
   const rows=Array.isArray(raw)?raw:[];
   const count=f.countFrom?Math.min(20,Number(v[f.countFrom])||0):rows.length;
   control='<div class="v12-repeat">'+rows.slice(0,f.type==='people'?(f.max||4):Math.max(1,count)).map((p,i)=>{
     const keys=f.type==='people'?['type','firstName','lastName']:['firstName','surname','email'];
     return '<fieldset class="v12-person"><legend>'+(f.type==='people'?'Named person ':'Tutor ')+(i+1)+'</legend>'+
       keys.map(k=>'<label>'+esc(k==='type'?'Employee / subcontractor':k)+(k==='type'?'<select data-v12-row="'+esc(name)+'" data-v12-index="'+i+'" data-v12-key="'+esc(k)+'"><option value="employee" '+(p?.type!=='subcontractor'?'selected':'')+'>Employee</option><option value="subcontractor" '+(p?.type==='subcontractor'?'selected':'')+'>Subcontractor</option></select>':'<input type="text" data-v12-row="'+esc(name)+'" data-v12-index="'+i+'" data-v12-key="'+esc(k)+'" value="'+esc(p?.[k]||'')+'">')+'</label>').join('')+
       '<button type="button" class="v12-link" data-v12-remove="'+esc(name)+'" data-v12-index="'+i+'">Remove</button></fieldset>';
   }).join('')+'<button class="button secondary" type="button" data-v12-add="'+esc(name)+'" '+(rows.length>=(f.type==='people'?(f.max||4):20)?'disabled':'')+'>Add '+(f.type==='people'?'person':'tutor')+'</button></div>';
  }else if(f.type==='courses'){
   if(courseSource.loading)control='<p class="v12-muted">Loading active GTi courses from the CRM Courses module…</p>';
   else if(courseSource.error)control='<p class="v12-warning">GTi courses unavailable: '+esc(courseSource.error)+'. Do not substitute free-text course names.</p>';
   else if(courseSource.incomplete)control='<p class="v12-warning">The CRM Courses result exceeded the supported page limit. A complete catalogue is required before continuing.</p>';
   else if(!courseSource.loaded)control='<p class="v12-muted">Waiting for the active GTi course catalogue…</p>';
   else if(!courseSource.items.length)control='<p class="v12-warning">No active GTi courses were returned from the CRM Courses module.</p>';
   else{
     const selected=Array.isArray(raw)?raw:[];
     control='<div class="v12-choice-grid">'+courseSource.items.map(c=>'<label class="v12-choice"><input type="checkbox" '+base+' value="'+esc(c.id)+'" '+(selected.includes(c.id)?'checked':'')+'><span><strong>'+esc(c.name)+'</strong>'+(c.category?'<small> · '+esc(c.category)+'</small>':'')+'</span></label>').join('')+'</div>';
   }
}else if(f.type==='material'){
   const S=S2();
   if(materialSource.loading)control='<p class="v12-muted" role="status"><span class="r2-spin" aria-hidden="true"></span> Loading the construction list from the CRM…</p>';
   else if(materialSource.error)control='<p class="v12-warning" role="alert">The construction list is unavailable: '+esc(materialSource.error)+'. Construction cannot be chosen until it loads. Do not guess it.</p>';
   else if(!materialSource.loaded)control='<p class="v12-muted">Waiting for the construction list…</p>';
   else{
    const cur=(f.options||[]).find(o=>String(o.value)===String(raw||''));
    control='<div class="r2-material"><select id="'+fid+'"'+base+'><option value="">Choose the '+esc(f.side.toLowerCase())+' material</option>'+(f.options||[]).map(o=>'<option value="'+esc(o.value)+'" '+(String(raw||'')===String(o.value)?'selected':'')+'>'+esc(o.label)+' ('+esc(o.outcome)+')</option>').join('')+'</select>'+(cur?'<span class="r2-chip r2-chip--'+esc(cur.tone)+'">'+esc(cur.outcome)+'</span>':'')+'</div>';
   }
 }else if(f.type==='insulation'){
   control='<select id="'+fid+'"'+base+'><option value="">Choose the insulation</option>'+(S2()?S2().INSULATION_VALUES:[]).map(v=>'<option value="'+esc(v)+'" '+(String(raw||'')===v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select><p class="v12-muted">Composite panels and linings need the insulation material. Rockwool, mineral wool, glass fibre and asbestos count as standard; anything else is referred.</p>';
 }else if(f.type==='constructionresult'){
   const S=S2();const rows=materialSource.rows;const w=rows.find(r=>String(r.id)===String(v.insWallMaterial)),r=rows.find(x=>String(x.id)===String(v.insRoofMaterial));
   const p=S&&w&&r?S.previewConstruction(w,r,v.insWallInsulation,v.insRoofInsulation):null;
   control=p?'<div class="r2-result r2-result--'+esc(S.resultLine(p.result).tone)+'" role="status"><strong>'+esc(p.result)+'</strong> '+esc(S.resultLine(p.result).message)+'<small>Preview only. The quote works the result out again from the CRM list.</small></div>':'<p class="v12-muted">Choose the wall and roof material to see the result.</p>';
 }else if(f.type==='address1'||f.type==='salons'){
   const S=S2();const n=f.type==='salons'?S.extraSalonsNeeded(v):1;
   const get=i=>f.type==='salons'?((Array.isArray(raw)?raw:[])[i]||{}):(raw||{});
   control='<div class="r2-addrs">'+Array.from({length:n},(_,i)=>'<fieldset class="v12-person r2-addr-panel"><legend>'+(f.type==='salons'?'Additional salon '+(i+1):'Equipment location')+'</legend>'+
     [['l1','Address line 1'],['l2','Address line 2'],['town','Town or city'],['county','County'],['postcode','Postcode']].map(([k,l])=>'<label>'+esc(l)+(k==='l1'||k==='postcode'?' *':'')+'<input type="text" data-v12-addr-field="'+esc(name)+'" data-v12-addr-index="'+i+'" data-v12-addr-key="'+k+'" value="'+esc(get(i)[k]||'')+'" /></label>').join('')+'</fieldset>').join('')+'</div>';
 }else if(f.type==='addresslookup'){
   const ad=window.__bgAddr||{};
   control='<div class="r2-addr"><div class="r2-addr-row"><input id="'+fid+'" type="text" data-v12-addr-text value="'+esc(ad.text||'')+'" placeholder="Start typing a postcode or street" autocomplete="off" /><button type="button" class="button secondary" data-v12-addr="find" '+(ad.busy?'disabled':'')+'>Find address</button></div>'+
     (ad.busy?'<p class="v12-muted" role="status"><span class="r2-spin" aria-hidden="true"></span> Searching…</p>':'')+
     (ad.error?'<p class="v12-warning" role="alert">'+esc(ad.error)+'</p>':'')+
     ((ad.items||[]).length?'<ul class="r2-addr-list">'+ad.items.map(i=>'<li><button type="button" class="r2-addr-item" data-v12-addr="pick" data-id="'+esc(i.Id)+'" data-type="'+esc(i.Type)+'"><strong>'+esc(i.Text)+'</strong><small>'+esc(i.Description||'')+'</small></button></li>').join('')+'</ul>':'')+'</div>';
 }else if(f.type==='select'){
   control='<select id="'+fid+'"'+base+'><option value="">Choose an option</option>'+options.map(o=>'<option value="'+esc(o.value)+'" '+(String(raw||'')===String(o.value)?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select>';
 }else if(f.type==='textarea'){
   control='<textarea id="'+fid+'"'+base+' rows="4">'+esc(raw||'')+'</textarea>';
 }else{
   const type=['email','tel','number','date'].includes(f.type)?f.type:'text';
   let attr=type==='date'?(' min="'+startLimits().min+'" max="'+startLimits().max+'"'):'';
   if(type==='number'){attr+=' min="'+(f.min??0)+'"';if(f.max)attr+=' max="'+f.max+'"';}
   control='<input id="'+fid+'" type="'+type+'"'+base+attr+' value="'+esc(raw??'')+'" />';
 }
 const triggered=(f.stopOn!==undefined&&raw===f.stopOn)||(f.stopAbove!==undefined&&Number(raw)>f.stopAbove);const info=introText(f.info)+introText(f.note)+(raw==='yes'?introText(f.yesNote):'')+(f.hint?'<p class="v12-muted">'+esc(f.hint)+'</p>':'')+(f.noMessage&&raw==='no'?'<p class="v12-warning">'+esc(f.noMessage)+'</p>':'')+(triggered&&name==='insWageRollOver125k'&&S2()?'<p class="v12-warning r2-flag-note">'+esc(S2().WAGE_ROLL_FLAG_TEXT)+'</p>':triggered?'<p class="v12-warning">'+esc(f.stopMessage||'Please contact the Guild before proceeding.')+'</p>':'')+(name==='insNamedPeople'&&S2()&&S2().approvalNeeded(v)?'<p class="v12-warning r2-flag-note">'+esc(S2().APPROVAL_TEXT)+'.</p>':'');
 return '<div class="v12-form-field '+(errors?.[name]?'invalid':'')+'">'+(f.type==='checkbox'?'':'<label for="'+fid+'">'+label+'</label>')+control+(f.caption?'<p class="v12-muted r2-caption">'+esc(f.caption)+'</p>':'')+info+err+'</div>';
}
function prefill(j){
 if(!j?.contact)return;
 const c=j.contact,a=j.answers||{};
 const src={firstName:c.First_Name,lastName:c.Last_Name,email:c.Email,mobile:c.Mobile||c.Phone,phone:c.Phone,
  title:c.Salutation,tradingName:c.Business_Trading_Name||c.Full_Name||[c.First_Name,c.Last_Name].filter(Boolean).join(' '),
  address1:c.Correspondence_Address_Line_1||c.Mailing_Street,address2:c.Correspondence_Address_Line_2,
  address3:c.Correspondence_Address_Line_3,town:c.Correspondence_Town||c.Mailing_City,
  county:c.Correspondence_County||c.Mailing_State,postcode:c.Correspondence_Postcode||c.Mailing_Zip,
  contactCountry:c.Correspondence_Country||c.Mailing_Country,country:c.Correspondence_Country||c.Mailing_Country};
 for(const [k,value]of Object.entries(src)){if(!nonblank(a[k])&&nonblank(value))a[k]=value;}
 if(j.kind==='membership'&&workingOf(a).length)a.insWorking=workingOf(a);
 if(!nonblank(a.start))a.start=startLimits().min;
 if(!nonblank(a.billing))a.billing='annual';
 j.answers=a;
}

const SERVICE_LABEL={combined:'Membership and Insurance',membership:'Membership',insurance:'Insurance',accreditation:'Accreditation'};
function readable(o,depth){
 depth=depth||0;
 if(o===null||o===undefined||o==='')return '<span class="v12-muted">None</span>';
 if(Array.isArray(o))return o.length?o.map(x=>typeof x==='object'&&depth<2?'<div class="v12-opt-item">'+readable(x,depth+1)+'</div>':esc(String(x))).join(''):'<span class="v12-muted">None</span>';
 if(typeof o==='object'){
  if(depth>=2)return esc(Object.values(o).filter(x=>typeof x!=='object').join(', '));
  return '<dl class="v12-review">'+Object.entries(o).map(([k,x])=>'<div><dt>'+esc(String(k).replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase()))+'</dt><dd>'+readable(x,depth+1)+'</dd></div>').join('')+'</dl>';
 }
 if(typeof o==='boolean')return o?'Yes':'No';
 return esc(String(o));
}
function draftList(j){
 const list=Array.isArray(j.availableDrafts)?j.availableDrafts:[];if(!list.length)return '';
 const when=d=>{const t=d.updatedAt||d.modifiedAt||d.updated_at||d.lastSavedAt||d.createdAt||'';const x=t?new Date(t):null;return x&&!isNaN(x)?x.toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';};
 return '<section class="v12-detail-section"><h3>Saved drafts for this customer</h3><p class="v12-muted">Choose a draft to carry on where it was left.</p>'+list.map(d=>'<div class="v12-draft-row"><div><strong>'+esc(SERVICE_LABEL[d.service]||String(d.service||'Application'))+' application</strong><small>'+esc([when(d)?'Saved '+when(d):'',d.step!==undefined&&d.step!==null&&Number.isFinite(Number(d.step))?'Stopped at step '+(Number(d.step)+1):''].filter(Boolean).join(' · ')||'Draft')+'</small></div><div class="v12-draft-actions"><button type="button" class="button" data-action="journey-load-draft" data-id="'+esc(d.id)+'" data-service="'+esc(d.service)+'">Continue</button><button type="button" class="button secondary" data-action="journey-discard" data-id="'+esc(d.id)+'" data-service="'+esc(d.service)+'">Discard</button></div></div>').join('')+'</section>';
}
function nextLinks(j){
 const rec=j.kind==='accreditation'?{module:'Training_Centre_Accred',id:j.accreditationRecordId}:j.remote&&j.remote.id?{module:'Deals',id:j.remote.id}:null;
 const ok=rec&&/^\d{10,25}$/.test(String(rec.id||''));
 const cust=j.contact&&j.contact.id&&/^\d{10,25}$/.test(String(j.contact.id));
 if(!ok&&!cust)return '';
 return '<div class="v12-next-links"><strong>Go to the records</strong>'+(ok?'<button type="button" class="button secondary" data-action="select" data-entity="'+esc(rec.module)+'" data-id="'+esc(rec.id)+'">Open the application record</button>':'')+(cust?'<button type="button" class="button secondary" data-action="select" data-entity="Contacts" data-id="'+esc(j.contact.id)+'">Open the customer record</button>':'')+'</div>';
}
function membershipPicker(j){
 const choices=Array.isArray(j.membershipChoices)?j.membershipChoices:[];
 if(j.membershipChoicesLoading&&!j.membershipChoices)return '<p class="v12-muted" role="status">Finding this customer’s memberships…</p>';
 if(!choices.length)return '<p class="v12-muted">This customer has no existing membership to renew or upgrade.</p>';
 return '<label class="v12-field-label" for="staff-membership-record-id">Which membership?</label><select id="staff-membership-record-id"><option value="">Choose a membership</option>'+choices.map(c=>'<option value="'+esc(c.id)+'"'+(String(j.selectedMembership||'')===String(c.id)?' selected':'')+'>'+esc(c.label)+'</option>').join('')+'</select><button class="button secondary" type="button" data-action="journey-membership-options" '+(j.membershipOptionsLoading?'disabled':'')+'>See what is available</button>';
}
const pounds=p=>Number.isFinite(Number(p))?'£'+(Number(p)/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2}):'Not provided';
function quoteSummary(result){
 const q=result?.quote;if(!q)return '';
 const lines=Array.isArray(q.lines)?q.lines:[];
 const decision=q.decision;
 return '<section class="v12-payment-panel"><h4>'+esc(q.service||'')+' quotation</h4>'+
 (decision?.level?'<p><strong>Membership: '+esc(String(decision.level).replaceAll('_',' '))+'</strong>'+ (decision.message?' · '+esc(decision.message):'')+'</p>':'')+
 '<p><strong>'+esc(q.alreadyPaid?'Already paid':q.payable?'Payable quotation':'Review required')+'</strong></p>'+
 (q.blocked?'<p class="v12-warning">'+esc(q.blocked.riskMessage||q.blocked.message||q.blocked.reasons?.join(' ')||'Referral or assessment required before payment.')+'</p>':'')+
 '<div class="v12-quote-lines">'+lines.map(l=>'<div><span>'+esc(l.name)+' × '+esc(l.quantity||1)+'</span><strong>'+esc(pounds(l.totalPence))+'</strong></div>').join('')+'</div>'+
 '<p><strong>Quoted total: '+esc(pounds(q.totalPence))+'</strong></p>'+
 (q.plan?'<p>First payment '+esc(pounds(q.plan.firstPaymentPence))+'; later payments '+esc(pounds(q.plan.laterPaymentPence))+'; year-one total '+esc(pounds(q.plan.yearOneTotalPence))+'</p>':'')+
 (q.discounts?.length?'<p>Discounts: '+q.discounts.map(d=>esc(d.label||d.name||'Applied discount')).join(', ')+'</p>':'')+
 (q.codeResult?.message?'<p class="v12-warning">'+esc(q.codeResult.message)+'</p>':'')+
 '</section>';
}
function documentsPanel(j){
 const a=j.answers||{},insured=j.kind==='membership'&&requestedInsurance(a);
 const docs=insured?policyDocuments(a):[];
 const keys=insured?['terms','privacy','treatments','ethics']:['terms','privacy','ethics'];
 const links=keys.map(k=>'<a href="'+esc(LEGAL[k].href)+'" target="_blank" rel="noopener noreferrer">'+esc(LEGAL[k].label)+'</a>').join(' · ');
 return '<div class="staff-price-docs"><h4>Documents and links</h4>'+
  (docs.length?'<ul>'+docs.map(d=>'<li><span>'+esc(d.name)+'</span><small>Included</small></li>').join('')+'</ul>':'')+
  '<p class="staff-price-copy">Share before the customer buys: '+links+'.</p>'+
  (docs.length?'<p class="staff-price-copy">The customer receives these policy documents with their cover.</p>':'')+'</div>';
}
function pricingAside(j,review){
 const a=j.answers||{},q=j.liveQuote?.quote;
 const fmt=v=>v===undefined||v===null?'—':pounds(v);
 const kind=j.kind==='membership'?'Membership':j.kind==='insurance'?'Insurance':'Accreditation';
 const sel=j.kind==='membership'
  ?[j.liveQuote?.quote?.decision?.level?['Member type',String(j.liveQuote.quote.decision.level).replaceAll('_',' ')]:null,a.billing?['Billing',a.billing==='monthly'?'Monthly':'Annual']:null,requestedInsurance(a)?['Insurance','Requested']:null,Array.isArray(a.branches)&&a.branches.length?['Extra branches',String(a.branches.length)]:null]
  :j.kind==='insurance'?[a.start?['Start date',a.start]:null]:[a.billing?['Billing',a.billing]:null];
 const lines=(q&&Array.isArray(q.lines)?q.lines:[]).slice(0,12).map(l=>'<div class="staff-price-line"><span>'+esc(l.name||'Item')+'</span><strong>'+fmt(l.totalPence)+'</strong></div>').join('');
 const selections=sel.filter(Boolean).map(x=>'<div class="staff-price-line"><span>'+esc(x[0])+'</span><strong>'+esc(x[1])+'</strong></div>').join('');
 const extra=q?.plan?'<div class="staff-price-line"><span>First payment</span><strong>'+fmt(q.plan.firstPaymentPence)+'</strong></div><div class="staff-price-line"><span>Later payments</span><strong>'+fmt(q.plan.laterPaymentPence)+'</strong></div>':'';
 const message=q?'Quoted by the Portal. If you change the application, recalculate the quote.':'Prices come from the Portal. Finish the questions, then calculate a quote before sharing an amount.';
 return '<aside class="staff-price-rail" aria-label="Application price summary"><div class="staff-price-head"><h3>Price summary</h3><span class="staff-price-status">'+(q?(q.payable?'Verified quote':'Review required'):'Quote needed')+'</span></div>'+
 '<p class="staff-price-customer">'+esc(kind)+(j.contact?' · '+esc([j.contact.First_Name,j.contact.Last_Name].filter(Boolean).join(' ')||j.contact.Full_Name||'Selected customer'):'')+'</p>'+
 (review?'':(q?lines:selections))+(review?'':extra)+
 '<div style="padding-top:13px"><span class="staff-price-copy">'+(q?'Quoted amount':'Pay today')+'</span><div class="staff-price-total">'+(q?fmt(q.totalPence):'—')+'</div>'+
 '<p class="staff-price-copy">'+message+'</p></div>'+documentsPanel(j)+'</aside>';
}

// ---- W5: the review, quote and payment page ----
function fingerprintOf(j){try{return JSON.stringify(apiRequest(j));}catch(_){return '';}}
function staffQuoteHtml(q){
 const S=S2();const v=S&&S.staffQuoteView(q);if(!v)return '';
 return (v.construction?'<p class="r2-result r2-result--'+esc(v.construction.line.tone)+'"><strong>Construction: '+esc(v.construction.result)+'</strong> '+esc(v.construction.line.message)+(v.construction.reason?'<small>'+esc(v.construction.reason)+'</small>':'')+'</p>':'')+
  (v.reasons.length?'<p class="v12-warning r2-referral-reasons" role="status"><strong>Referral reason'+(v.reasons.length>1?'s':'')+':</strong> '+esc(v.reasons.join(', '))+'. Payment is blocked until a manager clears it in the CRM.</p>':'')+
  (v.extraPremises.length?'<p class="v12-muted">Extra premises recorded with the policy: '+esc(v.extraPremises.join(', '))+'.</p>':'');
}
function declarationsHtml(j){
 const S=S2();if(!S)return '';
 const issues=S.declarationIssues(j.answers||{},DECLARATION_STATEMENTS);
 if(!issues.length)return '';
 return '<section class="r2-sec r2-sec--danger" aria-label="Declarations answered No"><header><h4>Declarations answered No</h4><button type="button" class="r2-edit" data-action="journey-jump" data-step="'+Math.max(0,(config(j.kind,j.answers).filter(s=>show(s,j.answers)).findIndex(s=>s.id==='declarations')))+'">Edit</button></header><ul class="r2-decl">'+issues.map(i=>'<li><span class="r2-chip r2-chip--danger">No</span> '+esc(i.statement)+'</li>').join('')+'</ul><p class="v12-warning">A declaration answered No is a referral. The quote continues, but the payment link stays locked until a manager clears it.</p></section>';
}
function flagsHtml(j){
 const S=S2();if(!S)return '';const a=j.answers||{};
 return (S.wageRollFlag(a)?'<p class="v12-warning r2-flag-note">'+esc(S.WAGE_ROLL_FLAG_TEXT)+'</p>':'')+(S.approvalNeeded(a)?'<p class="v12-muted">Extra staff approval confirmed'+(S.approvalIssue(a)?' <strong>(incomplete: '+esc(S.approvalIssue(a))+')</strong>':' with reference '+esc(a.insApprovalReference||'')+'.')+'</p>':'');
}
function quoteBlock(j){
 const q=j.liveQuote?.quote;if(!q)return '<p class="v12-muted">No quote yet. Press <strong>Calculate quote</strong> in the bar below.</p>';
 const R=window.BGR2Review;
 const lines=Array.isArray(q.lines)?q.lines:[];
 const decision=q.decision;
 return '<section class="r2-quote" aria-label="Quote">'+
  (decision?.level?'<p class="r2-quote-type"><strong>Membership: '+esc(String(decision.level).replaceAll('_',' '))+'</strong>'+(decision.message?' · '+esc(decision.message):'')+'</p>':'')+
  (q.blocked?'<p class="v12-warning">'+esc(q.blocked.riskMessage||q.blocked.message||(q.blocked.reasons||[]).join(' ')||'Referral or assessment required before payment.')+'</p>':'')+staffQuoteHtml(q)+
  '<div class="r2-quote-lines" role="table">'+lines.map(l=>{const v=R.lineView(l);return '<div class="r2-quote-line" role="row"><span>'+esc(v.name)+'</span><span class="r2-qty">'+esc(v.qty)+'</span><strong>'+esc(v.total)+'</strong></div>';}).join('')+'</div>'+
  '<p class="r2-quote-total"><span>Quoted total</span><strong>'+esc(pounds(q.totalPence))+'</strong></p>'+
  (q.plan?'<p class="v12-muted">First payment '+esc(pounds(q.plan.firstPaymentPence))+'; then '+esc(pounds(q.plan.laterPaymentPence))+' a month; year-one total '+esc(pounds(q.plan.yearOneTotalPence))+'.</p>':'')+
  (q.discounts?.length?'<p class="v12-muted">Discounts: '+q.discounts.map(d=>esc(d.label||d.name||'Applied discount')).join(', ')+'</p>':'')+
  (q.codeResult?.message?'<p class="v12-warning">'+esc(q.codeResult.message)+'</p>':'')+'</section>';
}
function billingToggle(j){
 if(j.kind!=='membership'||!isUk(j.answers.country))return '';
 const cur=j.answers.billing==='monthly'?'monthly':'annual';
 return '<div class="r2-billing"><span>Payment</span><div class="r2-seg" role="group" aria-label="Payment frequency">'+[['annual','Annual'],['monthly','Monthly']].map(([k,l])=>'<button type="button" class="'+(cur===k?'is-on':'')+'" aria-pressed="'+(cur===k)+'" data-v12-bill="'+k+'">'+l+'</button>').join('')+'</div></div>';
}
function paymentBlock(j,fp){
 const R=window.BGR2Review;const q=j.liveQuote?.quote;
 if(j.kind==='accreditation'&&!j.accreditationSubmitted)return '';
 const lock=R.linkLock(j,fp);
 const who=[j.contact?.First_Name,j.contact?.Last_Name].filter(Boolean).join(' ')||j.contact?.Full_Name||'this customer';
 return '<div class="v12-payment-panel r2-pay"><h4>Payment link</h4><p class="r2-for">For <strong>'+esc(who)+'</strong>'+(q?' · '+esc(pounds(q.totalPence)):'')+'</p>'+
  '<p class="v12-muted">The customer pays on a secure page. Their payment status updates here by itself once they pay.</p>'+
  '<button class="button r2-link-btn'+(lock.locked?' r2-link-locked':'')+(j.lockShake?' is-shaking':'')+'" type="button" data-action="journey-payment" '+(lock.locked?'aria-disabled="true" aria-describedby="r2-lock-reason"':'')+(j.paymentBusy?' disabled':'')+'>'+(lock.locked?'<span aria-hidden="true">&#128274;</span> ':'')+'Create payment link</button>'+
  (lock.locked?'<p id="r2-lock-reason" class="r2-lock-reason" role="status">'+esc(lock.reason)+'</p>':'')+
  (j.paymentError&&!lock.locked?'<p class="v12-warning" role="alert">'+esc(j.paymentError)+'</p>':'')+
  (j.paymentAlreadyPaid?'<p>This has already been paid. Refresh the CRM record to see the latest payment status.</p>':'')+
  (j.paymentLink?'<p class="r2-link-actions"><button type="button" class="button secondary" data-action="journey-copy-payment">Copy payment link</button> <button type="button" class="button secondary" data-action="journey-open-payment">Open payment page</button></p>'+
    '<p class="r2-waiting" role="status">'+(j.paid?'<strong>Paid.</strong> Thank you.':'<span class="r2-spin" aria-hidden="true"></span> Waiting for the customer to pay'+(j.payPollError?' (could not check just now, still trying)':'')+'…')+'</p>':'')+'</div>';
}
function reviewHtml(j,steps){
 const R=window.BGR2Review;const fp=fingerprintOf(j);
 const st=R.quoteState(j,fp);
 if(j.kind==='accreditation'){
  return '<h3>Review</h3><p>Check this information with the customer. The Portal decides eligibility and prices. Answers entered by staff are not the customer’s own declarations.</p>'+
   '<div class="v12-quote-actions">'+(j.accreditationSubmitted?'':'<ol class="v12-quote-steps"><li class="'+(j.remote?.id?'done':'')+'">Save the application to CRM with <strong>Save to CRM</strong>.</li><li>Submit the saved Accreditation application.</li><li>Then calculate the quote.</li></ol>'+(j.remote?.id?'<p><button class="button secondary" type="button" data-action="journey-accreditation-submit">Submit saved Accreditation application</button></p>':'<p class="v12-muted">The Submit button appears here once the application is saved to CRM.</p>'))+'</div>'+
   sectionsHtml(j,steps)+(j.quotePending?'<p class="v12-muted">Requesting current pricing…</p>':'')+(j.quoteError?'<p class="v12-warning" role="alert">'+esc(j.quoteError)+'</p>':'')+quoteBlock(j)+paymentBlock(j,fp)+nextLinks(j);
 }
 return '<h3>Review and quote</h3><p class="v12-muted">Check each section with the customer. Use Edit to change an answer; the quote then needs recalculating. Answers entered by staff are not the customer’s own declarations.</p>'+
  '<p class="r2-state r2-state--'+st.tone+'" role="status" aria-live="polite"><span class="r2-state-dot" aria-hidden="true"></span>'+esc(st.label)+'</p>'+
  sectionsHtml(j,steps)+declarationsHtml(j)+flagsHtml(j)+billingToggle(j)+
  (j.quotePending?'<p class="v12-muted" role="status"><span class="r2-spin" aria-hidden="true"></span> Calculating the quote…</p>':'')+
  (j.quoteError?'<p class="v12-warning" role="alert">'+esc(j.quoteError)+'</p>':'')+
  quoteBlock(j)+paymentBlock(j,fp)+
  '<p><button type="button" class="button secondary" data-action="journey-refresh-payment" '+(j.paymentStatusBusy?'disabled':'')+'>Refresh CRM payment status</button></p>'+nextLinks(j)+
  (j.paymentCrm?'<dl class="v12-review">'+[['Payment status',j.paymentCrm.Payment_Status],['Application status',j.paymentCrm.Application_Status||j.paymentCrm.Application_Stage],['Policy status',j.paymentCrm.Policy_Status],['CRM stage',j.paymentCrm.Stage],['Checked at',j.paymentCrm.checkedAt]].map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v??'Not recorded')+'</dd></div>').join('')+'</dl>':'');
}
function sectionsHtml(j,steps){
 const R=window.BGR2Review;
 return '<div class="r2-sections">'+R.reviewSections(steps,j.answers,show).map(s=>'<section class="r2-sec"><header><h4>'+esc(s.title)+'</h4><button type="button" class="r2-edit" data-action="journey-jump" data-step="'+s.step+'" aria-label="Edit '+esc(s.title)+'">Edit</button></header><dl>'+s.rows.map(r=>'<div><dt>'+esc(r.label)+'</dt><dd>'+esc(r.value)+'</dd></div>').join('')+'</dl></section>').join('')+'</div>';
}
function render(j){
 if(!j?.kind||j.step<0)return '';
 if(needsMaterials(j)&&!materialSource.loaded&&!materialSource.loading&&!materialSource.error&&window.ZOHO?.CRM)setTimeout(()=>loadMaterials(window.ZOHO.CRM,()=>{try{window.BGR2Host&&window.BGR2Host.render();}catch(_){/* cosmetic */}}),0);
 const steps=config(j.kind,j.answers).filter(s=>show(s,j.answers));
 const idx=Math.min(j.step,steps.length),step=steps[idx],review=idx===steps.length;
 const names=['Customer',...steps.map(s=>s.title),'Review / Payment'];
 const crumb='<div class="v12-stepper">'+names.map((n,i)=>i<idx+1&&i>0?'<button type="button" class="r2-step done" data-action="journey-jump" data-step="'+(i-1)+'" title="Go back to this step">'+(i+1)+'. '+esc(n)+'</button>':'<span class="r2-step '+(i===idx+1?'current':i<idx+1?'done':'todo')+'"'+(i===idx+1?' aria-current="step"':'')+'>'+(i+1)+'. '+esc(n)+'</span>').join('')+'</div><div class="r2-progress" role="progressbar" aria-valuemin="0" aria-valuemax="'+names.length+'" aria-valuenow="'+(idx+1)+'"><span style="width:'+Math.round(((idx+1)/names.length)*100)+'%"></span></div>';
 const ctx='<div class="v12-customer-context"><strong>'+esc([j.contact?.First_Name,j.contact?.Last_Name].filter(Boolean).join(' ')||j.contact?.Full_Name||'Selected CRM Contact')+'</strong><span>'+esc(j.contact?.Email||'No email recorded')+'</span><span>CRM Contact ID: '+esc(j.contact?.id||'')+'</span></div>';
 let body='';
 if(review){
   body=reviewHtml(j,steps);
 }else{
   const errors=j.v12Errors||{};
   const intro=typeof step.intro==='function'?step.intro(j.answers):step.intro;
   body='<span class="process-kicker">STEP '+(idx+1)+' OF '+steps.length+'</span><h3>'+esc(step.title)+'</h3><p class="v12-muted">'+esc(step.description||'')+'</p>'+introText(intro)+
      (j.kind==='accreditation'&&step.id==='centre'?'<button type="button" class="button secondary" data-v12-copy="centre">Copy applicant contact details to training centre</button>':'')+
     '<div class="v12-form-grid">'+(step.fields||[]).map(f=>fieldHtml(f,j.answers,errors)).join('')+'</div>'+
     (step.demands?'<p class="v12-warning">Staff must obtain and record the customer’s actual confirmation of the demands-and-needs information.</p>':'');
 }
 return '<section class="v12-journey"><header><span class="process-kicker">STAFF-ASSISTED APPLICATION</span><h2>'+esc(j.kind[0].toUpperCase()+j.kind.slice(1))+'</h2></header>'+
   '<p class="v12-muted">Take this application with the customer. It is saved to CRM as a draft, and the customer can continue it in the Portal.</p>' +
  (window.BGR2Review&&window.BGR2Review.referralOf(j.liveQuote?.quote)?'<div class="r2-referral-banner" role="status"><span aria-hidden="true">&#9650;</span> <strong>Referred:</strong> '+esc(window.BGR2Review.referralOf(j.liveQuote.quote).replace(/^Referred: /,''))+'. The quote continues. The payment link is locked until a manager clears it.</div>':'')+ctx+crumb+
  (j.kind==='membership'&&j.step>=0&&Array.isArray(j.membershipChoices)&&j.membershipChoices.length?'<section class="v12-journey-tools"><strong>Existing membership</strong><p class="v12-muted">If this customer already has a membership, choose it to see what can be renewed or upgraded.</p>'+membershipPicker(j)+(j.optionsError?'<p role="alert" class="v12-warning">'+esc(j.optionsError)+'</p>':'')+(j.membershipOptions?'<div class="v12-quote-output">'+readable(j.membershipOptions)+'</div>':'')+'</section>':'')+
  '<div class="staff-journey-grid"><div class="staff-journey-primary"><div class="v12-journey-body">'+body+'</div></div>'+pricingAside(j,review)+'</div>'+
  (j.draftsMessage?'<p role="status" class="v12-muted">'+esc(j.draftsMessage)+'</p>':'')+(j.accreditationSubmitted?nextLinks(j):'')+
  (j.draftsError?'<p role="alert" class="v12-warning">'+esc(j.draftsError)+'</p>':'')+
  draftList(j)+
  (j.formError?'<div class="v12-form-error" role="alert">'+esc(j.formError)+'</div>':'')+
  (review&&j.kind==='membership'?(window.BGStaffAddons?.journeyPanel('membership')||''):'')+
  '<footer class="journey-footer"><button class="button secondary" type="button" data-action="journey-back">Back</button>'+
   (!review?'<button class="button primary" type="button" data-action="journey-next">Continue</button>':(j.kind!=='accreditation'||j.accreditationSubmitted?'<button class="button r2-btn-calc'+(window.BGR2Review&&window.BGR2Review.quoteState(j,fingerprintOf(j)).id==='out-of-date'?' is-stale':'')+'" type="button" data-action="journey-quote" '+(j.quotePending?'disabled':'')+'>'+(j.quotePending?'<span class="r2-spin" aria-hidden="true"></span> Calculating…':(j.liveQuote?'Recalculate quote':'Calculate quote'))+'</button>':'<button class="button r2-btn-calc" type="button" disabled title="Save and submit the Accreditation application first">Calculate quote</button>'))+
   '<button class="button secondary" type="button" data-action="journey-save" '+(j.draftsBusy?'disabled':'')+'>Save to CRM</button><button class="button secondary" type="button" data-action="journey-drafts">Resume draft</button>'+
   '<button class="linklike" type="button" data-action="journey-reset">Start again</button></footer></section>';
}
function invalidateQuote(j){
 if(!j)return;
 j.liveQuote=null;j.lastQuoteInputs=null;j.paymentLink='';j.paid=false;j.payPollCancel=true;j.paymentAlreadyPaid=false;j.customerAccepted=false;j.paymentError='';
}
function setField(j,el){
 const k=el.dataset.v12Field;if(!k)return false;
 const f=config(j.kind,j.answers).flatMap(s=>s.fields||[]).find(x=>x.name===k);
 if(!f)return false;
 if(f.type==='checkbox')j.answers[k]=Boolean(el.checked);
 else if(f.type==='multi'||f.type==='courses'){
  const a=Array.isArray(j.answers[k])?[...j.answers[k]]:[];
  j.answers[k]=el.checked?[...new Set([...a,el.value])]:a.filter(x=>x!==el.value);
 }else j.answers[k]=el.value;
 if(j.kind==='membership'){
  if(k==='working')j.answers.insWorking=workingOf(j.answers);
  if(k==='country'&&!isUk(el.value)){j.answers.insuranceRequired='';j.answers.working=[];j.answers.insWorking=[];j.answers.billing='annual';}
  if(k==='insuranceRequired'&&el.value!=='yes'){j.answers.working=[];j.answers.insWorking=[];}
 }
 invalidateQuote(j);
 j.v12Errors=j.v12Errors||{};
 const lim=S2()?S2().limitIssue(f,el.value):'';
 if(lim&&!(k==='insWageRollOver125k'))j.v12Errors[k]=lim;else delete j.v12Errors[k];
 if(k==='insWallMaterial'){j.answers.insWallInsulation='';}
 if(k==='insRoofMaterial'){j.answers.insRoofInsulation='';}
 j.formError=lim||'';
 return true;
}
function input(j,el){
 if(!j||j.step<0)return false;
 if(el.dataset?.v12AddrField){
  const name=el.dataset.v12AddrField,i=Number(el.dataset.v12AddrIndex)||0,key=el.dataset.v12AddrKey;
  if(!['insEquipmentAddress','insExtraSalons'].includes(name)||!['l1','l2','town','county','postcode'].includes(key)||i<0||i>2)return false;
  if(name==='insEquipmentAddress')j.answers[name]={...(j.answers[name]||{}),[key]:el.value};
  else{const a=Array.isArray(j.answers[name])?[...j.answers[name]]:[];while(a.length<=i)a.push({});a[i]={...a[i],[key]:el.value};j.answers[name]=a;}
  invalidateQuote(j);j.formError='';delete j.v12Errors?.[name];return true;
 }
 if(el.dataset?.v12Field)return setField(j,el);
 if(el.dataset?.v12Row){
  const name=el.dataset.v12Row,index=Number(el.dataset.v12Index),key=el.dataset.v12Key;
  if(!Number.isInteger(index)||index<0||index>20||!['firstName','lastName','surname','email','type'].includes(key))return false;
  const a=Array.isArray(j.answers[name])?[...j.answers[name]]:[];
  while(a.length<=index)a.push({});
  a[index]={...a[index],[key]:el.value};j.answers[name]=a;invalidateQuote(j);j.formError='';return true;
 }
 return false;
}
async function addrRun(j,el,rerender){
 const ad=window.__bgAddr=window.__bgAddr||{};
 const mode=el.dataset.v12Addr;
 const call=window.BGStaffApi&&window.BGStaffApi.call;
 const unavailable='Address lookup is not available yet. Type the address in the fields below.';
 try{
  if(typeof call!=='function')throw Error(unavailable);
  ad.busy=true;ad.error='';rerender();
  if(mode==='find'){
   const text=String(document.querySelector('[data-v12-addr-text]')?.value||'').trim();ad.text=text;
   if(text.length<3)throw Error('Enter at least 3 characters to search.');
   const r=await call('address_find',{text});ad.items=Array.isArray(r?.items)?r.items:[];
   if(!ad.items.length)ad.error='No addresses found. Type the address in the fields below.';
  }else if(mode==='pick'){
   const id=el.dataset.id,type=el.dataset.type;
   if(type&&type!=='Address'){const r=await call('address_find',{text:ad.text||'',container:id});ad.items=Array.isArray(r?.items)?r.items:[];}
   else{const r=await call('address_retrieve',{id});const x=r?.address;
     if(!x)throw Error('That address could not be loaded. Type it in the fields below.');
     j.answers.address1=x.addressLine1||'';j.answers.address2=x.addressLine2||'';j.answers.address3=x.addressLine3||'';j.answers.town=x.town||'';j.answers.county=x.county||'';j.answers.postcode=x.postcode||'';
     ad.items=[];ad.text='';invalidateQuote(j);}
  }
 }catch(e){ad.error=/unknown action|not available|unavailable/i.test(String(e?.message))?unavailable:String(e?.message||e);}
 finally{ad.busy=false;rerender();}
}
function click(j,el){
 if(!j||j.step<0)return false;
 if(el.dataset?.v12Bill){const v=el.dataset.v12Bill==='monthly'?'monthly':'annual';j.answers.billing=v;invalidateQuote(j);return true;}
 if(el.dataset?.v12Addr){addrRun(j,el,()=>{try{window.BGR2Host&&window.BGR2Host.render();}catch(_){/* cosmetic */}});return true;}
 if(el.dataset?.v12Copy==='centre'&&j.kind==='accreditation'){
   for(const [from,to]of Object.entries(COPY_HOME_MAP))if(nonblank(j.answers[from]))j.answers[to]=j.answers[from];
   invalidateQuote(j);return true;
 }
 const add=el.dataset?.v12Add,remove=el.dataset?.v12Remove;
 const name=add||remove;if(!['insNamedPeople','tutors'].includes(name))return false;
 const a=Array.isArray(j.answers[name])?[...j.answers[name]]:[];
 if(add&&name==='insNamedPeople'&&S2()){
  const can=S2().addPerson(a.length);
  if(!can.ok){j.formError=can.reason;return true;}
  const push=()=>{const b=Array.isArray(j.answers[name])?[...j.answers[name]]:[];b.push({type:'employee',firstName:'',lastName:''});j.answers[name]=b;invalidateQuote(j);try{window.BGR2Host&&window.BGR2Host.render();}catch(_){/* cosmetic */}};
  // From the fifth person a pop-up asks every time, and the person is added only once it is acknowledged.
  if(can.needsPopup&&window.BGR2Host&&window.BGR2Host.confirm){window.BGR2Host.confirm({title:'Approval needed',body:S2().APPROVAL_TEXT+'.',yes:'I have the approval',no:'Cancel'}).then(ok=>{if(ok)push();});return true;}
  push();return true;
 }
 if(add&&a.length<(name==='insNamedPeople'?4:20))a.push(name==='insNamedPeople'?{type:'employee',firstName:'',lastName:''}:{firstName:'',surname:'',email:''});
 if(remove){const i=Number(el.dataset.v12Index);if(Number.isInteger(i)&&i>=0&&i<a.length)a.splice(i,1);}
 j.answers[name]=a;invalidateQuote(j);return true;
}
const yesLike=v=>v===true||v==='yes';
function advance(j,delta){
 const steps=config(j.kind,j.answers).filter(s=>show(s,j.answers));
 if(delta<0){j.step=Math.max(-1,j.step-1);j.v12Errors={};j.formError='';return true;}
 const section=steps[j.step];if(!section)return false;
 const fields=resolveFields((section.fields||[]).filter(f=>show(f,j.answers)),j.answers);
 const errors=validatePortal(fields.filter(f=>f.type!=='courses'),j.answers);
 if(fields.some(f=>f.type==='courses'&&f.required)&&(!courseSource.loaded||courseSource.error||courseSource.incomplete))errors.courseIds='A complete, authorised GTi course catalogue is required before continuing.';
 const stops=j.kind!=='accreditation'?(S2()?S2().staffStops(stopMessages,j.answers):stopMessages(j.answers)):[];
 if(S2()&&j.kind!=='accreditation'){
  const S=S2(),a2=j.answers;
  const problems=[];
  if(S.constructionAsked(a2)&&(section.fields||[]).some(f=>f.name==='insWallMaterial')){
   if(!a2.insWallMaterial)errors.insWallMaterial='Choose the wall material.';
   if(!a2.insRoofMaterial)errors.insRoofMaterial='Choose the roof material.';
  }
  if((section.fields||[]).some(f=>f.name==='insExtraStaffApproval')){const m=S.approvalIssue(a2);if(m){if(!yesLike(a2.insExtraStaffApproval))errors.insExtraStaffApproval=m;else errors.insApprovalReference=m;}}
  if((section.fields||[]).some(f=>f.name==='insExtraSalons'||f.name==='insEquipmentAddress')){for(const m of S.addressIssues(a2))problems.push(m);if(problems.length)errors[(section.fields||[]).find(f=>f.name==='insExtraSalons'||f.name==='insEquipmentAddress').name]=problems[0];}
 }
 if(stops.length&&j.kind!=='membership' || stops.length&&requestedInsurance(j.answers))j.formError=stops[0];
 if(Object.keys(errors).length){j.v12Errors=errors;const names=fields.filter(f=>errors[f.name]).map(f=>String(f.label||f.name).replace(/\s*\*$/,'')).slice(0,4);j.formError=j.formError||('Please complete: '+names.join(', ')+(Object.keys(errors).length>names.length?' and more':'')+'. The fields are highlighted.');return false;}
 if(stops.length&&(j.kind!=='membership'||requestedInsurance(j.answers)))return false;
 j.v12Errors={};j.formError='';j.step=Math.min(steps.length,j.step+1);return true;
}
const CONSENT_KEYS=['accepted','termsAccepted','insInformationAccurate','insEthicsAccepted','insDemandsNeedsAccepted','insNonAdvisedAccepted'];
function draftAnswers(j){
 const a={...(j.answers||{})};
 for(const key of CONSENT_KEYS)delete a[key];
 if(j.kind==='accreditation')return a;
 const iv={...a};for(const key of CONSENT_KEYS)delete iv[key];
 if(j.kind==='insurance')return {insurance:{iv,country:a.country||'',start:a.start||''}};
 const addons={};
 for(const key of ['bundle','certificate','badge','sticker']){const n=Number(a['addon_'+key]||0);if(Number.isInteger(n)&&n>0)addons[key]=n;}
 const c={country:a.country||'',insuranceRequired:a.insuranceRequired||'',working:workingOf(a),interests:a.interests||[],branch:branchOf(a),branches:a.branches||[],billing:isUk(a.country)?(a.billing||'annual'):'annual',addons,start:a.start||'',previousId:a.previousId||'',changeType:a.changeType||'',...(a.code?{code:a.code}:{})};
 const d={firstName:a.firstName||'',lastName:a.lastName||'',email:a.email||'',tradingName:a.tradingName||'',mobile:a.mobile||'',address1:a.address1||'',address2:a.address2||'',town:a.town||'',county:a.county||'',postcode:a.postcode||'',country:a.country||''};
 return {membership:{c,d},...(requestedInsurance(a)?{insurance:{iv:{...iv,insWorking:workingOf(a)},country:a.country||''}}:{})};
}
function restoreAnswers(d){
 const a=d?.answers||{};
 if(d.service==='accreditation')return {...a};
 if(d.service==='insurance'&&a.insurance?.iv)return {...a.insurance.iv,country:a.insurance.country||'',start:a.insurance.start||''};
 if(a.membership?.c||a.membership?.f){
   const f=a.membership.c||a.membership.f,d=a.membership.d||{},ins=a.insurance;
   const answer=f.answers||f;const legacyWorking=Array.isArray(ins?.iv?.insWorking)&&ins.iv.insWorking.length===1?ins.iv.insWorking[0]:'';
   return {...d,...(ins?.iv||{}),interests:f.interests||[],branch:f.branch,branches:f.branches,billing:f.billing,start:f.start,previousId:f.previousId||'',changeType:f.changeType||'',code:f.code||'',country:answer.country||ins?.country||d.country||'',insuranceRequired:answer.insuranceRequired||(ins?'yes':'no'),working:Array.isArray(answer.working)?answer.working:answer.working?[answer.working]:(ins?.iv?.insWorking?.length?ins.iv.insWorking:legacyWorking?[legacyWorking]:[]),insWorking:Array.isArray(answer.working)?answer.working:answer.working?[answer.working]:(legacyWorking?[legacyWorking]:[]),...Object.fromEntries(Object.entries(f.addons||{}).map(([k,v])=>['addon_'+k,v]))};
 }
 return {...a};
}
function apiRequest(j){
 const a=j?.answers||{},kind=j?.kind;
 if(!j?.contact?.id)throw Error('Select a CRM customer first.');
 const addons={};
 for(const x of ['bundle','certificate','badge','sticker']){
  const quantity=Number(a['addon_'+x]||0);
  if(Number.isInteger(quantity)&&quantity>0)addons[x]=quantity;
 }
 const base={contactId:String(j.contact.id),service:kind,branch:branchOf(a),interests:Array.isArray(a.interests)?a.interests.join(','):'',
   branches:Array.isArray(a.branches)?a.branches.join(','):(a.branches||''),
   billing:kind==='membership'&&!isUk(a.country)?'annual':String(a.billing||'annual'),
   addons,start:String(a.start||''),firstName:String(a.firstName||j.contact.First_Name||''),
   lastName:String(a.lastName||j.contact.Last_Name||''),country:String(a.country||''),
   businessName:String(a.tradingName||a.businessName||''),address1:String(a.address1||''),
   address2:String(a.address2||''),town:String(a.town||''),county:String(a.county||''),
   postcode:String(a.postcode||''),code:String(a.code||''),previousId:String(a.previousId||''),
   changeType:String(a.changeType||''),centreId:String(a.centreId||''),
   recordId:kind==='accreditation'?String(j.accreditationRecordId||''):String(a.recordId||'')};
 if(kind==='membership'){
   if(!a.country)throw Error('Choose where the customer is based.');
   if(isUk(a.country)&&!['yes','no'].includes(a.insuranceRequired))throw Error('Confirm whether insurance is required.');
   if(requestedInsurance(a)&&!workingOf(a).length)throw Error('Choose at least one way of working.');
   base.answers={country:a.country};
   if(isUk(a.country)){
     base.answers.insuranceRequired=a.insuranceRequired;
     if(requestedInsurance(a))base.answers.working=workingOf(a);
   }
   delete base.level;
   if(requestedInsurance(a))base.insurance={...insuranceRequest({...a,insWorking:workingOf(a)}),...(S2()?S2().staffRequestFields({...a,insWorking:workingOf(a)}):{})};
 }else if(kind==='insurance'){
   base.insurance={...insuranceRequest(a),...(S2()?S2().staffRequestFields(a):{})};
 }
 return base;
}
window.BGJourney12={materialSource,loadMaterials,TREATMENT_OPTIONS,apiRequest,draftAnswers,restoreAnswers,config,prefill,render,advance,input,click,loadCourses,courseSource,INSURANCE_STEPS,accreditationSteps};

'use strict';
// Round 2, phase G: the rest of W8 (columns, sorting, counts, saved filter), the W2 highlight, and the external-link marks.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const L=require('../app/r2-lists.js');
const Shell=require('../app/r2-shell.js');
const APP=path.resolve(__dirname,'../app');

function crm(){
 const w={BGR2Lists:L};
 vm.runInNewContext(fs.readFileSync(path.join(APP,'v12-crm.js'),'utf8'),{window:w,console,Intl,Date,Map,Set,Promise,Math,Number,String,Array,Object,JSON,RegExp,Error,isNaN});
 return w.BGCRM12;
}
const EXT=[
 {id:'e1',Cover_Type:'MedMal',Cover_Code:'MEDMAL',Sum_Insured:'',Premium_Net:32.5,IPT_Amount:3.9,Gross_Amount:36.4,Status:'Active',Policy:{id:'p'}},
 {id:'e2',Cover_Type:'Equipment',Cover_Code:'BUSINESS_EQUIPMENT',Sum_Insured:5000,Premium_Net:65,IPT_Amount:7.8,Gross_Amount:72.8,Status:'Active',Policy:{id:'p'}},
 {id:'e3',Cover_Type:'Named Person',Cover_Code:'NAMED_EMPLOYEES',Sum_Insured:'',Premium_Net:9.5,IPT_Amount:1.14,Gross_Amount:10.64,Status:'Draft',Policy:{id:'p'}},
];

test('a related list shows its key fields, not whatever the CRM returned first',()=>{
 const html=crm().tableRows('Insurance_Extension',EXT);
 for(const label of ['Cover Type','Cover Code','Sum Insured','Premium Net','IPT Amount','Gross Amount'])assert.match(html,new RegExp(label),label);
 assert.ok(html.indexOf('Cover Type')<html.indexOf('Gross Amount'),'in the order the Guild reads them');
 assert.doesNotMatch(html,/Policy<\/button>/,'the lookup back to the policy is not a column');
 for(const m of ['Insured_People','Insured_Premises','Risk_Screenings','Membership_Extension','TC_Course_Offering'])assert.ok(L.RELATED_COLUMNS[m].length>=2,m);
});

test('headings sort the loaded rows: ascending, descending, then the CRM order; blanks last; numbers as numbers',()=>{
 const rows=EXT.map(r=>({...r}));
 assert.deepEqual(L.sortRows(rows,'Gross_Amount','asc').map(r=>r.id),['e3','e1','e2']);
 assert.deepEqual(L.sortRows(rows,'Gross_Amount','desc').map(r=>r.id),['e2','e1','e3']);
 assert.deepEqual(L.sortRows(rows,'Sum_Insured','asc').map(r=>r.id),['e2','e1','e3'],'blank last, original order kept among blanks');
 assert.deepEqual(L.sortRows(rows,'Sum_Insured','desc').map(r=>r.id),['e2','e1','e3'],'blank is last either way');
 assert.deepEqual(L.sortRows([{a:'10'},{a:'9'},{a:'100'}],'a','asc').map(r=>r.a),['9','10','100'],'9 before 10, not after');
 assert.deepEqual(L.sortRows([{a:{name:'Bob'}},{a:{name:'alice'}}],'a','asc').map(r=>r.a.name),['alice','Bob'],'a lookup sorts by its name, ignoring case');
 assert.deepEqual(L.sortRows([{d:'2026-12-02T10:00'},{d:'2026-01-05'}],'d','asc').map(r=>r.d),['2026-01-05','2026-12-02T10:00']);
 assert.equal(L.nextSort(null,'A').dir,'asc');
 assert.equal(L.nextSort({col:'A',dir:'asc'},'A').dir,'desc');
 assert.equal(L.nextSort({col:'A',dir:'desc'},'A'),null,'third press clears it');
 assert.equal(L.nextSort({col:'A',dir:'asc'},'B').col,'B');
 const html=crm().tableRows('Insurance_Extension',EXT);
 assert.match(html,/data-r2-sort="Premium_Net"/);
 assert.match(html,/data-r2-entity="Insurance_Extension"/);
});

test('counts say what is known: "3 records", or "50 on page 2. More may exist."',()=>{
 assert.equal(L.pageCountText(3,1,false),'3 records');
 assert.equal(L.pageCountText(1,1,false),'1 record');
 assert.equal(L.pageCountText(50,1,true),'50 on page 1. More may exist.');
 assert.equal(L.pageCountText(12,3,false),'12 on page 3. That is the last page.');
 assert.match(fs.readFileSync(path.join(APP,'v12-crm.js'),'utf8'),/BGR2Lists\.pageCountText/);
});

test('the saved filter is remembered per list, survives blocked storage, and ignores junk',()=>{
 const m={};const store={getItem:k=>(k in m?m[k]:null),setItem:(k,v)=>void(m[k]=v)};
 assert.equal(L.savedFilter(store,'insurance','all'),'all');
 L.saveFilter(store,'insurance','attention');
 assert.equal(L.savedFilter(store,'insurance','all'),'attention');
 assert.equal(L.savedFilter(store,'membership','all'),'all','per list');
 L.saveFilter(store,'membership','<script>');assert.equal(L.savedFilter(store,'membership','all'),'all','only the two known values');
 const blocked={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}};
 assert.equal(L.savedFilter(blocked,'x','all'),'all');L.saveFilter(blocked,'x','attention');
 assert.equal(L.savedFilter(null,'x','attention'),'attention');
 const w=fs.readFileSync(path.join(APP,'widget.js'),'utf8');
 assert.match(w,/const safeStore=\(\)=>\{try\{return window\.localStorage;\}catch/,'the storage getter itself can throw in a blocked frame');
 assert.match(w,/saveFilter\(safeStore\(\),state\.browseKind/);
 assert.equal((w.match(/savedFilter\(safeStore\(\)/g)||[]).length,2);
 assert.doesNotMatch(w,/BGR2Lists\.(saved|save)Filter\(window\.localStorage/);
 assert.match(w,/state\.browseFilter='attention';state\.browseSearch='';state\.view='queue'/,'the Applications queue still opens on Requires attention');
});

test('actions that open CRM in a browser tab carry an external-link mark, once',()=>{
 const mk=a=>{const el={dataset:{action:a},html:'',attrs:{},insertAdjacentHTML(_,h){this.html+=h;},setAttribute(k,v){this.attrs[k]=v;}};return el;};
 const els=['open','email','crm-actions','docs-open','edit'].map(mk);
 const root={querySelectorAll:()=>els};
 assert.equal(Shell.markExternal(root),5);
 for(const e of els){assert.match(e.html,/r2-ext/);assert.match(e.attrs.title,/Opens CRM in a new browser tab/);}
 assert.equal(Shell.markExternal(root),0,'not added twice');
 for(const a of ['open','email','crm-actions','docs-open','edit'])assert.ok(Shell.EXTERNAL_SELECTOR.includes('data-action="'+a+'"'),a);
 assert.ok(!Shell.EXTERNAL_SELECTOR.includes('"note"')&&!Shell.EXTERNAL_SELECTOR.includes('"task"'),'in-workspace actions are not marked');
 assert.equal(Shell.markExternal(null),0);
});

test('the navigator highlight and the sticky columns are styled, and narrow frames fall back',()=>{
 const css=fs.readFileSync(path.join(APP,'r2-shell.css'),'utf8');
 assert.match(css,/\.v12-side-link\.active\{background:var\(--r2-pink-soft\)!important/,'beats the older rules that set the active link twice');
 assert.match(css,/\.v12-table th:first-child,\.v12-table td:first-child\{position:sticky;left:0/);
 assert.match(css,/th\.v12-action-cell,\.v12-table td\.v12-action-cell\{position:sticky;right:0/);
 assert.match(css,/@media \(max-width:800px\)\{\.v12-table th:first-child/);
});

test('W8 22 and 24: no text under 12 pixels, and quantity boxes are short',()=>{
 for(const f of fs.readdirSync(APP).filter(n=>n.endsWith('.css')))assert.doesNotMatch(fs.readFileSync(path.join(APP,f),'utf8'),/font-size:\s*(9|10|11)(\.\d+)?px/,f);
 assert.match(fs.readFileSync(path.join(APP,'r2-forms.css'),'utf8'),/input\[type=number\][^{]*\{width:96px/);
});

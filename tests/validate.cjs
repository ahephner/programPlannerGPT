// From the project root: npm install --no-save --ignore-scripts @lwc/compiler@8.28.2
// Then: node tests/validate.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {transformSync}=require('@lwc/compiler');
const root=path.resolve('force-app/main/default/lwc'),compiled={};let count=0;
for(const name of fs.readdirSync(root)) {
 for(const file of fs.readdirSync(path.join(root,name))) {
  if(!/\.(js|html|css)$/.test(file))continue;
  const result=transformSync(fs.readFileSync(path.join(root,name,file),'utf8'),file,{name,namespace:'c',apiVersion:Number(fs.readFileSync(path.join(root,name,name+'.js-meta.xml'),'utf8').match(/<apiVersion>([\d.]+)<\/apiVersion>/)[1])});
  assert.equal((result.warnings||[]).filter(x=>x.level===1||x.level==='error').length,0,`${name}/${file}`);
  compiled[`${name}/${file}`]=result.code;count++;
 }
}
console.log(`PASS ${count} LWC source files compile with @lwc/compiler 8.28.2`);
let changeModel, ornamentalModel;
class Element {constructor(){this.events=[];this.template={querySelector:()=>null}}dispatchEvent(event){this.events.push(event);return true}}
class Event {constructor(type,options={}){this.type=type;Object.assign(this,options)}}
function load(name,mocks={},runtime={}) {
 const modules=new Proxy({
  lwc:{LightningElement:Element,registerDecorators:ctor=>ctor,registerComponent:ctor=>ctor},
  'lightning/platformShowToastEvent':{ShowToastEvent:class extends Event {constructor(options){super('toast',options)}}},
  'lightning/navigation':{NavigationMixin:base=>base},
  'c/programPlannerChanges':changeModel,
  'c/ornamentalMath':ornamentalModel,
  'c/programPlannerModel':{errorMessage:e=>e?.body?.message||e.message||'Error'},
  'c/programBuilderHelper':{roundNum:(n,d)=>Number(Number(n).toFixed(d)),merge:(lines,prices)=>lines.map(line=>({...prices.find(p=>p.Product2Id===line.Product__c),...line}))},
  ...mocks
 },{get:(target,key)=>target[key]||{default:()=>undefined}});
 let code=compiled[`${name}/${name}.js`];
 code=code.replace(/^import (.+?) from ['"](.+?)['"];?[ \t]*(?:\/\/[^\n]*)?$/gm,(_,binding,spec)=>binding.startsWith('{')?`const ${binding.replace(/\bas\b/g,':')} = modules[${JSON.stringify(spec)}];`:`const ${binding} = modules[${JSON.stringify(spec)}].default;`);
 code=code.replace(/export default ([^;]+);?\s*$/,'return $1;');
 return vm.runInNewContext(`(function(){${code}\n})()`,{modules,console:{log(){},error(){}},CustomEvent:Event,setTimeout,clearTimeout,window:{clearTimeout,innerHeight:900,addEventListener(){},removeEventListener(){}},...runtime});
}
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const successes=e=>e.events.filter(x=>x.type==='toast'&&x.variant==='success');
function fixture(Editor){const e=new Editor();Object.assign(e,{appName:'Test',appDate:'2026-11-05',appId:'a',areaId:'area',prodlist:[{Product__c:'p'}],productIds:['p'],previousAppId:'parent',dirty:true});return e}
async function main(){
 changeModel=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(root,'programPlannerChanges/programPlannerChanges.js'))).toString('base64'));
 ornamentalModel=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(root,'ornamentalMath/ornamentalMath.js'))).toString('base64'));

 const source=fs.readFileSync(path.join(root,'programPlannerModel/programPlannerModel.js'),'utf8');
 const {visibleApplications,productOptions}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const apps=[{Id:'a1',Area__c:'r1'},{Id:'a2',Area__c:'r2'},{Id:'a3',Area__c:'r1'}];
 const links=[{Product__c:'p1',Application__c:'a1',Product__r:{Name:'Same',ProductCode:'A'}},{Product__c:'p1',Application__c:'a2',Product__r:{Name:'Same',ProductCode:'A'}},{Product__c:'p2',Application__c:'a3',Product__r:{Name:'Same',ProductCode:'B'}}];
 assert.deepEqual(visibleApplications(apps,links,'r1','p1').map(x=>x.Id),['a1']);
 assert.deepEqual(visibleApplications(apps,links,'All','p1').map(x=>x.Id),['a1','a2']);
 assert.deepEqual(visibleApplications(apps,links,'r1','All').map(x=>x.Id),['a1','a3']);
 assert.deepEqual(visibleApplications(apps,links,'All','p2').map(x=>x.Id),['a3']);
 assert.equal(visibleApplications(apps,links,'All','All').length,3);assert.equal(visibleApplications(apps,links,'r2','p2').length,0);
 assert.equal(productOptions(links).length,3);assert.equal(apps.length,3);assert.equal(links.length,3);
 console.log('PASS combined filters, clearing filters, no-match states, duplicate product names and immutable data');
 const mathSource=fs.readFileSync(path.resolve('tests/fixtures/programBuilderHelper.js'),'utf8');const baselineMath=await import('data:text/javascript;base64,'+Buffer.from(mathSource).toString('base64'));
 const liquidUnits=baselineMath.unitsRequired('OZ/Acre',45,10*43560,128,100);assert.equal(liquidUnits,3.52);assert.equal(Number((liquidUnits*79.11).toFixed(2)),278.47);
 const dryUnits=baselineMath.unitsRequired('LB/Acre',200,40*43560,50,100);assert.equal(dryUnits,160);assert.equal(Number((dryUnits*26.89).toFixed(2)),4302.40);
 console.log('PASS uploaded calculation baseline reproduces the user-verified liquid and dry examples');


 for(const compact of [false,true]) for(const name of ['updateRatePrice','updateOrnamentalRatePrice']) {
   const DirtyEditor=load(name,{'c/programBuilderHelper':baselineMath});const state=new DirtyEditor();state.compact=compact;state.inline=true;state.loaded=true;state.volumeLoaded=true;
   Object.assign(state,{appName:'Original',appDate:'2026-11-12',areaId:'area',oppNote:null,isDropShip:false,tankSize:null,spraySize:null,sprayMeasure:null,sprayVolume:45});
   state.prodlist=[{Id:'line',Product__c:'p',Product_Code__c:'P',Product_Name__c:'Example',Product_Size__c:16,Product_Type__c:'Dry',type:'Dry',Unit_Area__c:'OZ/100 Gal',Rate2__c:8,Units_Required__c:.23,Unit_Price__c:120.82,Margin__c:30,Total_Price__c:27.79,N__c:0,P__c:0,K__c:0}];
   state.captureCleanState();assert.equal(state.hasUnsavedChanges,false);
   state.dirty=true;state.prodlist[0].showNote=true;state.prodlist[0].goodPrice=false;state.showProdInfo=true;state.productName='Example';state.addMore=true;state.toggleDetails();assert.equal(state.hasUnsavedChanges,false);
   state.newAppName({detail:{value:'Changed'}});assert.equal(state.hasUnsavedChanges,true);state.newAppName({detail:{value:'Original'}});assert.equal(state.hasUnsavedChanges,false);
   state.oppNote='A note';assert.equal(state.hasUnsavedChanges,true);state.oppNote='';assert.equal(state.hasUnsavedChanges,false);
   state.prodlist[0].Rate2__c='8.000';assert.equal(state.hasUnsavedChanges,false);state.prodlist[0].Rate2__c=9;assert.equal(state.hasUnsavedChanges,true);state.prodlist[0].Rate2__c=8;
   state.prodlist.push({...state.prodlist[0],Id:'new-line',Product__c:'new'});assert.equal(state.hasUnsavedChanges,true);state.prodlist.pop();assert.equal(state.hasUnsavedChanges,false);
   if(name==='updateRatePrice') {
      state.tankSize=100;assert.equal(state.hasUnsavedChanges,true);state.tankSize=null;
      state.scheduleCalculation(()=>{state.prodlist[0].Rate2__c=9},'rate:line');assert.equal(state.hasUnsavedChanges,true);state.flushCalculation();assert.equal(state.hasUnsavedChanges,true);
   } else {
      state.sprayVolume=90;assert.equal(state.hasUnsavedChanges,true);state.sprayVolume=45;
      state.editVolume({detail:{value:90}});assert.equal(state.hasUnsavedChanges,true);state.flushNumbers();assert.equal(state.hasUnsavedChanges,true);
   }
   state.captureCleanState();assert.equal(state.hasUnsavedChanges,false);state.disconnectedCallback();
 }

 const loadedOrnRow={Id:'line',Product__c:'p',Product_Code__c:'P',Product_Size__c:16,Rate2__c:8,Unit_Area__c:'OZ/100 Gal',Unit_Price__c:120.82,Units_Required__c:.23,Total_Price__c:27.79,N__c:0,P__c:0,K__c:0,Product__r:{Product_Type__c:'Dry'},Application__c:'app',Application__r:{Name:'Original',Date__c:'2026-11-12',Note__c:null,Area__c:'area',Area__r:{Pref_U_of_M__c:'100 Gal',Required_Gallons__c:45,Program__r:{Account__c:'account'}}}};
 const InitialOrn=load('updateOrnamentalRatePrice',{'c/programBuilderHelper':baselineMath,'@salesforce/apex/appProduct.appProducts':{default:async()=>[loadedOrnRow]},'@salesforce/apex/appProduct.pricing':{default:async()=>[]},'lightning/uiRecordApi':{getRecord:()=>{},getFieldValue:data=>data.value}});
 for(const wireFirst of [true,false]){
   const initial=new InitialOrn();if(wireFirst)initial.wiredVolume({data:{value:90}});await initial.loadProducts();if(!wireFirst)initial.wiredVolume({data:{value:90}});assert.equal(initial.totalSprayGallons,90);assert.equal(initial.hasUnsavedChanges,false);
   initial.newAppName({detail:{value:'Changed'}});initial.wiredVolume({data:{value:90}});assert.equal(initial.hasUnsavedChanges,true);initial.newAppName({detail:{value:'Original'}});assert.equal(initial.hasUnsavedChanges,false);
 }
 const DirtyWrapper=load('updateTable');const parentState=new DirtyWrapper();parentState.inline=true;parentState.showButton=false;
 for(const ornamental of [false,true]){parentState.ornamental=ornamental;let childDirty=false;parentState.template={querySelector:selector=>{assert.equal(selector,ornamental?'c-update-ornamental-rate-price':'c-update-rate-price');return {get hasUnsavedChanges(){return childDirty}}}};assert.equal(parentState.hasUnsavedChanges,false);childDirty=true;assert.equal(parentState.hasUnsavedChanges,true);}
 console.log('PASS standard/ornamental desktop/mobile view-only state and Add Product browsing remain clean; actual field/product/volume edits and pending input warn; reverting values and save baselines clear the guard; wrapper delegates to the correct child');
 const deletionHelpers={'c/programBuilderHelper':baselineMath,'c/helper':{checkPricing:rows=>rows.every(row=>row.goodPrice)}};
 const deletionRows=()=>[12192,630.60,1335.55,30000,30016.14].map((price,index)=>({Id:'line'+index,Product__c:'product'+index,Product_Code__c:'code'+index,Product_Name__c:'Product '+index,Total_Price__c:price,Unit_Price__c:[3200,220.49,6070.69,30000,30016.14][index],Units_Required__c:[3.81,2.86,.22,1,1][index],N__c:1,P__c:2,K__c:3,goodPrice:true}));
 for(const compact of [false,true]){
   const InsertDelete=load('appRatePrice',deletionHelpers);const ins=new InsertDelete();ins.compact=compact;ins.areaSize=6100000;ins.data=deletionRows();ins.appTotalPrice=74174.29;
   let flushed=false;ins.queueCalculation(()=>{flushed=true;ins.data[4].Total_Price__c=31000;ins.data[4].Unit_Price__c=31000},1000);
   if(compact) ins.removeMobileProduct({currentTarget:{dataset:{id:'product3'}}});else ins.handleOnselect({target:{name:'product3'},detail:{value:'Delete'}});
   assert.equal(flushed,true);ins.removeProd('product4');assert.equal(ins.data.length,3);assert.equal(ins.appTotalPrice,14158.15);assert.equal(ins.insertCostPerM,2.32);assert.equal(ins.appTotalN,3);assert.equal(ins.appTotalP,6);assert.equal(ins.appTotalK,9);
   ins.template={querySelectorAll:()=>[]};ins.pendingCreateCalculation=()=>{ins.data[0].Total_Price__c=12000};ins.save();assert.equal(ins.events.find(event=>event.type==='save').detail[0].length,3);assert.equal(ins.data[0].Total_Price__c,12000);
   for(const row of [...ins.data]) ins.removeProd(row.Product__c);assert.equal(ins.appTotalPrice,0);assert.equal(ins.insertCostPerM,0);assert.equal(ins.appTotalN,0);ins.disconnectedCallback();
   const UpdateDelete=load('updateRatePrice',{...deletionHelpers,'lightning/uiRecordApi':{deleteRecord:async()=>{}}},{confirm:()=>true});const upd=new UpdateDelete();upd.compact=compact;upd.inline=true;upd.areaSizeM=6100000;upd.prodlist=deletionRows();upd.appTotalPrice=74174.29;upd.appTotalN=5;upd.appTotalP=10;upd.appTotalK=15;
   assert.equal(await upd.removeProd('code3'),true);assert.equal(await upd.removeProd('code4'),true);assert.equal(upd.appTotalPrice,14158.15);assert.equal(upd.totalCostPerM,2.32);assert.equal(upd.appTotalN,3);assert.equal(upd.appTotalP,6);assert.equal(upd.appTotalK,9);assert.equal(upd.saving,false);
   for(const row of [...upd.prodlist]) await upd.removeProd(row.Product_Code__c);assert.equal(upd.appTotalPrice,0);assert.equal(upd.totalCostPerM,0);assert.equal(upd.appTotalN,0);upd.disconnectedCallback();
 }
 const deletionGate=deferred();const DeleteFail=load('updateRatePrice',{...deletionHelpers,'lightning/uiRecordApi':{deleteRecord:()=>deletionGate.promise}},{confirm:()=>true});const failure=new DeleteFail();failure.prodlist=deletionRows();failure.areaSizeM=6100000;failure.appTotalPrice=74174.29;const attempted=failure.removeProd('code3');assert.equal(failure.prodlist.length,5);assert.equal(failure.saving,true);deletionGate.reject(Error('Denied'));assert.equal(await attempted,false);assert.equal(failure.prodlist.length,5);assert.equal(failure.appTotalPrice,74174.29);assert.equal(failure.saving,false);
 const CancelDelete=load('updateRatePrice',deletionHelpers,{confirm:()=>false});const cancelled=new CancelDelete();cancelled.prodlist=deletionRows();assert.equal(await cancelled.removeProd('code3'),false);assert.equal(cancelled.prodlist.length,5);
 console.log('PASS desktop/mobile insert and update deletion refresh totals ($14,158.15 / $2.32 per M), replace nutrient sums, clear empty totals, flush pending edits, preserve remaining Save rows, and retain rows/totals on failed or cancelled persisted deletion');

 const a=deferred(),b=deferred(),c=deferred(),calls=[];
 const Editor=load('updateRatePrice',{
  '@salesforce/apex/addApp.updateApplication':{default:()=>{calls.push('header');return a.promise}},
  '@salesforce/apex/addApp.updateProducts':{default:()=>{calls.push('products');return b.promise}},
  '@salesforce/apex/addApp.multiUpdateProd':{default:()=>{calls.push('scope');return c.promise}}
 });
 const e=fixture(Editor);e.scheduleCalculation(()=>calls.push('calculate'),'rate:p');const saving=e.update();
 assert.deepEqual(calls,['calculate','header']);assert.equal(successes(e).length,0);
 a.resolve();await tick();assert.deepEqual(calls,['calculate','header','products']);assert.equal(successes(e).length,0);
 b.resolve();await tick();assert.deepEqual(calls,['calculate','header','products','scope']);assert.equal(successes(e).length,0);
 c.resolve();await saving;assert.equal(successes(e).length,1);assert.equal(e.dirty,false);assert.equal(e.saving,false);assert.equal(e.events.filter(x=>x.type==='update').length,1);
 console.log('PASS pending calculation flushes before save; success and refresh wait for all writes');
 let laterWrite=false;
 const Failing=load('updateRatePrice',{'@salesforce/apex/addApp.updateApplication':{default:async()=>{}},'@salesforce/apex/addApp.updateProducts':{default:async()=>{throw new Error('Rejected')}},'@salesforce/apex/addApp.multiUpdateProd':{default:async()=>{laterWrite=true}}});
 const failed=fixture(Failing);await failed.update();assert.equal(successes(failed).length,0);assert.equal(failed.events.filter(x=>x.variant==='error').length,1);assert.equal(laterWrite,false);assert.equal(failed.dirty,true);assert.equal(failed.loaded,true);
 console.log('PASS failed write retains draft and does not announce success or run later writes');
 const persisted={Id:'saved-line',Product__c:'p',Product_Code__c:'CODE',Unit_Price__c:10,Units_Required__c:1,Total_Price__c:10,Product__r:{Agency_Pricing__c:false,N__c:0,P__c:0,K__c:0},Application__r:{}};
 const savedHeader={Id:'a',Name:'Test',Date__c:'2026-11-05',Area__c:'area',Area__r:{Name:'Greens',Pref_U_of_M__c:'M',Area_Sq_Feet__c:43560,Area_Acres__c:1,Program__r:{Account__c:'customer'}}};
 const writtenIds=[];
 const Staying=load('updateRatePrice',{
  '@salesforce/apex/addApp.updateApplication':{default:async()=>{}},
  '@salesforce/apex/addApp.updateProducts':{default:async({products})=>{writtenIds.push(products[0].Id)}},
  '@salesforce/apex/addApp.multiUpdateProd':{default:async()=>{}},
  '@salesforce/apex/appProduct.appProducts':{default:async()=>[persisted]},
  '@salesforce/apex/ProgramPlannerData.getApplicationHeader':{default:async()=>savedHeader},
  '@salesforce/apex/appProduct.pricing':{default:async()=>[]}
 });
 const staying=fixture(Staying);staying.inline=true;await staying.update();assert.equal(staying.events.filter(x=>x.type==='cancel').length,0);assert.equal(staying.prodlist[0].Id,'saved-line');assert.equal(staying.loadError,undefined);assert.equal(staying.dirty,false);await staying.update();assert.deepEqual(writtenIds,[undefined,'saved-line']);
 const Workspace=load('programPlannerWorkspace');const workspace=new Workspace();workspace.selectedId='a';let refreshed=false;workspace.refreshData=async()=>{refreshed=true};await workspace.handleEditorSaved();assert.equal(workspace.selectedId,'a');assert.equal(refreshed,true);
 const Wrapper=load('updateTable',{'lightning/confirm':{default:{open:async()=>false}}});const wrapper=new Wrapper();wrapper.inline=true;wrapper.saved=true;wrapper.ornamental=false;wrapper.template={querySelector:()=>({hasUnsavedChanges:true})};await wrapper.closeModal();assert.equal(wrapper.events.filter(x=>x.type==='close').length,0);
 console.log('PASS inline Save stays open, refreshes persisted line IDs before next save, retains selection, and preserves later discard prompts');
 const modal=deferred();let modalArgs,refreshes=0;
 const ModalWorkspace=load('programPlannerWorkspace',{'c/areaModel':{default:{open:args=>{modalArgs=args;return modal.promise}}}});
 const managing=new ModalWorkspace();managing.recordId='program-1';managing.selectedId='a';managing.applications=[{Id:'a'}];managing.canLeaveEditor=async()=>true;managing.refreshData=async()=>{refreshes++};
 const previousKey=managing.editorRows[0].editorKey;const opening=managing.manageAreas();await tick();assert.equal(modalArgs.recid,'program-1');assert.equal(refreshes,0);assert.equal(managing.busy,true);modal.resolve();await opening;assert.equal(refreshes,1);assert.equal(managing.selectedId,'a');assert.notEqual(managing.editorRows[0].editorKey,previousKey);assert.equal(managing.busy,false);
 console.log('PASS Manage Areas opens current program modal, waits for close, refreshes and reloads selected editor');
 const areaWrite=deferred();const areaWrites=[];const areaCreates=[];
 class ModalBase extends Element { close(result){this.closed=result} }
 const AreaEditor=load('areaModel',{
  'lightning/modal':{default:ModalBase},
  '@salesforce/apex/appProduct.areaModel':{default:async()=>[{Id:'area-1',Name:'Greens',Area_Sq_Feet__c:43560,Area_Acres__c:1,Pref_U_of_M__c:'M'}]},
  '@salesforce/apex/lwcHelper.getPickListValues':{default:async()=>[{label:'Golf',value:'Golf'}]},
  'lightning/uiRecordApi':{updateRecord:args=>{areaWrites.push(args);return areaWrite.promise},createRecord:async args=>{areaCreates.push(args);return {id:'new-area'}}}
 });
 const areaEditor=new AreaEditor();areaEditor.recid='program-1';areaEditor.template={querySelectorAll:()=>[]};await areaEditor.start();
 assert.equal(areaEditor.areaId,'area-1');assert.equal(areaEditor.sqFt,43560);assert.equal(areaEditor.acreSize,1);
 areaEditor.handleThousands({detail:{value:'87120'}});assert.equal(areaEditor.acreSize,2);
 areaEditor.handleAcre({detail:{value:'40'}});assert.equal(areaEditor.sqFt,1742400);assert.equal(areaEditor.acreSize,'40');
 const areaSaving=areaEditor.handleSave();assert.equal(areaWrites.length,1);assert.equal(areaWrites[0].fields.Id,'area-1');assert.equal(areaWrites[0].fields.Area_Sq_Feet__c,1742400);assert.equal(areaWrites[0].fields.Area_Acres__c,40);assert.equal(areaEditor.closed,undefined);assert.equal(areaEditor.disableClose,true);await areaEditor.handleSave();assert.equal(areaWrites.length,1);areaEditor.cancel();assert.equal(areaEditor.closed,undefined);areaWrite.resolve();await areaSaving;assert.equal(areaEditor.closed.saved,true);assert.equal(areaEditor.saving,false);
 const unchanged=new AreaEditor();unchanged.recid='program-1';unchanged.template={querySelectorAll:()=>[]};await unchanged.start();await unchanged.handleSave();assert.equal(areaWrites.length,1);assert.equal(unchanged.closed.saved,false);
 const invalidArea=new AreaEditor();invalidArea.recid='program-1';invalidArea.template={querySelectorAll:()=>[]};await invalidArea.start();invalidArea.handleThousands({detail:{value:''}});await invalidArea.handleSave();assert.equal(invalidArea.closed,undefined);assert.ok(invalidArea.error);assert.equal(areaWrites.length,1);
 const FailedArea=load('areaModel',{'lightning/modal':{default:ModalBase},'lightning/uiRecordApi':{updateRecord:async()=>{throw new Error('Area validation rejected')}}});
 const failedArea=new FailedArea();failedArea.loading=false;failedArea.areas=[{Id:'area-1',Pref_U_of_M__c:'M'}];failedArea.areaId='area-1';failedArea.sqFt=43560;failedArea.acreSize=1;failedArea.sizeChanged=true;failedArea.template={querySelectorAll:()=>[]};await failedArea.handleSave();assert.equal(failedArea.closed,undefined);assert.equal(failedArea.error,'Area validation rejected');assert.equal(failedArea.saving,false);
 const newArea=new AreaEditor();newArea.loading=false;newArea.recid='program-1';newArea.template={querySelectorAll:()=>[]};newArea.selectArea('New');await newArea.loadPicklists();newArea.areaName='New Tees';newArea.stand='Golf';newArea.newAcre({detail:{value:'2'}});await newArea.saveArea();assert.equal(areaCreates[0].fields.Program__c,'program-1');assert.equal(areaCreates[0].fields.Area_Sq_Feet__c,87120);assert.equal(newArea.closed.created,true);
 console.log('PASS existing-area initialization, sqft/acre conversion, exact saved fields, awaited save, duplicate/cancel guards, invalid inputs, error recovery, and new-area creation');



 const Empty=load('updateRatePrice',{'@salesforce/apex/appProduct.appProducts':{default:async()=>[]},'@salesforce/apex/ProgramPlannerData.getApplicationHeader':{default:async()=>({Id:'empty',Name:'Empty',Area__c:'r',Area__r:{Name:'Greens',Pref_U_of_M__c:'M',Area_Sq_Feet__c:43560,Area_Acres__c:1,Program__r:{Account__c:'customer'}}})},'@salesforce/apex/appProduct.pricing':{default:async()=>{throw new Error('Unnecessary pricing query')}}});
 const empty=new Empty();empty.appId='empty';await empty.loadProducts();assert.equal(empty.loaded,true);assert.equal(empty.loadError,undefined);assert.equal(empty.prodlist.length,0);assert.equal(empty.accountId,'customer');assert.equal(empty.updateAppId,'empty');
 console.log('PASS empty application loads its header and can use Add Product');
 const scheduled=new Editor(),seen=[];scheduled.scheduleCalculation(()=>seen.push('first'),'rate:p1');scheduled.scheduleCalculation(()=>seen.push('second'),'rate:p2');assert.deepEqual(seen,[]);scheduled.flushCalculation();assert.deepEqual(seen,['first','second']);scheduled.disconnectedCallback();
 console.log('PASS rapid field changes retain both calculations');
 // Exercise the real rate handler with a deterministic clock; no intermediate value may run.
 const jobs=new Map();let jobId=0;const calculatedRates=[];
 const Numeric=load('updateRatePrice',{'c/programBuilderHelper':{
  roundNum:(n,d)=>Number(Number(n).toFixed(d)),
  unitsRequired:(_,rate)=>{calculatedRates.push(rate);return rate},
  totalUsed:()=>0,appTotal:lines=>lines.reduce((sum,line)=>sum+line.Total_Price__c,0),
  perProduct:()=>({perThousand:0,perAcre:0}),pricePerUnit:()=>({perThousand:0,perAcre:0}),areaTreated:()=>1
 }},{setTimeout:(callback,delay)=>{assert.equal(delay,500);jobs.set(++jobId,callback);return jobId},window:{clearTimeout:id=>jobs.delete(id),innerHeight:900}});
 const typing=new Numeric();typing.areaSizeM=43560;typing.areaAcres=1;typing.prodlist=[{Product_Code__c:'first',Product__c:'p1',Unit_Area__c:'OZ/M',Rate2__c:25,Unit_Price__c:10,Product_Size__c:128,Apply_Percent__c:100,Cost_per_M__c:0},{Product_Code__c:'second',Product__c:'p2',Unit_Area__c:'OZ/M',Rate2__c:25,Unit_Price__c:10,Product_Size__c:128,Apply_Percent__c:100,Cost_per_M__c:0}];
 const rateEvent=(value,name='first')=>({target:{name,checkValidity:()=>true},detail:{value}});
 typing.newRate(rateEvent('2'));typing.newRate(rateEvent(''));typing.newRate(rateEvent('5'));typing.newRate(rateEvent('50'));
 assert.deepEqual(calculatedRates,[]);assert.equal(jobs.size,1);for(const job of [...jobs.values()])job();assert.deepEqual(calculatedRates,[50]);assert.equal(typing.prodlist[0].Rate2__c,50);
 typing.newRate(rateEvent('60'));typing.newRate(rateEvent('70','second'));assert.equal(jobs.size,2);
 typing.commitNumberChange({currentTarget:{name:'first',dataset:{calculation:'rate'}}});assert.equal(jobs.size,1);assert.equal(typing.prodlist[0].Rate2__c,60);assert.equal(typing.prodlist[1].Rate2__c,25);
 typing.finishNumericEdits();assert.equal(typing.prodlist[1].Rate2__c,70);assert.equal(jobs.size,0);
 typing.newRate(rateEvent(''));assert.throws(()=>typing.finishNumericEdits(),/Complete the numeric fields/);
 typing.newRate(rateEvent('0'));typing.finishNumericEdits();assert.equal(typing.prodlist[0].Rate2__c,0);
 typing.newRate(rateEvent('80'));typing.disconnectedCallback();assert.equal(jobs.size,0);
 console.log('PASS 25-to-50 typing calculates only 50 after 500ms; timers are per field, blur flushes one, Save flushes all, blanks do not become zero, explicit zero works, disconnect cancels timers');

 const notes=new Editor();notes.noteOps={data:{values:[{label:'Water in',value:'Water in'}]}};
 notes.prodlist=[{Id:'line1',Product__c:'p1',Product_Code__c:'one',Rate2__c:2.5,Note__c:''},{Id:'line2',Product__c:'p2',Product_Code__c:'two',Note__c:''}];
 notes.togglePlannerNote({currentTarget:{dataset:{index:'0'}}});assert.equal(notes.prodlist[0].showNote,true);assert.equal(notes.plannerProducts[0].plannerShowFields,true);assert.equal(notes.prodlist[0].Rate2__c,2.5);
 notes.changePlannerNote({currentTarget:{dataset:{index:'0'}},target:{value:'Water in'}});assert.equal(notes.prodlist[0].Note__c,'Water in');assert.equal(notes.plannerProducts[0].plannerNoteOptions.find(x=>x.value==='Water in').selected,true);assert.equal(notes.dirty,true);
 let deleted;notes.removeProd=code=>{deleted=code};notes.deletePlannerProduct({currentTarget:{dataset:{index:'1'}}});assert.equal(deleted,'two');
 console.log('PASS note icon leaves rate fields visible; note changes track product; delete icon uses existing confirmed delete');
 const sizing=new Editor();sizing.inline=true;let height;
 const scroll={querySelectorAll:()=>[{getBoundingClientRect:()=>({height:180})},{getBoundingClientRect:()=>({height:180})}],getBoundingClientRect:()=>({top:650}),style:{setProperty:(_,value)=>{height=Number.parseInt(value)}}};
 sizing.template={querySelector:selector=>selector==='.planner-products-scroll'?scroll:null};sizing.fitProductScroll();assert.ok(height>=372);
 console.log('PASS short browser viewport still reserves room for two measured product rows');

 const repeat=deferred();const Creator=load('productTable',{'@salesforce/apex/addApp.addApplication':{default:async()=>({Id:'new'})},'@salesforce/apex/addApp.addProducts':{default:async()=>{}},'@salesforce/apex/addApp.multiInsert':{default:()=>repeat.promise}});
 const creator=new Creator();creator.inline=true;creator.interval='14';creator.appName='Repeated';const creating=creator.save({detail:[[], '',false,0,'M',0]});await tick();assert.equal(successes(creator).length,0);repeat.resolve();await creating;assert.equal(successes(creator).length,1);
 console.log('PASS repeated application creation completes before success');
 const Order=load('makeOrder',{'@salesforce/apex/programToOpportunity.createOpp':{default:async()=>'opp-id'},'@salesforce/apex/programToOpportunity.createOppProduct':{default:async()=>{}},'@salesforce/apex/programToOpportunity.markApps':{default:async()=>{}}});
 const order=new Order();assert.equal(order.convertDisabled,true);order.selection=[{Id:'a'}];await order.convert();assert.equal(order.link,'/lightning/r/Opportunity/opp-id/view');assert.equal(order.convertDisabled,true);
 console.log('PASS order conversion requires selection and links to the current sandbox');
 // Responsive navigation uses the same keyed editor instance in both arrangements.
 const responsive=new Workspace();responsive.applications=[{Id:'a',Name:'Test application'}];responsive.selectedId='a';responsive.canLeaveEditor=async()=>false;const editorKey=responsive.editorRows[0].editorKey;
 responsive.setLayoutWidth(390);assert.equal(responsive.isCompact,true);assert.equal(responsive.selectedId,'a');assert.equal(responsive.editorRows[0].editorKey,editorKey);assert.ok(responsive.sectionClass.includes('is-editing'));
 await responsive.backToApplications();assert.equal(responsive.selectedId,'a');responsive.canLeaveEditor=async()=>true;await responsive.backToApplications();assert.equal(responsive.selectedId,undefined);assert.equal(responsive.showEmptyEditor,true);
 responsive.selectedId='a';responsive.setLayoutWidth(1200);assert.equal(responsive.isCompact,false);assert.equal(responsive.editorRows[0].editorKey,editorKey);responsive.setLayoutWidth(0);assert.equal(responsive.isCompact,false);
 const PhoneWorkspace=load('programPlannerWorkspace',{'@salesforce/client/formFactor':{default:'Small'}});const phone=new PhoneWorkspace();phone.setLayoutWidth(1200);assert.equal(phone.isCompact,true);
 console.log('PASS width-based layout switching retains editor identity and selection, Back respects unsaved guard, and phone form factor stays compact');

 const Cards=load('programPlannerResultCards');const cards=new Cards();cards.records=[{Id:'p1',Product2Id:'p1',Name:'One',Price:26.89},{Id:'notice',Name:'Warehouse information'},{Id:'p2',Product2Id:'p2',rowLabel:'X'}];
 assert.equal(cards.rows[0].guidePrice,26.89);assert.equal(cards.rows[1].actionDisabled,true);assert.equal(cards.rows[2].actionDisabled,true);cards.selectRow({currentTarget:{dataset:{id:'p1'}}});assert.equal(cards.events[0].detail.action.name,'Add');assert.equal(cards.events[0].detail.row.Id,'p1');cards.selectedIds=['p1'];cards.selectRow({currentTarget:{dataset:{id:'p1'}}});assert.equal(cards.events.length,1);
 console.log('PASS search cards reuse datatable action payloads and block informational/selected rows');
 const paged=new Cards();paged.records=Array.from({length:45},(_,i)=>({Id:'row'+i,Product2Id:'p'+i}));assert.equal(paged.rows.length,20);assert.equal(paged.hasMore,true);paged.showMore();assert.equal(paged.rows.length,40);paged.records=paged.records.map(row=>({...row,rowLabel:row.Id==='row30'?'X':'Add'}));assert.equal(paged.rows.length,40);paged.records=[{Id:'different',Product2Id:'different'}];assert.equal(paged.visibleCount,20);
 console.log('PASS touch product results page in groups of 20 and preserve the expanded page after selection');


 const Search=load('updateAddProduct',{'@salesforce/apex/getPriceBooks.priorityBestPrice':{default:async()=>[{Id:'pbe',UnitPrice:26.89,Pricebook2:{Name:'Account'},Pricebook2Id:'pb',List_Margin_Calculated__c:25}]}});
 const search=new Search();search.compact=true;search.pbids=['pb'];const searchRow={Id:'p1',Product2Id:'p1',Name:'One',Code:'ONE'};search.prod=[searchRow];await search.handleTouchRow({detail:{action:{name:'Add'},row:searchRow}});assert.equal(search.events.find(event=>event.type==='newprod').detail.rowUnitPrice,26.89);assert.equal(search.selectingProduct,false);assert.equal(search.prod[0].rowLabel,'X');
 const ProductPicker=load('appSelectProd');const picker=new ProductPicker();picker.selection=[{Id:'first',Product__c:'p1'},{Id:'second',Product__c:'p2'}];picker.prod=[{Id:'p1',Product2Id:'p1',rowLabel:'X'}];picker.handleRemove({detail:'first'});assert.equal(picker.selection.length,1);assert.equal(picker.selection[0].Id,'second');assert.equal(picker.prod[0].rowLabel,'Add');
 console.log('PASS touch Add uses existing priority-price handler and selected-product removal uses the correct record ID');

 const selectingOrder=new Order();selectingOrder.data=[{Id:'a',Total_Price_ap__c:12.34},{Id:'b',Total_Price_ap__c:56.78}];selectingOrder.handleMobileSelection({target:{dataset:{id:'a'},checked:true}});assert.equal(selectingOrder.selection.length,1);assert.equal(selectingOrder.totalprice,12.34);selectingOrder.handleMobileSelection({target:{dataset:{id:'b'},checked:true}});assert.equal(selectingOrder.selection.length,2);assert.equal(Number(selectingOrder.totalprice.toFixed(2)),69.12);selectingOrder.handleMobileSelection({target:{dataset:{id:'a'},checked:false}});assert.equal(selectingOrder.selection[0].Id,'b');
 console.log('PASS phone order checkboxes use the shared selection and total calculation');

 const compactTotals=new Editor();compactTotals.inline=true;compactTotals.compact=true;compactTotals.loaded=true;compactTotals.prodlist=[];compactTotals.hasRenderedPriceCheck=true;compactTotals.appTotalPrice=278.47;compactTotals.totalCostPerM=.64;compactTotals.renderedCallback();compactTotals.renderedCallback();assert.equal(compactTotals.events.filter(event=>event.type==='totalschange').length,1);assert.equal(compactTotals.events[0].detail.total,278.47);compactTotals.appTotalPrice=300;compactTotals.renderedCallback();assert.equal(compactTotals.events.filter(event=>event.type==='totalschange').length,2);compactTotals.disconnectedCallback();
 const Footer=load('updateTable');const footer=new Footer();footer.compact=true;footer.handleTotals({detail:{total:278.47,perThousand:.64}});assert.equal(footer.appTotal,278.47);assert.equal(footer.hasTotals,true);
 console.log('PASS mobile Save footer receives the existing editor totals without duplicating calculation logic');

 const InsertRates=load('appRatePrice');const insertRates=new InsertRates();insertRates.areaSize=43560;insertRates.appTotalPrice=43.56;insertRates.data=[{Id:'insert-prod',Product_Name__c:'Example',Cost_per_M__c:1,Cost_per_Acre__c:43.56,Acres_Treated__c:1}];
 insertRates.toggleInsertInformation();assert.equal(insertRates.insertInfoExpanded,true);assert.equal(insertRates.productName,'Example');assert.equal(insertRates.insertCostPerM,1);insertRates.toggleInsertInformation();insertRates.hiMouse({currentTarget:{dataset:{code:'0'}}});assert.equal(insertRates.insertInfoExpanded,false);insertRates.openInsertDetails({currentTarget:{dataset:{code:'0'}}});assert.equal(insertRates.insertInfoExpanded,true);
 insertRates.setTankSize({detail:{value:200}});insertRates.setVolume({detail:{value:2}});insertRates.setUoM({detail:{value:'M'}});insertRates.oppNote='Preserve note';insertRates.save();const insertPayload=insertRates.events.find(event=>event.type==='save').detail;assert.equal(insertPayload[1],'Preserve note');assert.equal(insertPayload[3],200);assert.equal(insertPayload[4],'M');assert.equal(insertPayload[5],2);
 console.log('PASS insert information panel opens/selects product without hover reopening it; cost summary is finite; existing equipment settings and notes remain in the Save payload');
 const DraftRates=load('appRatePrice');const draftRates=new DraftRates();draftRates.compact=true;let committed=false;draftRates.pendingCreateCalculation=()=>{committed=true};draftRates.data=[{Id:'p1'}];draftRates.template={querySelectorAll:()=>[]};assert.equal(draftRates.save(),true);assert.equal(committed,true);assert.equal(draftRates.events.find(event=>event.type==='save').detail[0][0].Id,'p1');draftRates.disconnectedCallback();
 console.log('PASS new-application mobile Save commits its pending numeric change before emitting the existing save payload');
 const NameDate=load('appNameDate');const nameDate=new NameDate();nameDate.compact=true;nameDate.appName='Test';nameDate.appDate='2027-04-01';nameDate.handleNativeRepeat({target:{value:'7'}});assert.equal(nameDate.hiddenNumberBox,true);nameDate.numbApps=0;assert.equal(nameDate.next(),false);nameDate.numbApps=2;assert.equal(nameDate.next(),true);
 const DateCopy=load('dateModal');const copyDate=new DateCopy();copyDate.compact=true;copyDate.selectedareaid='area';copyDate.areas=[{label:'Greens',value:'area'}];copyDate.connectedCallback();copyDate.copyDate='2027-04-15';copyDate.submitDetails();assert.equal(copyDate.events[0].detail.area,'area');
 console.log('PASS compact repeat settings validate counts and copy dialog keeps the selected area/date');

}
main().catch(error=>{console.error(error);process.exitCode=1});

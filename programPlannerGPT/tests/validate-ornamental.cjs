const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const {transformSync}=require('@lwc/compiler');
const root=path.join(__dirname,'..','force-app/main/default/lwc');
const compiled={};let count=0;
for(const name of ['ornAppRatePrice','updateOrnamentalRatePrice','ornamentalMath','productTable','updateTable'])for(const file of fs.readdirSync(path.join(root,name))){
 if(!/\.(js|html|css)$/.test(file))continue;
 const r=transformSync(fs.readFileSync(path.join(root,name,file),'utf8'),file,{name,namespace:'c',apiVersion:Number(fs.readFileSync(path.join(root,name,name+'.js-meta.xml'),'utf8').match(/<apiVersion>([\d.]+)<\/apiVersion>/)[1])});
 assert.equal((r.warnings||[]).filter(x=>x.level===1||x.level==='error').length,0);
 compiled[name+'/'+file]=r.code;count++;
}
let changeModel;
class Element{constructor(){this.events=[];this.template={querySelector:()=>null}}dispatchEvent(e){this.events.push(e);return true}}
class Event{constructor(type,opts){this.type=type;Object.assign(this,opts)}}
function load(name,math,extra={}){
 const modules=new Proxy({lwc:{LightningElement:Element,registerDecorators:x=>x,registerComponent:x=>x},'c/ornamentalMath':math,'c/programPlannerChanges':changeModel,
 'c/programBuilderHelper':{roundNum:(n,d)=>Number(Number(n).toFixed(d)),pref:(area,type)=>type==='Liquid'?'OZ/100 Gal':'LB/100 Gal',alreadyAdded:(id,rows)=>rows.some(row=>row.Product__c===id),sumFert:rows=>({N__c:0,P__c:0,K__c:0}),merge:(rows)=>rows},
 'lightning/uiRecordApi':{getRecord:()=>{},getFieldValue:(data)=>data.fields.Finished_Spray_Gallons__c.value,updateRecord:async()=>{}},
 'c/programPlannerModel':{errorMessage:error=>{console.error('Parent error',error);return error.message}},
 'c/helper':{checkPricing:()=>true},'lightning/platformShowToastEvent':{ShowToastEvent:class extends Event{constructor(opts){super('toast',opts)}}},...extra},{get:(t,k)=>t[k]||{default:()=>undefined}});
 let code=compiled[name+'/'+name+'.js'];
 code=code.replace(/^import (.+?) from ['"](.+?)['"];?$/gm,(_,b,s)=>b.startsWith('{')?`const ${b.replace(/\bas\b/g,':')}=modules[${JSON.stringify(s)}];`:`const ${b}=modules[${JSON.stringify(s)}].default;`);
 code=code.replace(/export default ([^;]+);?\s*$/,'return $1;');
 return vm.runInNewContext(`(function(){${code}\n})()`,{modules,console,CustomEvent:Event,confirm:()=>true,setTimeout,clearTimeout,window:{clearTimeout}});
}
(async()=>{
 changeModel=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(root+'/programPlannerChanges/programPlannerChanges.js')).toString('base64'));
 const math=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(root+'/ornamentalMath/ornamentalMath.js')).toString('base64'));
 const row=()=>({Id:'line',Product2Id:'product',Product__c:'product',Product_Code__c:'code',Product_Size__c:16,Product_Type__c:'Dry',Rate2__c:8,Unit_Area__c:'OZ/100 Gal',Unit_Price__c:108.74,Product_Cost__c:50,sprayVolume:45,Units_Required__c:1,Total_Price__c:108.74});
 let r=math.ornamentalValues(row(),45);assert.equal(r.units,.23);assert.equal(r.total,25.01);assert.equal(r.per100,54.37);assert.equal(r.perGallon,.54);assert.equal(r.finishedGallons,200);
 const sandbox=math.ornamentalValues({...row(),Unit_Price__c:120.82},45);assert.equal(sandbox.units,.23);assert.equal(sandbox.total,27.79);assert.equal(sandbox.per100,60.41);assert.equal(sandbox.perGallon,.60);assert.equal(sandbox.finishedGallons,200);
 const pounds=math.ornamentalValues({...row(),Unit_Area__c:'LB/100 Gal',Rate2__c:.5,Unit_Price__c:120.82},45);assert.deepEqual(pounds,sandbox);
 assert.equal(math.ornamentalValues({...row(),Unit_Area__c:'LB/100 Gal',Rate2__c:.5},45).units,.23);
 assert.equal(math.ornamentalValues({...row(),Product_Type__c:'Liquid',Product_Size__c:128},45).units,.03);
 assert.equal(math.ornamentalValues(row(),200).units,1);
 assert.equal(math.ornamentalValues(row(),450).units,2.25);
 assert.equal(math.ornamentalValues(row(),45.5).units,.23);
 for(const gallons of [null,undefined,'',0,-1,NaN])assert.throws(()=>math.ornamentalValues(row(),gallons));
 assert.throws(()=>math.ornamentalValues({...row(),Product_Type__c:'Liquid',Unit_Area__c:'LB/100 Gal'},45));
 assert.throws(()=>math.ornamentalValues({...row(),Product_Type__c:''},45));
 for(const name of ['ornAppRatePrice','updateOrnamentalRatePrice']){
  const C=load(name,math); const c=new C();const list=name.startsWith('update')?'prodlist':'data';
  c[list]=[row()];c.sprayVolume=45;
  const event=(v,key='line')=>({target:{name:key},detail:{value:v}});
  c.newRate(event(8,name.startsWith('update')?'code':'line'));
  assert.equal(c.flushNumbers(),true);assert.equal(c[list][0].Units_Required__c,.23);assert.equal(c.appTotalPrice,25.01);assert.equal(c.appPer100,.56);
  c.handleUnitArea(event('LB/100 Gal','product'));c.newRate(event(.5));c.flushNumbers();assert.equal(c[list][0].Units_Required__c,.23);
  c.newRate(event(1));c.newPrice(event(120));assert.equal(c.pendingNumbers.size,2);c.flushNumbers();assert.equal(c[list][0].Units_Required__c,.45);assert.equal(c.appTotalPrice,54);
  c.newMargin(event(50));c.flushNumbers();assert.equal(c[list][0].Unit_Price__c,100);assert.equal(c.appTotalPrice,45);
  c.newRate(event(''));assert.equal(c.validateCalculations(),false);c.newRate(event(1));assert.equal(c.validateCalculations(),true);
  c.newPrice(event(0));c.flushNumbers();assert.equal(c.appTotalPrice,0);
  c.newRate(event(0));c.flushNumbers();assert.equal(c[list][0].Units_Required__c,0);assert.equal(c.validateCalculations(),false);
  c.disconnectedCallback();assert.equal(c.pendingNumbers.size,0);
 }
 const Added=load('updateOrnamentalRatePrice',math);const added=new Added();added.prodlist=[row()];added.sprayVolume=45;added.areaUM='100 Gal';
 for(const id of ['liquid-one','liquid-two']){
   added.listenNewProd({detail:{rowProduct:id,rowCode:id,rowName:id,rowProdType:'Liquid',rowSize:128,rowUnitPrice:80,rowAgency:false,rowCost:40,rowMargin:50}});
   const line=added.prodlist.at(-1);assert.equal(line.Product_Type__c,'Liquid');assert.equal(line.Unit_Area__c,'OZ/100 Gal');
   added.newRate({target:{name:id},detail:{value:20}});assert.equal(added.flushNumbers(),true);assert.equal(line.Units_Required__c,.07);assert.equal(line.Total_Price__c,5.6);
 }
 assert.equal(added.prodlist.length,3);assert.equal(added.validateCalculations(),true);
 const calls=[];const C=load('updateOrnamentalRatePrice',math,{
 '@salesforce/apex/addApp.updateOrnApplication':{default:async()=>calls.push('header')},
 '@salesforce/apex/addApp.updateOrnProducts':{default:async()=>calls.push('products')}
 });const c=new C();c.volumeLoaded=true;c.prodlist=[row()];c.sprayVolume=45;c.loadProducts=async()=>calls.push('reload');
 c.newRate({target:{name:'code'},detail:{value:8}});await c.update();assert.deepEqual(calls,['header','products','reload']);assert.equal(c.prodlist[0].Units_Required__c,.23);assert.equal(c.loaded,true);
 const Fail=load('updateOrnamentalRatePrice',math,{'@salesforce/apex/addApp.updateOrnApplication':{default:async()=>{}},'@salesforce/apex/addApp.updateOrnProducts':{default:async()=>{throw Error('save failed')}}});
 const f=new Fail();f.volumeLoaded=true;f.prodlist=[row()];f.sprayVolume=45;assert.equal(await f.update(),false);assert.equal(f.events.some(e=>e.type==='update'),false);assert.equal(f.loaded,true);

 // Changing finished gallons recalculates all rows and persists only this Application's override.
 const Update=load('updateOrnamentalRatePrice',math);const v=new Update();v.volumeLoaded=true;v.sprayVolume=45;
 v.prodlist=[{...row(),Unit_Price__c:120.82},{...row(),Id:'liquid-line',Product2Id:'liq',Product__c:'liq',Product_Type__c:'Liquid',Product_Size__c:128,Rate2__c:20,Unit_Price__c:53.65}];
 v.editVolume({detail:{value:90}});assert.equal(v.flushNumbers(),true);assert.equal(v.prodlist[0].Units_Required__c,.45);assert.equal(v.prodlist[1].Units_Required__c,.14);assert.equal(v.appTotalPrice,61.88);assert.equal(v.appPer100,.69);
 v.editVolume({detail:{value:''}});assert.equal(v.validateCalculations(),false);v.editVolume({detail:{value:45}});assert.equal(v.flushNumbers(),true);assert.equal(v.appTotalPrice,31.55);
 const writes=[];const Persist=load('updateOrnamentalRatePrice',math,{'lightning/uiRecordApi':{getRecord:()=>{},getFieldValue:data=>data.fields.Finished_Spray_Gallons__c.value,updateRecord:async input=>writes.push(input.fields)},'@salesforce/apex/addApp.updateOrnApplication':{default:async()=>{}},'@salesforce/apex/addApp.updateOrnProducts':{default:async()=>{}}});
 const saved=new Persist();saved.appId='app';saved.prodlist=v.prodlist;saved.sprayVolume=45;saved.volumeLoaded=true;saved.loadProducts=async()=>{};assert.equal(await saved.update(),true);assert.equal(writes.length,1);assert.equal(writes[0].Id,'app');assert.equal(writes[0].Finished_Spray_Gallons__c,45);assert.equal(Object.keys(writes[0]).length,2);
 const reopened=new Persist();reopened.areaVolume=90;reopened.prodlist=v.prodlist;reopened.wiredVolume({data:{fields:{Finished_Spray_Gallons__c:{value:45}}}});assert.equal(reopened.totalSprayGallons,45);
 reopened.volumeDirty=true;reopened.sprayVolume=60;reopened.wiredVolume({data:{fields:{Finished_Spray_Gallons__c:{value:45}}}});assert.equal(reopened.totalSprayGallons,60);
 const fallback=new Persist();fallback.areaVolume=45;fallback.wiredVolume({data:{fields:{Finished_Spray_Gallons__c:{value:null}}}});assert.equal(fallback.totalSprayGallons,45);
 const denied=new Persist();denied.prodlist=[row()];denied.wiredVolume({error:{body:{message:'No field access'}}});assert.equal(await denied.update(),false);
 const Create=load('ornAppRatePrice',math);const draft=new Create();draft.data=[row()];draft.editVolume({detail:{value:90}});assert.equal(draft.save(),true);const payload=draft.events.find(event=>event.type==='save').detail;assert.equal(payload[6],90);assert.equal(payload[0][0].Units_Required__c,.45);
 const createWrites=[];const Parent=load('productTable',math,{'lightning/uiRecordApi':{updateRecord:async input=>createWrites.push(input.fields)},'@salesforce/apex/addApp.addApplication':{default:async()=>({Id:'new-app'})},'@salesforce/apex/addApp.addProducts':{default:async()=>{}}});
 const parent=new Parent();parent.inline=true;parent.ornamental=true;parent.interval='once';parent.closeModal=()=>{};await parent.save({detail:payload});assert.equal(createWrites[0].Id,'new-app');assert.equal(createWrites[0].Finished_Spray_Gallons__c,90);

 const DeleteOK=load('updateOrnamentalRatePrice',math,{'lightning/uiRecordApi':{deleteRecord:async()=>{}}});const del=new DeleteOK();del.prodlist=[row()];del.sprayVolume=45;await del.deleteProduct({currentTarget:{dataset:{index:'0'}}});assert.equal(del.prodlist.length,0);assert.equal(del.appTotalPrice,0);
 const DeleteFail=load('updateOrnamentalRatePrice',math,{'lightning/uiRecordApi':{deleteRecord:async()=>{throw Error('Denied')}}});const keep=new DeleteFail();keep.prodlist=[row()];keep.sprayVolume=45;await keep.deleteProduct({currentTarget:{dataset:{index:'0'}}});assert.equal(keep.prodlist.length,1);

 // Hover/focus populate the selected row without reopening a deliberately collapsed panel.
 for (const name of ['ornAppRatePrice','updateOrnamentalRatePrice']) {
   const View=load(name,math);const view=new View();const array=name.startsWith('update')?'prodlist':'data';
   view[array]=[{...row(),Product_Name__c:'Pageant',Unit_Price__c:120.82},{...row(),Id:'liquid',Product__c:'liquid',Product_Name__c:'Wisdom',Product_Type__c:'Liquid',Product_Size__c:128,Rate2__c:20,Unit_Price__c:53.65}];view.sprayVolume=45;
   view.toggleInformation();assert.equal(view.infoExpanded,true);assert.equal(view.productName,'Pageant');assert.equal(view.prodCostG,.60);assert.equal(view.gallonAmounts,200);
   view.hiMouse({currentTarget:{dataset:{code:'1'}},target:{dataset:{}}});assert.equal(view.productName,'Wisdom');assert.equal(view.prodCostG,.08);assert.equal(view.gallonAmounts,640);
   view.oppNote='Keep this note';view.toggleInformation();view.hiMouse({currentTarget:{dataset:{code:'0'}}});assert.equal(view.infoExpanded,false);assert.equal(view.oppNote,'Keep this note');
   view.openProductDetails({currentTarget:{dataset:{code:'1'}}});assert.equal(view.infoExpanded,true);assert.equal(view.productName,'Wisdom');
   const html=fs.readFileSync(path.join(root,name,name+'.html'),'utf8');assert.ok(html.includes('onmouseenter={hiMouse}'));assert.ok(html.includes('onfocusin={hiMouse}'));assert.ok(html.includes('onclick={openProductDetails}'));
 }
 console.log('PASS both ornamental views bind hover/focus to product data, select the first product when opening, retain collapsed state while hovering, and open the requested product on click.');
 console.log('PASS application volume edits recalculate both dry/liquid rows; blank volume blocks save; override saves and reloads without modifying Area; late wire does not discard edits; creation passes and persists volume; field-access errors prevent writes.');
 console.log(`PASS ${count} LWC files compile; dry ounces/pounds, liquids, fractional units, decimal gallons, invalid inputs, row identity, independent debounce, rate/unit/price/margin changes, Save flush, async save/reload and failure recovery.`);
})().catch(e=>{console.error(e);process.exitCode=1});

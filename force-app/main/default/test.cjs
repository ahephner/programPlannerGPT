const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const {transformSync}=require('@lwc/compiler');
const root=path.join(__dirname,'force-app/main/default/lwc');
const compiled={};let count=0;
for(const name of fs.readdirSync(root))for(const file of fs.readdirSync(path.join(root,name))){
 if(!/\.(js|html|css)$/.test(file))continue;
 const r=transformSync(fs.readFileSync(path.join(root,name,file),'utf8'),file,{name,namespace:'c',apiVersion:57});
 assert.equal((r.warnings||[]).filter(x=>x.level===1||x.level==='error').length,0);
 compiled[name+'/'+file]=r.code;count++;
}
class Element{constructor(){this.events=[];this.template={querySelector:()=>null}}dispatchEvent(e){this.events.push(e);return true}}
class Event{constructor(type,opts){this.type=type;Object.assign(this,opts)}}
function load(name,math,extra={}){
 const modules=new Proxy({lwc:{LightningElement:Element,registerDecorators:x=>x,registerComponent:x=>x},'c/ornamentalMath':math,
 'c/programBuilderHelper':{roundNum:(n,d)=>Number(Number(n).toFixed(d)),sumFert:rows=>({N__c:0,P__c:0,K__c:0}),merge:(rows)=>rows},
 'c/helper':{checkPricing:()=>true},'lightning/platformShowToastEvent':{ShowToastEvent:class extends Event{constructor(opts){super('toast',opts)}}},...extra},{get:(t,k)=>t[k]||{default:()=>undefined}});
 let code=compiled[name+'/'+name+'.js'];
 code=code.replace(/^import (.+?) from ['"](.+?)['"];?$/gm,(_,b,s)=>b.startsWith('{')?`const ${b.replace(/\bas\b/g,':')}=modules[${JSON.stringify(s)}];`:`const ${b}=modules[${JSON.stringify(s)}].default;`);
 code=code.replace(/export default ([^;]+);?\s*$/,'return $1;');
 return vm.runInNewContext(`(function(){${code}\n})()`,{modules,console,CustomEvent:Event,confirm:()=>true,setTimeout,clearTimeout,window:{clearTimeout}});
}
(async()=>{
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
 const calls=[];const C=load('updateOrnamentalRatePrice',math,{
 '@salesforce/apex/addApp.updateOrnApplication':{default:async()=>calls.push('header')},
 '@salesforce/apex/addApp.updateOrnProducts':{default:async()=>calls.push('products')}
 });const c=new C();c.prodlist=[row()];c.sprayVolume=45;c.loadProducts=async()=>calls.push('reload');
 c.newRate({target:{name:'code'},detail:{value:8}});await c.update();assert.deepEqual(calls,['header','products','reload']);assert.equal(c.prodlist[0].Units_Required__c,.23);assert.equal(c.loaded,true);
 const Fail=load('updateOrnamentalRatePrice',math,{'@salesforce/apex/addApp.updateOrnApplication':{default:async()=>{}},'@salesforce/apex/addApp.updateOrnProducts':{default:async()=>{throw Error('save failed')}}});
 const f=new Fail();f.prodlist=[row()];f.sprayVolume=45;assert.equal(await f.update(),false);assert.equal(f.events.some(e=>e.type==='update'),false);assert.equal(f.loaded,true);
 console.log(`PASS ${count} LWC files compile; dry ounces/pounds, liquids, fractional units, decimal gallons, invalid inputs, row identity, independent debounce, rate/unit/price/margin changes, Save flush, async save/reload and failure recovery.`);
})().catch(e=>{console.error(e);process.exitCode=1});

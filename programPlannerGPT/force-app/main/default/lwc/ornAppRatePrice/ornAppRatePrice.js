import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { ornamentalValues, ornamentalTotals, round2 } from 'c/ornamentalMath';
import { LightningElement, api, track, wire } from 'lwc';
import { calcDryFert, calcLiqFert, roundNum, sumFert } from 'c/programBuilderHelper';
import {checkPricing} from 'c/helper';
import { getObjectInfo, getPicklistValues} from 'lightning/uiObjectInfoApi';
import PRODUCT_OBJ from '@salesforce/schema/App_Product__c';
import NOTE from '@salesforce/schema/App_Product__c.Note__c';

export default class OrnAppRatePrice extends LightningElement {
    @track data; 
    @api areaSize;
    appTotalPrice;  
    loaded = true; 
    appTotalN = 0
    appTotalP = 0
    appTotalK = 0
    measure = 'M'
    goodPricing = true; 
    noteOps; 
    //for mouse over
    showProdInfo = false;
    productName = '';
    productCost = 0;
    levelOne;
    levelTwo;
    prodFloor;
    prodCostG;
    prodCost100;
    totalCostPerG = 0;
    totalCostPer100 = 0;
    gallonAmounts = 0; 
    prodN;
    prodP;
    prodK;
    //note on the application 
    oppNote = '';
    appPer100 = 0; 

    @api 
    get selection(){
     return this.data;
    }
    //need to make this private so we can edit this
    set selection(value){
        this.data = JSON.parse(JSON.stringify(value));     
        this.refreshTotals();
    }

//need this to get picklist
@wire(getObjectInfo, { objectApiName: PRODUCT_OBJ })
 objectInfo;

//get sub category picklist
@wire(getPicklistValues, {
 recordTypeId: "$objectInfo.data.defaultRecordTypeId",
 fieldApiName: NOTE
})
noteOps;

//user changes the rate for the product

    newRate(event) {
        this.queueNumber(event, 'Rate2__c');
    }

    handleUnitArea(event) {
        this.flushNumbers();
        const row = this.findRow(event.target.name);
        if (!row) return;
        row.Unit_Area__c = event.detail.value;
        this.recalculateRow(row);
    }


//Pricing 
    //this is a reuable functions for pricing and line totals
    appTotal = (t, nxt)=> roundNum((t+nxt),2); 

    newPrice(event) {
        this.queueNumber(event, 'Unit_Price__c');
    }

    newMargin(event) {
        this.queueNumber(event, 'Margin__c');
    }

    newQty(event) {
        this.queueNumber(event, 'Units_Required__c');
    }

    //for the combo box 
    get unitArea(){
     return [
         {label:'OZ/100 Gal', value:'OZ/100 Gal'},
         {label:'LB/100 Gal', value:'LB/100 Gal'}
     ];
 }
//handle note 
 prodNote(e){
     let index = this.data.findIndex(prod => prod.Product2Id === e.target.name) 
     this.data[index].Note__c = e.detail.value; 
 }

 removeProd(e){
     this.flushNumbers();
     let index = this.data.findIndex(x => x.Product__c === e);
     
     if(index > -1){
         this.data.splice(index, 1);
         this.refreshTotals();
     }
 }
 //handle select drop down on the products
handleOnselect(event){
 let choice = event.detail.value;
 console.log(event.target.name);
 
 switch(choice){
     case 'Note':
          this.data.find((x)=>x.Product__c === event.target.name).showNote = true;
          this.data.find((x)=>x.Product__c === event.target.name).btnValue = 'Stash';
          this.data.find((x)=>x.Product__c === event.target.name).btnLabel = 'Hide Note';
         break;
     case 'Delete':
         let prodName = event.target.name; 
         this.removeProd(prodName);
         break;
     case 'Stash':
         this.data.find((e)=>e.Product__c === event.target.name).showNote = false;
         this.data.find((x)=>x.Product__c === event.target.name).btnValue = 'Note';
         this.data.find((x)=>x.Product__c === event.target.name).btnLabel = 'Add Note';
         break;
     default:
         console.log('no choice');
         
 }
}
newAppNote(event){
 this.oppNote = event.detail.value
}
    //flow
    @api
    save(){
        
        if (!this.validateCalculations()) return false;
        this.loaded = false; 
        let note = this.oppNote.length > 0 ? this.oppNote : '';
        this.dispatchEvent(new CustomEvent('save',{
             detail: [this.data, note, false, undefined, undefined, undefined, Number(this.totalSprayGallons)]
        }));    
        //this.loaded = true; 
        return true;
    }

//Update Pricing and Fertility info displayed to per M or per Acre
    updateMeasure(){
     this.measure = this.measure === 'M' ? 'Acre' : 'M';
    }

    cancel(){
        this.dispatchEvent(new CustomEvent('cancel'))
    }

 //handle price warnings
 handleWarning = (targ, lev, flr, price, ind)=>{
     //console.log(1,lev, 2, flr, 3, price, 4, targ);
     
     if(price > lev){        
         this.template.querySelector(`[data-id="${targ}"]`)?.style && (this.template.querySelector(`[data-id="${targ}"]`).style.color = "black");
         this.template.querySelector(`[data-margin="${targ}"]`)?.style && (this.template.querySelector(`[data-margin="${targ}"]`).style.color = "black");
         this.data[ind].goodPrice = true; 
        
     }else if(price<lev && price>=flr){
         this.template.querySelector(`[data-id="${targ}"]`)?.style && (this.template.querySelector(`[data-id="${targ}"]`).style.color = "orange");
         this.template.querySelector(`[data-margin="${targ}"]`)?.style && (this.template.querySelector(`[data-margin="${targ}"]`).style.color = "orange");
         this.data[ind].goodPrice = true;
         
     }else if(price===lev && price>=flr){
         this.template.querySelector(`[data-id="${targ}"]`)?.style && (this.template.querySelector(`[data-id="${targ}"]`).style.color = "black");
         this.template.querySelector(`[data-margin="${targ}"]`)?.style && (this.template.querySelector(`[data-margin="${targ}"]`).style.color = "black");
         this.data[ind].goodPrice = true;
         
     }else if(price<flr){
         this.template.querySelector(`[data-id="${targ}"]`)?.style && (this.template.querySelector(`[data-id="${targ}"]`).style.color = "red");
         this.template.querySelector(`[data-margin="${targ}"]`)?.style && (this.template.querySelector(`[data-margin="${targ}"]`).style.color = "red");
         this.data[ind].goodPrice = false;
     }
     //seems backward but using a disable btn on the productTable. So if it's bad I need to return a true so the button is disabled. 
     this.goodPricing = checkPricing(this.data) === true ? false : true;
     
         this.dispatchEvent(new CustomEvent('price',{
             detail: this.goodPricing
         })); 
     
 }

    hiMouse(event) {
        const row = this.data[Number(event.currentTarget?.dataset?.code ?? event.target?.dataset?.code)];
        if (!row) return;
        this.selectedProductKey = row.Product__c || row.Id;
        this.showProdInfo = true;
        this.productName = row.Product_Name__c;
        this.productCost = row.Product_Cost__c ?? row.Unit_Cost__c;
        this.levelOne = row.Level_1_UserView__c ?? row.levelOne;
        this.levelTwo = row.Level_2_UserView__c;
        this.prodFloor = row.Floor_Price__c ?? row.floorPrice;
        try { this.showCosts(ornamentalValues(row, this.volumeFor(row))); } catch (error) {
            this.prodCostG = 0; this.prodCost100 = 0; this.gallonAmounts = 0;
        }
        this.prodN = row.N__c; this.prodP = row.P__c; this.prodK = row.K__c;
    }


    pendingNumbers = new Map();
    calculationError = '';
    findRow(key) {
        return (this.data || []).find(row => [row.Id, row.Product2Id, row.Product__c, row.Product_Code__c].some(id => id && id === key));
    }
    volumeFor(row) { return this.sprayVolumeOverride ?? row.sprayVolume; }
    get totalSprayGallons() {
        const row = (this.data || [])[0];
        return this.sprayVolumeOverride ?? (row ? this.volumeFor(row) : null);
    }
    showCosts(values) {
        this.prodCostG = values.perGallon;
        this.prodCost100 = values.per100;
        this.gallonAmounts = values.finishedGallons;
    }
    refreshTotals() {
        const totals = ornamentalTotals(this.data || [], this.totalSprayGallons);
        this.appTotalPrice = totals.total;
        this.appPer100 = totals.perGallon;
        const fert = sumFert(this.data || []);
        this.appTotalN = roundNum(fert.N__c, 4);
        this.appTotalP = roundNum(fert.P__c, 4);
        this.appTotalK = roundNum(fert.K__c, 4);
    }
    recalculateRow(row, calculateQuantity = true) {
        try {
            const values = ornamentalValues(row, this.volumeFor(row));
            if (calculateQuantity) row.Units_Required__c = values.units;
            row.Total_Price__c = round2(Number(row.Units_Required__c) * Number(row.Unit_Price__c));
            row.Cost_per_100__c = values.per100;
            row.Cost_per_Gallon__c = values.perGallon;
            if (!this.selectedProductKey || this.selectedProductKey === (row.Product__c || row.Id)) this.showCosts(values);
            // Preserve the existing nutrient helper behavior; this release fixes quantity and pricing.
            if (calculateQuantity && row.isFert) {
                const fert = String(row.Product_Type__c || row.type || row.Product__r?.Product_Type__c).toLowerCase() === 'dry'
                    ? calcDryFert(row.Rate2__c, row) : calcLiqFert(row.Rate2__c, row);
                row.N__c = fert.n; row.P__c = fert.p; row.K__c = fert.k;
            }
            this.calculationError = '';
            this.refreshTotals();
            return true;
        } catch (error) {
            this.calculationError = error.message;
            this.dispatchEvent(new ShowToastEvent({title: 'Check ornamental inputs', message: error.message, variant: 'error'}));
            return false;
        }
    }
    queueNumber(event, field) {
        const row = this.findRow(event.target.name);
        if (!row) return;
        const raw = event.detail.value;
        const key = `${event.target.name}:${field}`;
        const previous = this.pendingNumbers.get(key);
        if (previous) clearTimeout(previous.timer);
        // Keep an invalid entry pending so Save cannot silently use the previous value.
        const run = () => {
            if (raw === '' || raw === null || !Number.isFinite(Number(raw)) || Number(raw) < 0 || (field === 'Margin__c' && Number(raw) >= 100)) {
                this.calculationError = 'Enter a valid nonnegative number; margin must be below 100%.';
                return false;
            }
            row[field] = Number(raw);
            const cost = Number(row.Product_Cost__c ?? row.Unit_Cost__c);
            if (field === 'Margin__c') {
                if (!Number.isFinite(cost)) { this.calculationError = 'Product cost is missing.'; return false; }
                row.Unit_Price__c = round2(cost / (1 - row.Margin__c / 100));
            } else if (field === 'Unit_Price__c' && Number.isFinite(cost)) {
                row.Margin__c = row.Unit_Price__c > 0 ? round2((1 - cost / row.Unit_Price__c) * 100) : 0;
            }
            const ok = this.recalculateRow(row, field !== 'Units_Required__c');
            if (ok && ['Unit_Price__c', 'Margin__c'].includes(field)) {
                const index = this.data.indexOf(row);
                this.handleWarning(row.Product2Id || row.Id, Number(row.Level_1_UserView__c ?? row.levelOne), Number(row.Floor_Price__c ?? row.floorPrice), row.Unit_Price__c, index);
            }
            return ok;
        };
        const timer = setTimeout(() => { if (run()) this.pendingNumbers.delete(key); }, 500);
        this.pendingNumbers.set(key, {timer, run});
    }
    flushNumbers() {
        let valid = true;
        for (const [key, pending] of this.pendingNumbers) {
            clearTimeout(pending.timer);
            if (pending.run()) this.pendingNumbers.delete(key); else valid = false;
        }
        return valid;
    }
    validateCalculations() {
        if (!this.flushNumbers()) return false;
        try {
            for (const row of this.data || []) {
                if (!(Number(row.Rate2__c) > 0)) throw new Error('Enter a rate greater than zero for each product.');
                ornamentalValues(row, this.volumeFor(row));
            }
            return true;
        } catch (error) {
            this.dispatchEvent(new ShowToastEvent({title: 'Check ornamental inputs', message: error.message, variant: 'error'}));
            return false;
        }
    }
    disconnectedCallback() {
        for (const pending of this.pendingNumbers.values()) clearTimeout(pending.timer);
        this.pendingNumbers.clear();
    }


    sprayVolumeOverride;
    get ready() { return this.loaded; }

    @api compact = false;
    selectedProductKey;
    detailsExpanded = true;
    volumeDirty = false;
    get detailsButtonLabel() { return this.detailsExpanded ? 'Collapse details' : 'Expand details'; }
    toggleDetails() { this.detailsExpanded = !this.detailsExpanded; }
    get displayProducts() {
        return (this.data || []).map((row, index) => ({...row, displayKey: row.Id || row.Product__c || `row-${index}`, displayId: row.Product2Id || row.Id || row.Product__c || row.Product_Code__c, noteLabel: row.showNote ? 'Hide note' : 'Add note'}));
    }
    get noteOptions() { return this.noteOps?.data?.values || []; }
    editVolume(event) {
        const value = event.detail.value;
        const previous = this.pendingNumbers.get('volume');
        if (previous) clearTimeout(previous.timer);
        const run = () => {
            if (value === '' || !Number.isFinite(Number(value)) || Number(value) <= 0) {
                this.calculationError = 'Enter total finished spray gallons greater than zero.';
                return false;
            }
            this.sprayVolumeOverride = Number(value);
            for (const row of this.data || []) row.sprayVolume = Number(value);
            this.volumeDirty = true;
            let valid = true;
            for (const row of this.data || []) if (!this.recalculateRow(row)) valid = false;
            if (!(this.data || []).length) this.refreshTotals();
            return valid;
        };
        const timer = setTimeout(() => { if (run()) this.pendingNumbers.delete('volume'); }, 500);
        this.pendingNumbers.set('volume', {timer, run});
    }
    commitInputs() { this.flushNumbers(); }
    toggleNote(event) {
        const row = this.data[Number(event.currentTarget.dataset.index)];
        row.showNote = !row.showNote;
        this.data = [...this.data];
    }
    editProductNote(event) {
        const row = this.data[Number(event.target.dataset.index)];
        row.Note__c = event.detail.value;
    }
    deleteProduct(event) {
        const row = this.data[Number(event.currentTarget.dataset.index)];
        this.removeProd(row.Product__c);
    }


    infoExpanded = false;
    get workspaceClass() { return this.infoExpanded ? 'workspace with-information' : 'workspace'; }
    get infoButtonLabel() { return this.infoExpanded ? 'Hide product information' : 'Pricing, fertility & notes'; }
    toggleInformation() {
        this.infoExpanded = !this.infoExpanded;
        if (this.infoExpanded && !this.showProdInfo && (this.data || []).length) {
            this.hiMouse({currentTarget:{dataset:{code:'0'}}});
        }
    }
    openProductDetails(event) {
        this.infoExpanded = true;
        this.hiMouse(event);
    }

}
import { applicationSnapshot } from 'c/programPlannerChanges';
import { ornamentalValues, ornamentalTotals, round2 } from 'c/ornamentalMath';
import { LightningElement, api, track, wire } from 'lwc';
import appProducts from '@salesforce/apex/appProduct.appProducts'; 
import getPricing from '@salesforce/apex/appProduct.pricing';
import { getRecord, getFieldValue, updateRecord } from 'lightning/uiRecordApi';
import FINISHED_GALLONS from '@salesforce/schema/Application__c.Finished_Spray_Gallons__c';
import { deleteRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import updateOrnApplication from '@salesforce/apex/addApp.updateOrnApplication';
import updateOrnProducts from '@salesforce/apex/addApp.updateOrnProducts';
import { getObjectInfo, getPicklistValues} from 'lightning/uiObjectInfoApi';
import PRODUCT_OBJ from '@salesforce/schema/App_Product__c';
import NOTE from '@salesforce/schema/App_Product__c.Note__c';
import { alreadyAdded, pref, calcDryFert, calcLiqFert, roundNum, merge, sumFert } from 'c/programBuilderHelper';
import {checkPricing} from 'c/helper'

export default class UpdateOrnamentalRatePrice extends LightningElement {
    @api appId; 
    appName; 
    appDate; 
    updateAppId;
    areaId; 
    areaName;
    @track prodlist;
    error; 
    loaded=false; 
    areaSizeM;
    
    @track appTotalPrice = 0.00;
    sqft
    area
    areaUM
    measure = 'M'; 
    addMore = false; 
    //for showing area size
    showAcreSize
    sprayVolume;
    //For showing product information
    productName = '';
    productCost = 0;
    treatedAcreage;
    appTotalN = 0.00;
    appTotalP = 0.00;
    appTotalK = 0.00;
    levelOne;
    levelTwo;
    prodFloor;
    showProdInfo;
    prodCostM;
    prodCostA; 
    totalCostPerM = 0;
    totalCostPerAcre = 0;
    prodAreaCost = 0;
    goodPricing = true;
    noteOps;
    prodCostG;
    prodCost100;
    reqGallons; 
    appPer100 = 0; 
    accountId; 
    //Here is notes per app
    //The wasNewNote note is a boolean that will indicate to apex cont to update note field or not
    wasNewNote = false; 
    oppNote

    connectedCallback(){
        this.loadProducts().catch(() => {});
        console.log(10, this.appId) 
    }
    //for the combo box 
    get unitArea(){
        return [
            {label:'OZ/100 Gal', value:'OZ/100 Gal'},
            {label:'LB/100 Gal', value:'LB/100 Gal'}
        ];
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
 
       async loadProducts(){
        try{
            this.appTotalN = 0; this.appTotalP = 0; this.appTotalK = 0;
            let prodIds = new Set();
            this.loaded = false;
            let firstLoad = await appProducts({app: this.appId});
            let nonPrice = firstLoad.map(item =>{
                                let sObjectType = 'App_Product__c'; 
                                let allowEdit = item.Product__r.Agency_Pricing__c ? item.Product__r.Agency_Pricing__c : item.Product__r.Agency_Pricing__c
                                let nVal = item.Product__r.N__c;
                                let pVal = item.Product__r.P__c;
                                let kVal = item.Product__r.K__c;
                                let type = item.Product__r.Product_Type__c; 
                                let isFert = item.Product__r.hasFertilizer__c;
                                let title = `Unit Price - Flr $${item.Product__r.Floor_Price__c}`; 
                                let galLb = item.Product__r.X1_Gallon_Weight__c
                                let costM;
                                let costA; 
                                let goodPrice = true; 
                                let showNote = false;
                                let agencyProd = item.Product__r.Agency_Pricing__c; 
                                let btnLabel = 'Add Note';
                                let btnValue = 'Note';
                                this.appTotalPrice += item.Total_Price__c;
                                //console.log(typeof item.N__c);
                                this.appTotalN += item.N__c;
                                this.appTotalP += item.P__c;
                                this.appTotalK += item.K__c;
                                prodIds.add(item.Product__c);
                                return {...item, sObjectType, allowEdit, nVal, pVal, kVal,type, isFert, title, galLb, costM,costA,
                                        goodPrice, showNote, agencyProd, btnLabel, btnValue}
                            });
            let idList = [...prodIds]
            let pricing = await getPricing({ids: idList });
            this.prodlist = await merge(nonPrice, pricing);
            if (!this.prodlist.length) { this.loaded = true; if (this.volumeLoaded) this.captureCleanState(); return; }
            //console.log(JSON.stringify(this.prodlist))
            //get your app and area info for the pop up screen
                this.accountId = this.prodlist[0].Application__r.Area__r.Program__r.Account__c
                this.appName = this.prodlist[0].Application__r.Name;            
                this.appDate = this.prodlist[0].Application__r.Date__c;             
                this.updateAppId = this.prodlist[0].Application__c;            
                this.areaId = this.prodlist[0].Application__r.Area__c           
                this.areaName = this.prodlist[0].Area__c            
                this.areaUM = this.prodlist[0].Application__r.Area__r.Pref_U_of_M__c; 
                this.oppNote = this.prodlist[0].Application__r.Note__c;             
                
    //need for doing math later size of tank or desired volume of finished mix. Set on the area insert
                this.areaVolume = this.prodlist[0].Application__r.Area__r.Required_Gallons__c;
                if (!this.volumeDirty) this.sprayVolume = this.applicationVolume ?? this.areaVolume;
                
    //Round totals
                this.appTotalN = roundNum(this.appTotalN, 4);
                this.appTotalP = roundNum(this.appTotalP, 4);
                this.appTotalK = roundNum(this.appTotalK, 4);
                
                this.refreshTotals();
            this.loaded = true;
            if (this.volumeLoaded) this.captureCleanState();
        } catch (error) {
            console.error(error);
            const evt = new ShowToastEvent({
                title: 'Error on load..',
                message: error,
                variant: 'error'
            });
            this.dispatchEvent(evt);
            this.loaded = true;
            throw error; 
        }
    }

    @api
    addProducts(){
        this.addMore = true;
        this.dispatchEvent(new CustomEvent('searchopened')); 
    }
    @api
    closeAdd(){
        this.addMore = false;
        this.dispatchEvent(new CustomEvent('searchclosed')); 
    }
//updating value functions below
        newAppName(e){
            if (this.appName !== e.detail.value) this.dirty = true;
            this.appName = e.detail.value;
        }

        newAppDate(e){
            if (this.appDate !== e.detail.value) this.dirty = true;
            this.appDate = e.detail.value; 
        }
        showAreaSize(){
            this.showAcreSize = this.showAcreSize === true ? false : true; 
        }

//get new rate for the product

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


        
           lineTotal = (units, charge)=> (units * charge).toFixed(2);

    newPrice(event) {
        this.queueNumber(event, 'Unit_Price__c');
    }

    newMargin(event) {
        this.queueNumber(event, 'Margin__c');
    }

    newQty(event) {
        this.queueNumber(event, 'Units_Required__c');
    }


            prodNote(e){
                console.log(e.detail.value);
                let index = this.prodlist.findIndex(prod => prod.Product2Id === e.target.name) 
                this.prodlist[index].Note__c = e.detail.value; 
            }
//remove product from app
removeProd(x){
    this.flushNumbers();
    let index = this.prodlist.findIndex(prod => prod.Product_Code__c === x);
    let id = this.prodlist[index].Id; 
    let fert = this.prodlist[index].isFert;
    let cf = confirm('Do you want to delete this product');
    if(cf === true){
        this.prodlist.splice(index, 1);
        if(id){
        deleteRecord(id)
            .then(()=>{
                //let index = this.prodlist.findIndex(prod => prod.Product_Code__c === row);
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Success', 
                        message: 'Product Removed', 
                        variant: 'success'
                    }) 
                )
            })
            .catch(error => {
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Error deleting record',
                        message: JSON.stringify(error),
                        variant: 'error'
                    })
                )
            })
        }
        //need to do update all values.
        this.refreshTotals();
        //this.totalCostPerM = roundNum(this.appTotalPrice/(this.areaSizeM/1000),2);
        if(fert){
            let totalFert = sumFert(this.prodlist)
            this.appTotalN = roundNum(totalFert.N__c, 4);
            this.appTotalP = roundNum(totalFert.P__c, 4);
            this.appTotalK = roundNum(totalFert.K__c, 4);
        }  
    }
    
}
//catch new prod
listenNewProd(x){
        const newProd = x.detail.rowProduct;
        const alreadyThere = alreadyAdded(newProd, this.prodlist);
        if(!alreadyThere){
            this.handleNewProd(x)
        }else{
            return; 
        }
}

handleNewProd(x){
    this.dirty = true;
    //let passed = x.detail.rowProduct;
    this.prodlist = [...this.prodlist,{
        sObjectType: 'App_Product__c', 
        Id: '',
        Product__c: x.detail.rowProduct,
        Product_Name__c: x.detail.rowName,
        Product_Code__c: x.detail.rowCode,   
        Rate2__c: 0,
        Application__c: this.updateAppId,
        Note__c: '' ,
        Units_Required__c: 1,
        Unit_Area__c: pref(this.areaUM, x.detail.rowProdType),  
        Unit_Price__c: x.detail.rowAgency ? x.detail.rowFlrPrice : x.detail.rowUnitPrice,
        Product_Cost__c: x.detail.rowAgency ? 'Agency' : x.detail.rowCost , 
        Margin__c: x.detail.rowAgency ? "" : x.detail.rowMargin, 
        Total_Price__c: x.detail.rowAgency ? x.detail.rowFlrPrice : x.detail.rowUnitPrice,
        Product_Size__c: x.detail.rowSize,
        allowEdit: x.detail.rowAgency ? true : false,
        Area__c:  this.areaId,
        nVal: x.detail.rowN,
        pVal: x.detail.rowP,
        kVal: x.detail.rowK,
        N__c: 0.0,
        P__c: 0.0,
        K__c: 0.0, 
        isFert: x.detail.isFert,
        galLb: x.detail.galWeight,
        Product2Id: x.detail.rowProduct,
        goodPrice: true, 
        agencyProd: x.detail.rowAgency,
        Floor_Price__c: x.detail.rowFlrPrice,
        Level_1_UserView__c: x.detail.rowLevelOne, 
        title:  x.detail.rowAgency ? 'Agency Product': `Unit Price - Flr $${x.detail.rowFlrPrice}`,
        showNote: false,
        btnLabel: 'Add Note',
        btnValue: 'Note', 
        Product_Type__c: x.detail.rowProdType ?? x.detail.rowType

    }]
    //console.log(this.prodlist.at(-1))
}

//Display proudct info
// productName;
// productCost;
// treatedAcreage;
prodN
prodP
prodK

    hiMouse(event) {
        const row = this.prodlist[Number(event.currentTarget?.dataset?.code ?? event.target?.dataset?.code)];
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

byeMouse(e){
//console.log('run mouse')
}

    newAppNote(event){
        this.dirty = this.dirty || this.oppNote !== event.detail.value;
        this.wasNewNote = true; 
        this.oppNote = event.detail.value
    }
//Update name and products
    @api 

    async update() {
        if (this.saving) return false;
        if (this.reloadRequired) {
            try { await this.loadProducts(); this.reloadRequired = false; } catch (error) { return false; }
            return false;
        }
        if (!this.volumeLoaded || this.volumeLoadError || !this.validateCalculations()) return false;
        this.saving = true;
        this.dispatchEvent(new CustomEvent('busychange', {detail:true}));
        this.loaded = false;
        try {
            await updateOrnApplication({wrapper: {appName: this.appName, appDate: this.appDate, appArea: this.areaId, appNote: this.oppNote}, id: this.appId, newNote: this.wasNewNote});
            await updateRecord({fields: {Id: this.appId, Finished_Spray_Gallons__c: Number(this.totalSprayGallons)}});
            await updateOrnProducts({products: this.prodlist});
            this.applicationVolume = Number(this.totalSprayGallons);
            this.volumeDirty = false;
            this.reloadRequired = true;
            await this.loadProducts();
            this.reloadRequired = false;
            this.dispatchEvent(new ShowToastEvent({title: 'Success', message: 'Updated Products!', variant: 'success'}));
            this.dispatchEvent(new CustomEvent('update'));
            return true;
        } catch (error) {
            this.dispatchEvent(new ShowToastEvent({title: 'Error saving ornamental application', message: error.body?.message || error.message, variant: 'error'}));
            return false;
        } finally {
            this.saving = false;
            this.dispatchEvent(new CustomEvent('busychange', {detail:false}));
            this.loaded = true;
        }
    }

        //Update Pricing and Fertility info displayed to per M or per Acre
    updateMeasure(){
        this.measure = this.measure === 'M' ? 'Acre' : 'M';
   }
    cancel(){
        this.dispatchEvent(new CustomEvent('cancel'))
        
    }
//handle select drop down on the products
    handleOnselect(event){
        let choice = event.detail.value;
        switch(choice){
            case 'Note':
                 this.prodlist.find((x)=>x.Product_Code__c === event.target.name).showNote = true;
                 this.prodlist.find((x)=>x.Product_Code__c === event.target.name).btnValue = 'Stash';
                 this.prodlist.find((x)=>x.Product_Code__c === event.target.name).btnLabel = 'Hide Note';
                break;
            case 'Delete':
                let prodName = event.target.name; 
                this.removeProd(prodName);
                break;
            case 'Stash':
                this.prodlist.find((e)=>e.Product_Code__c === event.target.name).showNote = false;
                this.prodlist.find((x)=>x.Product_Code__c === event.target.name).btnValue = 'Note';
                this.prodlist.find((x)=>x.Product_Code__c === event.target.name).btnLabel = 'Add Note';
                break;
            default:
                console.log('no choice');
                
        }
    }
    //handle price warnings
    handleWarning = (targ, lev, flr, price, ind)=>{
        console.log(1,targ, 2,lev , 3,flr , 4,price, 5, ind );
        
        if(price > lev){        
            this.template.querySelector(`[data-id="${targ}"]`)?.style && (this.template.querySelector(`[data-id="${targ}"]`).style.color = "black");
            this.template.querySelector(`[data-margin="${targ}"]`)?.style && (this.template.querySelector(`[data-margin="${targ}"]`).style.color = "black");
            this.prodlist[ind].goodPrice = true; 
           
        }else if(price<lev && price>=flr){
            this.template.querySelector(`[data-id="${targ}"]`)?.style && (this.template.querySelector(`[data-id="${targ}"]`).style.color = "orange");
            this.template.querySelector(`[data-margin="${targ}"]`)?.style && (this.template.querySelector(`[data-margin="${targ}"]`).style.color = "orange");
            this.prodlist[ind].goodPrice = true;
            
        }else if(price===lev && price>=flr){
            this.template.querySelector(`[data-id="${targ}"]`)?.style && (this.template.querySelector(`[data-id="${targ}"]`).style.color = "black");
            this.template.querySelector(`[data-margin="${targ}"]`)?.style && (this.template.querySelector(`[data-margin="${targ}"]`).style.color = "black");
            this.prodlist[ind].goodPrice = true;
            
        }else if(price<flr){
            this.template.querySelector(`[data-id="${targ}"]`)?.style && (this.template.querySelector(`[data-id="${targ}"]`).style.color = "red");
            this.template.querySelector(`[data-margin="${targ}"]`)?.style && (this.template.querySelector(`[data-margin="${targ}"]`).style.color = "red");
            this.prodlist[ind].goodPrice = false;
        }
        //seems backward but using a disable btn on the productTable. So if it's bad I need to return a true so the button is disabled. 
        this.goodPricing = checkPricing(this.prodlist) === true ? false : true;

        
            this.dispatchEvent(new CustomEvent('price',{
                detail: this.goodPricing
            })); 
        
    }

    saving = false;
    reloadRequired = false;
    pendingNumbers = new Map();
    calculationError = '';
    findRow(key) {
        return (this.prodlist || []).find(row => [row.Id, row.Product2Id, row.Product__c, row.Product_Code__c].some(id => id && id === key));
    }
    volumeFor(row) { return this.sprayVolume; }
    get totalSprayGallons() { return this.sprayVolume; }
    showCosts(values) {
        this.prodCostG = values.perGallon;
        this.prodCost100 = values.per100;
        this.gallonAmounts = values.finishedGallons;
    }
    refreshTotals() {
        const totals = ornamentalTotals(this.prodlist || [], this.totalSprayGallons);
        this.appTotalPrice = totals.total;
        this.appPer100 = totals.perGallon;
        const fert = sumFert(this.prodlist || []);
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
        if (String(row[field] ?? '') !== String(raw ?? '')) this.dirty = true;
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
                const index = this.prodlist.indexOf(row);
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
            for (const row of this.prodlist || []) {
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


    @api get hasUnsavedChanges() {
        if (this.pendingNumbers.size > 0) return true;
        return this.cleanSnapshot === undefined ? this.dirty : this.editSnapshot() !== this.cleanSnapshot;
    }

    volumeLoaded = false;
    volumeLoadError;
    applicationVolume;
    areaVolume;
    @wire(getRecord, { recordId: '$appId', fields: [FINISHED_GALLONS] })
    wiredVolume({data, error}) {
        if (data) {
            const wasClean = !this.hasUnsavedChanges;
            this.applicationVolume = getFieldValue(data, FINISHED_GALLONS);
            if (!this.volumeDirty) this.sprayVolume = this.applicationVolume ?? this.areaVolume;
            this.volumeLoadError = undefined;
            this.volumeLoaded = true;
            if (this.prodlist) this.refreshTotals();
            if (wasClean && this.loaded) this.captureCleanState();
        } else if (error) {
            this.volumeLoaded = true;
            this.volumeLoadError = error.body?.message || error.message || 'Unable to read finished spray gallons. Check field access.';
        }
    }
    get ready() { return this.loaded && this.volumeLoaded; }

    @api compact = false;
    selectedProductKey;
    detailsExpanded = true;
    volumeDirty = false;
    get detailsButtonLabel() { return this.detailsExpanded ? 'Collapse details' : 'Expand details'; }
    toggleDetails() { this.detailsExpanded = !this.detailsExpanded; }
    get displayProducts() {
        return (this.prodlist || []).map((row, index) => ({...row, displayKey: row.Id || row.Product__c || `row-${index}`, displayId: row.Product2Id || row.Id || row.Product__c || row.Product_Code__c, noteLabel: row.showNote ? 'Hide note' : 'Add note'}));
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
            this.sprayVolume = Number(value);
            this.volumeDirty = true;
            this.dirty = true;
            let valid = true;
            for (const row of this.prodlist || []) if (!this.recalculateRow(row)) valid = false;
            if (!(this.prodlist || []).length) this.refreshTotals();
            return valid;
        };
        const timer = setTimeout(() => { if (run()) this.pendingNumbers.delete('volume'); }, 500);
        this.pendingNumbers.set('volume', {timer, run});
    }
    commitInputs() { this.flushNumbers(); }
    toggleNote(event) {
        const row = this.prodlist[Number(event.currentTarget.dataset.index)];
        row.showNote = !row.showNote;
        this.prodlist = [...this.prodlist];
    }
    editProductNote(event) {
        const row = this.prodlist[Number(event.target.dataset.index)];
        if (row.Note__c !== event.detail.value) this.dirty = true;
        row.Note__c = event.detail.value;
    }
    async deleteProduct(event) {
        if (this.saving) return;
        const row = this.prodlist[Number(event.currentTarget.dataset.index)];
        if (!row || !confirm('Delete this product?')) return;
        this.flushNumbers();
        try {
            if (row.Id) await deleteRecord(row.Id);
            this.prodlist = this.prodlist.filter(item => item !== row);
            this.dirty = true;
            if (this.selectedProductKey === (row.Product__c || row.Id)) this.showProdInfo = false;
            this.refreshTotals();
        } catch (error) {
            this.dispatchEvent(new ShowToastEvent({title: 'Unable to delete product', message: error.body?.message || error.message, variant: 'error'}));
        }
    }


    infoExpanded = false;
    get workspaceClass() { return this.infoExpanded ? 'workspace with-information' : 'workspace'; }
    get infoButtonLabel() { return this.infoExpanded ? 'Hide product information' : 'Pricing, fertility & notes'; }
    toggleInformation() {
        this.infoExpanded = !this.infoExpanded;
        if (this.infoExpanded && !this.showProdInfo && (this.prodlist || []).length) {
            this.hiMouse({currentTarget:{dataset:{code:'0'}}});
        }
    }
    openProductDetails(event) {
        this.infoExpanded = true;
        this.hiMouse(event);
    }

    dirty = false;

    cleanSnapshot;
    editSnapshot() { return applicationSnapshot({name:this.appName,date:this.appDate,area:this.areaId,note:this.oppNote,volume:this.totalSprayGallons}, this.prodlist); }
    captureCleanState() {
        this.cleanSnapshot = this.editSnapshot();
        this.dirty = false;
    }

}
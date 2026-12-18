import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { LightningElement, api, track, wire } from 'lwc';
import {appTotal, calcDryFert, calcLiqFert, unitsRequired, roundNum, perProduct,pricePerUnit, areaTreated, sumFert,lowVolume, lvUnits, calculateChemicalRates, mapChemicalFields} from 'c/programBuilderHelper';
import {checkPricing} from 'c/helper';
import { getObjectInfo, getPicklistValues} from 'lightning/uiObjectInfoApi';
import PRODUCT_OBJ from '@salesforce/schema/App_Product__c';
import NOTE from '@salesforce/schema/App_Product__c.Note__c';
import compactView from './compact.html';
import legacyView from './appRatePrice.html';
export default class AppRatePrice extends LightningElement {
    @api compact = false;
    render() { return this.compact ? compactView : legacyView; }

    // A.I. is based on the rate over the treated area, not the area percentage.
    updateChemicalRates(line, overrides = {}) {
        // An omitted array is unknown data; do not erase an existing snapshot.
        if (!Array.isArray(line?.chemicalLoads)) return;
        line.chemicalLoads = calculateChemicalRates(line, {
            sprayVol: line.Spray_Vol_M__c,
            ...overrides,
            ...(this.invalidNumericKeys.has(`rate:${line.Id}`) ? { rate: '' } : {}),
            ...(this.invalidNumericKeys.has(`spray:${line.Id}`) ? { sprayVol: '' } : {})
        });
        console.log(
    'Calculated AI and AE:',
    JSON.stringify(line.chemicalLoads, null, 2)
);

        Object.assign(line, mapChemicalFields(line.chemicalLoads));
    }

    pendingCalculations = new Map();
    invalidNumericKeys = new Set();
    calculationErrors = new Map();
    get equipmentUnitOptions() { return this.options.map(option => ({ ...option, selected: option.value === this.uMValue })); }
    changeMobileEquipmentUnit(event) { this.setUoM({ detail: { value: event.target.value } }); }
    get mobileData() {
        return (this.data || []).map((line, index) => ({ ...line, mobileIndex: index,
            unitOptions: this.unitArea.map(option => ({ ...option, selected: option.value === line.Unit_Area__c })),
            noteOptions: (this.noteOps?.data?.values || []).map(option => ({ ...option, selected: option.value === line.Note__c }))
        }));
    }
    numericKey(kind, input) { return `${kind}:${input.name || ''}`; }
    cancelCalculation(key) {
        const pending = this.pendingCalculations.get(key);
        if (pending) window.clearTimeout(pending.timer);
        this.pendingCalculations.delete(key);
    }
    prepareNumericChange(event, kind) {
        const input = event.target;
        const key = this.numericKey(kind, input);
        this.cancelCalculation(key);
        this.calculationErrors.delete(key);
        const raw = event.detail?.value ?? input.value;
        if (raw === '' || raw == null || !Number.isFinite(Number(raw)) ||
            (input.checkValidity && !input.checkValidity())) {
            this.invalidNumericKeys.add(key);
            return undefined;
        }
        this.invalidNumericKeys.delete(key);
        return Number(raw);
    }
    queueCalculation(callback, key) {
        this.cancelCalculation(key);
        const timer = setTimeout(() => {
            try { this.flushCreateCalculation(key); }
            catch (error) { this.showCalculationError(error); }
        }, 500);
        this.pendingCalculations.set(key, { callback, timer });
    }
    flushCreateCalculation(key) {
        const keys = key === undefined ? [...this.pendingCalculations.keys()] : [key];
        for (const fieldKey of keys) {
            const pending = this.pendingCalculations.get(fieldKey);
            if (!pending) continue;
            this.cancelCalculation(fieldKey);
            try { pending.callback(); this.calculationErrors.delete(fieldKey); }
            catch (error) { this.calculationErrors.set(fieldKey, error); throw error; }
        }
    }
    showCalculationError(error) {
        this.dispatchEvent(new ShowToastEvent({ title: 'Unable to calculate application', message: error?.message || String(error), variant: 'error' }));
    }
    commitRateChange(event) {
        this.newRate(event);
        this.commitNumberChange(event);
    }
    commitNumberChange(event) {
        try { this.flushCreateCalculation(this.numericKey(event.currentTarget.dataset.calculation, event.currentTarget)); }
        catch (error) { this.showCalculationError(error); }
    }
    disconnectedCallback() {
        for (const key of [...this.pendingCalculations.keys()]) this.cancelCalculation(key);
        this.invalidNumericKeys.clear();
        this.calculationErrors.clear();
    }
    commitMobileNumber(event) {
        const kinds = {newRate:'rate', newPrice:'price', newMargin:'margin', newApplyPercent:'area', handleLowVol:'spray', manSize:'package'};
        const input = event.currentTarget;
        const handler = input.dataset.handler;
        if (!Object.prototype.hasOwnProperty.call(kinds, handler)) return;
        try {
            this[handler]({ target: input, detail: { value: input.value } });
            this.flushCreateCalculation(this.numericKey(kinds[handler], input));
        } catch (error) { this.showCalculationError(error); }
    }
    changeMobileUnit(event) { this.flushCreateCalculation(); this.handleUnitArea({ target: event.target, detail: { value: event.target.value } }); }
    changeMobileNote(event) { this.data[Number(event.currentTarget.dataset.index)].Note__c = event.target.value; }
    removeMobileProduct(event) { this.removeProd(event.currentTarget.dataset.id); }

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
           prodCostM;
           prodCostA;
           totalCostPerM = 0;
           totalCostPerAcre = 0;
           treatedAcreage = 0;
           prodN;
           prodP;
           prodK;
           //note on the application 
           oppNote = ''; 

           @api 
           get selection(){
            return this.data;
           }
           //need to make this private so we can edit this
           set selection(value){
               this.data = JSON.parse(JSON.stringify(value));
               this.data.forEach(line => this.updateChemicalRates(line));
               this.appTotalPrice = appTotal(this.data); 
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
           newRate(e){
            const value = this.prepareNumericChange(e, 'rate');
            if (value === undefined) {
                const line = this.data.find(prod => prod.Id === e.target.name);
                this.updateChemicalRates(line, { rate: '' });
                return;
            }
            const key = this.numericKey('rate', e.target);
            let index = this.data.findIndex(prod => prod.Id === e.target.name);
            
            
             // eslint-disable-next-line @lwc/lwc/no-async-operation
            this.queueCalculation(()=>{
                if (index < 0 || !this.data[index]) return;
                this.data[index].Rate2__c = value;
                this.updateChemicalRates(this.data[index]);
                
                if(this.data[index].Unit_Area__c != '' && this.data[index].Unit_Area__c != null && this.data[index].Unit_Area__c != '100 Gal' ){
                    //console.log('uofm',this.data[index].Unit_Area__c,'rate', this.data[index].Rate2__c,'area size', this.areaSize,'product size', this.data[index].size)
                    this.data[index].Units_Required__c = unitsRequired(this.data[index].Unit_Area__c, this.data[index].Rate2__c, this.areaSize, this.data[index].Product_Size__c, this.data[index].Apply_Percent__c )    
                    this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c,2);
                    let costs = perProduct(this.data[index].Total_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c, this.data[index].Unit_Area__c);
                    let prodCost = pricePerUnit(this.data[index].Unit_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c,this.data[index].Unit_Area__c);
                    this.data[index].Cost_per_M__c = prodCost.perThousand;
                    this.data[index].Cost_per_Acre__c = prodCost.perAcre; 
                    this.prodCostM = prodCost.perThousand;
                    this.prodCostA = prodCost.perAcre;
                    this.prodAreaCost = this.areaAcres * this.costPerAcre; 
                    this.treatedAcreage = areaTreated(this.data[index].Product_Size__c,this.data[index].Rate2__c, this.data[index].Unit_Area__c );
                    this.data[index].Acres_Treated__c = this.treatedAcreage
                    this.appTotalPrice = appTotal(this.data);
                    this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    if(this.data[index].isFert){
                        let fert = this.data[index].Product_Type__c === 'Dry' ? calcDryFert(this.data[index].Rate2__c, this.data[index]) : calcLiqFert(this.data[index].Rate2__c, this.data[index]);
                        this.data[index].N__c = fert.n;
                        this.data[index].P__c = fert.p;
                        this.data[index].K__c = fert.k;
                        
                        let totalFert = sumFert(this.data)
                        this.appTotalN = roundNum(totalFert.N__c, 4);
                        this.appTotalP = roundNum(totalFert.P__c, 4);
                        this.appTotalK = roundNum(totalFert.K__c, 4); 
                    } 
                }else if(this.data[index].Unit_Area__c ==='100 Gal'){
                    this.data[index].isLowVol__c = true; 
                    this.data[index].unitAreaStyles = 'slds-col slds-size_2-of-12 lowVolume'
    
                    let {Rate2__c, Product_Size__c, Unit_Price__c, Spray_Vol_M__c, Cost_per_Acre__c, Apply_Percent__c} = this.data[index];
                    if(Spray_Vol_M__c>0 && Rate2__c> 0){
                         let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c) 
                    
                        //updateValues
                        this.data[index].Units_Required__c = lvUnits(this.areaSize, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                        this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2);
                         
                         this.data[index].Cost_per_M__c = finished.singleThousand;
                         this.data[index].Cost_per_Acre__c = finished.singleAcre;
                         this.prodCostM = finished.singleThousand;;
                         this.prodCostA = finished.singleAcre;
                         //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                         this.treatedAcreage = finished.acresTreated
                         this.data[index].Acres_Treated__c = finished.acresTreated
                         this.appTotalPrice = appTotal(this.data); 
                         this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    }
    
                   }
                
            }, key) 
           }

           handleUnitArea(e){
               this.flushCreateCalculation();
               let index = this.data.findIndex(prod => prod.Id === e.target.name);
               //console.log('index ' +index + ' detail '+e.detail.value );
               
               if (index < 0) return;
               this.data[index].Unit_Area__c = e.detail.value;
               this.updateChemicalRates(this.data[index]);
               this.data[index].isLowVol__c = e.detail.value!= '100 Gal'? false: true;
               this.data[index].unitAreaStyles = e.detail.value!= '100 Gal' ?'slds-col slds-size_2-of-12': 'slds-col slds-size_2-of-12 lowVolume'
               if(this.data[index].Rate2__c > 0 && e.detail.value!= '100 Gal'){
                this.data[index].Units_Required__c = unitsRequired(this.data[index].Unit_Area__c, this.data[index].Rate2__c, this.areaSize, this.data[index].Product_Size__c, this.data[index].Apply_Percent__c  );
                this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2);

                let costs = perProduct(this.data[index].Total_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c, this.data[index].Unit_Area__c);
                let prodCost = pricePerUnit(this.data[index].Unit_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c,this.data[index].Unit_Area__c);
                this.data[index].Cost_per_M__c = prodCost.perThousand;
                this.data[index].Cost_per_Acre__c = prodCost.perAcre; 
               
                 
                this.prodCostM = prodCost.perThousand;
                this.prodCostA = prodCost.perAcre;
                this.prodAreaCost = this.areaAcres * this.costPerAcre;
                this.treatedAcreage = areaTreated(this.data[index].Product_Size__c,this.data[index].Rate2__c, this.data[index].Unit_Area__c );
                this.data[index].Acres_Treated__c = this.treatedAcreage
                this.appTotalPrice = appTotal(this.data); 
                this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                //handle fertilizer
                if(this.data[index].isFert){
                    let fert = this.data[index].Product_Type__c === 'Dry' ? calcDryFert(this.data[index].Rate2__c, this.data[index]) : calcLiqFert(this.data[index].Rate2__c, this.data[index]);
                    this.data[index].N__c = fert.n;
                    this.data[index].P__c = fert.p;
                    this.data[index].K__c = fert.k;
                    
                    let totalFert = sumFert(this.data)
                    this.appTotalN = roundNum(totalFert.N__c, 4);
                    this.appTotalP = roundNum(totalFert.P__c, 4);
                    this.appTotalK = roundNum(totalFert.K__c, 4); 
                } 
               }else if(e.detail.value==='100 Gal'){

                let {Rate2__c, Product_Size__c, Unit_Price__c, Spray_Vol_M__c, Cost_per_Acre__c, Apply_Percent__c} = this.data[index];
                if(Spray_Vol_M__c>0 && Rate2__c> 0){
                     let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c) 
                
                    //updateValues
                     this.data[index].Units_Required__c = lvUnits(this.areaSize, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                     this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2); 

                     this.data[index].Cost_per_M__c = finished.singleThousand;
                     this.data[index].Cost_per_Acre__c = finished.singleAcre;
                     this.data[index].Acres_Treated__c = finished.acresTreated
                     this.prodCostM = finished.singleThousand;;
                     this.prodCostA = finished.singleAcre;
                     //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                     this.treatedAcreage = finished.acresTreated;
                    
                     this.appTotalPrice = appTotal(this.data); 
                     this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                }

               }
           }
           handleLowVol(e){
            const value = this.prepareNumericChange(e, 'spray');
            if (value === undefined) {
                const line = this.data.find(prod => prod.Id === e.target.name);
                this.updateChemicalRates(line, { sprayVol: '' });
                return;
            }
            const key = this.numericKey('spray', e.target);
            let index = this.data.findIndex(prod => prod.Id === e.target.name);
            
            if(index < 0 || this.data[index].Rate2__c === undefined || this.data[index].Rate2__c<0){
                return;
            }else{
                
                
                this.queueCalculation(()=>{
                if (index < 0 || !this.data[index]) return;
                
                this.data[index].Spray_Vol_M__c = value;
                this.updateChemicalRates(this.data[index]);
                 let {Rate2__c, Product_Size__c, Unit_Price__c, Spray_Vol_M__c, Cost_per_M__c, Cost_per_Acre__c, Apply_Percent__c} = this.data[index];
                 let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c) 
                 
                 //updateValues
                 this.data[index].Units_Required__c = lvUnits(this.areaSize, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                 this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2);
                 
                 
                 this.data[index].Cost_per_M__c = finished.singleThousand;
                 this.data[index].Cost_per_Acre__c = finished.singleAcre;
                 this.prodCostM = finished.singleThousand;;
                 this.prodCostA = finished.singleAcre;
                 //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                 this.treatedAcreage = finished.acresTreated;
                 this.data[index].Acres_Treated__c = finished.acresTreated
                 this.appTotalPrice = appTotal(this.data); 
                 this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)

                }, key)

            }
           }
//Pricing 
           //this is a reuable functions for pricing and line totals
           appTotal = (t, nxt)=> roundNum((t+nxt),2); 
           
           newPrice(e){
            const value = this.prepareNumericChange(e, 'price');
            if (value === undefined) return;
            const key = this.numericKey('price', e.target);
                
                let index = this.data.findIndex(prod => prod.Id === e.target.name);
                let targetId = e.target.name; 
                
                this.queueCalculation(()=>{
                if (index < 0 || !this.data[index]) return;
                    this.data[index].Unit_Price__c = value;
                    //this.data[index].Unit_Price__c = Number(this.data[index].Unit_Price__c);
                    //console.log(typeof this.data[index].Unit_Price__c +' unit Type');          
                        
                        if(this.data[index].Unit_Price__c > 0 && this.data[index].Unit_Area__c != '100 Gal'){
                        
                        this.data[index].Margin__c = roundNum((1 - (this.data[index].Unit_Cost__c /this.data[index].Unit_Price__c))*100, 2);
                        this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2);
                        let costs = perProduct(this.data[index].Total_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c, this.data[index].Unit_Area__c);
                        let prodCost = pricePerUnit(this.data[index].Unit_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c,this.data[index].Unit_Area__c);
                        this.data[index].Cost_per_M__c = prodCost.perThousand;
                        this.data[index].Cost_per_Acre__c = prodCost.perAcre;

                        this.prodCostM = prodCost.perThousand;
                        this.prodCostA = prodCost.perAcre;
                        this.prodAreaCost = this.areaAcres * this.costPerAcre; 
                    }else if(this.data[index].Unit_Price__c > 0 && this.data[index].Unit_Area__c === '100 Gal'){
                        let {Rate2__c, Product_Size__c, Spray_Vol_M__c, Apply_Percent__c} = this.data[index];

                        this.data[index].Margin__c = roundNum((1 - (this.data[index].Unit_Cost__c /this.data[index].Unit_Price__c))*100,2)
    
                        if(Spray_Vol_M__c>0 && Rate2__c> 0){
                            let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, this.data[index].Unit_Price__c) 
                       
                           //updateValues
                            this.data[index].Units_Required__c = lvUnits(this.areaSize, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                            this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2); 
       
                            this.data[index].Cost_per_M__c = finished.singleThousand;
                            this.data[index].Cost_per_Acre__c = finished.singleAcre;
                            this.prodCostM = finished.singleThousand;;
                            this.prodCostA = finished.singleAcre;
                            //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                            
                            this.appTotalPrice = appTotal(this.data); 
                            this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                       }
                    }else{
                        this.data[index].Margin__c = 0;                
                        this.data[index].Margin__c = roundNum(this.data[index].Margin__c, 2);
                        this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2);
                        let costs = perProduct(this.data[index].Total_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c, this.data[index].Unit_Area__c);
                        let prodCost = pricePerUnit(this.data[index].Unit_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c,this.data[index].Unit_Area__c);
                        
                        this.data[index].Cost_per_M__c = prodCost.perThousand;
                        this.data[index].Cost_per_Acre__c = prodCost.perAcre;
                        this.prodCostM = prodCost.perThousand;
                        this.prodCostA = prodCost.perAcre;
                        this.prodAreaCost = this.areaAcres * this.costPerAcre;

                    }
                    this.appTotalPrice = appTotal(this.data);
                    this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    
                    let floor = Number(this.data[index].floorPrice)
                    let unitPrice = this.data[index].Unit_Price__c
                    this.handleWarning(targetId, floor, unitPrice, index)
                    }, key)
           }
           newMargin(m){
            const value = this.prepareNumericChange(m, 'margin');
            if (value === undefined) return;
            const key = this.numericKey('margin', m.target);
                
                    let index = this.data.findIndex(prod => prod.Id === m.target.name)
                    // eslint-disable-next-line @lwc/lwc/no-async-operation
                    this.queueCalculation(()=>{
                if (index < 0 || !this.data[index]) return;
                            this.data[index].Margin__c = value;
                            if(1- this.data[index].Margin__c/100 > 0 && this.data[index].Unit_Area__c != '100 Gal'){
                                this.data[index].Unit_Price__c = roundNum(this.data[index].Unit_Cost__c /(1- this.data[index].Margin__c/100), 2)
                                this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2)
                                let costs = perProduct(this.data[index].Total_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c, this.data[index].Unit_Area__c);
                                let prodCost = pricePerUnit(this.data[index].Unit_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c,this.data[index].Unit_Area__c);
                                
                                this.data[index].Cost_per_M__c = prodCost.perThousand;
                                this.data[index].Cost_per_Acre__c = prodCost.perAcre; 
                                this.prodCostM = prodCost.perThousand;
                                this.prodCostA = costs.perAcre;
                                this.prodAreaCost = this.areaAcres * this.costPerAcre;
                                                           
                            }else if(1- this.data[index].Margin__c/100 > 0 && this.data[index].Unit_Area__c === '100 Gal'){
                                let {Rate2__c, Product_Size__c, Spray_Vol_M__c, Apply_Percent__c} = this.data[index];
                                
                                this.data[index].Unit_Price__c = roundNum(this.data[index].Unit_Cost__c /(1- this.data[index].Margin__c/100),2);
                                
                                if(Spray_Vol_M__c>0 && Rate2__c> 0){
                                    let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, this.data[index].Unit_Price__c) 
                               
                                   //updateValues
                                    this.data[index].Units_Required__c = lvUnits(this.areaSize, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                                    this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2); 
               
                                    this.data[index].Cost_per_M__c = finished.singleThousand;
                                    this.data[index].Cost_per_Acre__c = finished.singleAcre;
                                    this.prodCostM = finished.singleThousand;;
                                    this.prodCostA = finished.singleAcre;
                                    //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                                    
                                    this.appTotalPrice = appTotal(this.data); 
                                    this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                               }
                            }else{
                                this.data[index].Unit_Price__c = 0;
                                this.data[index].Unit_Price__c = this.data[index].Unit_Price__c.toFixed(2);
                                this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2);
                                let costs = perProduct(this.data[index].Total_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c, this.data[index].Unit_Area__c);
                                let prodCost = pricePerUnit(this.data[index].Unit_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c,this.data[index].Unit_Area__c);
                               
                                this.data[index].Cost_per_M__c = prodCost.perThousand;
                                this.data[index].Cost_per_Acre__c = prodCost.perAcre;
                                this.prodCostM = prodCost.perThousand;
                                this.prodCostA = prodCost.perAcre;
                                this.prodAreaCost = this.areaAcres * this.costPerAcre;    
                            }
                            this.appTotalPrice = appTotal(this.data); 
                            this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                }, key)
            }   
           

            newApplyPercent(x){
            const value = this.prepareNumericChange(x, 'area');
            if (value === undefined) return;
            const key = this.numericKey('area', x.target);
                    let index = this.data.findIndex(prod => prod.Id === x.target.name)
                    this.queueCalculation(()=>{
                if (index < 0 || !this.data[index]) return;
                        this.data[index].Apply_Percent__c = value;
                        if(this.data[index].Unit_Area__c != '' && this.data[index].Unit_Area__c != null && this.data[index].Unit_Area__c != '100 Gal' ){
                    //console.log('uofm',this.data[index].Unit_Area__c,'rate', this.data[index].Rate2__c,'area size', this.areaSize,'product size', this.data[index].size)
                    this.data[index].Units_Required__c = unitsRequired(this.data[index].Unit_Area__c, this.data[index].Rate2__c, this.areaSize, this.data[index].Product_Size__c, this.data[index].Apply_Percent__c )    
                    this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c,2);
                    let costs = perProduct(this.data[index].Total_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c, this.data[index].Unit_Area__c);
                    let prodCost = pricePerUnit(this.data[index].Unit_Price__c, this.data[index].Product_Size__c, this.data[index].Rate2__c,this.data[index].Unit_Area__c);
                    this.data[index].Cost_per_M__c = prodCost.perThousand;
                    this.data[index].Cost_per_Acre__c = prodCost.perAcre; 
                    this.prodCostM = prodCost.perThousand;
                    this.prodCostA = prodCost.perAcre;
                    this.prodAreaCost = this.areaAcres * this.costPerAcre; 
                    this.treatedAcreage = areaTreated(this.data[index].Product_Size__c,this.data[index].Rate2__c, this.data[index].Unit_Area__c );
                    this.data[index].Acres_Treated__c = this.treatedAcreage
                    this.appTotalPrice = appTotal(this.data);
                    this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    if(this.data[index].isFert){
                        let fert = this.data[index].Product_Type__c === 'Dry' ? calcDryFert(this.data[index].Rate2__c, this.data[index]) : calcLiqFert(this.data[index].Rate2__c, this.data[index]);
                        this.data[index].N__c = fert.n;
                        this.data[index].P__c = fert.p;
                        this.data[index].K__c = fert.k;
                        
                        let totalFert = sumFert(this.data)
                        this.appTotalN = roundNum(totalFert.N__c, 4);
                        this.appTotalP = roundNum(totalFert.P__c, 4);
                        this.appTotalK = roundNum(totalFert.K__c, 4); 
                    } 
                }else if(this.data[index].Unit_Area__c ==='100 Gal'){
                    this.data[index].isLowVol__c = true; 
                    this.data[index].unitAreaStyles = 'slds-col slds-size_2-of-12 lowVolume'
    
                    let {Rate2__c, Product_Size__c, Unit_Price__c, Spray_Vol_M__c, Cost_per_Acre__c, Apply_Percent__c} = this.data[index];
                    if(Spray_Vol_M__c>0 && Rate2__c> 0){
                         let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c) 
                    
                        //updateValues
                        this.data[index].Units_Required__c = lvUnits(this.areaSize, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                        this.data[index].Total_Price__c = roundNum(this.data[index].Units_Required__c * this.data[index].Unit_Price__c, 2);
                         
                         this.data[index].Cost_per_M__c = finished.singleThousand;
                         this.data[index].Cost_per_Acre__c = finished.singleAcre;
                         this.prodCostM = finished.singleThousand;;
                         this.prodCostA = finished.singleAcre;
                         //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                         this.treatedAcreage = finished.acresTreated
                         this.data[index].Acres_Treated__c = finished.acresTreated
                         this.appTotalPrice = appTotal(this.data); 
                         this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    }
    
                   }
                    }, key)
            }

           //for the combo box 
           get unitArea(){
            return [
                {label:'OZ/M', value:'OZ/M'}, 
                {label: 'OZ/Acre', value:'OZ/Acre'},
                {label: 'LB/M', value:'LB/M'},
                {label: 'LB/Acre', value:'LB/Acre'},
                {label:'100 Gal', value:'100 Gal'}
            ];
        }
//Manual Charge specific info. If the rep is using a product that ATS does not carry this will allow them to set those values for name and size here

        manName(e){
            let index = this.data.findIndex(prod => prod.Id === e.target.name) 
            this.data[index].Note_Other__c = e.detail.value;             
        }
        manSize(e){
            this.flushCreateCalculation();
            const value = this.prepareNumericChange(e, 'package');
            if (value === undefined) return;
            let index = this.data.findIndex(prod => prod.Id === e.target.name) 
            this.data[index].Manual_Charge_Size__c = e.detail.value;
            this.data[index].Product_Size__c = Number(e.detail.value);
            if(this.data[index].Rate2__c > 0){
                this.data[index].Units_Required__c = unitsRequired(this.data[index].Unit_Area__c, this.data[index].Rate2__c, this.areaSize, this.data[index].Product_Size__c, this.data[index].Apply_Percent__c  );
                this.appTotalPrice = appTotal(this.data); 
                this.totalCostPerM = roundNum(Object.values(this.data).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
            }    
        }
//handle note 
        prodNote(e){
            let index = this.data.findIndex(prod => prod.Product2Id === e.target.name) 
            this.data[index].Note__c = e.detail.value; 
        }

        removeProd(productId) {
            this.flushCreateCalculation();
            const index = (this.data || []).findIndex(row => row.Product__c === productId);
            if (index < 0) return;
            const removedId = this.data[index].Id;
            for (const keys of [this.invalidNumericKeys, this.calculationErrors]) {
                for (const key of keys.keys()) if (key.endsWith(`:${removedId}`)) keys.delete(key);
            }
            this.data = this.data.filter((row, rowIndex) => rowIndex !== index);
            this.appTotalPrice = appTotal(this.data);
            this.totalCostPerM = this.insertCostPerM;
            const fertility = sumFert(this.data);
            this.appTotalN = roundNum(Number(fertility.N__c) || 0, 4);
            this.appTotalP = roundNum(Number(fertility.P__c) || 0, 4);
            this.appTotalK = roundNum(Number(fertility.K__c) || 0, 4);
            this.showProdInfo = false;
            this.goodPricing = this.isDropShip ? false : !checkPricing(this.data);
            this.dispatchEvent(new CustomEvent('price', {detail: this.goodPricing}));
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
               if (this.compact) {
                   const inputs = [...this.template.querySelectorAll('.mobile-number')];
                   const valid = inputs.every(input => { input.reportValidity(); return input.readOnly || (input.value !== '' && input.checkValidity()); });
                   if (!valid) return false;
                   if (!this.data?.length) { this.dispatchEvent(new ShowToastEvent({ title: 'No products', message: 'Select at least one product before saving.', variant: 'warning' })); return false; }
               }
               
               try {
                   this.flushCreateCalculation();
                   if (this.invalidNumericKeys.size) throw new Error('Complete the numeric fields before saving.');
                   if (this.calculationErrors.size) throw this.calculationErrors.values().next().value;
               } catch (error) { this.showCalculationError(error); return false; }
               this.loaded = false; 
               let note = this.oppNote.length > 0 ? this.oppNote : '';
               this.dispatchEvent(new CustomEvent('save',{
                    detail: [this.data, note, this.isDropShip, this.tankSize,this.uMValue,this.sprayVol ]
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
        setWarningColor(id, color) {
            for (const attr of ['data-id', 'data-margin']) {
                const element = this.template.querySelector(`[${attr}="${id}"]`);
                if (element) element.style.color = color;
            }
        }
        handleWarning = (targ, flr, price, ind)=>{
            if(this.isDropShip){
                return;
            }else{
                if(price>=flr){        
                    this.setWarningColor(targ, "black");
                    
                    this.data[ind].goodPrice = true; 
                   
                }else if(price<flr){
                    this.setWarningColor(targ, "red");
                    
                    this.data[ind].goodPrice = false;
                }
                //seems backward but using a disable btn on the productTable. So if it's bad I need to return a true so the button is disabled. 
                this.goodPricing = checkPricing(this.data) === true ? false : true;
                
                    this.dispatchEvent(new CustomEvent('price',{
                        detail: this.goodPricing
                    })); 
            }
        }
priceBookName
        hiMouse(e){
            const index = this.data?.[Number(e.currentTarget?.dataset?.code)];
            if (!index) return;
            this.showProdInfo = true;
            //console.log(index);
            this.productName = index.Product_Name__c;
            this.productCost = index.agency ? 'Agency' : index.Unit_Cost__c;
            this.priceBookName = index.altPriceBookName__c;
            this.levelOne = index.levelOne;
            this.levelTwo = index.levelTwo;
            this.prodFloor = index.floorPrice; 
            this.prodCostM =  index.Cost_per_M__c ? index.Cost_per_M__c : perProduct(index.Total_Price__c, index.Product_Size__c, index.Rate2__c, index.Unit_Area__c).perThousand;
            this.prodCostA =  index.Cost_per_Acre__c ? index.Cost_per_Acre__c : perProduct(index.Total_Price__c, index.Product_Size__c, index.Rate2__c, index.Unit_Area__c).perAcre;
            this.treatedAcreage = index.Acres_Treated__c;
            this.prodN = index.N__c;
            this.prodP = index.P__c;
            this.prodK = index.K__c; 
        }
isDropShip = false; 
        handleDropShip(evt){
            evt.preventDefault();
            this.isDropShip = evt.target.checked;
            if(this.isDropShip && this.goodPricing){
                this.dispatchEvent(new CustomEvent('price',{
                    detail: false
                }));
            }
        }
        sprayVol;
        uMValue;
        tankSize;  
        get options() {
            return [
                { label: 'M', value: 'M' },
                { label: 'Acre', value: 'Acre' }
                
            ];
        }
        //value={tankSize} step="0.01" onchange={setTankSize}
        setVolume(x){
            this.sprayVol = x.detail.value; 
        }
    
        setUoM(x){
            this.uMValue = x.detail.value; 
        }
        setTankSize(x){
            this.tankSize = x.detail.value; 
        }

    insertInfoExpanded = false;
    get insertWorkspaceClass() { return this.insertInfoExpanded ? 'insert-workspace with-information' : 'insert-workspace'; }
    get insertInfoLabel() { return this.insertInfoExpanded ? 'Hide product information' : 'Pricing, fertility & notes'; }
    get insertCostPerM() {
        const area = Number(this.areaSize);
        const total = Number(this.appTotalPrice);
        return area > 0 && Number.isFinite(total) ? roundNum(total / (area / 1000), 2) : 0;
    }
    toggleInsertInformation() {
        this.insertInfoExpanded = !this.insertInfoExpanded;
        if (this.insertInfoExpanded && !this.showProdInfo && this.data?.length) this.hiMouse({currentTarget:{dataset:{code:'0'}}});
    }
    openInsertDetails(event) {
        this.insertInfoExpanded = true;
        this.hiMouse(event);
    }

}
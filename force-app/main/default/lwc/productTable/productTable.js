import { updateRecord } from 'lightning/uiRecordApi';
import { LightningElement, wire, track, api } from 'lwc';
import inlineView from './planner.html';
import legacyView from './productTable.html';
import { errorMessage } from 'c/programPlannerModel';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { APPLICATION_SCOPE,MessageContext, publish, subscribe, unsubscribe} from 'lightning/messageService';
import Program_Builder from '@salesforce/messageChannel/Program_Builder__c';
import areaInfo from '@salesforce/apex/appProduct.areaInfo';
import addApplication from '@salesforce/apex/addApp.addApplication';
import addProducts from '@salesforce/apex/addApp.addProducts';
import multiInsert from '@salesforce/apex/addApp.multiInsert';
import {pref} from 'c/programBuilderHelper';
//this gets the avaliable price books must pass account id
import getPriceBooks from '@salesforce/apex/getPriceBooks.getPriceBookIds';
//this returns either a set of price book id's or array of objects of all the avaliable price books for the account in order of priority. Standard is always there
import { priorityPricing} from 'c/helperOMS';

/* https://developer.salesforce.com/docs/component-library/documentation/en/lwc/lwc.reference_salesforce_modules */
export default class ProductTable extends LightningElement {
    @api inline = false;
    @api compact = false;
    @api get isSaving() { return this.saving; }
    get createClass() { return this.compact ? 'planner-create compact' : 'planner-create'; }
    @api plannerAreaId;
    @api plannerAreaName;
    @api plannerAccountId;
    loading = false;
    saving = false;
    loadError;
    render() { return this.inline ? inlineView : legacyView; }
    get nextLabel() { return this.productRates ? 'Save Application' : 'Next'; }
    get stepLabel(){ return this.dateName ? 'Application details' : this.productList ? 'Select products' : 'Rates and pricing'; }
    get showSave(){return this.stepLabel === 'Rates and pricing';}
    get nextDisabled() { return this.disableBtn || this.loading || this.saving || Boolean(this.loadError); }
    async openFromWorkspace() {
        this.exposed = true;
        this.loading = true;
        this.areaId = this.plannerAreaId;
        this.areaSelected = this.plannerAreaName;
        this.accId = this.plannerAccountId;
        try { await this.handleArea(this.areaId); this.dateName = true; }
        catch (error) { this.loadError = errorMessage(error); }
        finally { this.loading = false; }
    }
    //controls what component is up
    exposed = false;
    dateName = false;
    productList = false; 
    productRates = false;
    subscritption = null;
    disableBtn = false; 
    //firstApp = true; 
    //searching product table 
    areaSelected;
    areaId;  
    ornamental; 
    count = 0; 
    //App Info
    appName;
    appDate;
    interval;
    numbApps;
    daysApart;
    customInsert = false; 
    currentStage = 'appInfo'
    applicationNote; 
    dropShip;
    accId; 
    //if an application is the first of a multi-insert
    parApp; 
    //tank size and volume
    tankSize;
    totalSprayVol;
    sprayMeasurement; 
   @track selectedProducts = []; 

    @wire(MessageContext)
        messageContext; 
//subscribe to message channel
        subscribeToMessage(){
            if(!this.subscritption){
                this.subscritption = subscribe(
                    this.messageContext,
                    Program_Builder,
                    (message) => this.handleMessage(message),
                    {scope: APPLICATION_SCOPE}
                );
            }
        }
//handle the message
//then call get the area info for the product conversions 
        handleMessage(message){
            if (this.inline || !message.connector || !message.areaId) return;
            this.exposed = message.connector;
            this.areaSelected = message.message; 
            this.dateName = true;
            this.areaId = message.areaId;
            this.accId = message.accountId; 
            //control flow for when trying to call refresh apex
            //if an issue look at the reset below I changed to undefined used to be ''
            if(this.areaId){
               this.handleArea(this.areaId);
               
            }
        }
//life cycle hooks
        unsubscribeFromMessageChannel(){
                if (this.subscritption) unsubscribe(this.subscritption);
                this.subscritption = null; 
        }

        connectedCallback(){
            if (this.inline) this.openFromWorkspace(); else this.subscribeToMessage();
        }
        disconnectedCallback(){
            this.unsubscribeFromMessageChannel(); 
        }
        move(stage){
            if (this.loading || this.saving) return;
            stage = this.currentStage;
            if(!this.ornamental){
                switch(stage){
                    case 'appInfo':
                        let go = this.template.querySelector('c-app-name-date').next();
                        go ? this.currentStage = 'selectProd' : '';
                        break;
                    case 'selectProd':
                        let ok = this.template.querySelector('c-app-select-prod').next();
                        
                        ok ? this.currentStage = 'ratePrice' :'';
                        break;
                    case 'ratePrice':
                        let final = this.template.querySelector('c-app-rate-price').save();
                        final ? this.currentStage = 'appInfo': '';
                        break;
                    default:
                        break;
                }
            }else{
                switch(stage){
                    case 'appInfo':
                        let go = this.template.querySelector('c-app-name-date').next();
                        go ? this.currentStage = 'ornSelectProd' : '';
                        break;
                    case 'ornSelectProd':
                        let ok = this.template.querySelector('c-app-select-prod').next();
                        
                        ok ? this.currentStage = 'ornRatePrice' :'';
                        break;
                    case 'ornRatePrice':
                        let final = this.template.querySelector('c-orn-app-rate-price').save();
                        final ? this.currentStage = 'appInfo': '';
                        break;
                    default:
                        break;
                }
            }       
        }

        upperSaveBTN(){
             this.template.querySelector('c-app-rate-price').save();
        }
    //pricebooks in order. because the helper returns a set() you need to spread out to array. 
    pbIds; 
        //get area info for the product calculations
       async handleArea(x){  
            let resp = await areaInfo({ai:x})
            let priceBooks = await getPriceBooks({accountId: this.accId});
            let pbInfo = await priorityPricing(priceBooks);
            //returns a SET() need to spread them out into an array before passing over. 
                this.pbIds = [...pbInfo.priceBookIdArray]; 
                this.areaSQft = resp[0].Area_Sq_Feet__c
                this.areaUM = resp[0].Pref_U_of_M__c
                this.ornamental = resp[0].Pref_U_of_M__c === '100 Gal' ? true : false; 
                this.sprayVol = resp[0].Required_Gallons__c;
            
            }
//how to call a function from a child comp. if tracking values in parent 
    // search(){
    //      //this.template.querySelector('c-app-product-list').searchProd(this.searchKey, this.pf, this.cat);
    //      this.template.querySelector('c-app-select-prod').searchProd(this.searchKey, this.pf, this.cat);   
    // }

//close modal
    closeModal(){
        if (this.saving) return;
        if (this.inline) this.dispatchEvent(new CustomEvent('close'));
        this.exposed = false; 
        //for now I have to turn both off. May make sense to either A. clear all values in the components first
        this.dateName = false;
        this.productList = false; 
        this.productRates = false; 
        this.currentStage = 'appInfo'; 
    }
    nextProdList(){
        this.dateName = false;
        this.productList = true; 
    }

    //set Name Date get values from appNameDate
    setNameDate(mess){
        this.appName = mess.detail.name;
        this.appDate = mess.detail.date;
        this.numbApps = mess.detail.numb;
        this.interval = mess.detail.spread;
        this.dateName = false;
        this.productList = true; 
        this.parApp = mess.detail.spread != 'once'? true : false;  
    }

    //gathers products from appSelectProd then maps over to set values for the appRatePrice that are need for the math functions
    //the pref uses the above function to set the unit of measure automatically for the user
    gatherProducts(mess){
        this.productList = false;
        this.productRates = true; 
        
         this.selectedProducts = mess.detail.map(item=>{
            console.log(
    'Incoming chemical loads:',
    JSON.stringify(item.chemicalLoads)
);
            return {...item,
               Product__c: item.Product__c,
               Product_Name__c: item.Name,   
               Rate2__c: 0,
               Application__c: '',
               Note__c: '' ,
               Units_Required__c: 1,
               Apply_Percent__c: 100, 
               Unit_Area__c: pref(this.areaUM, item.Product_Type__c),  
               Unit_Price__c: item.agency ? item.floorPrice : item.UnitPrice,
               Unit_Cost__c: item.unitCost, 
               altPriceBookId__c: item.alt_PB_Id,
               altPriceBookName__c: item.alt_PB_Name,
               altPriceBookEntryId__c: item.alt_PBE_Id,
               Margin__c: item.agency ? "" : item.margin, 
               Total_Price__c: item.agency ? item.floorPrice : item.UnitPrice,
               size: item.size,
               allowEdit: item.agency ? true : false,
               Area__c: '',
               chemLoad: item.chemicalLoads ??[], 
               isFert: item.isFert,
               galLb: item.galWeight,
               btnLabel:'Add Note',
               btnValue: 'Note',
               showNote: false,
               Spray_Vol_M__c: '',
               unitAreaStyles: 'slds-col slds-size_2-of-12', 
               isLowVol__c:false, 
               costM:'',
               costA:'',
               url: item.labelURL,
               Note_Other__c:'', 
               Manual_Charge_Size__c: 0,
               url: item.labelURL,
               sprayVolume: this.ornamental ? this.sprayVol: 0,
               Cost_per_100__c:'',
               Cost_per_Gallon__c:'', 
               manCharge: item.Name.toLowerCase().includes('manual charge')
            }
        } );
    }
    async save(prod) {
        if (this.saving) return;
        this.saving = true;
        const [products, note, directShip, tankSize, measurement, volume, ornamentalGallons] = prod.detail;
        const params = {
            appName: this.appName, appArea: this.areaId, appDate: this.appDate,
            appNote: note, parentApp: this.parApp, ds: directShip,
            tankSize, measurement, volume
        };
        // Strip client-only chemical arrays; retain the flattened App_Product__c fields.
        const productsToSave = products.map(item => {
            const { chemicalLoads, chemLoad, ...appProduct } = item;
            return appProduct;
        });
        try {
            const header = await addApplication({ wrapper: params });
            this.appId = header.Id;
            if (this.ornamental && ornamentalGallons !== undefined) {
                await updateRecord({fields: {Id: header.Id, Finished_Spray_Gallons__c: Number(ornamentalGallons)}});
            }
            //save products. 
            const lines = productsToSave.map(line => ({ ...line, Application__c: header.Id }));
            await addProducts({ products: JSON.stringify(lines) });
            if (this.interval !== 'once') {
                await multiInsert({ appId: header.Id, occurance: this.numbApps, daysBetween: this.interval });
            }
            this.dispatchEvent(new ShowToastEvent({ title: 'Success', message: 'Application created: ' + this.appName, variant: 'success' }));
            this.saving = false;
            if (this.inline) this.dispatchEvent(new CustomEvent('saved'));
            else publish(this.messageContext, Program_Builder, { updateTable: true });
            this.closeModal();
        } catch (error) {
            // A header can exist if a later write failed. Close the draft to avoid duplicate retry inserts.
            const partial = this.appId ? ' An application header was created. Review it before creating another application.' : '';
            this.dispatchEvent(new ShowToastEvent({ title: 'Application creation did not complete', message: errorMessage(error) + partial, variant: 'error' }));
            this.saving = false;
            if (this.appId) {
                if (this.inline) this.dispatchEvent(new CustomEvent('saved'));
                else publish(this.messageContext, Program_Builder, { updateTable: true });
                this.closeModal();
            }
        } finally { this.saving = false; }
    }

    badPrice(prod){
        this.disableBtn = prod.detail;
    }
}
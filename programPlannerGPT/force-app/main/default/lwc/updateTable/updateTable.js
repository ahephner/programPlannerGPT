import { LightningElement, wire, api } from 'lwc';
import inlineView from './planner.html';
import legacyView from './updateTable.html';
import LightningConfirm from 'lightning/confirm';
import { errorMessage } from 'c/programPlannerModel';
import { APPLICATION_SCOPE,MessageContext, publish, subscribe, unsubscribe} from 'lightning/messageService';
import Program_Builder from '@salesforce/messageChannel/Program_Builder__c';
import getAreas from '@salesforce/apex/appProduct.getAreas';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { getRecord } from 'lightning/uiRecordApi';
import AREA from '@salesforce/schema/Application__c.Area__c';
import SQFT from '@salesforce/schema/Application__c.Area__r.Area_Sq_Feet__c';
import PREFMEASURE from '@salesforce/schema/Application__c.Area__r.Pref_U_of_M__c';
import addProducts from '@salesforce/apex/addApp.addProducts';
import cloneSingleApp from '@salesforce/apex/cpqProgramClone.cloneSingleApp';
const fields = [AREA, SQFT, PREFMEASURE];


export default class UpdateTable extends LightningElement {
    @api recordId;
    updateExposed = false;
    loaded = false;
    showCopyDate = false; 
    subscritption = null; 
    upProdTable = false;
    showButton = true; 
    @api appId;
    @api inline = false;
    @api compact = false;
    appTotal;
    costPerThousand;
    get saveLabel() { return this.compact && this.buttonText === 'Save' ? 'Save Changes' : this.buttonText; }
    get editorClass() { return this.compact ? 'planner-editor compact' : 'planner-editor'; }
    get hasTotals() { return this.appTotal !== undefined; }
    handleTotals(event) { this.appTotal = event.detail.total; this.costPerThousand = event.detail.perThousand; }
    loadError;
    saving = false;
    @api get isSaving() { return this.saving; }
    get saveDisabled() { return this.disableBtn || this.saving; }
    handleBusy(event) { this.saving = event.detail; }
    searchOpened() { this.showButton = false; this.buttonText = 'Done'; }
    searchClosed() { this.showButton = true; this.buttonText = 'Save'; }
    saved = false;

    render() { return this.inline ? inlineView : legacyView; }
    @api get hasUnsavedChanges() {
        if (!this.inline) return false;
        const selector = this.ornamental ? 'c-update-ornamental-rate-price' : 'c-update-rate-price';
        return Boolean(this.template.querySelector(selector)?.hasUnsavedChanges);
    }

    selectedProducts = [];
    areaId;
    sqFt; 
    ornamental; 
    areaOptions=[]
    buttonText = 'Save';
    disableBtn = false; 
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
        if (this.inline || !message.updateProdTable || !message.appId) return;
        //console.log('handling new' +message.updateProd);
        this.updateExposed = message.updateProdTable;
        this.appId = message.appId; 
        this.upProdTable = message.updateProd; 
        this.addProduct = message.addProd; 
        this.loaded = true;
        this.buttonText = 'Save';
        this.areaOptions = message.areaArray; 
    }
//life cycle hooks
    unsubscribeFromMessageChannel(){
            if (this.subscritption) unsubscribe(this.subscritption);
            this.subscritption = null; 
    }

    connectedCallback(){
        if (this.inline) {
            this.updateExposed = true;
            this.upProdTable = true;
        } else { this.subscribeToMessage(); }
    }
    disconnectedCallback(){
        this.unsubscribeFromMessageChannel(); 
    }
   
//get the areaInfo need for making calculations in the pricing
@wire(getRecord,{recordId:'$appId', fields: fields})
wiredareaInfo({error,data}){
    if (error) {
        this.loadError = errorMessage(error);
        this.loaded = true;
        let message = 'Unknown error';
        if (Array.isArray(error.body)) {
            message = error.body.map(e => e.message).join(', ');
        } else if (typeof error.body.message === 'string') {
            message = error.body.message;
        }
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Error loading contact',
                message,
                variant: 'error',
            }),
        );
    }else if(data){
        //console.log(data.fields.Area__r.value.fields.Area_Sq_Feet__c.value);
        this.sqFt = data.fields.Area__r.value.fields.Area_Sq_Feet__c.value;
        this.areaId = data.fields.Area__c.value;
        let prefMeasure = data.fields.Area__r.value.fields.Pref_U_of_M__c.value
        this.ornamental = prefMeasure === '100 Gal';
        this.loadError = undefined;
        this.loaded = true;        

    }
}
    
    addProducts(){
        this.buttonText = 'Done';
        this.showButton = false; 
        if(!this.ornamental){
            this.template.querySelector('c-update-rate-price').addProducts();
        }else{
            this.template.querySelector('c-update-ornamental-rate-price').addProducts();
        }
    }
    copyApp(){
        this.showCopyDate = true; 
    }

    closeDatePicker(){
        this.showCopyDate = false; 
    }

    async copyProgram(x){
        this.loaded = false; 
        let dateUpdate = x.detail.date;
        let areaid = x.detail.area 
        this.showCopyDate = false; 
        let mess = await cloneSingleApp({appId: this.appId, copyDate: dateUpdate, aId: areaid});
        if(mess === 'success'){
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Success', 
                    message: 'App Copied!', 
                    variant: 'success'
                }) 
            );
            this.tellTable()
            this.closeModal()
        }else if(mess!= 'sucess'){
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Error deleting record',
                    message: JSON.stringify(mess),
                    variant: 'error'
                })
            ) 
        } 
        this.loaded = true; 
    }
    handleNext(){
        if (this.saving) return;
        let txt = this.buttonText; 
       
        if(!this.ornamental){
            switch (txt) {
                case 'Save':
                    this.showButton = true; 
                    this.template.querySelector('c-update-rate-price').evalUpdate();
                    break;
                case 'Done':
                    this.showButton = true;
                    this.buttonText = 'Save';
                    this.template.querySelector('c-update-rate-price').closeAdd();
                    break
                default:
                    break;
            }
        }else{
            switch (txt) {
                case 'Save':
                    this.showButton = true; 
                    this.template.querySelector('c-update-ornamental-rate-price').update();
                    break;
                case 'Done':
                    this.showButton = true;
                    this.buttonText = 'Save';
                    this.template.querySelector('c-update-ornamental-rate-price').closeAdd();
                    break
                default:
                    break;
            }
        }

    }

    save(products){
        this.loaded = false; 
        const prod = JSON.stringify(products.detail);
        
        addProducts({products:prod})
            .then(()=>{
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Success',
                        message: 'Application updated '+ this.appName,
                        variant: 'success',
                    }),
                );
                this.addPrice = false; 
                this.selectedProducts = [];
                this.closeModal();
            }).catch((error)=>{
                console.log(JSON.stringify(error))
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Error adding app',
                        message: JSON.stringify(error),
                        variant: 'error'
                    }) 
                ) 
                this.addPrice = false; 
                this.selectedProducts = [];
                this.closeModal(); 
            })
    }
    tellTable(){
        this.saved = true;
        if (this.inline) { this.dispatchEvent(new CustomEvent('saved')); return; }
        const payload = {
            updateTable: true
        }
        publish(this.messageContext, Program_Builder, payload); 
    }

    async closeModal(){
        if (this.inline && this.hasUnsavedChanges) {
            const discard = await LightningConfirm.open({ message: 'Discard unsaved changes?', label: 'Unsaved changes', variant: 'header' });
            if (!discard) return;
        }
        if (this.inline) this.dispatchEvent(new CustomEvent('close'));
        this.updateExposed = false;  
        this.showButton = true;
        this.buttonText = 'Save'; 
        this.disableBtn = false;
    }

    badPrice(prod){
        this.disableBtn = prod.detail;
    }
}
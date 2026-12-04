import { LightningElement, api, track } from 'lwc';
import compactView from './compact.html';
import legacyView from './makeOrder.html';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { errorMessage } from 'c/programPlannerModel';
import insertOpp from '@salesforce/apex/programToOpportunity.createOpp';
import insertProd from '@salesforce/apex/programToOpportunity.createOppProduct';
import markApps from '@salesforce/apex/programToOpportunity.markApps';
//import readProds from '@salesforce/apex/programToOpportunity.jsMerge';
const columns = [
    { label: 'Name', fieldName: 'Name' },
    { label: 'Area', fieldName: 'Area_Name__c', sortable: "true" },
    { label: 'Date', fieldName: 'Date__c', sortable: "true"},
    {label: 'Total Price', 
    fieldName:'Total_Price_ap__c', 
    type:'currency',
    sortable:'true',
    cellAttributes: { alignment: 'center' }}
]
export default class MakeOrder extends LightningElement {
    @api compact = false;
    conversionFailed = false;
    render() { return this.compact ? compactView : legacyView; }
    get converting() { return this.conversionStarted && !this.softLoad && !this.conversionFailed; }
    get selectedRowIds() { return this.selection.map(app => app.Id); }
    get mobileRows() {
        const ids = new Set(this.selection.map(app => app.Id));
        return (this.data || []).map(app => ({ ...app, selected: ids.has(app.Id) }));
    }
    handleMobileSelection(event) {
        const ids = new Set(this.selection.map(app => app.Id));
        if (event.target.checked) ids.add(event.target.dataset.id); else ids.delete(event.target.dataset.id);
        this.getSelectedApp({ detail: { selectedRows: this.data.filter(app => ids.has(app.Id)) } });
    }
    @api recordId
    @track data; 
    @api apps;
    @track selection = [];
    conversionStarted = false;
    get convertDisabled() { return this.conversionStarted || !this.selection.length; }
    loaded = true; 
    columns = columns; 
    totalprice = 0.00
    link;
    softLoad;
    msg; 
    sliderValue;
    connectedCallback(){
        this.data = [...(this.apps || [])]
        console.log(this.data)
    }
    
    getSelectedApp(e){
        this.selection = e.detail.selectedRows
        this.totalprice = this.selection.reduce((x,y)=>{
            return x + y.Total_Price_ap__c; 
        },0)

    }
    
    getDetails(){
        this.loaded = false
        let toOrder = []; 
        for(let i = 0; i<this.selection.length; i++){
            toOrder.push(this.selection[i].Id);
        }
        
        return toOrder; 
    }
    async convert(){
        if (this.convertDisabled) return;
        this.conversionStarted = true;
        try {
        this.loaded = false; 
        this.msg = 'Gathering Info'
        this.sliderValue = 25;
        let orders = this.getDetails();
        this.sliderValue = 50;
        this.msg = 'Saving Header Info'
        let opp = await insertOpp({progId: this.recordId})
        this.sliderValue = 75;
        this.msg = 'Saving Product Info';
        let saveProd = await insertProd({oppId: opp, appIds:orders}) 
        this.sliderValue = 80
        this.msg = 'Marking Applications'
        let markApp = await markApps({appId: orders})
        this.sliderValue = 100; 
        //let prodsOnly = await readProds({oppId: opp, appIds:orders});
       
        //sandbox
        //this.link = `https://advancedturf--full.lightning.force.com/lightning/r/Opportunity/${opp}/view`;
        //full
        this.link = `/lightning/r/Opportunity/${opp}/view`
        this.softLoad = true;
        } catch (error) {
            this.conversionFailed = true;
            this.msg = 'Conversion did not complete. Close this window and review existing opportunities before retrying.';
            this.dispatchEvent(new ShowToastEvent({ title: 'Order conversion did not complete', message: errorMessage(error) + ' Review the program and any created opportunity before retrying.', variant: 'error' }));
        }
        }
    // @api
    // get apps(){
    //     return this.data; 
    // }
    // set apps(value){
    //     this.data = value; 
    // }
    closeMe(){
        this.dispatchEvent(new CustomEvent('close')); 
    }
     //handle table sorting sorting
 //Grabbed this from a salesforce example
 handleSortdata(event) {
    // field name
    this.sortBy = event.detail.fieldName;

    // sort direction
    this.sortDirection = event.detail.sortDirection;

    // calling sortdata function to sort the data based on direction and selected field
    this.sortData(event.detail.fieldName, event.detail.sortDirection);
}

sortData(fieldname, direction) {
    // serialize the data before calling sort function
    let parseData = JSON.parse(JSON.stringify(this.data));

    // Return the value stored in the field
    let keyValue = (a) => {
        return a[fieldname];
    };

    // cheking reverse direction 
    let isReverse = direction === 'asc' ? 1: -1;

    // sorting data 
    parseData.sort((x, y) => {
        x = keyValue(x) ? keyValue(x) : ''; // handling null values
        y = keyValue(y) ? keyValue(y) : '';

        // sorting values based on direction
        return isReverse * ((x > y) - (y > x));
    });

    // set the sorted data to data table data
    this.data = parseData;

}
}
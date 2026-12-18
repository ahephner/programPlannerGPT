import { LightningElement, api, track } from 'lwc';
import FORM_FACTOR from '@salesforce/client/formFactor';
import {roundNum, unitsRequired, totalUsed, pricePerUnit, lowVolume, lvUnits,calcDryFert, calcLiqFert, areaTreated, appTotal, calculateChemicalRates, mapChemicalFields} from 'c/programBuilderHelper';
import {checkPricing} from 'c/helper';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import updateProducts from '@salesforce/apex/addApp.updateProducts'
import allAppProducts from '@salesforce/apex/appProduct.allAppProducts';
import SearchContact from 'c/searchContactAddress'
const DELAY = 300;
export default class ProductIntelligence extends LightningElement {
    get isMobile() { return FORM_FACTOR === 'Small' || FORM_FACTOR === 'Medium'; }
    get isDesktop() { return !this.isMobile; }
    get layoutClass() { return this.isMobile ? 'intelligence mobile-layout' : 'intelligence'; }
    get mobileProductList() { return this.productList.filter(option => option.value !== 'search'); }

    renderedCallback() {
        // Native select uses the DOM value property, not a combobox value attribute.
        if (!this.isMobile) return;
        for (const select of this.template.querySelectorAll('select[data-current-value]')) {
            const value = select.dataset.currentValue ?? '';
            if (select.value !== value) select.value = value;
        }
    }
    products = [];
    @api recordId; 
    loaded; 
    prodFilterValue;
    productList = [];
    allProds = [];
   @track displayProds = []; 
    showHeader = false; 
    updateAll = false; 
    areaSizeM;
    areaAcres; 
    aboveFloorPrice;
    allAboveFloorPrice;
    get hasSelectedProduct() { return this.showHeader && Boolean(this.displayProds?.length); }
    get applicationCount() { return this.displayProds?.length ?? 0; }
    get editedCount() { return (this.displayProds || []).filter(line => line.flag === true).length; }
    get headFloorLabel() { return this.headFloor === 'Agency' ? 'Agency' : (this.headFloor == null ? '—' : '$' + this.headFloor); }
    pendingEdits = new Map();
    invalidRateInputs = new Set();
    saving = false;
    bulkChanges = new Set();

    // Keep each edit independent so a quick price change cannot cancel a rate edit.
    queueEdit(key, callback, delay) {
        const old = this.pendingEdits.get(key);
        if (old) clearTimeout(old.timer);
        const timer = setTimeout(() => this.flushEdits(key), delay);
        this.pendingEdits.set(key, { timer, callback });
    }
    flushEdits(key) {
        const keys = key === undefined ? [...this.pendingEdits.keys()] : [key];
        for (const k of keys) {
            const edit = this.pendingEdits.get(k);
            if (!edit) continue;
            clearTimeout(edit.timer);
            this.pendingEdits.delete(k);
            edit.callback();
        }
    }
    disconnectedCallback() {
        for (const edit of this.pendingEdits.values()) clearTimeout(edit.timer);
        this.pendingEdits.clear();
        this.invalidRateInputs.clear();
    }
    getChemicalLoads(product) {
        if (!product) return undefined;
        return ['Chem_Load__r', 'Chem_Load_2__r', 'Chem_Load_3__r', 'Chem_Load_4__r']
            .map(key => product[key] ?? (product[key.replace('__r', '__c')] ? { Id: product[key.replace('__r', '__c')] } : null))
            .filter(chem => chem != null)
            .map((chem, index) => ({
                chemLoadId: chem.Id ?? chem.Chemical__c ?? `chem-${index}`,
                chemicalId: chem.Chemical__c,
                chemicalName: chem.Chemical_Name__c,
                load: chem.Load__c,
                aiPerLB: chem.AI_Per_LB__c,
                measurementBasis: chem.Measurement_Basis__c || 'AI',
                acidEquivalent: chem.Acid_Equivalent__c ?? null,
                aePerLB: chem.AE_Per_LB__c ?? null,
                aePerGallon: chem.AE_Per_Gallon__c ?? null
            }));
    }
    savedChemicalRates(line) {
        const validAmount = value => value != null && value !== '' &&
            Number.isFinite(Number(value)) && Number(value) >= 0;
        return [
            ['A_I_Chemical__c', 'A_I_Name__c', 'A_I_lbs_acre__c', 'A_E_lbs_acre__c', 'Measurement_Basis__c'],
            ['Second_A_I_Chemical__c', 'Second_A_I__c', 'Second_A_I_lbs_acre__c', 'Second_A_E_lbs_acre__c', 'Second_Measurement_Basis__c'],
            ['Third_A_I_Chemical__c', 'Third_A_I__c', 'Third_A_I_lbs_acre__c', 'Third_A_E_lbs_acre__c', 'Third_Measurement_Basis__c'],
            ['Fourth_A_I_Chemical__c', 'Fourth_A_I__c', 'Fourth_A_I_lbs_acre__c', 'Fourth_A_E_lbs_acre__c', 'Fourth_Measurement_Basis__c']
        ].map(([id, name, ai, ae, basis], index) => {
            const aiValid = validAmount(line[ai]);
            const aeValid = validAmount(line[ae]);
            const measurementBasis = line[basis] || 'AI';
            const reportingCalculationValid = measurementBasis === 'AE' ? aeValid : measurementBasis === 'AI' && aiValid;
            return {
                chemLoadId: `saved-${index}`,
                chemicalId: line[id],
                chemicalName: line[name],
                measurementBasis,
                aiPerAcre: aiValid ? Number(line[ai]) : null,
                aiPerM: aiValid ? Number(line[ai]) / 43.56 : null,
                calculationValid: aiValid,
                calculationError: aiValid ? null : 'Saved A.I. rate unavailable',
                aePerAcre: aeValid ? Number(line[ae]) : null,
                aePerM: aeValid ? Number(line[ae]) / 43.56 : null,
                aeCalculationValid: aeValid,
                aeCalculationError: !aeValid && measurementBasis === 'AE' ? 'Saved A.E. rate unavailable' : null,
                reportingCalculationValid,
                reportingPerAcre: reportingCalculationValid ? Number(line[measurementBasis === 'AE' ? ae : ai]) : null
            };
        }).filter(chem => chem.chemicalId || chem.chemicalName);
    }
    rowArea(line) { return Number(line.Application__r?.Area__r?.Area_Sq_Feet__c ?? this.areaSizeM); }
    rateBasis(line) {
        return JSON.stringify([line.Rate2__c == null || line.Rate2__c === '' ? null : Number(line.Rate2__c),
            line.Unit_Area__c, line.Unit_Area__c === '100 Gal' ? Number(line.Spray_Vol_M__c) : null]);
    }
    initializeChemicalRates(line) {
        line.chemicalLoads = this.getChemicalLoads(line.Product__r) ?? [];
        line.chemicalRateBasis = this.rateBasis(line);
        const saved = this.savedChemicalRates(line);
        line.chemicalRateDisplay = saved.length ? saved : this.calculateLineChemicals(line);
        line.chemicalOriginalDisplay = line.chemicalRateDisplay;
        line.chemicalOriginalFields = Object.fromEntries(Object.keys(mapChemicalFields([])).map(key => [key, line[key] ?? null]));
        return line;
    }
    calculateLineChemicals(line) {
        if (!line.chemicalLoads?.length && this.savedChemicalRates(line).length) {
            return [{ chemLoadId: 'missing', chemicalName: 'Active ingredient', calculationValid: false,
                calculationError: 'Current formulation is unavailable', reportingCalculationValid: false }];
        }
        return calculateChemicalRates(line, {
            sprayVol: line.Spray_Vol_M__c,
            productType: line.Product__r?.Product_Type__c,
            galWeight: line.galLb
        });
    }
    invalidChemical(chem) {
        return !chem.chemicalId || !chem.chemicalName ||
            chem.calculationValid !== true || chem.reportingCalculationValid !== true ||
            (chem.measurementBasis === 'AE' && chem.aeCalculationValid !== true) ||
            (chem.aeCalculationError != null && chem.aeCalculationValid !== true);
    }
    refreshChemicalRates(line) {
        // Preserve snapshots unless application-rate inputs actually changed.
        if (!line.chemicalRefreshRequested && this.rateBasis(line) === line.chemicalRateBasis) {
            line.chemicalRateDisplay = line.chemicalOriginalDisplay;
            Object.assign(line, line.chemicalOriginalFields);
            return;
        }
        const calculated = this.calculateLineChemicals(line);
        line.chemicalRateDisplay = calculated;
        if (calculated.some(chem => this.invalidChemical(chem))) return;
        Object.assign(line, mapChemicalFields(calculated));
    }
    productForSave(line) {
        this.refreshChemicalRates(line);
        if (line.chemicalRefreshRequested || this.rateBasis(line) !== line.chemicalRateBasis) {
            if (line.Unit_Area__c === '100 Gal' && !(Number(line.Spray_Vol_M__c) > 0)) {
                throw new Error('Enter gallons per 1,000 for ' + line.Product_Name__c + ' before saving.');
            }
            if (line.chemicalRateDisplay.some(chem => this.invalidChemical(chem))) {
                throw new Error('Complete the A.I./A.E. calculation for ' + line.Product_Name__c + ' before saving.');
            }
        }
        const { chemicalLoads, chemLoad, rowChemicalLoads, chemicalRateDisplay, chemicalRateBasis, chemicalOriginalDisplay, chemicalOriginalFields, chemicalRefreshRequested, ...record } = line;
        if (record.Product__r) {
            const { Chem_Load__r, Chem_Load_2__r, Chem_Load_3__r, Chem_Load_4__r, Chem_Load__c, Chem_Load_2__c, Chem_Load_3__c, Chem_Load_4__c, ...product } = record.Product__r;
            record.Product__r = product;
        }
        return record;
    }
    finishRateEdits() {
        this.flushEdits();
        if (this.invalidRateInputs.size) throw new Error('Complete the rate and spray-volume fields before saving.');
    }
    rateInput(event, kind) {
        const key = `${kind}:${event.target.name}`;
        const raw = event.detail.value;
        if (raw == null || raw === '' || !Number.isFinite(Number(raw)) || Number(raw) < 0 ||
            (event.target.checkValidity && !event.target.checkValidity())) {
            const pending = this.pendingEdits.get(key);
            if (pending) clearTimeout(pending.timer);
            this.pendingEdits.delete(key);
            this.invalidRateInputs.add(key);
            return undefined;
        }
        this.invalidRateInputs.delete(key);
        return Number(raw);
    }
    saveError(error) {
        this.dispatchEvent(new ShowToastEvent({ title: 'Unable to save product changes', message: error?.body?.message || error?.message || String(error), variant: 'error' }));
    }
    markSaved(lines) {
        for (const line of lines) {
            line.chemicalRateBasis = this.rateBasis(line);
            line.chemicalOriginalDisplay = line.chemicalRateDisplay;
            line.chemicalOriginalFields = Object.fromEntries(Object.keys(mapChemicalFields([])).map(key => [key, line[key] ?? null]));
            line.chemicalRefreshRequested = false;
            line.flag = false;
        }
        this.displayProds = [...this.displayProds];
    }
    connectedCallback(){
        this.loaded = false
        this.firstLoad(); 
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
    async firstLoad(){
        let prodIds = new Set();
        let loadProd = await allAppProducts({rec: this.recordId });
      
        this.products = loadProd.map(item=>{
            let name = item.Product_Name__c;
            let code = item.Product_Code__c;
            let price = item.Unit_Price__c;
            let margin = item.Margin__c
            let rate = item.Rate2__c;
            let areaName = item.Area__c;
            let day = item.Application__r.Date__c.slice(8,11);
            let month = item.Application__r.Date__c.slice(5,7)
            let year = item.Application__r.Date__c.slice(0,4)
            let floor = item.Product__r.Floor_Price__c
            let unitAreaStyles = item.isLowVol__c ? 'slds-col slds-size_2-of-12 lowVolume' : 'slds-col slds-size_2-of-12';
            let goodPrice = item.Unit_Price__c >= item.Product__r.Floor_Price__c? false:true;  
            //designate updates
            let flag = false;
            //let date = this.reverseString()
            let allowEdit = item.Product__r.Agency_Pricing__c;
            let isFert = item.Product__r.hasFertilizer__c ? true: false; 
            let nVal = item.Product__r.N__c;
            let pVal = item.Product__r.P__c;
            let kVal = item.Product__r.K__c;
            let galLb = item.Product__r.X1_Gallon_Weight__c;
            let appNameDate = `${item.Application__r.Name} - ${month}/${day}/${year}`
            return this.initializeChemicalRates({...item, name, code, price, appNameDate, areaName, margin, rate, allowEdit, flag, isFert,nVal, pVal, kVal, floor, goodPrice, unitAreaStyles, galLb})
        })
        this.areaSizeM = roundNum((parseFloat(this.products[0]?.Application__r?.Area__r?.Area_Sq_Feet__c) || 0),2);
        this.areaAcres = roundNum((parseFloat(this.products[0]?.Application__r?.Area__r?.Area_Acres__c) || 0),2);
        let filters = this.buildProdFilter(this.products);
        this.aboveFloorPrice = checkPricing(this.products)
        this.loaded = true; 
    }

    
    buildProdFilter(data){
        console.log(data)
        let initArray= [];
        for(let i = 0; i<data.length; i++){
            let name = data[i].Product_Name__c;
            let id = data[i].Product__c;
            
            let obj = {label:name, value:id, Id:id}
            initArray.findIndex(x=>x.label === obj.label) === -1 ? initArray.push(obj) : '';
            this.allProds.push(obj)
        }
        
        this.productList = [{label:'Pick Product', value:'Pick Product'}, {label:'search', value:'search'},...initArray];
        this.prodFilterValue = 'Pick Product';  
        
    }
    headName;
    headRate;
    headUOM;
    headMargin;
    headUnitPrice;
    headAgency;
    headCost; 
    headProductSize;
    headFloor; 
    headAllUnits; 
    headAvgAcre; 
    headUnitStyle; 
    headLowVol
    headLowMix
    getUnitAverage(data, field){
         return roundNum(data.reduce((num,sum)=> sum[field] +num, 0)/ data.length,2)
    }
    getCount(data, field){
        return roundNum(data.reduce((num, sum)=> sum[field] +num,0),2)
    }
    setHeaders(data, allData){
        this.bulkChanges.clear();
        this.updateAll = false;
        this.allAboveFloorPrice = false;
        this.headName= data.Product_Name__c;
        this.headRate= this.getUnitAverage(allData, "Rate2__c");
        this.headUOM= data.Unit_Area__c;
        this.headCost = data.Product_Cost__c; 
        this.headMargin= data.Margin__c ? this.getUnitAverage(allData, "Margin__c") : 0;
        this.headAllUnits = this.getCount(allData,'Units_Required__c')
        this.headUnitPrice= this.getUnitAverage(allData, "Unit_Price__c")
        this.headAvgAcre = this.getUnitAverage(allData, 'Cost_per_Acre__c')
        this.headAgency = data.Product__r.Agency_Pricing__c; 
        this.headProductSize = data.Product_Size__c; 
        this.headFloor = data.Product__r.Agency_Pricing__c ? 'Agency' : data.Product__r.Floor_Price__c; 
        this.headUnitStyle = data.isLowVol__c ? 'slds-col slds-size_2-of-12 lowVolume' : 'slds-col slds-size_2-of-12';
        this.headLowVol = data.isLowVol__c
        this.headLowMix = data.Spray_Vol_M__c; 
    }

    filterProd(x){
        this.flushEdits();
        this.invalidRateInputs.clear();
        x.preventDefault();
           const selected = x.detail?.value ?? x.target.value;
           this.prodFilterValue = selected; 
           if(this.prodFilterValue === 'search'){
            this.openSearch()
           }else{
            this.loaded = false; 
          
            this.displayProds = this.products.filter(x=> x.Product__c === this.prodFilterValue).sort((a,b)=>a.Application__r.Date__c.localeCompare(b.Application__r.Date__c))
            //need a function to destructure first value and get averages
            if (this.displayProds.length) this.setHeaders(this.displayProds[0], this.displayProds)
            this.showHeader = Boolean(this.displayProds.length); 
            this.loaded = true; 
           }

        }

        async openSearch(){
            const show = await SearchContact.open({
                size: 'medium',
                description: 'address',
                content: this.productList.slice(2)
            }).then((res)=>{
                
                this.prodFilterValue = res;
                this.loaded = false; 
          
                this.displayProds = this.products.filter(x=> x.Product__c === this.prodFilterValue).sort((a,b)=>a.Application__r.Date__c.localeCompare(b.Application__r.Date__c))
                //need a function to destructure first value and get averages
                if (this.displayProds.length) this.setHeaders(this.displayProds[0], this.displayProds)
                this.showHeader = Boolean(this.displayProds.length); 
                this.loaded = true;  
            })
        }
    //track saves
    allRate(e){
        this.headRate = e.detail.value;
        this.bulkChanges.add('rate'); 
        this.updateAll = true;
    }
    allUnitArea(e){
        const value = e.detail?.value ?? e.target.value;
        this.headUOM = value;
        this.bulkChanges.add('unit');
        this.headLowVol = value === '100 Gal'? true: false; 
        this.headUnitStyle = value === '100 Gal' ? 'slds-col slds-size_2-of-12 lowVolume' : 'slds-col slds-size_2-of-12';
        this.updateAll = true;
    }

    handleAllPrice(e){
        this.headUnitPrice = Number(e.detail.value);
        this.bulkChanges.add('price');
        this.queueEdit('bulk-pricing',()=>{
            this.allAboveFloorPrice = this.headUnitPrice>=this.headFloor ? false:true; 
            this.headMargin = roundNum((1 - (this.headCost /this.headUnitPrice))*100, 2);
        },DELAY)
        this.updateAll = true; 
    }
    allMargin(e){
        this.headMargin = Number(e.detail.value);
        this.bulkChanges.add('price');
        this.queueEdit('bulk-pricing',()=>{
            this.headUnitPrice = roundNum(this.headCost /(1- this.headMargin/100), 2)
            this.allAboveFloorPrice = this.headUnitPrice>=this.headFloor ? false:true; 
        },DELAY)
        this.updateAll = true; 
    }
    handleHeadLowVol(e){
        this.headLowMix = e.detail.value;
        this.bulkChanges.add('spray');
        this.updateAll = true;

    }
    handleSave(){
        this.loaded = false; 
        if(this.updateAll){
            this.handleUpdateAll()
            this.updateAll = false; 
        }else{
            this.handleSingleUpdates()
        }
    }

    findFlags(data){
        return [...data.filter(x=> x.flag === true).map(item=>({
            ...item, 
            flag:false
        }))]
    }
    async handleSingleUpdates(){
        if (this.saving) return;
        this.saving = true;
        try {
            this.finishRateEdits();
            const edited = this.displayProds.filter(line => line.flag === true);
            if (!edited.length) return;
            const payload = edited.map(line => this.productForSave(line));
            this.loaded = false;
            const update = await updateProducts({ products: payload });
            if (update !== 'success') throw new Error(update);
            this.markSaved(edited);
            this.dispatchEvent(new ShowToastEvent({ title: 'Success', message: 'Individual application edits saved.', variant: 'success' }));
        } catch (error) { this.saveError(error); }
        finally { this.loaded = true; this.saving = false; }
    }
//track cancels
    async handleUpdateAll(){
        if (this.saving) return;
        this.saving = true;
        try {
            this.finishRateEdits();
            if (!this.bulkChanges.size) throw new Error('Change a bulk field before updating all.');
            if (this.displayProds.some(line => line.flag === true)) {
                throw new Error('Save individual edits before applying a bulk update.');
            }
            const changes = this.bulkChanges;
            if (changes.has('rate') && (this.headRate == null || this.headRate === '' || !Number.isFinite(Number(this.headRate)) || Number(this.headRate) < 0)) {
                throw new Error('Enter a valid bulk rate.');
            }
            if (changes.has('price') && (!Number.isFinite(this.headUnitPrice) || this.headUnitPrice <= 0 || !Number.isFinite(this.headMargin))) {
                throw new Error('Enter a valid bulk price and margin.');
            }
            this.loaded = false;
            const staged = this.displayProds.map(original => {
                const line = { ...original };
                if (changes.has('price')) {
                    line.Unit_Price__c = this.headUnitPrice;
                    line.Margin__c = this.headMargin;
                }
                if (changes.has('rate')) line.Rate2__c = Number(this.headRate);
                if (changes.has('unit')) line.Unit_Area__c = this.headUOM;
                line.isLowVol__c = line.Unit_Area__c === '100 Gal';
                if (line.isLowVol__c && (changes.has('spray') || (changes.has('unit') && original.Unit_Area__c !== '100 Gal'))) {
                    line.Spray_Vol_M__c = Number(this.headLowMix);
                }
                if (line.isLowVol__c && !(Number(line.Spray_Vol_M__c) > 0)) {
                    throw new Error('Enter gallons per 1,000 for ' + line.Product_Name__c + ' before saving.');
                }
                line.chemicalRefreshRequested = changes.has('rate') || changes.has('unit') || (line.isLowVol__c && changes.has('spray'));
                const rateChanged = line.chemicalRefreshRequested || this.rateBasis(line) !== original.chemicalRateBasis;
                const area = Number(line.Application__r?.Area__r?.Area_Sq_Feet__c ?? this.areaSizeM);
                const percent = line.Apply_Percent__c ?? 100;
                if (line.isLowVol__c) {
                    const finished = lowVolume(line.Rate2__c, line.Product_Size__c, line.Spray_Vol_M__c, line.Unit_Price__c);
                    line.Cost_per_M__c = finished.singleThousand;
                    line.Cost_per_Acre__c = finished.singleAcre;
                    if (rateChanged) line.Acres_Treated__c = finished.acresTreated;
                    if (rateChanged) line.Units_Required__c = lvUnits(area, line.Spray_Vol_M__c, line.Product_Size__c, line.Rate2__c, percent);
                } else {
                    const costs = pricePerUnit(line.Unit_Price__c, line.Product_Size__c, line.Rate2__c, line.Unit_Area__c);
                    line.Cost_per_M__c = costs.perThousand;
                    line.Cost_per_Acre__c = costs.perAcre;
                    if (rateChanged) line.Units_Required__c = unitsRequired(line.Unit_Area__c, line.Rate2__c, area, line.Product_Size__c, percent);
                }
                line.Total_Price__c = roundNum(line.Units_Required__c * line.Unit_Price__c, 2);
                line.unitAreaStyles = line.isLowVol__c ? 'slds-col slds-size_2-of-12 lowVolume' : 'slds-col slds-size_2-of-12';
                if (rateChanged) {
                    if (line.isFert) {
                        const fert = line.Product__r.Product_Type__c === 'Dry' ? calcDryFert(line.Rate2__c, line) : calcLiqFert(line.Rate2__c, line);
                        Object.assign(line, { N__c: fert.n, P__c: fert.p, K__c: fert.k });
                    } else Object.assign(line, { N__c: 0, P__c: 0, K__c: 0 });
                }
                this.refreshChemicalRates(line);
                return line;
            });
            const payload = staged.map(line => this.productForSave(line));
            const update = await updateProducts({ products: payload });
            if (update !== 'success') throw new Error(update);
            staged.forEach((line, index) => Object.assign(this.displayProds[index], line));
            this.markSaved(this.displayProds);
            this.setHeaders(this.displayProds[0], this.displayProds);
            this.dispatchEvent(new ShowToastEvent({ title: 'Success', message: 'All matching product lines updated.', variant: 'success' }));
        } catch (error) { this.saveError(error); }
        finally { this.loaded = true; this.saving = false; }
    }

    newRate(e){
        const value = this.rateInput(e, 'rate');
        if (value === undefined) return;
        let index = this.displayProds.findIndex(x=>x.Id === e.target.name);
        this.queueEdit(`rate:${e.target.name}`,()=>{
            this.displayProds[index].Rate2__c = value;
            //console.log('ua '+this.displayProds[index].Unit_Area__c);
            
            if(this.displayProds[index].Unit_Area__c != '' && this.displayProds[index].Unit_Area__c != null && this.displayProds[index].Unit_Area__c != '100 Gal' ){
                this.displayProds[index].Units_Required__c = unitsRequired(this.displayProds[index].Unit_Area__c, this.displayProds[index].Rate2__c, this.rowArea(this.displayProds[index]), this.displayProds[index].Product_Size__c, this.displayProds[index].Apply_Percent__c ?? 100)    
                this.displayProds[index].totalUsed = totalUsed(this.displayProds[index].Unit_Area__c, this.areaSizeM, this.displayProds[index].Rate2__c);
                this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c, 2);
                
                
                
                let prodCost = pricePerUnit(this.displayProds[index].Unit_Price__c, this.displayProds[index].Product_Size__c, this.displayProds[index].Rate2__c,this.displayProds[index].Unit_Area__c);
                this.displayProds[index].Cost_per_M__c = prodCost.perThousand;
                this.displayProds[index].Cost_per_Acre__c = prodCost.perAcre; 
 
                this.treatedAcreage = areaTreated(this.displayProds[index].Product_Size__c,this.displayProds[index].Rate2__c, this.displayProds[index].Unit_Area__c ); 
                
                //console.log(1,this.displayProds[index].Unit_Area__c,2, this.displayProds[index].Rate2__c, 3,this.areaSizeM,4, this.displayProds[index].Product_Size__c)
                if(this.displayProds[index].isFert){
                    let fert = this.displayProds[index].Product__r.Product_Type__c === 'Dry' ? calcDryFert(this.displayProds[index].Rate2__c, this.displayProds[index]) : calcLiqFert(this.displayProds[index].Rate2__c, this.displayProds[index]);
                    this.displayProds[index].N__c = fert.n;
                    this.displayProds[index].P__c = fert.p;
                    this.displayProds[index].K__c = fert.k;

                }else{
                    this.displayProds[index].N__c = 0;
                    this.displayProds[index].P__c = 0;
                    this.displayProds[index].K__c = 0;
                }
            }else if(this.displayProds[index].Unit_Area__c ==='100 Gal'){
                this.displayProds[index].isLowVol__c = true; 
                this.displayProds[index].unitAreaStyles = 'slds-col slds-size_2-of-12 lowVolume'
                this.displayProds[index].Rate2__c = value
                let {Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c} = this.displayProds[index];

                if(Spray_Vol_M__c>0 && Rate2__c> 0){
                   
                    let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c) 
                    console.log(finished)
                    //updateValues
                    this.displayProds[index].Units_Required__c = lvUnits(this.rowArea(this.displayProds[index]), Spray_Vol_M__c, Product_Size__c, Rate2__c, this.displayProds[index].Apply_Percent__c ?? 100);
                    this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c, 2);
                    
                     
                    this.displayProds[index].Cost_per_M__c = finished.singleThousand;
                    this.displayProds[index].Cost_per_Acre__c = finished.singleAcre;
                    this.displayProds[index].Acres_Treated__c = finished.acresTreated;
                }

               }
               this.refreshChemicalRates(this.displayProds[index]);
               this.displayProds[index].flag = true; 
        },500)
       //this.displayProds = [...this.displayProds]
    }
    handleLowVol(e){
        const value = this.rateInput(e, 'spray');
        if (value === undefined) return;
        let index = this.displayProds.findIndex(prod => prod.Id === e.target.name);
        
        if(index < 0){
            return;
        }else{
            
            this.queueEdit(`spray:${e.target.name}`,()=>{
                
             let sprayVolum = value;
             this.displayProds[index].Spray_Vol_M__c = sprayVolum;
             this.refreshChemicalRates(this.displayProds[index]);
             this.displayProds[index].flag = true;
             if (!(this.displayProds[index].Rate2__c > 0)) return; 
             let {Rate2__c, Product_Size__c, Unit_Price__c} = this.displayProds[index];
             let finished = lowVolume(Rate2__c, Product_Size__c, sprayVolum, Unit_Price__c) 
             
             //updateValues
             this.displayProds[index].Units_Required__c = lvUnits(this.rowArea(this.displayProds[index]), sprayVolum, Product_Size__c, Rate2__c, this.displayProds[index].Apply_Percent__c ?? 100);
             this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c, 2);
             
             this.displayProds[index].Spray_Vol_M__c = sprayVolum; 
             this.displayProds[index].Cost_per_M__c = finished.singleThousand;
             this.displayProds[index].Cost_per_Acre__c = finished.singleAcre;
             this.displayProds[index].Acres_Treated__c = finished.acresTreated;
             this.displayProds[index].flag = true; 
             this.prodCostM = finished.singleThousand;
             this.prodCostA = finished.singleAcre;
             this.treatedAcreage = finished.acresTreated
             //this.prodAreaCost = this.areaAcres * this.costPerAcre;
             this.treatedAcreage = finished.acresTreated
             this.appTotalPrice = appTotal(this.displayProds); 
             this.totalCostPerM = roundNum(Object.values(this.displayProds).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)

            },500)

        }
       }
    handleUnitArea(e){
        const value = e.detail?.value ?? e.target.value;
        this.flushEdits();
        let index = this.displayProds.findIndex(x=>x.Id === e.target.name);
        
            
        this.displayProds[index].Unit_Area__c = value;
        this.refreshChemicalRates(this.displayProds[index]);
        this.displayProds[index].flag = true;
        //show low volume or not
        this.displayProds[index].isLowVol__c = value!= '100 Gal'? false: true;;
        this.displayProds[index].unitAreaStyles = value!= '100 Gal' ?'slds-col slds-size_2-of-12': 'slds-col slds-size_2-of-12 lowVolume'
        
        if(this.displayProds[index].Rate2__c > 0 && value!= '100 Gal'){
         this.displayProds[index].Units_Required__c = unitsRequired(this.displayProds[index].Unit_Area__c, this.displayProds[index].Rate2__c, this.rowArea(this.displayProds[index]), this.displayProds[index].Product_Size__c, this.displayProds[index].Apply_Percent__c ?? 100);
         this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c, 2);

         let prodCost = pricePerUnit(this.displayProds[index].Unit_Price__c, this.displayProds[index].Product_Size__c, this.displayProds[index].Rate2__c,this.displayProds[index].Unit_Area__c);
         this.displayProds[index].Cost_per_M__c = prodCost.perThousand;
         this.displayProds[index].Cost_per_Acre__c = prodCost.perAcre; 


         
         this.treatedAcreage = areaTreated(this.displayProds[index].Product_Size__c,this.displayProds[index].Rate2__c, this.displayProds[index].Unit_Area__c );
         

        //handle updating fertilizer amounts
         if(this.displayProds[index].isFert){
            let fert = this.displayProds[index].Product__r.Product_Type__c === 'Dry' ? calcDryFert(this.displayProds[index].Rate2__c, this.displayProds[index]) : calcLiqFert(this.displayProds[index].Rate2__c, this.displayProds[index]);
            this.displayProds[index].N__c = fert.n;
            this.displayProds[index].P__c = fert.p;
            this.displayProds[index].K__c = fert.k;
        }else{
            this.displayProds[index].N__c = 0;
            this.displayProds[index].P__c = 0;
            this.displayProds[index].K__c = 0;
        }
        }else if(value ==='100 Gal'){
            let {Rate2__c, Product_Size__c, Unit_Price__c, Spray_Vol_M__c, Cost_per_Acre__c} = this.displayProds[index];
            if(Spray_Vol_M__c>0 && Rate2__c> 0){
                 let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c) 
            
                //updateValues
                 this.displayProds[index].Units_Required__c = lvUnits(this.rowArea(this.displayProds[index]), Spray_Vol_M__c, Product_Size__c, Rate2__c, this.displayProds[index].Apply_Percent__c ?? 100);
                 this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c, 2); 

                 this.displayProds[index].Cost_per_M__c = finished.singleThousand;
                 this.displayProds[index].Cost_per_Acre__c = finished.singleAcre;
            }
        }
    }

    handleUnitPrice(e){
        const value = Number(e.detail.value);
        let index = this.displayProds.findIndex(x=>x.Id === e.target.name);
        let targetId = e.target.name; 

        this.queueEdit(`price:${e.target.name}`,()=>{
            
            this.displayProds[index].Unit_Price__c = value;
                if(this.displayProds[index].Unit_Price__c > 0 && this.displayProds[index].Unit_Area__c != '100 Gal'){
                this.displayProds[index].Margin__c = roundNum((1 - (this.displayProds[index].Product_Cost__c /this.displayProds[index].Unit_Price__c))*100,2)
                
                
                this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c,2);
                
                
                let prodCost = pricePerUnit(this.displayProds[index].Unit_Price__c, this.displayProds[index].Product_Size__c, this.displayProds[index].Rate2__c,this.displayProds[index].Unit_Area__c);
                
                this.displayProds[index].Cost_per_M__c = prodCost.perThousand;
                this.displayProds[index].Cost_per_Acre__c = prodCost.perAcre; 

            }else if(this.displayProds[index].Unit_Price__c > 0 && this.displayProds[index].Unit_Area__c === '100 Gal'){
                let {Rate2__c, Product_Size__c, Spray_Vol_M__c} = this.displayProds[index];

                this.displayProds[index].Margin__c = roundNum((1 - (this.displayProds[index].Product_Cost__c /this.displayProds[index].Unit_Price__c))*100,2)

                if(Spray_Vol_M__c>0 && Rate2__c> 0){
                    let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, this.displayProds[index].Unit_Price__c) 
               
                   //updateValues
                    this.displayProds[index].Units_Required__c = lvUnits(this.rowArea(this.displayProds[index]), Spray_Vol_M__c, Product_Size__c, Rate2__c, this.displayProds[index].Apply_Percent__c ?? 100);
                    this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c, 2); 

                    this.displayProds[index].Cost_per_M__c = finished.singleThousand;
                    this.displayProds[index].Cost_per_Acre__c = finished.singleAcre;
               }
            }else{
                this.displayProds[index].Margin__c = 0;                
                this.displayProds[index].Margin__c = roundNum(this.displayProds[index].Margin__c, 2);
                this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c,2)
                
               
                let prodCost = pricePerUnit(this.displayProds[index].Unit_Price__c, this.displayProds[index].Product_Size__c, this.displayProds[index].Rate2__c,this.displayProds[index].Unit_Area__c);
                
                this.displayProds[index].Cost_per_M__c = prodCost.perThousand;
                this.displayProds[index].Cost_per_Acre__c = prodCost.perAcre; 
                
 
            }
                //check floor violation
                this.displayProds[index].flag = true;
                this.handleWarning(index); 
                this.displayProds[index].goodPrice = this.displayProds[index].Unit_Price__c >= this.displayProds[index].Product__r.Floor_Price__c? true : false;
                this.aboveFloorPrice = checkPricing(this.displayProds) === false? true:false;  
            
            }, 1000)
    }

    newMargin(e){
        const value = Number(e.detail.value);
        let index = this.displayProds.findIndex(prod => prod.Id === e.target.name)
        let targetId = e.target.name;
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this.queueEdit(`margin:${e.target.name}`,()=>{
                this.displayProds[index].Margin__c = value;
                if(1- this.displayProds[index].Margin__c/100 > 0 && this.displayProds[index].Unit_Area__c != '100 Gal'){
                    this.displayProds[index].Unit_Price__c = roundNum(this.displayProds[index].Product_Cost__c /(1- this.displayProds[index].Margin__c/100),2);
                    //check floor violation
                    this.aboveFloorPrice = this.displayProds[index].Unit_Price__c >= this.displayProds[index].Product__r.Floor_Price__c? false:true  
                    this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c, 2);

                    let prodCost = pricePerUnit(this.displayProds[index].Unit_Price__c, this.displayProds[index].Product_Size__c, this.displayProds[index].Rate2__c,this.displayProds[index].Unit_Area__c);
        
                    this.displayProds[index].Cost_per_M__c = prodCost.perThousand;
                    this.displayProds[index].Cost_per_Acre__c = prodCost.perAcre; 
                                    
                }else if(1- this.displayProds[index].Margin__c/100 > 0 && this.displayProds[index].Unit_Area__c === '100 Gal'){
                    let {Rate2__c, Product_Size__c, Spray_Vol_M__c} = this.displayProds[index];
                    
                    this.displayProds[index].Unit_Price__c = roundNum(this.displayProds[index].Product_Cost__c /(1- this.displayProds[index].Margin__c/100),2);
                    
                    if(Spray_Vol_M__c>0 && Rate2__c> 0){
                        let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, this.displayProds[index].Unit_Price__c) 
                   
                       //updateValues
                        this.displayProds[index].Units_Required__c = lvUnits(this.rowArea(this.displayProds[index]), Spray_Vol_M__c, Product_Size__c, Rate2__c, this.displayProds[index].Apply_Percent__c ?? 100);
                        this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c, 2); 
   
                        this.displayProds[index].Cost_per_M__c = finished.singleThousand;
                        this.displayProds[index].Cost_per_Acre__c = finished.singleAcre;

                   }
                }else{
                    this.displayProds[index].Unit_Price__c = 0;
                    this.displayProds[index].Unit_Price__c = roundNum(this.displayProds[index].Unit_Price__c, 2); 
                    this.displayProds[index].Total_Price__c = roundNum(this.displayProds[index].Units_Required__c * this.displayProds[index].Unit_Price__c,2);
                    
                    let prodCost = pricePerUnit(this.displayProds[index].Unit_Price__c, this.displayProds[index].Product_Size__c, this.displayProds[index].Rate2__c,this.displayProds[index].Unit_Area__c);
        
                    this.displayProds[index].Cost_per_M__c = prodCost.perThousand;
                    this.displayProds[index].Cost_per_Acre__c = prodCost.perAcre; 
 
                    
                    
                }
                    //check floor violation
                            
                   this.displayProds[index].flag = true;
                this.handleWarning(index); 
                    this.displayProds[index].goodPrice = this.displayProds[index].Unit_Price__c >= this.displayProds[index].Product__r.Floor_Price__c ? true : false;
                    this.aboveFloorPrice = checkPricing(this.displayProds) === false? true:false;
    },1000)
    }

    handleWarning(i){
        let price = this.displayProds[i].Unit_Price__c
        let flr = this.displayProds[i].Product__r.Floor_Price__c

        if(price>=flr){
            this.template.querySelector(`[data-margin="${this.displayProds[i].Id}"]`).style.color ="black";
            this.template.querySelector(`[data-id="${this.displayProds[i].Id}"]`).style.color ="black";
        }else{
            this.template.querySelector(`[data-margin="${this.displayProds[i].Id}"]`).style.color ="red";
            this.template.querySelector(`[data-id="${this.displayProds[i].Id}"]`).style.color ="red";
        }
    }

    fixFloor(){
        if (this.saving || !this.displayProds.length) return;
        this.flushEdits();
        for (const line of this.displayProds) {
            if (line.Product__r?.Agency_Pricing__c) continue;
            const floor = Number(line.Product__r?.Floor_Price__c);
            if (!(floor > 0)) continue;
            line.Unit_Price__c = floor;
            line.Margin__c = roundNum((1 - Number(line.Product_Cost__c) / floor) * 100, 2);
            line.Total_Price__c = roundNum(line.Units_Required__c * floor, 2);
            if (line.Unit_Area__c === '100 Gal') {
                if (Number(line.Spray_Vol_M__c) > 0) {
                    const costs = lowVolume(line.Rate2__c, line.Product_Size__c, line.Spray_Vol_M__c, floor);
                    line.Cost_per_M__c = costs.singleThousand;
                    line.Cost_per_Acre__c = costs.singleAcre;
                }
            } else {
                const costs = pricePerUnit(floor, line.Product_Size__c, line.Rate2__c, line.Unit_Area__c);
                line.Cost_per_M__c = costs.perThousand;
                line.Cost_per_Acre__c = costs.perAcre;
            }
            line.goodPrice = true;
            line.flag = true;
            for (const selector of [`[data-margin="${line.Id}"]`, `[data-id="${line.Id}"]`]) {
                const element = this.template.querySelector(selector);
                if (element) element.style.color = 'black';
            }
        }
        this.aboveFloorPrice = this.displayProds.some(line => !line.Product__r?.Agency_Pricing__c &&
            Number(line.Unit_Price__c) < Number(line.Product__r?.Floor_Price__c));
        this.displayProds = [...this.displayProds];
    }
}

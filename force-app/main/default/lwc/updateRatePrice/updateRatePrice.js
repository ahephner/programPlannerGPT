import { applicationSnapshot } from 'c/programPlannerChanges';
import { LightningElement, api, track, wire } from 'lwc';
import inlineView from './planner.html';
import legacyView from './updateRatePrice.html';
import getApplicationHeader from '@salesforce/apex/ProgramPlannerData.getApplicationHeader';
import { errorMessage } from 'c/programPlannerModel';
import appProducts from '@salesforce/apex/appProduct.appProducts'; 
import getPricing from '@salesforce/apex/appProduct.pricing';
import { deleteRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import updateApplication from '@salesforce/apex/addApp.updateApplication';
import updateProducts from '@salesforce/apex/addApp.updateProducts';
import multiUpdateProd from '@salesforce/apex/addApp.multiUpdateProd';
import { getObjectInfo, getPicklistValues} from 'lightning/uiObjectInfoApi';
import PRODUCT_OBJ from '@salesforce/schema/App_Product__c';
import NOTE from '@salesforce/schema/App_Product__c.Note__c';
import { appTotal, alreadyAdded, pref,calcDryFert, calcLiqFert, unitsRequired, roundNum, pricePerUnit, perProduct, merge, areaTreated, sumFert, totalUsed,lowVolume, lvUnits, calculateChemicalRates, mapChemicalFields } from 'c/programBuilderHelper';
import {checkPricing, sumByKey} from 'c/helper'
export default class UpdateRatePrice extends LightningElement {
    @api inline = false;
    @api compact = false;
    lastTotals;
    get editorClass() { return this.compact ? 'planner-rate-editor compact' : 'planner-rate-editor'; }
    get equipmentUnitOptions() { return this.measOptions.map(option => ({ ...option, selected: option.value === this.sprayMeasure })); }
    handlePlannerEquipmentUnit(event) { this.setUoM({ detail: { value: event.target.value } }); }
    handlePlannerUnitArea(event) { this.handleUnitArea({ target: event.target, detail: { value: event.target.value } }); }
    dirty = false;
    saving = false;
    loadError;
    detailsExpanded = true;
    // Keep the current formulation available for rate edits. Saved values are
    // historical snapshots and are not overwritten by price-only edits.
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
    initializeChemicalRates(line) {
        const saved = this.savedChemicalRates(line);
        if (saved.length) line.chemicalRateDisplay = saved;
        else {
            try { this.updateChemicalRates(line); }
            catch (error) {
                line.chemicalRateDisplay = [{ chemLoadId: 'incomplete', chemicalName: 'Active ingredient', calculationValid: false, calculationError: error.message }];
            }
        }
        return line;
    }
    updateChemicalRates(line) {
        if (!Array.isArray(line?.chemicalLoads)) return;
        // Do not silently erase existing snapshots if formulation data is missing.
        if (!line.chemicalLoads.length && this.savedChemicalRates(line).length) {
            throw new Error('Current chemical formulation is unavailable for ' + line.Product_Name__c);
        }
        if (line.chemicalLoads.some(chem => !chem.chemicalId || !chem.chemicalName)) {
            throw new Error('Incomplete chemical formulation for ' + line.Product_Name__c);
        }
        const calculated = calculateChemicalRates(line, { sprayVol: line.Spray_Vol_M__c });
        line.chemicalRateDisplay = calculated;
        line.chemicalRatesRecalculated = true;
        Object.assign(line, mapChemicalFields(calculated));
        this.calculationErrors.delete(`unit:${line.Product2Id}`);
    }
    // Accept the normalized selection array from either product-selection path.
    selectedChemicalLoads(detail) {
        return detail.rowChemicalLoads ?? detail.chemicalLoads ?? detail.chemLoad
            ?? this.getChemicalLoads(detail.Product__r ?? detail.Product2);
    }
    productsForSave() {
        return this.prodlist.map(line => {
            const { chemicalLoads, chemLoad, chemicalRateDisplay, rowChemicalLoads, chemicalRatesRecalculated, ...record } = line;
            // The queried Product__r now contains extra nested relationship objects.
            // Preserve the existing relationship payload, but remove chemical-only data.
            if (record.Product__r) {
                const { Chem_Load__r, Chem_Load_2__r, Chem_Load_3__r, Chem_Load_4__r, ...product } = record.Product__r;
                record.Product__r = product;
            }
            return record;
        });
    }

    pendingCalculations = new Map();
    invalidNumericKeys = new Set();
    calculationErrors = new Map();
    render() { return this.inline ? inlineView : legacyView; }
    @api get hasUnsavedChanges() {
        if (this.pendingCalculations.size > 0 || this.invalidNumericKeys.size > 0 || this.calculationErrors.size > 0) return true;
        return this.cleanSnapshot === undefined ? this.dirty : this.editSnapshot() !== this.cleanSnapshot;
    }

    get hasProducts() { return Boolean(this.prodlist?.length); }
    get plannerProducts() {
        const picklist = this.noteOps?.data?.values || [];
        return (this.prodlist || []).map((line, index) => {
            const values = [...picklist];
            if (line.Note__c && !values.some(option => option.value === line.Note__c)) {
                values.unshift({ label: line.Note__c, value: line.Note__c });
            }
            return {
                ...line,
                plannerKey: line.Id || line.Product__c || line.Product2Id || `line-${index}`,
                plannerShowFields: true,
                plannerUnitOptions: this.unitArea.map(option => ({ ...option, selected: option.value === line.Unit_Area__c })),
                plannerNoteLabel: line.showNote ? 'Hide product note' : 'Add or edit product note',
                plannerNoteOptions: [{ label: 'No note', value: '', selected: !line.Note__c },
                    ...values.map(option => ({ ...option, selected: option.value === line.Note__c }))]
            };
        });
    }
    togglePlannerNote(event) {
        const index = Number(event.currentTarget.dataset.index);
        this.prodlist = this.prodlist.map((line, i) => i === index ? { ...line, showNote: !line.showNote } : line);
    }
    changePlannerNote(event) {
        const index = Number(event.currentTarget.dataset.index);
        const value = event.target.value;
        this.prodlist = this.prodlist.map((line, i) => i === index ? { ...line, Note__c: value } : line);
        const productId = this.prodlist[index].Product__c;
        if (productId && !this.productIds.includes(productId)) this.productIds.push(productId);
        this.dirty = true;
    }
    deletePlannerProduct(event) {
        this.flushCalculation();
        const line = this.prodlist[Number(event.currentTarget.dataset.index)];
        if (line) return this.removeProd(line.Product_Code__c);
    }

    get detailsButtonLabel() { return this.detailsExpanded ? 'Collapse details' : 'Expand details'; }
    toggleDetails() { this.detailsExpanded = !this.detailsExpanded; }
    
    requestSave() {
        if (this.saving || !this.loaded || this.updateMulti || this.addMore) return;
        this.dispatchEvent(new CustomEvent('requestsave'));
    }
    markDirty() { this.dirty = true; }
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
        this.dirty = true;
        const raw = event.detail?.value ?? input.value;
        if ((kind === 'tank' || kind === 'volume') && raw === '') {
            this.invalidNumericKeys.delete(key);
            return null;
        }
        const valid = raw !== '' && raw !== null && raw !== undefined &&
            Number.isFinite(Number(raw)) && (!input.checkValidity || input.checkValidity());
        if (!valid) {
            this.invalidNumericKeys.add(key);
            return undefined;
        }
        this.invalidNumericKeys.delete(key);
        return Number(raw);
    }
    scheduleCalculation(callback, key = 'default') {
        // Replace only this field's unfinished edit; never calculate its intermediate value.
        this.cancelCalculation(key);
        const timer = setTimeout(() => {
            try { this.flushCalculation(key); }
            catch (error) { this.showCalculationError(error); }
        }, 500);
        this.pendingCalculations.set(key, { callback, timer });
    }
    flushCalculation(key) {
        const keys = key === undefined ? [...this.pendingCalculations.keys()] : [key];
        for (const fieldKey of keys) {
            const pending = this.pendingCalculations.get(fieldKey);
            if (!pending) continue;
            this.cancelCalculation(fieldKey);
            try { pending.callback(); this.calculationErrors.delete(fieldKey); }
            catch (error) { this.calculationErrors.set(fieldKey, error); throw error; }
        }
    }
    commitNumberChange(event) {
        const input = event.currentTarget;
        try { this.flushCalculation(this.numericKey(input.dataset.calculation, input)); }
        catch (error) { this.showCalculationError(error); }
    }
    showCalculationError(error) {
        this.dispatchEvent(new ShowToastEvent({ title: 'Unable to calculate application', message: errorMessage(error), variant: 'error' }));
    }
    finishNumericEdits() {
        this.flushCalculation();
        if (this.invalidNumericKeys.size) throw new Error('Complete the numeric fields you are editing before saving. A cleared field is not treated as zero.');
        if (this.calculationErrors.size) throw this.calculationErrors.values().next().value;
        // Do not block untouched historical snapshots or require AE for AI-only products.
        for (const line of this.prodlist || []) {
            if (!line.chemicalRatesRecalculated) continue;
            const invalid = (line.chemicalRateDisplay || []).find(chem =>
                (chem.measurementBasis === 'AE' && !chem.aeCalculationValid) ||
                (chem.measurementBasis !== 'AI' && chem.measurementBasis !== 'AE'));
            if (invalid) throw new Error(`Complete the chemical calculation for ${line.Product_Name__c} — ${invalid.chemicalName}: ${invalid.aeCalculationError || 'Invalid measurement basis'}`);
        }
    }
    disconnectedCallback() {
        if (this.resizeListening) window.removeEventListener('resize', this.fitProductScroll);
        this.resizeListening = false;
        if (this.layoutObserver) this.layoutObserver.disconnect();
        this.layoutObserver = undefined;
        for (const key of [...this.pendingCalculations.keys()]) this.cancelCalculation(key);
        this.invalidNumericKeys.clear();
        this.calculationErrors.clear();
    }
    setSaving(value) {
        this.saving = value;
        this.dispatchEvent(new CustomEvent('busychange', { detail: value }));
    }
    @api appId; 
    appName; 
    appDate; 
    updateAppId;
    areaId; 
    areaName;
    accountId; 
    @track prodlist;
    error; 
    loaded=false; 
    areaSizeM;
    areaAcres
    @track appTotalPrice = 0.00;
    sqft
    programId; 
    area
    areaUM
    measure = 'M'; 
    addMore = false; 
    //for showing area size
    showAcreSize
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
    dropShipCheck; 
    isDropShip; 
    tankSize;
    sprayMeasure
    spraySize;
    //Here is notes per app
    //The wasNewNote note is a boolean that will indicate to apex cont to update note field or not
    wasNewNote = false; 
    oppNote
    multiApp; 
    parentApp; 
    hasRenderedPriceCheck = false; 
    updateMulti = false;
    @track productIds = [];

    connectedCallback(){
        if (this.compact) this.detailsExpanded = false;
        this.loadProducts();
        //console.log('calling') 
    }

    fitProductScroll = () => {
        if (!this.inline) return;
        const scroll = this.template.querySelector('.planner-products-scroll');
        if (!scroll) return;
        if (this.compact) { scroll.style.removeProperty('--planner-scroll-height'); return; }
        // Reserve the real controls below the products, plus a small bottom gutter.
        const sections = ['.planner-totals', '.planner-equipment', '.planner-information'];
        const controlsHeight = sections.reduce((sum, selector) => {
            const element = this.template.querySelector(selector);
            return sum + (element ? element.getBoundingClientRect().height : 0);
        }, 0);
        const available = window.innerHeight - scroll.getBoundingClientRect().top - controlsHeight - 76;
        // Prefer two complete rows over forcing the whole page into one viewport.
        const rows = [...scroll.querySelectorAll('.productLine')].slice(0, 2);
        const twoRowsHeight = rows.reduce((sum, row) => sum + row.getBoundingClientRect().height, 0) + 12;
        const minimumHeight = Math.max(320, Math.ceil(twoRowsHeight));
        const height = Math.max(minimumHeight, Math.min(640, Math.floor(available)));
        scroll.style.setProperty('--planner-scroll-height', `${height}px`);
    };

    renderedCallback() {
        if (this.inline && this.loaded && !this.loadError) {
            const total = Number(this.appTotalPrice) || 0;
            const perThousand = Number(this.totalCostPerM) || 0;
            const key = `${total}:${perThousand}`;
            if (key !== this.lastTotals) {
                this.lastTotals = key;
                this.dispatchEvent(new CustomEvent('totalschange', { detail: { total, perThousand } }));
            }
        }
        if (this.inline) {
            if (!this.resizeListening) {
                window.addEventListener('resize', this.fitProductScroll);
                this.resizeListening = true;
            }
            const root = this.template.querySelector('.planner-rate-editor');
            if (root && !this.layoutObserver && typeof ResizeObserver !== 'undefined') {
                this.layoutObserver = new ResizeObserver(this.fitProductScroll);
                this.layoutObserver.observe(root);
            }
            this.fitProductScroll();
        }
        if (this.loaded && !this.loadError && this.prodlist && !this.hasRenderedPriceCheck) {
            this.hasRenderedPriceCheck = true;
            this.initPriceCheck();
        }
    }

    get unitArea(){
        return [
            {label:'OZ/M', value:'OZ/M'}, 
            {label: 'OZ/Acre', value:'OZ/Acre'},
            {label: 'LB/M', value:'LB/M'},
            {label: 'LB/Acre', value:'LB/Acre'},
            {label:'100 Gal', value:'100 Gal'}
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
 
    async loadProducts() {
        for (const key of [...this.pendingCalculations.keys()]) this.cancelCalculation(key);
        this.invalidNumericKeys.clear();
        this.calculationErrors.clear();
        this.loaded = false;
        this.loadError = undefined;
        this.appTotalPrice = 0;
        this.appTotalN = 0;
        this.appTotalP = 0;
        this.appTotalK = 0;
        this.hasRenderedPriceCheck = false;
        try {
            const [firstLoad, header] = await Promise.all([
                appProducts({ app: this.appId }),
                getApplicationHeader({ applicationId: this.appId })
            ]);
            const prodIds = new Set();
            let nonPrice = firstLoad.map(item =>{
                                let allowEdit = item.Product__r.Agency_Pricing__c ? item.Product__r.Agency_Pricing__c : item.Product__r.Agency_Pricing__c
                                let nVal = item.Product__r.N__c;
                                let pVal = item.Product__r.P__c;
                                let kVal = item.Product__r.K__c;
                                let Product_Type__c = item.Product__r.Product_Type__c; 
                                let isFert = item.Product__r.hasFertilizer__c;
                                let title = `Unit Price - Flr $${item.Product__r.Floor_Price__c}`; 
                                let galLb = item.Product__r.X1_Gallon_Weight__c
                                let costM;
                                let costA;
                                // let altPriceBookId__c = item.altPriceBookId__c;
                                let altPriceBookName__c = item.altPriceBookName__c;
                                // let altPriceBookEntryId__c = item.altPriceBookEntryId__c; 
                                let goodPrice = true; 
                                let showNote = false;
                                let unitAreaStyles = item.isLowVol__c ? 'slds-col slds-size_2-of-12 lowVolume' : 'slds-col slds-size_2-of-12';
                                let agencyProd = item.Product__r.Agency_Pricing__c; 
                                let btnLabel = 'Add Note';
                                let btnValue = 'Note';
                                let totalUsed = item.Total_Used_f__c;
                                let  manCharge =  item.Product_Code__c.toLowerCase().includes('manual charge')
                                let Note_Other__c = item.Note_Other__c;
                                let Product_SDS_Label__c = item.Product__r.Website_Label__c
                                let prevAppId = item.Application__r.Prev_App_Id__c != undefined ? item.Application__r.Prev_App_Id__c : item.Application__c; 
                                this.appTotalPrice += item.Total_Price__c;
                                //console.log(typeof item.N__c);
                                this.appTotalN += item.N__c;
                                this.appTotalP += item.P__c;
                                this.appTotalK += item.K__c;
                                //used for updating. Pushing id to a list so when something is updated we check against it
                                prodIds.add(item.Product__c);
                                return this.initializeChemicalRates({...item, chemicalLoads: this.getChemicalLoads(item.Product__r), allowEdit, nVal, pVal, kVal, Product_Type__c, isFert, title, galLb, costM,costA, goodPrice, showNote, unitAreaStyles, agencyProd, altPriceBookName__c, btnLabel,Product_SDS_Label__c, btnValue, totalUsed, manCharge, Note_Other__c, prevAppId});
                            });

            const pricing = prodIds.size ? await getPricing({ ids: [...prodIds] }) : [];
            this.prodlist = merge(nonPrice, pricing);
            this.accountId = header.Area__r.Program__r.Account__c;
            this.appName = header.Name;
            this.appDate = header.Date__c;
            this.updateAppId = header.Id;
            this.programId = header.Program_ID__c;
            this.areaId = header.Area__c;
            this.areaName = header.Area__r.Name;
            this.areaUM = header.Area__r.Pref_U_of_M__c || '';
            this.oppNote = header.Note__c;
            this.multiApp = header.Multi_Application__c;
            this.parentApp = header.Parent_Application__c;
            this.previousAppId = header.Prev_App_Id__c || header.Id;
            this.dropShipCheck = Boolean(header.Direct_Ship__c);
            this.isDropShip = header.Direct_Ship__c;
            this.tankSize = header.Tank_Size__c;
            this.sprayMeasure = header.Spray_Vol_Meas__c;
            this.spraySize = header.Spray_Vol__c;
            this.areaSizeM = roundNum(Number(header.Area__r.Area_Sq_Feet__c) || 0, 2);
            this.areaAcres = roundNum(Number(header.Area__r.Area_Acres__c) || 0, 2);
            this.appTotalN = roundNum(this.appTotalN, 4);
            this.appTotalP = roundNum(this.appTotalP, 4);
            this.appTotalK = roundNum(this.appTotalK, 4);
            this.showAcreSize = this.areaUM.includes('Acre');
            this.totalCostPerM = roundNum(this.prodlist.reduce((total, line) => total + (Number(line.Cost_per_M__c) || 0), 0), 2);
            this.dirty = false;
            this.productIds = [];
            this.wasNewNote = false;
            this.captureCleanState();
        } catch (error) {
            this.loadError = errorMessage(error);
            this.dispatchEvent(new ShowToastEvent({ title: 'Unable to load application', message: this.loadError, variant: 'error' }));
        } finally { this.loaded = true; }
    }

    @api
    addProducts(){
        this.flushCalculation();
        this.addMore = true;
        if (this.inline) this.dispatchEvent(new CustomEvent('searchopened')); 
    }
    @api
    closeAdd(){
        this.addMore = false;
        this.dispatchEvent(new CustomEvent('searchclosed'));
    }
//updating value functions below
        newAppName(e){
            this.appName = e.detail.value;
        }

        newAppDate(e){
            this.appDate = e.detail.value; 
        }
        showAreaSize(){
            this.showAcreSize = this.showAcreSize === true ? false : true; 
        }

//get new rate for the product
         newRate(e){
            const value = this.prepareNumericChange(e, 'rate');
            if (value === undefined) return;
            let index = this.prodlist.findIndex(prod => prod.Product_Code__c === e.target.name);
             // eslint-disable-next-line @lwc/lwc/no-async-operation
            this.scheduleCalculation(()=>{
                this.prodlist[index].Rate2__c = value;
                this.updateChemicalRates(this.prodlist[index]);
                this.productIds.includes(this.prodlist[index].Product__c) || this.productIds.push(this.prodlist[index].Product__c);
                //console.log('ua '+this.prodlist[index].Unit_Area__c);
                
                if(this.prodlist[index].Unit_Area__c != '' && this.prodlist[index].Unit_Area__c != null && this.prodlist[index].Unit_Area__c != '100 Gal' ){
                    this.prodlist[index].Units_Required__c = unitsRequired(this.prodlist[index].Unit_Area__c, this.prodlist[index].Rate2__c, this.areaSizeM, this.prodlist[index].Product_Size__c, this.prodlist[index].Apply_Percent__c  )    
                    this.prodlist[index].totalUsed = totalUsed(this.prodlist[index].Unit_Area__c, this.areaSizeM, this.prodlist[index].Rate2__c);
                    this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2);
                    this.appTotalPrice = appTotal(this.prodlist)
                    //this.totalCostPerM = roundNum(this.appTotalPrice/(this.areaSizeM/1000),2); 
                    let costs = perProduct(this.prodlist[index].Total_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c);
                    let prodCost = pricePerUnit(this.prodlist[index].Unit_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c,this.prodlist[index].Unit_Area__c);
                    this.prodlist[index].Cost_per_M__c = prodCost.perThousand;
                    this.prodlist[index].Cost_per_Acre__c = prodCost.perAcre; 
                    this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    //this.prodCostM = costs.perThousand;
                    this.prodCostM = this.prodlist[index].Cost_per_M__c; 
                    this.prodCostA = this.prodlist[index].Cost_per_Acre__c;
                    this.prodAreaCost = this.areaAcres * this.costPerAcre; 
                    this.treatedAcreage = areaTreated(this.prodlist[index].Product_Size__c,this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c ); 
                    this.productIds.includes(this.prodlist[index].Product__c) ? '': this.productIds.push(this.prodlist[index].Product__c);
                    //console.log(1,this.prodlist[index].Unit_Area__c,2, this.prodlist[index].Rate2__c, 3,this.areaSizeM,4, this.prodlist[index].Product_Size__c)
                    if(this.prodlist[index].isFert){
                        let fert = this.prodlist[index].Product_Type__c === 'Dry' ? calcDryFert(this.prodlist[index].Rate2__c, this.prodlist[index]) : calcLiqFert(this.prodlist[index].Rate2__c, this.prodlist[index]);
                        this.prodlist[index].N__c = fert.n;
                        this.prodlist[index].P__c = fert.p;
                        this.prodlist[index].K__c = fert.k;
                        let totalFert = sumFert(this.prodlist)
                        this.appTotalN = roundNum(totalFert.N__c, 4);
                        this.appTotalP = roundNum(totalFert.P__c, 4);
                        this.appTotalK = roundNum(totalFert.K__c, 4);

                    }else{
                        this.prodlist[index].N__c = 0;
                        this.prodlist[index].P__c = 0;
                        this.prodlist[index].K__c = 0;
                   }
                }else if(this.prodlist[index].Unit_Area__c ==='100 Gal'){
                    this.prodlist[index].isLowVol__c = true; 
                    this.prodlist[index].unitAreaStyles = 'slds-col slds-size_2-of-12 lowVolume'
                    this.prodlist[index].Rate2__c = value
                    let {Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c, Apply_Percent__c} = this.prodlist[index];
    
                    if(Spray_Vol_M__c>0 && Rate2__c> 0){
                       
                        let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c, Apply_Percent__c) 
                        console.log(finished)
                        //updateValues
                        this.prodlist[index].Units_Required__c = lvUnits(this.areaSizeM, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                        this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2);
                        
                         
                        this.prodlist[index].Cost_per_M__c = finished.singleThousand;
                        this.prodlist[index].Cost_per_Acre__c = finished.singleAcre;
                        this.prodlist[index].Acres_Treated__c = finished.acresTreated;
                        this.prodCostM = finished.singleThousand;
                        this.prodCostA = finished.singleAcre;
                        this.treatedAcreage = finished.acresTreated
                        //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                        
                        this.appTotalPrice = appTotal(this.prodlist); 
                        this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    }
    
                   }
                
            }, this.numericKey('rate', e.target)) 
           }

           handleLowVol(e){
            const value = this.prepareNumericChange(e, 'spray');
            if (value === undefined) return;
            let index = this.prodlist.findIndex(prod => prod.Product_Code__c === e.target.name);
            
            if(index < 0){
                return;
            }else{
                
                this.scheduleCalculation(()=>{
                    
                 let sprayVolum = value;
                 this.prodlist[index].Spray_Vol_M__c = sprayVolum;
                 this.updateChemicalRates(this.prodlist[index]);
                 this.productIds.includes(this.prodlist[index].Product__c) || this.productIds.push(this.prodlist[index].Product__c);
                 if (!(this.prodlist[index].Rate2__c > 0)) return; 
                 let {Rate2__c, Product_Size__c, Unit_Price__c, Apply_Percent__c} = this.prodlist[index];
                 let finished = lowVolume(Rate2__c, Product_Size__c, sprayVolum, Unit_Price__c) 
                 
                 //updateValues
                 this.prodlist[index].Units_Required__c = lvUnits(this.areaSizeM, sprayVolum, Product_Size__c, Rate2__c, Apply_Percent__c);
                 this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2);
                 
                 this.prodlist[index].Spray_Vol_M__c = sprayVolum; 
                 this.prodlist[index].Cost_per_M__c = finished.singleThousand;
                 this.prodlist[index].Cost_per_Acre__c = finished.singleAcre;
                 this.prodlist[index].Acres_Treated__c = finished.acresTreated;
                 this.prodCostM = finished.singleThousand;
                 this.prodCostA = finished.singleAcre;
                 this.treatedAcreage = finished.acresTreated
                 //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                 this.treatedAcreage = finished.acresTreated
                 this.appTotalPrice = appTotal(this.prodlist); 
                 this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)

                }, this.numericKey('spray', e.target))

            }
           }

           handleUnitArea(e){
            this.flushCalculation();
            let index = this.prodlist.findIndex(prod => prod.Product2Id === e.target.name);
            
            if (index < 0) return;
            this.prodlist[index].Unit_Area__c = e.detail.value;
            try { this.updateChemicalRates(this.prodlist[index]); }
            catch (error) { 
                this.calculationErrors.set(`unit:${e.target.name}`, error);
                this.showCalculationError(error);
                return;
            }
            this.calculationErrors.delete(`unit:${e.target.name}`);
            this.productIds.includes(this.prodlist[index].Product__c) || this.productIds.push(this.prodlist[index].Product__c);
            //show low volume or not
            this.prodlist[index].isLowVol__c = e.detail.value!= '100 Gal'? false: true;;
            this.prodlist[index].unitAreaStyles = e.detail.value!= '100 Gal' ?'slds-col slds-size_2-of-12': 'slds-col slds-size_2-of-12 lowVolume'
            
            if(this.prodlist[index].Rate2__c > 0 && e.detail.value!= '100 Gal'){
             this.prodlist[index].Units_Required__c = unitsRequired(this.prodlist[index].Unit_Area__c, this.prodlist[index].Rate2__c, this.areaSizeM, this.prodlist[index].Product_Size__c, this.prodlist[index].Apply_Percent__c  );
             this.prodlist[index].totalUsed = totalUsed(this.prodlist[index].Unit_Area__c, this.areaSizeM, this.prodlist[index].Rate2__c);
             this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2);

             let costs = perProduct(this.prodlist[index].Total_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c);
             let prodCost = pricePerUnit(this.prodlist[index].Unit_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c,this.prodlist[index].Unit_Area__c);
             this.prodlist[index].Cost_per_M__c = prodCost.perThousand;
             this.prodlist[index].Cost_per_Acre__c = prodCost.perAcre; 

             //this.prodCostM = costs.perThousand;
             this.prodCostM = prodCost.perThousand;
            
             this.prodCostA = costs.perAcre;
             this.prodAreaCost = this.areaAcres * this.costPerAcre; 
             
             this.treatedAcreage = areaTreated(this.prodlist[index].Product_Size__c,this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c );
             
             this.appTotalPrice = appTotal(this.prodlist);
             //this.totalCostPerM = roundNum(this.appTotalPrice/(this.areaSizeM/1000),2); 
             this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
             this.productIds.includes(this.prodlist[index].Product__c) ? '': this.productIds.push(this.prodlist[index].Product__c);
            //handle updating fertilizer amounts
             if(this.prodlist[index].isFert){
                let fert = this.prodlist[index].Product_Type__c === 'Dry' ? calcDryFert(this.prodlist[index].Rate2__c, this.prodlist[index]) : calcLiqFert(this.prodlist[index].Rate2__c, this.prodlist[index]);
                this.prodlist[index].N__c = fert.n;
                this.prodlist[index].P__c = fert.p;
                this.prodlist[index].K__c = fert.k;
                //get totals
                let totalFert = sumFert(this.prodlist)
                this.appTotalN = roundNum(totalFert.N__c, 4);
                this.appTotalP = roundNum(totalFert.P__c, 4);
                this.appTotalK = roundNum(totalFert.K__c, 4);
            }
            }else if(e.detail.value ==='100 Gal'){
                let {Rate2__c, Product_Size__c, Unit_Price__c, Spray_Vol_M__c, Cost_per_Acre__c, Apply_Percent__c} = this.prodlist[index];
                if(Spray_Vol_M__c>0 && Rate2__c> 0){
                     let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c) 
                
                    //updateValues
                     this.prodlist[index].Units_Required__c = lvUnits(this.areaSizeM, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                     this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2); 

                     this.prodlist[index].Cost_per_M__c = finished.singleThousand;
                     this.prodlist[index].Cost_per_Acre__c = finished.singleAcre;
                     this.prodCostM = finished.singleThousand;;
                     this.prodCostA = finished.singleAcre;
                     //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                     this.treatedAcreage = finished.acresTreated;
                     this.appTotalPrice = appTotal(this.prodlist); 
                     this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                }
            }
        }



        
           lineTotal = (units, charge)=> (units * charge).toFixed(2);
           newPrice(e){
            const value = this.prepareNumericChange(e, 'price');
            if (value === undefined) return;
            let index = this.prodlist.findIndex(prod => prod.Product2Id === e.target.name);
            let targetId = e.target.name; 

            this.scheduleCalculation(()=>{
                
                this.prodlist[index].Unit_Price__c = value;
                //console.log(typeof this.prodlist[index].Unit_Price__c +' unit Type');          
                    
                    if(this.prodlist[index].Unit_Price__c > 0 && this.prodlist[index].Unit_Area__c != '100 Gal'){
                    this.prodlist[index].Margin__c = roundNum((1 - (this.prodlist[index].Product_Cost__c /this.prodlist[index].Unit_Price__c))*100,2)
                    this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c,2);
                    
                    let costs = perProduct(this.prodlist[index].Total_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c);
                    let prodCost = pricePerUnit(this.prodlist[index].Unit_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c,this.prodlist[index].Unit_Area__c);
                    
                    this.prodlist[index].Cost_per_M__c = prodCost.perThousand;
                    this.prodlist[index].Cost_per_Acre__c = prodCost.perAcre; 
                    //this.prodCostM = costs.perThousand;
                    this.prodCostM = prodCost.perThousand 
                    this.prodCostA = costs.perAcre; 
                    this.prodAreaCost = this.areaAcres * this.prodlist[index].costA; 
                    this.appTotalPrice = appTotal(this.prodlist)
                    //this.totalCostPerM = roundNum(this.appTotalPrice/(this.areaSizeM/1000),2); 
                    this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    //this.handleWarning()
                }else if(this.prodlist[index].Unit_Price__c > 0 && this.prodlist[index].Unit_Area__c === '100 Gal'){
                    let {Rate2__c, Product_Size__c, Spray_Vol_M__c, Apply_Percent__c} = this.prodlist[index];

                    this.prodlist[index].Margin__c = roundNum((1 - (this.prodlist[index].Product_Cost__c /this.prodlist[index].Unit_Price__c))*100,2)

                    if(Spray_Vol_M__c>0 && Rate2__c> 0){
                        let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, this.prodlist[index].Unit_Price__c) 
                   
                       //updateValues
                        this.prodlist[index].Units_Required__c = lvUnits(this.areaSizeM, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                        this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2); 
   
                        this.prodlist[index].Cost_per_M__c = finished.singleThousand;
                        this.prodlist[index].Cost_per_Acre__c = finished.singleAcre;
                        this.prodCostM = finished.singleThousand;;
                        this.prodCostA = finished.singleAcre;
                        //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                        //this.treatedAcreage = areaTreated(this.prodlist[index].Product_Size__c,this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c );
                        this.appTotalPrice = appTotal(this.prodlist); 
                        this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                   }
                }else{
                    this.prodlist[index].Margin__c = 0;                
                    this.prodlist[index].Margin__c = roundNum(this.prodlist[index].Margin__c, 2);
                    this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c,2)
                    
                    let costs = perProduct(this.prodlist[index].Total_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c);
                    let prodCost = pricePerUnit(this.prodlist[index].Unit_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c,this.prodlist[index].Unit_Area__c);
                    
                    this.prodlist[index].Cost_per_M__c = prodCost.perThousand;
                    this.prodlist[index].Cost_per_Acre__c = prodCost.perAcre; 
                    
                    this.prodCostM = prodCost.perThousand 
                    this.prodCostA = costs.perAcre;
                    this.prodAreaCost = this.areaAcres * this.prodlist[index].costA; 
                    this.appTotalPrice = appTotal(this.prodlist);
                    this.totalCostPerM = roundNum(this.appTotalPrice/(this.areaSizeM/1000),2); 
                }
                let lOne = this.prodlist[index].Level_1_UserView__c;
                let floor = (this.prodlist[index].Product__r?.Floor_Price__c ?? this.prodlist[index].Floor_Price__c);
                let unitPrice = this.prodlist[index].Unit_Price__c;
                this.productIds.includes(this.prodlist[index].Product__c) ? '': this.productIds.push(this.prodlist[index].Product__c);
                this.handleWarning(targetId,lOne, floor, unitPrice, index)
                }, this.numericKey('price', e.target))
           }
           newMargin(m){
            const value = this.prepareNumericChange(m, 'margin');
            if (value === undefined) return;
                    let index = this.prodlist.findIndex(prod => prod.Product2Id === m.target.name)
                    let targetId = m.target.name;
                    // eslint-disable-next-line @lwc/lwc/no-async-operation
                    this.scheduleCalculation(()=>{
                            this.prodlist[index].Margin__c = value;
                            if(1- this.prodlist[index].Margin__c/100 > 0 && this.prodlist[index].Unit_Area__c != '100 Gal'){
                                this.prodlist[index].Unit_Price__c = roundNum(this.prodlist[index].Product_Cost__c /(1- this.prodlist[index].Margin__c/100),2);
                                this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2);

                                let costs = perProduct(this.prodlist[index].Total_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c);
                                let prodCost = pricePerUnit(this.prodlist[index].Unit_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c,this.prodlist[index].Unit_Area__c);
                    
                                this.prodlist[index].Cost_per_M__c = prodCost.perThousand;
                                this.prodlist[index].Cost_per_Acre__c = prodCost.perAcre; 
                                
                                this.prodCostM = prodCost.perThousand 
                                this.prodCostA = costs.perAcre; 
                                this.prodAreaCost = this.areaAcres * this.prodlist[index].costA; 
                                
                            
                            }else if(1- this.prodlist[index].Margin__c/100 > 0 && this.prodlist[index].Unit_Area__c === '100 Gal'){
                                let {Rate2__c, Product_Size__c, Spray_Vol_M__c, Apply_Percent__c} = this.prodlist[index];
                                
                                this.prodlist[index].Unit_Price__c = roundNum(this.prodlist[index].Product_Cost__c /(1- this.prodlist[index].Margin__c/100),2);
                                
                                if(Spray_Vol_M__c>0 && Rate2__c> 0){
                                    let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, this.prodlist[index].Unit_Price__c) 
                               
                                   //updateValues
                                    this.prodlist[index].Units_Required__c = lvUnits(this.areaSizeM, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                                    this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2); 
               
                                    this.prodlist[index].Cost_per_M__c = finished.singleThousand;
                                    this.prodlist[index].Cost_per_Acre__c = finished.singleAcre;
                                    this.prodCostM = finished.singleThousand;;
                                    this.prodCostA = finished.singleAcre;
                                    //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                                    //this.treatedAcreage = areaTreated(this.prodlist[index].Product_Size__c,this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c );
                                    this.appTotalPrice = appTotal(this.prodlist); 
                                    this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                               }
                            }else{
                                this.prodlist[index].Unit_Price__c = 0;
                                this.prodlist[index].Unit_Price__c = roundNum(this.prodlist[index].Unit_Price__c, 2); 
                                this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c,2);
                                
                                let costs = perProduct(this.prodlist[index].Total_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c);
                                let prodCost = pricePerUnit(this.prodlist[index].Unit_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c,this.prodlist[index].Unit_Area__c);
                    
                                this.prodlist[index].Cost_per_M__c = prodCost.perThousand;
                                this.prodlist[index].Cost_per_Acre__c = prodCost.perAcre; 
                                
                                this.prodCostM = prodCost.perThousand 
                                this.prodCostA = costs.perAcre; 
                                this.prodAreaCost = this.areaAcres * this.prodlist[index].costA; 
                                
                                
                            }
                            this.appTotalPrice = appTotal(this.prodlist)
                            //this.totalCostPerM = roundNum(this.appTotalPrice/(this.areaSizeM/1000),2); 
                            this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                            let lOne = this.prodlist[index].Level_1_UserView__c;
                            let floor = (this.prodlist[index].Product__r?.Floor_Price__c ?? this.prodlist[index].Floor_Price__c);
                            let unitPrice = this.prodlist[index].Unit_Price__c;
                            this.productIds.includes(this.prodlist[index].Product__c) ? '': this.productIds.push(this.prodlist[index].Product__c);
                            this.handleWarning(targetId, lOne, floor, unitPrice, index)
                }, this.numericKey('margin', m.target))
            }
                newApplyPercent(x){
            const value = this.prepareNumericChange(x, 'area');
            if (value === undefined) return;
                    let index = this.prodlist.findIndex(prod => prod.Product2Id === x.target.name)
                    this.scheduleCalculation(()=>{
                        this.prodlist[index].Apply_Percent__c = value;
                        if(this.prodlist[index].Unit_Area__c != '' && this.prodlist[index].Unit_Area__c != null && this.prodlist[index].Unit_Area__c != '100 Gal' ){
                    //console.log('uofm',this.prodlist[index].Unit_Area__c,'rate', this.prodlist[index].Rate2__c,'area size', this.areaSize,'product size', this.prodlist[index].size)
                    this.prodlist[index].Units_Required__c = unitsRequired(this.prodlist[index].Unit_Area__c, this.prodlist[index].Rate2__c, this.areaSizeM, this.prodlist[index].Product_Size__c, this.prodlist[index].Apply_Percent__c )    
                    this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c,2);
                    let costs = perProduct(this.prodlist[index].Total_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c);
                    let prodCost = pricePerUnit(this.prodlist[index].Unit_Price__c, this.prodlist[index].Product_Size__c, this.prodlist[index].Rate2__c,this.prodlist[index].Unit_Area__c);
                    this.prodlist[index].Cost_per_M__c = prodCost.perThousand;
                    this.prodlist[index].Cost_per_Acre__c = prodCost.perAcre; 
                    this.prodCostM = prodCost.perThousand;
                    this.prodCostA = prodCost.perAcre;
                    this.prodAreaCost = this.areaAcres * this.costPerAcre; 
                    this.treatedAcreage = areaTreated(this.prodlist[index].Product_Size__c,this.prodlist[index].Rate2__c, this.prodlist[index].Unit_Area__c );
                    this.prodlist[index].Acres_Treated__c = this.treatedAcreage
                    this.appTotalPrice = appTotal(this.prodlist);
                    this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    if(this.prodlist[index].isFert){
                        let fert = this.prodlist[index].Product_Type__c === 'Dry' ? calcDryFert(this.prodlist[index].Rate2__c, this.prodlist[index]) : calcLiqFert(this.prodlist[index].Rate2__c, this.prodlist[index]);
                        this.prodlist[index].N__c = fert.n;
                        this.prodlist[index].P__c = fert.p;
                        this.prodlist[index].K__c = fert.k;
                        
                        let totalFert = sumFert(this.prodlist)
                        this.appTotalN = roundNum(totalFert.N__c, 4);
                        this.appTotalP = roundNum(totalFert.P__c, 4);
                        this.appTotalK = roundNum(totalFert.K__c, 4); 
                    } 
                }else if(this.prodlist[index].Unit_Area__c ==='100 Gal'){
                    this.prodlist[index].isLowVol__c = true; 
                    this.prodlist[index].unitAreaStyles = 'slds-col slds-size_2-of-12 lowVolume'
    
                    let {Rate2__c, Product_Size__c, Unit_Price__c, Spray_Vol_M__c, Cost_per_Acre__c, Apply_Percent__c} = this.prodlist[index];
                    if(Spray_Vol_M__c>0 && Rate2__c> 0){
                         let finished = lowVolume(Rate2__c, Product_Size__c, Spray_Vol_M__c, Unit_Price__c) 
                    
                        //updateValues
                        this.prodlist[index].Units_Required__c = lvUnits(this.areaSizeM, Spray_Vol_M__c, Product_Size__c, Rate2__c, Apply_Percent__c);
                        this.prodlist[index].Total_Price__c = roundNum(this.prodlist[index].Units_Required__c * this.prodlist[index].Unit_Price__c, 2);
                         
                         this.prodlist[index].Cost_per_M__c = finished.singleThousand;
                         this.prodlist[index].Cost_per_Acre__c = finished.singleAcre;
                         this.prodCostM = finished.singleThousand;;
                         this.prodCostA = finished.singleAcre;
                         //this.prodAreaCost = this.areaAcres * this.costPerAcre;
                         this.treatedAcreage = finished.acresTreated
                         this.prodlist[index].Acres_Treated__c = finished.acresTreated
                         this.appTotalPrice = appTotal(this.prodlist); 
                         this.totalCostPerM = roundNum(Object.values(this.prodlist).reduce((t,{Cost_per_M__c})=>t+Cost_per_M__c,0),2)
                    }
    
                   }
                    }, this.numericKey('area', x.target))
                }
            prodNote(e){
                console.log(e.detail.value);
                let index = this.prodlist.findIndex(prod => prod.Product2Id === e.target.name) 
                this.prodlist[index].Note__c = e.detail.value; 
                this.productIds.includes(this.prodlist[index].Product__c) ? '': this.productIds.push(this.prodlist[index].Product__c);
            }

//Manual Line Items update. These are for products ATS does not stock 
            manName(e){
                let index = this.prodlist.findIndex(prod => prod.Id === e.target.name) 
                this.prodlist[index].Note_Other__c = e.detail.value;             
            }

            manSize(e) {
                const value = this.prepareNumericChange(e, 'package');
                if (value === undefined) return;
                this.scheduleCalculation(() => {

                let index = this.prodlist.findIndex(prod => prod.Id === e.target.name)
                this.prodlist[index].Manual_Charge_Size__c = value; 
                this.prodlist[index].Product_Size__c = value;
                this.productIds.includes(this.prodlist[index].Product__c) ? '': this.productIds.push(this.prodlist[index].Product__c);
                if(this.prodlist[index].Rate2__c > 0){
                    this.prodlist[index].Units_Required__c = unitsRequired(this.prodlist[index].Unit_Area__c, this.prodlist[index].Rate2__c, this.areaSizeM, this.prodlist[index].Product_Size__c, this.prodlist[index].Apply_Percent__c  );
                }
                            }, this.numericKey('package', e.target));
            }
//remove product from app
async removeProd(productCode) {
    if (this.saving) return false;
    try { this.flushCalculation(); } catch (error) { this.showCalculationError(error); return false; }
    const line = (this.prodlist || []).find(row => row.Product_Code__c === productCode);
    if (!line || !confirm('Do you want to delete this product')) return false;
    this.setSaving(true);
    try {
        // Keep the row and totals visible until Salesforce confirms the deletion.
        if (line.Id) await deleteRecord(line.Id);
        this.prodlist = this.prodlist.filter(row => row !== line);
        this.productIds = (this.productIds || []).filter(id => id !== line.Product__c);
        this.appTotalPrice = appTotal(this.prodlist);
        const sqft = Number(this.areaSizeM);
        this.totalCostPerM = sqft > 0 ? roundNum(this.appTotalPrice / (sqft / 1000), 2) : 0;
        const fertility = sumFert(this.prodlist);
        this.appTotalN = roundNum(Number(fertility.N__c) || 0, 4);
        this.appTotalP = roundNum(Number(fertility.P__c) || 0, 4);
        this.appTotalK = roundNum(Number(fertility.K__c) || 0, 4);
        this.showProdInfo = false;
        this.goodPricing = this.isDropShip ? false : !checkPricing(this.prodlist);
        this.dispatchEvent(new CustomEvent('price', {detail:this.goodPricing}));
        this.dirty = true;
        this.dispatchEvent(new ShowToastEvent({title:'Success', message:'Product removed', variant:'success'}));
        return true;
    } catch (error) {
        this.dispatchEvent(new ShowToastEvent({title:'Error deleting record', message:errorMessage(error), variant:'error'}));
        return false;
    } finally { this.setSaving(false); }
}
//catch new prod
listenNewProd(x){
    console.log('new prod')
        const newProd = x.detail?.rowProduct ?? x.detail.Product__c;
        const alreadyThere = alreadyAdded(newProd, this.prodlist);
        if(!alreadyThere && x.detail.rowProduct != undefined){
            this.handleNewProd(x)
        }else if(!alreadyThere){
            this.handleHistoric(x);  
        }else{
            return;
        }
}

handleNewProd(x){
    this.dirty = true;
    //let passed = x.detail.rowProduct;
    this.prodlist = [...this.prodlist,this.initializeChemicalRates({
        chemicalLoads: this.selectedChemicalLoads(x.detail),
        Id: '',
        Product__c: x.detail.rowProduct,
        Product_Name__c: x.detail.rowName,
        Product_Code__c: x.detail.rowCode,
        Apply_Percent__c: 100,    
        Rate2__c: 0,
        Application__c: this.updateAppId,
        Note__c: '' ,
        Units_Required__c: 1,
        Unit_Area__c: pref(this.areaUM, x.detail.rowProdType),  
        Unit_Price__c: x.detail.rowAgency ? x.detail.rowFlrPrice : x.detail.rowUnitPrice,
        Product_Cost__c: x.detail.rowAgency ? 0.0 : x.detail.rowCost , 
        Margin__c: x.detail.rowAgency ? "" : x.detail.rowMargin, 
        Total_Price__c: x.detail.rowAgency ? x.detail.rowFlrPrice : x.detail.rowUnitPrice,
        Cost_per_M__c: 0,
        Cost_per_Acre__c: 0, 
        Product_Size__c: x.detail.rowSize,
        allowEdit: x.detail.rowAgency ? true : false,
        altPriceBookEntryId__c: x.detail.alt_PBE_Id,
        altPriceBookId__c: x.detail.alt_PB_Id,
        altPriceBookName__c: x.detail.alt_PB_Name,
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
        totalUsed: 0, 
        Product_Type__c: x.detail.rowProdType,
        Product_SDS_Label__c:x.detail.rowWebSiteLabel,
        Note_Other__c: '',
        Manual_Charge_Size__c: 0,
        //for style updates
        unitAreaStyles:'slds-col slds-size_2-of-12',
        manCharge: x.detail.rowName.toLowerCase().includes('manual charge'),
        isLowVol__c: false,
        Spray_Vol_M__c: ''
    })]
    this.productIds.includes(x.detail.rowProduct) ? '': this.productIds.push(x.detail.rowProduct);
}
handleHistoric(x){
    this.dirty = true;
    this.prodlist = [...this.prodlist,this.initializeChemicalRates({
        chemicalLoads: this.selectedChemicalLoads(x.detail),
        Id: '',
        Product__c: x.detail.Product__c,
        Product_Name__c: x.detail.Name,
        Product_Code__c: x.detail.ProductCode,   
        Rate2__c: 0,
        Application__c: this.updateAppId,
        Apply_Percent__c: 100, 
        Note__c: '' ,
        Units_Required__c: 1,
        Unit_Area__c: pref(this.areaUM, x.detail.Product_Type__c),  
        Unit_Price__c: x.detail.agency ? x.detail.floorPrice : x.detail.unitCost,
        Product_Cost__c: x.detail.agency ? 0.0 : x.detail.unitCost , 
        Margin__c: x.detail.agency ? "" : x.detail.margin, 
        Total_Price__c: x.detail.agency ? x.detail.floorPrice : x.detail.UnitPrice,
        Cost_per_M__c: 0,
        Cost_per_Acre__c: 0, 
        Product_Size__c: x.detail.Product_Size__c,
        allowEdit: x.detail.agency ? true : false,
        altPriceBookEntryId__c: x.detail.alt_PBE_Id,
        altPriceBookId__c: x.detail.alt_PB_Id,
        altPriceBookName__c: x.detail.alt_PB_Name,
        Area__c:  this.areaId,
        nVal: x.detail.nVal,
        pVal: x.detail.pVal,
        kVal: x.detail.kVal,
        N__c: 0.0,
        P__c: 0.0,
        K__c: 0.0, 
        isFert: x.detail.isFert,
        galLb: x.detail.galWeight,
        Product2Id: x.detail.Product__c,
        goodPrice: true, 
        agencyProd: x.detail.agency,
        Floor_Price__c: x.detail.floorPrice, 
        title:  x.detail.agency ? 'Agency Product': `Unit Price - Flr $${x.detail.floorPrice}`,
        showNote: false,
        btnLabel: 'Add Note',
        btnValue: 'Note', 
        totalUsed: 0, 
        Product_Type__c: x.detail.Product_Type__c,
        Product_SDS_Label__c:x.detail.labelURL,
        Note_Other__c: '',
        Manual_Charge_Size__c: 0,
        manCharge:false, //x.detail.Name.toLowerCase().includes('manual charge'),
        //for style update ultra low volume
        unitAreaStyles:'slds-col slds-size_2-of-12',
        isLowVol__c: false,
        Spray_Vol_M__c: ''
    })]
    this.productIds.includes(x.detail.Product__c) ? '': this.productIds.push(x.detail.Product__c);
}

//Display proudct info
// productName;
// productCost;
// treatedAcreage;
prodN
prodP
prodK
foundPriceBook
hiMouse(e){
    if (this.compact && e.type === 'click') {
        const information = this.template.querySelector('.planner-information details');
        if (information) { information.open = true; information.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }
    this.showProdInfo = true; 
    let index = this.prodlist[e.currentTarget.dataset.code]
    //console.log(index)
    this.productName = index.Product_Name__c;
    this.productCost = index.agencyProd ? 'Agency':index.Product_Cost__c;
    this.foundPriceBook = index.altPriceBookName__c;
    this.levelOne = index.Level_1_UserView__c;
    this.levelTwo = index.Level_2_UserView__c;
    this.prodFloor = index.Floor_Price__c; 
    this.prodCostM = index.isLowVol__c ? index.Cost_per_M__c : pricePerUnit(index.Unit_Price__c, index.Product_Size__c, index.Rate2__c, index.Unit_Area__c).perThousand;
    this.prodCostA =  index.isLowVol__c ? index.Cost_per_Acre__c :pricePerUnit(index.Unit_Price__c, index.Product_Size__c, index.Rate2__c, index.Unit_Area__c).perAcre;
    this.treatedAcreage = index.isLowVol__c ? index.Acres_Treated__c : areaTreated(index.Product_Size__c,index.Rate2__c, index.Unit_Area__c );
    this.prodN = index.N__c;
    this.prodP = index.P__c;
    this.prodK = index.K__c; 
}
byeMouse(e){
//console.log('run mouse')
}
    newAppNote(event){
        this.wasNewNote = true; 
        this.oppNote = event.detail.value
    }
///UPDATE ALL OPTIONS HERE
radioSelection
setBTN(x){
    this.radioSelection = x.target.value; 
}
get radioOpts(){
    return [
            { label: 'Edit just this event', value: 'one' },
            { label: 'Update Series', value: 'series' },
            {label:'Products in Area', value:'area'},
            {label:'Products in Program', value:'program'}
        ]
}

    evalUpdates(){
        if(this.radioSelection === undefined){
           //alert need 
            return
        }else if(this.radioSelection != "one"){
            //this.updateMulti = true;
            this.update2()
        }else{
            this.updateMulti = false;  
            this.update();
        }
        
    }

    cancelEval(){
        this.updateMulti = false; 
    }
///THIS EVALUATES THE MULTI UPDATE APPLICATIONS STARTS THE UPDATE PROCESS!!!!!!!!
    @api
    evalUpdate(){
        try { this.finishNumericEdits(); }
        catch (error) { this.showCalculationError(error); return; }
        if(this.multiApp){
            this.updateMulti = true;
            
 
        }else{
            this.update(); 
        }
    }

    // Await each write so list refresh and success occur only after persistence finishes.
    @api async update2() { return this.persistApplication(true); }
    @api async update() { return this.persistApplication(false); }

    async persistApplication(includeScope) {
        if (this.saving) return;
        if (this.inline && this.loadError) {
            this.dispatchEvent(new ShowToastEvent({ title: 'Reload application first', message: 'Use Retry to reload saved product records before saving again.', variant: 'warning' }));
            return;
        }
        try { this.finishNumericEdits(); }
        catch (error) {
            this.dispatchEvent(new ShowToastEvent({ title: 'Unable to calculate application', message: errorMessage(error), variant: 'error' }));
            return;
        }
        if (!this.appName || !this.appDate) {
            this.dispatchEvent(new ShowToastEvent({ title: 'Application details required', message: 'Enter an application name and date before saving.', variant: 'warning' }));
            return;
        }
        this.setSaving(true);
        this.loaded = false;
        try {
            const params = {
                appName: this.appName, appDate: this.appDate, appArea: this.areaId,
                appNote: this.oppNote, ds: this.isDropShip, tankSize: this.tankSize,
                measurement: this.sprayMeasure, volume: this.spraySize
            };
            await updateApplication({ wrapper: params, id: this.appId, newNote: this.wasNewNote });
            const productResult = await updateProducts({ products: this.productsForSave() });
            if (productResult !== 'success') throw new Error(productResult || 'Product update failed.');
            if (this.prodlist.length && this.productIds.length) {
                const scope = {
                    prodIds: this.productIds, appDate: this.appDate,
                    parentId: this.previousAppId,
                    currentRecId: this.appId
                };
                if (includeScope) Object.assign(scope, {
                    parentAp: this.parentApp, updateType: this.radioSelection,
                    area: this.areaId, program: this.programId
                });
                await multiUpdateProd(scope);
            }
            this.dirty = false;
            this.updateMulti = false;
            this.dispatchEvent(new ShowToastEvent({ title: 'Success', message: 'Application and products updated.', variant: 'success' }));
            // Reload persisted lines so added products receive their Salesforce IDs
            // before another save. The workspace keeps the same application selected.
            if (this.inline) await this.loadProducts();
            this.dispatchEvent(new CustomEvent('update'));
            if (!this.inline) this.cancel();
        } catch (error) {
            this.dispatchEvent(new ShowToastEvent({ title: 'Application save did not complete', message: errorMessage(error) + ' Some earlier steps may have saved; review before retrying.', variant: 'error' }));
        } finally {
            this.loaded = true;
            this.setSaving(false);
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

    initPriceCheck(){
        //this.hasRendered = false; 
        
        
            for(let i=0; i<this.prodlist.length; i++){
                //console.log(this.selection[i])
                let target = this.prodlist[i].Product2Id;
                //let level = Number(this.selection[i].lOne);
                let floor = Number((this.prodlist[i].Product__r?.Floor_Price__c ?? this.prodlist[i].Floor_Price__c));
                let price = Number(this.prodlist[i].Unit_Price__c);
                //let isManProduct = this.prodList[i].manFloor
                if(price<floor){
                if (this.template.querySelector(`[data-id="${target}"]`)) this.template.querySelector(`[data-id="${target}"]`).style.color = "red";
                if (this.template.querySelector(`[data-margin="${target}"]`)) this.template.querySelector(`[data-margin="${target}"]`).style.color = "red";
                    this.prodlist[i].goodPrice = false;
                    //this used to allow the save button Now we are sitting a check box on the opportunity if there is a floor violation. 
                    //so check box = true means it is checked if false it is unchecked which is the opposite of how we used to do things. 
                    this.goodPricing = false;
                    //check for manufacture floor violations
                    //this.hasManufacturerViolation = isManProduct ? true: false; 
                    console.log(this.prodlist[i])
                }
            }
            //call inventory 
           //this.initQtyCheck();    
    }
    //handle price warnings
    handleWarning = (targ, lev, flr, price, ind)=>{
        console.log(1,targ, 2,lev , 3,flr , 4,price, 5, ind );
        if(this.isDropShip){
            return;
        }else{
            if(price > lev){        
                if (this.template.querySelector(`[data-id="${targ}"]`)) this.template.querySelector(`[data-id="${targ}"]`).style.color = "black";
                if (this.template.querySelector(`[data-margin="${targ}"]`)) this.template.querySelector(`[data-margin="${targ}"]`).style.color = "black";
                this.prodlist[ind].goodPrice = true; 
               
            }else if(price<lev && price>=flr){
                if (this.template.querySelector(`[data-id="${targ}"]`)) this.template.querySelector(`[data-id="${targ}"]`).style.color = "orange";
                if (this.template.querySelector(`[data-margin="${targ}"]`)) this.template.querySelector(`[data-margin="${targ}"]`).style.color = "orange";
                this.prodlist[ind].goodPrice = true;
                
            }else if(price===lev && price>=flr){
                if (this.template.querySelector(`[data-id="${targ}"]`)) this.template.querySelector(`[data-id="${targ}"]`).style.color = "black";
                if (this.template.querySelector(`[data-margin="${targ}"]`)) this.template.querySelector(`[data-margin="${targ}"]`).style.color = "black";
                this.prodlist[ind].goodPrice = true;
                
            }else if(price<flr){
                if (this.template.querySelector(`[data-id="${targ}"]`)) this.template.querySelector(`[data-id="${targ}"]`).style.color = "red";
                if (this.template.querySelector(`[data-margin="${targ}"]`)) this.template.querySelector(`[data-margin="${targ}"]`).style.color = "red";
                this.prodlist[ind].goodPrice = false;
            }
            //seems backward but using a disable btn on the productTable. So if it's bad I need to return a true so the button is disabled. 
            this.goodPricing = checkPricing(this.prodlist) === true ? false : true;
    
            
                this.dispatchEvent(new CustomEvent('price',{
                    detail: this.goodPricing
                })); 
        }
        
    }
    handleDropShip(evt){
        evt.preventDefault();
        this.isDropShip = evt.target.checked;
        console.log(this.isDropShip)
        if(this.isDropShip && this.goodPricing){
            this.dispatchEvent(new CustomEvent('price',{
                detail: false
            }));
        }
    }

    get measOptions() {
        return [
            { label: 'M', value: 'M' },
            { label: 'Acre', value: 'Acre' }
            
        ];
    }
    //value={tankSize} step="0.01" onchange={setTankSize}
    setVolume(x) {
        const value = this.prepareNumericChange(x, 'volume');
        if (value === undefined) return;
        this.scheduleCalculation(() => { this.spraySize = value; }, this.numericKey('volume', x.target));
    }

    setUoM(x){
        this.sprayMeasure = x.detail.value; 
        console.log('sprayMeasure ', this.sprayMeasure)
    }
    setTankSize(x) {
        const value = this.prepareNumericChange(x, 'tank');
        if (value === undefined) return;
        this.scheduleCalculation(() => { this.tankSize = value; }, this.numericKey('tank', x.target));
    }

    cleanSnapshot;
    editSnapshot() { return applicationSnapshot({name:this.appName,date:this.appDate,area:this.areaId,note:this.oppNote,directShip:this.isDropShip,tank:this.tankSize,volume:this.spraySize,unit:this.sprayMeasure}, this.prodlist); }
    captureCleanState() {
        this.cleanSnapshot = this.editSnapshot();
        this.dirty = false;
    }

}
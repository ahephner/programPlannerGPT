import { api } from 'lwc';
import LightningModal from 'lightning/modal';
import { createRecord, updateRecord } from 'lightning/uiRecordApi';
import getAreas from '@salesforce/apex/appProduct.areaModel';
import getPickListValues from '@salesforce/apex/lwcHelper.getPickListValues';
import { errorMessage } from 'c/programPlannerModel';

const SQUARE_FEET_PER_ACRE = 43560;
const roundSize = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const positive = value => value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value)) && Number(value) > 0;

export default class AreaModel extends LightningModal {
    @api recid;
    @api startNew = false;
    loading = true;
    saving = false;
    error;
    areas = [];
    areaId = '';
    newArea = false;
    sqFt = '';
    acreSize = '';
    areaName = '';
    areaAcres = '';
    feet = '';
    prefUM = 'M';
    finishSpray = '';
    stand = '';
    note = '';
    typeOptions = [];
    categoryOptions = [];
    picklistsLoaded = false;
    originalAreaId;
    sizeChanged = false;

    connectedCallback() { this.start(); }
    get busy() { return this.loading || this.saving; }
    get saveDisabled() { return this.busy || !this.areaId || this.existingOrnamental; }
    get existingOrnamental() { return !this.newArea && this.selectedArea?.Pref_U_of_M__c === '100 Gal'; }
    get ornamentalArea() { return this.prefUM === '100 Gal'; }
    get selectedArea() { return this.areas.find(area => area.Id === this.areaId); }
    get existingSelected() { return Boolean(this.selectedArea); }
    get areaOptions() {
        return [{ label: 'Select an area', value: '', selected: !this.areaId },
            ...this.areas.map(area => ({ label: area.Name, value: area.Id, selected: area.Id === this.areaId })),
            { label: '+ New area', value: 'New', selected: this.areaId === 'New' }];
    }
    get setSize() {
        return [
            { label: 'Acre', value: 'Acre' },
            { label: 'Per 1,000 sq ft', value: 'M' },
            { label: 'Ornamental application', value: '100 Gal' },
            { label: 'Pond', value: 'Pond' }
        ];
    }
    async start() {
        this.loading = true;
        this.error = undefined;
        try {
            if (!this.recid) throw new Error('A Program record is required to manage areas.');
            this.areas = await getAreas({ recordId: this.recid });
            if (this.startNew) { this.selectArea('New'); await this.loadPicklists(); }
            else if (this.areas.length) this.selectArea(this.areas[0].Id);
        } catch (error) { this.error = errorMessage(error); }
        finally { this.loading = false; }
    }
    async selectChange(event) {
        this.error = undefined;
        this.selectArea(event.target.value);
        if (this.newArea) await this.loadPicklists();
    }
    selectArea(id) {
        this.areaId = id;
        this.originalAreaId = id;
        this.newArea = id === 'New';
        this.sizeChanged = false;
        const area = this.selectedArea;
        this.sqFt = area?.Area_Sq_Feet__c ?? '';
        this.acreSize = area?.Area_Acres__c ?? '';
        if (this.newArea) {
            this.areaName = '';
            this.feet = '';
            this.areaAcres = '';
            this.prefUM = 'M';
            this.finishSpray = '';
            this.stand = '';
            this.note = '';
        }
    }
    async loadPicklists() {
        if (this.picklistsLoaded) return;
        this.loading = true;
        try {
            const [turf, category] = await Promise.all([
                getPickListValues({ objName: 'Area__c', fieldAPI: 'Turf_Type__c' }),
                getPickListValues({ objName: 'Area__c', fieldAPI: 'Type__c' })
            ]);
            this.typeOptions = turf.map(option => ({ label: option.label, value: option.value }));
            this.categoryOptions = [{ label: 'None', value: '' }, ...category.map(option => ({ label: option.label, value: option.value }))];
            this.picklistsLoaded = true;
        } catch (error) { this.error = errorMessage(error); }
        finally { this.loading = false; }
    }
    handleThousands(event) {
        this.sqFt = event.detail.value;
        this.acreSize = positive(this.sqFt) ? roundSize(Number(this.sqFt) / SQUARE_FEET_PER_ACRE) : '';
        this.sizeChanged = true;
    }
    handleAcre(event) {
        this.acreSize = event.detail.value;
        this.sqFt = positive(this.acreSize) ? roundSize(Number(this.acreSize) * SQUARE_FEET_PER_ACRE) : '';
        this.sizeChanged = true;
    }
    newFeet(event) {
        this.feet = event.detail.value;
        this.areaAcres = positive(this.feet) ? roundSize(Number(this.feet) / SQUARE_FEET_PER_ACRE) : '';
    }
    newAcre(event) {
        this.areaAcres = event.detail.value;
        this.feet = positive(this.areaAcres) ? roundSize(Number(this.areaAcres) * SQUARE_FEET_PER_ACRE) : '';
    }
    newName(event) { this.areaName = event.detail.value; }
    newUM(event) { this.prefUM = event.detail.value; }
    setType(event) { this.stand = event.detail.value; }
    newType(event) { this.note = event.detail.value; }
    setFinishSpray(event) { this.finishSpray = event.detail.value; }
    validInputs() {
        return [...this.template.querySelectorAll('.validate')].reduce((valid, input) => {
            input.reportValidity();
            return input.checkValidity() && valid;
        }, true);
    }
    async handleSave() {
        if (this.busy || !this.existingSelected || this.existingOrnamental) return;
        this.error = undefined;
        if (!this.validInputs()) return;
        if (!positive(this.sqFt) || !Number.isFinite(Number(this.acreSize)) || Number(this.acreSize) < 0) {
            this.error = 'Enter a positive area size before saving.';
            return;
        }
        if (!this.sizeChanged) { this.close({ saved: false, areaId: this.areaId }); return; }
        this.saving = true;
        this.disableClose = true;
        try {
            await updateRecord({ fields: {
                Id: this.areaId,
                Area_Sq_Feet__c: roundSize(this.sqFt),
                Area_Acres__c: roundSize(this.acreSize)
            } });
            this.disableClose = false;
            this.close({ saved: true, areaId: this.areaId });
        } catch (error) { this.error = errorMessage(error); }
        finally { this.saving = false; this.disableClose = false; }
    }
    async saveArea() {
        if (this.busy || !this.newArea) return;
        this.error = undefined;
        if (!this.picklistsLoaded) { this.error = 'Load the area options before saving.'; return; }
        if (!this.validInputs()) return;
        if (!this.areaName.trim() || !this.prefUM ||
            (this.ornamentalArea ? !positive(this.finishSpray) : !positive(this.feet) || !this.stand)) {
            this.error = 'Complete the required area fields before saving.';
            return;
        }
        this.saving = true;
        this.disableClose = true;
        try {
            const fields = {
                Name: this.areaName.trim(), Program__c: this.recid,
                Pref_U_of_M__c: this.prefUM, Ornamental_Area__c: this.ornamentalArea
            };
            if (this.note) fields.Type__c = this.note;
            if (this.ornamentalArea) fields.Required_Gallons__c = Number(this.finishSpray);
            else {
                fields.Area_Sq_Feet__c = roundSize(this.feet);
                fields.Area_Acres__c = roundSize(this.areaAcres);
                fields.Turf_Type__c = this.stand;
            }
            const result = await createRecord({ apiName: 'Area__c', fields });
            this.disableClose = false;
            this.close({ saved: true, areaId: result.id, created: true });
        } catch (error) { this.error = errorMessage(error); }
        finally { this.saving = false; this.disableClose = false; }
    }
    cancel() { if (!this.saving) this.close({ saved: false }); }
}

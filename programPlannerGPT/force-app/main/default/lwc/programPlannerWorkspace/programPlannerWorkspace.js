import { LightningElement, api, wire } from 'lwc';
import AreaModel from 'c/areaModel';
import FORM_FACTOR from '@salesforce/client/formFactor';
import { getRecord, getFieldValue, deleteRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import LightningConfirm from 'lightning/confirm';
import { NavigationMixin } from 'lightning/navigation';
import { MessageContext, subscribe, unsubscribe } from 'lightning/messageService';
import PROGRAM_CHANNEL from '@salesforce/messageChannel/Program_Builder__c';
import getApps from '@salesforce/apex/appProduct.getAppsWViolations';
import getAreas from '@salesforce/apex/appProduct.getAreas';
import getLinks from '@salesforce/apex/ProgramPlannerData.getProductApplications';
import cloneSingleApp from '@salesforce/apex/cpqProgramClone.cloneSingleApp';
import PROGRAM_NAME from '@salesforce/schema/Program__c.Name';
import ACCOUNT_ID from '@salesforce/schema/Program__c.Account__c';
import ACCOUNT_NAME from '@salesforce/schema/Program__c.Account__r.Name';
import { visibleApplications, productOptions, errorMessage } from 'c/programPlannerModel';

export default class ProgramPlannerWorkspace extends NavigationMixin(LightningElement) {
    @api recordId;
    applications = [];
    areas = [];
    productLinks = [];
    areaId = 'All';
    productId = 'All';
    selectedId;
    editorVersion = 0;
    sidebarCollapsed = false;
    isCompact = false;
    filtersExpanded = false;
    layoutObserver;
    layoutTarget;
    resizeHandler = () => {
        const element = this.template.querySelector('.planner');
        if (element) this.setLayoutWidth(element.getBoundingClientRect().width);
    };
    setLayoutWidth(width) {
        if (Number.isFinite(width) && width > 0) this.isCompact = width < 900 || FORM_FACTOR === 'Small';
    }
    get sectionClass() { return `planner${this.isCompact ? ' compact' : ''}${this.selectedId || this.creating ? ' is-editing' : ''}`; }
    get filterClass() { return `filter-controls${this.isCompact && !this.filtersExpanded ? ' filters-hidden' : ''}`; }
    get filtersLabel() { return this.areaId === 'All' && this.productId === 'All' ? 'Filters · All' : 'Filters · Active'; }
    toggleFilters() { this.filtersExpanded = !this.filtersExpanded; }
    async backToApplications() {
        if (!(await this.canLeaveEditor())) return;
        this.creating = false;
        this.selectedId = undefined;
    }
    showOrder = false;
    showCopy = false;
    showAreaPicker = false;
    newAreaId = '';
    creating = false;
    busy = false;
    appsLoaded = false;
    areasLoaded = false;
    linksLoaded = false;
    errors = {};
    subscription;
    appsResult;
    areasResult;
    linksResult;
    programResult;
    pendingSelection;
    @wire(MessageContext) messageContext;

    @wire(getRecord, { recordId: '$recordId', fields: [PROGRAM_NAME, ACCOUNT_ID, ACCOUNT_NAME] })
    wiredProgram(result) {
        this.programResult = result;
        this.setError('program', result.error);
    }
    @wire(getApps, { recordId: '$recordId' })
    wiredApplications(result) {
        this.appsResult = result;
        if (result.data) {
            this.applications = result.data.map(item => ({ ...item.app, hasFloorViolation: item.hasFloorViolation }));
            this.appsLoaded = true;
        }
        if (result.error) this.appsLoaded = true;
        this.setError('applications', result.error);
    }
    @wire(getAreas, { recordId: '$recordId' })
    wiredAreas(result) {
        this.areasResult = result;
        if (result.data) {
            // getAreas includes a synthetic "New" choice; it is not an Area record.
            this.areas = result.data.filter(area => area.value && area.value !== 'New');
            this.areasLoaded = true;
        }
        if (result.error) this.areasLoaded = true;
        this.setError('areas', result.error);
    }
    @wire(getLinks, { programId: '$recordId' })
    wiredProducts(result) {
        this.linksResult = result;
        if (result.data) { this.productLinks = result.data; this.linksLoaded = true; }
        if (result.error) this.linksLoaded = true;
        this.setError('products', result.error);
    }
    renderedCallback() {
        const element = this.template.querySelector('.planner');
        if (element && !this.layoutTarget) {
            this.layoutTarget = element;
            this.resizeHandler();
            if (typeof ResizeObserver !== 'undefined') {
                this.layoutObserver = new ResizeObserver(entries => this.setLayoutWidth(entries[0].contentRect.width));
                this.layoutObserver.observe(element);
            } else window.addEventListener('resize', this.resizeHandler);
        }
        if (!this.subscription && this.messageContext) {
            // Active-page scope prevents a hidden console tab from refreshing this workspace.
            this.subscription = subscribe(this.messageContext, PROGRAM_CHANNEL, message => {
                if (message.updateTable) this.refreshData();
            });
        }
    }
    disconnectedCallback() {
        if (this.layoutObserver) this.layoutObserver.disconnect();
        else if (this.layoutTarget) window.removeEventListener('resize', this.resizeHandler);
        this.layoutObserver = undefined;
        this.layoutTarget = undefined;
        if (this.subscription) unsubscribe(this.subscription);
        this.subscription = null;
    }
    setError(source, error) {
        const next = { ...this.errors };
        if (error) next[source] = errorMessage(error); else delete next[source];
        this.errors = next;
    }
    get errorText() { return Object.entries(this.errors).map(([key, value]) => `${key}: ${value}`).join(' · '); }
    get hasErrors() { return Boolean(this.errorText); }
    get loading() { return this.busy || !this.appsLoaded || !this.areasLoaded || !this.linksLoaded; }
    get actionsDisabled() { return this.loading || this.hasErrors; }
    get programName() { return getFieldValue(this.programResult?.data, PROGRAM_NAME) || 'Program Planner'; }
    get customerName() { return getFieldValue(this.programResult?.data, ACCOUNT_NAME) || 'No customer selected'; }
    get accountId() { return getFieldValue(this.programResult?.data, ACCOUNT_ID); }
    get totalPrice() { return this.applications.reduce((sum, app) => sum + (Number(app.Total_Price_ap__c) || 0), 0); }
    get areaOptions() { return [{ label: 'All areas', value: 'All' }, ...this.areas.map(({ label, value }) => ({ label, value }))]; }
    get mobileAreaOptions() { return this.areaOptions.map(option => ({ ...option, selected: option.value === this.areaId })); }
    get mobileProductOptions() { return this.productOptions.map(option => ({ ...option, selected: option.value === this.productId })); }
    get newAreaOptions() { return this.areas.map(({ label, value }) => ({ label, value })); }
    get productOptions() { return productOptions(this.productLinks); }
    get visibleApps() { return visibleApplications(this.applications, this.productLinks, this.areaId, this.productId); }
    get applicationRows() {
        return this.visibleApps.map(app => ({
            ...app,
            selected: app.Id === this.selectedId,
            rowClass: app.Id === this.selectedId ? 'application selected' : 'application',
            hasStatus: app.Converted__c || app.hasFloorViolation
        }));
    }
    get countLabel() { return `${this.visibleApps.length} of ${this.applications.length} applications`; }
    get hasApplications() { return this.visibleApps.length > 0; }
    get orderDisabled() { return this.actionsDisabled || !this.hasApplications; }
    get selectedApplication() { return this.applications.find(app => app.Id === this.selectedId); }
    get selectedName() { return this.selectedApplication?.Name || 'Application'; }
    get editorRows() { return this.selectedApplication && !this.creating ? [{ ...this.selectedApplication, editorKey: `${this.selectedId}:${this.editorVersion}` }] : []; }
    get showEmptyEditor() { return !this.selectedId && !this.creating; }
    get workspaceClass() { return this.sidebarCollapsed ? 'workspace collapsed' : 'workspace'; }
    get sidebarExpanded() { return !this.sidebarCollapsed; }
    get sidebarIcon() { return this.sidebarCollapsed ? 'utility:chevronright' : 'utility:chevronleft'; }
    get sidebarLabel() { return this.sidebarCollapsed ? 'Expand applications' : 'Collapse applications'; }

    toggleSidebar() { this.sidebarCollapsed = !this.sidebarCollapsed; }
    editor() { return this.template.querySelector('c-update-table'); }
    async canLeaveEditor() {
        if (this.editor()?.isSaving || this.template.querySelector('c-product-table')?.isSaving) { this.toast('Saving application', 'Wait for the save to finish before leaving.', 'info'); return false; }
        if (this.creating) {
            return LightningConfirm.open({ message: 'Discard this application draft?', label: 'Leave application', variant: 'header' });
        }
        if (this.editor()?.hasUnsavedChanges) {
            return LightningConfirm.open({ message: 'Discard unsaved changes to this application?', label: 'Unsaved changes', variant: 'header' });
        }
        return true;
    }
    async selectApplication(event) {
        const id = event.currentTarget.dataset.id;
        if (id === this.selectedId && !this.creating) return;
        if (!(await this.canLeaveEditor())) return;
        this.creating = false;
        this.selectedId = id;
    }
    async handleArea(event) {
        const next = event.detail?.value ?? event.target.value;
        if (!(await this.canLeaveEditor())) { event.target.value = this.areaId; return; }
        this.areaId = next;
        this.resetEditorAfterFilter();
    }
    async handleProduct(event) {
        const next = event.detail?.value ?? event.target.value;
        if (!(await this.canLeaveEditor())) { event.target.value = this.productId; return; }
        this.productId = next;
        this.resetEditorAfterFilter();
    }
    resetEditorAfterFilter() {
        this.creating = false;
        // Remounting also discards draft state after the confirmation above.
        this.selectedId = undefined;
    }
    async handleEditorClose() { this.selectedId = undefined; await this.refreshData(); }
    async handleEditorSaved() { await this.refreshData(); }
    async refreshData() {
        this.busy = true;
        try {
            await Promise.all([this.appsResult, this.areasResult, this.linksResult].filter(Boolean).map(result => refreshApex(result)));
            if (this.productId !== 'All' && !this.productOptions.some(option => option.value === this.productId)) this.productId = 'All';
            if (this.areaId !== 'All' && !this.areas.some(area => area.value === this.areaId)) this.areaId = 'All';
            this.setError('refresh', null);
        } catch (error) { this.setError('refresh', error); }
        finally { this.busy = false; }
    }
    retry() { this.refreshData(); }
    async manageAreas() { return this.openAreaManager(false); }
    async openAreaManager(startNew = false) {
        if (!(await this.canLeaveEditor())) return;
        this.busy = true;
        try {
            await AreaModel.open({ recid: this.recordId, size: 'medium', startNew });
            this.creating = false;
            await this.refreshData();
            // Recreate the selected editor so any persisted area changes are read again.
            this.editorVersion += 1;
        } catch (error) {
            this.toast('Unable to manage areas', errorMessage(error), 'error');
        } finally { this.busy = false; }
    }
    addArea() { if (this.isCompact) return this.openAreaManager(true); this.template.querySelector('c-app-modal').openMe(); }
    async areaAdded() { await this.refreshData(); }
    async newApplication() {
        if (!(await this.canLeaveEditor())) return;
        if (!this.accountId) { this.toast('Customer required', 'Select a customer on the program before adding an application.', 'warning'); return; }
        if (!this.areas.length) { this.toast('Add an area first', 'Create an area, then add an application to it.', 'info'); this.addArea(); return; }
        this.newAreaId = this.areaId !== 'All' ? this.areaId : this.areas.length === 1 ? this.areas[0].value : '';
        this.showAreaPicker = true;
    }
    get nativeNewAreaOptions() { return this.newAreaOptions.map(option => ({ ...option, selected: option.value === this.newAreaId })); }
    chooseNewArea(event) { this.newAreaId = event.detail?.value ?? event.target.value; }
    closeAreaPicker() { this.showAreaPicker = false; }
    get createDisabled() { return !this.newAreaId; }
    startApplication() {
        this.showAreaPicker = false;
        this.selectedId = undefined;
        this.creating = true;
    }
    get creationRows() { return this.creating ? [{ Id: this.newAreaId, Name: this.areas.find(area => area.value === this.newAreaId)?.label }] : []; }
    creationClosed() { this.creating = false; }
    async creationSaved() { this.creating = false; await this.refreshData(); }
    async makeOrder() {
        if (!(await this.canLeaveEditor())) return;
        this.selectedId = undefined;
        this.creating = false;
        this.showOrder = true;
    }
    async closeOrder() { this.showOrder = false; await this.refreshData(); }
    async copyApplication() {
        if (!(await this.canLeaveEditor())) return;
        this.showCopy = true;
    }
    closeCopy() { this.showCopy = false; }
    get copyAreas() { return this.newAreaOptions; }
    async saveCopy(event) {
        this.showCopy = false;
        this.busy = true;
        try {
            const result = await cloneSingleApp({ appId: this.selectedId, copyDate: event.detail.date, aId: event.detail.area });
            if (result !== 'success') throw new Error(result || 'Copy did not complete.');
            this.toast('Application copied', 'The application list has been refreshed.', 'success');
            this.selectedId = undefined;
            await this.refreshData();
        } catch (error) { this.toast('Unable to copy application', errorMessage(error), 'error'); }
        finally { this.busy = false; }
    }
    async deleteApplication() {
        const app = this.selectedApplication;
        if (!app || !(await this.canLeaveEditor())) return;
        if (!(await LightningConfirm.open({ message: `Delete ${app.Name} and its products?`, label: 'Delete application', variant: 'header' }))) return;
        this.busy = true;
        try {
            await deleteRecord(app.Id);
            this.selectedId = undefined;
            await this.refreshData();
            this.toast('Application deleted', app.Name, 'success');
        } catch (error) { this.toast('Unable to delete application', errorMessage(error), 'error'); }
        finally { this.busy = false; }
    }
    async cloneProgram() {
        if (!(await this.canLeaveEditor())) return;
        // Reuses the existing record action, including its ownership and priority-pricing logic.
        this[NavigationMixin.Navigate]({ type: 'standard__quickAction', attributes: { apiName: 'Program__c.Clone_Program' }, state: { recordId: this.recordId } });
    }
    toast(title, message, variant) { this.dispatchEvent(new ShowToastEvent({ title, message, variant })); }
}

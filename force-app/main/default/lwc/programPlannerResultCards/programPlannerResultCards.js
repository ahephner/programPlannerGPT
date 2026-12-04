import { LightningElement, api } from 'lwc';
export default class ProgramPlannerResultCards extends LightningElement {
    sourceRecords = [];
    recordSignature = '';
    visibleCount = 20;
    @api get records() { return this.sourceRecords; }
    set records(value) {
        const rows = value || [];
        const signature = rows.map(row => row.Id).join('|');
        if (signature !== this.recordSignature) this.visibleCount = 20;
        this.recordSignature = signature;
        this.sourceRecords = rows;
    }
    get hasMore() { return this.records.length > this.visibleCount; }
    get moreLabel() { return `Show more · ${Math.min(this.visibleCount, this.records.length)} of ${this.records.length}`; }
    showMore() { this.visibleCount += 20; }
    @api selectedIds = [];
    @api disabled = false;
    @api history = false;
    get rows() {
        const selected = new Set(this.selectedIds || []);
        return (this.records || []).slice(0, this.visibleCount).map(row => ({
            ...row,
            cardSelected: row.rowLabel === 'X' || selected.has(row.Product2Id),
            actionLabel: row.rowLabel === 'X' || selected.has(row.Product2Id) ? 'Added' : 'Add',
            actionDisabled: this.disabled || !row.Product2Id || row.rowLabel === 'X' || selected.has(row.Product2Id),
            guidePrice: this.history ? row.prevCharge : row.Price ?? row.LevelTwo,
            hasPrice: (this.history ? row.prevCharge : row.Price ?? row.LevelTwo) !== undefined
        }));
    }
    get hasRows() { return Boolean(this.records?.length); }
    selectRow(event) {
        const row = this.records.find(item => item.Id === event.currentTarget.dataset.id);
        if (!row?.Product2Id || this.rows.find(item => item.Id === row.Id)?.actionDisabled) return;
        this.dispatchEvent(new CustomEvent('rowaction', { detail: { action: { name: 'Add' }, row } }));
    }
}

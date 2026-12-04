// Compare editable data only. Hover state, expanded panels, pricing warnings and search state are excluded.
const numericFields = ['Rate2__c','Units_Required__c','Unit_Price__c','Margin__c','Apply_Percent__c',
    'Spray_Vol_M__c','Manual_Charge_Size__c','Product_Size__c','N__c','P__c','K__c',
    'Cost_per_M__c','Cost_per_Acre__c','Cost_per_100__c','Cost_per_Gallon__c','Total_Price__c'];
const textFields = ['Id','Product__c','Note__c','Note_Other__c','Unit_Area__c'];
function text(value) { return value === null || value === undefined ? '' : String(value); }
function numeric(value) {
    if (value === null || value === undefined || value === '') return '';
    const number = Number(value);
    return Number.isFinite(number) ? number : text(value);
}
export function applicationSnapshot(header, rows) {
    const fields = {};
    for (const key of Object.keys(header).sort()) {
        fields[key] = ['volume','tank'].includes(key) ? numeric(header[key]) : key === 'directShip' ? Boolean(header[key]) : text(header[key]);
    }
    const products = (rows || []).map(row => {
        const result = {};
        for (const key of textFields) result[key] = text(row[key]);
        for (const key of numericFields) result[key] = numeric(row[key]);
        result.isLowVol__c = Boolean(row.isLowVol__c);
        return result;
    }).sort((a,b) => (a.Id || a.Product__c).localeCompare(b.Id || b.Product__c));
    return JSON.stringify({header:fields, products});
}

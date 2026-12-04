// Ornamental package sizes are stored in ounces: weight ounces for Dry, fluid ounces for Liquid.
// Verified against the supplied Pageant Product2 and App_Product records (1 lb = Size 16).
export const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;
export function ornamentalValues(row, gallons) {
    const size = Number(row.Product_Size__c ?? row.size);
    const rate = Number(row.Rate2__c);
    const price = Number(row.Unit_Price__c);
    const volume = Number(gallons);
    const type = String(row.Product_Type__c || row.type || row.Product__r?.Product_Type__c || '').toLowerCase();
    const unit = row.Unit_Area__c;
    if (!['dry', 'liquid'].includes(type)) throw new Error('Product must have a Dry or Liquid product type.');
    if (!Number.isFinite(size) || size <= 0) throw new Error('Product package size must be greater than zero.');
    if (gallons === null || gallons === undefined || gallons === '' || !Number.isFinite(volume) || volume <= 0) {
        throw new Error('Set Required Gallons on the area to the TOTAL finished spray gallons for this application.');
    }
    if (!Number.isFinite(rate) || rate < 0 || !Number.isFinite(price) || price < 0) throw new Error('Rate and price must be valid nonnegative numbers.');
    if (!['OZ/100 Gal', 'LB/100 Gal'].includes(unit)) throw new Error('Select OZ/100 Gal or LB/100 Gal.');
    if (type === 'liquid' && unit === 'LB/100 Gal') throw new Error('Liquid products require OZ/100 Gal; weight-based liquid rates need a separate density conversion.');
    const packageInRateUnits = type === 'dry' && unit === 'LB/100 Gal' ? size / 16 : size;
    const exactUnits = volume / 100 * rate / packageInRateUnits;
    const units = round2(exactUnits);
    const per100 = price * rate / packageInRateUnits;
    return {
        units, total: round2(units * price),
        per100: round2(per100), perGallon: round2(per100 / 100),
        finishedGallons: rate > 0 ? round2(packageInRateUnits / rate * 100) : 0
    };
}
export function ornamentalTotals(rows, gallons) {
    const total = round2(rows.reduce((sum, row) => sum + (Number(row.Total_Price__c) || 0), 0));
    return {total, perGallon: Number(gallons) > 0 ? round2(total / Number(gallons)) : 0};
}

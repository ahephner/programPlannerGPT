# Program Planner — Ornamental Quantity Fix v2.2

Merge this ZIP's force-app and manifest folders into your existing Salesforce DX project. Do not create new component names. Keep the existing mobile/desktop files already installed.

Deploy all three bundles together to the full sandbox:

```powershell
sf.cmd project deploy start --manifest .\manifest\ornamental-fix.xml --target-org full --wait 30 --json
```

Included: ornAppRatePrice, updateOrnamentalRatePrice, and the new private ornamentalMath JavaScript helper. No Apex or object metadata changes. These existing component names are shared by any pages using them in the target org.

## What changed

- Ornamental calculations permit fractional packages, without the old one-package minimum.
- CORRECTION to v2.1: the supplied Pageant Product2 and App_Product records store the 1 lb dry package as Size = 16, in weight ounces. Ornamental calculations now use stored ounces directly for OZ/100 Gal, and divide the dry package size by 16 for LB/100 Gal. The old field description claiming all Dry sizes are pounds does not match this record. Liquid OZ/100 Gal uses fluid ounces directly; liquid LB/100 Gal is rejected because it needs density conversion.
- Scope: this ornamental helper expects package size in ounces. Verify that convention on other ornamental products before using them. A dry product stored in pounds needs explicit size-unit support; do not change shared Product2 sizes to compensate because turf calculations also use them. Turf helpers are not modified by this release.
- Units required are rounded to two decimals BEFORE calculating line total, preserving the agreed existing pricing convention.
- Rate, rate unit, price, and margin use the same quantity/cost calculation. Existing loaded quantities are preserved until a calculation-driving input changes, to avoid overwriting manually corrected records on opening.
- Price per 100 gallons and per gallon use the matching package/rate units. Application total per gallon uses actual finished gallons, rather than dividing every application's total by 100.
- Fixed prodList/prodlist/data reference errors and inconsistent row lookup.
- Numeric edits debounce independently for 500 ms, snapshot input values, and flush before Save. Blank/invalid edits block saving instead of becoming zero. Zero price is allowed; each saved product needs a positive rate.
- Save awaits both Apex operations, retains the editor, reports failure, and reloads persisted row IDs before another Save to prevent repeated inserts.
- Required Gallons retains decimal values. A read-only total finished spray volume is shown in each component.

## Area setup — required

The existing Area__c.Required_Gallons__c field means TOTAL FINISHED SPRAY GALLONS, not GPA and not tank capacity.

For 1 acre at 45 GPA, set Required Gallons to 45. For 2 acres at 45 GPA, set it to 90. Edit this field on the Salesforce Area record (or use your existing area creation workflow). There is no new GPA field or automatic acreage × GPA conversion in this patch. If the area record does not expose this field, add the existing field to its page layout.

The creation parent already passes this field as sprayVolume. The update editor reads it from Application__r.Area__r.Required_Gallons__c. No parent component replacement is necessary for the source reviewed here. New products need Product_Type__c = Dry or Liquid and a positive Size__c.

Changing Required Gallons affects every application referring to that Area. Historical application-specific volume snapshots are outside this patch. After editing an area's volume, reopen the application and change/re-enter its rate to recalculate it. This release does not mass-correct existing applications or replace the existing area-change flow.

## Pageant acceptance test

Use your supplied label/use scenario; these are arithmetic acceptance values, not a recommendation of rate or coverage volume.

- Product type: Dry (water-dispersible granule).
- Product Size: 16 (weight ounces), as confirmed in your Product2.Size__c and App_Product__c.Product_Size__c queries. Keep those records unchanged.
- Area: 1 acre; Required Gallons: 45.
- Product rate: 8; unit: OZ/100 Gal; package price: 120.82.
- Product amount: 3.60 weight oz; exact package fraction: 0.225.
- Stored/displayed units: 0.23; line total: $27.79.
- Product cost per 100 finished gallons: $60.41; product cost per gallon: $0.60.
- Application cost per gallon from rounded line total: $0.62 for this single-product application.
- Cost per 1,000 square feet, if displayed by other components: $0.64 under this quantity rounding convention.

Retest both new application creation and existing application editing. Verify switching between OZ/100 Gal and LB/100 Gal (8 oz equals 0.5 lb), changing price/margin, two products edited quickly, immediate Save after typing, and save/reopen. Existing saved values are not recalculated merely by opening them: re-enter the rate to apply the correction.

## Validation and scope

Local @lwc/compiler 8.28.2 compiled all 7 JS/HTML/CSS files at API 57. Automated runtime tests exercise conversion, fractional units, decimal volume, invalid values, row identity, independent timers, rate/unit/price/margin changes, immediate Save, save sequencing, and failure recovery.

The Pageant test uses the actual supplied record values: Size 16, Dry, rate 8 OZ/100 Gal, 45 total gallons, and price 120.82. It also checks the equivalent 0.5 LB/100 Gal rate.

Run the included test.cjs with Node and @lwc/compiler available, for example NODE_PATH pointing to its node_modules directory. No automated Apex tests are included because Apex was not changed. Deployment and live Salesforce UI testing remain to be performed in your sandbox.

Existing nutrient helpers remain in use; ornamental N/P/K interpretation, label-rate validation, annual active ingredient limits, pond calculations, and ornamental UI redesign are not part of this fix. Product-use suitability and rate selection must follow the applicable label.

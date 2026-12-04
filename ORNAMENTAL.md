# Program Planner Ornamental Layout + Editable Volume v2.5

Merge force-app and manifest into the existing programPlannerGPT project. Keep the existing desktop/mobile workspace files.

If v2.4 is already installed, deploy only the two UI bundles:

```powershell
sf.cmd project deploy start --manifest .\manifest\ornamental-panel.xml --target-org full --wait 30 --json
```

No new fields or permissions were added after v2.4. Otherwise, deploy the full package below.

Deploy the NEW manifest (the earlier ornamental-fix manifest does not include the new field):

```powershell
sf.cmd project deploy start --manifest .\manifest\ornamental-layout.xml --target-org full --wait 30 --json
sf.cmd org assign permset --name Program_Planner_Ornamental --target-org full
```

Assign Program Planner Ornamental to each tester. The new field is read and written through Salesforce UI Record API, which checks field permissions. Keep existing Program Builder permissions as well. Hard-refresh Salesforce and reopen the application after deploying.

## Included

- Five LWC bundles: ornAppRatePrice, updateOrnamentalRatePrice, ornamentalMath, updateTable, productTable.
- One new Number(18,2) field: Application__c.Finished_Spray_Gallons__c.
- One new permission set: Program_Planner_Ornamental.
- No Apex replacements or changes to turf calculation helpers.

## v2.5 changes

- Restored mouse hover on each product card and added keyboard focus support. The selected product name, cost, coverage, and nutrient information update together.
- Product details opens a collapsible right panel on desktop. Its rail also opens/closes the panel. Hover updates information without automatically reopening a panel the user collapsed.
- Opening the panel before selecting a product selects the first available product.
- At narrower content widths (850px or less), the panel moves below the list to preserve product-field width.
- Product cards have less vertical padding and a taller desktop scroll region so more rows are accessible.
- Application and product notes remain bound to their draft state when the panel is collapsed.

## Layout

Ornamental creation and editing now share sage/green styling with the standard application editor. Application details collapse; product cards use the full content width and wrap their fields as space narrows. Desktop products scroll vertically, while narrow screens use normal page scrolling. Note and Delete have direct icon buttons. Product pricing, fertility information, and application notes sit in a collapsible right panel on desktop, and below the products on narrower screens. Selecting Product details opens it; hovering/focusing another product updates the content. Monetary displays use two decimal places.

## Finished spray gallons

Total finished spray is editable in the application header. Enter TOTAL finished gallons for that application, not GPA or tank capacity. For example, 2 acres at 45 GPA means 90 total gallons.

Edits debounce for 500 ms; leaving the input or pressing Save commits pending edits. Changing finished gallons recalculates every product quantity and line total using the existing two-decimal package quantity convention. A volume change intentionally replaces any manually overridden quantities in that application.

New applications save their volume to Finished_Spray_Gallons__c. Existing applications with a blank new field initially use Area__c.Required_Gallons__c. On Save, that value is captured on the application. Later editing affects this application only and does not update the Area record or other applications using it. Cancel does not persist a volume edit.

A saved application override takes precedence over later changes to Area Required Gallons. Existing area-size flows were not changed. If they should also update application-specific spray volume, that requires an explicit follow-up rule.

The existing header, volume, and product saves run as separate awaited operations. A later failure can leave an earlier write saved; errors remain visible and a failed product write does not report success. Test your org's automation and permissions in sandbox.

## Acceptance tests

1. Open the tested Bush application at 45 total gallons with:
   - Pageant: Size 16 (weight ounces), Dry, 8 OZ/100 Gal, price $120.82.
   - Wisdom: Size 128 (fluid ounces), Liquid, 20 OZ/100 Gal, price $53.65.
2. At 45 gallons, expected quantities are 0.23 and 0.07; line totals $27.79 and $3.76; app total $31.55; cost/finished gallon $0.70.
3. Change total spray to 90 gallons. Expected quantities: 0.45 and 0.14; line totals $54.37 and $7.51; total $61.88; cost/finished gallon $0.69.
4. Press Save immediately after typing; reopen and confirm 90 remains. Confirm Area Required Gallons and another application were not changed.
5. Restore 45 gallons. Save/reopen and confirm $31.55.
6. Try blank, zero, and negative volume: Save must not proceed. Restore a positive volume.
7. Test both existing and newly added liquid products, product notes, deletion, pricing details, Add Product/Done, application-name/date edits, collapse/expand, and ordinary laptop width. Then check a phone/tablet.
8. Create a new single ornamental application with a different volume and verify it persists after reopening.

## Copy and recurrence limitation

The existing Apex copy and repeat routines do not query/copy the new volume field. Copied product quantities may therefore reflect the source volume while the copied application falls back to the Area volume. Before editing a copied or recurring application, set its intended finished gallons explicitly and save it. Automatic volume inheritance through those routines is not included in this package; they should be reviewed before relying on copies with a different application-specific volume.

## Size convention and calculation scope

Ornamental package size uses ounces: weight ounces for Dry and fluid ounces for Liquid. This matches the supplied Pageant and Wisdom examples. Dry LB/100 Gal divides package ounces by 16; liquid LB/100 Gal requires separate density conversion and is rejected. Verify other ornamental product sizes before using them; do not alter shared Product2 sizes to compensate for a different convention. Existing turf calculations are untouched.

The quantity, pricing, and new-product-type fixes from v2.3 are included. Existing nutrient helpers remain unchanged; label-rate validation, annual ingredient limits, and pond calculations are outside this release.

## Validation

New tests exercise hover/focus binding, first-product selection, click-to-open, and collapse state for both creation and update components.

The included test.cjs compiles all 17 JS/HTML/CSS files in these five bundles at their declared API versions using @lwc/compiler 8.28.2. Runtime tests cover conversion and prior regressions, both dry/liquid volume recalculation, invalid volume, application-only persistence, fallback and reload, late record updates, field-access errors, and creation-parent persistence. The existing desktop/mobile regression suite also passes (61 compiled source files). Metadata XML parses.

No org deployment or actual Salesforce browser rendering was performed here. Review the layout and save/reopen behavior in your sandbox. For local tests, install @lwc/compiler and run node test.cjs (or set NODE_PATH to its node_modules directory).

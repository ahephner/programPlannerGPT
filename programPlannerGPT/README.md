# Program Planner — Complete Working Package v2.9

Consolidated November 13, 2026. All changes developed in this project through the November 12 unsaved-changes fix, including desktop/mobile and both ornamental and standard application changes. No GitHub, repository, or Git setup is required.

## Latest changes included

- v2.6: Add Application area picker supports long lists without modal clipping.
- v2.7: Non-ornamental insert gets the collapsible right-side information panel and equipment section below totals.
- v2.8: Product deletion refreshes totals/fertility on desktop/mobile insert and update; failed update deletions retain the row.
- v2.9: Both update editors warn only for actual unsaved edits. Viewing, hovering, expanding panels, or browsing Add Product do not trigger a warning. The new programPlannerChanges helper is included.

All previous desktop/mobile, ornamental math, editable finished-gallons, Save, and Manage Areas work is included. No earlier ZIPs are needed. Combine Programs has not been implemented yet.

## Open in VS Code

Extract the ZIP and use File > Open Folder to open the extracted programPlannerGPT folder. It contains sfdx-project.json, force-app, manifest, and this README. Use the terminal at that folder's root.

If you already have a Salesforce DX project on this computer, instead merge force-app and manifest into it, replacing matching files. Keep unrelated source and existing org connections. Back up matching local files first.

Salesforce CLI and the Salesforce Extension Pack must already be installed. No npm install is needed to deploy. Org authentication is specific to this computer; aliases and credentials from the other computer are not in this ZIP.

## Connect GSUAT

```powershell
sf.cmd org list
```

If GSUAT is not already connected:

```powershell
sf.cmd org login web --instance-url https://test.salesforce.com --alias gsuat
```

Sign in with your GSUAT sandbox username, then confirm the target:

```powershell
sf.cmd org display --target-org gsuat
```

For Full, use alias full instead, authenticate with its sandbox account if needed, and replace gsuat with full below.

If you only want to synchronize this computer's files with what you already deployed yesterday, copying these folders is sufficient. Deploy only when the target sandbox also needs the update.

## Deploy everything in one operation

```powershell
sf.cmd project deploy start --manifest .\manifest\program-planner.xml --target-org gsuat --test-level RunSpecifiedTests --tests ProgramPlannerDataTest --wait 30 --json
```

The consolidated manifest includes all 19 updated LWC bundles, both project Apex classes, the finished-spray field, and both permission sets. No earlier ZIPs or incremental deployments are needed afterward.

Assign permissions to your connected test user:

```powershell
sf.cmd org assign permset --name Program_Planner_Workspace --target-org gsuat
sf.cmd org assign permset --name Program_Planner_Ornamental --target-org gsuat
```

Other testers need these permissions plus their existing Program Builder access. Hard-refresh Salesforce after deployment.

## Record page

Use programPlannerWorkspace (Program Planner Workspace) on your dedicated Program__c Lightning record page. If already present, keep that instance. Check app/profile assignments and desktop/phone visibility. Avoid duplicate legacy editors alongside it.

The ZIP does not deploy or activate a Lightning record page, replace page assignments, or include programs/products/prices/data records.

## Contents

- 19 updated LWC bundles: desktop workspace, mobile/tablet support, filters, touch search, numeric debounce, Save behavior, and Manage Areas fixes.
- ProgramPlannerData and ProgramPlannerDataTest.
- Ornamental quantity/pricing fixes, liquid-product type handling, editable finished gallons, responsive cards, direct note/delete buttons, and collapsible right-side information panel with hover/focus support.
- Application__c.Finished_Spray_Gallons__c and permission sets Program_Planner_Workspace / Program_Planner_Ornamental.
- Consolidated and incremental manifests, optional validation tests, and detailed ornamental documentation in ORNAMENTAL.md.

## Original Salesforce dependencies

This is complete for OUR updates, not an export of the original application or a standalone installation into an empty org. GSUAT/Full must already have the original Program Builder objects, fields, shared Apex services, helpers, flows, and message channel. The package uses those org versions rather than overwriting them with old snapshots.

Optional: retrieve the original shared code into this computer's project if you want it visible in VS Code:

```powershell
sf.cmd project retrieve start --manifest .\manifest\existing-program-builder-dependencies.xml --target-org gsuat --wait 30
```

That retrieve-only manifest excludes our 19 updated bundles and two Apex classes. It includes the referenced original services/helpers/message channel, not every object/flow. Use Org Browser for other source as needed. Do not deploy the dependencies manifest as an extra update.

Avoid broadly retrieving the updated bundles from an older sandbox before deploying, because retrieval can overwrite newer local files.

## Quick checks

1. Open a turf application, test area/product filters, edit a rate, and save/reopen. Confirm selection stays open.
2. Verify Manage Areas behavior alongside your existing area-change flow.
3. Ornamental at 45 total gallons: Pageant Size 16 weight oz, Dry, rate 8 OZ/100 Gal, price $120.82; Wisdom Size 128 fl oz, Liquid, rate 20 OZ/100 Gal, price $53.65. Expected quantities 0.23/0.07, line totals $27.79/$3.76, combined $31.55.
4. Change finished spray to 90: quantities 0.45/0.14 and combined $61.88. Save/reopen and confirm 90 persists without changing the Area record.
5. Open the right panel and hover/focus different products; each product's information should populate. Collapsing it should keep it closed while hovering.
6. Check ordinary laptop width and phone/tablet layouts.

## Known limits

- Ornamental sizes use stored ounces in the verified examples: weight ounces for Dry and fluid ounces for Liquid. Verify additional product records. Turf calculation helpers remain unchanged.
- Units are rounded to two decimals before line totals, per our agreed pricing convention.
- Application finished gallons default from Area Required Gallons until saved. After saving an override, it belongs to that application. Existing area-size flows were not changed to update this new field.
- Original copy/repeat Apex routines do not copy the new volume field. Explicitly set intended finished gallons on copied/recurring applications before editing quantities; automatic inheritance remains follow-up work.
- Existing nutrient helpers remain unchanged. Label-rate validation, annual ingredient limits, and pond calculations are not implemented.
- These shared LWC bundle names affect other pages using them in the TARGET org. These instructions do not deploy to production.

## Local validation (optional)

```powershell
npm install
npm test
```

package.json pins @lwc/compiler 8.28.2. No npm installation is needed for Salesforce deployment. Tests use mocked Salesforce services: tests/validate.cjs checks desktop/mobile behavior and tests/validate-ornamental.cjs checks ornamental calculations, panels, and volume persistence. Fixtures are not deployable metadata.

Both local suites passed before packaging. Packaging checks verified all full-manifest members have corresponding source, every LWC bundle compiles, the newest ornamental code is included, and the ZIP contains no auth folders. Apex compilation/tests run in your sandbox during deployment. No sandbox deployment is performed here.

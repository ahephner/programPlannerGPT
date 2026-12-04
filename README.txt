Program Builder - top Save Changes button

Modified files (originals preserved elsewhere):
- updateRatePrice/planner.html: button immediately right of Application Date
- updateRatePrice/planner.css: desktop three-column layout, mobile stacked
- updateRatePrice/updateRatePrice.js: dispatch requestsave event
- updateTable/planner.html: parent handles requestsave using handleNext
- updateTable/updateTable.js: block saves when pricing is disabled

Merge these files into the matching LWC bundles in your SFDX project.
The existing bottom Save button and Apex logic are unchanged.
Test normal save, multiple products, multi-application scope, below-floor pricing, and mobile layout in sandbox.

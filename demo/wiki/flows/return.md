# Return inspection

[System architecture](../systems/returns.md)

## Accept a matching item

A shopper sends back one unopened headset from a larger order. The warehouse confirms that the serial number matches the shipped unit.

<!-- pathmd:flow -->
1. `openReturn` Submit the order line, quantity and reason from the shopper portal.
2. `checkDelivery` Read the delivered quantity, delivery date and original price allocation.
3. `issueLabel` Reserve the eligible unit and return a label bearing its case ID.
4. `inspectItem` Report the matching serial number and unopened condition.
5. `logFinding` Record acceptance under the inspection ID.
6. `requestRefund` Ask Payments to credit the headset’s paid amount against the original capture.

## Investigate a serial mismatch

The scanner reads a carton code instead of the device serial number. A reviewer needs to verify the item before Parcel releases money.

<!-- pathmd:flow -->
1. `inspectItem` Submit the unexpected code and inspection evidence for the existing case.
2. `logFinding` Save the mismatch and suspend automatic approval.
3. `flagMismatch` Route the case to a reviewer with the expected serial number.
4. `resolveCase` Confirm the device serial from the warehouse photo and explain the correction.
5. `logFinding` Append the reviewer’s decision while preserving the original scan.
6. `requestRefund` Submit the approved credit once using the case line’s refund ID.

[Home](../index.md)

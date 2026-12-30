# Tracking updates

[System architecture](../systems/shipping.md)

## Report a doorstep delivery

The driver scans a package at the front door. The shopper has another box in transit on the same order.

<!-- pathmd:flow -->
1. `pushScan` Send a signed delivery callback with the carrier event ID.
2. `normalizeScan` Map the delivery code and tracking number to the correct package.
3. `appendScan` Add the new observation to that package’s history.
4. `updateMilestone` Advance only this package from out for delivery to delivered.
5. `notifyChange` Publish the package ID and new milestone for the shopper alert.

## Backfill a missed depot scan

A polling job starts before the delivery callback arrives. By the time the history comes back, the tracker has recorded delivery.

<!-- pathmd:flow -->
- `fetchScans` Request the shipment history since the last successful poll.
- `returnScans` Supply the missing depot observation with its original timestamp.
- `normalizeScan` Translate the depot code to in transit and preserve the scan time.
- `appendScan` Insert the earlier observation into history. Leave the delivered milestone intact and send no alert.

[Home](../index.md)

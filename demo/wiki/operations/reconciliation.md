# Reconcile captures and refunds

Run this check after the processor closes a settlement batch or when a payment attempt has had no definitive result for 30 minutes. A missing receipt is not evidence that a charge failed. Pause automatic retries for disputed references while [Payments](../systems/payments.md) investigates.

## Build a comparable set

1. Record the processor account, batch ID, currency and UTC cutoff. Confirm the export is complete against its row count and control totals. Keep the original in restricted storage.
2. Export local ledger entries for the same batch plus unresolved attempts around the cutoff. Separate gross captures and refunds from fees, disputes and payout adjustments.
3. Match by account, operation type and processor transaction ID. For a timeout without an ID, query by Parcel's original attempt reference. Never match on amount and date alone.

## Route exceptions

| Finding | Action |
| --- | --- |
| Processor succeeded, local attempt pending | Verify currency, amount and capture linkage. Apply the confirmed result through the normal [webhook handler](webhooks.md). |
| Local success absent from batch | Check the next settlement window and processor status. Keep the entry open until explained. |
| Two distinct captures for one attempt | Stop retries and page Payments. Obtain approval for a [corrective refund](../decisions/refunds.md) only after confirming both charges. |
| Correct ledger, stale order status | Inspect [consumer lag](backlog.md) before replaying the projection. Do not send another payment request. |

## Sign off

Rerun the comparison against the same export. Compare counts and gross amounts separately for each operation and currency. A duplicate capture can hide a missing capture of equal value in an aggregate report, so also review unmatched IDs individually. Attach the batch ID, exception references, owners and next review times to the handoff. Mark the batch balanced only when every difference has supporting evidence.

[Parcel home](../index.md)

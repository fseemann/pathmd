# Payment ledger

Payments tracks authorizations, captures and refunds separately. An authorization can be voided. Only captured money can fund a refund, and the credit must go back to the original payment method.

```mermaid
flowchart LR
    Returns requestCredit@--> Payments
    Payments reserveCredit@--> Ledger
    Payments sendCredit@--> Processor
    Reconciler findPending@--> Ledger
    Reconciler queryCredit@--> Processor
    Processor reportCredit@--> Payments
    Payments postCredit@--> Ledger
    Ledger announceCredit@--> Events
```

A refund request carries a stable refund ID, capture ID, currency and amount in minor units. Under a lock on the capture, the ledger deducts both settled and pending refunds from the available balance. Reusing an ID with a different amount is a conflict.

A processor timeout can mean the bank accepted the credit but the reply was lost. Keeping the amount reserved blocks some valid follow-up requests, but prevents a second payout. Reconciliation looks up the original reference. Only a definitive failure frees the reservation; settlement produces a receipt event.

[Refund processing](../flows/refund.md) · [Home](../index.md)

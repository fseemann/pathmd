# Order coordination

Orders owns the promise Parcel makes at checkout. A cart can change until submission. The order keeps the quoted prices, tax, currency and delivery address as they were when the shopper submitted it.

```mermaid
flowchart LR
    Storefront submitCart@--> Orders
    Orders saveDraft@--> Journal
    Orders holdStock@--> Inventory
    Orders authorizeCard@--> Payments
    Orders releaseStock@--> Inventory
    Orders commitDecision@--> Journal
    Journal publishOrder@--> Events
```

The storefront supplies a checkout key and a quote version. Orders rejects stale quotes before requesting stock. The journal binds the key to a cart fingerprint so a retry can recover a draft, but a different basket cannot inherit an earlier authorization.

Waiting for a hold before contacting Payments adds latency but avoids tying up funds for unavailable goods. A definite decline releases the hold. A timeout leaves the draft pending while Orders checks the original payment reference. The journal saves the decision and its outbound event together, so a broker outage delays fulfillment without losing the order.

[Checkout decisions](../flows/checkout.md) · [Home](../index.md)

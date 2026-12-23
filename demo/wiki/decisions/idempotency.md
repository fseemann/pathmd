# One checkout per attempt

A shopper who loses the confirmation screen should be able to submit again without buying a second basket. [Orders](../systems/orders.md) identifies an attempt by the checkout session, not by the contents of the basket. Two shoppers can order identical items, and one shopper can intentionally buy the same basket twice.

## Request contract

The client saves an opaque key before the first send and reuses it across reloads. Authenticate every request before looking up a response. Scope the key to merchant, caller and operation.

```http
POST /orders
Idempotency-Key: try_7mf3
Content-Type: application/json

{"checkout_id":"co_42","quote_version":8,"delivery_option":"ground"}
```

| Observation | Response |
| --- | --- |
| First valid request | Commit the key, request fingerprint, order and [outbox record](outbox.md) together. Return 201 with the order ID. |
| Identical retry | Return the stored status and order ID. Fetch current progress separately. |
| Original transaction still holds the key | Wait briefly, then return 409 `attempt_busy` with a retry delay. |
| Different quote or delivery option under the same key | Return 409 `attempt_changed`. Show the shopper the original attempt before starting another. |

Fingerprint the validated fields after applying defaults. Ignore tracing headers and JSON field order. A unique constraint on checkout ID also protects against two browser tabs generating different keys. Keep response records for 48 hours; after expiry, resolve the checkout ID before accepting a new order.

## The second timeout

[Payments](../systems/payments.md) assigns a separate key to each capture. If the processor times out, look up that capture by its original reference. Never use a fresh key to find out whether the first call worked. Send unresolved cases to [reconciliation](../operations/reconciliation.md).

Test by dropping the HTTP response immediately after commit and submitting from both tabs. Check for one order, one logical capture and one confirmation delivery.

[Parcel home](../index.md)

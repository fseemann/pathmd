# Publish changes from a transactional outbox

If [Orders](../systems/orders.md) commits a cancellation and crashes before publishing it, a warehouse can keep picking the order. Publishing first has the opposite failure: a rollback leaves the warehouse acting on a cancellation that never happened. Parcel writes the change and its event to the same database transaction.

## What the relay reads

```json
{
  "event_id": "evt_813",
  "stream": "order:ord_42",
  "sequence": 17,
  "type": "order.cancel_requested.v1",
  "data": {"order_id": "ord_42", "reason_code": "customer_request"}
}
```

Allocate the sequence under the order lock. Enforce uniqueness on stream and sequence. Keep lease owner, lease expiry and publication time outside the immutable envelope. Follow the [privacy rules](privacy.md) when adding fields.

1. Claim the earliest unpublished row in each eligible stream with a short lease. Commit the claim before contacting the broker.
2. Publish using the stream as the partition key. Wait for durable acknowledgement.
3. Mark the row published only if the lease token still matches. If the worker dies, the next worker sends the same event ID after expiry.

## What a duplicate costs

Each consumer inserts `(subscription, event_id)` into its inbox in the same transaction as its local change. A duplicate insert means the consumer can acknowledge without repeating that change. [Notifications](../systems/notifications.md) queues a delivery in this transaction rather than sending mail inside it. The delivery worker reuses the same [operation key](idempotency.md) on retries.

A full-stream projection parks a sequence gap and requests the missing range. A filtered subscription cannot assume consecutive numbers. If one malformed row blocks a stream, leave later rows for that stream parked and follow the [backlog runbook](../operations/backlog.md). Other orders can still progress.

[Parcel home](../index.md)

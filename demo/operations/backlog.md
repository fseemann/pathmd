# Drain a stalled event queue

Page the owning team when the oldest ready event exceeds five minutes for ten consecutive minutes. Exclude scheduled work. A burst of new orders can raise queue depth while the oldest event is still on time.

## Find the first delay

Pick an affected order and a recent healthy order in the same partition. Compare database commit, broker acknowledgement and consumer commit times. Record the subscription, partition, last successful sequence and first error before restarting anything.

| Symptom | First action |
| --- | --- |
| Unpublished rows aging across services | Check broker availability and relay leases. Leave [outbox](../decisions/outbox.md) rows intact. |
| One stream repeats a decoding error | Park that stream with its failed event and following sequence intact. Roll back the incompatible reader or deploy a compatible one. |
| All workers wait on a provider | Respect its retry delay. Limit concurrency and isolate slow [notification](../systems/notifications.md) deliveries from checkout work. |
| Consumers are healthy but falling behind | Add workers up to the number of active partitions if the database has spare capacity. |

## Estimate recovery

Measure completed events and arrivals over the same interval. Divide ready depth by completions per second minus arrivals per second. If arrivals meet or exceed completions, the queue will not drain. Use the slowest affected partition to estimate when a specific order will catch up.

## Resume without repeating work

Replay one affected stream with its original event IDs. Confirm the inbox rejects duplicates and that the [operation keys](../decisions/idempotency.md) still identify any external calls. Stop if duplicate receipts appear or the downstream error rate climbs. Expand in batches only after the canary advances.

Restore normal concurrency once the oldest ready event stays under one minute for ten minutes. Check parked streams separately: an empty ready queue can hide unresolved orders. Assign each remaining stream to its [service owner](../decisions/ownership.md).

[Parcel home](../index.md)

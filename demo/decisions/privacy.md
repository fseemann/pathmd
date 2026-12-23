# Keep delivery details out of shared events

A delayed shipment event may be replayed long after delivery. If it contains a street address, every subscriber and replay archive becomes another place to find and remove that address. Parcel sends an opaque reference instead.

## Where fields belong

| Purpose | Permitted access | Keep out of shared logs and events |
| --- | --- | --- |
| Create a label | [Shipping](../systems/shipping.md) reads the address revision bound to the package | Name, street, phone, label image and download URL |
| Send a receipt | [Notifications](../systems/notifications.md) resolves the recipient at send time | Email, message body and unsubscribe token |
| Match a charge | [Payments](../systems/payments.md) resolves the processor reference internally | Payment credentials and raw processor responses |

[Orders](../systems/orders.md) binds the delivery reference to a checkout revision. The resolver checks the calling service, merchant, purpose and package assignment on every read. A reference alone grants no access. Audit the decision and record ID without copying the returned fields.

## Replay after deletion

When a verified deletion request arrives, list active shipments and open returns before deleting contact data. Record any narrowly scoped hold with an owner and review date. Revoke unused references, purge derived copies and write a deletion marker that restore jobs must apply before reopening reads.

A replay worker that encounters a deleted recipient records `suppressed_deleted` and acknowledges the job. It must not substitute a newer address from the customer profile. A temporary resolver outage, by contrast, merits a bounded retry.

## Check a new event type

Use a synthetic address with a unique marker. Trigger both a successful delivery and a rejected [webhook](../operations/webhooks.md). Search the [outbox](outbox.md), dead-letter queue, traces and exception reports for the marker. Block release if it appears outside the authorized store. Treat opaque IDs as restricted operational data even when the marker is absent.

[Parcel home](../index.md)

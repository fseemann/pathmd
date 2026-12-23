# Recover missing or repeated webhooks

Start with the provider's delivery history for one affected payment or package. Note the account, event ID, delivery time and HTTP response. Distinguish the event ID from the delivery attempt ID: a provider can retry one event many times.

## Locate the failure

| Provider result | What to check |
| --- | --- |
| No delivery attempt | Confirm the account, environment and event subscription. Query the provider for the current resource state. |
| Signature or timestamp rejected | Check clock offset, endpoint configuration and whether a proxy transformed the body. Keep verification enabled. |
| Timeout or server error | Look for a committed inbox entry before requesting redelivery. A response can be lost after commit. |
| Success but no visible change | Inspect the inbox disposition and [worker backlog](backlog.md). Acknowledgement means durable receipt, not completion. |

## Recover a bounded interval

1. Identify the last processed event before the gap and the first healthy event after it. Include a small overlap at both ends.
2. Request a fresh signed delivery for one missing event through the provider console. The receiver verifies the original bytes before parsing, then stores an allowlisted record unique by provider, account and event ID before returning success.
3. Check the owning service. [Shipping](../systems/shipping.md) must not regress a delivered package to in transit. For a conflicting [Payments](../systems/payments.md) update, fetch the authoritative transaction and use [reconciliation](reconciliation.md) rather than trusting arrival order.
4. Redeliver the remaining missing IDs in small batches. Stop if verification failures recur or the oldest pending event grows.

## Evidence to retain

Compare distinct provider event IDs with processed, duplicate and explicitly ignored outcomes. Investigate every unmatched ID. Add counts and sanitized error codes to the incident record. Under the [privacy decision](../decisions/privacy.md), raw bodies and signature headers do not belong in tickets.

[Parcel home](../index.md)

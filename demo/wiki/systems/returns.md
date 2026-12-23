# Return authorization

Returns tracks which delivered units a shopper may send back and what the warehouse actually received. A return authorization permits shipment back to Parcel. It does not promise a refund or put an item back on sale.

```mermaid
flowchart LR
    Portal openReturn@--> Returns
    Returns checkDelivery@--> Orders
    Returns issueLabel@--> Portal
    Warehouse inspectItem@--> Returns
    Returns logFinding@--> Cases
    Returns requestRefund@--> Payments
    Returns flagMismatch@--> Review
    Review resolveCase@--> Returns
```

Eligibility depends on the delivery date, the policy in force at purchase and the quantity already claimed. Returns reserves eligible quantities against the order line before issuing a label. The warehouse reports an inspection ID, item identity and condition against the return ID.

Waiting for inspection slows refunds but catches swapped items and missing parts. A reviewer can correct an identification error without overwriting the original scan. Accepted units get a stable refund ID and their share of the original discounted price. The case stays open until Payments confirms settlement.

[Return inspection](../flows/return.md) · [Home](../index.md)

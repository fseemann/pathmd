# Inventory holds

Inventory answers a narrower question than the catalog: can a specific warehouse promise these units right now? It subtracts open holds and committed allocations from sellable stock. A catalog count is only a hint.

```mermaid
flowchart LR
    Orders requestHold@--> Inventory
    Inventory lockUnits@--> Stock
    Inventory issueToken@--> Orders
    Orders confirmHold@--> Inventory
    Inventory allocateUnits@--> Stock
    Timer expireHold@--> Inventory
    Inventory restoreUnits@--> Stock
    Stock signalExpiry@--> Events
```

A hold names the order, warehouse, item quantities and an expiry time set by Inventory. All lines at that warehouse succeed together. Retries with the same order and quantities return the existing token without extending its lifetime.

Short holds make abandoned stock available quickly but leave less time for slow card checks. Confirmation and expiry compete for the same open record. If expiry wins, a late confirmation cannot revive the token. Orders must secure a new hold or cancel and void the authorization.

[Stock reservation](../flows/reservation.md) · [Home](../index.md)

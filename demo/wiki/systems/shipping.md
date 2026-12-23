# Shipment tracking

Shipping maintains a timeline for each package. A split order has several timelines, so delivery of one box never marks the others delivered. The carrier account and tracking number together identify a package during its journey.

```mermaid
flowchart LR
    Carrier pushScan@--> Gateway
    Poller fetchScans@--> Carrier
    Carrier returnScans@--> Gateway
    Gateway normalizeScan@--> Tracker
    Tracker appendScan@--> Timeline
    Tracker updateMilestone@--> Timeline
    Timeline notifyChange@--> Events
```

The gateway verifies carrier messages and translates local codes into Parcel milestones. It keeps the original code, scan time and arrival time. The tracker deduplicates by package and carrier event ID before evaluating a transition.

A late depot scan belongs in the history even if the package is already on the doorstep. Only a change to the current milestone triggers an alert. Polling fills gaps in carrier callbacks, but consumes a limited request budget, so Parcel polls quiet shipments first.

[Tracking updates](../flows/tracking.md) · [Home](../index.md)

# Stock reservation

[System architecture](../systems/inventory.md)

## Allocate a confirmed order

Two mugs must ship together from one warehouse. The warehouse should see a picking commitment only after checkout succeeds.

<!-- pathmd:flow -->
1. `requestHold` Ask for both mugs under one order ID.
2. `lockUnits` Check availability and record the full quantity in a single transaction.
3. `issueToken` Return the hold token and deadline to Orders.
4. `confirmHold` Forward the token from the order confirmation before its deadline.
5. `allocateUnits` Move both units from held to allocated without subtracting them twice.

## Recover an abandoned hold

A browser closes while checkout is waiting for payment. No confirmation reaches Inventory before the deadline.

<!-- pathmd:flow -->
1. `expireHold` Submit the overdue token for review against the inventory clock.
2. `restoreUnits` Change the open hold to expired and free its units atomically.
3. `signalExpiry` Notify Orders of the expired token so a late authorization can be resolved.

[Home](../index.md)

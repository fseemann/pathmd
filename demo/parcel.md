# Parcel · From checkout to delivery

A marketplace runs eight flows on one platform. Arrows represent requests or event deliveries, not responses. Follow a paid order from checkout to the carrier, or select a shorter path to see which systems it bypasses.

```mermaid
flowchart LR
    Web[Storefront] browse@--> Search[Search API]
    Search match@--> Index[(Product index)]
    Search details@--> Catalog[Catalog]
    Catalog price@--> Pricing
    Pricing offers@--> Deals[(Offers)]
    App[Mobile app] submit@--> Checkout
    Checkout validate@--> Cart
    Checkout quote@--> Pricing
    Checkout order@--> Orders
    Orders save@--> Ledger[(Order log)]
    Orders publish@--> Bus[Paid orders]
    Orders charge@--> Payments
    Payments risk@--> Fraud[Risk engine]
    Fraud history@--> Scores[(Risk history)]
    Payments debit@--> Bank[Card network]
    Payments record@--> Receipts[(Receipts)]
    Payments paid@--> Orders
    Orders reserve@--> Stock[Inventory]
    Stock hold@--> Units[(Stock ledger)]
    Bus pick@--> Warehouse
    Warehouse pack@--> Packing
    Packing label@--> Shipping
    Shipping book@--> Carrier
    Portal[Tracking page] track@--> Tracker[Tracking API]
    Tracker read@--> Scans[(Scan history)]
    Tracker refresh@--> Carrier
    Carrier push@--> Hook[Scan webhook]
    Hook append@--> Scans
    Hook notify@--> Alerts[Delivery alerts]
    Alerts sms@--> SMS[SMS provider]
    Desk[Support desk] request@--> Returns
    Returns verify@--> Ledger
    Returns inspect@--> Quality[Inspection]
    Quality restock@--> Stock
    Returns refund@--> Payments
    Payments credit@--> Bank
    Returns decision@--> Cases[(Return cases)]
```

## Ship an order

The warehouse starts only after the paid order event arrives.

<!-- paths:flow -->
1. `submit` Send the cart ID from the app.
2. `validate` Check the cart contents.
3. `quote` Refresh the price before charging.
4. `order` Open a pending order.
5. `reserve` Reserve the items.
6. `charge` Request the confirmed amount.
7. `risk` Screen the payment.
8. `debit` Capture the card payment.
9. `record` Store the receipt.
10. `paid` Confirm payment to Orders.
11. `save` Commit the paid order.
12. `publish` Publish its ID for dispatch.
13. `pick` Send a pick list to the warehouse.
14. `pack` Pack the picked items.
15. `label` Request a shipping label.
16. `book` Book collection with the carrier.

## Browse offers

<!-- paths:flow -->
1. `browse` Search for a product.
2. `match` Find matching product IDs.
3. `details` Fetch product descriptions.
4. `price` Request current prices.
5. `offers` Apply eligible discounts.

## Review risk

<!-- paths:flow -->
1. `submit` Submit a high-value cart.
2. `order` Open a pending order.
3. `charge` Send the payment for review.
4. `risk` Score the transaction.
5. `history` Check earlier attempts before deciding.

## Track a parcel

<!-- paths:flow -->
- `track` Open the tracking page.
- `read` Look up the last known scan.
- `refresh` Ask the carrier for a newer scan if the record is stale.

## Send an alert

<!-- paths:flow -->
1. `push` Receive a signed delivery scan.
2. `append` Save the scan once.
3. `notify` Schedule a delivery notification.
4. `sms` Text the recipient.

## Return an item

<!-- paths:flow -->
1. `request` Start a return at the support desk.
2. `verify` Check the original order.
3. `inspect` Confirm the item is resalable.
4. `decision` Record the inspection decision.
5. `refund` Request a refund against the original charge.
6. `credit` Credit the cardholder.

## Restock a return

<!-- paths:flow -->
1. `request` Find the returned item.
2. `inspect` Verify the seal is intact.
3. `restock` Add the unit back to inventory.

## Hold stock

<!-- paths:flow -->
1. `order` Create an order.
2. `reserve` Reserve the requested quantities.
3. `hold` Persist the hold before confirming availability.

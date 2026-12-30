# Checkout decisions

[System architecture](../systems/orders.md)

## Confirm an available basket

A shopper buys the last blue lamp. Parcel needs both a stock hold and an authorization before it can promise shipment.

<!-- pathmd:flow -->
1. `submitCart` Send the checkout key with the accepted quote version.
2. `saveDraft` Save the price snapshot and assign an order ID.
3. `holdStock` Reserve the lamp against that ID and retain the hold token.
4. `authorizeCard` Authorize the quoted total using the order ID as the payment reference.
5. `commitDecision` Record confirmation with the token and authorization reference.
6. `publishOrder` Deliver OrderConfirmed so Inventory can allocate the lamp.

## Handle a declined card

The issuer explicitly declines the authorization. The shopper can try another card with a new checkout key once this attempt closes.

<!-- pathmd:flow -->
1. `submitCart` Submit the basket and payment token.
2. `saveDraft` Persist the attempt before making external calls.
3. `holdStock` Obtain a temporary hold for all requested lines.
4. `authorizeCard` Receive a final decline from Payments.
5. `releaseStock` Release the hold by token so another shopper can buy the goods.
6. `commitDecision` Mark the attempt declined and retain the reason category.
7. `publishOrder` Emit CheckoutDeclined without exposing issuer details.

[Home](../index.md)

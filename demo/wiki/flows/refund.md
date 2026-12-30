# Refund processing

[System architecture](../systems/payments.md)

## Credit one returned item

A customer keeps the jacket and returns the scarf. Returns supplies the scarf’s share of the paid total after discounts.

<!-- pathmd:flow -->
1. `requestCredit` Submit the approved amount against the original capture.
2. `reserveCredit` Check the currency and reserve the amount under the refund ID.
3. `sendCredit` Send the credit using that same ID as the processor key.
4. `reportCredit` Match the settlement response to the pending entry.
5. `postCredit` Convert the reservation to a posted credit in one transaction.
6. `announceCredit` Publish RefundSettled with the credited amount and currency.

## Resolve a missing processor reply

The initial credit request timed out. Support sees a pending refund, even though the processor has already settled it.

<!-- pathmd:flow -->
1. `findPending` Select the overdue reservation and read its processor reference.
2. `queryCredit` Ask for the existing credit by reference without submitting another payment.
3. `reportCredit` Return the settled result to the same handler used for live responses.
4. `postCredit` Post the credit only if the ledger entry is still pending.
5. `announceCredit` Release the settlement event for the newly posted entry.

[Home](../index.md)

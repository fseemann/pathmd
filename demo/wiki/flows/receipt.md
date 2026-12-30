# Receipt dispatch

[System architecture](../systems/notifications.md)

## Send a purchase receipt

The capture has settled. A replay of the same event should not send another copy of the receipt.

<!-- pathmd:flow -->
1. `receiveNotice` Read the capture event and resolve the billing recipient.
2. `claimNotice` Create a delivery record unless the purchase receipt key already exists.
3. `renderReceipt` Format the settled amount in the recipient’s locale using the pinned template.
4. `submitMail` Submit the message with the delivery key as its provider reference.
5. `reportStatus` Return the provider’s acceptance and message ID.
6. `recordStatus` Mark the attempt accepted and retain the ID for delivery callbacks.

## Retry a deferred refund email

The mail provider explicitly refused a refund receipt because its queue was full. The refund itself is complete.

<!-- pathmd:flow -->
1. `retryNotice` Wake the dispatcher when the retry delay expires.
2. `claimNotice` Acquire the deferred record only if another worker has not claimed it.
3. `renderReceipt` Rebuild the refund message using the original template version and credit amount.
4. `submitMail` Resubmit to the original recipient with the same delivery key.
5. `reportStatus` Receive acceptance for the retried message.
6. `recordStatus` Clear the next retry time and save the provider ID.

[Home](../index.md)

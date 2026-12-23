# Receipt delivery

Notifications turns settled financial events into transactional email. Payments owns the amounts. Notifications owns the wording, recipient selection and delivery record. A mail outage must never roll back a capture or a refund.

```mermaid
flowchart LR
    Events receiveNotice@--> Dispatcher
    Dispatcher claimNotice@--> Deliveries
    Dispatcher renderReceipt@--> Templates
    Dispatcher submitMail@--> Mailer
    Mailer reportStatus@--> Dispatcher
    Dispatcher recordStatus@--> Deliveries
    Scheduler retryNotice@--> Dispatcher
```

Each event includes a settlement ID, order reference, amount, currency and recipient reference. The delivery key combines settlement ID, receipt type and channel. The first attempt pins the template version and recipient so a retry cannot silently change the message.

Provider acceptance means the mail service took responsibility for a message, not that it reached the inbox. Parcel stores the provider reference for later callbacks. Explicit temporary refusals enter a delayed queue; permanent bounces stop automatic retries. This distinction keeps a bad address from consuming the retry budget.

[Receipt dispatch](../flows/receipt.md) · [Home](../index.md)

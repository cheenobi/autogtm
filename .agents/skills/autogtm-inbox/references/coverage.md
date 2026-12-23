# Read every mailbox

New email is allowed only while `nativeMail.clear` is true and every connected Instantly scope is clear. Both need a successful read in the last 24 hours, no pending reviews and no uncertain send. `checkedAt` is the last attempt; `lastReadAt` is the last success. Read the ledger again after each step.

Commands take private JSON on stdin with `-` or from an owner-only `@file`. Ask before the first read of an account.

## Gmail through the API

For each thread in `nativeMail.gmail` run `mail-poll PRODUCT -` with `{"id":"ACTION_ID"}`. It can record replies and stops. Then read `mail-review PRODUCT` for messages that need a decision.

## Gmail in the browser

1. Open the project's Chrome profile. Check the sender, the Sent copy and the conversation.
2. Read `inbox-import PRODUCT` and take the current `selection` for that delivery.
3. Import any answer first, through the private owner export. The shape is `packages/engine/fixtures/launch/inbox-import.json`.
4. Record the read: `{"op":"browser-read","source":"gmail-web","simulated":false,"permitted":true,"complete":true,"selection":{...},"threadId":"ID","observedAt":MILLISECONDS,"proof":"SHA256","messageIds":[]}`. List the Message-ID of every incoming message. An empty list says there were none, so look first.
5. Show the preview. With a yes, repeat it with `preview` and `reviewer`.

This records that you looked. It gives nobody permission and counts as no reply.

## Instantly

It is read-only here. There is no enrolment and no sending.

1. `instantly PRODUCT @private.json` with `{"op":"scan","accountId":"ID","organizationId":"ID","campaignId":"UUID","permitted":true,"simulated":false,"limit":100}`. A real read needs `INSTANTLY_API_KEY` and `INSTANTLY_ORGANIZATION_ID` in the environment. Never print them. A scan stops after ten pages, so check `status`.
2. For one conversation use `op` set to `review`, without `limit`. Add the `selection` from `inbox-import`, `sentAt`, `observedAt` equal to the scan's `lastReadAt`, `threadId`, and `parents` with one `id` for each event, up to 25. Add `inReplyTo` only when you have seen the header. If it is missing, leave it out; the message then stays unmatched and is kept for safety.
3. Preview, then repeat with `preview` and `reviewer`.
4. For a stop request that matches no delivery, use `op` set to `suppress` with the scan's scope, the `threadId`, the item `id`, the verified sender in `from` and a `proof` digest. After a yes, repeat with `preview` and `reviewer`. It blocks every route for that person for good, and sends nothing.

If anything changed since the scan, scan again.

## Other channels

- Direct messages and comments: `inbox-import PRODUCT` with the owner's export, `social-triage PRODUCT`, `community-inbox PRODUCT`.
- Web forms: `inquiry PRODUCT`.
- Phone and in person: ask the operator and save a `followup`.

## Match a reply to its email

Match the product, sender, recipient, message and parent. If any of them is unclear, keep it unmatched and hold the company. Do not guess from a name. A newer message cancels an older draft answer. `reply-window PRODUCT` compares seven full days of answers with the seven before.

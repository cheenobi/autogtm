# Send from the project's own Gmail

Each project has one sending account in its own Chrome profile. The person signs in. Commands below use the real ledger with `--live`.

## Once per project

1. Add the account when you create the project with `gmail` and `postalAddress`, or later with `account PRODUCT`.
2. The person signs in: `pnpm -s gtm --live mail-signin PRODUCT '{"id":"gmail"}'`. It opens the project's profile.
3. Check it: `pnpm -s gtm --live mail-verify PRODUCT -`. It confirms the sender and saves the reviewed allowlist.
4. Check the domain's records before the first email. See [sending rules](sending-rules.md). The Setup screen shows the result.
5. Start small: a handful a day for the first two weeks, then grow while replies stay good and bounces stay near zero. `agenda PRODUCT` shows holds.

## For each message

1. The person approves the exact text. Any edit cancels the approval.
2. `mail-draft PRODUCT` with `id`, `fingerprint`, `path` and `destination` saves it in Gmail Drafts. It stops if the profile or the From line shows another address.
3. The person runs `mail-confirm PRODUCT` with `id`, `fingerprint` and `reviewer`. It checks permission, quiet hours and limits again, then sends. An agent never runs this.
4. If the result is uncertain, the person repeats `mail-confirm` with `"intent":"recover"`. It looks for the message in Sent. Do not send again.

`mail-send` and `mail-list` belong to the Gmail API route with one-click unsubscribe. They need a token, an allowlist and an opt-in for the exact campaign. `deliver` and `run-due` release other approved messages. All of them are the person's to run.

## Before the next batch

`nativeMail.clear` must be true. It needs a mailbox read within 24 hours and no unread answers. If not, use `autogtm-inbox`.

Accepted by the server does not mean it reached the inbox. If nobody at all answers after 30 emails, check the spam folder of a test account you own before you blame the words.

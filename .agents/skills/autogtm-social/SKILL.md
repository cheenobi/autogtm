---
name: autogtm-social
description: Warm up or answer one person on LinkedIn, X, Instagram, TikTok, Facebook or Reddit. Use for "warm them up", "follow them", "connect with them", "comment on their post", "reply to this DM", "what should I like today", or "I followed them, log it".
---

# Warm up with a real touch

One useful, public, human touch before an email. It is optional. If there is nothing worth saying, skip it and write the email.

The agent finds the post, writes the words and gives the link. The person performs every follow, like, comment, connection, message and post on real sites. LinkedIn and X forbid automated actions even when the account owner approves them. Agents drive sites only on the local emulators, through `autogtm-simulate`.

## Steps

1. Read `pnpm -s gtm --live prospect-social PRODUCT` and `pnpm -s gtm --live prospecting PRODUCT`. Skip anyone who replied, asked to stop, is on hold or already had a touch today.
2. Pick up to five people at Enriched, highest value first. Use people with a public profile found on their own site.
3. Look at what each one posted or announced lately. Choose one action:
   - **Follow or connect** when they post about the problem. A connection note is one plain sentence, or empty.
   - **Like** one post from the last month that relates to your work.
   - **Comment** only when you can add a fact, an answer or a real question. Up to 280 characters, no link, no pitch.
   - **Skip** when none of these is honest.
4. Save the suggestion by piping it to `pnpm -s gtm --live prospect-social PRODUCT -`:

   ```json
   {"op":"propose","contactId":"robin-vale","accountId":"linkedin","campaign":"CAMPAIGN_ID","kind":"comment","post":"https://www.linkedin.com/posts/example-post","body":"Did the quiet aisle change after you moved the bakery?","reason":"Post about moving stalls","observedAt":1798000000000}
   ```

   `kind` is `follow`, `connect` (LinkedIn or Facebook), `like` or `comment`. A like or comment needs the direct `post` link without tracking. `observedAt` is in Unix milliseconds, within the last 24 hours. Use `edit` or `skip` with the returned `key` and `digest` to change your mind.
5. Give the operator a numbered list: person, link, what to click, exact words. Open the right Chrome profile for them if asked. Then wait.
6. When they say it is done, check the profile and the wording, then record it. Use `gtm_report_done`, or `{"op":"review", ...}` followed by `{"op":"record", ...}` with the same `key` and `digest`, `reviewer`, `profile`, `target`, `sourceCurrent` true and a `receipt`, which is the SHA-256 of the evidence they gave you. If they did not do it, use `skip`.
7. Do not hurry the email. It can go once the person is Ready. A person counts as Warming for 14 days after a touch.

## Limits

One warm touch per person per day, across every account and platform. Stay inside the platform's own limits in its reference. Stop for the day at the first warning.

Before you touch a platform, read [the shared safety rules](references/README.md) and then the one file you need: [LinkedIn](references/linkedin.md), [X](references/x.md), [Instagram](references/instagram.md), [TikTok](references/tiktok.md), [Facebook](references/facebook.md), [Reddit](references/reddit.md), [Partiful](references/partiful.md). Chat apps are for people who already asked to hear from you: [Telegram](references/telegram.md), [iMessage](references/imessage.md).

## Replies and direct messages

A question deserves an answer the same day. Draft it with the operator, answer the question first, and let the person send it. If the message says stop or comes from a minor, end the thread and record it with `autogtm-inbox`. Never open a cold conversation by direct message.

## Ask the operator

Which account and profile? Would you say this out loud to them? Is there anyone here you know already?

## Never

- Click Follow, Like, Connect, Comment, Send or Post on a real site, or script the page so that it happens.
- Write praise you cannot back up, comment on personal news, or mention that you found them through a tool.
- Reuse a comment, chase a silent person across platforms, or trade likes.
- Collect follower or member lists.

## Example

Robin at Canal Hall posted about moving the bakery to the back aisle. Suggested comment: "Did the quiet aisle change after you moved the bakery? We saw the opposite at a smaller hall." The operator had no such hall, so the second sentence was cut. They posted the question themselves and Robin answered. Next: a reply, not an email.

## Finish

Report what was suggested, what the person did, what was skipped and why. Save the handoff as described in `autogtm`. The next step is `autogtm-email` for people at Ready, or `autogtm-inbox` if someone answered.

# Sending and platform rules

Checked on 2026-12-23. This is a summary for planning, not legal advice. Read the linked source again before a new country, a new channel or a larger volume. Entries marked "reported" come from a secondary source.

## Mailbox providers

| Provider | Rule | Source |
| --- | --- | --- |
| Gmail, all senders to personal accounts | SPF or DKIM, a matching reverse DNS record, TLS. Spam complaints below 0.3%; aim below 0.1% | [Google sender rules](https://support.google.com/a/answer/81126) |
| Gmail, about 5,000 a day or more | Also SPF and DKIM together, aligned DMARC and one-click unsubscribe, honoured within 48 hours. Bulk status does not expire | [Google sender FAQ](https://support.google.com/a/answer/14229414) |
| Gmail accounts used to send | The account policy bans unsolicited commercial mail. Use a business domain | [Gmail policy](https://support.google.com/mail/answer/16734397?hl=en) |
| Yahoo | Complaints below 0.3%, unsubscribe within 2 days, mail only people who asked | [Yahoo best practices](https://senders.yahooinc.com/best-practices/) |
| Outlook.com | Not checked. Read Microsoft's current sender rules before a large send. Until then meet the bulk Gmail rules above | None on file |

What to do: set up SPF, DKIM and DMARC on the sending domain, use a separate domain or subdomain for outreach, keep volume low, and stop at the first rise in bounces or complaints. `check-domain` reads the public DNS records.

## Countries

Go by where the reader is.

- **United States.** Business email is covered. Honest headers and subject, a clear statement that it is an advertisement where it is one, a postal address, and opt-outs within 10 business days. Up to $53,088 for each email. [CAN-SPAM guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)
- **Canada.** Consent is needed. A business address the person published can imply it when there is no refusal beside it and the message fits their role. Identification must work for 60 days. Opt-outs within 10 business days. [CASL](https://ised-isde.canada.ca/site/canada-anti-spam-legislation/en/node/7). Addresses taken from third-party directories do not qualify (reported by the [CRTC guide](https://crtc.gc.ca/eng/com500/guide.htm)).
- **United Kingdom.** Sole traders and some partnerships need consent. [Regulation 22](https://www.legislation.gov.uk/uksi/2003/2426/regulation/22). Companies can be emailed without it, but data protection law still covers the named person (reported by the [ICO](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/business-to-business-marketing/)).
- **Germany.** Advertising by email needs express consent first, with a narrow exception for existing customers. Do not cold email. [UWG](https://www.gesetze-im-internet.de/englisch_uwg/englisch_uwg.html)
- **European Union.** If you got the data elsewhere, tell the person where it came from by the first contact and within one month. [GDPR Article 14](https://gdpr-info.eu/art-14-gdpr/). National rules on cold email differ, so check the country.
- **France.** Consent is the default for tracking pixels in email since a recommendation of 12 March 2026 (reported, [CNIL](https://www.cnil.fr/sites/default/files/2026-05/recommandation_tracking_pixels_emails.pdf)).
- **Anywhere else.** Not checked. Ask before you start.

The ledger's STOP is faster than any of these. It takes effect at once, on every channel, and stays.

## Platforms

- **LinkedIn.** Bars software that messages, adds contacts, likes, comments or shares for a member, and tools that ask for passwords or session tokens. [User agreement](https://www.linkedin.com/legal/user-agreement), [prohibited software](https://www.linkedin.com/help/linkedin/answer/a1341387/prohibited-software-and-extensions). Its help pages allow "authorized agentic tools"; this project is not one. [Automated activity](https://www.linkedin.com/help/linkedin/answer/a1340567/automated-activity-on-linkedin?lang=en)
- **X.** Official API only. Scripting the site can end in permanent suspension. No automated or bulk following, no cold direct messages, no keyword replies. [Developer guidelines](https://docs.x.com/developer-guidelines.md). Tie an account to an outside record only with consent or public data. [Restricted uses](https://docs.x.com/developer-terms/restricted-use-cases.md)
- **Instagram.** No automated access or collection without written permission. [Terms](https://srt.facebook.com/help/instagram/581066165581870)
- **Reddit.** API use needs approval and apps carry a label. New public API requests closed on 31 October 2026 and unregistered apps stop on 12 January 2027 (reported by [CPO Magazine](https://www.cpomagazine.com/digital/reddits-2026-api-changes-what-enterprise-data-and-privacy-teams-need-to-know/)).
- **Hacker News.** No generated or AI-edited comments, no automated posting, no asking for votes or comments. [Guidelines](https://news.ycombinator.com/newsguidelines.html)
- **GitHub.** Information from the service may not be used for unsolicited email. [Acceptable use](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies)
- **TikTok, Facebook, Partiful, Telegram.** Not checked. The person acts by hand there as well.

These rules are why the person performs every follow, like, comment, connection, message and post on a real site.

# Bring in a list

Use a list the operator owns or may use: a CRM export, an event organiser's opt-in list, or an export from Clay, People Data Labs or Instantly. A bought list of unknown origin is not usable in most countries. See the sending rules in `autogtm-email`.

1. Ask where the list came from, when, and what the people were told. Write that down as the source.
2. Keep the file outside every repository, readable only by the owner.
3. Preview it with `prospect-import PRODUCT @private.json`. The shape is `packages/engine/fixtures/launch/prospect-import.json`, with a sample CSV beside it. `observedOn` is the date of the export. `professionalAdults` is a statement the operator makes, not you.
4. Read what was held: duplicates, missing employers, conflicting titles, earlier opt-outs.
5. Repeat with the returned `preview` and the `reviewer` to save. People arrive as research and still need the permission review.

`target-list-import PRODUCT` does the same for a list of companies. `suppression-import PRODUCT` loads an existing do-not-contact list. Load that before any people.

## Check before saving

- The employer's domain matches the address. A personal mailbox such as a free mail service says nothing about an employer.
- One person appears once, even with two addresses.
- Old titles are marked unknown rather than kept.
- Nobody on the project's exclusion list is present.

Keep each field's source and date. Unknown is a fine answer.

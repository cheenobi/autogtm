# Studies and controlled tests

Use these when a decision is expensive. For a normal week the seven-day plan is enough.

## A problem study

`problem-study PRODUCT @private.json` finds out whether a problem is real before you build for it. The shape is `packages/engine/fixtures/launch/problem-study.json`.

1. `{"op":"plan", ...}` registers the groups, the number of independent teams, the window in days and the minimum before you ask anyone. Read the printed `protocol` first.
2. Interview. Ask about the last time it happened, what it cost and what they did. Do not mention your solution.
3. `{"op":"answer", ...}` records each team without names. Notes with personal details stay offline.
4. `{"op":"report"}` shows only groups that reached the minimum. Use `{"op":"withdraw", ...}` when someone takes back their agreement.

Only a complete group can justify a prototype. A claim on a website or a workaround somebody mentioned is a lead, not proof.

## A controlled test

`experiment PRODUCT @packages/engine/fixtures/launch/experiment.json` previews a test. Write down the outcome, exposure window, exclusions, sample size and stopping rule before any result comes in. Register the exact plan with `{"op":"register", ...}` and its preview. After that change nothing. The report shows the decision and how uncertain it is.

For two versions of an email or a post, change one thing, split the same kind of people at random, and wait for the full window. Small batches show large differences only.

## Retention

`retention PRODUCT` groups people by the week or month they started. Pass `{"period":"week","window":7,"goal":{"metric":"retained","minimumSample":30,"rateBps":3000}}` to set a goal; 3000 means 30%. A period counts only when its data is complete, which `{"op":"coverage", ...}` records. Repeat buyers and refunds are kept apart.

## Growth report

`growth PRODUCT` compares now with a saved checkpoint. `growth PRODUCT --out report.html` writes a private file. A change in a running total does not measure a new group.

## Cost

`economics PRODUCT` works out what you can afford to pay for a customer. `allocation PRODUCT` compares channels with enough evidence. A budget, a reservation and a receipt are different numbers.

## Keep the comparison fair

- Same audience, same window, same definition of success.
- Whole days in one time zone.
- One person counted once, even with two devices.
- Missing data shown as missing.
- Real and practice results never in one table.

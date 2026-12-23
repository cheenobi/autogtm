# Project manifest and private handoff

Use this when a product repository has `autogtm/projects/ID.json`. The manifest names the domain, voice, audiences, sources, metrics, steps and guardrails. [The example](../assets/project.json) shows every field.

## Resume from the manifest

Set `SKILL_DIR` to the `autogtm` skill folder and `ROOT` to the product repository. Omit the date for today in UTC.

```sh
node "$SKILL_DIR/scripts/brief.mjs" "$ROOT" "$ID" daily
node "$SKILL_DIR/scripts/brief.mjs" "$ROOT" "$ID" weekly "$DATE"
```

The helper checks the manifest and its source paths, lists earlier handoffs and prints a blank report. It opens no ledger and no network connection.

1. Follow `guardrails`. Read `readFirst` in order, using the paths in `sources`.
2. Read the latest daily and weekly handoffs named in `history`. For a weekly run read every file in `inWindow`. A missing day is a gap to report.
3. Stop before recording if a path, name, ID or domain does not match. If there is no history, set a baseline and say what cannot be compared.
4. Open with the name, ID, domain, manifest version, date and "local review, no outbound authority".

Without a shell, read the manifest yourself and follow the same steps. Without the files, ask for a cleaned-up brief, approved claims and totals. Never ask for a database, inbox, token or contact list.

## Check a claim

For each statement match the product, build or date, audience, allowed wording and proof. Use only the project's approved links. A plan or an old demonstration cannot show what is available today. Hold back anything disputed or expired and ask the reviewer one specific question.

## Reconcile an outcome

Match the event to the original request by its reference and count it once. Keep drafts, schedules, attempts, confirmed deliveries, replies and results apart. Pass an unclear match to its owner. Never resolve it by trying again.

## Fill in the handoff

Complete only the `handoff` object from the preview. Keep its version, project, domain, revision, cadence, date and window.

- `summary`, `decision` (hold, continue, revise or stop) and `holds`, with at least one entry when on hold.
- `evidence` needs at least one entry such as `{"source":"outcomes","asOf":"2026-01-06","finding":"One pilot completed."}`. Use a source key from the manifest and a date no later than the run. For a folder, name the dated file in the finding.
- Keep every metric key. Unknown is null. Otherwise cite its source in evidence and give `{"value":0.5,"basis":"1 of 2 pilots completed this week"}`. For separate audiences use `{"groups":{"direct":{"value":1,"basis":"one completion this week"},"partner":null}}`.
- `next` has an `owner` role, an `action` and a `due` date on or after the run.
- `lesson` is null, or has an `audience`, a `finding` and a future `expires` date.
- Use YYYY-MM-DD. Take out names, contact details, links, message text, secrets and raw exports yourself. The helper catches only obvious ones.

## Save it

Pipe the finished object into the same command with an explicit date and `--validate` to check it without writing. Use `--record` to save it under `autogtm/runs/ID/`, which must be ignored by Git. An identical repeat is harmless. A saved report is never replaced; report a correction separately. In a read-only session return the object and say it was not saved.

# Short launch video, made locally

Plan and render on this machine. Rehearse the post on the emulators with fictional inputs. Settings stay `armed: false`, and nothing is uploaded from a rehearsal.

## Find the moment

- Tie the clip to something from the last 72 hours: a news story in the field, a milestone, a question people keep asking. Record the source and the date. Reading public sites needs the operator's agreement.
- Try two or three clips a week for a few weeks and compare with the period before.
- Each clip leads to one action: install, book, order or join.

## Record the proof first

Capture the real product doing the real thing: a terminal run, a signed app on a phone, a browser at double pixel density. No mock-ups.

Open in the middle of the action. No logo, no title card, no "Introducing". The first three seconds can be funny if the joke is the feature. Aim for 15 to 38 seconds. It must make sense with the sound off.

## Choose a tool

| Kind | Tool | Shapes | Settings |
| --- | --- | --- | --- |
| Comic, retro or 3D | HyperFrames (`studio: "hyperframes"`) | 9:16, 16:9, 4:3 | `HYPERFRAMES_NO_TELEMETRY=1`. Run `lint`, `check --strict`, then `render` |
| Clean product walkthrough | Remotion (`studio: "launch-videos"`) | 16:9, 9:16, 4:3 | `REMOTION_DISABLE_TELEMETRY=1`. Check that the project may use its licence |

No paid cloud video generators and no stock-footage montages. `video-create`, `video-edit`, `video-montage`, `video-mix` and `video-render` cover simple cuts. `video-brief PRODUCT` prepares a brief. `video-produce` starts from an approved script.

- Pictures: a local image tool with a fixed style, plus real screen captures.
- Voice: a local text-to-speech model with a voice you may use. Master to 48 kHz stereo AAC, -16 to -14 LUFS, 30 fps, `yuv420p`, at most 15.5 MiB.
- Captions: make a word-level SRT with a local speech model. Render a second copy with the captions burned in, and a cover image.

`video-generate PRODUCT` takes `studio`, `aspect`, `firstReplyText`, `soundOffCaptionedPath`, `srtPath` and `posterPath`. It registers the main MP4 and records the other paths. Check those files yourself.

## Check every scene

1. Render a still from each scene and look at it. No overlapping text, clipped buttons, emojis or decorative screens.
2. Transcribe the audio and compare it with the script.
3. Confirm a regular MP4 under the size limit, with sound, and with the registered digest.
4. Compare claims, dates and links with the project's `brief/claims.md`. Keep to 18+ audiences, and to any higher limit a venue sets.

## Write the post and the first reply

- **Main post.** Three to five short lines, plain words, a dry last line. No emojis or hashtags. The bare domain or no link.
- **First reply.** The proof, the link and an honest list of known limits. It has its own approval. Text somebody sent you is private and never becomes a reply.
- **Reddit.** Use the raw recording with a plain technical title. Never an advert.

Upload steps are in the video page of `autogtm-social`.

## Learn from it

After 24 and 72 hours read `video-insights PRODUCT`. Compare with visits, installs, orders and the reasons people left within a minute. The engine calls that field `bounced_60s_reason` in older exports, and `tester` records it now. Keep the openings that bring people who stay, per 1,000 views. Drop the ones that only bring views. A rehearsal or a screenshot never counts as a publication.

# CUA Skill: Astra Viral Video Studio (`weights.sol` Zero-SaaS Loop)

Plan a local video and rehearse its main post and first reply. Use fictional inputs in the HQ simulation. Treat examples, historical results and draft copy as unverified until checked against the current product manifest, brief and approved evidence.

**Invariants:** `armed: false` · `autoSend: false` · `liveSends: 0` · The HQ and MCP rehearsal ends before any provider upload, post or reply. Never use simulation outputs in a signed-in account. Live staging requires separate authorization and the approved project workflow.

---

## 1. Live Cultural Trigger First (0–72h Window)

- Review recent signals in the project. With permission to make public reads, check stories on X, Reddit or HN and review separate local tools such as changedetection and SearXNG. These tools can contact the internet and do not automatically feed `gtm_signals`. Record the source and observation date.
- As an experiment, test **2–3 news or product milestone cuts per week** and compare against the previous period.
- Tie every cut to one concrete conversion wedge (signed APK download, Luma RSVP / 1-tap iMessage, live repo pool, or verified checkout) — never vanity views.

---

## 2. Real Proof First + 0–3s Absurdist Cold Open

- Capture a real, reproducible product artifact FIRST (offline Chromium/terminal run, signed Android APK capture, or Playwright DPR=2 real UI frames). Zero vaporware or fake UI mockups.
- **0–3.5s cold open:** Zero logo reveal, zero intro card, zero `"Introducing..."`. Open directly mid-scene on an absurd punchline whose payoff IS the real product capability.
- Target **15–38s** runtime (`>=60%` completion target) with full sound-off legibility.

---

## 3. Zero-SaaS Local Production Stack ($0 Cloud Video Rent)

Never rely on paid cloud video generators or stock-footage slop (`MoneyPrinterTurbo` is banned). Choose the local engine by format:

| Format | Local Studio | Aspect Ratios | Key Flags & Rules |
| :--- | :--- | :--- | :--- |
| Retro-broadcast / comedic / 3D viral ad | **HyperFrames** (`studio: "hyperframes"`) | `9:16`, `16:9`, `4:3` | `HYPERFRAMES_NO_TELEMETRY=1`, HTML/CSS/GSAP + Three.js props, `lint` -> `check --strict` -> `render` |
| Clean SaaS / devtool UI walkthrough | **Launch Videos Remotion** (`studio: "launch-videos"`) | `16:9`, `9:16`, `4:3` | `REMOTION_DISABLE_TELEMETRY=1`, Playwright DPR=2 real app capture. Verify that the project has the rights and license to render. |

### Local Assets, Voice & Captions
- **Visual minting:** If permitted, use a local image tool with a **4:3 `2x2` analog contact-sheet prompt** (4 style-locked frames per call) + Three.js props + Playwright DPR=2 UI capture.
- **Local TTS & SFX:** `Qwen3-TTS` (`VoiceDesign` / MLX), `Kokoro` (`kokoro-onnx`), or `Pocket TTS` (use only authorized voices) mastered via `ffmpeg` (`48kHz` stereo AAC, `-16` to `-14 LUFS`, `yuv420p`, `30fps`, `<= 15.5 MiB` / `16252928` bytes).
- **Sound-off captions & bundle:** Generate word-level `.srt` via local `whisper.cpp` / `faster-whisper`, burn a `soundOffCaptionedPath` variant, export a crisp `posterPath` PNG, and supply the files to `video-generate` (`studio`, `aspect`, `firstReplyText`, `soundOffCaptionedPath`, `srtPath`, `posterPath`). The receipt registers the main MP4 and records companion paths. Keep those files in private storage. Independently verify the files and rights before use. The muted Post Desk preview shows a post excerpt and filenames. It does not play the captioned variant or load subtitle tracks.

---

## 4. Mandatory Frame-by-Frame Visual & Audio QA Gate

Before registering or handing a cut to the HQ Post Desk:
1. Render a contact filmstrip or per-scene stills (`check --strict` / Remotion `renderStill`) and inspect **every distinct scene** with vision (`imageView`) — confirm zero overlapping text, zero clipped UI controls, zero emojis, and zero AI-slop HUD clutter.
2. Run local ASR (`whisper.cpp` / `faster-whisper`) to verify spoken intelligibility and caption timing.
3. Verify the final MP4 is a regular non-symlink file `<= 15.5 MiB`, with intact AAC audio and registered SHA-256 digest (`VideoScript` -> `VideoVoiceRender` -> `VideoQa`).

---

## 5. Post Desk: Main Post + First Reply Split

Prepare two distinct copy blocks for the HQ Console **Post Desk (Viral Cuts)** view:

- **Main Post:** 3–5 ultra-short deadpan lowercase lines, zero emojis, zero hashtags, self-deprecating kicker, bare domain (or linkless for algorithmic feed reach).
- **First Reply:** Technical proof receipt, GitHub/APK/Luma/UTM link, honest known-limitations note (e.g. issue link), reviewed separately from the main post. Never repurpose an incoming message as an outbound reply.

---

## 6. Loopback CUA Staging (HARD STOP BEFORE `Post` / `Reply`)

- **Rehearsal.** Use `gtm_next_action` and `gtm_record_outcome` only in a simulation ledger. Check the exact project, content and channel in a local fixture. Stop before `Post`, `Reply` or `Publish`. A staged outcome records only a simulation.
- **Optional Postiz.** The `social` Compose profile requires a URL-safe database password and a separate JWT secret. It places Postiz and its dependencies on a dedicated internal network. Keep this sandbox disconnected from provider accounts. The draft flags express intent, and AutoGTM has no Postiz API integration.
- **Separately authorized staging.** Follow `.agents/skills/cua/video-upload.md` only for an approved action. Use the project’s registered isolated profile, approved channel and exact sender. Check the preview against the approved copy and media digest. Stop before any final submission and keep evidence private.

### Hard CuaSafetyGates
- `pauseOnLogin: true` — Pause (`paused_login`) on any sign-in or 2FA prompt.
- `pauseOnCaptcha: true` — Pause (`paused_captcha`) on any CAPTCHA, Turnstile, or anti-bot gate.
- `pauseOnPayment: true` — Pause (`paused_payment`) on any boost/ad/checkout dialog.
- `pauseOnUnexpectedDialog: true` — Pause (`paused_dialog`) on copyright checks, policy strikes, or unexpected modals.
- `neverBypassSecurity: true` — Never solve or bypass security challenges or platform rate limits.
- `neverAutoResendOnUncertain: true` — Never auto-click Post/Reply and never re-upload on ambiguous state.

---

## 7. T+24h / T+72h Analytics + `bounced_60s_reason` Feedback Loop

- For a confirmed publication with a verified receipt, review private analytics at **T+24h** and **T+72h**. Use `video-insights PRODUCT` to check eligibility and preview supported creator observations. Keep other social metrics and link evidence in their respective workflows. A rehearsal or staged screenshot is never proof of publication.
- Join video metrics against UTM clicks, APK/Luma/checkout conversions, and 60-second founder bounce interviews (`bounced_60s_reason`) so the next brief scales hooks by **real activations per 1,000 views** and kills non-converting gimmicks fast.

---

## 8. Product Compliance & Brand Guardrails

- Check the selected project’s `brief/claims.md` and approved sources for wording, dates, destinations, disclosures and eligibility. Keep brand-specific guidance in the product workspace.
- Respect the 18+ minimum, venue age restrictions, consent and opt-outs. Verify each checkout, repo or onboarding destination before staging and disclose synthetic media.

- **Reddit norm:** Never post retro commercials to Reddit; stage raw technical proof clips (`16:9`, `<= 15.5 MiB`) with honest limitations instead.

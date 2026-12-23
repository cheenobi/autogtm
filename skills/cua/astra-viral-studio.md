# CUA Skill: Astra Viral Video Studio (`weights.sol` Zero-SaaS Loop)

Frontier-model-first creative production and supervised staging playbook modeled on the `weights.sol` breakout loop (110.8k views on X + 20.5k on First Reply at $0 cloud video rent).

**Invariants:** `armed: false` · `autoSend: false` · `liveSends: 0` · Every upload/reply stops strictly BEFORE `Post` / `Reply` / `Publish` for a human click.

---

## 1. Live Cultural Trigger First (0–72h Window)

- Pull active triggers from `gtm_signals` (including loopback `changedetection` diffs on `127.0.0.1:5000` and `searxng` JSON search on `127.0.0.1:8888`) plus high-engagement X/Reddit/HN pain threads (`>100k` views within the last 72 hours).
- **No aimless volume:** Cap output at **2–3 news-pegged or product-milestone cuts per week**. Standalone non-news-pegged spots suffer steep view decay.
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
| Clean SaaS / devtool UI walkthrough | **Launch Videos Remotion** (`studio: "launch-videos"`) | `16:9`, `9:16`, `4:3` | `REMOTION_DISABLE_TELEMETRY=1`, Playwright DPR=2 real app capture; free for `<=3` total headcount (incl. contractors), swap to MIT `midrender/revideo` or paid Creator seats at `4+` |

### Local Assets, Voice & Captions
- **Visual minting:** Use built-in `imageGeneration` with a **4:3 `2x2` analog contact-sheet prompt** (4 style-locked frames per call) + Three.js props + Playwright DPR=2 UI capture.
- **Local TTS & SFX:** `Qwen3-TTS` (`VoiceDesign` / MLX), `Kokoro` (`kokoro-onnx`), or `Pocket TTS` (5s local clone) mastered via `ffmpeg` (`48kHz` stereo AAC, `-16` to `-14 LUFS`, `yuv420p`, `30fps`, `<= 15.5 MiB` / `16252928` bytes).
- **Sound-off captions & bundle:** Generate word-level `.srt` via local `whisper.cpp` / `faster-whisper`, burn a `soundOffCaptionedPath` variant, export a crisp `posterPath` PNG, and register everything atomically via `video-generate` (`studio`, `aspect`, `firstReplyText`, `soundOffCaptionedPath`, `srtPath`, `posterPath`).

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
- **First Reply:** Technical proof receipt, GitHub/APK/Luma/UTM link, honest known-limitations note (e.g. issue link), staged immediately after the human posts the main video.

---

## 6. Loopback CUA Staging (HARD STOP BEFORE `Post` / `Reply`)

Attach strictly to the product's isolated Chrome profile (`~/.autogtm/profiles/<project>`, single signed-in brand account):

- **Browser channels (`x.com`, `tiktok.com`, `instagram.com`, `studio.youtube.com`, `reddit.com`):** Prefer **`vercel-labs/agent-browser`** (compact accessibility `@ref` snapshots over loopback CDP `127.0.0.1:9231-9235`) or **`chrome-devtools-mcp`**. Follow `skills/cua/video-upload.md` for two-step X Main Post + First Reply staging and Reddit raw-proof staging.
- **Native macOS / OS file pickers / iMessage / Telegram:** Use **`walidboulanouar/freefall`** (`freefall mcp` / `--dry-run`, `Esc×2` hard kill).
- **Optional Postiz (`--profile social`, `127.0.0.1:5050`):** Strictly draft-only (`POSTIZ_MODE=draft_only`, `AUTO_SEND=false`). Every API/MCP call MUST set `"type": "draft"` — never `"now"` or `"schedule"`.
- **Hard Stop:** Capture a full-window screenshot showing uploaded preview + exact SHA-256 copy + unclicked `Post` / `Reply` / `Publish` button, then log `staged_ready_for_click` via `gtm_record_outcome`.

### Hard CuaSafetyGates
- `pauseOnLogin: true` — Pause (`paused_login`) on any sign-in or 2FA prompt.
- `pauseOnCaptcha: true` — Pause (`paused_captcha`) on any CAPTCHA, Turnstile, or anti-bot gate.
- `pauseOnPayment: true` — Pause (`paused_payment`) on any boost/ad/checkout dialog.
- `pauseOnUnexpectedDialog: true` — Pause (`paused_dialog`) on copyright checks, policy strikes, or unexpected modals.
- `neverBypassSecurity: true` — Never solve or bypass security challenges or platform rate limits.
- `neverAutoResendOnUncertain: true` — Never auto-click Post/Reply and never re-upload on ambiguous state.

---

## 7. T+24h / T+72h Analytics + `bounced_60s_reason` Feedback Loop

- At **T+24h** and **T+72h** after the human records the live permalink via `gtm_record_outcome`, inspect creator analytics in the isolated Chrome profile and record `views`, `completions` / `averageViewedPercent`, `likes`, `replies`, `bookmarks`, and link clicks into `video-insights.vibe`.
- Join video metrics against UTM clicks, APK/Luma/checkout conversions, and 60-second founder bounce interviews (`bounced_60s_reason`) so the next brief scales hooks by **real activations per 1,000 views** and kills non-converting gimmicks fast.

---

## 8. Product Compliance & Brand Guardrails

- **`alpha-phone` (`brief/claims.md` lock):** Say **"on-device agent"** and **"offline chat"** (Gemma 4 E2B, signed MIT Android 10+ launcher APK). **NEVER** say `"offline agent"`, never pitch paused Pixel 10a OS installs, never invent download/revenue numbers, certifications, or mention `ALP` stock.
- **`the-network-vip` (`ntwrk.party`):** Strictly **18+ adults** (`21+` bar venues), 1 door / 1 hook, double opt-in only, include `reply STOP anytime`, zero "reads all your info / spyware" framing.
- **`meat-proxy` / `slop-cash` / `slop-tech`:** Verify live checkout / repo onboarding pages before staging; disclose synthetic voices/avatars truthfully (AI disclosure required).
- **Reddit norm:** Never post retro commercials to Reddit; stage raw technical proof clips (`16:9`, `<= 15.5 MiB`) with honest limitations instead.

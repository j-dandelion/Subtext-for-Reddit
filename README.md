<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.svg" />
    <img alt="Subtext for Reddit — Native-stealth, themable meta-structural satire for modern Reddit" src="./docs/assets/banner-dark.svg" width="860" />
  </picture>
</p>

<p align="center">
  <strong>On-demand, non-all-caps <code>/r/SUBREDDITNAME</code>-style meta-structural satire for modern Reddit.</strong><br />
  Bring your own LLM API key. Non-destructive by design. Natively stealth, infinitely themable.
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-FF4500?style=flat-square" />
  <img alt="Browsers" src="https://img.shields.io/badge/Browsers-Chrome%20%2B%20Firefox-161B22?style=flat-square" />
  <img alt="BYOK Local Only" src="https://img.shields.io/badge/BYOK-Local%20Storage%20Only-161B22?style=flat-square" />
  <img alt="Streaming NDJSON" src="https://img.shields.io/badge/Stream-NDJSON-161B22?style=flat-square" />
  <img alt="License MIT" src="https://img.shields.io/badge/License-MIT-161B22?style=flat-square" />
</p>

---

## What It Does

**Subtext for Reddit** transforms verbose Reddit post titles, post bodies, and comment threads on `www.reddit.com` and `sh.reddit.com` into ultra-terse, single-line meta-structural descriptions of the trope, subtext, or rhetorical move being made:

| Unit | Original Reddit Text | Subtext Distilled Output |
| :--- | :--- | :--- |
| **Post Title** | *"AITA for finally snapping and leaving a note after my roommate left his dirty pans in the sink for FOUR days straight?"* | Passive-aggressive rant about roommate that conveniently omits OP's own mess |
| **Post Body** | *"Throwaway because he knows my main. I (26M) moved in with Jake (27M) eight months ago…"* | Six-paragraph buildup to a minor chore dispute ending in a plea for validation |
| **Top Comment** | *"NTA at all. Check your lease agreement immediately — failure to maintain sanitary common areas is a breach of quiet enjoyment…"* | Confident legal advice from someone who clearly did not read the second paragraph |
| **Nested Reply** | *"Technically quiet enjoyment only applies to landlord interference. Anyway in 2018 my roommate Greg had a George Foreman grill…"* | Pedantic correction of a minor detail followed by an unprompted personal anecdote |

---

## Design Principles

- **Manual-only execution:** Never fires LLM requests automatically on page load or scroll. Trigger per-post, visible feed batches, full threads, or individual comment branches only when you click.
- **Non-destructive DOM patching:** Original Reddit `<shreddit-post>` and `<shreddit-comment>` nodes are hidden via reversible CSS—never removed—so Reddit's collapse/expand controls stay intact. Distilled text is rendered strictly via `textContent` (never `innerHTML`).
- **Instant reversibility:** Peek any single item with its inline `Original` button, or flip the entire page in $O(1)$ with the floating pill, popup toggle, or `Alt+Shift+D`.
- **Progressive streaming & cancellation:** Lines replace page text in real time over NDJSON with a live counter (`Distilling 14 / 42…`) and one-click `Cancel`.
- **Bring-your-own-key & privacy-first:** API keys live strictly in `browser.storage.local` and all external requests run exclusively from the background service worker.

---

## Native Stealth by Default, Themable Everywhere

Subtext ships in **Native Stealth** mode—blending seamlessly into `sh.reddit.com`'s dark/light palette and pill geometry with a crisp left accent bar—while letting you customize every visual layer via `--st-*` CSS custom properties:

| Preset | Character | Default Accent | Typography |
| :--- | :--- | :--- | :--- |
| **Native Stealth** *(default)* | Blends into modern Reddit | `#FF4500` | Native Sans |
| **Whisper Quiet** | Minimal chrome, icon-only peek | `#64748B` | Native Sans |
| **Editorial** | Copy-editor redline marginalia | `#C8322B` | Italic Serif |
| **Terminal** | Developer NDJSON readout | `#10B981` | Monospace |
| **Luminous** | Soft tinted prism highlight | `#818CF8` | Native Sans |
| **Screenplay** | Parenthetical `(stage directions)` | `#EAB308` | Monospace |

Users can choose **Auto (follow Reddit's dark/light theme)** or lock **Always Dark** / **Always Light**, pick any custom accent color, adjust block treatments and corner radii, or add scoped custom CSS—updating all open Reddit tabs live.

---

## Supported LLM Providers

- **OpenAI** (`api.openai.com/v1/responses`)
- **Anthropic** (`api.anthropic.com/v1/messages`)
- **Google Gemini** (`generativelanguage.googleapis.com`, including AI Studio free tier)
- **OpenAI-Compatible Custom** (OpenRouter `:free`, Groq, local Ollama / LM Studio, etc.)

All providers share a normalized **Reasoning Level** (`Off` / `Low` / `Medium` / `High`), optional **Multimodal Vision** (`OffscreenCanvas` downscaling to `768px`), and a 30-day **IndexedDB** local cache.

---

## Quick Start

```bash
git clone https://github.com/j-dandelion/subtext-for-reddit.git
cd subtext-for-reddit
pnpm install
```

### Development (HMR)

```bash
pnpm dev            # Chrome / Chromium (MV3)
pnpm dev:firefox    # Firefox (MV3)
```

### Production Build & Typecheck

```bash
pnpm typecheck
pnpm build          # Outputs .output/chrome-mv3
pnpm build:firefox  # Outputs .output/firefox-mv3
```

Load `.output/chrome-mv3` via `chrome://extensions` → **Load unpacked**, or load `.output/firefox-mv3/manifest.json` via `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on**.

---

## Architecture

```mermaid
flowchart LR
    subgraph Page["Reddit Tab (Content Script)"]
        Obs["DOM Observer & SPA Router"]
        Ext["Shreddit DOM Extractor"]
        UI["Shadow DOM Controls & Theme Tokens"]
        Patch["Non-Destructive DOM Patcher"]
    end

    subgraph BG["Background Service Worker"]
        Coord["Job Coordinator & Batcher"]
        Cache["IndexedDB Cache"]
        Stream["NDJSON Stream Parser"]
        Adapters["OpenAI / Anthropic / Gemini / Custom"]
    end

    Obs --> Ext
    UI -->|"Start / Cancel (Port)"| Coord
    Ext --> Coord
    Coord <--> Cache
    Coord --> Adapters
    Adapters -->|"SSE Stream"| Stream
    Stream -->|"ItemDelta (Port)"| Patch
    Stream --> Cache
```

---

## License

[MIT](./LICENSE) — *Subtext for Reddit is an independent open-source project and is not affiliated with or endorsed by Reddit, Inc.*

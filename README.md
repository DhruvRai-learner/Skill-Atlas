# Skill Atlas — Private AI skill library

A local-first, list-first AI skill decision layer built with pure HTML, CSS, and JavaScript (no build step, no CDN, no analytics, no backend).

## Current snapshot (19 December 2026)
<img width="1280" height="640" alt="Social-preview" src="https://github.com/user-attachments/assets/73f2483a-9c62-4fd4-a392-18316ef7c369" />

- **664 distinct skills / 703 catalogued copies** across:
  - Live local skill roots & plugins (`active_local`, `shared_agents`, `builtin`, `plugin`, `archived`)
  - Read-only `Downloads` skill ZIP archives (`downloads_zip` — inspected in memory, not installed)
  - Preserved **2026-11-18 live website snapshot** history (`snapshot_history` — 54 historical skills kept with `available: false`)
  - 10 personal Workspace skills (`personal_workspace`)
  - 40 Library v2.0 research reference skills `SKL-001`–`SKL-040` (`research_reference`, including `SKL-040` deprecated tombstone → `rnett-gradle-mcp`)
- **Opt-in external directory:** `video-directory.js` holds 710 public video repositories (`awesome-claude-video-skills`) on the isolated **Public** tab — never mixed into private library counts.

## Privacy & security model

- **Zero JS network calls:** Strict CSP sets `connect-src 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`. `vercel.json` adds HTTP `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`.
- **Public bundle scrubbed:** Automated `verify_public_bundle.py` gate verifies zero Windows paths, zero usernames, zero emails, zero API key patterns, zero raw SHA-256 digests, and zero `SKILL.md` contents in `bundled-catalog.js` and `video-directory.js`.
- **Browser-only state:** Private JSON catalog imports (`?catalog=private`) and manual `SKILL.md` previews stay in tab memory and clear on reload. Only theme, shortlist IDs, and local decision notes are stored in `localStorage` (exportable as JSON/Markdown from **Health**).
- **Honest risk evidence:** Static pattern checks never label a skill "Safe"; they report *"No flags"* alongside the 5-item evidence checklist (source/version, script counts, network flags, permission/exec flags, last reviewed date).

## What's included (Design C · Phase 0–2)

- **List-first workspace + always-populated inspector** (light & dark mode, `List`/`Dense` row density toggle, inline SVG layered-folio favicon, mobile slide-up bottom sheet)
- **Keyboard-first navigation:** `Ctrl+K`/`⌘K` palette, `/` search focus, `J`/`K` step rows, `S` shortlist, `C` compare, `Ctrl+Enter` copy prompt, `G+L/D/M/G/T/P/H` view jumps, `Esc` close sheet
- **Live faceted filter rail with counts** (Agent compatibility, Source, Domain, Risk level, Copy status) + Library health widget
- **Dormant / searchable tier & estimated token budget bar** (`Always-on` vs `Dormant` vs `Archived`, `~chars/4` estimator + bulk non-active move)
- **Graph diagnostics tab** (diagnostics only — list-first stays home): inline SVG views with node hover highlighting for Relations (`41` curved chord edges), Active Conflicts, Tombstones, and Broken Links (`27` skills)
- **`Ctrl+K` / `⌘K` command palette** for BM25 skill jump, tab switching, and quick actions
- **Browser BM25 + synonym task matcher** (`Find for a task`) with `C++`/`C#`-safe tokenizer, light stemming, and **Include unverified** toggle
- **Duplicate & conflict groups** view with safe redacted copy-to-copy diff signals
- **4-status agent compatibility matrix** (`Verified`, `Documented`, `Adaptable`, `Blocked/Incompatible`, `Unknown`) across 7 agents
- **Scenario presets A–F & Tools catalog + brief builder** (Gemini Workspace, Claude, Codex, Google AI Studio, Antigravity, Manus) with local auto-saved drafts + default workflow plans
- **Upgraded 2-column Health modal:** snapshot update-diff checklist, **opt-in local usage tracking** (default OFF) for prune hints & `NO_MATCH` skill gaps, and **exportable HTML/Markdown Health Report** + shortlist JSON/MD
- **Local decision history** (verdict + notes) & shortlist comparison (up to 3 skills)
- **URL-synced state** for shareable deep links

## Hosting & deployment

- **Vercel:** `https://skill-atlas-puce.vercel.app` (uses `vercel.json` for HTTP security & cache headers)
- **GitHub Pages:** `https://dhruvrai-learner.github.io/Skill-Atlas/` (uses `.nojekyll` and meta CSP fallback)
- Add `?catalog=private` to open the private local JSON import screen directly.

Note: Hosting providers' standard static-delivery logging applies to initial asset loads; the app itself performs zero telemetry or outbound JavaScript requests.

## Brand & identity

- **Primary mark:** Smooth cubic-Bézier S-curve constellation (`assets/brand/favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `any` + `maskable` 192/512 PWA icons, `safari-pinned-tab.svg`, `og-preview.png`) + relative `manifest.webmanifest`.
- **Standalone kit:** `Skill-Atlas-Brand-Kit-v2/` lives outside this repo so motion assets (MP4/WebM/GIF/Lottie) and design templates never bloat deployments.
- **Trademark note:** The name "Skill Atlas" is used by other products publicly; do a trademark check before any public commercial launch. This site is Dhruv's private, local-first catalog.

## Refreshing the catalog

Run the read-only pipeline from the companion `ai-skills-library` repo:

```powershell
python C:\Users\dhruv\ai-skills-library\tooling\export_public_catalog.py
python C:\Users\dhruv\ai-skills-library\tooling\verify_public_bundle.py
```

## Preview locally

```powershell
python -m http.server 8877 --bind 127.0.0.1
```

Open `http://127.0.0.1:8877`.

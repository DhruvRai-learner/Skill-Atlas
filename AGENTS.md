# Skill Atlas — Repository Invariants

- **Privacy & Leak Gate (Mandatory):** Never commit or push changes to `bundled-catalog.js` or `video-directory.js` without running `python C:\Users\dhruv\ai-skills-library\tooling\verify_public_bundle.py` and confirming exit code `0`. Never include Windows paths, usernames, emails, API keys, raw SHA-256 digests, or `SKILL.md` bodies in public bundles.
- **Honest Risk Labels:** Never label static scan results as `"Safe"`. Use `"No flags"` / `"No known risk pattern found (not a safety guarantee)"` alongside evidence fields.
- **Strict Static CSP:** No external CDNs, analytics, runtime `fetch` calls, inline `<script>`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function`. Use `createElement` + `textContent`.
- **Public vs Private Separation:** Keep external public directories (`video-directory.js`) isolated from private library counts and risk baselines.
- **No Destructive Local Scans:** Inventory/export scripts must remain strictly read-only toward user skill roots.

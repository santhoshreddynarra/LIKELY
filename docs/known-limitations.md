# Likely — Known Limitations (Controlled India Beta)

1. **Deterministic Matching & Draft Generation (No Paid LLM Dependency by Default):**
   - Resume skill/education matching (`matching.engine.ts`) and assisted application answer drafting (`answerDraftGenerator.ts`) currently rely on deterministic normalization, character-ngram similarity, and verified student facts. Synonyms or nuanced domain phrasing outside normalized skill aliases may yield conservative scores until optional embedding/LLM providers are integrated cleanly behind consent gates.
2. **Application Portal Question Extraction Boundaries:**
   - Automatic schema extraction supports public Greenhouse Job Board APIs, Lever posting JSON schemas, and unauthenticated public HTML `<form>` pages.
   - Portals behind authentication walls, JavaScript-heavy SPAs requiring interactive login, or anti-bot protections (`reCAPTCHA`, `hCaptcha`, `Cloudflare Turnstile`, HTTP `401/403/429`) intentionally fall back to `MANUAL_ASSISTED` preparation questions rather than bypassing protections.
3. **Assisted Submission Model:**
   - Students always review, approve, copy, and manually submit applications on official company sites; Likely does not and will not auto-submit forms externally.
4. **ATS & Career Source Coverage:**
   - Ingestion adapters (`greenhouse`, `lever`, `ashby`, `generic_careers`) cover configured Indian-relevant sources in `ingestion/config/sources.json` and fail closed on `robots.txt` disallows or `401/403` blocks. Playwright JS rendering is optional per source and requires Chromium runtime availability inside the Python worker container if JS-rendered career boards are enabled.
5. **External Notification Delivery Credentials:**
   - Email (`nodemailer` via `SMTP_*`) and explicit opt-in Telegram (`TELEGRAM_BOT_TOKEN`) alerts require live production credentials; without them, notifications still deliver in-app (database + Socket.IO) while external transports log skips cleanly.
6. **Cross-Origin Split Deployment Cookies (Vercel + Render):**
   - Hosting the SPA on `*.vercel.app` and API on `*.onrender.com` puts them on different top-level sites (`vercel.app` vs `onrender.com`), requiring `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` over HTTPS. Strict privacy browsers (e.g. Safari ITP blocking third-party cookies) may block cross-site cookies unless a shared custom apex/subdomain pair (e.g. `app.likely.in` + `api.likely.in` with `COOKIE_DOMAIN=.likely.in`) is configured.
7. **Instance-Local Rate Limit Fallback & Error Ring Buffer:**
   - Rate limiting and worker heartbeats use Redis when configured (`REDIS_URL`), falling back safely to process-local memory on transient Redis disconnects. Recent 5xx incident ring buffers reset on server restarts unless `SENTRY_DSN` / `VITE_SENTRY_DSN` is wired.
8. **Scanned Image PDF Resumes:**
   - Scanned image-only PDFs without embedded text layers are flagged cleanly as `SCANNED_PDF` without OCR synthesis; students can manually enter/edit their structured resume fields in `/resumes`.

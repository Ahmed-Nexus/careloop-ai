# 10.6 — synthetic hosted candidate

Preserves the 10.5C safety engine, previous Studio checkpoint and 10.2.5 reference. This is NOT production readiness or a claim of Studio eligibility.

- Default Node start remains loopback-only. Docker image opts into synthetic hosted mode, Node 24 + actual Tesseract English fixture engine. Set CARELOOP_PUBLIC_ORIGIN to the exact HTTPS origin or use Railway's RAILWAY_PUBLIC_DOMAIN; no public app requests are accepted without this setting. TLS terminates at the trusted hosting proxy. Cookies Secure/HttpOnly/SameSite=Strict, exact POST/PUT Origin, no CORS, no framing, no secrets in health endpoint.
- Registration still only accepts @example.test with synthetic acknowledgment. No real emails are sent: a hosted-only, password-authenticated, rate-limited test mailbox returns that unverified account's own current token; it does not prove email ownership. Verify action and invalid/replayed code checks remain mandatory. Local mode never exposes this endpoint. Hosted registration capped at 200 accounts. Never reuse passwords or enter real health data.
- SQLite on the container filesystem is ephemeral unless a separately configured volume is available. No guaranteed persistence across redeploys; never use for health data. Daily reminders only while signed in/open; no guaranteed notification delivery. No real health uploads; OCR is actual engine on bundled fictional fixtures only.
- Full browser CI repeats the 10.5C workflow and tests hosted account creation via a local TLS proxy. Physical voice, notification, production security, real email, Studio Live Preview and clinical review remain separate gates.
- Public trial deployment is subject to free credit and platform availability. Do not upgrade or buy services without Ahmed's authorization.

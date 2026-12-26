# Phase 10.4: account onboarding and recipient-specific sharing

Synthetic loopback prototype; no real email or medical data. Branch gate runs the original 10.2.5 regression, Node checks and actual Chromium acceptance tests. No production or Studio validation is implied.

## Verification and privacy
- Registration stores a salted password hash and a hashed single-use 15-minute verification token. The response only describes the delivery mode. Local file outbox (directory mode 0700 and file 0600) is outside publicly served files; copy the code from the file. On successful verification it is deleted (best effort), and the token is invalidated server-side.
- Resend requires the account password; the previous token is invalidated. A failed local delivery rolls back the database operation. There is no external mail provider or mailbox ownership verification.
- Verified sign-in is required, followed by an explicit language and role choice, fictional profile and privacy acknowledgement. No medical note is mandatory. Existing 10.3B profiles are grandfathered. Local language switching does not change the check-in state.
- Consent must name a synthetic recipient email. Only the verified family-role account matching that email may consume the one-time 30-minute code. Pending invitations can be canceled. Revocation rejects subsequent reads and cancels outstanding invitations for the same recipient. Previously viewed or copied data cannot be erased remotely.
- Family reads exclude the patient's email, medication label/draft and condition note; consent includes original replies and history. Avoid sensitive details in any synthetic reply. No remote notification or real-time refresh.
- Additive SQLite migration invalidates unbound pending invitations, preserves previously accepted grants, labels, history and profiles. New privacy acknowledgement time is stored separately. The historical checkpoint and medication safety classifier remain unchanged.
- Production still requires secure email transport, TLS, Secure cookies, encrypted storage, account recovery, deletion/export, retention, audit and clinical/security/privacy review. Local outbox is not an actual email service. No real health data.

## Test
`cd app && npm run check && npm test`. Browser gate: see GitHub Actions. Local Playwright may use `CARELOOP_CHROMIUM_PATH` pointing at a working Chromium executable. Tests use separate fictional accounts, temporary database and local outbox. Never commit database, tokens or outbox.

# CareLoop AI 10.6.1 — Local development

See the [project overview](../README.md) for the hosted demo, the bilingual walkthrough and the development history. This guide covers local mode.

## Run locally

Use Node.js 24 or later (built-in Node SQLite). For actual OCR/tests, Tesseract with English trained data must be on PATH (no external API). No installation is performed on your PC by the app. From the repository:

```sh
cd app
npm run check
npm test
npm start
```

Open http://127.0.0.1:8787. No npm install is needed for the server or the Node test suite. The SQLite database is created at `app/data/careloop.sqlite` and is ignored by Git. In local mode the server binds to loopback. Stop it with Ctrl+C.

## Explore with fictional accounts

1. Create a patient account using e.g. `patient@example.test` and a fictional password of at least 12 characters. Accept the synthetic-data restriction. Open the private local test message at `app/data/outbox/patient@example.test.txt`, copy the token into the verification screen (15-minute expiry). The token is never returned by registration; it is removed from the local mailbox on successful verification. A new code can be requested using the account password. **No email is sent and no mailbox ownership is verified.** Do not commit outbox files or share tokens.
2. Sign in, select your preferred language, choose Patient or Family explicitly, continue to enter a fictional name and optional fictional condition note, and acknowledge privacy rules. No health information is required. No predefined person is required.
3. In Overview, add or select a fictional medication (up to ten). Each has an independent reviewed label, revision and check-in history. Review a fictional label. Manually transcribe only readable details and mark the review. Unread/unreviewed fields cannot generate a reminder. Private draft text is editable but is not an instruction.
4. In the separate Safety Lab, load a readable or blurred synthetic sample, or explicitly set simulated scores for your own fictional draft. At 84% the corresponding reminder is blocked; at 85% the field can qualify if all other checks pass. The Safety Lab scores are simulated; the separate Scan label tab runs actual Tesseract OCR on three bundled fictional images. Engine confidence is not a calibrated probability.
5. In Overview, try the almost/later/no buttons and the free-text classifier. Unknown or ambiguous text never confirms intake. Even matching affirmative typed text requires the deliberate taken button. Reports are self-reported, never proof of ingestion. Read the ES/EN Care Card only after the explicit report.
6. Open another browser profile/private context. Create a separate fictional family account; choose Family. In the patient's Family connections, enter the exact fictional family email, grant scoped consent and share the one-time code privately; only that verified family-role account can accept it. Cancel pending invitations if needed. Existing consent can be revoked; revocation also cancels outstanding invitations for the same caregiver. Refresh the family dashboard to see current status and history. Revoke permission on the patient side and refresh again. Family sees numbered medication check-in statuses and histories, but no medication fields, condition note or patient email.
7. Switch EN/FR/ES/AR; status and interface labels localize; original response quotations remain in their original language. The lab traps are isolated; resetting a check-in or changing the label creates a new active revision.

## Architecture

- Browser: ES modules, CSS responsive grid and logical properties, native controls, RTL, dynamic user inputs, no third-party trackers or packages. Local speech synthesis and on-device dictation are optional and browser-dependent; text/buttons are always available.
- Backend: Node HTTP JSON APIs, SQLite persistent accounts, labels, check-in events, sessions, invitations and consent records. Salted scrypt passwords; hashed session/verification/invite tokens; cookie sessions, role checks, consent-scoped reads, CSRF/origin checks, local rate limits, security headers. Additive migration preserves users, labels, events and previously accepted consent, while invalidating old unbound pending invitations; newly onboarded profiles require a privacy acknowledgement.
- Safety: canonical response kinds and immutable original text; server-side threshold, fail-closed unknown responses, explicit self-report action, label revision validation, idempotency per request ID, and no fabricated medical instructions.
- Privacy: synthetic accounts only, patient-private draft and condition notes, limited explicitly consented family view. The family dashboard still requires refresh. Patient daily check-ins are scheduled in SQLite and alerted while the signed-in app is open; no closed-app delivery. Revocation applies to subsequent requests, not already viewed/copied information.

## Before any real-user pilot

Require broader browser/device/accessibility and speech tests, security review, authentic email delivery/verification (replace the local-only mail adapter, never expose local test outbox), secure deployment with TLS and Secure cookies, database encryption and access controls, backup/restore, account recovery/deletion/export, retention and consent audit, multi-device notification design and clinical/human-factors review. Resolve data-residency, lawful basis and applicable regulatory requirements with qualified reviewers. No medical data before those milestones. The local database is not encrypted. No production infrastructure or external AI/OCR endpoint is included. The classifier is intentionally deterministic, not a clinical AI model.

## Verification

See the [current checks](../README.md#reproduce-the-checks) and the [hosted prototype notes](PHASE_10.6.md). Earlier phase notes describe their respective checkpoints.

See [PHASE_10.5A.md](PHASE_10.5A.md) for the multi-medication migration, isolation and remaining limits.

See [PHASE_10.5B.md](PHASE_10.5B.md) for actual OCR, scope, safety gates, and test prerequisites.

See [PHASE_10.5C.md](PHASE_10.5C.md) for daily reminder scheduling, voice support and test/production limitations.

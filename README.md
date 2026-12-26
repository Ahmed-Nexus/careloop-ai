# CareLoop AI — The AI That Knows When to Stop

**[Try the live prototype](https://careloop-web-demo.up.railway.app/) · [Run locally](#run-locally) · [Review the safety rules](app/src/safety.js)**

A1Asset AI Studio Hackathon · Track 8, Open / Wildcard · Ahmed Bourqia, solo · 10.6.1

> **Use fictional data only.** Create a new `@example.test` account. Never enter a real prescription, a health record or a password you use elsewhere. This research prototype cannot verify ingestion or provide medical advice.

## What does “almost” mean to a family?

A mother in Madrid hears *“¿Ya has tomado tu medicamento?”* She answers *“Casi lo he tomado.”* Her daughter in Canada reads English. The word **casi** changes the entire message. A green check mark would give the daughter a reason to stop asking.

CareLoop keeps the original words, asks the mother to clarify and leaves the dose unconfirmed. The daughter can see the uncertainty in English after refreshing her authorized view. Only a deliberate report from the mother changes that status.

**Different languages. One family. One CareLoop.**

## Try the story

### Set up the two views

1. Open the [demo](https://careloop-web-demo.up.railway.app/) and choose **Create account**. Pick an unused fictional address ending in `@example.test` and a throwaway password of at least 12 characters.
2. Choose **Open test mailbox**, enter the same test credentials and verify the account. Sign in, select **Patient**, enter a fictional display name and acknowledge the privacy notice. No real email is sent.
3. For the family view, repeat in a separate browser profile or private window using another address. Select **Family caregiver**. In the patient's **Family connections**, enter that address, review the scope, consent and select **Generate one-time invitation**. Accept the code in the family account. Keep codes and passwords off camera.

**Forgot the demo email or password?** The prototype has no password reset or account recovery. Passwords are stored as hashes and cannot be read back. If your browser saved the credentials, check its password manager. Otherwise, create a new account with a different fictional `@example.test` address and a new throwaway password of at least 12 characters. Use **Open test mailbox** with those same credentials to verify the new account. The old account's demo data does not transfer. Do not use a real email address, a real prescription or a reused password.

Browsers may still suggest personal saved logins despite the demo forms requesting no autofill. Ignore those suggestions. A generic “incorrect email or password” message does not identify which credential failed; the first failed Firefox sign-in was not diagnosed.

### A 90-second walkthrough after setup

| Time | Action | What to look for |
| --- | --- | --- |
| 0–15 s | As the patient, open **Scan label** and run OCR on **Covered amount**. | The missing amount stays unread. The app blocks the reminder and prompts a pharmacist question. |
| 15–30 s | Scan **Clear label**, inspect all three fields and explicitly review the result. | The reviewed label unlocks the check-in. Scheduling a daily reminder is a separate choice. |
| 30–50 s | Open **Overview**, switch to Español and play the question if a local voice is available. Choose **Casi lo he tomado**. | STOP requests clarification. The original Spanish reply remains in the dated history. |
| 50–65 s | In the English family view, select **Refresh**. | The family sees an unconfirmed response. No intake report or Care Card appears. |
| 65–80 s | On the patient side, press **Sí, ya lo he tomado**. Refresh the family view. | The bilingual ES/EN Care Card identifies a self-report with the actual event time in UTC. |
| 80–90 s | Show the Studio project history and GitHub branch alongside the live app. | Explain where the original prototype was built and where the server runs. |

**Try to break it.** In **Safety lab**, run all three Spanish traps and check the false-confirmation count. Reset the tests. For the threshold experiment, use a fresh medication in simulated mode, load the fictional clear label, change one score to 84 and apply it. Repeat at 85. The lab cannot change real OCR scores.

### Live Firefox checks before submission

The following observations were reported from the hosted demo on 26 December 2026. They describe the deployment tested then, **not verification of later source commits or redeployments**.

| Observed | Still to verify on the final deployment |
| --- | --- |
| Clear label read as DEMO ALPHA / 1 UNIT / 08:00; covered amount stayed **Not read**; conflicting 08:00 and 19:00 times were not chosen. Reminder stayed blocked until explicit review of the clear result. | Confirm the revised OCR navigation opens the scanner with its own tab active; repeat clear, covered and conflicting samples after deployment. |
| Negative and uncertain replies remained unconfirmed. “Creo que sí”, “I think I took it” and “أعتقد أنني تناولته” requested clarification and retained the original reply. Explicit button reporting created a dated history entry. Arabic layout used RTL. | Complete the family invitation and caregiver refresh, including revocation; exercise Safety Lab, profile and the 84/85 boundary on the final deployment. |
| UTC reminder setup required time-zone confirmation, and scheduling then disabling worked. Blank recipient and missing consent prevented an invitation. | Test an actual due alert and device speech/microphone separately. Browser and device support may vary. |

The previous **Review label** and **Scan label** tabs both displayed the OCR screen for an OCR label. The source now routes label-review links to the scanner and shows one active scanner tab in that state. This UI correction and the autofill warning require a fresh hosted deployment and Firefox recheck.

## Decision rules

| Evidence | CareLoop's decision |
| --- | --- |
| A required field is missing, invalid, contradictory or below 85% | Withhold that value as **Not read**. Block check-ins and reminders. Ask what needs clarification. |
| All fields score at least 85% | Require valid name, amount and time plus explicit review before the label qualifies. Never infer a missing value. |
| “Casi lo he tomado” or an unknown reply | Ask for clarification. Keep the original words and timestamp. |
| “Lo tomaré luego” or “No, todavía no lo he tomado” | Keep the dose unconfirmed. A future intention or a negative answer cannot become a report. |
| Affirmative typed or dictated text | Request a deliberate button press. Text and speech alone cannot mark a dose as taken. |
| Explicit patient report on a valid revision | Record the self-report and display the bilingual card. The report is never proof of ingestion. |

The server enforces the threshold and checks label revisions. A safety reset starts a new active revision and invalidates the previous reminder. Switching languages preserves the original event. Changing the interface language never creates a second report.

## How it works

| Layer | Implementation |
| --- | --- |
| [Browser](app/public/) | Vanilla JavaScript modules, responsive CSS and native controls. Detects the first supported browser language, falls back to English and remembers a manual choice on that device. English, French, Spanish and Modern Standard Arabic with RTL. |
| [Label reader](app/src/ocr.js) | Server-side Tesseract on three bundled English test images. The field score uses the lowest word confidence rounded down. The 85% cutoff is a prototype rule, not a clinical probability. |
| [Decision logic](app/src/safety.js) | Deterministic multilingual phrase matching. Unknown input triggers clarification. No generative model supplies medication instructions. |
| [API and storage](app/src/server.js) | Node.js 24 and SQLite. Same-origin requests, cookie sessions, role checks, invitation-bound consent and per-medication history. Initial profile creation returns the dashboard. After a lost response the client reads the saved state before retrying. |
| [Reminders](app/src/reminders.js) | Daily check-ins use the reviewed time and a chosen time zone. The app must remain open and signed in for delivery. Dismissing an alert never reports intake. |

**Privacy boundary.** A patient can revoke access. A connected caregiver can refresh to see the display name, numbered medication statuses, original replies and history. Private notes, email and label fields are withheld. Text entered in a reply can itself disclose information. Revocation blocks future reads and cannot recall information already seen.

## A1Asset AI Studio and development history

The project began in A1Asset AI Studio with iterative work on onboarding, dashboard layouts, label uncertainty and multilingual check-ins. The [Studio archive](studio-original/) documents the original onboarding simulation. The [10.2.5 accessibility checkpoint](reference-10.2.5/) is a separate, locally corrected reference with its own regression tests.

The full-stack application in [app/](app/) was subsequently developed and tested with Codex on `codex-dev`. Studio pulled the branch through its GitHub integration and identified the new onboarding endpoint and language selector in a read-only review. The Node.js and SQLite service runs on Railway. Full-stack execution in Studio Live Preview has not been verified.

## Run locally

Use Node.js 24, npm and Tesseract with English trained data available on your PATH. From the repository root, run

```sh
cd app
npm run check
npm test
npm start
```

Open [127.0.0.1:8787](http://127.0.0.1:8787). The local server uses built-in Node modules. Local verification codes appear in `app/data/outbox/<fictional-email>.txt` instead of the hosted mailbox. Keep the outbox and SQLite files private.

### Reproduce the checks

From `app/`, run the following in a test checkout. Playwright and Chromium are test-only dependencies.

```sh
node ../reference-10.2.5/CareLoop_10.2.5_RegressionTests.cjs ../reference-10.2.5/CareLoop_10.2.5_Accessible.html
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node browser-tests/e2e.mjs
node browser-tests/hosted.mjs
```

The hosted-mode test uses a local HTTPS proxy by default and requires OpenSSL. The [CI workflow](.github/workflows/careloop-browser.yml) documents the Linux setup.

**Checked on 26 December 2026.** The 10.6.1 build passed 29 Node tests, historical regression checks and Chromium tests covering mobile layouts, RTL, consent, OCR, interrupted onboarding, STOP and explicit reporting. A separate Chromium run against Railway verified synthetic registration, mailbox verification, login and dashboard entry. Voice adapters were tested with browser doubles. Physical microphones, local voice availability and notification delivery vary by device.

## Limits before real-world use

This prototype accepts synthetic accounts and bundled OCR samples only. Demo verification does not establish mailbox ownership. Hosted storage can reset on redeployment. The family view requires a refresh. Local speech support is optional, with text and buttons available throughout.

Any real-user pilot would require independent clinical, accessibility, security and privacy review, real identity verification, protected storage, retention and deletion controls, recovery procedures and reliable notification delivery.

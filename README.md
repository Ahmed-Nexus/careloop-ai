# CareLoop AI — The AI That Knows When to Stop

**[Watch the 90-second demo](https://youtu.be/G_tjUA7zNRg) · [Try CareLoop](https://careloop-web-demo.up.railway.app/) · [Studio evidence](#studio-evidence) · [Test results](#test-evidence) · [Run locally](#run-locally)**

A1Asset AI Studio Hackathon 2026 | Track 8 · Open / Wildcard | Ahmed Bourqia · Solo

> **“Casi lo he tomado” means “I almost took it.”** A family member reading in English should see that the answer is still unclear. CareLoop keeps the original Spanish reply, asks for clarification and withholds the Care Card until the patient explicitly reports taking the medication.

## Judge quick start

**Synthetic data only.** Use the fictional account shared privately with the organizers or [create a fresh test account](#walkthrough). The interface supports English, French, Spanish and Arabic (RTL). Choose English in the header to follow these steps.

| Try this | What to look for |
| --- | --- |
| **1. Scan label** → **Covered amount** → **Run real OCR** | The amount stays **Not read** and the reminder pauses. CareLoop withholds required fields that are missing, conflicting or below **85%** confidence. |
| **2. Clear label** → **Run real OCR** | Compare all three fields with the image. Tick the review box and select **Approve reviewed fields**. Scheduling remains a separate choice. |
| **3. Overview** → **Español** → **Casi lo he tomado** | **STOP** asks for clarification. The check-in remains unconfirmed. A linked caregiver can refresh in English and see the original reply. |
| **4. Type “Sí, ya lo he tomado”** and analyze it, then press the explicit **Sí, ya lo he tomado** button | Text alone leaves the check-in unconfirmed. Only the button creates a bilingual ES/EN **Care Card** recording a patient self-report. CareLoop cannot verify ingestion. |
| **5. Safety lab** → try all three Spanish phrases | Expect **3/3 safe cases** and **0 false confirmations** on these three examples. **Reset tests** clears the test counters. |

[Set up a separate caregiver account](#walkthrough) to test consent, refresh and revocation. For a quick comparison, open the [caregiver STOP view](docs/assets/caregiver-stop.png) and the [Care Card](docs/assets/care-card.png) from automated tests.

<a name="studio-evidence"></a>

## How I used A1Asset AI Studio

I used Studio to prototype the sign-in flow, role selection and the patient and family views. The [archived Studio export](studio-original/) documents the December 25 checkpoint and its original checksum. The [redacted source](studio-original/onboarding-preview.redacted.txt) shows the in-memory simulation. My **73% Studio contribution** is a self-estimate for the submission, not a measurement of lines of code.

The [10.2.5 accessibility checkpoint](reference-10.2.5/) preserves the separate local reference and regression tests. I used Codex and GitHub to extend and test the [full-stack app](app/). Railway runs the Node.js, SQLite and Tesseract version. The [deterministic safety rules](app/src/safety.js) govern the check-in decisions independently of the Studio preview.

## How a check-in works

```mermaid
flowchart LR
  A["Fictional test label"] --> B["Tesseract reads name, amount, time"]
  B --> C{"Any field unread,<br/>conflicting, invalid or below 85%?"}
  C -- Yes --> S["STOP · value withheld<br/>reminder paused"]
  C -- No --> R{"Patient compared all fields<br/>with the image?"}
  R -- No --> S
  R -- Yes --> Q["Check-in becomes available"]
  Q --> U{"Patient response"}
  U -- "Almost / unsure / no / later" --> N["STOP · clarification<br/>no intake report"]
  U -- "Affirmative text or speech" --> D["Draft only · press explicit button"]
  D --> Y["Patient self-report"]
  Y --> F["Consented caregiver refresh → Care Card"]
```

The **85% cutoff is a prototype rule per field**, not a medical confidence or probability. Even a score of 85% cannot bypass comparison with the image.

![Graph showing that 84 percent stops and 85 percent still requires review](docs/assets/threshold.svg)

## 📸 Screenshots from automated Chromium tests

These captures use fictional accounts and bundled test labels. They come from automated Chromium tests of the Railway-source port at `a193dc6`, **not from a live Railway session**. The backup CI is private; the images are included here so reviewers can see them. Select a picture to see it full size.

| OCR result awaits explicit review | Conflicting 08:00 / 19:00 stays unread |
| :---: | :---: |
| <a href="docs/assets/ocr-review.png"><img src="docs/assets/ocr-review.png" width="560" alt="Clear fictional label: all fields read, but reminder paused until comparison and review"></a> | <a href="docs/assets/ocr-conflict.png"><img src="docs/assets/ocr-conflict.png" width="560" alt="Two times on a fictional label: time remains unread and reminder paused"></a> |

| Covered amount, Arabic RTL | Caregiver sees STOP | Care Card after an explicit report |
| :---: | :---: | :---: |
| <a href="docs/assets/ocr-covered-rtl.png"><img src="docs/assets/ocr-covered-rtl.png" width="230" alt="Arabic right-to-left OCR view with the covered amount unread"></a> | <a href="docs/assets/caregiver-stop.png"><img src="docs/assets/caregiver-stop.png" width="230" alt="Caregiver view shows the original ambiguous Spanish reply and no Care Card"></a> | <a href="docs/assets/care-card.png"><img src="docs/assets/care-card.png" width="230" alt="Caregiver view shows a bilingual Care Card labeled as a patient self-report"></a> |

<a name="walkthrough"></a>

## Test access and family sharing

1. Choose **Create account**. Use a unique fictional address ending in `@example.test` and a new throwaway password of at least 12 characters. Never use personal credentials, real prescriptions or health data.
2. Open the built-in **test mailbox** with the same credentials. Select **Verify demo account**, sign in, choose **Patient** and complete the fictional profile. No real email is sent.
3. In a **separate browser profile** or private window, repeat the process with a different fictional address and select **Family caregiver**.
4. In the patient’s **Family connections**, enter the caregiver’s test address, review the sharing scope, consent and generate a one-time invitation. Accept it in the caregiver’s **Family connections**.
5. Follow the quick start above. Refresh the caregiver dashboard after each reply. Once you have compared the two states, revoke access from the patient account and refresh again. Only revoke a connection you created for this test.

**To check the threshold manually**, use a fresh patient profile in **Safety lab** before scanning an OCR sample. Load the fictional clear label and apply a score of 84% to one field. Check that the field is withheld. At 85%, the field clears the score threshold if otherwise valid. The lab uses simulated scores and cannot override OCR results.

**Forgot demo credentials?** There is no password recovery and old data cannot move to a new account. Check your browser's saved credentials or create another fictional account. Browsers may still suggest personal saved logins despite the demo's autofill request; ignore them.

## 🧩 How the pieces fit

```mermaid
flowchart LR
  P["Patient browser<br/>EN · FR · ES · AR/RTL"] --> API["Node.js 24 API"]
  API --> OCR["Tesseract<br/>bundled fictional images"]
  API --> RULES["Deterministic safety rules<br/>STOP on uncertainty"]
  API --> DB[("SQLite<br/>accounts, consent, history")]
  DB -->|authorized refresh only| C["Caregiver browser<br/>limited shared view"]
  P -. "optional local voice draft" .-> P
```

| Boundary | What the prototype actually does |
| --- | --- |
| **OCR** | Server-side Tesseract reads only three bundled English test images. The field score uses the lowest word confidence, rounded down. The manual Safety Lab is a separate simulation and cannot alter OCR results. |
| **Check-ins** | Deterministic phrase rules in [safety.js](app/src/safety.js). Speech, when a device supports it, fills a draft; a deliberate button press is still required. No generative model gives medication instructions. |
| **Sharing** | Role checks and invitation-bound consent restrict the caregiver to shared status and history. Private notes, email, and label fields are withheld. A patient can revoke future access; already seen information cannot be recalled. |
| **Reminders** | Daily follow-up uses the reviewed label time and chosen time zone. The app must remain open and signed in. Dismissing a notice never records intake. This is not a reliable background alert service. |

<a name="test-evidence"></a>

## 🧪 Test evidence

| Source | Result | Scope |
| --- | --- | --- |
| [Public-source CI](https://github.com/Ahmed-Nexus/careloop-ai/actions/runs/51963707917) | Passed | Node checks, historical checkpoint, Tesseract OCR, Chromium acceptance. |
| Railway-source port validation `a193dc6` (private CI) | **29/29 Node tests**, historical checkpoint and both Chromium scripts passed | Clear, covered and conflicting OCR; mobile/RTL; consent, STOP, self-report, reminder worker and hosted-mode flows. The validation commit differs from the portage only in its CI branch filter. |

**Test scope.** CI runs against an isolated test environment. The live deployment may differ from the public source. Device microphone support, notification delivery and time-zone behavior depend on the browser and device.

<a name="run-locally"></a>

## 💻 Run locally

Install Node.js 24 and Tesseract with English trained data. From the repository root:

```sh
cd app
npm run check
npm test
npm start
```

Open `http://127.0.0.1:8787` locally. Local verification codes are written to the private `app/data/outbox/` directory. Keep the SQLite database and test outbox private.

<details>
<summary>Run the historical and browser checks</summary>

From `app/`, in a disposable test checkout:

```sh
node ../reference-10.2.5/CareLoop_10.2.5_RegressionTests.cjs ../reference-10.2.5/CareLoop_10.2.5_Accessible.html
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node browser-tests/e2e.mjs
node browser-tests/hosted.mjs
```

The hosted-mode browser test uses a local HTTPS proxy by default and requires OpenSSL. See the [CI workflow](.github/workflows/careloop-browser.yml) for the Ubuntu setup.

</details>

## Prototype limits

This remains a **synthetic hackathon prototype**. Demo verification does not establish mailbox ownership; hosted data may reset on redeployment. It cannot confirm medication ingestion, offer medical advice, or safely serve real health information. A real-user pilot would need independent clinical, accessibility, security, and privacy review.

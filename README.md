# 🫶 CareLoop AI

### The AI that knows when to stop

CareLoop is a multilingual, **synthetic-data** medication check-in prototype. It reads bundled fictional labels, refuses uncertain values, and lets a patient share a deliberate self-report with a consented family caregiver. A report is **never proof of ingestion**.

**[🚀 Open the deployed demo](https://careloop-web-demo.up.railway.app/) · [🧭 Try the walkthrough](#walkthrough) · [🧪 See CI evidence](#test-evidence) · [💻 Run locally](#run-locally)**

A1Asset AI Studio Hackathon · Track 8, Open / Wildcard · Ahmed Bourqia

> **Use fictional data only.** Register with a new `@example.test` address and a throwaway password. Do not enter real prescriptions, health records, or reused credentials. The Railway link is the hosted demo; its parity with the latest source needs a separate deployment check.

## ✨ The idea in one glance

| 🔎 A label can be unread | 🛑 “Almost” is not “yes” | 👪 The family sees a self-report |
| --- | --- | --- |
| OCR reads **three bundled English test images**. A covered amount or two conflicting times stays unread; reminders pause. | A negative, future, uncertain, or unknown answer keeps intake unconfirmed. The original words remain in history. | With consent and a refresh, the caregiver sees the permitted status. A bilingual Care Card appears only after an explicit patient report. |

### Two decisions, two deliberate gates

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

## 🧭 Try it in five steps

1. Open the [deployed demo](https://careloop-web-demo.up.railway.app/). Create a **fictional** `@example.test` patient account with a new password of at least 12 characters. Open the built-in **test mailbox** with those same credentials, verify, then finish the patient profile. No real email is sent.
2. In **Scan label**, run the covered amount and conflicting times samples. Both must keep the reminder paused. Run the clear sample, compare all three fields with the image, then explicitly approve it. Scheduling a daily reminder is a separate choice that requires time-zone confirmation.
3. In **Overview**, try *“Casi lo he tomado”*, *“I think I took it”* or *“أعتقد أنني تناولته”*. Expect **STOP**, clarification, preserved original text, and no confirmed intake.
4. For the family view, use a **separate browser profile** and a second fictional account. Choose **Family caregiver**. The patient must enter that address, review the sharing scope, consent, and generate a one-time invitation. Accept it in the caregiver account, then refresh. Uncertain replies appear as unconfirmed; there is no Care Card.
5. On the patient side, press the explicit **“Yes, I took it”** button. Refresh the caregiver view to see the bilingual ES/EN Care Card, with an event time and a **self-report, not verified ingestion** label. Revoke the link to block future reads.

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

**Live checks are separate from CI.** Firefox observations on the earlier hosted build confirmed the covered and conflicting OCR stops, uncertain replies in three languages, and time-zone confirmation. They did **not** verify the later navigation/autofill fix on Railway. A complete final-deployment pass must also cover the actual family invitation and revocation, a due alert, device microphone/voice availability, and the Safety Lab's 84/85 boundary.

<a name="run-locally"></a>

## 💻 Run locally

Install Node.js 24 and Tesseract with English trained data. From the repository root:

```sh
cd app
npm run check
npm test
npm start
```

Open [localhost:8787](http://127.0.0.1:8787). Local verification codes are written to the private `app/data/outbox/` directory. Keep the SQLite database and test outbox private.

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

## 🎨 Studio origin and limits

CareLoop began in A1Asset AI Studio. The [original Studio archive](studio-original/) shows the early onboarding simulation; [checkpoint 10.2.5](reference-10.2.5/) preserves a separately tested accessibility reference. The full-stack [app](app/) was then developed and tested on GitHub. Railway serves the hosted demo, while Studio's preview is a separate environment. A Studio preview must label any mocked OCR, email, alert, or audio as simulation.

This remains a **synthetic hackathon prototype**. Demo verification does not establish mailbox ownership; hosted data may reset on redeployment. It cannot confirm medication ingestion, offer medical advice, or safely serve real health information. A real-user pilot would need independent clinical, accessibility, security, and privacy review.

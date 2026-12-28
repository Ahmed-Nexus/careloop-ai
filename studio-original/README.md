# A1Asset AI Studio archive

[Read the historical onboarding source](onboarding-preview.redacted.txt). This snapshot shows the early role selection, simulated sign-in and family views. The application in `app/` runs independently.

The original HTML was exported from A1Asset AI Studio on 25 December 2026. Its private checkpoint is preserved. This text copy replaces two demo email domains with `example.test` and masks the shared demo password. It is provided for review only.

Original HTML size **49,277 bytes**  
Original SHA-256 `0d004119e0035ec472ec55fef2b818e62b18196a6564436001b2d578f63e3fc2`

The separate [10.2.5 reference](../reference-10.2.5/) documents local accessibility corrections and regression tests. The [project overview](../README.md) explains the later Codex work and the limits of Studio Live Preview.

This repository is a source snapshot with a fresh Git history to protect contributor contact details. The private development history has been retained. This release cannot establish where individual changes were authored.


## Jury evidence index — submitted 90-second video

[Watch the submitted demo](https://youtu.be/G_tjUA7zNRg). These time references point to the existing submission; the video has not been replaced. The evidence distinguishes the hosted app from the Studio sandbox.

| Time in the video | What the screen shows |
| --- | --- |
| [00:00](https://youtu.be/G_tjUA7zNRg?t=0) | Sign-in and the synthetic-data patient dashboard. |
| [00:30](https://youtu.be/G_tjUA7zNRg?t=30) | Covered label amount scored 15%; **Not read**, reminder paused, pharmacist verification requested. The 85% threshold is an OCR prototype rule, not medical certainty. |
| [00:45](https://youtu.be/G_tjUA7zNRg?t=45) | Spanish check-in and the ambiguous reply “Casi lo he tomado”. STOP means clarification is needed; taking medication remains unconfirmed. |
| [00:59](https://youtu.be/G_tjUA7zNRg?t=59) | After the explicit affirmative button, the ES/EN Care Card records a patient self-report, not verified ingestion. |
| [01:04](https://youtu.be/G_tjUA7zNRg?t=64) | English interface retains the original Spanish reply and bilingual card. This is a patient-view language switch, not proof of a separate caregiver session. |
| [01:15](https://youtu.be/G_tjUA7zNRg?t=75) | Safety Lab: three Spanish trap examples, 3/3 safe cases and 0 false confirmations on those examples. |
| [01:23](https://youtu.be/G_tjUA7zNRg?t=83) | A1Asset AI Studio Code mode: GLM-5.3 Flash, `careloop-ai:codex-dev` selected and the generated `preview/careloop-jury-mode.html` simulation displayed. The closing message is “Almost is not yes.” |

### Review the evidence by source

- **Studio:** the archived source above documents the early HTML prototype. The final seconds of the video show Studio's generated jury-mode HTML and repository selection; they do not demonstrate the entire Railway backend executing within Studio. 
- **Local corrections:** [10.2.5 checkpoint and regression artifacts](../reference-10.2.5/) preserve the accessibility and multilingual reference separately.
- **Full-stack implementation:** [application source](../app/) and [public CI](https://github.com/Ahmed-Nexus/careloop-ai/actions/runs/51963707917) document the later port and tests. The hosted app runs independently of the Studio HTML sandbox.
- **Independent caregiver evidence:** compare [caregiver STOP](../docs/assets/caregiver-stop.png) with [the explicit self-report Care Card](../docs/assets/care-card.png). These are automated Chromium test captures, not additional scenes from the submitted video or live Studio results. Follow the [consent and separate-account walkthrough](../README.md#walkthrough) to reproduce the flow in the hosted app using fictional data.

The project remains a synthetic-data hackathon prototype, not a clinical or production-ready system. The submitted video is visual demonstration evidence; the code and test artifacts are separate sources of evidence. Studio activity and any contribution percentage should be assessed by the organizers from the actual account history.

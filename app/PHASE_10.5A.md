# 10.5A — multi-medication register and isolated check-ins

Synthetic local prototype. No real prescriptions, no production deployment and no clinical validation.

- A patient can add up to ten distinct fictional medication records. The register shows only readable names and shows the label time only when every field passes the existing review and 85% threshold. These are on-demand check-ins, not scheduled background notifications.
- Every medication owns a label revision, event history and idempotency namespace. The UI explicitly selects and visually identifies the item being reviewed or reported. Medication changes and reset affect only the selected item. Explicit identification and revision are required for multi-item mutations; single-item legacy API calls continue working.
- Family consent remains recipient-bound and shares status, original responses and history per numbered medication, not medication name, quantity, time, label draft, condition note or patient email. Original free-text responses can contain whatever a patient chose to type, so use only fictional non-sensitive text. The Care Card identifies the numbered item and states that ingestion is self-reported.
- One-time atomic migration copies all old labels/event revisions and their IDs into the new tables. The legacy tables are retained as a checkpoint; restart does not duplicate migration. Existing accepted consent remains active with the same status/history scope across the patient's medication records.
- Optional browser speech synthesis reads the currently ready item's label name and question; switching item or navigating cancels it. No microphone, voice recognition, real OCR, clinical confidence model or background alarms have been added. Scores remain explicitly simulated; actual OCR and notifications are separate future milestones.
- No deletion/archive yet; limit is ten items. Data remains local unencrypted SQLite, not appropriate for real health information.

Tests: npm run check, npm test, GitHub Actions Chromium gate (desktop, mobile 320/390, RTL, auth, consent, two medication isolation, previous historical checkpoint). See workflow results for actual execution.

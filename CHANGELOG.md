# Changelog

## 1.1.0 (2026-12-01)

- **Participant code for withdrawal:** the thank-you page shows each participant their code (`session_id`), so they can ask for their answers to be removed.
- **Questions after the test:** an optional questionnaire once the listening is finished. Answers are saved as `q_post_…`.
- **Duration estimate:** the builder estimates how long the test takes, and can copy the estimate into "How long it takes".
- **Check the published site:** the builder confirms the site has the latest `config.json` and every audio file the test uses.
- **Safer Google Sheet script:** `Code.gs` checks everything it receives (format, size, column names) and can be locked to one Test ID.
  Existing Sheets keep working; paste in the new script and deploy a new version to get the checks.

## 1.0.0 (2026-12-01)

- First release: MUSHRA, A/B, ABX and AXB tests; the Test builder; Google Sheet results; the analysis page.

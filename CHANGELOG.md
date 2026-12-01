# Changelog

## 1.2.0 (2026-12-01)

- **Read results straight from the Google Sheet** on the analysis page, protected by a password (`READ_KEY`) that only the researcher knows.
  The page fills in the web-app URL from the test's settings, can remember the connection, and has a Refresh button.
- **Participants tab** (or its CSV) is merged in, so answers to the questions after the test can be used too.
- **Compare groups** by any question: plots and tables split by the answers, with Kruskal-Wallis tests (Holm-corrected) for MUSHRA.
- **Listener checks** for MUSHRA: hidden reference and low anchor ratings, agreement with the other listeners (Spearman), and a check for
  effects of on-screen position.
- **ABX / AXB:** exact (Clopper-Pearson) 95% confidence intervals.
- **Report text** for every part, ready to copy and edit.
- **R script download:** a zip with the data and a base-R script that repeats the analysis.
- Sheet script: `READ_KEY` and a `read` request. Paste in the new `Code.gs` and deploy a new version to use it.

## 1.1.0 (2026-12-01)

- **Participant code for withdrawal:** the thank-you page shows each participant their code (`session_id`), so they can ask for their answers to be removed.
- **Questions after the test:** an optional questionnaire once the listening is finished. Answers are saved as `q_post_…`.
- **Duration estimate:** the builder estimates how long the test takes, and can copy the estimate into "How long it takes".
- **Check the published site:** the builder confirms the site has the latest `config.json` and every audio file the test uses.
- **Safer Google Sheet script:** `Code.gs` checks everything it receives (format, size, column names) and can be locked to one Test ID.
  Existing Sheets keep working; paste in the new script and deploy a new version to get the checks.

## 1.0.0 (2026-12-01)

- First release: MUSHRA, A/B, ABX and AXB tests; the Test builder; Google Sheet results; the analysis page.

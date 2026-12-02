# Changelog

## 1.5.1 (2026-12-02)

- **Questionnaire fix:** the round buttons and tick boxes now sit beside their answers, not on a line of their own.

## 1.5.0 (2026-12-01)

- **A ready-made results Sheet:** make a copy, deploy, done. No code to paste.
- **ListenLab menu in the Sheet:** set the analysis password, or lock the Sheet to one test, from a menu. Settings work straight away,
  with no new deployment. The old `READ_KEY` / `TEST_ID` lines still work.
- **Prepare my audio** in the builder: one sample rate, the same length within each trial, optional loudness matching (BS.1770), 16 or
  24-bit WAV, as a zip ready to upload. Renamed files are followed in the test.
- **Progress page** (`progress.html`): started, finished, taking it now, stopped early and where, typical time, test groups, and the last
  14 days, read live from the Sheet with the analysis password.
- **How many participants do I need?** in the builder, for ABX/AXB, A/B, MUSHRA and MOS (exact binomial and paired t power, checked against R).
- **A new look:** a studio-style player with an LCD readout and status LEDs, fader-style sliders, and a deep teal accent. Light mode only.
  Contrast, focus outlines and screen-reader labels are unchanged or improved, and no state is shown by colour alone.

## 1.4.0 (2026-12-01)

- **Loop with the keyboard:** **Loop from here** and **Loop to here** buttons, or the `[` and `]` keys. Loops are read out by screen readers.
- **Balanced order of the parts:** a Latin square, so each part comes first equally often and follows every other part equally often.
  "Order of the parts" replaces the random-order tick box (old tests keep working).
- **Test groups** for between-subjects designs: each participant does only their group's parts. Groups and balanced orders are shared out
  in turn using a participant count from the Sheet (new `assign` request in `Code.gs`), or at random without one.
- **Attention checks:** mark any A/B, ABX, AXB or MOS trial as a check with its right answer. Results get `attention_check` and `attention_pass`.
- **Data quality in the analysis:** attention-check trials are always left out; people who failed one are left out by default; people who
  rushed are listed and can be left out. **Test group** is available for comparing groups.
- **Sheet connections give up after 30 seconds** and list the usual causes, in the builder and on the analysis page.

## 1.3.0 (2026-12-01)

- **New test type: MOS** (ITU-T P.800 Absolute Category Rating). Rate one clip at a time from Bad to Excellent. Analysis gives mean opinion
  scores with 95% CIs, Friedman and Wilcoxon tests on each listener's mean score, group comparisons, a per-clip table, report text and R code.
  The demo test has a short MOS part.
- **Starter templates** in the builder: Compare quality (MUSHRA), Can people hear a difference? (ABX), Which do people prefer? (A/B),
  Rate speech or audio quality (MOS).
- **Fill in from file names:** `piano_ref.wav`, `piano_codecA.wav`… make every trial of a part at once. **Make ITU anchors for every trial** for MUSHRA.
  Generated anchors are now named after the clip (`piano_anchor-3k5.wav`, `piano_anchor-7k.wav`).
- **End-of-test link** for Prolific, SONA and similar, with `{pid}` and `{code}`, and an optional second link for people the headphone check stops.
- **Automated checks** on every commit (GitLab CI) and in the browser (`tests/index.html`): statistics against SciPy and R, code syntax,
  `config.json` and its audio files, and the Google Sheet script. The statistics now live in `stats.js`.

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

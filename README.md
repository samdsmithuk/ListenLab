# ListenLab: MUSHRA, A/B, ABX and AXB listening tests in the browser

A ready-made online listening test for audio research, teaching and student projects. It runs from your own free website on GitLab or GitHub, and results go to your own Google Sheet.
You don't need to install anything, write code or run a server. Everything is done in the browser.

Free to use under the [MIT licence](LICENSE). If you use it in your work, please [cite it](#how-to-cite).

- **The test** (`index.html`): what participants see. It has an information and consent page, a short questionnaire, a volume setting page,
  an optional headphone check, then your listening parts and a thank-you page. Switching between versions is seamless and stays in sync,
  so participants always compare the same moment. Progress is saved as they go, so a closed tab can carry on where it left off.
- **The Test builder** (`builder.html`): set up your test with forms, not code. Start from a template, and let it make the trials from your
  file names. It checks your audio files (length, sample rate, peak level,
  loudness), can make the ITU low-pass anchors for you, can match loudness, previews the whole test with the files on your computer, and tests
  the connection to your Sheet.
- **The analysis page** (`analysis.html`): drop in your results and get plots, tables and statistics for every part of the test.

Supported test types:

| Type | The question | Good for |
|---|---|---|
| **MUSHRA** (ITU-R BS.1534-3) | Rate each version against the reference, 0–100 | Comparing the quality of several versions: codecs, processing, rendering methods |
| **A/B** | Which do you prefer? | Preference between two versions |
| **ABX** | A and B differ: is X the same as A or B? | Can people hear a difference at all? |
| **AXB** | Hear A, X, B in turn: does X match A or B? | Like ABX, with a fixed listening order |
| **MOS** (ITU-T P.800, ACR) | Rate one clip at a time from Bad (1) to Excellent (5) | Speech, TTS, telephony and codec quality; large numbers of clips |

---

## Read this first: public audio and ethics

> **Everything in your GitLab or GitHub project is public, including your audio files.** Anyone with the link can download them.
> Only use audio you have the right to share: your own recordings, synthesised sounds, or material with a licence that allows it
> (for example Creative Commons, and check its terms). **Do not use full commercial tracks.** Short excerpts of commercial music may still
> need permission, so check the licence or ask the rights holder if you're unsure.

> **Ethics.** Research with people usually needs ethical approval. If your study does, get it **before** you send the test to anyone
> (piloting with friends counts too). Your information and consent page must match what was approved: who you are, what participants will do, what data you keep and where
> (your Google Sheet), how long you keep it, and that they can stop at any time. Don't collect anything that identifies people, such as names
> or email addresses, unless your approval covers it. The test doesn't record names, emails or IP addresses.
>
> **Withdrawal.** At the end, each participant is shown a short **participant code** (their `session_id`) and asked to quote it
> if they later want their answers removed. To remove someone, delete the rows with that `session_id` from both tabs of your Sheet
> (and any CSV file they emailed you). Mention this in your information text.

---

## Step 1: Make your own copy

These steps use **GitLab**. If you'd rather use **GitHub**, follow [Using GitHub instead](#using-github-instead) for this step, then carry on from step 2.

1. **Sign in** to [gitlab.com](https://gitlab.com). A free account is fine.
2. **Fork this project:** click **Fork** (top right). Type a name for your test (it becomes part of the web address), keep it **Public**,
   and click **Fork project**.
3. **Build the site:** in your copy, go to **Build → Pipelines** and click **New pipeline**. On the next page, click **New pipeline** again.
   Wait until it says **Passed** (about a minute).
   - Asked to verify your account? Do it (it's free), then try again.
   - No **New pipeline** button? Go to **Settings → General → Visibility, project features, permissions**, turn on **CI/CD**, and click **Save changes**.
4. **Get a short web address:** go to **Deploy → Pages**, open the **Domains & settings** tab, untick **Use unique domain**, and click **Save changes**.
5. **Make it public:** go to **Settings → General → Visibility, project features, permissions**. Check that **Pages** says **Everyone**
   (change it and click **Save changes** if not).
6. **Open your test** at **`https://<your-username>.gitlab.io/<project-name>/`**. You should see the demo test.
   The Test builder is the same address with `builder.html` on the end.

Every time you commit a change, the site rebuilds itself within a minute or two.

### Using GitHub instead

You can run the test from GitHub rather than GitLab. Everything else (the builder, the Google Sheet, the analysis) works the same way.

1. Sign in to [github.com](https://github.com) (a free account is fine).
2. Click **+** (top right) → **Import repository**. For the URL of the old repository, paste `https://gitlab.com/SamDSmithUK/ListenLab.git`.
   Choose a name, e.g. `codec-listening-test`, set it to **Public**, and click **Begin import**. It takes a minute or two.
3. In your new repository, go to **Settings → Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**,
   choose **main** and **/ (root)**, and click **Save**.
4. After a minute or two, reload the page. Your site's address appears at the top: **`https://<your-username>.github.io/<repository-name>/`**.
   Open it to see the demo test, and add `builder.html` to the end for the Test builder.

The rest of this guide describes the GitLab screens. On GitHub, use these instead:

| On GitLab | On GitHub |
|---|---|
| Open the `audio` folder → **+** → **Upload file** | Open the `audio` folder → **Add file** → **Upload files**, then **Commit changes**. Each file must be under 25 MB in the browser |
| Open `config.json` → **Edit** → **Edit single file** → **Commit changes** | Open `config.json` → the pencil icon (**Edit this file**) → paste → **Commit changes** |
| **Build → Pipelines** | The **Actions** tab (the site rebuilds automatically after each commit) |
| `https://<username>.gitlab.io/<project>/` | `https://<username>.github.io/<repository>/` |

GitHub can't pull template updates into an imported copy. To get a newer version of the template later, import it again.

## Step 2: Upload your audio

1. In your project, open the **`audio`** folder. Click **+** (next to the folder name) → **Upload file**, choose your files, and click **Upload file**.
   You can upload several at once.
2. You can delete the `demo_*.wav` files once your own test is set up.

Tips for the files:

- **WAV, 16 or 24-bit** works in every browser. FLAC works in most browsers. Avoid MP3, AAC and Ogg for the *stimuli*: their encoder delay and
  padding break the sample-locked switching. If you're testing codecs, decode the coded files back to WAV and line them up with the reference.
- Use **one sample rate** for everything (48 kHz is a good choice), and make every version of a clip **the same length**.
- Keep excerpts short: **5–15 s** is typical for MUSHRA. Participants can loop any part.
- Leave some headroom: peaks at about −1 dBFS or lower.
- Use file names without spaces, e.g. `piano_ref.wav`, `piano_codecA_64k.wav`. File names are case-sensitive on the web.

## Step 3: Build your test

1. Open **`https://<your-username>.gitlab.io/<project-name>/builder.html`**.
2. **Start from a template** (at the top of the builder): *Compare quality* (MUSHRA), *Can people hear a difference?* (ABX),
   *Which do people prefer?* (A/B) or *Rate speech or audio quality* (MOS). It fills in sensible settings, instructions and questions.
3. Drag the same audio files onto **1. Audio files**. The builder checks them and warns you about anything odd (different lengths or sample rates,
   clipping). Nothing is uploaded: this is only for checking and the preview.
4. Fill in steps 2–5: your details, the consent text (match your approved information sheet), the questions before the test (and, if you like,
   after it), and one or more listening parts. Under your details, the builder estimates how long the test takes: **Use this** copies it into
   "How long it takes". Pilot the test to check the estimate.
   - **MUSHRA:** one trial per reference clip. Tick the versions to rate. A hidden reference is added automatically. **Make ITU anchors** creates the
     3.5 kHz (low) and 7 kHz (mid) low-pass anchors from your reference. Download them with **Download the generated files** and upload them to `audio` too.
   - **A/B, ABX, AXB:** one trial per pair of files. Set **Repeats**. The test balances which version appears as A, and what X is, for you.
   - **MOS:** one row per clip, each with a *condition* (clips with the same condition are averaged together). Include a reference and a clearly
     degraded condition, so listeners use the whole scale.
   - **Fill in from file names** makes all the trials of a part at once. Name your files `<clip>_<version>.wav` and call each clip's reference
     `ref`, e.g. `piano_ref.wav`, `piano_codecA.wav`, `piano_codecB.wav`, `drums_ref.wav`, `drums_codecA.wav`… For MUSHRA, **Make ITU anchors for
     every trial** then adds the low and mid anchors to each one.
5. Press **Preview the test** and take it from start to finish. The preview uses the files on your computer and sends nothing.
6. Press **Copy config.json**. In your GitLab project, open **`config.json`** → **Edit** → **Edit single file**, select everything, paste,
   and click **Commit changes**.
7. Wait for the site to rebuild (about a minute), open the builder **from your test's web address**, and press **Check the published site**
   (in step 6 of the builder). It confirms the site has your latest `config.json` and that every audio file the test needs is there.

Your work in the builder is saved in your browser, so you can come back to it later. **Load this project's config.json** reloads what is in GitLab.

## Step 4: Connect a Google Sheet

This is where your results will go. It takes about five minutes, once.

1. **Make a Sheet:** go to [sheets.google.com](https://sheets.google.com) and click **Blank spreadsheet**. Name it, e.g. "Listening test results".
2. **Open the script editor:** in the Sheet, click **Extensions → Apps Script**.
3. **Name the script:** click **Untitled project** (top left), type `ListenLab results`, and click **Rename**.
4. **Paste the script:** delete everything in the editor, paste in the whole of [`apps-script/Code.gs`](apps-script/Code.gs) from this project,
   and click **Save** (the disk icon).
5. **Deploy it:** click **Deploy → New deployment**. Click the cog next to **Select type** and choose **Web app**. Set **Execute as** to **Me**
   and **Who has access** to **Anyone**, then click **Deploy**.
6. **Give permission:** click **Authorise access** and choose your Google account.
   - Google then says **"Google hasn't verified this app"**. This is normal for a script you added yourself: the developer it names is you.
   - Click **Advanced**, then **Go to ListenLab results (unsafe)**, then **Allow**.
   - The script can only see and edit this one Sheet.
7. **Copy the address:** copy the **Web app URL**. It ends in `/exec`.
8. **Connect it:** in the Test builder, paste it into **5. Where the results go** and press **Test the connection**. You should see
   "Connected to your Sheet". Then copy `config.json` into GitLab again (step 3.6).

**Optional, but a good idea:** lock the Sheet to your test. In the **YOUR SETTINGS** box at the top of the script, change `var TEST_ID = '';` to your Test ID from
step 2 of the builder, e.g. `var TEST_ID = 'my-listening-test';`, then deploy a new version (see the notes below). The Sheet then rejects
results from any other test, so a second test can't write into it by mistake. (A second line, `READ_KEY`, is for reading your
results on the analysis page: see step 6.)

The web-app URL is visible to anyone who looks inside your public test, so the script also checks everything it receives. It only accepts
data that looks like results from a listening test, with limits on size, and it never runs or stores spreadsheet formulas. That stops stray
and junk data. It can't stop someone who deliberately sends fake but well-formed results, so check your data before you analyse it.

When people take the test, two tabs appear in your Sheet:

- **Results:** one row per rating or answer, sent after each part of the test.
- **Participants:** one row per person, with their questionnaire answers (including any questions after the test), headphone check
  result and whether they finished.

Notes:

- If your organisation's Google account won't let you choose **Anyone**, use a personal Gmail account instead. If your study has ethical approval,
  check that this matches what you said about where the data is stored.
- If you edit the script later, use **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy**. That keeps the same URL.
- **Set up before version 1.1?** Paste in the latest `Code.gs` and deploy a new version to get the extra checks. **Test the connection**
  in the builder tells you if your Sheet has an older copy.
- Participants can also download their answers at the end, as a back-up. If saving fails, they're asked to email the file to you.

## Step 5: Try it, then share it

1. Take your own test from your site, from start to finish, and check that rows arrive in the Sheet.
2. Pilot it with two or three people (if your ethics approval allows this). Ask how long it took and whether anything was unclear.
3. **Delete the pilot rows from both tabs of the Sheet** before the real participants start (keep the header row).
4. Share the link: `https://<your-username>.gitlab.io/<project-name>/`.
   If you give people ID codes, add `?pid=CODE` to the link and it is saved with their answers.

### Recruiting through Prolific, SONA or another site

In the builder, under **5. Where the results go → At the end of the test**, paste the site's completion link. Participants are sent there
(after a 5-second countdown, with a **Continue** button) once their answers are saved. In the link, `{pid}` is replaced by the participant's
ID and `{code}` by their participant code.

- **Prolific:** use your test's address as the study URL, and choose to record Prolific IDs with URL parameters. The test picks up
  `PROLIFIC_PID` by itself. Paste Prolific's completion URL (`https://app.prolific.com/submissions/complete?cc=…`) as the link.
- **SONA:** use `https://<your-username>.gitlab.io/<project-name>/?pid=%SURVEY_CODE%` as the study URL, and SONA's completion URL with
  `survey_code={pid}` at the end as the link.
- If you use the headphone check to stop people who fail it, you can give a second link for them (Prolific has a separate "screened out" code).

Don't change your test once real participants have started. If you must, give it a new **Test ID** in the builder so the two versions can be told apart.

## Step 6: Analyse your results

Open **`analysis.html`** on your site (or press **Try it with the example data** first, to see what you'll get).

**The quick way: read straight from your Sheet.** This needs a password, which keeps your participants' data private (your Sheet's
web address is visible inside the public test, so without a password anyone could read the results). Setting it up takes two minutes, once:

1. **Choose a password:** on the analysis page, open **First time? Set up the password**. Type a password (letters and numbers),
   or press **Make a password**. The page shows the exact line to copy, e.g. `var READ_KEY = 'tR7qW2mKx9';`.
2. **Put it in your Sheet's script:** in your Sheet, click **Extensions → Apps Script**. In the **YOUR SETTINGS** box at the top,
   replace the line `var READ_KEY = '';` with the line you copied, and click **Save**. (Can't see it? Press **Ctrl+F**, or **Cmd+F** on a Mac,
   and type `READ_KEY`.)
3. **Deploy a new version:** saving on its own isn't enough. Click **Deploy → Manage deployments**, then the pencil (**Edit**),
   set **Version** to **New version**, and click **Deploy**. The URL stays the same.
4. **Load your results:** back on the analysis page, the web-app URL is usually filled in already. Press **Load my results**, and tick
   **Remember on this computer** (on your own computer only). After that, **Refresh** brings in new results whenever you like.

If you press **Load my results** before doing steps 2 and 3, the page tells you and shows the line to copy.

Never put the password in the Test builder or `config.json`, because those are public.

**Or use CSV files.** In the Sheet, open the **Results** tab and choose **File → Download → Comma-separated values (.csv)**, then drop the file
onto the analysis page. Add the **Participants** tab the same way if you want to compare groups using the questions after the test. You can also
add CSV files that participants emailed you. Rows that appear more than once are only counted once.

You'll get:

- **MUSHRA:** box plots, means with 95% confidence intervals, a Friedman test, and Wilcoxon signed-rank tests between every pair of conditions
  (Holm-corrected). The ITU-R BS.1534-3 post-screening is on by default: it leaves out listeners who rated the hidden reference below 90 in more
  than 15% of trials.
- **A/B:** how many people preferred each version, with a binomial test.
- **ABX / AXB:** % correct for each participant and pooled, with exact 95% confidence intervals and binomial tests against guessing.
- **Compare groups:** choose a question (e.g. listening experience) and every plot and table is split by the answers, with Kruskal-Wallis tests
  for MUSHRA.
- **Listener checks (MUSHRA):** how each listener rated the hidden reference and low anchor, how well they agree with everyone else, and whether
  ratings depended on which numbered button a version was on.
- **Report text:** a paragraph for each part with the key numbers in a standard form, ready to copy into your results section and edit.
  It ends with a citation for ListenLab.
- **An R script:** **Download an R script and the data** gives you a zip with your data and a script that repeats the analysis using only base R,
  so you, a colleague or a reviewer can check it and build on it.
- Options to leave out practice parts, people who failed the headphone check, and people who didn't finish, plus downloads of each plot
  (SVG for papers and reports, or PNG) and of tidy data and summary tables (CSV).

Always read the report text through, and confirm your key results with the R script or your own analysis before you publish or submit.
To use MATLAB instead, load the tidy data, for example:

```matlab
T = readtable('mushra_codec_tidy.csv');
groupsummary(T, 'condition_label', {'mean', 'std'}, 'rating')
```

---

## Automated checks

Every time you commit a change, GitLab runs a set of checks before it publishes your site:

- your `config.json` is valid, and every audio file it uses is in the `audio` folder, with exactly the same name (capital letters matter on the web);
- the Google Sheet script saves, rejects and reads data as it should;
- the statistics on the analysis page still give the same answers as SciPy and R;
- the code has no syntax errors.

If a check fails, the pipeline shows an orange **!**, but your site is still published. To see what failed, open **Build → Pipelines → check**,
or open `tests/index.html` on your site, which runs the same checks in your browser.

## Good practice

- **MUSHRA (ITU-R BS.1534-3):** include the hidden reference and at least the low anchor (3.5 kHz low-pass). Keep to 12 or fewer versions per
  trial, and to excerpts that show the differences you care about. About 20 experienced listeners is typical. Add a short practice part
  with one easy trial so people learn the interface. Tick **This is a practice part** and it is left out of the analysis.
- **Loudness:** listeners prefer louder versions. Unless loudness is what you're testing, tick **Match loudness within each trial**.
  The builder measures each file (ITU-R BS.1770 loudness) and applies a gain at playback.
- **ABX / AXB:** with 10 repeats a listener needs 9 or more correct for p < 0.05. Use more repeats if the differences are small.
- **MOS (ITU-T P.800):** keep clips short (often 4–10 s), include a reference and at least one clearly degraded condition, and present the clips
  in a random order (the default). P.800 plays each clip once; most online tests allow replays, and the builder lets you choose.
- **Headphones:** the headphone check (Woods et al., 2017) catches most people listening on loudspeakers. Decide in advance (and say in your
  report) whether you'll exclude those who fail it.
- **Level:** browsers can't calibrate playback level. Use the volume setting page, and tell participants not to change the volume during the test.
  Mention this limitation in your method section.

## The results columns

| Column | Meaning |
|---|---|
| `session_id` | A random ID for each participant (one per sitting) |
| `participant_id` | The ID they typed, or `?pid=` from the link |
| `block_id`, `block_type`, `block_title` | Which part of the test (`mushra`, `ab`, `abx`, `axb`) |
| `trial_id`, `trial_title`, `presentation`, `repeat` | Which trial, its position in the order they heard, and which repeat |
| `condition_id`, `condition_label`, `role`, `rating` | MUSHRA: the version, its role (`condition`, `hidden_reference`, `anchor_low`, `anchor_mid`) and the 0–100 rating. MOS: the condition and the 1–5 rating |
| `rating_label` | MOS: the words for the rating, e.g. `Good` |
| `position` | MUSHRA: which numbered button the version had on screen |
| `plays`, `listen_s`, `reference_plays` | How often each version was selected, and for how long |
| `a_id`, `b_id`, `a_label`, `b_label` | A/B, ABX, AXB: the two versions in the pair |
| `choice`, `choice_label` | A/B: `a`, `b` or `none` (no preference). `shown_as_a` says which one was on the A button |
| `x_is`, `answer`, `correct` | ABX/AXB: which version X really was, the answer, and 1 if correct |
| `trial_s`, `comment` | Time spent on the trial, and any comment |
| `headphone_pass`, `practice` | 1/0 flags used by the analysis |
| `q_…` | The participant's answers to the questions before the test (one column per question) |
| `q_post_…` | Answers to the questions after the test. These are in the **Participants** tab, and in CSV files that participants download |

## Troubleshooting

| Problem | What to do |
|---|---|
| The site shows a 404 page | GitLab: check the pipeline passed (**Build → Pipelines**), and that Pages is set to **Everyone** (step 1.5). GitHub: check **Settings → Pages** is set to deploy from `main`, and wait a few minutes after the first commit. |
| The site asks people to sign in to GitLab | **Settings → General → Visibility → Pages: Everyone**. |
| "This test isn't set up correctly" | `config.json` has a mistake. Make it again in the builder and paste the whole thing in. |
| "The audio could not be loaded … 404" | The file isn't in `audio/`, or the name doesn't match exactly (it's case-sensitive). |
| The pipeline shows an orange "!" | One of the automated checks failed, but your site was still published. Open the **check** job to see which, or open `tests/index.html` on your site. A missing audio file is the usual cause. |
| My changes don't show up | Wait for the pipeline to finish, then reload the page with **Ctrl+F5** (or **Cmd+Shift+R** on a Mac). |
| No rows in the Sheet | Press **Test the connection** in the builder. Check **Who has access: Anyone**. If you changed the script, deploy a new version (step 4). |
| No sound on an iPhone | The test switches iOS out of silent mode. If there's still no sound, open the link in Safari rather than in an app's built-in browser. |

## Files

```
index.html, test.js, style.css, ios-audio.js   the test participants take
config.json                                    your test's settings (make it with the builder)
audio/                                         your audio files (the demo files can be deleted)
builder.html, builder.js, builder.css          the Test builder
analysis.html, analysis.js, stats.js          the analysis page (stats.js holds the statistics)
tests/                                         the automated checks: open tests/index.html on your site to run them
apps-script/Code.gs                            paste into Google Apps Script (step 4)
examples/example-results.csv                   made-up results for trying the analysis
tools/                                         Python scripts that made the demo audio and example results (not needed)
LICENSE, CITATION.cff                          the MIT licence, and how to cite this tool
CHANGELOG.md                                   what changed in each version
.gitlab-ci.yml                                 publishes the site with GitLab Pages (don't change; GitHub ignores it)
.nojekyll                                      tells GitHub Pages to serve the files as they are (don't delete)
```

## How to cite

This tool is free to use. If you use it for a project, dissertation, paper or report, please cite it, for example in your method section
("The listening test was run online using ListenLab (Smith, 2026)").

**APA (7th edition):**

> Smith, S. (2026). *ListenLab: A free browser toolkit for MUSHRA, A/B, ABX and AXB listening tests* (Version 1.3.0) [Computer software]. Department of Computer Science, Birmingham City University. https://gitlab.com/SamDSmithUK/ListenLab

**BibTeX:**

```bibtex
@software{smith2026listenlab,
  author    = {Smith, Samuel},
  title     = {{ListenLab}: A free browser toolkit for {MUSHRA}, {A/B}, {ABX} and {AXB} listening tests},
  year      = {2026},
  version   = {1.3.0},
  publisher = {Department of Computer Science, Birmingham City University},
  url       = {https://gitlab.com/SamDSmithUK/ListenLab}
}
```

The same details are in [`CITATION.cff`](CITATION.cff), which reference managers can read. If you used a newer version, cite that version number.
Please also cite the standards and methods you used, such as ITU-R BS.1534-3 for MUSHRA and Woods et al. (2017) for the headphone check (see below).

## Licence

MIT licence: you can use, copy, change and share this tool for free, including for commercial work, as long as you keep the copyright notice
in [`LICENSE`](LICENSE) in any copy of the code. It comes with no warranty. © 2026 Dr Samuel Smith, Department of Computer Science, Birmingham City University.

## References

- ITU-R BS.1534-3 (2015). *Method for the subjective assessment of intermediate quality level of audio systems.*
- ITU-R BS.1770-4 (2015). *Algorithms to measure audio programme loudness and true-peak audio level.*
- Woods, K. J. P., Siegel, M. H., Traer, J., & McDermott, J. H. (2017). Headphone screening to facilitate web-based auditory experiments.
  *Attention, Perception, & Psychophysics, 79*(7), 2064–2072.

---

*Setting this up for a class or a research group?* Forks keep a link to this project. If the template is updated, anyone with a fork can click
**Update fork** on their project page, as long as they haven't edited the same files. Most people only edit `config.json` and the `audio` folder,
so updates normally apply cleanly. To make step 4 shorter, you can set up one Google Sheet with the script already pasted in, and share a link
ending in `/copy` (e.g. `https://docs.google.com/spreadsheets/d/<id>/copy`). Each person then only has to do the Deploy part.

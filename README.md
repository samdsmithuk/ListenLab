<img src="logo.png" alt="ListenLab logo: three faders on a studio panel" width="96">

# ListenLab: listening tests in the browser

ListenLab is a ready-made online listening test for audio research, teaching and student projects.
It runs on your own free website, and the results go to your own Google Sheet.
You don't need to install anything, write code or run a server.

Free to use under the [MIT licence](LICENSE). If you use it in your work, please [cite it](#how-to-cite).

| Test type | Participants… | Good for |
|---|---|---|
| **MUSHRA** (ITU-R BS.1534-3) | rate several versions against a reference, 0–100 | comparing quality: codecs, processing, rendering |
| **A/B** | choose the version they prefer | preferences |
| **ABX** | say whether X is the same as A or B | can people hear a difference at all? |
| **AXB** | hear A, X, B in turn, and say which X matches | like ABX, with a fixed order |
| **MOS** (ITU-T P.800) | rate one clip at a time, from Bad to Excellent | speech, TTS and codec quality |

You get four web pages: **the test** your participants take, the **Test builder** where you set it up with forms,
a **progress** page to watch it while you recruit, and an **analysis** page with plots, statistics and report text.

---

## Before you start

- **Everything in your project is public, including the audio.** Only use audio you have the right to share: your own recordings, synthesised
  sounds, or material with a licence that allows it. **Don't use full commercial tracks.** If you're unsure about an excerpt, check its licence.
- **The results are private.** Answers go to your own Google Sheet, which only you can open unless you share it. The progress and analysis
  pages need your analysis password to read it.
- **Ethics:** research with people usually needs ethical approval. If yours does, get it **before** you send the test to anyone, including
  friends for a pilot. Your consent page must match what was approved.
- The test doesn't record names, emails or IP addresses. Each participant gets a **participant code** at the end, which they can quote if they
  want their answers removed later (see [Removing a participant](#removing-a-participant)).

---

## Setting up: six steps

| Step | Time |
|---|---|
| 1. Make your own copy | 5 minutes |
| 2. Connect a Google Sheet | 3 minutes |
| 3. Upload your audio | 5 minutes |
| 4. Build your test | 15–30 minutes |
| 5. Try it, then share it | 10 minutes |
| 6. See your results | whenever you like |

## Step 1: Make your own copy

This uses **GitLab**. To use **GitHub** instead, follow [Using GitHub](#using-github) for this step, then carry on from step 2.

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

From now on, every change you commit rebuilds the site by itself, in a minute or two.

## Step 2: Connect a Google Sheet

Your results will go into this Sheet. It comes with everything set up: you don't need to touch any code.

1. **Copy the results Sheet:** sign in to Google, open the [ListenLab results Sheet](https://docs.google.com/spreadsheets/d/1ykxyGb0Q3q83kArDEcVhhVv3weGH1Hc8m0e6LEW-6IQ/copy), and click **Make a copy**.
2. **Open the script:** in your copy, click **Extensions → Apps Script**.
3. **Deploy it:** click **Deploy → New deployment**. Click the cog next to **Select type** and choose **Web app**. Set **Execute as** to **Me**
   and **Who has access** to **Anyone**, then click **Deploy**.
4. **Give permission:** click **Authorise access** and choose your Google account.
   - Google then says **"Google hasn't verified this app"**. This is normal for a script in your own Sheet: the developer it names is you.
   - Click **Advanced**, then **Go to ListenLab results (unsafe)**, then **Allow**.
   - The script can only see and edit this one Sheet.
5. **Copy the Web app URL** (it ends in `/exec`) and keep it handy. You'll paste it into the Test builder in step 4.

If your organisation's Google account won't let you choose **Anyone**, use a personal Gmail account instead.
Prefer to set it up by hand? Make a blank Sheet, open **Extensions → Apps Script**, paste in [`apps-script/Code.gs`](apps-script/Code.gs), save, and carry on from 3.

## Step 3: Upload your audio

1. **Open the audio folder:** in your project on GitLab, click the **`audio`** folder.
2. **Upload:** click **+** (next to the folder name) → **Upload file**, choose your files (several at once is fine), and click **Upload file**.

Use **WAV files**, all at the **same sample rate** (48 kHz is a good choice), with every version of a clip **the same length**.
Name them `<clip>_<version>.wav`, with `ref` for each clip's reference, e.g. `piano_ref.wav`, `piano_codecA.wav`, `drums_ref.wav`,
`drums_codecA.wav`. The builder can then make all your trials for you. More tips: [Preparing your audio](#preparing-your-audio).

Not sure your files match? Add them to the builder first (step 4.3) and use **Prepare my audio**: it fixes sample rates, lengths and
loudness, and gives you a zip of files to upload here.

You can delete the `demo_…` files once your own test is working.

## Step 4: Build your test

1. **Open the builder:** add `builder.html` to your test's address: `https://<your-username>.gitlab.io/<project-name>/builder.html`.
2. **Pick a template** at the top: *Compare quality* (MUSHRA), *Can people hear a difference?* (ABX), *Which do people prefer?* (A/B)
   or *Rate speech or audio quality* (MOS).
3. **Add your audio files:** drag the same files onto **1. Audio files**. The builder checks them and warns you about anything odd.
   Nothing is uploaded. If it finds different sample rates or lengths, open **Prepare my audio** and press **Prepare and download**.
4. **Fill in the details:** your name and email, then the consent text (to match your ethics approval) and the questions.
5. **Make the trials:** in **4. The listening parts**, click **Fill in from file names**. For MUSHRA, then click **Make ITU anchors for every trial**,
   and press **Download the generated files** to get the anchor files. Upload them to the `audio` folder too (step 3).
6. **Connect your Sheet:** in **5. Where the results go**, paste the Web app URL from step 2 and press **Test the connection**.
   You should see "Connected to your Sheet".
7. **Preview:** press **Preview the test** and take it from start to finish.
8. **Copy your settings:** press **Copy config.json**.
9. **Save them to your project:** on GitLab, open **`config.json`** → **Edit** → **Edit single file**. Select everything, paste, and click **Commit changes**.
10. **Check it:** wait a minute, open the builder again from your test's address, and press **Check the published site** (at the bottom).
    It confirms the site has your settings and every audio file it needs.

The builder saves your work in your browser, so you can come back later. Fix anything marked ✗ in **6. Check, preview and publish** before
you preview. More detail on each test type: [Building your test: more detail](#building-your-test-more-detail).

## Step 5: Try it, then share it

1. **Take your test yourself** from start to finish, at your test's address. Check that rows appear in your Sheet.
2. **Pilot it** with two or three people (if your ethics approval allows). Ask how long it took and whether anything was unclear.
3. **Clear out the pilot data:** delete the pilot rows from both tabs of the Sheet (keep the header row).
4. **Share the link:** `https://<your-username>.gitlab.io/<project-name>/`.

Recruiting through Prolific or SONA? See [Recruiting through Prolific or SONA](#recruiting-through-prolific-or-sona).
Once real participants have started, don't change the test.

**Watch how it's going:** add `progress.html` to your test's address. It shows how many people have started and finished, how long it takes,
and where people stop. It uses the same password as the analysis page (step 6).

## Step 6: See your results

1. **Open the analysis page:** add `analysis.html` to your test's address. (Press **Try it with the example data** to see what you'll get.)
2. **Load your results**, either:
   - **straight from your Sheet:** this needs a password, set up once (1 minute): see [Reading results from your Sheet](#reading-results-from-your-sheet); or
   - **from a CSV file:** in the Sheet, open the **Results** tab, choose **File → Download → Comma-separated values (.csv)**, and drop the file onto the page.
3. **Read it through:** for each part you get plots, tables, statistics and a paragraph of report text you can copy and edit.

---

# More help

## Using GitHub

Everything except step 1 works the same way.

1. **Sign in** to [github.com](https://github.com). A free account is fine.
2. **Fork the GitHub copy:** open [github.com/samdsmithuk/ListenLab](https://github.com/samdsmithuk/ListenLab) and click **Fork** (top right).
   Type a name for your test (it becomes part of the web address) and click **Create fork**.
3. **Turn on the website:** in your fork, go to **Settings → Pages**. Set **Source** to **Deploy from a branch**, choose **main** and
   **/ (root)**, and click **Save**.
4. **Open your test:** after a minute or two, reload the page. Your address appears at the top: `https://<your-username>.github.io/<repository-name>/`.

Where this guide says…

| On GitLab | On GitHub |
|---|---|
| open the `audio` folder → **+** → **Upload file** | open the `audio` folder → **Add file** → **Upload files** → **Commit changes** (files under 25 MB) |
| open `config.json` → **Edit** → **Edit single file** → **Commit changes** | open `config.json` → the pencil icon → paste → **Commit changes** |
| **Build → Pipelines** | the **Actions** tab |
| **Update fork** | **Sync fork** → **Update branch** |

The GitHub copy updates by itself from this project. Please report problems on [GitLab](https://gitlab.com/SamDSmithUK/ListenLab/-/issues).

## Preparing your audio

- **Format:** WAV (16 or 24-bit) works in every browser. FLAC works in most. Don't use MP3, AAC or Ogg files as the stimuli: their encoder delay
  breaks the seamless switching. If you're testing codecs, decode the coded files back to WAV and line them up with the reference.
- **Sample rate and length:** use one sample rate for everything, and make every version of a clip the same length.
- **Length:** 5–15 s is typical for MUSHRA, 4–10 s for MOS. Participants can loop any part.
- **Level:** leave some headroom (peaks at about −1 dBFS or lower).
- **Prepare my audio** (in the builder, under **1. Audio files**) does the fiddly part for you: it converts every file to one sample rate,
  makes the versions in each trial the same length (cutting with a short fade, or padding with silence), can match loudness, and saves WAV
  files in a zip. If a file wasn't WAV, the builder also updates the test to use the new name.
- **Names:** no spaces. Names are case-sensitive on the web, so `Piano_Ref.wav` and `piano_ref.wav` are different files.

## Building your test: more detail

- **MUSHRA:** one trial per reference clip. A hidden reference is added automatically. **Make ITU anchors** creates the 3.5 kHz (low) and
  7 kHz (mid) low-pass anchors from the reference.
- **A/B, ABX and AXB:** one trial per pair of files, each played **Repeats** times. The test balances which version is A, and what X is.
- **MOS:** one row per clip, each with a *condition*. Clips with the same condition are averaged together. Include a reference and a clearly
  degraded condition, so listeners use the whole scale.
- **Making trials by hand:** use **+ Add a trial** and choose the files, instead of **Fill in from file names**.
- **Questions after the test:** optional, e.g. how confident people were. Use **+ Add the suggested questions**.
- **How long it takes:** the builder estimates it under your details, and **Use this** copies the estimate in. Pilot the test to check it.
- **Starting again:** **Load this project's config.json** reloads the settings saved on GitLab. **Start a new, empty test** clears the builder.
- **Order of the parts:** under the parts, choose **The order shown**, **A random order**, or **Balanced** (each part comes first equally
  often, a Latin square). Practice parts always come first.
- **Test groups (optional):** only if each person should do just *some* of the parts, e.g. group 1 hears the old version and group 2 the new one.
  1. Press **+ Add a group** (two groups appear).
  2. On each part, set **Who does this part** to **Everyone** or to one group.

  Participants are shared out between the groups in turn. The balanced order and groups use your Google Sheet to count participants.
  Without the Sheet, people get a random group or order. (A Sheet set up before version 1.4 needs the latest `Code.gs`, deployed as a new version.)
- **Attention checks (optional):** tick **Attention check** on an A/B, ABX, AXB or MOS trial with an obvious answer, and say what the right
  answer is. Participants aren't told. The analysis leaves these trials out, and can leave out people who got one wrong.

## Reading results from your Sheet

The analysis and progress pages can read your results straight from the Sheet, always up to date. Your Sheet's web address is visible inside
the public test, so this needs a password that only you know. Set it up once:

1. **Open your results Sheet.**
2. **Use the ListenLab menu:** click **ListenLab** (at the top, next to **Help**) → **Set the analysis password**.
   (No ListenLab menu? Reload the Sheet and wait a few seconds.)
3. **Choose a password:** type one (letters and numbers), or leave the box empty to have one made for you, and click **OK**.
   The Sheet shows your password. It works straight away.
4. **Load your results:** on the analysis page, type the password, press **Load my results**, and tick **Remember on this computer**
   (your own computer only). After that, **Refresh** brings in new results whenever you like.

Never put this password in the Test builder or `config.json`: those are public. A Sheet set up before version 1.5 has no menu: use the
`READ_KEY` line at the top of its script instead (the analysis page shows how), or paste in the latest `Code.gs` and deploy a new version.

## What the analysis gives you

- **MUSHRA:** box plots, means with 95% confidence intervals, a Friedman test, and Wilcoxon tests between every pair of conditions (Holm-corrected).
  ITU-R BS.1534-3 post-screening is on by default: it leaves out listeners who rated the hidden reference below 90 in more than 15% of trials.
- **MOS:** mean opinion scores with 95% confidence intervals, and Friedman and Wilcoxon tests on each listener's mean score.
- **A/B:** how many people preferred each version, with a binomial test.
- **ABX and AXB:** % correct for each participant and overall, with exact confidence intervals and binomial tests against guessing.
- **Compare groups:** split everything by a question, e.g. listening experience, or by **Test group**.
- **Data quality:** lists people who failed an attention check (left out by default) and people who rushed: a typical trial under a third of
  the usual time, or often answering without playing every version. Tick **Leave out participants who rushed** to leave them out too.
- **Listener checks (MUSHRA):** spot listeners who rated very differently from everyone else.
- **Report text:** a paragraph for each part, ready to copy into your results section and edit.
- **An R script:** a zip with your data and a base-R script that repeats the analysis, so you or a reviewer can check it.
- **Downloads:** each plot (SVG or PNG), the tidy data and summary tables (CSV).

You can also load CSV files that participants emailed you, and the **Participants** tab (to compare groups by the questions after the test).
Always read the report text through, and check your key results before you publish or submit.

## Recruiting through Prolific or SONA

**Only needed if you recruit participants through a website like these.** If you share the link yourself (by email, social media or in class),
skip this section.

[Prolific](https://www.prolific.com) is a paid service for finding research participants, and SONA is a system many universities use to give
students course credit for taking part. Both need to know that each person finished your test before they pay them or give them credit.
They do this with a *completion link*: a web address the participant must be sent to at the end. ListenLab sends them there for you.

In the builder, under **5. Where the results go → At the end of the test**, paste the site's completion link. Participants are sent there once
their answers are saved. In the link, `{pid}` becomes the participant's ID and `{code}` their participant code.

- **Prolific:** use your test's address as the study URL, and choose to record Prolific IDs with URL parameters (the test picks up
  `PROLIFIC_PID` by itself). Paste Prolific's completion URL as the link.
- **SONA:** use `https://<your-username>.gitlab.io/<project-name>/?pid=%SURVEY_CODE%` as the study URL, and SONA's completion URL with
  `survey_code={pid}` at the end as the link.
- To give people ID codes yourself, add `?pid=CODE` to the test's address.

## Removing a participant

Find their participant code in the `session_id` column, and delete the rows with that code from both tabs of your Sheet, and from any CSV file
they emailed you. Mention in your information text that people can do this.

## Optional Sheet settings

Both are in the **ListenLab** menu in your Sheet, and work straight away:

- **Set the analysis password:** for reading your results (see [Reading results from your Sheet](#reading-results-from-your-sheet)).
- **Only accept one test:** type your Test ID (step 2 of the builder), so the Sheet only accepts results from that test.

## Good practice

- **MUSHRA:** include the hidden reference and at least the low anchor. Keep to 12 or fewer versions per trial. About 20 experienced listeners
  is typical. Add a short practice part (tick **This is a practice part**) so people learn the interface.
- **Loudness:** people prefer louder versions. Unless loudness is what you're testing, tick **Match loudness** in each part.
- **ABX and AXB:** with 10 repeats, a listener needs 9 or more correct for p < 0.05. Use more repeats for small differences.
- **How many participants?** In the builder, open **How many participants do I need?** under the parts. It gives a rough number for your
  ethics form or project plan (80% power, p < 0.05). Recruit 10–20% more, because some people stop early or are left out.
- **MOS:** keep clips short, include a reference and a clearly degraded condition, and keep the random order.
- **Headphones:** the headphone check (Woods et al., 2017) catches most people listening on loudspeakers. Decide in advance whether you'll
  leave out those who fail it.
- **Volume:** browsers can't calibrate playback level. The volume page asks people to set a comfortable level and leave it. Mention this in
  your method section.

## Accessibility

ListenLab works with screen readers (NVDA, JAWS, VoiceOver) and with the keyboard alone, for both participants and researchers.

- **The test:** each new page is announced. Buttons say what they are and whether a version has been played ("Version 2, played").
  MUSHRA sliders work with the arrow keys (Page Up / Page Down for steps of 10, Home and End for 0 and 100) and announce the rating ("72, Good").
  Messages such as "Still to rate: 3, 5" and "The clip has finished. Now choose a rating" are read out. Keyboard shortcuts are listed on each page.
- **The builder and analysis pages:** every field and button has a clear name, file pickers can be reached with Tab, the checks are read as
  "Problem", "Warning" or "Note", and the plots are described, with all their numbers in the tables below them.
- **Looping:** press **Loop from here** (or `[`) and then **Loop to here** (or `]`) while it plays. The loop is read out, e.g. "Looping 0:02.4 to 0:05.1".
- **Limits:** the plots themselves are visual (their numbers are in the tables).

If you have participants who use a screen reader, try the test with one yourself first (NVDA is free on Windows, and VoiceOver is built into Macs).

## Troubleshooting

| Problem | What to do |
|---|---|
| "There are currently no pipelines" | A new fork doesn't build by itself: see step 1.3. |
| The site shows a 404 page | Check the pipeline passed (**Build → Pipelines**), and that **Pages** is set to **Everyone** (step 1.5). |
| The site asks people to sign in to GitLab | **Settings → General → Visibility → Pages: Everyone**. |
| "This test isn't set up correctly" | `config.json` has a mistake. Copy it from the builder again and paste the whole thing in. |
| "The audio could not be loaded … 404" | The file isn't in the `audio` folder, or the name doesn't match exactly (capital letters matter). |
| The pipeline shows an orange "!" | An automated check failed, but your site was still published. Open the **check** job, or `tests/index.html` on your site, to see why. Usually it's a missing audio file. |
| My changes don't show up | Wait for the pipeline to finish, then reload with **Ctrl+F5** (**Cmd+Shift+R** on a Mac). |
| No rows in the Sheet | Press **Test the connection** in the builder. Check **Who has access** is **Anyone**. If you changed the script, deploy a new version. |
| "No answer after 30 seconds" | The URL must end in `/exec` (copy it from **Deploy → Manage deployments**). **Who has access** must be **Anyone**. An ad blocker or a work or university network may block Google scripts: try another browser, or mobile data. |
| "Your Sheet doesn't have a password yet" | In your Sheet: **ListenLab** menu → **Set the analysis password**. |
| No **ListenLab** menu in the Sheet | Reload the Sheet and wait a few seconds. Sheets made before 1.5 don't have it: see [Reading results from your Sheet](#reading-results-from-your-sheet). |
| No sound on an iPhone | Open the link in Safari rather than in an app's built-in browser. |

## Automated checks

Each time you commit, GitLab checks that `config.json` is valid and every audio file it uses is there (with exactly the same name), that the
Sheet script works, and that the statistics still match SciPy and R. If something fails, the pipeline shows an orange **!**, but your site
is still published. Open `tests/index.html` on your site to run the same checks.

## The results columns

| Column | Meaning |
|---|---|
| `session_id` | the participant code: a random ID for each sitting |
| `participant_id` | the ID they typed, or `?pid=` from the link |
| `block_id`, `block_type`, `block_title` | which part of the test (`mushra`, `ab`, `abx`, `axb`, `acr` for MOS) |
| `trial_id`, `trial_title`, `presentation`, `repeat` | which trial, its place in the order they heard, and which repeat |
| `condition_id`, `condition_label`, `role`, `rating` | MUSHRA: the version, its role (`condition`, `hidden_reference`, `anchor_low`, `anchor_mid`) and the 0–100 rating. MOS: the condition and the 1–5 rating |
| `rating_label` | MOS: the words for the rating, e.g. `Good` |
| `position` | MUSHRA: which numbered button the version was on |
| `plays`, `listen_s`, `reference_plays` | how often each version was played, and for how long |
| `a_id`, `b_id`, `a_label`, `b_label` | A/B, ABX, AXB: the two versions in the pair |
| `choice`, `choice_label`, `shown_as_a` | A/B: `a`, `b` or `none`, and which version was on the A button |
| `x_is`, `answer`, `correct` | ABX, AXB: which version X was, the answer, and 1 if correct |
| `trial_s`, `comment` | time spent on the trial, and any comment |
| `headphone_pass`, `practice` | 1/0 flags the analysis uses |
| `attention_check`, `attention_pass` | 1 on attention-check trials, and 1/0 for right or wrong |
| `group` | the test group, if you used groups (the **Participants** tab also has `part_order`) |
| `q_…` | answers to the questions before the test |
| `q_post_…` | answers to the questions after the test (in the **Participants** tab, and in participants' CSV files) |

The **Participants** tab has one row per person: their answers, headphone check result and whether they finished.

## Files

```
index.html, test.js, style.css, ios-audio.js   the test participants take
config.json                                    your test's settings (made with the builder)
audio/                                         your audio files
builder.html, builder.js, builder.css          the Test builder
analysis.html, analysis.js, stats.js           the analysis page
progress.html, progress.js                     the progress page
apps-script/Code.gs                            the script for your Google Sheet (step 2)
tests/                                         the automated checks (open tests/index.html on your site)
examples/example-results.csv                   made-up results for trying the analysis
tools/                                         Python scripts that made the demo audio and example results
LICENSE, CITATION.cff, CHANGELOG.md            licence, citation details, what changed in each version
logo.png                                       the ListenLab logo (README and browser tab)
.gitlab-ci.yml, .nojekyll                      publish the website (don't change)
```

## Setting this up for a class or a research group

- Forks keep a link to this project. When the template is updated, people can click **Update fork** on their project page
  (on GitHub: **Sync fork**, then **Update branch**). Most people only change `config.json` and the `audio` folder, so updates
  apply cleanly.

## How to cite

If you use ListenLab for a project, dissertation, paper or report, please cite it, for example in your method section:
"The listening test was run online using ListenLab (Smith, 2026)."

**APA (7th edition):**

> Smith, S. (2026). *ListenLab: A free browser toolkit for MUSHRA, A/B, ABX and AXB listening tests* (Version 1.5.1) [Computer software]. Department of Computer Science, Birmingham City University. https://gitlab.com/SamDSmithUK/ListenLab

**BibTeX:**

```bibtex
@software{smith2026listenlab,
  author    = {Smith, Samuel},
  title     = {{ListenLab}: A free browser toolkit for {MUSHRA}, {A/B}, {ABX} and {AXB} listening tests},
  year      = {2026},
  version   = {1.5.1},
  publisher = {Department of Computer Science, Birmingham City University},
  url       = {https://gitlab.com/SamDSmithUK/ListenLab}
}
```

The same details are in [`CITATION.cff`](CITATION.cff). Please also cite the methods you used, e.g. ITU-R BS.1534-3 for MUSHRA and
Woods et al. (2017) for the headphone check.

## Licence

MIT licence: you can use, copy, change and share ListenLab for free, including for commercial work, as long as you keep the copyright notice
in [`LICENSE`](LICENSE) in any copy of the code. It comes with no warranty. © 2026 Dr Samuel Smith, Department of Computer Science,
Birmingham City University.

## References

- ITU-R BS.1534-3 (2015). *Method for the subjective assessment of intermediate quality level of audio systems.*
- ITU-R BS.1770-4 (2015). *Algorithms to measure audio programme loudness and true-peak audio level.*
- ITU-T P.800 (1996). *Methods for subjective determination of transmission quality.*
- Woods, K. J. P., Siegel, M. H., Traer, J., & McDermott, J. H. (2017). Headphone screening to facilitate web-based auditory experiments.
  *Attention, Perception, & Psychophysics, 79*(7), 2064–2072.

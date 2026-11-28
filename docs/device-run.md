# Running the benchmark on the demo phone

For evaluation tasks 4.3, 4.4 and 7.1 (plan 4.4). The phone runs the questions and saves one file; the development
computer scores it. Do the **practice run** early. Do the **final run** once, after the feature-freeze tag.

## 1. Build (on the computer)

For the final run, first check out the freeze tag with nothing uncommitted.

```bash
node app/build.mjs --bench
```

Do not rebuild the content pack between this step and scoring: the file is scored only against the same pack.

## 2. Open the app on the phone

The phone must load the app over HTTPS, or from `localhost`. A plain `http://192.168...` address will not save the app
for offline use. Use one of:

- **A public HTTPS address:** `node app/publish.mjs --bench --push` (see the README), then open the address it prints in
  Chrome on the phone. Publish again without `--bench` afterwards if the public app should not carry the page.
- **A USB cable:** turn on USB debugging on the phone, then run `node app/serve.mjs` on the computer. In Chrome on the
  computer open `chrome://inspect/#devices`, choose **Port forwarding**, map port `4173` to `localhost:4173`, and open
  `http://localhost:4173` on the phone.

Wait for **Ready to use without internet**. If the phone had an earlier version, close every Mesurado tab (and the
installed app), open it again and wait once more.

## 3. Practice run (dev half)

1. Turn on airplane mode, and check that Wi-Fi is off too. If you used a cable, unplug it.
2. Open the same address with `bench.html` on the end, for example `http://localhost:4173/bench.html`.
   If you see the article list instead, the old version is still running: repeat the last paragraph of step 2.
3. Check the commit and pack shown at the top. Type the phone model. Leave the half on **dev**. Tap **Start** and keep
   the screen on. It should take well under 10 minutes.
4. Take a screenshot that shows the result **and the airplane icon** in the status bar.
5. Tap **Download the results file**. The browser also keeps a copy on the page until the next run.

## 4. Final run (test half, once)

As in step 3, but choose **test** and tick **This is the one final run**. The page refuses to start if the network is on,
if the build has uncommitted changes, or if Ask's settings were not tuned on the dev half of this pack and question set.

Do not change Ask, its settings, the questions or the pack after seeing the result.

## 5. Score and commit (on the computer)

Turn airplane mode off, copy the file to the computer, then run:

```bash
npm run eval --prefix app -- --device ~/Downloads/NAME-OF-THE-FILE.json
```

This writes `eval/results/<date>-<pack>-<phone>-<half>.json` and `.md`. Put the screenshot next to them and commit all
three, whatever the numbers are (evaluation R7.3).

## What the offline proof means

The report says **PASS** only if the phone's browser reported no network and a test request failed, both before and
after; the app's service worker logged those two test requests and nothing else; and every step of the demo flow passed.
It does not see requests the browser makes on its own, such as checking for a new version of the app. With the network
on, the report says **NOT TESTED**.

Times on the phone are from question to computed answer, not to the answer drawn on the screen.

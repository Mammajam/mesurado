# Demo video script

For plan task 5.5. Target length **2:35**; the limit is under 3 minutes. Public on YouTube. The app shots and questions
were checked on the public address on 2026-11-30 in a desktop browser at phone size, **not on a phone**. Rehearse on the
phone first and drop any line that is not true there.

## Before recording

1. On the Android phone, open <https://mesurado-beta.vercel.app/> in Chrome. Wait for **Ready to use without internet**.
2. Turn on airplane mode; check Wi-Fi is off. Close the tab, open the address again and rehearse every step below.
3. Turn on Do Not Disturb. Clear notifications and other tabs. In Ask, tap **Clear my questions**.
4. Test **Read aloud** in airplane mode. If no voice plays, cut scene 5.
5. On the computer, open the project in Kiro with the 2026-11-30 chat session visible.
6. No music. Do not show other companies' logos, other apps or your home screen. Show no email address, user ID or
   account page.

## Script

Record the phone with its screen recorder, scenes 1 to 6 **in one continuous take**. Add the voice afterwards.

| Time | Screen | Say |
|---|---|---|
| **1.** 0:00–0:15 | Pull down quick settings to show airplane mode on, Wi-Fi off. Close it. | "Many students in Liberia study with internet that is costly or unreliable. This phone is in airplane mode. Everything you will see runs without a network." |
| **2.** 0:15–0:35 | Open Mesurado. Scroll the article list. Open **Cape Mesurado**; scroll to the source and license. | "This is Mesurado, named after Cape Mesurado. It brings back the offline encyclopedia: 87 openly licensed articles on history and geography, saved on the phone. Every article shows its source and license." |
| **3.** 0:35–0:55 | **Search**. Type `Firestone`. Tap a result; show the highlighted passage. | "Search works offline too. It matches words, and takes you straight to the passage." |
| **4.** 0:55–1:25 | **Ask**. Type `Who was Joseph Jenkins Roberts?` Show the quotes. Tap **Open in the article**, then go back. | "Ask does not write answers. It quotes passages from the pack and names the source of each. Tap one, and you can check it in the article." |
| **5.** 1:25–1:35 | Tap **Read aloud**; let one sentence play with no narration over it, then stop it. | "It can also read the reply aloud, using a voice on the phone." |
| **6.** 1:35–1:55 | Type `How do I fix a car engine?` Show the refusal. End the take on the airplane icon. | "And when the pack does not cover a question, it says so. No source, no answer. There is no generative model here to make one up." |
| **7.** 1:55–2:10 | Computer, Kiro: the `.kiro` folder, then one spec's requirements and tasks, then the hooks. | "In Kiro, the project has six specs, steering files, hooks and a custom MCP server that validates the content pack." |
| **8.** 2:10–2:25 | Kiro chat history: the `validate_pack` result, the task 5.1 request, and a completed hook run. | "Kiro ran the validator, which passed. It then built a spec task, setting off a hook. Review found some of its tests missed the app, so I fixed that. Most code came from another AI assistant." |
| **9.** 2:25–2:35 | The app's **About** page, then the public address and repository address as text. | "Search is still word matching, and often refuses reworded questions. Next: meaning-based search, expert review, and testing with students. Mesurado: learning that stays on the phone." |

Scenes 7 to 9 are tight. If you run over, shorten scene 3 first. Keep the refusal and the airplane-mode proof.

## Backup version (60 seconds)

One take on the phone: scene 1 (10 s), the article in scene 2 (10 s), scene 4 (20 s), scene 6 (10 s), then 10 s of
scenes 7 and 8: "Built with Kiro specs, hooks and a validator server." Plan: record this first.

## Voiceover for the computer recording

`recordings/mesurado-app-silent.mp4` (2:12, 1920x1080, silent, kept out of git) was made on 2026-11-30 from a local
build in a phone-sized Chrome window **on a computer**, with the local server stopped and the network off. It is not
the target phone, so do not say "phone" or "airplane mode" about these shots. Read aloud is not played.

| Time | Screen | Say |
|---|---|---|
| 0:00–0:15 | Article list, "No network" line | "Many students in Liberia study with internet that is costly or unreliable. This is Mesurado in a phone-sized browser, with the network off." |
| 0:15–0:35 | Cape Mesurado article, then its source and license | "It is named after Cape Mesurado, and brings back the offline encyclopedia: 87 openly licensed articles on history and geography, saved on the device. Every article shows its source and license." |
| 0:35–0:55 | Search for Firestone, highlighted passage | "Search works offline too. It matches words, and takes you straight to the passage." |
| 0:55–1:30 | Ask about Roberts, quotes, open in the article, back | "Ask does not write answers. It quotes passages from the pack and names the source of each. Open one, and you can check it in the article. It can also read a reply aloud, using a voice on the device." |
| 1:30–1:52 | Car engine question, refusal | "And when the pack does not cover a question, it says so. No source, no answer. There is no generative model here to make one up." |
| 1:52–2:12 | About page and attribution | "Search is still word matching, and often refuses reworded questions. Next: meaning-based search, expert review, and testing with students. Mesurado: learning that stays with the student." |

Kiro (scenes 7 and 8, about 30 s) is not in this file. Record it separately and insert it at 1:52; the total is then
about 2:42.

## Sensitive-topic note

The note "This touches money, health or law" used to appear for `Who was William Tubman?`, `What is Cape Mesurado?` and
`What was the Berlin Conference?`. Fixed and deployed on 2026-11-30; checked on the public address in a desktop browser.
A device that saved the app earlier gets the fix only after it has loaded the page online, **all Mesurado tabs and the
installed app are then closed**, and it is opened again. Do this before turning on airplane mode.

## Claims to leave out

Not built or not shown: map, timeline and quizzes; meaning-based search; an on-device model; speed or offline results
measured on a phone. The only measured results are development numbers from a desktop computer
(`eval/results/`). On the 2026-11-27 development half, Ask refused all 13 out-of-pack questions and answered 8 of 30
in-pack questions accurately.

## Upload

1. YouTube: visibility **Public** (not unlisted). Title: `Mesurado: an offline learning companion (Kiroween 2026)`.
2. Check the length is under 3:00 and play it once in a private window.
3. Paste the link into Devpost, **Project details → Video demo link**, and save.

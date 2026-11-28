# Devpost draft (Kiroween 2026)

Draft text for the Devpost form, written 2026-11-28 from the repository. Saved on Devpost on 2026-11-28: the project
overview step (name and elevator pitch), and on the project details step the story, tags and two links. The details
step stays unticked until a demo video link is added. The additional info step is saved except the Kiro answer, which
is empty, so that step is unticked too. The draft is not submitted.
Update the numbers after the final run. Items marked **[YOU]** need your own answer.

## Project overview

**Project name:** Mesurado (already in the draft)

**Elevator pitch** (limit 200 characters):

> The offline disc encyclopedia, revived for students in Liberia: openly licensed articles, search, and an Ask mode that quotes its source or refuses. Saved on a phone, no internet needed.

## Project details (public)

**About the project:**

```markdown
## Inspiration
In the 1990s a student could look things up on an encyclopedia disc with no internet. That idea faded as everything moved
online, but many students in Liberia and West Africa still have unreliable or costly connections. Mesurado, named after
Cape Mesurado, brings the offline encyclopedia back as a web app for a phone.

## What it does
- A content pack of 87 history and geography articles adapted from Wikipedia (CC BY-SA), with a source, revision and
  license shown for each.
- After the first visit the app and pack are saved on the device and work with no network.
- Search with suggestions and highlighted passages.
- Ask: answers only by quoting passages from the pack, with a citation. If it cannot find a source, it refuses. It uses
  no generative model.
- Ask can read a reply aloud using a voice on the device.

## How we built it
A Python pipeline selects, cleans, splits, indexes and validates the pack. The app is plain JavaScript with a service
worker and a search worker, with no third-party JavaScript at run time. An evaluation harness runs a question set
through the real app in a headless browser and checks that nothing is requested with the network blocked.

## Challenges
Keyword matching struggles with reworded questions. On the development half of our question set, Ask answered 8 of 30
in-pack questions accurately and none of the 12 paraphrased ones; it gave no false answers to 13 out-of-pack questions,
and all 22 quotes resolved to their source. These are development numbers, tuned on that half, on a desktop computer.

## Accomplishments
No citation, no answer, enforced in code and covered by property-based tests. Every content item must have a license
record or the build fails.

## What's next
Meaning-based search for reworded questions, review by a subject expert, and testing with students.
```

Not claimed, because it is not built or not shown: map, timeline and quiz screens (cut), meaning-based search, an
on-device model, speed or offline results on a phone. The questions were drafted by Claude and are not expert reviewed.

**Built with:** javascript, python, progressive-web-app, service-workers, web-workers, node.js, wikipedia, pytest,
hypothesis, fast-check, mcp, uv. Add `kiro` once the Kiro section below is true.

**"Try it out" links:** https://mesurado-beta.vercel.app/ and https://github.com/Mammajam/mesurado (saved on Devpost)

**Image gallery:** screenshots still to be taken. **Demo video URL:** not recorded yet.

## Additional info (judges only)

| Field | Answer |
|---|---|
| Category | Resurrection |
| Repository | https://github.com/Mammajam/mesurado (public, MIT detected by GitHub, `.kiro/` committed) |
| Working demo URL | https://mesurado-beta.vercel.app/ |
| Testing instructions | No login. Open the address in Chrome, wait for "Ready to use without internet", turn on airplane mode, then try Search and Ask ("Who was William Tubman?" answers; "How do I fix a car engine?" is refused). |
| Sponsor / special prizes, bonus prizes | **[YOU]** (blog and social posts were cut from the plan) |
| Country of residence, age and eligibility boxes | **[YOU]** |
| Registered for Kiroween 2025, submitter type, AWS employee, two rating questions | **[YOU]** |

**Pre-existing code or work** (confirm before using):

> No pre-existing project code: the repository was started on November 16, 2026. Content comes from Wikipedia
> (CC BY-SA 4.0) and Natural Earth (public domain); the pipeline uses open-source Python packages and the
> all-MiniLM-L6-v2 embedding model (Apache-2.0). Code was written with AI assistance from Claude Code, recorded in the
> commit history.

**How the project meets the technology requirement** **[YOU, then rewrite]**

What the repository holds: six specs with requirements, design and tasks; five steering files; two hook files; an MCP
configuration for a custom `pack-validator` server; one custom agent (`pack-auditor`, added with Claude Code);
property-based tests. There is no Kiro power. The steps for running these in Kiro are in `docs/kiro-run.md`.

What the repository does not show: that any of this was used **in Kiro**. The commits record Claude Code, and the
hooks have not been observed firing in Kiro. Write this answer only from what you actually do in Kiro: which Kiro app,
which specs or tasks it ran, which hooks fired, what the validator server did there.

# Ask: tuning on the dev split (2026-11-27)

Record for ask-mode R5.3 and task 5.2. **These are development numbers.** The changes and settings below were chosen by
looking at them, so they will look better here than on the untouched test split. Pack content hash 3387072ca405...,
keyword search only, desktop computer.

## Changes

1. **Flatter rarity weights** when choosing a sentence: each weight is raised to the power `termPower` = 0.25. Search
   ranking and the `relevance` used by the threshold are unchanged.
2. **Year rule** (ask-mode R3.6): a passage is not quoted if the question names a year that the passage, its title and
   headings do not mention.
3. Keyword threshold 0.7 to 0.55, sentence score 0.8 to 0.7 (sweep `sweep-20261127T221311Z-3387072c`).

## Before and after

| Measure | Before | After |
|---|---|---|
| In-pack answered accurately (dev) | 4/30 | 8/30 |
| ... paraphrased | 0/12 | 0/12 |
| Wrong answer to in-pack (dev) | 3/30 | 3/30 |
| Over-refusal (dev) | 23/30 | 19/30 |
| Sensitive answered accurately (dev) | 0/5 | 1/5 |
| False answer to out-of-pack (dev) | 0/13 | 0/13 |
| Pack sample questions, first quote from the right article | 34/40 | 37/40 |
| Made-up out-of-pack probe questions answered | 4/20 | 4/20 |

The last two rows are development checks outside the question set (see [ask-probe.md](ask-probe.md)).

## What was compared

Light word-form matching (plurals, -ed, -ing) and dropping more question words: no gain once weights were flattened,
or none at all, so neither was added. Flattening the weights used by the threshold as well gave 2 more accurate dev
answers than flattening only the sentence weights at the same number of false answers, but fewer sample questions
answered (31/40) and more false answers than before, so it was not used. Without the year rule, the new sentence weights
answered two more out-of-pack questions (both about a year the quoted passage did not mention).

## Trade-off

At sentence score 0.7, threshold 0.6 gives one wrong in-pack answer fewer than 0.55, and one accurate sensitive answer
fewer (and 35/40 sample questions instead of 37/40). 0.55 was chosen.

## Still failing

- No paraphrased dev question is answered accurately. Keyword matching needs shared words; this needs meaning-based
  matching, which is not built.
- Some answers counted as failures are close: the right fact quoted from a different passage (g-014).

## Professional note fix (same day, after the table above)

A legal dev answer (s-008) had no professional note. Its passage held only one listed word, "court" (singular and
plural), and the rule needs two. Listed words now also match with a plural ending, a word and its plural count once,
and "criminal", "judge" and "magistrate" were added (`sensitive.json` 0.2.0). The note now triggers on 256 of 2,826
passages, up from 194; the largest change is legal, 69 to 114. A spot check of newly flagged legal passages found legal
topics; the list still needs review by a person. On the dev split the note now shows on 1 of 1 sensitive answers.
